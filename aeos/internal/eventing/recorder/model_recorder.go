package recorder

import (
	"context"

	"k8s.io/apimachinery/pkg/runtime"

	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/eventing"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/eventing/recorder/operations"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/eventing/recorder/tokens"
)

type modelRecorder struct {
	tokens.TokenCollector
	operations.OperationTracker
	emitter eventing.EventEmitter
}

func NewModelRecorder(emitter, operationEmitter eventing.EventEmitter) eventing.ModelRecorder {
	return &modelRecorder{
		TokenCollector:   tokens.NewTokenCollector(),
		OperationTracker: operations.NewOperationTracker(operationEmitter),
		emitter:          emitter,
	}
}

func (t *modelRecorder) ModelUnavailable(ctx context.Context, model runtime.Object, reason string) {
	t.emitter.EmitWarning(ctx, model, "ModelUnavailable", reason)
}
