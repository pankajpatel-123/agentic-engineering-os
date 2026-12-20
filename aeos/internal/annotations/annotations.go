/* Copyright 2025. McKinsey & Company */

package annotations

// AEOS annotation prefix
const (
	AEOSPrefix = "aeos.pankajpatel-123.github.io/"
)

// Dashboard annotations
const (
	DashboardIcon = AEOSPrefix + "dashboard-icon"
)

// A2A annotations
const (
	A2AServerName         = AEOSPrefix + "a2a-server-name"
	A2AServerAddress      = AEOSPrefix + "a2a-server-address"
	A2AServerSkills       = AEOSPrefix + "a2a-server-skills"
	A2AContextID          = AEOSPrefix + "a2a-context-id"
	A2AStreamingSupported = AEOSPrefix + "a2a-streaming-supported"
)

// MCP annotations
const (
	MCPServerSettings = AEOSPrefix + "mcp-server-settings"
)

// AEOS service annotations
const (
	Service   = AEOSPrefix + "service"
	Resources = AEOSPrefix + "resources"
)

// Query annotations
const (
	Query                = AEOSPrefix + "query"
	Auto                 = AEOSPrefix + "auto"
	QueryGeneration      = AEOSPrefix + "query-generation"
	QueryPhase           = AEOSPrefix + "query-phase"
	ApprovalCascadeCount = AEOSPrefix + "approval-cascade-count"
	// RoundAnchor stamps the start of the current pre-execution round used by
	// remainingBudget. Re-stamped on HITL resumption so each round is bounded
	// by a fresh spec.timeout.
	RoundAnchor = AEOSPrefix + "round-anchor"
)

// General annotations
const (
	Finalizer            = AEOSPrefix + "finalizer"
	TriggeredFrom        = AEOSPrefix + "triggered-from"
	LocalhostGatewayPort = AEOSPrefix + "localhost-gateway-port"
)

// Defaulting annotations - record fields the mutating webhook populated so
// controllers can tell an injected value from one the user supplied.
const (
	DefaultedModelRef = AEOSPrefix + "defaulted-model-ref"
)

// Event annotations
const (
	EventData = AEOSPrefix + "event-data"
)

// Streaming annotations
const (
	StreamingURL       = AEOSPrefix + "streaming-url"
	StreamingSupported = AEOSPrefix + "streaming-supported"
)

const (
	TraceParent = AEOSPrefix + "traceparent"
	TraceState  = AEOSPrefix + "tracestate"
)

// Migration annotations - used by mutating webhooks to record deprecation warnings.
// The validating webhook collects annotations matching this prefix and returns them
// as admission warnings.
const (
	MigrationWarningPrefix = AEOSPrefix + "migration-warning-"
)
