import {describe, expect, test} from 'bun:test';
import {readFileSync, readdirSync} from 'node:fs';
import {join, relative} from 'node:path';
import ts from 'typescript';

// Guards against the terminal personality coming back (#390): the owner asked
// for no personality or style on the site, yet `$ matabar.online`, `> name_`
// and `>_` once passed CI because stock-shadcn.test.ts reads class names only
// and skips app/docs and the OG image. This test reads the text instead. See
// docs/apps/home.md, "Components and theme".

const root = join(import.meta.dirname, '../..');

/** Where the site's text lives; components/ui is the CLI's, pinned elsewhere. */
const scanned = ['app', 'components', 'lib/site.ts'];
const skipped = ['components/ui/'];

/** The one string that may name `font-mono`: shadcn's Typography InlineCode. */
const inlineCode =
  'relative rounded bg-muted px-[0.3rem] py-[0.2rem] font-mono text-sm font-semibold';

/** The reason a text reads as terminal copy, or null when it does not. */
function terminalCopy(text: string): string | null {
  const t = text.trim();
  if (t === inlineCode) return null;
  if (/^[$>] /.test(t) || /^[$>]$/.test(t)) return 'a leading prompt glyph';
  if (t.includes('>_')) return 'the `>_` prompt icon';
  if (/[^\s_]_$/.test(t)) return 'a trailing `_` cursor';
  if (t.includes('~/')) return 'a `~/` shell path';
  if (/command not found/i.test(t)) return '"command not found"';
  if (/(?<![\w.-])(?:sudo|exit)(?![\w-])/i.test(t)) return 'sudo or exit';
  if (/\bmonospace\b|(?<![\w-])font-mono(?![\w-])/.test(t)) {
    return 'a monospace font';
  }
  return null;
}

/** Every .ts and .tsx file under the scanned paths, relative to apps/home. */
function sources(): string[] {
  return scanned
    .flatMap(path =>
      path.endsWith('.ts')
        ? [path]
        : readdirSync(join(root, path), {recursive: true, withFileTypes: true})
            .filter(e => e.isFile() && /\.tsx?$/.test(e.name))
            .map(e => relative(root, join(e.parentPath, e.name))),
    )
    .filter(file => !skipped.some(skip => file.startsWith(skip)))
    .sort();
}

/**
 * Every piece of text a file can show or set: string literals, template
 * strings (their literal parts) and JSX text, but not module specifiers.
 */
function texts(file: string, code: string): string[] {
  const tree = ts.createSourceFile(
    file,
    code,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      found.push(
        ts.isJsxText(node)
          ? node.text.replace(/&(?:gt|#62|#x3e);/gi, '>')
          : node.text,
      );
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

describe('terminalCopy', () => {
  test.each([
    '$ matabar.online',
    '> matabar_',
    '>_',
    'matabar_',
    'cd ~/site',
    'sudo make site',
    'bash: site: command not found',
    'Press exit to leave',
    'font-mono text-sm',
    'font-family: monospace',
  ])('refuses %j', sample => {
    expect(terminalCopy(sample)).not.toBeNull();
  });

  test.each([
    'matabar.online',
    'A personal site by matabar: apps and docs.',
    'Costs $5 a month',
    'a > b',
    '__Host-matabar-session',
    'snake_case_name here',
    'process.exit',
    'Do not exit-code this',
    'Your site, with a tilde~ in it',
    'text-sm font-semibold',
    inlineCode,
  ])('accepts %j', sample => {
    expect(terminalCopy(sample)).toBeNull();
  });
});

describe('texts', () => {
  test('reads literals, template parts and JSX text, not imports', () => {
    const code =
      "import a from '$ x';\nconst b = 'one';\nconst c = `two ${b} three`;\n" +
      'const d = <p title="four">five</p>;\n';
    expect(texts('x.tsx', code)).toEqual([
      'one',
      'two ',
      ' three',
      'four',
      'five',
    ]);
  });

  test('decodes a JSX entity for the prompt glyph', () => {
    expect(texts('x.tsx', 'const a = <p>&gt; name</p>;')).toEqual(['> name']);
  });
});

describe('the site copy', () => {
  test('finds the site files', () => {
    const files = sources();
    expect(files).toContain('app/opengraph-image.tsx');
    expect(files).toContain('app/docs/layout.tsx');
    expect(files).toContain('lib/site.ts');
  });

  test('has no terminal-style text or monospace brand styling', () => {
    const found = sources().flatMap(file =>
      texts(file, readFileSync(join(root, file), 'utf8')).flatMap(text => {
        const reason = terminalCopy(text);
        return reason === null
          ? []
          : [`${file}: ${JSON.stringify(text)} (${reason})`];
      }),
    );
    expect(found).toEqual([]);
  });
});

describe('app/icon.svg', () => {
  const icon = readFileSync(join(root, 'app/icon.svg'), 'utf8');

  test('draws no text and names no monospace font', () => {
    expect(icon).not.toMatch(/<text\b/);
    expect(icon).not.toMatch(/monospace/i);
  });
});
