// AEOS annotation prefix - mirrors aeos/internal/annotations/annotations.go
const AEOS_PREFIX = 'aeos.pankajpatel-123.github.io/';

// TypeScript constants mirroring Go constants in aeos/internal/annotations/annotations.go
export const AEOS_ANNOTATIONS = {
  // Dashboard annotations
  DASHBOARD_ICON: `${AEOS_PREFIX}dashboard-icon`,

  // A2A annotations
  A2A_SERVER_NAME: `${AEOS_PREFIX}a2a-server-name`,
  A2A_SERVER_ADDRESS: `${AEOS_PREFIX}a2a-server-address`,
  A2A_SERVER_SKILLS: `${AEOS_PREFIX}a2a-server-skills`,
  A2A_STREAMING_SUPPORTED: `${AEOS_PREFIX}a2a-streaming-supported`,

  // MCP annotations
  MCP_SERVER_NAME: `${AEOS_PREFIX}mcp-server-name`,

  // AEOS service annotations
  SERVICE: `${AEOS_PREFIX}service`,
  RESOURCES: `${AEOS_PREFIX}resources`,

  // Origin annotations
  ORIGIN: `${AEOS_PREFIX}origin`,
} as const;
