from typing import Dict, Optional

from aeos_sdk.constants import AEOS_DOMAIN

AEOS_ANNOTATION_PREFIX = AEOS_DOMAIN
AEOS_RESOURCE_TYPE_ANNOTATION = f"{AEOS_ANNOTATION_PREFIX}resource-type"

CONFIGURATION_RESOURCE_TYPE = "configuration"


def filter_aeos_annotations(annotations: Optional[Dict[str, str]]) -> Dict[str, str]:
    """Keep only Aeos-owned annotations, dropping everything else."""
    if not annotations:
        return {}
    return {
        key: value
        for key, value in annotations.items()
        if key.startswith(AEOS_ANNOTATION_PREFIX)
    }
