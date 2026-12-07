# Cloud Run foundation

Phase 1 of [#64](https://github.com/matabar/matabar/issues/64)
([#65](https://github.com/matabar/matabar/issues/65)) hosts the app `apps/home`
on Cloud Run in `europe-west4`. The prerequisites below sit in the two
bootstrap-tier units, so **the owner applies them locally and CI never does**.
The units that use them (Artifact Registry, the Cloud Run service, the domain
mappings) are CI-applied and exist now (see
[Cloud Run service](cloud-run-service.md)); on a rebuild, do these steps before
the CI-applied units.

What the bootstrap change contains:

- `projects/matabar-prod/project` enables `run.googleapis.com` and
  `artifactregistry.googleapis.com`.
- `bootstrap/github-wif` adds:
  - **Apply roles** `roles/artifactregistry.admin` and `roles/run.admin` for the
    apply service account, so the CI-applied units can create the repository and
    the service (including the public invoker binding). It gets **no**
    service-account admin role: CI must not be able to rewrite service-account
    IAM, including its own trust.
  - **Plan roles** `roles/run.viewer` and `roles/artifactregistry.reader` for
    the read-only plan service account, plus the custom role `planRunReader`
    (`run.domainmappings.get|list`,
    `artifactregistry.repositories.getIamPolicy`), so pull-request and drift
    plans of the Cloud Run units can refresh their resources. Without them those
    plans fail with 403.
  - **The runtime service account** `home-run`, created here; its roles are
    `homeAuthUsers` (see [Sign-in foundation](sign-in-foundation.md)) and
    `roles/datastore.user` on one database (see [Firestore](firestore.md)). The
    apply and deploy service accounts get `roles/iam.serviceAccountUser` on this
    one account only, so they can attach it to the Cloud Run service and deploy
    revisions as it; the later units need no further service-account grant. The
    Cloud Run unit refers to it by its fixed id (`home-run`), never by an
    output.
  - **A custom role** `runDomainMappingsAdmin`
    (`run.domainmappings.create|delete|get|list|update`) for the apply service
    account. Google documents that predefined Cloud Run roles do not cover
    domain mappings and names `Project > Editor`; the custom role keeps the
    grant narrow. The permission names could not be checked without credentials.
    If the apply fails with an invalid permission, correct
    `domain_mapping_permissions` in the module; as a last resort grant
    `roles/editor` to the apply service account instead (Trivy flags that as
    GCP-0007, so it would need an inline ignore with the reason).
  - **A deploy identity**: service account `github-deploy-home` and a provider
    `github-deploy` in the existing pool. The provider accepts only tokens from
    `refs/heads/main` of this repository whose `job_workflow_ref` is
    `.github/workflows/deploy-home.yml` (also when the Deploy workflow calls it
    as a reusable workflow: the token names the called file); the service
    account is bound to that workflow ref only (the plan and apply providers do
    not map `job_workflow_ref`, so their tokens cannot use it, and the deploy
    provider maps neither `repository` nor `environment`, so its tokens match
    neither the plan nor the apply binding). Neither the deploy workflow nor a
    workflow that calls it (only `deploy.yml`) may use the `pull_request_target`
    or `workflow_run` trigger, which run on the default branch and would satisfy
    the condition. It has no project roles: the repository and service grants
    are made by the units that create those resources. It never runs OpenTofu
    and does not use the `production` environment, so a merge to `main` that
    changes the app deploys it.

Owner steps, in order (done for the live project; repeat them on a rebuild):

1. Apply the two units with user credentials, as in
   [Bootstrap and cutover](bootstrap.md):

   ```bash
   bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/projects/matabar-prod/project apply
   bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/bootstrap/github-wif apply
   ```

   Read the plan first. For the first apply, the project unit should only add
   two services; `github-wif` should add the custom role, its IAM member, a
   second custom role (`planRunReader`) and its member, four project role
   members (two apply, two plan), the deploy and runtime service accounts, the
   deploy provider and its binding, and two act-as bindings on the runtime
   account. Nothing existing changes or is destroyed.

2. The `WIF_DEPLOY_PROVIDER` and `WIF_DEPLOY_SERVICE_ACCOUNT` repository
   variables are managed by the GitHub unit (see
   [GitHub repositories](github-repositories.md)); nothing is copied by hand.
3. Make the apply service account a verified owner of `matabar.online` with the
   Site Verification API (done for `matabar.online` on 2026-12-02; a one-time
   fact, see [Outside code](outside-code.md)). Cloud Run only lets a verified
   owner create a domain mapping, and the API verifies the domain for the
   service account itself, so no Search Console sign-in is involved.
   `siteverification.googleapis.com` is enabled by the project unit.
   Impersonating the apply service account needs
   `roles/iam.serviceAccountTokenCreator` on it, which nobody holds: add it for
   the owner in `github-wif` in a pull request (a binding with an IAM condition
   that expires), apply, make the calls, and remove it in a second pull request
   (on 2026-12-02 it was added and removed with `gcloud` instead; see
   [Outside code](outside-code.md)). As the apply service account (with the
   OAuth scope `https://www.googleapis.com/auth/siteverification`), request a
   token for the domain (`getToken` with `verificationMethod: DNS_TXT`, site
   type `INET_DOMAIN`), publish the returned value in the DNS unit's `apex_txt`
   record set in a pull request (`site_verification_txt`; a second token goes
   into the same set's `rrdatas`; see [DNS](dns.md)), and once the Deploy has
   applied it call `webResource.insert?verificationMethod=DNS_TXT` with the site
   `{"type": "INET_DOMAIN", "identifier": "matabar.online"}`. The token is tied
   to the verifying identity: do not use one shown to another account. The
   ownership itself is not in code and stays a one-time fact (decided
   2026-12-03; see [Outside code](outside-code.md)).

   **Keep the apex TXT record.** It is the proof of ownership; deleting it can
   end the verification, and the next apply of a mapping would fail. It was
   first added by hand (2026-12-02) and is now the `apex_txt` record set of the
   DNS unit, adopted with an `import` block
   ([#100](https://github.com/matabar/matabar/issues/100)). Never remove its
   value from `site_verification_txt`. `siteverification.googleapis.com` is in
   `project_services` in `infra/live/prod/env.hcl` (see
   [Outside code](outside-code.md)).

4. Tell the orchestrating session or the pull request that this is done. The
   apply refreshes the copy of `github-wif/terraform.tfstate` under
   `bootstrap-backup/` by itself (see [Bootstrap and cutover](bootstrap.md)).

Cloud Run domain mappings are a preview feature; `europe-west4` is a supported
region.
