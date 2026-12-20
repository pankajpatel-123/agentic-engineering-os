/* Copyright 2025. McKinsey & Company */

package controller

import (
	"context"
	"errors"
	"math/rand"
	"os"
	"strconv"
	"time"

	"k8s.io/apimachinery/pkg/api/meta"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	ctrl "sigs.k8s.io/controller-runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	logf "sigs.k8s.io/controller-runtime/pkg/log"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	completions "github.com/pankajpatel-123/agentic-engineering-os/aeos/executors/completions"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/eventing"
	eventnoop "github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/eventing/noop"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/telemetry"
	telenoop "github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/telemetry/noop"
)

const (
	// Condition types
	ModelAvailable = "ModelAvailable"

	ModelProbeFailedReason  = "ModelProbeFailed"
	BaseURLNotAllowedReason = "BaseURLNotAllowed"
)

type ModelReconciler struct {
	client.Client
	Scheme    *runtime.Scheme
	Telemetry telemetry.Provider
	Eventing  eventing.Provider
}

// +kubebuilder:rbac:groups=aeos.pankajpatel-123.github.io,resources=models,verbs=get;list;watch;create;update;patch;delete
// +kubebuilder:rbac:groups=aeos.pankajpatel-123.github.io,resources=models/status,verbs=get;update;patch
// +kubebuilder:rbac:groups=aeos.pankajpatel-123.github.io,resources=models/finalizers,verbs=update
// +kubebuilder:rbac:groups="",resources=events,verbs=create;patch
// +kubebuilder:rbac:groups="",resources=configmaps,verbs=get;list;watch

func (r *ModelReconciler) Reconcile(ctx context.Context, req ctrl.Request) (ctrl.Result, error) {
	log := logf.FromContext(ctx)

	var model aeosv1alpha1.Model
	if err := r.Get(ctx, req.NamespacedName, &model); err != nil {
		if client.IgnoreNotFound(err) != nil {
			log.Error(err, "unable to fetch model", "model", req.NamespacedName)
		}
		return ctrl.Result{}, client.IgnoreNotFound(err)
	}

	// Initialize conditions if empty
	if len(model.Status.Conditions) == 0 {
		if _, err := r.reconcileCondition(ctx, &model, ModelAvailable, metav1.ConditionUnknown, "Initializing", "Model availability is being determined"); err != nil {
			return ctrl.Result{}, err
		}
	}

	// Probe the model to test whether it is available.
	result := r.probeModel(ctx, model)

	pollInterval := getPollInterval(model.Spec.PollInterval)

	if !result.Available {
		reason := result.Reason
		if reason == "" {
			reason = ModelProbeFailedReason
		}
		changed, err := r.reconcileCondition(ctx, &model, ModelAvailable, metav1.ConditionFalse, reason, result.Message)
		if err != nil {
			return ctrl.Result{}, err
		}
		// Log every probe failure for visibility
		log.Info("model probe failed",
			"model", model.Name,
			"reason", reason,
			"status", result.Message,
			"details", result.DetailedError)
		// Only emit event when condition changes to avoid spamming
		if changed {
			r.Eventing.ModelRecorder().ModelUnavailable(ctx, &model, result.Message)
		}
		return ctrl.Result{RequeueAfter: addJitter(pollInterval)}, nil
	}

	// Success case - model is available
	if _, err := r.reconcileCondition(ctx, &model, ModelAvailable, metav1.ConditionTrue, "Available", result.Message); err != nil {
		return ctrl.Result{}, err
	}

	// Continue polling at regular interval with jitter to prevent thundering herd
	return ctrl.Result{RequeueAfter: addJitter(pollInterval)}, nil
}

// addJitter adds ±10% random jitter to a duration to prevent thundering herd
func addJitter(d time.Duration) time.Duration {
	jitter := float64(d) * 0.1 * (2*rand.Float64() - 1)
	return d + time.Duration(jitter)
}

func (r *ModelReconciler) probeModel(ctx context.Context, model aeosv1alpha1.Model) ProbeResult {
	noopTelemetryRecorder := telenoop.NewModelRecorder()
	noopEventingRecorder := eventnoop.NewModelRecorder()
	resolvedModel, err := completions.LoadModel(ctx, r.Client, &aeosv1alpha1.AgentModelRef{
		Name:      model.Name,
		Namespace: model.Namespace,
	}, model.Namespace, nil, noopTelemetryRecorder, noopEventingRecorder)
	var notAllowed *completions.BaseURLNotAllowedError
	if errors.As(err, &notAllowed) {
		return ProbeResult{
			Available:     false,
			Reason:        BaseURLNotAllowedReason,
			Message:       notAllowed.Error(),
			DetailedError: errors.Unwrap(notAllowed),
		}
	}
	if err != nil {
		return ProbeResult{
			Available:     false,
			Message:       err.Error(),
			DetailedError: err,
		}
	}

	timeout := 60 * time.Second
	if timeoutStr := os.Getenv("AEOS_MODEL_PROBE_TIMEOUT_SECONDS"); timeoutStr != "" {
		if timeoutSecs, err := strconv.Atoi(timeoutStr); err == nil && timeoutSecs > 0 {
			timeout = time.Duration(timeoutSecs) * time.Second
		}
	}

	result := ProbeModel(ctx, resolvedModel, timeout)
	return result
}

// reconcileCondition updates a condition on the Model and updates status
// Returns true if the condition changed, false otherwise
func (r *ModelReconciler) reconcileCondition(ctx context.Context, model *aeosv1alpha1.Model, conditionType string, status metav1.ConditionStatus, reason, message string) (bool, error) {
	changed := meta.SetStatusCondition(&model.Status.Conditions, metav1.Condition{
		Type:               conditionType,
		Status:             status,
		Reason:             reason,
		Message:            message,
		ObservedGeneration: model.Generation,
	})

	if !changed {
		return false, nil
	}

	// Update status
	return true, r.updateStatus(ctx, model)
}

// updateStatus updates the Model status
func (r *ModelReconciler) updateStatus(ctx context.Context, model *aeosv1alpha1.Model) error {
	return updateStatusIgnoringDeleted(ctx, r.Client, model, "model")
}

func (r *ModelReconciler) SetupWithManager(mgr ctrl.Manager) error {
	return ctrl.NewControllerManagedBy(mgr).
		For(&aeosv1alpha1.Model{}).
		Named("model").
		Complete(r)
}
