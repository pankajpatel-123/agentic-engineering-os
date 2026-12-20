# Localhost gateway

The chart creates a Gateway for an existing controller. The default GatewayClass is `nginx`. Set `gateway.className` for a different class.

Run `helm dependency build ./chart` before rendering or installing. The controller dependency stays disabled by default. For a new isolated development cluster without a controller, use `--set nginxGateway.install=true` or set `AEOS_INSTALL_NGINX=true` for DevSpace. The bundled controller needs cluster-wide access to Secrets, workloads and Services. Do not enable it on a shared cluster without reviewing those privileges.

Before upgrading a release that already manages nginx, explicitly retain the controller or migrate to another controller. Disabling the dependency during an upgrade can remove the managed controller and interrupt routing.
