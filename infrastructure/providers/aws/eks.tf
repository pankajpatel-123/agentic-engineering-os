module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 21.0"

  name               = var.cluster_name
  kubernetes_version = var.cluster_version

  endpoint_public_access                       = false
  endpoint_private_access                      = true
  endpoint_public_access_cidrs                 = [local.aws_vpc_cidr]
  create_node_security_group                   = false
  node_security_group_enable_recommended_rules = false
  enable_cluster_creator_admin_permissions     = true
  deletion_protection                          = true

  enabled_log_types = ["api", "audit", "authenticator", "controllerManager", "scheduler"]

  compute_config = {
    enabled    = true
    node_pools = ["general-purpose"]
  }

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets

  tags = local.tags
}