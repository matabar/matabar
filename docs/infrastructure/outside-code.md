# Outside code: one-time facts and decisions

[#100](https://github.com/matabar/matabar/issues/100) inventoried everything in
this stack that exists, or was removed, because someone used the console,
`gcloud`, `gh` or a REST call instead of OpenTofu. Adopted into code so far: the
apex TXT record, the API set (with a drift check), Firebase on the project and
its Hosting site, the deleted `firebase-adminsdk-fbsvc@` account and its removed
role grants, the backup of the bootstrap state, CI's GitHub token (two GitHub
Apps instead of a personal access token), the repository variables CI reads
(`WIF_*`, the Apps' client IDs), and the repository's security settings, Actions
permissions and labels. Also in code since then: the default Compute service
account's deletion, the seeding of a new CI unit's state (no hand `init`), and
Nx targets for the bootstrap units. What remains outside code is below, each
with the owner's decision, except the third-party GitHub Apps below, whose
decisions are open ([#492](https://github.com/matabar/matabar/issues/492)).
These items change only by their documented steps. Anything new that is made by
hand is brought into code (with an `import` block where something exists), never
left as it is.

## One-time facts (nothing to adopt)

Rebuilding the project repeats them; the drift plan cannot see them.

- **`initializeAuth`** (owner, `curl`, 2026-12-02). It enabled Identity Platform
  and, as a side effect, added Firebase to the project. The configuration is
  imported by `identity-platform`
  ([#92](https://github.com/matabar/matabar/pull/92)), Firebase by the project
  unit.
- **Site Verification ownership** of `matabar.online` by `github-tf-apply@`
  (`getToken` and `webResource.insert`, 2026-12-02; see
  [Cloud Run foundation](cloud-run-foundation.md), step 3). The TXT record is
  code; the ownership stays a one-time fact (decided 2026-12-03):
  `google_site_verification_web_resource` can be read only by a verified owner
  of the property, and Site Verification has no read-only role, so the plan
  identity would need full ownership (it could add and remove owners) to plan
  it. For it, the owner held `roles/iam.serviceAccountTokenCreator` on the apply
  service account from 11:01 to 11:04 that day (added and removed with
  `gcloud`); none remains.
- **`siteverification.googleapis.com`** was first enabled with `gcloud`
  (2026-12-02); it is now in `project_services`.
- **The Firebase auto-created browser key** was deleted with
  `gcloud services api-keys delete` (2026-12-02); Google purges it 30 days later
  (see [Sign-in](sign-in.md)).
- **`cloud-run/home-domain`** was destroyed with a local `terragrunt destroy`
  before its unit was deleted
  ([#66](https://github.com/matabar/matabar/issues/66)). Through OpenTofu, but
  run by hand, because CI never destroys a removed unit.
- **Removals with `gcloud` during the cleanup of
  [#95](https://github.com/matabar/matabar/issues/95)** (2026-12-02):
  `roles/editor` was removed from the default Compute Engine service account and
  the account was deleted; four service agent bindings were removed (Compute
  twice: `compute.serviceAgent` and `compute.instanceGroupManagerServiceAgent`;
  Container Registry; Pub/Sub); 26 APIs were disabled (`compute`,
  `containerregistry`, `pubsub`, the BigQuery family and others; list in #95).
  These come back only if their APIs are enabled again, which the
  `project-checks` drift check reports. The project unit records the deletion in
  code (`google_project_default_service_accounts`, see
  [Project identity](project-identity.md)).
- **The Firebase service agent's edit of the Web OAuth client** (2026-12-07
  21:03 UTC). Creating `google_firebase_web_app.home` through OpenTofu made
  Firebase's service agent enable `fcmregistrations`, `firebaseappdistribution`
  and `firebaseinstallations` (adopted into `project_services`,
  [#434](https://github.com/matabar/matabar/pull/434)) and update the console
  Web OAuth client (`UpdateClientWithMask`). No API reads that client, so the
  change is not visible; the client stays the
  [console exception](console-exception.md), and its settings are checked there
  if Google sign-in breaks.
- **The billing account** `01840C-61ACE5-5FE73D` was created by hand in the
  Google Cloud console, before this repository. The Cloud Billing API cannot
  create a billing account for a personal Google account (creating one is
  limited to reseller subaccounts), so there is nothing to adopt. The project
  unit links the project to it, `bootstrap/github-wif` grants the CI identities
  their roles on it, and the [`billing-budget`](billing-budget.md) unit keeps a
  budget on it (see
  [GitHub Actions identity](github-actions-identity.md#billing-roles),
  [#491](https://github.com/matabar/matabar/issues/491)); the role that linking
  needs is in [Bootstrap and cutover](bootstrap.md) ("What cannot be done in
  this repository").

## Not in code (no API, or kept out by decision)

- **Google Auth Platform and the OAuth client**: see
  [The one console exception](console-exception.md) (decided by the owner,
  [#67](https://github.com/matabar/matabar/issues/67)).
- **GitHub Apps** `matabar-infra-plan` and `matabar-infra-apply`, owned by
  `matabar`, private, installed on `matabar/matabar` only, with the permissions
  in [GitHub repositories](github-repositories.md) (decided 2026-12-03; they
  replaced the fine-grained personal access token `GH_ADMIN_TOKEN`, which was
  deleted and revoked the same day). GitHub has no API to register an App or
  create its private key, and a `github_actions_secret` would put the key in
  state. The keys are environment secrets, so only jobs on `main` can read them:
  `GH_PLAN_APP_PRIVATE_KEY` in `github-plan` (drift and Deploy plans),
  `GH_APPLY_APP_PRIVATE_KEY` in `production` (the Deploy apply). Both
  environments are created by the GitHub unit. The client IDs are the repository
  variables `GH_PLAN_APP_CLIENT_ID` and `GH_APPLY_APP_CLIENT_ID`, managed by the
  GitHub unit (see [Actions variables](github-repositories.md)); on a new App,
  put its client ID there in a pull request. To create one, open
  `https://github.com/settings/apps/new` with the name, `public=false` and the
  permissions as URL parameters (plan App
  `administration=write&actions=read&issues=read`, apply App
  `administration=write&actions=read&issues=write`; set Variables in the form,
  and leave the webhook's "Active" box unticked), create it, generate a private
  key, install it on `matabar/matabar` only, then store the keys without
  printing them:

  ```bash
  gh secret set GH_PLAN_APP_PRIVATE_KEY --repo matabar/matabar --env github-plan < <downloaded .pem>
  gh secret set GH_APPLY_APP_PRIVATE_KEY --repo matabar/matabar --env production < <downloaded .pem>
  ```

  Delete the `.pem` files afterwards. Rotation: generate a new key on the App's
  page, store it with the same `gh secret set`, re-run the Deploy workflow, then
  delete the old key on the App's page.

- **The registrar (Namecheap)**: the four Cloud DNS name servers and the DS
  record (key tag, algorithm 13, digest type 2) were entered in Namecheap's web
  UI. The `namecheap/namecheap` provider has no DS resource, and its API only
  answers allow-listed client IPs, so it cannot run in CI. Both change only when
  the zone is recreated or its key-signing key rotates; `dnssec_ds_records` (DNS
  unit output) gives the DS values. Decided 2026-12-03: both stay manual. A
  local-only unit for the name servers would need a Namecheap API key and an IP
  allow-list, both made by hand, for values that almost never change.
- **The provider fork's apply**:
  `infra/live/prod/github/terraform-provider-github` is code, but it is applied
  only by the owner with their own `gh` token and is left out of CI `plan` and
  `apply`, so the drift plan does not cover it
  ([#399](https://github.com/matabar/matabar/issues/399)). A GitHub App
  installation token cannot create a repository under a personal account, and
  both Apps stay installed on `matabar/matabar` only (decided 2026-12-07). Run
  its `plan` locally to check it for drift (see
  [GitHub repositories](github-repositories.md#the-provider-fork)).
- **The HSTS preload list entry** for `matabar.online`
  ([#201](https://github.com/matabar/matabar/issues/201)). The owner decided on
  2026-12-07 to send `preload` (see
  [Security headers](../apps/home.md#security-headers), "HSTS preload"). Joining
  the list is one submission on the web form at
  [hstspreload.org](https://hstspreload.org/), which has no API and no provider
  resource; the owner makes it once the header with `preload` is live, and the
  same page shows the domain's status. Leaving the list is that site's removal
  form after `preload` is dropped from the header, and takes months.
- **The creator's `roles/owner`** on the project, granted by Google at creation.
  The member is an email address, which this public repository does not hold. It
  is the break-glass access to everything else. Decided 2026-12-03: it stays the
  creator grant, outside code.

## Re-check ([#493](https://github.com/matabar/matabar/issues/493))

The owner's `gh` and `gcloud` ran the same read-only inventory again on
2026-12-18, for both repositories and the project, with the Admin Activity audit
log since 2026-12-03. Every resource and binding found is in code, a resource or
binding Google manages (service agents, the system Workload Identity pools, the
legacy bucket roles), or already listed on this page, except the label below;
the audit log shows no change by a person outside OpenTofu. Findings:

- The `docs-context` label on `matabar/matabar` had been made by hand; it is now
  in `issue_labels` (see [GitHub repositories](github-repositories.md)).
- The Firebase service agent's edit of the Web OAuth client (above).
- `billingbudgets.googleapis.com` was in `project_services` but not yet enabled;
  the owner's apply of the project unit after
  [#494](https://github.com/matabar/matabar/pull/494) enabled it, for the
  [Billing budget](billing-budget.md) unit.
- Identity Platform tenants could not be listed (the request returned 400), so
  their absence is unconfirmed. Nothing here uses multi-tenancy: the code
  creates no tenant, and sign-in uses the project-level configuration, so a
  tenant would serve nothing. No decision is needed.

The full results are on the issue.

## Third-party GitHub Apps ([#492](https://github.com/matabar/matabar/issues/492))

GitHub has no API or provider resource that installs an App on a personal
account's repositories, so these installations are not in code and the drift
plan cannot see them. They are recorded here from the owner's installed Apps
page (read on 2026-12-18; the owner's `gh` token cannot list them, because
`GET /user/installations` accepts only a user token issued through a GitHub
App). The owner installed each one. Four of them have **all repositories**
selected, so they reach `matabar/matabar` and
`matabar/terraform-provider-github` and every future repository; the two Apps
this repository owns are on `matabar/matabar` only (above), and Scalr is on
`matabar/yapi` only.

| App                 | Installed  | Repositories     | Permissions                                                                                                                                                                                | Why it is there                          | Decision                                               |
| ------------------- | ---------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- | ------------------------------------------------------ |
| Claude              | 2026-11-16 | All repositories | Read: Dependabot alerts, administration, commit statuses, merge queues, metadata. Write: actions, checks, code, discussions, issues, pull requests, repository creation, hooks, workflows. | Claude Code sessions and project threads | Kept: the agents open the pull requests through it     |
| Cursor              | 2025-07-09 | All repositories | Read: actions, commit statuses, deployments, metadata, packages, pages. Write: checks, code, discussions, issues, pull requests, workflows. A permission update is waiting for review.     | Cursor background agents                 | Open                                                   |
| GitHub Learning Lab | 2021-05-08 | All repositories | Read: checks, metadata, hooks. Write: administration, code, commit statuses, deployments, issues, pages, pull requests, repository projects, workflows.                                    | Courses of the retired Learning Lab      | Open: probably unused, with write access to everything |
| Linear              | 2026-04-05 | All repositories | Read: checks, metadata. Write: issues, pull requests.                                                                                                                                      | Linear's issue and pull request links    | Open                                                   |
| Scalr               | 2024-06-26 | `matabar/yapi`   | Read: code, metadata. Write: commit statuses, pull requests, hooks. A permission update is waiting for review.                                                                             | A different repository                   | Out of scope: neither repository here is selected      |

"Open" means the owner has not recorded a decision; the answer goes on
[#492](https://github.com/matabar/matabar/issues/492) and then here. Narrowing a
selection or uninstalling an App is done on the App's page under
`https://github.com/settings/installations` ("Configure"); it is not code.

To check the list again, open that page and compare each App's repository
selection and permissions with the table. A new installation, a widened
selection or an accepted permission update is added here in the same change that
needs it. Whether a scheduled job should compare the installations with this
list is open on the issue: it would need a user token issued through a GitHub
App, which no workflow holds today.

## Decisions ([#100](https://github.com/matabar/matabar/issues/100))

What the owner decided for each gap the inventory left open (2026-12-03):

- **Site Verification web resource** (gap 2): stays a one-time fact (above).
- **`firebase-adminsdk-fbsvc@`** (gap 5,
  [#95](https://github.com/matabar/matabar/issues/95) 3.1): deleted, with both
  role bindings removed (see
  [Firebase service account and Hosting permissions](firebase-service-account.md)).
- **The deleted default Compute service account** (gap 7): stated in code in the
  project unit (`google_project_default_service_accounts`, see
  [Project identity](project-identity.md)).
- **`roles/owner`** (gap 8): stays the creator grant (above).
- **CI's GitHub token** (gap 10): two GitHub Apps replaced `GH_ADMIN_TOKEN`
  (above, and [GitHub repositories](github-repositories.md)).
- **Registrar name servers** (gap 12): stay manual with the DS record (above).
- **The state move to `europe-west4`**
  ([#253](https://github.com/matabar/matabar/issues/253)): before the switch
  merged, the owner ran a one-off local target once (since removed), which
  copied every state object to the new bucket with `gcloud storage cp` and moved
  the local state of the project and `github-wif` units to their new
  directories. Retiring the old bucket copied its objects into the state bucket
  once, from the destroy's hook (`gcloud storage rsync`). Neither changed a
  cloud resource; creating and deleting the buckets was code (see
  [State Backend](state-backend.md#moving-to-europe-west4)).
- **Seeding the state of a new CI unit** (gap 14): the plan identity creates a
  new unit's empty state through two conditional custom roles (see
  [State Backend](state-backend.md)); no hand `init`.
- **The bootstrap tier** (gap 15): stays local and owner-applied, backed up
  automatically, run in order by `infra:bootstrap-plan` /
  `infra:bootstrap-apply` (see [Bootstrap and cutover](bootstrap.md)); no
  scheduled local plan. Its state moves only with its units' directories, as in
  the one move of #253 (above).
