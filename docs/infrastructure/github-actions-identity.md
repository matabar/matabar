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

CI never plans or applies this unit. There are no JSON service-account keys. The
GitHub repository variables that point CI at these identities (`WIF_PLAN_*`,
`WIF_APPLY_*`, `WIF_DEPLOY_*`) are managed by the GitHub unit from `env.hcl`
(see [GitHub repositories](github-repositories.md)). A change of a pool,
provider or service account id here must be matched there.

`bootstrap/github-wif/terraform.tfstate` is gitignored and copied to
`bootstrap-backup/` by the unit's `after_hook` (see
[Bootstrap and cutover](bootstrap.md)). Losing both copies means importing the
pool and service accounts.
