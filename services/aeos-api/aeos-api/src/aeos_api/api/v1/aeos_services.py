"""AEOS services API endpoints."""
import logging
from typing import Optional, List, Dict, Any, Tuple
from dataclasses import dataclass

from fastapi import APIRouter, Depends, Query, HTTPException
from kubernetes_asyncio import client
from kubernetes_asyncio.client.rest import ApiException
from pyhelm3.errors import Error as HelmError
from aeos_sdk.k8s import get_context
from aeos_sdk.impersonation import ImpersonationConfig

from ...auth.dependencies import get_impersonation_config

from ...models.aeos_services import (
    AeosService,
    AeosServiceListResponse,
    HelmRelease,
    HelmReleaseError,
    HelmReleaseListResponse,
    ChartMetadata,
    HTTPRouteInfo
)
from ...utils.aeos_services import (
    get_helm_releases,
    get_chart_annotations,
    get_chart_description
)
from ...constants.annotations import (
    SERVICE_ANNOTATION,
    RESOURCES_ANNOTATION,
    LOCALHOST_GATEWAY_PORT_ANNOTATION
)
from ...constants.query_param_descriptions import NAMESPACE_DESCRIPTION
from .client_utils import get_impersonating_api_client

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/aeos-services", tags=["aeos-services"])


@dataclass
class Gateway:
    """Gateway information including port."""
    name: str
    namespace: str
    port: int



async def get_gateway(custom_api: client.CustomObjectsApi, gateway_name: str, gateway_namespace: str) -> Gateway:
    """Get gateway object including port from annotation."""
    gateway = await custom_api.get_namespaced_custom_object(
        group="gateway.networking.k8s.io",
        version="v1",
        namespace=gateway_namespace,
        plural="gateways",
        name=gateway_name
    )
    
    annotations = gateway.get("metadata", {}).get("annotations", {})
    port_str = annotations.get(LOCALHOST_GATEWAY_PORT_ANNOTATION)
    
    port = 80  # Default port
    if port_str:
        try:
            port = int(port_str)
        except ValueError as e:
            raise ValueError(f"Invalid port value in gateway {gateway_name}: {port_str}") from e
    
    return Gateway(name=gateway_name, namespace=gateway_namespace, port=port)


async def get_port_for_gateway(gateway_name: str) -> int:
    """Get the port for a gateway based on its name.

    We use a hardcoded port for localhost-gateway because the aeos-api
    service account cannot read the localhost-gateway resource in aeos-system namespace.

    For localhost-gateway, use port 8080.
    For other gateways, use default port 80.
    """
    if gateway_name == "localhost-gateway":
        return 8080
    return 80


async def get_httproutes_for_aeos_service(namespace: str, release_name: str, impersonation: Optional[ImpersonationConfig] = None) -> List[HTTPRouteInfo]:
    """Find HTTPRoutes that have Helm release annotations matching the release name."""
    async with get_impersonating_api_client(impersonation) as api_client:
        custom_api = client.CustomObjectsApi(api_client)
        
        # List HTTPRoutes in the namespace
        try:
            routes = await custom_api.list_namespaced_custom_object(
                group="gateway.networking.k8s.io",
                version="v1",
                namespace=namespace,
                plural="httproutes"
            )
        except ApiException as e:
            if e.status == 404:
                # Gateway API not installed or HTTPRoutes CRD not found - expected case
                return []
            raise  # Unexpected error (permissions, connection, etc.)
        
        service_routes = []
        
        for route in routes.get("items", []):
            metadata = route.get("metadata", {})
            spec = route.get("spec", {})
            annotations = metadata.get("annotations", {})
            
            # Check if this route has Helm release annotation matching our release name
            helm_release_name = annotations.get("meta.helm.sh/release-name")
            if helm_release_name == release_name:
                rules = spec.get("rules", [])
                hostnames = spec.get("hostnames", [])

                # Get gateway name from parent refs
                parent_refs = spec.get("parentRefs", [])
                gateway_name = parent_refs[0].get("name") if parent_refs else None

                # Get port based on gateway name
                port = await get_port_for_gateway(gateway_name) if gateway_name else 80

                # Create one route entry per hostname
                for hostname in hostnames:
                    url = f"http://{hostname}:{port}" if port != 80 else f"http://{hostname}"
                    service_routes.append(HTTPRouteInfo(
                        name=metadata.get("name", ""),
                        namespace=metadata.get("namespace", ""),
                        url=url,
                        rules=len(rules)
                    ))
        
        return service_routes




async def _list_helm_releases(namespace: str) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]]]:
    try:
        return await get_helm_releases(namespace)
    except Exception as e:
        logger.error(f"Failed to list Helm releases: {e!r}")
        if isinstance(e, HelmError) and "forbidden" in str(e).lower():
            raise HTTPException(
                status_code=403,
                detail=f"AEOS doesn't have permission to read Helm releases in namespace '{namespace}'."
            ) from e
        raise HTTPException(
            status_code=500,
            detail=f"Couldn't list Helm releases in namespace '{namespace}'. Check the aeos-api logs for details."
        ) from e


