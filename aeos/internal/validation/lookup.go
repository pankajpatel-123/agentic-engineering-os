package validation

import (
	"context"
	"fmt"

	corev1 "k8s.io/api/core/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/apimachinery/pkg/types"
	"sigs.k8s.io/controller-runtime/pkg/client"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	aeosv1prealpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1prealpha1"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/storage"
)

type ResourceLookup interface {
	GetResource(ctx context.Context, kind, namespace, name string) (runtime.Object, error)
	GetSecret(ctx context.Context, namespace, name string) (*corev1.Secret, error)
	GetConfigMap(ctx context.Context, namespace, name string) (*corev1.ConfigMap, error)
}

type WebhookLookup struct {
	Client client.Client
}

func (l *WebhookLookup) GetResource(ctx context.Context, kind, namespace, name string) (runtime.Object, error) {
	obj := newAeosObject(kind)
	if obj == nil {
		return nil, fmt.Errorf("unknown resource kind %q", kind)
	}
	if err := l.Client.Get(ctx, types.NamespacedName{Name: name, Namespace: namespace}, obj); err != nil {
		return nil, err
	}
	return obj, nil
}

func (l *WebhookLookup) GetSecret(ctx context.Context, namespace, name string) (*corev1.Secret, error) {
	secret := &corev1.Secret{}
	if err := l.Client.Get(ctx, types.NamespacedName{Name: name, Namespace: namespace}, secret); err != nil {
		return nil, err
	}
	return secret, nil
}

func (l *WebhookLookup) GetConfigMap(ctx context.Context, namespace, name string) (*corev1.ConfigMap, error) {
	cm := &corev1.ConfigMap{}
	if err := l.Client.Get(ctx, types.NamespacedName{Name: name, Namespace: namespace}, cm); err != nil {
		return nil, err
	}
	return cm, nil
}

// GetAeosConfig fetches the cluster-wide AeosConfig singleton. Callers
// must treat any error as "no global config" and fall back to
// hardcoded defaults — never block admission due to a config read.
func (l *WebhookLookup) GetAeosConfig(ctx context.Context) (*aeosv1alpha1.AeosConfig, error) {
	cfg := &aeosv1alpha1.AeosConfig{}
	if err := l.Client.Get(ctx, types.NamespacedName{Name: AeosConfigSingletonName}, cfg); err != nil {
		return nil, err
	}
	return cfg, nil
}

type StorageLookup struct {
	Backend   storage.Backend
	K8sClient client.Reader
}

func (l *StorageLookup) GetResource(ctx context.Context, kind, namespace, name string) (runtime.Object, error) {
	return l.Backend.Get(ctx, kind, namespace, name)
}

func (l *StorageLookup) GetSecret(ctx context.Context, namespace, name string) (*corev1.Secret, error) {
	secret := &corev1.Secret{}
	if err := l.K8sClient.Get(ctx, types.NamespacedName{Name: name, Namespace: namespace}, secret); err != nil {
		return nil, err
	}
	return secret, nil
}

func (l *StorageLookup) GetConfigMap(ctx context.Context, namespace, name string) (*corev1.ConfigMap, error) {
	cm := &corev1.ConfigMap{}
	if err := l.K8sClient.Get(ctx, types.NamespacedName{Name: name, Namespace: namespace}, cm); err != nil {
		return nil, err
	}
	return cm, nil
}

// GetAeosConfig fetches the cluster-wide AeosConfig singleton from the storage
// backend. Same contract as WebhookLookup.GetAeosConfig: callers must treat any
// error as "no global config" and fall back to hardcoded defaults — never
// block admission due to a config read.
func (l *StorageLookup) GetAeosConfig(ctx context.Context) (*aeosv1alpha1.AeosConfig, error) {
	obj, err := l.Backend.Get(ctx, "AeosConfig", "", AeosConfigSingletonName)
	if err != nil {
		return nil, err
	}
	cfg, ok := obj.(*aeosv1alpha1.AeosConfig)
	if !ok {
		return nil, fmt.Errorf("unexpected type %T for AeosConfig", obj)
	}
	return cfg, nil
}

// Compile-time interface satisfaction.
var (
	_ AeosConfigLookup = (*WebhookLookup)(nil)
	_ AeosConfigLookup = (*StorageLookup)(nil)
	_ DefaultsLookup   = (*WebhookLookup)(nil)
)

func newAeosObject(kind string) client.Object {
	switch kind {
	case "Agent":
		return &aeosv1alpha1.Agent{}
	case "Model":
		return &aeosv1alpha1.Model{}
	case "Query":
		return &aeosv1alpha1.Query{}
	case "Team":
		return &aeosv1alpha1.Team{}
	case "Tool":
		return &aeosv1alpha1.Tool{}
	case "MCPServer":
		return &aeosv1alpha1.MCPServer{}
	case "Memory":
		return &aeosv1alpha1.Memory{}
	case "A2ATask":
		return &aeosv1alpha1.A2ATask{}
	case "A2AServer":
		return &aeosv1prealpha1.A2AServer{}
	case "ExecutionEngine":
		return &aeosv1prealpha1.ExecutionEngine{}
	default:
		return nil
	}
}
