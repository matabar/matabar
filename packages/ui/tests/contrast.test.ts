import {describe, expect, test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

// Guards the WCAG 2.2 AA contrast of the theme tokens in both schemes: 4.5:1
// for text (1.4.3) and 3:1 for the boundary of a UI component (1.4.11). The
// pairs mirror how the site and the shadcn Button use the tokens; a pair that
// draws on a translucent fill (`bg-destructive/10`) is checked on that fill
// laid over the page background.

type Rgba = {r: number; g: number; b: number; a: number};

/** A colour drawn on top of the layers below it, with its own opacity. */
type Layer = {token: string; alpha?: number};

type Pair = {
  name: string;
  fg: Layer;
  /** Bottom first; `background` is always the first layer underneath. */
  bg: Layer[];
  min: number;
};

const css = readFileSync(
  join(import.meta.dir, '../src/styles/globals.css'),
  'utf8',
);

/**
 * The custom properties of the first top-level rule with this selector. The
 * rule ends at its first `}`, so the theme file must keep comments and values
 * in these rules free of braces.
 */
function tokens(selector: string): Map<string, string> {
  const start = css.search(
    new RegExp(`^${selector.replaceAll('.', '\\.')} \\{`, 'm'),
  );
  if (start < 0) throw new Error(`no ${selector} rule in globals.css`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const map = new Map<string, string>();
  for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    map.set(name!, value!.trim());
  }
  return map;
}

function srgbFromLinear(c: number): number {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.min(1, Math.max(0, v));
}

/**
 * CSS Color 4 OKLCH to gamma-encoded sRGB, clipped to the gamut. Browsers
 * instead reduce the chroma of an out-of-gamut colour, so this agrees with
 * them only for in-gamut colours: every token and the primary hover mix are
 * today (see the gamut test below).
 */
function oklchToRgb(l: number, c: number, h: number): [number, number, number] {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    srgbFromLinear(4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1),
    srgbFromLinear(-1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1),
    srgbFromLinear(-0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1),
  ];
}

function linearFromSrgb(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Gamma-encoded sRGB to CSS Color 4 OKLCH, the inverse of oklchToRgb. */
function rgbToOklch({r, g, b}: Rgba): [number, number, number] {
  const [lr, lg, lb] = [r, g, b].map(linearFromSrgb) as [
    number,
    number,
    number,
  ];
  const l1 = Math.cbrt(
    0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb,
  );
  const m1 = Math.cbrt(
    0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb,
  );
  const s1 = Math.cbrt(
    0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb,
  );
  const l = 0.2104542553 * l1 + 0.793617785 * m1 - 0.0040720468 * s1;
  const a = 1.9779984951 * l1 - 2.428592205 * m1 + 0.4505937099 * s1;
  const bb = 0.0259040371 * l1 + 0.7827717662 * m1 - 0.808675766 * s1;
  const h = ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
  return [l, Math.hypot(a, bb), h];
}

/**
 * CSS `color-mix(in oklch, a, b <share>)` for opaque colours: each OKLCH
 * channel interpolated, hue along the shorter arc.
 */
function mixOklch(a: Rgba, b: Rgba, share: number): Rgba {
  const [l1, c1, h1] = rgbToOklch(a);
  const [l2, c2, h2] = rgbToOklch(b);
  let dh = h2 - h1;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  const [r, g, bl] = oklchToRgb(
    l1 + (l2 - l1) * share,
    c1 + (c2 - c1) * share,
    (h1 + dh * share + 360) % 360,
  );
  return {r, g, b: bl, a: 1};
}

function parseColor(value: string): Rgba {
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return {
      r: ((n >> 16) & 255) / 255,
      g: ((n >> 8) & 255) / 255,
      b: (n & 255) / 255,
      a: hex[2] ? parseInt(hex[2], 16) / 255 : 1,
    };
  }
  const oklch = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+)%)?\)$/.exec(
    value,
  );
  if (oklch) {
    const [r, g, b] = oklchToRgb(
      Number(oklch[1]),
      Number(oklch[2]),
      Number(oklch[3]),
    );
    return {r, g, b, a: oklch[4] ? Number(oklch[4]) / 100 : 1};
  }
  throw new Error(`unsupported colour value: ${value}`);
}

