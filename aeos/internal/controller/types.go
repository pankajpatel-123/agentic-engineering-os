/* Copyright 2025. McKinsey & Company */

package controller

import (
	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/annotations"
)

const (
	statusPending       = aeosv1alpha1.QueryPhasePending
	statusProvisioning  = aeosv1alpha1.QueryPhaseProvisioning
	statusRunning       = aeosv1alpha1.QueryPhaseRunning
	statusQueued        = aeosv1alpha1.QueryPhaseQueued
	statusInputRequired = aeosv1alpha1.QueryPhaseInputRequired
	statusDone          = aeosv1alpha1.QueryPhaseDone
	statusError         = aeosv1alpha1.QueryPhaseError
	statusCanceled      = aeosv1alpha1.QueryPhaseCanceled
	statusReady         = "ready"

	finalizer = annotations.Finalizer
)
