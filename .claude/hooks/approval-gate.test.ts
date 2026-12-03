// Cases for approval-gate.ts (AGENTS.md, "Claude Code hooks"; infra/README.md,
// "Approval gate"). Each command is piped into the hook as Claude Code's
// PreToolUse input, as the real hook runs. "G": the hook must ask; "A": it
// must give no decision. Run from the repository root:
//   bun test .claude/hooks/
// Nothing here runs the commands themselves.
import { describe, expect, test } from "bun:test";
import { join } from "node:path";

const HOOK = join(import.meta.dir, "approval-gate.ts");
const ROOT = join(import.meta.dir, "..", "..");

function decide(command: string, mode = "default"): string {
  const input = JSON.stringify({ cwd: ROOT, hook_event_name: "PreToolUse", tool_name: "Bash", permission_mode: mode, tool_input: { command } });
  const p = Bun.spawnSync(["bun", HOOK], { stdin: Buffer.from(input), env: { ...process.env, CLAUDE_PROJECT_DIR: ROOT } });
  const out = p.stdout.toString();
  return out === "" ? "none" : JSON.parse(out).hookSpecificOutput.permissionDecision;
}

const cases: [string, string][] =
[
  ["G", "terragrunt apply"],
  ["G", "cd infra && terragrunt --working-dir live/prod/gcp/europe-west3/bootstrap/tfstate apply -auto-approve"],
  ["G", "terragrunt run --all -- destroy"],
  ["G", "tofu import google_project.x matabar-online-prod"],
  ["G", "terraform state rm module.x"],
  ["G", "terragrunt state mv a b"],
  ["G", "terragrunt force-unlock 123"],
  ["G", "bun --bun nx run infra:apply"],
  ["G", "cd infra && mise exec -- bun --bun nx run infra:bootstrap-apply"],
  ["G", "bun --bun nx run infra:tg -- --working-dir live/prod/github/repos apply"],
  ["G", "GITHUB_UNIT_SKIP_IMPORTS=true bun --bun nx run infra:tg -- --working-dir live/prod/github/repos apply"],
  ["G", "bun --bun nx run-many -t apply"],
  ["G", "npx nx apply infra"],
  ["G", "gcloud run deploy home --project=matabar-online-prod --region europe-west4 --image x"],
  ["G", "gcloud projects add-iam-policy-binding matabar-online-prod --member=user:x --role=roles/owner"],
  ["G", "gcloud services enable run.googleapis.com --project=matabar-online-prod"],
  ["G", "gcloud storage rm gs://matabar-prod-tfstate/x"],
  ["G", "gcloud compute ssh vm"],
  ["G", "gsutil cp a gs://b"],
  ["G", "gh workflow run deploy-home.yml -f image_tag=abc"],
  ["G", "gh api -X POST repos/matabar/matabar/actions/runs/1/pending_deployments -f state=approved"],
  ["G", "gh api repos/matabar/matabar/environments/production/deployment_protection_rules -f x=y"],
  ["G", "gh api --method=DELETE repos/matabar/matabar/rulesets/1"],
  ["G", "gh api graphql -f query='mutation { addStar(input:{}) { clientMutationId } }'"],
  ["G", "gh secret set FOO --body bar"],
  ["G", "gh variable delete WIF_PLAN_PROVIDER"],
  ["G", "git push --force origin feature/x"],
  ["G", "git push origin +feature/x"],
  ["G", "git push -fu origin HEAD"],
  ["G", "git push origin :old-branch"],
  ["G", "echo hi; terragrunt apply"],
  ["G", "true || terragrunt destroy"],
  ["G", "ls | xargs -I{} terragrunt --working-dir {} apply"],
  ["G", "(cd infra && terragrunt apply)"],
  ["G", "echo \"$(terragrunt apply)\""],
  ["G", "echo `tofu destroy`"],
  ["G", "env -i PATH=/bin terragrunt apply"],
  ["G", "env -S 'terragrunt apply'"],
  ["G", "sudo -u root timeout 60 nohup terragrunt apply"],
  ["G", "bash -c 'terragrunt apply'"],
  ["G", "sh -ec \"gcloud run deploy x\""],
  ["G", "eval 'terragrunt' apply"],
  ["G", "'terra'grunt apply"],
  ["G", "te\\rragrunt apply"],
  ["G", "$'\\x74erragrunt' apply"],
  ["G", "/opt/homebrew/bin/terragrunt apply"],
  ["G", "T=terragrunt; $T apply"],
  ["G", "terra*grunt apply"],
  ["G", "find live -name terragrunt.hcl -execdir terragrunt apply \;"],
  ["G", "bash <<'EOF'\nterragrunt apply\nEOF"],
  ["G", "bash <<< 'gcloud run deploy x'"],
  ["G", "echo dGVycmFncnVudCBhcHBseQ== | base64 -d | sh"],
  ["G", "python3 -c 'import os; os.system(\"terragrunt apply\")'"],
  ["G", "bun -e 'Bun.spawnSync([\"gcloud\",\"run\",\"deploy\"])'"],
  ["G", "git -c alias.x='!terragrunt apply' x"],
  ["G", "ssh host 'gcloud run deploy x'"],
  ["G", "mise x -- terragrunt apply"],
  ["G", "bunx nx run infra:apply"],
  ["G", "terragrunt exec -- gcloud run deploy x"],
  ["G", "bun --bun nx run infra:tg --args='apply'"],
  ["G", "watch -n 5 terragrunt apply"],
  ["G", "terragrunt apply 'unterminated"],
  ["A", "terragrunt plan"],
  ["A", "cd infra && bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west3/projects/matabar-prod/dns/matabar-online output name_servers"],
  ["A", "bun --bun nx run infra:bootstrap-plan"],
  ["A", "bun --bun nx run infra:bootstrap-plan -- -refresh-only"],
  ["A", "bun --bun nx run infra:plan"],
  ["A", "mise run check"],
  ["A", "cd infra && mise exec -- bun --bun nx affected -t fmt validate tflint trivy"],
  ["A", "terragrunt run --all --non-interactive -- validate -no-color"],
  ["A", "terragrunt state list"],
  ["A", "terragrunt hcl format --check"],
  ["A", "tofu fmt -check -recursive ."],
  ["A", "gcloud run services describe home --project=matabar-online-prod --region europe-west4"],
  ["A", "gcloud projects get-iam-policy matabar-online-prod --format=json"],
  ["A", "gcloud logging read 'resource.type=cloud_run_revision' --limit 20 --project=matabar-online-prod"],
  ["A", "gcloud auth list"],
  ["A", "gcloud config list"],
  ["A", "gcloud storage ls gs://matabar-prod-tfstate"],
  ["A", "gsutil ls gs://matabar-prod-tfstate"],
  ["A", "gh pr view 146"],
  ["A", "gh pr merge 150 --squash --delete-branch"],
  ["A", "gh api repos/matabar/matabar/actions/runs/1/pending_deployments"],
  ["A", "gh api -X GET search/issues -f q=repo:matabar/matabar"],
  ["A", "gh api graphql -f query='query { viewer { login } }'"],
  ["A", "gh workflow view deploy-home.yml"],
  ["A", "gh run list --workflow deploy.yml"],
  ["A", "gh secret list"],
  ["A", "git push -u origin feature/approval-gate-hook"],
  ["A", "git push --dry-run --force origin x"],
  ["A", "git log --oneline -5"],
  ["A", "grep -rn 'terragrunt apply' infra/README.md"],
  ["A", "rg gcloud AGENTS.md"],
  ["A", "git commit -m \"$(cat <<'EOF'\nfeat(repo): gate terragrunt apply and gcloud deploy\n\nDon't run terragrunt apply here.\nEOF\n)\""],
  ["A", "gh pr create --title 'feat(repo): x' --body 'Run terragrunt apply; gcloud run deploy'"],
  ["A", "echo terragrunt apply"],
  ["A", "cat <<EOF\nterragrunt apply\nEOF"],
  ["A", "ls -la && git status 2>&1 | head -5"],
  ["A", "bun .claude/hooks/approval-gate.ts < sample.json"],
  ["A", "for f in a b; do echo $f; done"],
  ["A", "gcloud --version"],
  ["A", "command -v terragrunt"],
  ["G", "bash .github/scripts/terragrunt-bootstrap.sh apply"],
  ["G", "sh -x .github/scripts/terragrunt-ci.sh"],
  ["G", "function f { terragrunt apply; }; f"],
  ["G", "echo apply | xargs terragrunt"],
  ["G", "echo infra:apply | xargs bun --bun nx run"],
  ["G", "echo 'terragrunt apply' | xargs -I{} sh -c '{}'"],
  ["G", "bash <(echo 'terragrunt apply')"],
  ["G", "source <(echo 'terragrunt apply')"],
  ["G", "bash -s < <(echo terragrunt apply)"],
  ["G", ". /dev/stdin <<< 'terragrunt apply'"],
  ["G", "echo 'terragrunt apply' | tee >(sh)"],
  ["G", "mise -C infra exec -- terragrunt apply"],
  ["G", "mise --cd infra x -- terragrunt apply"],
  ["G", "gh run rerun 123 --failed"],
  ["G", "gh pr merge --admin --squash 150"],
  ["G", "bun --bun node_modules/nx/bin/nx.js run infra:apply"],
  ["G", "pnpm nx run infra:apply"],
  ["G", "bun --eval='Bun.spawn([\"terragrunt\",\"apply\"])'"],
  ["G", "bun -pe 'Bun.spawnSync([\"tofu\",\"destroy\"])'"],
  ["G", "gh alias set dep 'api -X POST repos/x'"],
  ["G", "gh api graphql -F query=@mut.graphql"],
  ["G", "git -c remote.origin.mirror=true push"],
  ["G", "git push origin -f$(true)"],
  ["G", "alias t='terragrunt apply'"],
  ["A", "gh api --jq .data graphql -f query='query { viewer { login } }'"],
  ["A", "gcloud run services describe home --project=matabar-online-prod --region europe-west4 --format export"],
  ["A", "tofu test -h"],
  ["A", "gh run view 123 --log-failed"],
  ["A", "git ls-files | xargs grep -n gcloud"],
  ["A", "bash -n .github/scripts/require-workload-identity.sh"],
  ["A", "eval \"$(mise activate bash)\""],
];

describe("approval gate", () => {
  for (const [expected, command] of cases) {
    test(`${expected} ${JSON.stringify(command)}`, () => {
      expect(decide(command)).toBe(expected === "G" ? "ask" : "none");
    });
  }
  test("refuses where no prompt is shown", () => {
    expect(decide("bun --bun nx run infra:bootstrap-apply", "bypassPermissions")).toBe("deny");
    expect(decide("bun --bun nx run infra:bootstrap-apply", "dontAsk")).toBe("deny");
    expect(decide("bun --bun nx run infra:bootstrap-apply", "auto")).toBe("ask");
  });
  test("blocks on unreadable input", () => {
    const p = Bun.spawnSync(["bun", HOOK], { stdin: Buffer.from("not json") });
    expect(p.exitCode).toBe(2);
  });
});
