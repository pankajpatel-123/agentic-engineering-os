package v1

import (
	ctrl "sigs.k8s.io/controller-runtime"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/validation"
)

// +kubebuilder:webhook:path=/validate-aeos-pankajpatel-123-github-io-v1alpha1-aeosconfig,mutating=false,failurePolicy=fail,sideEffects=None,groups=aeos.pankajpatel-123.github.io,resources=aeosconfigs,verbs=create;update,versions=v1alpha1,name=varkconfig-v1.kb.io,admissionReviewVersions=v1

func SetupAeosConfigWebhookWithManager(mgr ctrl.Manager) error {
	v := validation.NewValidator(&validation.WebhookLookup{Client: mgr.GetClient()})
	return ctrl.NewWebhookManagedBy(mgr, &aeosv1alpha1.AeosConfig{}).
		WithValidator(&validation.WebhookValidator[*aeosv1alpha1.AeosConfig]{V: v}).
		Complete()
}
