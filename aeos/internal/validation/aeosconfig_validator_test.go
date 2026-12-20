package validation

import (
	"context"
	"testing"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
)

func TestValidateAeosConfig_AcceptsDefault(t *testing.T) {
	cfg := &aeosv1alpha1.AeosConfig{
		ObjectMeta: metav1.ObjectMeta{Name: AeosConfigSingletonName},
		Spec: aeosv1alpha1.AeosConfigSpec{
			QueryTTL: &metav1.Duration{Duration: time.Hour},
		},
	}
	warnings, err := ValidateAeosConfig(context.Background(), cfg)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(warnings) != 0 {
		t.Fatalf("unexpected warnings: %v", warnings)
	}
}

func TestValidateAeosConfig_RejectsNonDefaultName(t *testing.T) {
	cfg := &aeosv1alpha1.AeosConfig{
		ObjectMeta: metav1.ObjectMeta{Name: "other"},
	}
	_, err := ValidateAeosConfig(context.Background(), cfg)
	if err == nil {
		t.Fatalf("expected error for non-default name")
	}
}

func TestValidateAeosConfig_RejectsNegativeQueryTTL(t *testing.T) {
	cfg := &aeosv1alpha1.AeosConfig{
		ObjectMeta: metav1.ObjectMeta{Name: AeosConfigSingletonName},
		Spec: aeosv1alpha1.AeosConfigSpec{
			QueryTTL: &metav1.Duration{Duration: -time.Hour},
		},
	}
	_, err := ValidateAeosConfig(context.Background(), cfg)
	if err == nil {
		t.Fatalf("expected error for negative QueryTTL")
	}
}

func TestValidateAeosConfig_AcceptsDefaultMemoryByName(t *testing.T) {
	cfg := &aeosv1alpha1.AeosConfig{
		ObjectMeta: metav1.ObjectMeta{Name: AeosConfigSingletonName},
		Spec: aeosv1alpha1.AeosConfigSpec{
			DefaultMemory: &aeosv1alpha1.MemoryRef{Name: "default"},
		},
	}
	warnings, err := ValidateAeosConfig(context.Background(), cfg)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(warnings) != 0 {
		t.Fatalf("unexpected warnings: %v", warnings)
	}
}

func TestValidateAeosConfig_RejectsDefaultMemoryNamespace(t *testing.T) {
	cfg := &aeosv1alpha1.AeosConfig{
		ObjectMeta: metav1.ObjectMeta{Name: AeosConfigSingletonName},
		Spec: aeosv1alpha1.AeosConfigSpec{
			DefaultMemory: &aeosv1alpha1.MemoryRef{Name: "default", Namespace: "aeos-system"},
		},
	}
	_, err := ValidateAeosConfig(context.Background(), cfg)
	if err == nil {
		t.Fatal("expected error for an explicit defaultMemory namespace")
	}
}

func TestValidateAeosConfig_RejectsDefaultMemoryWithoutName(t *testing.T) {
	cfg := &aeosv1alpha1.AeosConfig{
		ObjectMeta: metav1.ObjectMeta{Name: AeosConfigSingletonName},
		Spec: aeosv1alpha1.AeosConfigSpec{
			DefaultMemory: &aeosv1alpha1.MemoryRef{},
		},
	}
	_, err := ValidateAeosConfig(context.Background(), cfg)
	if err == nil {
		t.Fatal("expected error for a defaultMemory with no name")
	}
}
