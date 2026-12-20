/* Copyright 2025. McKinsey & Company */

package apiserver

import (
	"testing"

	"k8s.io/apimachinery/pkg/runtime"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	aeosv1prealpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1prealpha1"
)

func TestNewRegistryTypeConverter(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()
	if conv == nil {
		t.Fatal("expected non-nil converter")
	}
}

func TestRegistryTypeConverter_NewObject(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()

	tests := []struct {
		kind     string
		wantType runtime.Object
	}{
		{"Agent", &aeosv1alpha1.Agent{}},
		{"Model", &aeosv1alpha1.Model{}},
		{"Query", &aeosv1alpha1.Query{}},
		{"Team", &aeosv1alpha1.Team{}},
		{"Tool", &aeosv1alpha1.Tool{}},
		{"Memory", &aeosv1alpha1.Memory{}},
		{"MCPServer", &aeosv1alpha1.MCPServer{}},
		{"A2ATask", &aeosv1alpha1.A2ATask{}},
		{"A2AServer", &aeosv1prealpha1.A2AServer{}},
		{"ExecutionEngine", &aeosv1prealpha1.ExecutionEngine{}},
	}

	for _, tt := range tests {
		t.Run(tt.kind, func(t *testing.T) {
			obj := conv.NewObject(tt.kind)
			if obj == nil {
				t.Fatalf("NewObject(%q) = nil", tt.kind)
			}
		})
	}
}

func TestRegistryTypeConverter_NewObject_Unknown(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()
	obj := conv.NewObject("UnknownKind")
	if obj != nil {
		t.Errorf("expected nil for unknown kind, got %T", obj)
	}
}

func TestRegistryTypeConverter_NewListObject(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()

	tests := []struct {
		kind string
	}{
		{"Agent"},
		{"Model"},
		{"Query"},
		{"A2AServer"},
	}

	for _, tt := range tests {
		t.Run(tt.kind, func(t *testing.T) {
			obj := conv.NewListObject(tt.kind)
			if obj == nil {
				t.Fatalf("NewListObject(%q) = nil", tt.kind)
			}
		})
	}
}

func TestRegistryTypeConverter_NewListObject_Unknown(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()
	obj := conv.NewListObject("UnknownKind")
	if obj != nil {
		t.Errorf("expected nil for unknown kind, got %T", obj)
	}
}

func TestRegistryTypeConverter_Encode(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()

	agent := &aeosv1alpha1.Agent{}
	agent.Name = "test-agent"
	agent.Namespace = "default"

	data, err := conv.Encode(agent)
	if err != nil {
		t.Fatalf("Encode() error = %v", err)
	}

	if len(data) == 0 {
		t.Error("expected non-empty data")
	}
}

func TestRegistryTypeConverter_Decode(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()

	jsonData := []byte(`{
		"apiVersion": "aeos.pankajpatel-123.github.io/v1alpha1",
		"kind": "Agent",
		"metadata": {
			"name": "test-agent",
			"namespace": "default"
		},
		"spec": {}
	}`)

	obj, err := conv.Decode("Agent", jsonData)
	if err != nil {
		t.Fatalf("Decode() error = %v", err)
	}

	agent, ok := obj.(*aeosv1alpha1.Agent)
	if !ok {
		t.Fatalf("expected *Agent, got %T", obj)
	}

	if agent.Name != "test-agent" {
		t.Errorf("expected name 'test-agent', got '%s'", agent.Name)
	}
}

func TestRegistryTypeConverter_Decode_Unknown(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()
	_, err := conv.Decode("UnknownKind", []byte(`{}`))
	if err == nil {
		t.Error("expected error for unknown kind")
	}
}

func TestRegistryTypeConverter_Decode_InvalidJSON(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()
	_, err := conv.Decode("Agent", []byte(`invalid json`))
	if err == nil {
		t.Error("expected error for invalid JSON")
	}
}

func TestRegistryTypeConverter_APIVersion(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()

	tests := []struct {
		kind     string
		expected string
	}{
		{"Agent", "aeos.pankajpatel-123.github.io/v1alpha1"},
		{"Model", "aeos.pankajpatel-123.github.io/v1alpha1"},
		{"Query", "aeos.pankajpatel-123.github.io/v1alpha1"},
		{"A2AServer", "aeos.pankajpatel-123.github.io/v1prealpha1"},
		{"ExecutionEngine", "aeos.pankajpatel-123.github.io/v1prealpha1"},
		{"UnknownKind", "aeos.pankajpatel-123.github.io/v1alpha1"},
	}

	for _, tt := range tests {
		t.Run(tt.kind, func(t *testing.T) {
			got := conv.APIVersion(tt.kind)
			if got != tt.expected {
				t.Errorf("APIVersion(%q) = %q, want %q", tt.kind, got, tt.expected)
			}
		})
	}
}

func TestRegistryTypeConverter_RoundTrip(t *testing.T) {
	t.Parallel()
	conv := NewRegistryTypeConverter()

	agent := &aeosv1alpha1.Agent{}
	agent.Name = "roundtrip-agent"
	agent.Namespace = "test-ns"
	agent.Spec.ModelRef = &aeosv1alpha1.AgentModelRef{Name: "test-model"}

	data, err := conv.Encode(agent)
	if err != nil {
		t.Fatalf("Encode() error = %v", err)
	}

	decoded, err := conv.Decode("Agent", data)
	if err != nil {
		t.Fatalf("Decode() error = %v", err)
	}

	decodedAgent, ok := decoded.(*aeosv1alpha1.Agent)
	if !ok {
		t.Fatalf("expected *Agent, got %T", decoded)
	}

	if decodedAgent.Name != agent.Name {
		t.Errorf("name mismatch: got %q, want %q", decodedAgent.Name, agent.Name)
	}
	if decodedAgent.Namespace != agent.Namespace {
		t.Errorf("namespace mismatch: got %q, want %q", decodedAgent.Namespace, agent.Namespace)
	}
}
