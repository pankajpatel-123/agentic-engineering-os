package v1prealpha1

import (
	ctrl "sigs.k8s.io/controller-runtime"

	aeosv1prealpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1prealpha1"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/validation"
)

// +kubebuilder:webhook:path=/validate-aeos-pankajpatel-123-github-io-v1prealpha1-a2aserver,mutating=false,failurePolicy=fail,sideEffects=None,groups=aeos.pankajpatel-123.github.io,resources=a2aservers,verbs=create;update,versions=v1prealpha1,name=va2aserver-v1prealpha1.kb.io,admissionReviewVersions=v1

func SetupA2AServerWebhookWithManager(mgr ctrl.Manager) error {
	v := validation.NewValidator(&validation.WebhookLookup{Client: mgr.GetClient()})
	return ctrl.NewWebhookManagedBy(mgr, &aeosv1prealpha1.A2AServer{}).
		WithValidator(&validation.WebhookValidator[*aeosv1prealpha1.A2AServer]{V: v}).
		Complete()
}
