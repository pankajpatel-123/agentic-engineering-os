"""AEOS SDK Authentication module.

This module provides authentication functionality for AEOS services.
"""

from .exceptions import AuthenticationError, TokenValidationError
from .config import AuthConfig
from .validator import TokenValidator
from .basic import BasicAuthValidator

__all__ = [
    "AuthenticationError", 
    "TokenValidationError",
    "AuthConfig",
    "TokenValidator",
    "BasicAuthValidator",
]
