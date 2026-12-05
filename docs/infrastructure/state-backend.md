# State backend

All units store state in the GCS bucket named by `state_bucket` in
`infra/live/prod/env.hcl` (`matabar-online-prod-tfstate`, in `europe-west4`).
`infra/root.hcl` reads that value; a unit's state key is its path under `infra/`
(`live/.../default.tfstate`), so moving a unit's directory moves its state key
too. The bucket blocks public access, uses uniform bucket-level access, and
keeps object versions. Two lifecycle rules prune them: a noncurrent version is
deleted once 10 newer versions exist, and every noncurrent version is deleted 90
days after it became noncurrent (the only rule that removes the history of a
deleted object, such as the state of a removed unit). The bucket's 7-day soft
delete still lets a version deleted by these rules be restored for a week. These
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

## Moving to europe-west4

Everything runs in `europe-west4`, so the state moved there too
([#253](https://github.com/matabar/matabar/issues/253), done). A bucket's
location cannot change, and Cloud Storage's in-place bucket relocation needs a
paid Storage Intelligence configuration and is a one-off command, so the state
moved to a new bucket made in code, `matabar-online-prod-tfstate` (named after
the project id rather than a region), with the same module and settings as the
old `europe-west3` bucket, `matabar-prod-tfstate`. It took four pull requests:

1. **New bucket (#255).** The unit `europe-west4/bootstrap/tfstate` created the
   bucket, and `bootstrap/github-wif` gave the plan and apply identities the
   same grants on it as on the old one (`state_buckets`).
2. **Switch (#285).** `state_bucket` became the new bucket, every unit moved
   under `europe-west4/` (a unit's state key is its path), and the provider
   default region became `europe-west4`. Before the merge, the owner ran a
   one-off local target that copied every state object to its new key, moved the
   local state of the moved bootstrap units, and checked each copy; the pull
   request's plan then showed no changes for every unit.
3. **Retire (#291).** The old bucket lost its CI grants, and its unit lifted
   `prevent_destroy` with an override file and set `force_destroy`. The owner
   applied and then destroyed it locally; a hook first copied every live object
   of the old bucket into the state bucket under `retired/matabar-prod-tfstate/`
   (outside `live/`, so CI never treats it as state), and the unit's last local
   state is under `bootstrap-backup/retired/` in the state bucket.
4. **Clean up.** The old unit, its `env.hcl` value, the `europe-west3/` tree and
   the one-off state move target were deleted.
