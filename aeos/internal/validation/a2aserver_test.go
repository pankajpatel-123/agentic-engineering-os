package validation

import (
	"strings"
	"testing"
	"time"

	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	aeosv1prealpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1prealpha1"
	aeosa2a "github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/a2a"
)

func TestValidateA2AServer(t *testing.T) {
	t.Run("valid a2aserver", func(t *testing.T) {
		a2a := &aeosv1prealpha1.A2AServer{
			Spec: aeosv1prealpha1.A2AServerSpec{
				Address: aeosv1prealpha1.ValueSource{Value: "http://localhost:8080"},
			},
		}
		_, err := ValidateA2AServer(a2a)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
	})

	t.Run("rejects empty address", func(t *testing.T) {
		a2a := &aeosv1prealpha1.A2AServer{
			Spec: aeosv1prealpha1.A2AServerSpec{
				Address: aeosv1prealpha1.ValueSource{},
			},
		}
		_, err := ValidateA2AServer(a2a)
		if err == nil {
			t.Fatal("expected error for empty address")
		}
	})

	t.Run("rejects both value and valueFrom", func(t *testing.T) {
		a2a := &aeosv1prealpha1.A2AServer{
			Spec: aeosv1prealpha1.A2AServerSpec{
				Address: aeosv1prealpha1.ValueSource{
					Value:     "http://localhost",
					ValueFrom: &aeosv1prealpha1.ValueFromSource{},
				},
			},
		}
		_, err := ValidateA2AServer(a2a)
		if err == nil {
			t.Fatal("expected error for both value and valueFrom")
		}
	})

	t.Run("rejects duplicate headers", func(t *testing.T) {
		a2a := &aeosv1prealpha1.A2AServer{
			Spec: aeosv1prealpha1.A2AServerSpec{
				Address: aeosv1prealpha1.ValueSource{Value: "http://localhost"},
				Headers: []aeosv1prealpha1.Header{
					{Name: "X-Key", Value: aeosv1alpha1.HeaderValue{Value: "v1"}},
					{Name: "X-Key", Value: aeosv1alpha1.HeaderValue{Value: "v2"}},
				},
			},
		}
		_, err := ValidateA2AServer(a2a)
		if err == nil {
			t.Fatal("expected error for duplicate headers")
		}
	})

	t.Run("rejects header without value", func(t *testing.T) {
		a2a := &aeosv1prealpha1.A2AServer{
			Spec: aeosv1prealpha1.A2AServerSpec{
				Address: aeosv1prealpha1.ValueSource{Value: "http://localhost"},
				Headers: []aeosv1prealpha1.Header{
					{Name: "X-Key", Value: aeosv1alpha1.HeaderValue{}},
				},
			},
		}
		_, err := ValidateA2AServer(a2a)
		if err == nil {
			t.Fatal("expected error for header without value")
		}
	})

	t.Run("rejects negative poll interval", func(t *testing.T) {
		a2a := &aeosv1prealpha1.A2AServer{
			Spec: aeosv1prealpha1.A2AServerSpec{
				Address:      aeosv1prealpha1.ValueSource{Value: "http://localhost"},
				PollInterval: &metav1.Duration{Duration: -1 * time.Second},
			},
		}
		_, err := ValidateA2AServer(a2a)
		if err == nil {
			t.Fatal("expected error for negative poll interval")
		}
	})
}