/** Source-over compositing of `top` on an opaque `bottom`, in sRGB. */
function over(top: Rgba, bottom: Rgba): Rgba {
  const mix = (t: number, b: number) => t * top.a + b * (1 - top.a);
  return {
    r: mix(top.r, bottom.r),
    g: mix(top.g, bottom.g),
    b: mix(top.b, bottom.b),
    a: 1,
  };
}

function luminance({r, g, b}: Rgba): number {
  const lin = (c: number) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function ratio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const TEXT = 4.5;
const UI = 3;

const on = (...tokens: Array<string | Layer>): Layer[] =>
  tokens.map(t => (typeof t === 'string' ? {token: t} : t));

// Pairs used in both schemes.
const shared: Pair[] = [
  {name: 'body text', fg: {token: 'foreground'}, bg: on(), min: TEXT},
  // The site dims secondary text with `opacity-70` (footer, account labels).
  {
    name: 'dimmed body text',
    fg: {token: 'foreground', alpha: 0.7},
    bg: on(),
    min: TEXT,
  },
  {name: 'links (text-primary)', fg: {token: 'primary'}, bg: on(), min: TEXT},
  {
    name: 'card text',
    fg: {token: 'card-foreground'},
    bg: on('card'),
    min: TEXT,
  },
  {
    name: 'popover text',
    fg: {token: 'popover-foreground'},
    bg: on('popover'),
    min: TEXT,
  },
  {name: 'muted text', fg: {token: 'muted-foreground'}, bg: on(), min: TEXT},
  {
    name: 'muted text on muted',
    fg: {token: 'muted-foreground'},
    bg: on('muted'),
    min: TEXT,
  },
  {
    name: 'secondary button',
    fg: {token: 'secondary-foreground'},
    bg: on('secondary'),
    min: TEXT,
  },
  {
    name: 'accent text',
    fg: {token: 'accent-foreground'},
    bg: on('accent'),
    min: TEXT,
  },
  {
    name: 'primary button',
    fg: {token: 'primary-foreground'},
    bg: on('primary'),
    min: TEXT,
  },
  {
    name: 'destructive text (Danger zone)',
    fg: {token: 'destructive'},
    bg: on(),
    min: TEXT,
  },
  {name: 'input boundary', fg: {token: 'input'}, bg: on(), min: UI},
  // The focus outline is drawn 2px off the element, so it sits on the page.
  {name: 'focus ring', fg: {token: 'ring'}, bg: on(), min: UI},
  {
    name: 'sidebar text',
    fg: {token: 'sidebar-foreground'},
    bg: on('sidebar'),
    min: TEXT,
  },
  {
    name: 'sidebar link',
    fg: {token: 'sidebar-primary'},
    bg: on('sidebar'),
    min: TEXT,
  },
  {
    name: 'sidebar primary item',
    fg: {token: 'sidebar-primary-foreground'},
    bg: on('sidebar', 'sidebar-primary'),
    min: TEXT,
  },
  {
    name: 'sidebar accent item',
    fg: {token: 'sidebar-accent-foreground'},
    bg: on('sidebar', 'sidebar-accent'),
    min: TEXT,
  },
];

// The Button's `destructive` variant draws red text on a red tint whose
// strength differs per scheme (`bg-destructive/10`, `dark:bg-destructive/20`).
const destructive = (rest: number, hover: number): Pair[] => [
  {
    name: 'destructive button',
    fg: {token: 'destructive'},
    bg: on({token: 'destructive', alpha: rest}),
    min: TEXT,
  },
  {
    name: 'destructive button, hover',
    fg: {token: 'destructive'},
    bg: on({token: 'destructive', alpha: hover}),
    min: TEXT,
  },
];

// In dark mode the Button's `outline` variant draws the foreground on an
// input tint (`dark:bg-input/30`, `dark:hover:bg-input/50`); in light mode it
// sits on the background, which the body text pair covers.
const outlineDark: Pair[] = [0.3, 0.5].map(alpha => ({
  name: `outline button on bg-input/${alpha * 100}`,
  fg: {token: 'foreground'},
  bg: on({token: 'input', alpha}),
  min: TEXT,
}));

const schemes = [
  {
    scheme: 'light',
    vars: tokens(':root'),
    pairs: [...shared, ...destructive(0.1, 0.2)],
  },
  {
    scheme: 'dark',
    vars: new Map([...tokens(':root'), ...tokens('.dark')]),
    pairs: [...shared, ...destructive(0.2, 0.3), ...outlineDark],
  },
];

function colour(vars: Map<string, string>, token: string): Rgba {
  const value = vars.get(token);
  if (!value) throw new Error(`--${token} is not defined`);
  return parseColor(value);
}

function measure(vars: Map<string, string>, pair: Pair): number {
  let bg = colour(vars, 'background');
  for (const layer of pair.bg) {
    const c = colour(vars, layer.token);
    bg = over({...c, a: c.a * (layer.alpha ?? 1)}, bg);
  }
  const fg = colour(vars, pair.fg.token);
  return ratio(over({...fg, a: fg.a * (pair.fg.alpha ?? 1)}, bg), bg);
}

describe.each(schemes)('$scheme scheme', ({vars, pairs}) => {
  test.each(pairs)('$name reaches its minimum contrast', pair => {
    expect(measure(vars, pair)).toBeGreaterThanOrEqual(pair.min);
  });
});

// The primary Button's hover mixes 15% of the foreground into the primary
// (`color-mix(in oklch, ...)`), which darkens it in light mode and lightens it
// in dark mode; its text must still reach 4.5:1 on that fill.
describe.each(schemes)('$scheme scheme', ({vars}) => {
  test('the primary hover mix lies inside sRGB, where clipping is exact', () => {
    const [l1, c1] = rgbToOklch(colour(vars, 'primary'));
    const [l2, c2] = rgbToOklch(colour(vars, 'foreground'));
    const mixed = rgbToOklch(
      mixOklch(colour(vars, 'primary'), colour(vars, 'foreground'), 0.15),
    );
    // A clipped colour would come back with a lower chroma than asked for.
    expect(mixed[1]).toBeCloseTo(c1 + (c2 - c1) * 0.15, 3);
    expect(mixed[0]).toBeCloseTo(l1 + (l2 - l1) * 0.15, 3);
  });

  test('primary button, hover reaches its minimum contrast', () => {
    const fill = mixOklch(
      colour(vars, 'primary'),
      colour(vars, 'foreground'),
      0.15,
    );
    expect(
      ratio(colour(vars, 'primary-foreground'), fill),
    ).toBeGreaterThanOrEqual(TEXT);
  });
});

test('the Button draws the fills these pairs assume', () => {
  const button = readFileSync(
    join(import.meta.dir, '../src/components/button.tsx'),
    'utf8',
  );
  for (const cls of [
    'bg-primary text-primary-foreground hover:bg-[color-mix(in_oklch,var(--primary),var(--foreground)_15%)]',
    'bg-destructive/10 text-destructive hover:bg-destructive/20',
    'dark:bg-destructive/20 dark:hover:bg-destructive/30',
    'dark:border-input dark:bg-input/30 dark:hover:bg-input/50',
  ]) {
    expect(button).toContain(cls);
  }
});

test('one global :focus-visible outline, and the Button keeps it', () => {
  expect(css).toMatch(
    /:focus-visible \{\s*outline: 2px solid var\(--ring\);\s*outline-offset: 2px;/,
  );
  const button = readFileSync(
    join(import.meta.dir, '../src/components/button.tsx'),
    'utf8',
  );
  expect(button).not.toContain('outline-none');
  expect(button).not.toContain('focus-visible:ring');
});

test('every light token is redefined for the dark scheme', () => {
  const dark = tokens('.dark');
  const missing = [...tokens(':root').keys()].filter(
    name => name !== 'radius' && !dark.has(name),
  );
  expect(missing).toEqual([]);
});

test('the colour maths matches known WCAG ratios', () => {
  expect(ratio(parseColor('#000000'), parseColor('#ffffff'))).toBeCloseTo(
    21,
    5,
  );
  const green = parseColor('#40d97a');
  const back = parseColor(`oklch(${rgbToOklch(green).join(' ')})`);
  expect(back.r).toBeCloseTo(green.r, 4);
  expect(back.g).toBeCloseTo(green.g, 4);
  expect(back.b).toBeCloseTo(green.b, 4);
  // The failure reported in #183: near-white text on the dark-mode green.
  expect(
    ratio(parseColor('oklch(0.985 0 0)'), parseColor('#40d97a')),
  ).toBeCloseTo(1.76, 1);
});
