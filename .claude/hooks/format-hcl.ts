// PostToolUse hook for Edit, MultiEdit and Write (registered in
// .claude/settings.json). After an agent edits an OpenTofu (.tf) or
// Terragrunt (.hcl) file under infra/, it formats that one file through the
// Nx target `infra:fmt-fix --files=<file>` (the same command the mise
// pre-commit task runs), so formatting stays an Nx target and no other file
// is touched. With mise installed it runs under `mise exec` from infra/ (the
// infra tool pins); without it, the tools on PATH are used.
// It never blocks: the edit has already happened. If formatting fails (for
// example a syntax error), it exits 2 so Claude sees the error; if the file
// changed, it tells Claude to read it again before the next edit.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readInput, realPath, repoRelative, repoRoot, targetPath } from "./lib";

function context(text: string): void {
  process.stdout.write(
    JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: text } }),
  );
}

try {
  const input = await readInput();
  const target = targetPath(input);
  const path = target === null ? null : realPath(target);
  const root = path === null ? null : repoRoot(path);
  if (path === null || root === null || !existsSync(path)) process.exit(0);
  const rel = repoRelative(root, path);
  const isInfra = rel.startsWith("infra/") && /\.(tf|hcl)$/.test(rel);
  const isCache = /(^|\/)\.(terraform|terragrunt-cache)\//.test(rel);
  if (!isInfra || isCache || rel.includes(",")) process.exit(0);

  const before = readFileSync(path, "utf8");
  const nx = ["bun", "--bun", "nx", "run", "infra:fmt-fix", `--files=${rel}`, "--output-style=static"];
  const cmd = Bun.which("mise") ? ["mise", "exec", "--", ...nx] : nx;
  const run = Bun.spawnSync(cmd, {
    cwd: join(root, "infra"),
    env: { ...process.env, NX_NO_CLOUD: "true" },
    stdout: "pipe",
    stderr: "pipe",
  });
  if (run.exitCode !== 0) {
    const out = `${run.stdout.toString()}${run.stderr.toString()}`.trim().split("\n").slice(-30).join("\n");
    process.stderr.write(
      `Formatting ${rel} with \`nx run infra:fmt-fix --files=${rel}\` failed (exit ${run.exitCode}). ` +
        `The edit stands; fix the file (often a syntax error) or run the target yourself.\n${out}\n`,
    );
    process.exit(2);
  }
  if (readFileSync(path, "utf8") !== before) {
    context(`${rel} was reformatted by \`nx run infra:fmt-fix\`; read it again before editing it.`);
  }
} catch (err) {
  process.stderr.write(`format-hcl hook error (file not formatted): ${err}\n`);
  process.exit(1);
}
