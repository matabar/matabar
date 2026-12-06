import {describe, expect, test} from 'bun:test';

import {
  framingFields,
  initialView,
  maxZoom,
  MIN_CROP_SIZE,
  panView,
  parseFraming,
  resolveFraming,
  toFraming,
  turnView,
  zoomOf,
  zoomView,
  type Framing,
  type View,
} from '../../lib/photos/framing';

/** A form with the framing fields `fields`, as the cropper posts them. */
function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields))
    for (const one of [value].flat()) data.append(name, one);
  return data;
}

const FIELDS = {
  rotate: '90',
  cropX: '10',
  cropY: '20',
  cropSize: '100',
  width: '300',
  height: '200',
};

const FRAMING: Framing = {
  turns: 1,
  crop: {left: 10, top: 20, size: 100},
  width: 300,
  height: 200,
};

describe('the framing fields', () => {
  test('none means the centre square: an upload without JavaScript', () => {
    expect(parseFraming(form({}))).toBeNull();
  });

  test('all of them are read, each turn by its degrees', () => {
    expect(parseFraming(form(FIELDS))).toEqual(FRAMING);
    for (const [rotate, turns] of [
      ['0', 0],
      ['90', 1],
      ['180', 2],
      ['270', 3],
    ] as const)
      expect(parseFraming(form({...FIELDS, rotate}))).toMatchObject({turns});
  });

  test('are what the cropper posts', () => {
    expect(parseFraming(form(framingFields(FRAMING)))).toEqual(FRAMING);
  });

  test('some of them missing are refused', () => {
    for (const name of Object.keys(FIELDS)) {
      const partial: Record<string, string> = {...FIELDS};
      delete partial[name];
      expect(parseFraming(form(partial))).toBe('invalid');
    }
  });

  test('forged values are refused', () => {
    for (const value of [
      '',
      '-1',
      '1.5',
      '1e3',
      '0x10',
      ' 10',
      '10 ',
      'NaN',
      'Infinity',
      '١٠',
      '99999999999',
      '2000000000',
    ])
      for (const name of Object.keys(FIELDS))
        expect(parseFraming(form({...FIELDS, [name]: value}))).toBe('invalid');
  });

  test('a turn that is no quarter turn is refused', () => {
    for (const rotate of ['45', '360', '-90', '450'])
      expect(parseFraming(form({...FIELDS, rotate}))).toBe('invalid');
  });

  test('a field sent twice, or as a file, is refused', () => {
    expect(parseFraming(form({...FIELDS, cropX: ['10', '20']}))).toBe(
      'invalid',
    );
    const withFile = form(FIELDS);
    withFile.set('cropSize', new File(['100'], 'size.txt'));
    expect(parseFraming(withFile)).toBe('invalid');
  });
});

describe('the server resolves a framing against the photo', () => {
  test('a square inside the photo is kept', () => {
    expect(resolveFraming(FRAMING, 300, 200)).toEqual(FRAMING.crop);
  });

  test('other dimensions than the photo’s give the centre square of the turned photo', () => {
    // Turned a quarter, the 300 x 200 photo is 200 x 300.
    expect(
      resolveFraming({...FRAMING, width: 200, height: 300}, 300, 200),
    ).toEqual({left: 0, top: 50, size: 200});
    expect(
      resolveFraming({...FRAMING, turns: 0, width: 301}, 300, 200),
    ).toEqual({left: 50, top: 0, size: 200});
  });

  test(`a square under ${MIN_CROP_SIZE} pixels is refused`, () => {
    const small = {
      ...FRAMING,
      crop: {left: 0, top: 0, size: MIN_CROP_SIZE - 1},
    };
    expect(resolveFraming(small, 300, 200)).toBe('small-crop');
    const zero = {...FRAMING, crop: {left: 0, top: 0, size: 0}};
    expect(resolveFraming(zero, 300, 200)).toBe('small-crop');
    const least = {...FRAMING, crop: {left: 0, top: 0, size: MIN_CROP_SIZE}};
    expect(resolveFraming(least, 300, 200)).toEqual(least.crop);
  });

  test('a photo smaller than that can use its whole short side', () => {
    const tiny = {
      turns: 0 as const,
      crop: {left: 0, top: 0, size: 40},
      width: 50,
      height: 40,
    };
    expect(resolveFraming(tiny, 50, 40)).toEqual(tiny.crop);
    expect(
      resolveFraming({...tiny, crop: {left: 0, top: 0, size: 39}}, 50, 40),
    ).toBe('small-crop');
  });

  test('out-of-range values are clamped into the turned photo', () => {
    // The turned photo is 200 x 300.
    const far = {...FRAMING, crop: {left: 5000, top: 5000, size: 150}};
    expect(resolveFraming(far, 300, 200)).toEqual({
      left: 50,
      top: 150,
      size: 150,
    });
    const huge = {...FRAMING, crop: {left: 0, top: 0, size: 900_000}};
    expect(resolveFraming(huge, 300, 200)).toEqual({
      left: 0,
      top: 0,
      size: 200,
    });
  });
});

