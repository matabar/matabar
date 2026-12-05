# State backend

All units store state in the GCS bucket named by `state_bucket` in
`infra/live/prod/env.hcl` (`matabar-prod-tfstate`). `infra/root.hcl` reads that
value. The bucket blocks public access, uses uniform bucket-level access, and
keeps object versions. Two lifecycle rules prune them: a noncurrent version is
deleted once 10 newer versions exist, and every noncurrent version is deleted 90
days after it became noncurrent (the only rule that removes the history of a
deleted object, such as the state of a removed unit). The bucket's 7-day soft
delete still lets a version deleted by these rules be restored for a week. These
bootstrap-tier units keep their state **local** to avoid a chicken-and-egg
dependency on the bucket:

- `projects/matabar-prod/project` (the project must exist before the bucket)
- `bootstrap/tfstate` (creates the bucket itself; two units while the state
  moves, see below)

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

## Moving to europe-west4

Everything else runs in `europe-west4`, so the state moves there too
([#253](https://github.com/matabar/matabar/issues/253)). A bucket's location
cannot change, and Cloud Storage's in-place bucket relocation needs a paid
Storage Intelligence configuration and is a one-off command, so the state moves
to a new bucket made in code: `next_state_bucket` in `infra/live/prod/env.hcl`
(`matabar-online-prod-tfstate`, named after the project id rather than a
region), created by the bootstrap unit
`infra/live/prod/gcp/europe-west4/bootstrap/tfstate` with the same module and
settings as the old one. It takes three pull requests:

1. **New bucket (this step).** The unit creates the bucket, and
   `bootstrap/github-wif` gives the plan and apply identities the same grants on
   it as on the old bucket (`state_buckets`; `moved` blocks keep the existing
   grants). Nothing reads or writes state there yet; until the switch, the new
   unit backs its own local state up into the new bucket. After the merge, the
   owner runs `bun --bun nx run infra:bootstrap-apply` once
   ([Bootstrap](bootstrap.md)).
2. **Switch.** `state_bucket` becomes the new bucket, the units under
   `europe-west3/` move under `europe-west4/` (a unit's state key is its path),
   and the provider default region becomes `europe-west4`. A local target copies
   every state object to its new key and moves the local bootstrap state files;
   the pull request's own plan must show no changes for every unit before it
   merges.
3. **Retire.** The old bucket's unit, its grants and the `europe-west3/` tree
   go, and the owner's bootstrap apply deletes the old bucket.
