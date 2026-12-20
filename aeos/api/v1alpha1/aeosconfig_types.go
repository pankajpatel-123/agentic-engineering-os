/* Copyright 2025. McKinsey & Company */

package v1alpha1

import (
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
)

// AeosConfigSpec defines cluster-wide Aeos defaults. The singleton
// object named "default" is consulted by admission webhooks when
// a Query is created without an explicit ttl or memory.
type AeosConfigSpec struct {
	// QueryTTL is the default TTL injected into Query resources
	// that do not specify spec.ttl. If unset, the hardcoded
	// fallback of 720h is used.
	// +kubebuilder:validation:Optional
	QueryTTL *metav1.Duration `json:"queryTTL,omitempty"`
	// DefaultMemory names the Memory injected into Query resources
	// that do not specify spec.memory, and only when a Memory with
	// that name exists in the Query namespace. Only name is
	// meaningful: the Memory is always resolved in the Query own
	// namespace, and an explicit namespace is rejected because a
	// cluster-wide value would commingle conversation history
	// across tenants. If unset, no memory is injected and
	// resolution falls back to the Memory named "default".
	// +kubebuilder:validation:Optional
	DefaultMemory *MemoryRef `json:"defaultMemory,omitempty"`
}

// AeosConfigStatus is reserved for future status reporting. Currently empty.
type AeosConfigStatus struct{}

// +kubebuilder:object:root=true
// +kubebuilder:subresource:status
// +kubebuilder:resource:scope=Cluster
// +kubebuilder:printcolumn:name="QueryTTL",type=string,JSONPath=`.spec.queryTTL`
// +kubebuilder:printcolumn:name="DefaultMemory",type=string,JSONPath=`.spec.defaultMemory.name`
// +kubebuilder:printcolumn:name="Age",type=date,JSONPath=`.metadata.creationTimestamp`

// AeosConfig is the Schema for cluster-wide Aeos defaults.
type AeosConfig struct {
	metav1.TypeMeta   `json:",inline"`
	metav1.ObjectMeta `json:"metadata,omitempty"`

	Spec   AeosConfigSpec   `json:"spec,omitempty"`
	Status AeosConfigStatus `json:"status,omitempty"`
}

// +kubebuilder:object:root=true

// AeosConfigList contains a list of AeosConfig.
type AeosConfigList struct {
	metav1.TypeMeta `json:",inline"`
	metav1.ListMeta `json:"metadata,omitempty"`
	Items           []AeosConfig `json:"items"`
}
