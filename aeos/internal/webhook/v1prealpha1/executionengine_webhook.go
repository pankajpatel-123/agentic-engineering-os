package v1prealpha1

import (
	ctrl "sigs.k8s.io/controller-runtime"

	aeosv1prealpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1prealpha1"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/validation"
)

// +kubebuilder:webhook:path=/validate-aeos-pankajpatel-123-github-io-v1prealpha1-executionengine,mutating=false,failurePolicy=fail,sideEffects=None,groups=aeos.pankajpatel-123.github.io,resources=executionengines,verbs=create;update,versions=v1prealpha1,name=vexecutionengine-v1prealpha1.kb.io,admissionReviewVersions=v1

func SetupExecutionEngineWebhookWithManager(mgr ctrl.Manager) error {
	v := validation.NewValidator(&validation.WebhookLookup{Client: mgr.GetClient()})
	return ctrl.NewWebhookManagedBy(mgr, &aeosv1prealpha1.ExecutionEngine{}).
		WithValidator(&validation.WebhookValidator[*aeosv1prealpha1.ExecutionEngine]{V: v}).
		Complete()
}
