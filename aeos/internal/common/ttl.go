/* Copyright 2025. McKinsey & Company */

package common

import (
	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
)

func TtlSecondsFromQuery(query *aeosv1alpha1.Query) *int64 {
	if query.Spec.TTL == nil {
		return nil
	}
	secs := int64(query.Spec.TTL.Seconds())
	return &secs
}
