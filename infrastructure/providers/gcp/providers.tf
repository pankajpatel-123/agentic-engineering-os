terraform {
  backend "gcs" {}

  required_providers {
    google-beta = { source = "hashicorp/google-beta" }
    kubernetes  = { source = "hashicorp/kubernetes" }
    random      = { source = "hashicorp/random" }
    google = {
      source  = "hashicorp/google"
      version = ">= 7.17.0, < 8.0.0"
    }
  }
}

provider "google" {
  project = var.gcp_project_id
  region  = var.gcp_region
}
