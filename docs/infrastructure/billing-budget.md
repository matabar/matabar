# Billing budget

The `billing-budget` unit keeps a monthly budget on billing account
`01840C-61ACE5-5FE73D` that counts the spend of `matabar-online-prod` only, so a
runaway Cloud Run, Firestore or Artifact Registry bill sends an alert before it
shows on the invoice ([#491](https://github.com/matabar/matabar/issues/491)).
Deploy applies it after merge, like every other CI-applied unit.

## What it creates

One `google_billing_budget` (module `infra/modules/gcp/billing-budget`), named
`matabar-online-prod monthly`:

- **Amount**: 10 a calendar month, in the billing account's own currency (the
  module sets no currency code), credits included. Change `monthly_amount` in
  the unit.
- **Alerts**: at 50%, 90% and 100% of actual spend, and at 100% of forecast
  spend for the month (the module's `actual_spend_thresholds` and
  `forecast_spend_thresholds`).
- **Recipients**: the billing account's administrators and users, Google's
  default recipients. No email address or notification channel is committed to
  this public repository. Adding a Pub/Sub topic or a Cloud Monitoring channel
  would need `all_updates_rule` and an address or topic outside this page.

A budget only alerts; it never caps spend or turns anything off.

## What it needs

The prerequisites came in [#494](https://github.com/matabar/matabar/pull/494)
and are bootstrap-tier, applied by the owner:

- `billingbudgets.googleapis.com` in `project_services`
  ([Project identity](project-identity.md)). The CI identities are service
  accounts of this project, so the Budgets API bills their calls to it; the
  provider needs no quota-project override.
- `roles/billing.viewer` for the plan identity and `roles/billing.costsManager`
  for the apply identity on the billing account
  ([GitHub Actions identity](github-actions-identity.md#billing-roles)).

A plan that only creates the budget calls no Budgets API, so it passes even
without these. Deploy's first apply is what proves them; once the budget exists,
every plan reads it and needs the plan identity's role.

The unit lists `project` and `bootstrap/github-wif` in `dependencies` for
ordering only, and takes the billing account and the project number from
`infra/live/prod/env.hcl`. The budget filter names the project by number,
because the Budgets API stores it that way and an id would show as a change in
every plan.

## Undo

Deleting the unit alone leaves the budget live: CI never plans or applies a unit
deleted in the range ([Plan, deploy and drift](plan-deploy-drift.md), "Unit
selection"). Undo it in two pull requests instead:

1. Remove the `google_billing_budget` resource from the module and keep the
   unit. Deploy then plans 1 to destroy and refuses it, so the owner runs Deploy
   by hand with `allow_destroy`
   ([Plan, deploy and drift](plan-deploy-drift.md)).
2. Once that apply has run, delete the unit and the module.
