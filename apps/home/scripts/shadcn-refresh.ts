// Re-adds every shadcn component in components/ui with the pinned shadcn CLI
// (`shadcn add <names> --overwrite --yes`, from apps/home, which reads
// components.json), then records the SHA-256 of each file the CLI owns in
// tests/ui/shadcn-files.json. tests/ui/stock-shadcn.test.ts compares the files
// with that record, so a hand edit in components/ui fails `home:test` until the
// CLI writes the file again. It needs the shadcn registry (ui.shadcn.com),
// which Claude Code cloud sessions cannot reach. See docs/apps/home.md,
// "Components and theme".
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const root = join(import.meta.dirname, '..');
const uiDir = 'components/ui';
const manifest = join(root, 'tests/ui/shadcn-files.json');

/** The component names: one per file in components/ui. */
function componentNames(): string[] {
  return readdirSync(join(root, uiDir))
    .filter(file => file.endsWith('.tsx'))
    .map(file => file.slice(0, -'.tsx'.length))
    .sort();
}

/** The SHA-256 of a file, given its path relative to apps/home. */
function sha256(file: string): string {
  return createHash('sha256')
    .update(readFileSync(join(root, file)))
    .digest('hex');
}

function main(): void {
  const names = componentNames();
  const add = spawnSync(
    'bun',
    ['--bun', 'run', 'shadcn', 'add', ...names, '--overwrite', '--yes'],
    {cwd: root, stdio: 'inherit'},
  );
  if (add.status !== 0) {
    throw new Error(`shadcn add exited with ${add.status ?? add.signal}`);
  }
  // The CLI may add a component another one needs, so list the folder again.
  const files = [
    'app/theme.css',
    ...componentNames().map(name => `${uiDir}/${name}.tsx`),
  ];
  const record = Object.fromEntries(files.map(file => [file, sha256(file)]));
  writeFileSync(manifest, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`Recorded ${files.length} files in tests/ui/shadcn-files.json.`);
}

main();
