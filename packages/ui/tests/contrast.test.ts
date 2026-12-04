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

/** CSS Color 4 OKLCH to gamma-encoded sRGB, clipped to the gamut. */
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

const schemes = [
  {
    scheme: 'light',
    vars: tokens(':root'),
    pairs: [...shared, ...destructive(0.1, 0.2)],
  },
  {
    scheme: 'dark',
    vars: new Map([...tokens(':root'), ...tokens('.dark')]),
    pairs: [...shared, ...destructive(0.2, 0.3)],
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

// The primary Button darkens or lightens on hover by mixing in some of the
// foreground. That keeps its contrast as long as the foreground lies farther
// from the button text than the primary does.
describe.each(schemes)('$scheme scheme', ({vars}) => {
  test('primary button, hover keeps at least the resting contrast', () => {
    const text = colour(vars, 'primary-foreground');
    expect(ratio(text, colour(vars, 'foreground'))).toBeGreaterThan(
      ratio(text, colour(vars, 'primary')),
    );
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
  ]) {
    expect(button).toContain(cls);
  }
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
  // The failure reported in #183: near-white text on the dark-mode green.
  expect(
    ratio(parseColor('oklch(0.985 0 0)'), parseColor('#40d97a')),
  ).toBeCloseTo(1.76, 1);
});
