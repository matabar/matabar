import {describe, expect, test} from 'bun:test';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import {join, relative} from 'node:path';

// Guards the stock-shadcn rule (#337, #347): outside components/ui and
// app/docs, the site's markup holds only layout classes or the shadcn
// Typography strings, no inline style and no CSS of its own; components/ui and
// the theme stay exactly as the shadcn CLI writes them. See docs/apps/home.md,
// "Components and theme".

const root = join(import.meta.dirname, '../..');

/** Where the site's own markup lives. */
const sourceDirs = ['app', 'components', 'lib'];

/** Paths (relative to apps/home) the class rule skips. */
const skipped = [
  'components/ui/', // the CLI's own files, pinned below
  'app/docs/', // Fumadocs' layout and components
  'app/opengraph-image.tsx', // an image drawn by next/og, not UI
];

/**
 * The shadcn Typography class strings, verbatim from the radix-nova examples
 * (ui.shadcn.com/docs/components/typography): shadcn has no component for
 * headings, paragraphs, lists or inline code, so a whole `className` may be
 * one of these.
 */
const typography = new Set([
  'scroll-m-20 text-center text-4xl font-extrabold tracking-tight text-balance',
  'scroll-m-20 border-b pb-2 text-3xl font-semibold tracking-tight first:mt-0',
  'scroll-m-20 text-2xl font-semibold tracking-tight',
  'scroll-m-20 text-xl font-semibold tracking-tight',
  'leading-7 [&:not(:first-child)]:mt-6',
  'mt-6 border-l-2 pl-6 italic',
  'my-6 ml-6 list-disc [&>li]:mt-2',
  'relative rounded bg-muted px-[0.3rem] py-[0.2rem] font-mono text-sm font-semibold',
  'text-xl text-muted-foreground',
  'text-lg font-semibold',
  'text-sm leading-none font-medium',
  'text-sm text-muted-foreground',
]);

const size = String.raw`(?:\d+(?:\.5)?|px)`;

/** One layout class, after its responsive prefix is taken off. */
const layout = new RegExp(
  '^(?:' +
    [
      // Flex and grid, with their direction, wrap and alignment.
      'flex',
      'grid',
      'flex-(?:col|row|wrap|1)',
      'grid-cols-\\d+',
      'col-span-\\d+',
      'items-(?:start|center|end|stretch|baseline)',
      'justify-(?:start|center|end|between|around|evenly)',
      'self-(?:start|center|end|stretch)',
      // Spacing.
      `gap(?:-[xy])?-${size}`,
      `[pm][xytblrse]?-${size}`,
      'm[xy]?-auto',
      `space-[xy]-${size}`,
      // Width and height.
      `w-(?:full|auto|fit|${size})`,
      'max-w-(?:xs|sm|md|lg|xl|[2-7]xl|prose|full)',
      'min-h-svh',
      'aspect-(?:square|video)',
      // Hidden text and display, also per colour scheme (the theme icon).
      'sr-only',
      '(?:dark:)?(?:hidden|block)',
      // The skip link: shown where it is when it has the focus.
      'focus:(?:not-sr-only|absolute|top-\\d+|left-\\d+|z-\\d+)',
    ].join('|') +
    ')$',
);

/** A class is allowed when it is layout, with or without a breakpoint. */
function isLayout(name: string): boolean {
  return layout.test(name.replace(/^(?:sm|md|lg|xl|2xl):/, ''));
}

