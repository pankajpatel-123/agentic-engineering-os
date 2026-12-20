module "gke" {
  source  = "terraform-google-modules/kubernetes-engine/google//modules/private-cluster"
  version = "44.3.0"

  project_id                        = var.gcp_project_id
  name                              = var.cluster_name
  region                            = var.gcp_region
  network                           = module.gcp-network.network_name
  subnetwork                        = local.subnet_names[index(module.gcp-network.subnets_names, local.subnet_name)]
  ip_range_pods                     = local.pods_range_name
  ip_range_services                 = local.services_range_name
  create_service_account            = true
  enable_cost_allocation            = true
  gcs_fuse_csi_driver               = true
  cluster_resource_labels           = { application = "aeos" }
  network_policy                    = true
  enable_private_nodes              = true
  enable_private_endpoint           = true
  dns_allow_external_traffic        = false
  master_ipv4_cidr_block            = "172.16.0.0/28"
  disable_legacy_metadata_endpoints = true
  node_metadata                     = "GKE_METADATA"
  node_pools = [
    {
      name          = "default-node-pool"
      node_metadata = "GKE_METADATA"
    }
  ]
  master_authorized_networks = [
    { cidr_block = "10.60.0.0/17", display_name = "management" }
  ]
  fleet_project       = var.gcp_project_id
  deletion_protection = false
  stateful_ha         = true
}