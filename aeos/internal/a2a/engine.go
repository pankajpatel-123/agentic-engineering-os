/* Copyright 2025. McKinsey & Company */

package a2a

import (
	"context"
	"fmt"

	"k8s.io/apimachinery/pkg/types"
	"sigs.k8s.io/controller-runtime/pkg/client"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	aeosv1prealpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1prealpha1"
)

func IsNamedEngine(ref *aeosv1alpha1.ExecutionEngineRef) bool {
	return ref != nil && ref.Name != "" && ref.Name != ExecutionEngineA2A
}

func ResolveExecutionEngineAddress(ctx context.Context, k8sClient client.Client, ref *aeosv1alpha1.ExecutionEngineRef, defaultNamespace string) (string, *aeosv1prealpha1.ExecutionEngine, error) {
	namespace := ref.Namespace
	if namespace == "" {
		namespace = defaultNamespace
	}

	var engineCRD aeosv1prealpha1.ExecutionEngine
	if err := k8sClient.Get(ctx, types.NamespacedName{Name: ref.Name, Namespace: namespace}, &engineCRD); err != nil {
		return "", nil, fmt.Errorf("execution engine %s not found in namespace %s: %w", ref.Name, namespace, err)
	}

	if engineCRD.Status.LastResolvedAddress == "" {
		return "", nil, fmt.Errorf("execution engine %s address not yet resolved", ref.Name)
	}

	return engineCRD.Status.LastResolvedAddress, &engineCRD, nil
}