/** Every .ts and .tsx file under a folder, relative to apps/home. */
function sources(dir: string): string[] {
  return readdirSync(join(root, dir), {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile() && /\.tsx?$/.test(entry.name))
    .map(entry => relative(root, join(entry.parentPath, entry.name)))
    .filter(file => !skipped.some(skip => file.startsWith(skip)));
}

const files = sourceDirs.flatMap(sources).sort();

type ClassValue = {file: string; value: string | null};

/**
 * The value of every `className` (or `*ClassName`) prop: the literal string,
 * or null when it is an expression the test cannot read.
 */
function classValues(file: string): ClassValue[] {
  const text = readFileSync(join(root, file), 'utf8');
  const found: ClassValue[] = [];
  const prop = /\b\w*[cC]lassName=(?:"([^"]*)"|'([^']*)'|\{)/g;
  for (const match of text.matchAll(prop)) {
    if (match[1] !== undefined || match[2] !== undefined) {
      found.push({file, value: match[1] ?? match[2]!});
      continue;
    }
    const rest = text.slice(match.index + match[0].length);
    const literal = /^\s*(?:'([^']*)'|"([^"]*)"|`([^`$]*)`)\s*\}/.exec(rest);
    found.push({
      file,
      value: literal ? (literal[1] ?? literal[2] ?? literal[3])! : null,
    });
  }
  return found;
}

describe('the site outside components/ui and /docs', () => {
  const values = files.flatMap(classValues);

  test('finds the site markup', () => {
    expect(files).toContain('app/_components/landing.tsx');
    expect(values.length).toBeGreaterThan(20);
  });

  test('sets classes only as literal strings', () => {
    const computed = values.filter(v => v.value === null).map(v => v.file);
    expect(computed).toEqual([]);
  });

  test('uses only layout classes or a verbatim Typography string', () => {
    const wrong = values.flatMap(({file, value}) => {
      if (value === null || typography.has(value.trim())) return [];
      return value
        .split(/\s+/)
        .filter(name => name !== '' && !isLayout(name))
        .map(name => `${file}: ${name}`);
    });
    expect(wrong).toEqual([]);
  });

  test('has no inline style or style element', () => {
    const styled = files.filter(file =>
      /\bstyle=\{|<style\b/.test(readFileSync(join(root, file), 'utf8')),
    );
    expect(styled).toEqual([]);
  });

  test('imports no stylesheet but globals.css, from the two root layouts', () => {
    const imports = files.flatMap(file =>
      [
        ...readFileSync(join(root, file), 'utf8').matchAll(
          /\b(?:import|require)\b[^'"`;]*['"`]([^'"`]+\.(?:css|scss|sass|less))['"`]/g,
        ),
      ].map(match => `${file}: ${match[1]}`),
    );
    expect(imports.sort()).toEqual([
      'app/global-error.tsx: ./globals.css',
      'app/layout.tsx: ./globals.css',
    ]);
  });

  test('has no stylesheet beyond the theme and the Fumadocs imports', () => {
    const sheets = sourceDirs
      .flatMap(dir =>
        readdirSync(join(root, dir), {recursive: true, withFileTypes: true})
          .filter(
            entry =>
              entry.isFile() && /\.(?:s?css|sass|less)$/.test(entry.name),
          )
          .map(entry => relative(root, join(entry.parentPath, entry.name))),
      )
      .sort();
    expect(sheets).toEqual(['app/globals.css', 'app/theme.css']);
    const globals = readFileSync(join(root, 'app/globals.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .map(line => line.trim())
      .filter(line => line !== '');
    expect(globals).toEqual([
      "@import './theme.css';",
      "@import 'fumadocs-ui/css/shadcn.css';",
      "@import 'fumadocs-ui/css/preset.css';",
    ]);
  });
});

describe('the files the shadcn CLI writes', () => {
  const record = JSON.parse(
    readFileSync(join(import.meta.dirname, 'shadcn-files.json'), 'utf8'),
  ) as Record<string, string>;

  test('are all recorded', () => {
    const ui = readdirSync(join(root, 'components/ui'))
      .map(file => `components/ui/${file}`)
      .sort();
    expect(Object.keys(record).sort()).toEqual(['app/theme.css', ...ui].sort());
  });

  test('match what `home:shadcn-refresh` recorded (no hand edits)', () => {
    const changed = Object.entries(record)
      .filter(
        ([file, hash]) =>
          createHash('sha256')
            .update(readFileSync(join(root, file)))
            .digest('hex') !== hash,
      )
      .map(([file]) => file);
    expect(changed).toEqual([]);
  });
});
