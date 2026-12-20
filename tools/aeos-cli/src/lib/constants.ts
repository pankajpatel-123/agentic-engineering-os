// AEOS annotation prefix - mirrors aeos/internal/annotations/annotations.go
const AEOS_PREFIX = 'aeos.pankajpatel-123.github.io/';

// Query annotation constants for metadata.queryAnnotations
// Note: sessionId is passed directly in metadata, not in queryAnnotations
export const QUERY_ANNOTATIONS = {
  // A2A context ID annotation (goes to K8s annotations)
  A2A_CONTEXT_ID: `${AEOS_PREFIX}a2a-context-id`,
} as const;

// Event annotation constants
export const EVENT_ANNOTATIONS = {
  // Event data annotation for structured event data
  EVENT_DATA: `${AEOS_PREFIX}event-data`,
} as const;
