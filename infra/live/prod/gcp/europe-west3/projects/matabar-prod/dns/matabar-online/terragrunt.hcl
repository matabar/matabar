include "root" {
  path = find_in_parent_folders("root.hcl")
}

include "provider" {
  path = "${get_repo_root()}/infra/live/prod/gcp/provider.hcl"
}

terraform {
  source = "${get_repo_root()}/infra/modules/gcp/dns-zone"
}

locals {
  env = read_terragrunt_config(find_in_parent_folders("env.hcl")).locals

  # Cloud Run domain mappings (cloud-run/apex-domain and www-domain, phase 2 of
  # #64). The values are the mappings' resource_records. The www name is served
  # by the same service, which redirects it to the apex.
  site_records = {
    apex_a = {
      name = "@"
      type = "A"
      ttl  = 3600
      rrdatas = [
        "216.239.32.21",
        "216.239.34.21",
        "216.239.36.21",
        "216.239.38.21",
      ]
    }
    apex_aaaa = {
      name = "@"
      type = "AAAA"
      ttl  = 3600
      rrdatas = [
        "2001:4860:4802:32::15",
        "2001:4860:4802:34::15",
        "2001:4860:4802:36::15",
        "2001:4860:4802:38::15",
      ]
    }
    www = {
      name    = "www"
      type    = "CNAME"
      ttl     = 3600
      rrdatas = ["ghs.googlehosted.com."]
    }
  }

  # Proof that the apply service account owns matabar.online (Site
  # Verification API), which Cloud Run domain mappings require. The value is
  # the token issued to that identity; it is public in DNS. Deleting it can
  # end the verification, and the next domain mapping apply would fail.
  # Adopted by the import in imports.tf below (#100).
  site_verification_txt = "\"google-site-verification=QqxHlART57RagrPJu5Pf0w9t2rXrJ1-fGHdVaiq7dsA\""

  # Off until a forwarder is chosen. Turning this on publishes ImprovMX MX
  # and SPF records and does not create the ImprovMX account. See docs/infrastructure/index.md.
  enable_email_forwarding = false

  email_forwarding_spf = "\"v=spf1 include:spf.improvmx.com ~all\""

  email_forwarding_records = {
    mx = {
      name = "@"
      type = "MX"
      ttl  = 3600
      rrdatas = [
        "10 mx1.improvmx.com.",
        "20 mx2.improvmx.com.",
      ]
    }
  }

  # One record set per name and type: the apex TXT set holds the verification
  # token and, with forwarding on, the SPF string.
  apex_txt_record = {
    apex_txt = {
      name = "@"
      type = "TXT"
      ttl  = 300
      rrdatas = concat(
        [local.site_verification_txt],
        local.enable_email_forwarding ? [local.email_forwarding_spf] : [],
      )
    }
  }
}

# The apex TXT record set was created by hand before it was in code (#100).
# The import adopts it; afterwards it is a no-op. Generated here so the
# dns-zone module stays generic.
generate "imports" {
  path      = "imports.tf"
  if_exists = "overwrite_terragrunt"
  contents  = <<-EOF
    import {
      to = google_dns_record_set.this["apex_txt"]
      id = "projects/${local.env.project_id}/managedZones/matabar-online/rrsets/${local.env.domain}./TXT"
    }
  EOF
}

# Ordering only. Bootstrap units keep local state, so their outputs are not
# readable in CI or on a fresh clone. Shared values come from env.hcl.
dependencies {
  paths = [
    "../../project",
  ]
}

inputs = {
  project_id  = local.env.project_id
  name        = "matabar-online"
  dns_name    = local.env.domain
  description = "Public DNS for ${local.env.domain}"
  labels = {
    environment = local.env.environment
    managed_by  = "terragrunt"
  }

  dnssec_enabled = true
  record_sets = merge(
    local.site_records,
    local.apex_txt_record,
    local.enable_email_forwarding ? local.email_forwarding_records : {},
  )
}
