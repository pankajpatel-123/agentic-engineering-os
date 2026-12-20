package v1

import (
	ctrl "sigs.k8s.io/controller-runtime"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/validation"
)

// +kubebuilder:webhook:path=/mutate-aeos-pankajpatel-123-github-io-v1alpha1-mcpserver,mutating=true,failurePolicy=fail,sideEffects=None,groups=aeos.pankajpatel-123.github.io,resources=mcpservers,verbs=create;update,versions=v1alpha1,name=mmcpserver-v1.kb.io,admissionReviewVersions=v1

// +kubebuilder:webhook:path=/validate-aeos-pankajpatel-123-github-io-v1alpha1-mcpserver,mutating=false,failurePolicy=fail,sideEffects=None,groups=aeos.pankajpatel-123.github.io,resources=mcpservers,verbs=create;update,versions=v1alpha1,name=vmcpserver-v1.kb.io,admissionReviewVersions=v1

func SetupMCPServerWebhookWithManager(mgr ctrl.Manager) error {
	lookup := &validation.WebhookLookup{Client: mgr.GetClient()}
	v := validation.NewValidator(lookup)
	return ctrl.NewWebhookManagedBy(mgr, &aeosv1alpha1.MCPServer{}).
		WithDefaulter(&validation.WebhookDefaulter[*aeosv1alpha1.MCPServer]{Lookup: lookup}).
		WithValidator(&validation.WebhookValidator[*aeosv1alpha1.MCPServer]{V: v}).
		Complete()
}
