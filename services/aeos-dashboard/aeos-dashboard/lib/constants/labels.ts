// AEOS label prefix - mirrors aeos/internal/labels/labels.go
const AEOS_PREFIX = 'aeos.pankajpatel-123.github.io/';

export const AEOS_LABELS = {
  // Hides a resource from dashboard listings
  DASHBOARD_HIDDEN: `${AEOS_PREFIX}dashboard-hidden`,
  // Set to its own name on every MCPServer by the admission webhook
  NAME: `${AEOS_PREFIX}name`,
} as const;
