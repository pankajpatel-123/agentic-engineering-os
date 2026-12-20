/* Copyright 2025. McKinsey & Company */

package completions

import (
	"encoding/json"
	"fmt"

	"k8s.io/apimachinery/pkg/runtime"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/annotations"
	aeosmcp "github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/mcp"
)

type Query struct {
	Name        string
	Namespace   string
	Input       runtime.RawExtension
	Parameters  []aeosv1alpha1.Parameter
	McpSettings map[string]aeosmcp.MCPSettings
}

func getMCPSettings(crd *aeosv1alpha1.Query) (map[string]aeosmcp.MCPSettings, error) {
	mcpSettings := make(map[string]aeosmcp.MCPSettings)

	if crd.Annotations == nil || crd.Annotations[annotations.MCPServerSettings] == "" {
		return mcpSettings, nil
	}

	err := json.Unmarshal([]byte(crd.Annotations[annotations.MCPServerSettings]), &mcpSettings)
	if err != nil {
		return nil, fmt.Errorf("failed to parse MCP annotations: %w", err)
	}

	return mcpSettings, nil
}

func MakeQuery(crd *aeosv1alpha1.Query) (*Query, error) {
	mcpSettings, err := getMCPSettings(crd)
	if err != nil {
		return nil, fmt.Errorf("failed to get MCP settings: %w", err)
	}

	return &Query{
		Name:        crd.Name,
		Namespace:   crd.Namespace,
		Input:       crd.Spec.Input,
		Parameters:  crd.Spec.Parameters,
		McpSettings: mcpSettings,
	}, nil
}
