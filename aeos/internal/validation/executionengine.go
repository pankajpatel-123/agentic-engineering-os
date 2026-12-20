package validation

import (
	"context"
	"fmt"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	aeosv1prealpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1prealpha1"
)

func (v *Validator) ValidateExecutionEngine(ctx context.Context, ee *aeosv1prealpha1.ExecutionEngine) ([]string, error) {
	converted := convertV1PreAlpha1ValueSource(ee.Spec.Address)
	if _, err := v.ResolveValueSource(ctx, converted, ee.GetNamespace()); err != nil {
		return nil, fmt.Errorf("failed to resolve Address: %w", err)
	}

	return nil, nil
}

func convertV1PreAlpha1ValueSource(vs aeosv1prealpha1.ValueSource) aeosv1alpha1.ValueSource {
	out := aeosv1alpha1.ValueSource{Value: vs.Value}
	if vs.ValueFrom == nil {
		return out
	}
	out.ValueFrom = &aeosv1alpha1.ValueFromSource{
		SecretKeyRef:    vs.ValueFrom.SecretKeyRef,
		ConfigMapKeyRef: vs.ValueFrom.ConfigMapKeyRef,
	}
	if vs.ValueFrom.ServiceRef != nil {
		out.ValueFrom.ServiceRef = &aeosv1alpha1.ServiceReference{
			Name:      vs.ValueFrom.ServiceRef.Name,
			Namespace: vs.ValueFrom.ServiceRef.Namespace,
			Port:      vs.ValueFrom.ServiceRef.Port,
			Path:      vs.ValueFrom.ServiceRef.Path,
		}
	}
	return out
}
