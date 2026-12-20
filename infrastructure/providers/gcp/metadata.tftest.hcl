mock_provider "google" {
  mock_data "google_compute_zones" {
    defaults = {
      names = ["us-central1-a", "us-central1-b", "us-central1-c"]
    }
  }
  mock_data "google_container_engine_versions" {
    defaults = {
      latest_master_version = "1.33.0"
      latest_node_version   = "1.33.0"
    }
  }
}
mock_provider "google-beta" {}
mock_provider "random" {}
mock_provider "kubernetes" {}

variables {
  gcp_project_id = "aeos-test"
  gcp_region     = "us-central1"
}

override_module {
  target = module.gcp-network
  outputs = {
    network_name       = "aeos-test"
    network_self_link  = "https://www.googleapis.com/compute/v1/projects/aeos-test/global/networks/aeos-test"
    subnets_names      = ["aas-aeos-gke-private-subnet-us-central1"]
    subnets_self_links = ["https://www.googleapis.com/compute/v1/projects/aeos-test/regions/us-central1/subnetworks/aas-aeos-gke-private-subnet-us-central1"]
  }
}

run "metadata" {
  command = plan
}
