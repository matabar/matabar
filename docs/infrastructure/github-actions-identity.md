# GitHub Actions identity

`bootstrap/github-wif` is a bootstrap-tier unit with **local** state. Apply it
with your user credentials after the project and the state bucket. It creates a
Workload Identity pool and three CI service accounts (plus the app's runtime
account):

- `github-tf-plan` can read the project and the state bucket. Pull-request plans
  use it and do not lock state. It may also create the empty state of a new CI
  unit (see [State Backend](state-backend.md)).
- `github-tf-apply` can write state and lock it. Only a token minted for
  `refs/heads/main` in the `production` GitHub environment can impersonate it.
- `github-deploy-home` pushes the app image and deploys Cloud Run revisions.
  Only a token from the job in `.github/workflows/deploy-home.yml` on
  `refs/heads/main` can impersonate it, whether Deploy calls that file or it is
  dispatched (see [Cloud Run foundation](cloud-run-foundation.md)).

`github-tf-plan` and `github-tf-apply` get their state grants on every bucket in
`state_buckets`: only the state bucket since the old `europe-west3` one was
retired (see [State Backend](state-backend.md#moving-to-europe-west4)).

Each identity has its own pool provider (`github-plan`, `github-apply`,
`github-deploy`). The service accounts are bound to a mapped attribute, never to
`google.subject`: plan to `attribute.repository`, apply to
`attribute.environment` (mapped only by `github-apply`), deploy to
`attribute.job_workflow_ref` (mapped only by `github-deploy`). Google limits a
mapped `google.subject` to 127 bytes. This repository uses GitHub's immutable
OIDC subject (`repo:matabar@<owner id>/matabar@<repo id>:...`), so on a branch
push the `sub` claim is 45 bytes plus the ref, and a branch name over 71
characters (a Dependabot bump of a composite action, for example) does not fit
([#152](https://github.com/matabar/matabar/issues/152)). So `github-plan` maps
`google.subject` to `gh-run:<run_id>:<run_attempt>:<event_name>` (under 60
bytes, one value per run attempt): in Cloud Audit Logs a plan token's principal
shows that value instead of the branch, and the run id leads to the ref, actor
and workflow in GitHub. `github-apply` and `github-deploy` keep `assertion.sub`:
they accept only `refs/heads/main`, whose `sub` is at most 64 bytes. Changing a
provider's `google.subject` changes no access, as long as no binding uses
`principal://.../subject/...`; do not add one.

It also keeps the project roles of the deleted `firebase-adminsdk-fbsvc@`
removed (see
[Firebase service account and Hosting permissions](firebase-service-account.md)).

## Billing roles

A billing budget lives on the billing account, not on the project, so the
CI-applied billing budget of
[#491](https://github.com/matabar/matabar/issues/491) needs the CI identities to
hold roles on billing account `01840C-61ACE5-5FE73D` (`billing_account` in
`env.hcl`). The unit grants them with `google_billing_account_iam_member`
(`plan_billing_account_roles`, `apply_billing_account_roles`):

- `github-tf-plan` gets `roles/billing.viewer`, to read budgets in plans. It
  also shows the account's spend, cost data and IAM policy, so a pull-request
  branch in this repository could print them through a modified plan (fork pull
  requests get no credentials). That is accepted: it is the narrowest role that
  reads budgets.
- `github-tf-apply` gets `roles/billing.costsManager`, to create, change and
  delete budgets (it also views costs and manages cost exports).
- Neither can link or unlink projects, change payment settings or the account's
  IAM. A billing account outside an organization takes no custom roles, so these
  are the narrowest predefined roles.

The CI identities call the Budgets API with this project as the consumer, so
`billingbudgets.googleapis.com` is in `project_services`.

Applying the grants needs the owner's Billing Account Administrator role on the
account (the creator holds it). Owner steps after the pull request merges, on
the machine that holds the bootstrap state, with the dev shell and both `gcloud`
logins (see [Bootstrap and cutover](bootstrap.md)):

1. `git switch main && git pull`.
2. `bun --bun nx run infra:bootstrap-plan` and read the plans:
   - `project`: 1 to add (`billingbudgets.googleapis.com`).
   - `tfstate`: no changes.
   - `github-wif`: 2 to add, 0 to change, 0 to destroy
     (`google_billing_account_iam_member.plan["roles/billing.viewer"]` and
     `google_billing_account_iam_member.apply["roles/billing.costsManager"]`).
3. `bun --bun nx run infra:bootstrap-apply`, answering `yes` for each unit.
4. Check which APIs are now enabled (read-only):
   `gcloud services list --enabled --project=matabar-online-prod`, and report
   any that is not in `project_services`.

From the merge until that apply, `project-checks` reports
`billingbudgets.googleapis.com` as missing, so the daily drift plan opens or
updates its issue; the apply clears it. The budget itself is the
[Billing budget](billing-budget.md) unit. Planning a budget that does not exist
yet calls no Budgets API, so a missing grant or API shows only as a 403 in
Deploy's apply, and in every plan after that, once the budget exists.

## State and keys

CI never plans or applies this unit. There are no JSON service-account keys. The
GitHub repository variables that point CI at these identities (`WIF_PLAN_*`,
`WIF_APPLY_*`, `WIF_DEPLOY_*`) are managed by the GitHub unit from `env.hcl`
(see [GitHub repositories](github-repositories.md)). A change of a pool,
provider or service account id here must be matched there.

`bootstrap/github-wif/terraform.tfstate` is gitignored and copied to
`bootstrap-backup/` by the unit's `after_hook` (see
[Bootstrap and cutover](bootstrap.md)). Losing both copies means importing the
pool and service accounts.