func TestValidateA2AServerEndpointResolution(t *testing.T) {
	tests := []struct {
		name            string
		mode            string
		allowedHosts    []string
		expectError     string
		expectWarnings  int
		expectWarnsWith string
	}{
		{
			name:         "rejects invalid allowed endpoint host",
			mode:         aeosa2a.EndpointResolutionCardURL,
			allowedHosts: []string{"agents.example.com", "https://agents.example.com"},
			expectError:  "allowedEndpointHosts[1]",
		},
		{
			name:         "accepts cardUrl with an allowlist without warnings",
			mode:         aeosa2a.EndpointResolutionCardURL,
			allowedHosts: []string{"agents.example.com:8443", "*.a2a.example.com"},
		},
		{
			name:            "warns when the allowlist is set in default mode",
			mode:            "",
			allowedHosts:    []string{"agents.example.com"},
			expectWarnings:  1,
			expectWarnsWith: "ignored",
		},
		{
			name:            "warns when the allowlist is set in address mode",
			mode:            aeosa2a.EndpointResolutionAddress,
			allowedHosts:    []string{"agents.example.com"},
			expectWarnings:  1,
			expectWarnsWith: "ignored",
		},
		{
			name:            "warns when the allowlist is set in cardPath mode",
			mode:            aeosa2a.EndpointResolutionCardPath,
			allowedHosts:    []string{"agents.example.com"},
			expectWarnings:  1,
			expectWarnsWith: "ignored",
		},
		{
			name:            "warns when cardUrl has no allowlist",
			mode:            aeosa2a.EndpointResolutionCardURL,
			expectWarnings:  1,
			expectWarnsWith: "origin of spec.address",
		},
		{
			name: "cardPath without an allowlist has no warnings",
			mode: aeosa2a.EndpointResolutionCardPath,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			a2a := &aeosv1prealpha1.A2AServer{
				Spec: aeosv1prealpha1.A2AServerSpec{
					Address:              aeosv1prealpha1.ValueSource{Value: "http://localhost"},
					EndpointResolution:   tt.mode,
					AllowedEndpointHosts: tt.allowedHosts,
				},
			}
			warnings, err := ValidateA2AServer(a2a)

			if tt.expectError != "" {
				if err == nil || !strings.Contains(err.Error(), tt.expectError) {
					t.Fatalf("expected error containing %q, got %v", tt.expectError, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if len(warnings) != tt.expectWarnings {
				t.Fatalf("expected %d warnings, got %v", tt.expectWarnings, warnings)
			}
			if tt.expectWarnsWith != "" && !strings.Contains(warnings[0], tt.expectWarnsWith) {
				t.Fatalf("expected warning containing %q, got %v", tt.expectWarnsWith, warnings)
			}
		})
	}
}

func TestConvertV1PreAlpha1ValueSource(t *testing.T) {
	t.Run("converts direct value", func(t *testing.T) {
		vs := aeosv1prealpha1.ValueSource{Value: "http://localhost"}
		out := convertV1PreAlpha1ValueSource(vs)
		if out.Value != "http://localhost" {
			t.Fatal("expected value to be preserved")
		}
	})

	t.Run("converts secretKeyRef", func(t *testing.T) {
		vs := aeosv1prealpha1.ValueSource{
			ValueFrom: &aeosv1prealpha1.ValueFromSource{
				SecretKeyRef: &corev1.SecretKeySelector{
					LocalObjectReference: corev1.LocalObjectReference{Name: "s"},
					Key:                  "k",
				},
			},
		}
		out := convertV1PreAlpha1ValueSource(vs)
		if out.ValueFrom == nil || out.ValueFrom.SecretKeyRef == nil {
			t.Fatal("expected secretKeyRef to be converted")
		}
		if out.ValueFrom.SecretKeyRef.Name != "s" {
			t.Fatal("expected secret name preserved")
		}
	})

	t.Run("converts serviceRef", func(t *testing.T) {
		vs := aeosv1prealpha1.ValueSource{
			ValueFrom: &aeosv1prealpha1.ValueFromSource{
				ServiceRef: &aeosv1prealpha1.ServiceReference{
					Name:      "svc",
					Namespace: "ns",
					Port:      "443",
					Path:      "/path",
				},
			},
		}
		out := convertV1PreAlpha1ValueSource(vs)
		if out.ValueFrom == nil || out.ValueFrom.ServiceRef == nil {
			t.Fatal("expected serviceRef to be converted")
		}
		if out.ValueFrom.ServiceRef.Name != "svc" || out.ValueFrom.ServiceRef.Port != "443" {
			t.Fatal("expected serviceRef fields preserved")
		}
	})
}