describe('the cropper’s view', () => {
  /** The view's square, as the cropper would post it. */
  const square = (view: View) => toFraming(view).crop;

  test('starts on the centre square, unturned', () => {
    const view = initialView(300, 200);
    expect(toFraming(view)).toEqual({
      turns: 0,
      crop: {left: 50, top: 0, size: 200},
      width: 300,
      height: 200,
    });
  });

  test('four turns either way come back to the start', () => {
    const start = zoomView(initialView(300, 200), 2, 80, 60);
    let right = start;
    let left = start;
    for (let i = 0; i < 4; i++) {
      right = turnView(right, 1);
      left = turnView(left, -1);
    }
    expect(square(right)).toEqual(square(start));
    expect(square(left)).toEqual(square(start));
  });

  test('a turn keeps the same part of the photo in the square', () => {
    // The 300 x 200 photo's top-left 100 px square, turned clockwise, is the
    // top-right square of the 200 x 300 turned photo.
    const view = panView(zoomView(initialView(300, 200), 2), -1000, -1000);
    expect(square(view)).toEqual({left: 0, top: 0, size: 100});
    const turned = turnView(view, 1);
    expect(turned.turns).toBe(1);
    expect(square(turned)).toEqual({left: 100, top: 0, size: 100});
    expect(square(turnView(view, -1))).toEqual({left: 0, top: 200, size: 100});
  });

  test(`zoom stops at the whole short side and at ${MIN_CROP_SIZE} pixels`, () => {
    const view = initialView(300, 200);
    expect(maxZoom(view)).toBe(200 / MIN_CROP_SIZE);
    expect(square(zoomView(view, 0.2)).size).toBe(200);
    expect(square(zoomView(view, 1000)).size).toBe(MIN_CROP_SIZE);
    expect(zoomOf(zoomView(view, 1000))).toBe(maxZoom(view));
    // A photo under the smallest square cannot zoom at all.
    expect(maxZoom(initialView(50, 40))).toBe(1);
  });

  test('zooming about a point keeps that point still', () => {
    const view = initialView(300, 200);
    const zoomed = zoomView(view, 2, 100, 100);
    // The point (100, 100) was 50 px left of the centre at zoom 1; at zoom
    // 2 it is 25 photo pixels left of the new centre.
    expect(zoomed.x).toBe(125);
    expect(zoomed.y).toBe(100);
  });

  test('the square never leaves the photo however far it moves', () => {
    const view = zoomView(initialView(300, 200), 3);
    for (const [dx, dy] of [
      [-1e6, -1e6],
      [1e6, 1e6],
      [1e6, -1e6],
    ] as const) {
      const {left, top, size} = square(panView(view, dx, dy));
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(left + size).toBeLessThanOrEqual(300);
      expect(top + size).toBeLessThanOrEqual(200);
    }
  });

  test('what it posts the server keeps as it is', () => {
    let view = zoomView(initialView(4000, 3000), 2.7, 1234.5, 987.25);
    for (const direction of [1, 1, -1, 1] as const) {
      view = turnView(view, direction);
      const framing = toFraming(view);
      expect(resolveFraming(framing, 4000, 3000)).toEqual(framing.crop);
    }
  });
});
