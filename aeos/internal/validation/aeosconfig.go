package validation

import (
	"context"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
)

// AeosConfigSingletonName is the only AeosConfig object the mutating
// webhook will consult. Other names are ignored (with a warning from
// the AeosConfig validator).
const AeosConfigSingletonName = "default"

// DefaultTTLFallback is used when no AeosConfig/default exists or when
// the relevant field is unset. It matches the previous CRD-level default.
const DefaultTTLFallback = 720 * time.Hour

// AeosConfigLookup is implemented by anything capable of returning the
// AeosConfig singleton (production: WebhookLookup; tests: fakes).
type AeosConfigLookup interface {
	GetAeosConfig(ctx context.Context) (*aeosv1alpha1.AeosConfig, error)
}

// DefaultsLookup is what defaulting needs: the AeosConfig singleton plus
// the ability to check whether a resource a default points at actually
// exists. WebhookLookup satisfies both halves.
type DefaultsLookup interface {
	AeosConfigLookup
	ResourceLookup
}

func resolveTTL(
	ctx context.Context,
	lookup AeosConfigLookup,
	pick func(*aeosv1alpha1.AeosConfigSpec) *metav1.Duration,
) metav1.Duration {
	fallback := metav1.Duration{Duration: DefaultTTLFallback}
	if lookup == nil {
		return fallback
	}
	cfg, err := lookup.GetAeosConfig(ctx)
	if err != nil {
		return fallback
	}
	if v := pick(&cfg.Spec); v != nil {
		return *v
	}
	return fallback
}

// ResolveQueryTTL returns the TTL to inject into a Query that has no
// explicit spec.ttl.
func ResolveQueryTTL(ctx context.Context, lookup AeosConfigLookup) metav1.Duration {
	return resolveTTL(ctx, lookup, func(s *aeosv1alpha1.AeosConfigSpec) *metav1.Duration {
		return s.QueryTTL
	})
}

// ResolveDefaultMemory returns the Memory to inject into a Query that has
// no explicit spec.memory, or nil when no cluster-wide default is
// configured. The returned ref is a fresh value carrying only the name:
// the AeosConfig read may be served from a shared cache, and an explicit
// namespace is never honoured (see ValidateAeosConfig).
func ResolveDefaultMemory(ctx context.Context, lookup AeosConfigLookup) *aeosv1alpha1.MemoryRef {
	if lookup == nil {
		return nil
	}
	cfg, err := lookup.GetAeosConfig(ctx)
	if err != nil {
		return nil
	}
	if cfg.Spec.DefaultMemory == nil || cfg.Spec.DefaultMemory.Name == "" {
		return nil
	}
	return &aeosv1alpha1.MemoryRef{Name: cfg.Spec.DefaultMemory.Name}
}