@router.get("", response_model=AeosServiceListResponse)
async def list_aeos_services(
    list_all_services: Optional[bool] = Query(False, description="List all Helm releases, not just AEOS services"),
    namespace: Optional[str] = Query(None, description=NAMESPACE_DESCRIPTION),
    impersonation: Optional[ImpersonationConfig] = Depends(get_impersonation_config)
) -> AeosServiceListResponse:
    """
    List AEOS services (Helm releases) in a namespace.

    Args:
        namespace: The namespace to list AEOS services from
        list_all_services: List all Helm releases instead of just AEOS services (default: False)

    Returns:
        AeosServiceListResponse: List of AEOS services in the namespace
    """
    if namespace is None:
        namespace = get_context()["namespace"]

    helm_releases, release_errors = await _list_helm_releases(namespace)
    if release_errors:
        failed = "; ".join(f"{error['name']}: {error['message']}" for error in release_errors)
        raise HTTPException(
            status_code=500,
            detail=f"Couldn't read Helm releases in namespace '{namespace}': {failed}"
        )
    aeos_services = []
    
    for release in helm_releases:
        release_name = release.get("name", "")
        
        # Get chart annotations to check for AEOS service annotation
        annotations = get_chart_annotations(release)
        aeos_service_annotation = annotations.get(SERVICE_ANNOTATION)
        
        # Get resource types
        resources_annotation = annotations.get(RESOURCES_ANNOTATION, "")
        resources = [r.strip() for r in resources_annotation.split(",") if r.strip()] if resources_annotation else []
        
        # Get the standard chart description
        chart_description = get_chart_description(release)
        
        # By default, only show AEOS services (unless list_all_services=true)
        if not list_all_services and not aeos_service_annotation:
            continue
        
        # Get HTTPRoutes for this AEOS service using release name
        httproutes = await get_httproutes_for_aeos_service(namespace, release_name, impersonation=impersonation)
        
        aeos_service = AeosService(
            name=release_name,
            namespace=namespace,
            chart=release.get("chart", ""),
            chart_version=release.get("chart_version", ""),
            app_version=release.get("app_version", ""),
            status=release.get("status", ""),
            revision=release.get("revision", 0),
            updated=release.get("updated", ""),
            aeos_service_type=aeos_service_annotation,
            description=chart_description,
            aeos_resources=resources,
            httproutes=httproutes
        )
        aeos_services.append(aeos_service)
    
    return AeosServiceListResponse(
        items=aeos_services,
        count=len(aeos_services)
    )


@router.get("/helm-releases", response_model=HelmReleaseListResponse)
async def list_helm_releases(
    namespace: Optional[str] = Query(None, description=NAMESPACE_DESCRIPTION)
) -> HelmReleaseListResponse:
    """
    List deployed, failed and pending Helm releases in a namespace.

    Returns full Helm release data including chart metadata and annotations,
    without filtering by AEOS service annotation or looking up HTTPRoutes.

    Args:
        namespace: The namespace to list Helm releases from (defaults to current context)

    Returns:
        HelmReleaseListResponse containing:
        - items: List of Helm releases with chart metadata
        - count: Number of releases found
        - errors: Releases whose details could not be read
    """
    if namespace is None:
        namespace = get_context()["namespace"]

    helm_releases_data, release_errors = await _list_helm_releases(namespace)

    helm_releases = [
        HelmRelease(
            name=release["name"],
            namespace=release["namespace"],
            chart=release["chart"],
            chart_version=release["chart_version"],
            app_version=release["app_version"],
            status=release["status"],
            revision=release["revision"],
            updated=release["updated"],
            chart_metadata=ChartMetadata(**release["chart_metadata"]) if release.get("chart_metadata") else None
        )
        for release in helm_releases_data
    ]

    return HelmReleaseListResponse(
        items=helm_releases,
        count=len(helm_releases),
        errors=[HelmReleaseError(**error) for error in release_errors]
    )


@router.get("/{service_name}", response_model=AeosService)
async def get_aeos_service(
    service_name: str,
    namespace: Optional[str] = Query(None, description=NAMESPACE_DESCRIPTION),
    impersonation: Optional[ImpersonationConfig] = Depends(get_impersonation_config)
) -> AeosService:
    """
    Get a specific AEOS service (Helm release) by name.

    Args:
        namespace: The namespace to get the AEOS service from
        service_name: The name of the AEOS service (Helm release)

    Returns:
        AeosService: The AEOS service details
    """
    # Reuse the existing logic by getting all services and filtering
    services_response = await list_aeos_services(list_all_services=True, namespace=namespace, impersonation=impersonation)

    # Find the service by name
    for service in services_response.items:
        if service.name == service_name:
            return service

    # Service not found
    raise HTTPException(status_code=404, detail=f"AEOS service '{service_name}' not found in namespace '{namespace}'")


