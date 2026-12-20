/* Copyright 2025. McKinsey & Company */

package cacheradapter

import (
	aeosstorage "github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/storage"
)

func mapError(err error) error {
	if err == nil {
		return nil
	}
	if apiErr := aeosstorage.ResourceVersionAPIError(err); apiErr != nil {
		return apiErr
	}
	return err
}
