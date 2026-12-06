# Cloud Run service (`home`)

Two CI-applied units in `europe-west4` (see
[Cloud Run foundation](cloud-run-foundation.md) for the bootstrap prerequisites
they rely on):

- `artifact-registry`: the Docker repository `home`. The deploy service account
  may push (`roles/artifactregistry.writer` on this repository only). Cleanup
  policy: keep the 10 most recent versions, delete anything older than 30 days.
  Reading is the Cloud Run service agent's job; it works in the same project
  without a grant.
- `cloud-run/home`: the Cloud Run v2 service `home`: scale to zero, at most 2
  instances, 1 CPU and 1 Gi (the module's default of 512 Mi is too little for
  the [profile photo pipeline](../apps/home.md#profile-photos)), runs as the
  runtime service account `home-run` (created by `github-wif`; its roles are
  `homeAuthUsers` and `roles/datastore.user` on the `(default)` Firestore
  database, see [Firestore](firestore.md)). **Unauthenticated invocations are
  allowed on purpose** (`allUsers` has `roles/run.invoker`): it is a public
  website. The Trivy checks in this repository have nothing for Cloud Run, so no
  exception is needed; if a future Trivy version adds one, put a single inline
  `#trivy:ignore` with this reason on that resource. The deploy service account
  gets `roles/run.developer` on this service only (it cannot change its IAM
  policy).

**Who owns the running image.** OpenTofu creates the service with Google's
public `hello` image as a placeholder and ignores later changes to the image,
revision name and client fields (`lifecycle.ignore_changes`). The deploy
workflow (`.github/workflows/deploy-home.yml`) builds `apps/home`, pushes it to
this repository tagged with the commit and deploys it as a new revision. A plan
therefore stays clean after each deploy, and an OpenTofu apply never rolls the
site back to the placeholder. The same holds for a rollback (`deploy-home.yml`
dispatched with `image_tag`, see [home docs](../apps/home.md#roll-back)): it
only deploys an older image as a new revision. The module sets no `traffic`
block and the rollback does not change traffic, so it stays "latest revision,
100 %"; the extra service labels the deploy action sets (`managed-by`,
`commit-sha`) are not drift, because the provider manages only the labels in the
configuration. Do not move traffic by hand or with `revision_traffic`: a pinned
revision would stop later deploys from going live. Everything else about the
service (scaling, CPU, memory, ingress, IAM) is OpenTofu's and is changed here.

The service ran from the placeholder until the first deploy (the deploy
workflow, run once from the Actions tab).

## Production addresses `matabar.online` and `www.matabar.online`

Phase 2 of [#64](https://github.com/matabar/matabar/issues/64)
([#66](https://github.com/matabar/matabar/issues/66)). `cloud-run/apex-domain`
and `cloud-run/www-domain` map the apex and `www` to the service `home`. The
apply service account is already a verified owner of `matabar.online`, so they
need no owner step. (Their remote state was seeded by hand with `init` before
the plan identity could create a new unit's state; see
[State Backend](state-backend.md).)

The mappings were created before the cutover, while DNS still pointed at the old
host. Their `resource_records` list the records the DNS unit publishes; the
cutover copied them. Google issues each managed certificate only after DNS
points at it, so HTTPS on the apex fails for roughly 15 to 40 minutes after the
cutover apply (plus resolver caching of the old records, TTL 3600). `www` is
served by the same app, which redirects it to the apex (see
[home docs](../apps/home.md)).

## Retired: the static host and the preview address

Phase 2 of [#64](https://github.com/matabar/matabar/issues/64)
([#66](https://github.com/matabar/matabar/issues/66)) retired the former static
hosting of the site and the temporary preview address `home.matabar.online`. The
DNS unit lost the `home` CNAME and the challenge TXT record, the GitHub unit
lost its static-hosting resources and the `terraform_data` helper, and the
`cloud-run/home-domain` unit was deleted. CI never destroys a removed unit, so
the mapping was destroyed by hand with `terragrunt destroy` before the unit was
deleted. The apply service account was already a verified owner of
`matabar.online`, which is what the apex and `www` mappings need. The units
refer to the runtime and deploy service accounts by their fixed addresses in
`infra/live/prod/env.hcl`, never by `github-wif` outputs (that unit has local
state), and list the bootstrap units in `dependencies` for ordering only.
