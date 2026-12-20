package validation

import (
	"context"

	"k8s.io/apimachinery/pkg/runtime"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	aeosv1prealpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1prealpha1"
)

func (v *Validator) Validate(ctx context.Context, obj runtime.Object) ([]string, error) {
	switch o := obj.(type) {
	case *aeosv1alpha1.Agent:
		return v.ValidateAgent(ctx, o)
	case *aeosv1alpha1.Model:
		return v.ValidateModel(ctx, o)
	case *aeosv1alpha1.Tool:
		return ValidateTool(o)
	case *aeosv1alpha1.Query:
		return v.ValidateQuery(ctx, o)
	case *aeosv1alpha1.Team:
		return v.ValidateTeam(ctx, o)
	case *aeosv1alpha1.MCPServer:
		return v.ValidateMCPServer(ctx, o)
	case *aeosv1prealpha1.A2AServer:
		return ValidateA2AServer(o)
	case *aeosv1prealpha1.ExecutionEngine:
		return v.ValidateExecutionEngine(ctx, o)
	case *aeosv1alpha1.AeosConfig:
		return ValidateAeosConfig(ctx, o)
	}
	return nil, nil
}

func ApplyDefaults(ctx context.Context, obj runtime.Object, lookup DefaultsLookup) {
	switch o := obj.(type) {
	case *aeosv1alpha1.Agent:
		DefaultAgent(o)
	case *aeosv1alpha1.Model:
		DefaultModel(o)
	case *aeosv1alpha1.MCPServer:
		DefaultMCPServer(o)
	case *aeosv1alpha1.Query:
		DefaultQuery(ctx, o, lookup)
	case *aeosv1alpha1.Team:
		DefaultTeam(o)
	}
}
