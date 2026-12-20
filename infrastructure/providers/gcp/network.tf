data "google_compute_subnetwork" "subnetwork" {
  name    = local.subnet_names[index(module.gcp-network.subnets_names, local.subnet_name)]
  project = var.gcp_project_id
  region  = var.gcp_region
}

module "gcp-network" {
  source  = "terraform-google-modules/network/google"
  version = ">= 7.5"

  project_id   = var.gcp_project_id
  network_name = local.network_name

  subnets = [
    {
      subnet_name           = local.subnet_name
      subnet_ip             = "10.0.0.0/17"
      subnet_region         = var.gcp_region
      subnet_private_access = true
    },
    {
      subnet_name   = local.master_auth_subnetwork
      subnet_ip     = "10.60.0.0/17"
      subnet_region = var.gcp_region
    },
  ]

  secondary_ranges = {
    (local.subnet_name) = [
      {
        range_name    = local.pods_range_name
        ip_cidr_range = "192.168.0.0/18"
      },
      {
        range_name    = local.services_range_name
        ip_cidr_range = "192.168.64.0/18"
      },
    ]
  }
}

resource "google_compute_router" "nodes" {
  project = var.gcp_project_id
  name    = "aeos-nodes-${var.gcp_region}"
  region  = var.gcp_region
  network = module.gcp-network.network_self_link
}

resource "google_compute_router_nat" "nodes" {
  project                            = var.gcp_project_id
  name                               = "aeos-nodes-${var.gcp_region}"
  router                             = google_compute_router.nodes.name
  region                             = var.gcp_region
  nat_ip_allocate_option             = "AUTO_ONLY"
  source_subnetwork_ip_ranges_to_nat = "LIST_OF_SUBNETWORKS"

  subnetwork {
    name                    = data.google_compute_subnetwork.subnetwork.self_link
    source_ip_ranges_to_nat = ["ALL_IP_RANGES"]
  }
}
