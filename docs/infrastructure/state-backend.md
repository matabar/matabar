# State backend

All units store state in the GCS bucket named by `state_bucket` in
`infra/live/prod/env.hcl` (`matabar-prod-tfstate`). `infra/root.hcl` reads that
value. The bucket blocks public access, uses uniform bucket-level access, and
keeps object versions. Two lifecycle rules prune them: a noncurrent version is
deleted once 10 newer versions exist, and every noncurrent version is deleted 90
days after it became noncurrent (the only rule that removes the history of a
deleted object, such as the state of a removed unit). The bucket's 7-day soft
delete still lets a version deleted by these rules be restored for a week. Two
bootstrap-tier units keep their state **local** to avoid a chicken-and-egg
dependency on the bucket:

- `projects/matabar-prod/project` (the project must exist before the bucket)
- `bootstrap/tfstate` (creates the bucket itself)

**A new CI unit needs no hand step for its state.** On the first `init` of a
unit with no state, the gcs backend writes an empty `default.tfstate`: it
creates `<prefix>/default.tflock`, creates `<prefix>/default.tfstate` and
deletes the lock, even with `-lock=false`. The first plan of a new unit runs as
`github-tf-plan`, so `bootstrap/github-wif` gives that identity exactly this, on
the state bucket and nothing else
([#100](https://github.com/matabar/matabar/issues/100), gap 14, owner decision
2026-12-03):

- custom role `stateSeedCreator` (`storage.objects.create`), with the IAM
  condition `live/**/default.tfstate` or `live/**/default.tflock`;
- custom role `stateLockRemover` (`storage.objects.delete`), with the IAM
  condition `live/**/default.tflock`.

It cannot overwrite or delete an existing state: GCS needs
`storage.objects.delete` on an object to overwrite it, and the plan identity has
that only for lock objects. `bootstrap-backup/` is outside `live/`. The
remaining risk, accepted by the owner, is that code in a plan job could delete
or create a lock object, and so break the lock of a running apply or block
applies until `force-unlock`; plan jobs run only for the owner's branches and
Dependabot, and applies are serialized by the Deploy workflow's concurrency
group. IAM conditions on a bucket need uniform bucket-level access, which the
bucket has. A new custom role takes a moment before a binding accepts it (the
first apply failed with "Role ... does not exist in the resource's hierarchy"),
so the module waits 60 seconds (`time_sleep`, `hashicorp/time`) between creating
the two roles and binding them; a rebuild converges in one apply.
