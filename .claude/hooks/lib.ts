// Shared helpers for the Claude Code hooks in this directory (see
// docs/development/ai-agents.md, "Hooks"). Hooks run on Bun, never Node, read nothing but their
// stdin and the file being edited, and use no network. The one file a hook
// writes itself is the approval gate's local decision log.
import {existsSync, realpathSync} from 'node:fs';
import {dirname, isAbsolute, join, relative, resolve, sep} from 'node:path';

export type HookInput = {
  cwd?: string;
  hook_event_name?: string;
  tool_name?: string;
  // Set when the hook fires inside a subagent: its name, such as `reviewer`.
  agent_type?: string;
  tool_input?: Record<string, unknown>;
};

export async function readInput(): Promise<HookInput> {
  return JSON.parse(await Bun.stdin.text()) as HookInput;
}

// The path the tool call targets (Edit, MultiEdit, Write: file_path;
// NotebookEdit: notebook_path), made absolute against the session cwd.
export function targetPath(input: HookInput): string | null {
  const ti = input.tool_input ?? {};
  const raw = ti.file_path ?? ti.notebook_path;
  if (typeof raw !== 'string' || raw === '') return null;
  return isAbsolute(raw) ? raw : resolve(input.cwd ?? process.cwd(), raw);
}

// Resolve symlinks on the file, or on its nearest existing parent for a new
// file, so a link cannot hide a protected target.
export function realPath(path: string): string {
  let dir = path;
  const rest: string[] = [];
  while (!existsSync(dir)) {
    const parent = dirname(dir);
    if (parent === dir) return path;
    rest.unshift(dir.slice(parent.length + (parent.endsWith(sep) ? 0 : 1)));
    dir = parent;
  }
  return join(realpathSync(dir), ...rest);
}

// The checkout of this repository (main or a worktree) that holds the path:
// the nearest ancestor with nx.json, AGENTS.md and infra/root.hcl, so other
// Nx workspaces on disk are left alone. Null outside such a checkout.
export function repoRoot(path: string): string | null {
  let dir = dirname(path);
  for (;;) {
    const marks = ['nx.json', 'AGENTS.md', join('infra', 'root.hcl')];
    if (marks.every(m => existsSync(join(dir, m)))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// Repository-relative path with forward slashes.
export function repoRelative(root: string, path: string): string {
  return relative(root, path).split(sep).join('/');
}
