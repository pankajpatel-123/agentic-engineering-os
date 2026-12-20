package v1

import (
	ctrl "sigs.k8s.io/controller-runtime"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/validation"
)

// +kubebuilder:webhook:path=/mutate-aeos-pankajpatel-123-github-io-v1alpha1-team,mutating=true,failurePolicy=fail,sideEffects=None,groups=aeos.pankajpatel-123.github.io,resources=teams,verbs=create;update,versions=v1alpha1,name=mteam-v1.kb.io,admissionReviewVersions=v1

// +kubebuilder:webhook:path=/validate-aeos-pankajpatel-123-github-io-v1alpha1-team,mutating=false,failurePolicy=fail,sideEffects=None,groups=aeos.pankajpatel-123.github.io,resources=teams,verbs=create;update,versions=v1alpha1,name=vteam-v1.kb.io,admissionReviewVersions=v1

func SetupTeamWebhookWithManager(mgr ctrl.Manager) error {
	lookup := &validation.WebhookLookup{Client: mgr.GetClient()}
	v := validation.NewValidator(lookup)
	return ctrl.NewWebhookManagedBy(mgr, &aeosv1alpha1.Team{}).
		WithDefaulter(&validation.WebhookDefaulter[*aeosv1alpha1.Team]{Lookup: lookup}).
		WithValidator(&validation.WebhookValidator[*aeosv1alpha1.Team]{V: v}).
		Complete()
}
