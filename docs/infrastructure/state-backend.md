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
- `bootstrap/tfstate` (creates the bucket itself; a second unit holds the old
  `europe-west3` bucket while it is retired, see below)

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
to a new bucket made in code: `state_bucket` in `infra/live/prod/env.hcl`
(`matabar-online-prod-tfstate`, named after the project id rather than a region;
the old one is `old_state_bucket`, `matabar-prod-tfstate`), created by the
bootstrap unit `infra/live/prod/gcp/europe-west4/bootstrap/tfstate` with the
same module and settings as the old one. It takes four pull requests:

1. **New bucket (done, #255).** The unit creates the bucket, and
   `bootstrap/github-wif` gives the plan and apply identities the same grants on
   it as on the old bucket (`state_buckets`; `moved` blocks keep the existing
   grants). Nothing reads or writes state there yet; until the switch, the new
   unit backs its own local state up into the new bucket. After the merge, the
   owner runs `bun --bun nx run infra:bootstrap-apply` once
   ([Bootstrap](bootstrap.md)).
2. **Switch (done, #285).** `state_bucket` becomes the new bucket, every unit
   under `europe-west3/` but the old bucket's own moves under `europe-west4/` (a
   unit's state key is its path), and the provider default region becomes
   `europe-west4`. Before the pull request merges, the owner checks out its
   branch and runs `bun --bun nx run infra:state-move` from `infra/` (the
   approval gate asks first, like an apply). The target
   (`.github/scripts/state-move.sh`, local only, with the owner's `gcloud`
   login):
   - copies every state object under `live/` from the old bucket to its new key
     in the new bucket, refusing while a lock is held;
   - never overwrites a state of another lineage or a newer serial, and replaces
     only an empty seed (written by the pull request's first plan, see above) or
     an older serial of the same state;
   - moves the local state of `projects/matabar-prod/project` and
     `bootstrap/github-wif` to their new directories and backs it up to
     `bootstrap-backup/` in the new bucket;
   - checks that every copy has the same bytes, lineage and serial as its
     source; running it again checks and skips what is in place.

   Then the pull request's plan runs again and must show no changes for every
   unit, and `infra:bootstrap-plan` must show none for the bootstrap units,
   before it merges. An apply on `main` between the copy and the merge writes to
   the old bucket only; if one runs, run the target again (the newer serial
   replaces the copy) before the plan. After the merge, Deploy plans the moved
   units against the copied state, so it applies nothing, and the old keys are
   removed units, which Deploy never destroys.

3. **Retire (this step).** The old bucket loses its CI grants and is deleted in
   code; see below.
4. **Clean up.** Once the owner has destroyed the bucket, a last pull request
   deletes its unit, `old_state_bucket`, the `europe-west3/` tree and the
   one-off `infra:state-move` target.

## Retiring the old bucket

The old bucket's unit, `infra/live/prod/gcp/europe-west3/bootstrap/tfstate`,
stays in code only long enough to delete the bucket, because OpenTofu needs the
unit's code and local state to destroy it. The module keeps `prevent_destroy` on
every state bucket; this unit alone generates an override file
(`retire_override.tf`) that lifts it, and sets `force_destroy`, so the destroy
also deletes the objects and their versions. The provider reads `force_destroy`
from state when it destroys, so an apply has to write it first. The unit is not
in `infra:bootstrap-plan` or `infra:bootstrap-apply`, so no routine run
recreates the bucket. `bootstrap/github-wif` grants CI only on the state bucket
now (`state_buckets`), and its `moved` blocks for the old grants are gone.

After the merge, the owner runs from `infra/`, in this order:

<!-- markdownlint-disable MD013 -->

```bash
bun --bun nx run infra:bootstrap-plan    # github-wif: 6 grants on the old bucket to destroy; project and tfstate: no changes
bun --bun nx run infra:bootstrap-apply
bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west3/bootstrap/tfstate apply     # 1 to change: force_destroy false -> true
bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west3/bootstrap/tfstate destroy   # 1 to destroy: google_storage_bucket.bucket
```

<!-- markdownlint-enable MD013 -->

The grants go first, so the destroy never leaves CI bindings on a missing
bucket. The destroy's `final_backup` hook first copies every live object of the
old bucket (the old state keys under `live/` and its `bootstrap-backup/`) into
the state bucket under `retired/matabar-prod-tfstate/`, outside `live/`, and a
failed copy stops the destroy; noncurrent versions are not copied. The unit's
own local state is backed up to
`bootstrap-backup/retired/europe-west3/bootstrap/tfstate/terraform.tfstate` in
the state bucket. Until the last pull request deletes the unit, do not apply it
again: that would recreate an empty bucket.
