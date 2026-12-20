package recorder

import (
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/eventing"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/eventing/recorder/operations"
)

type toolRecorder struct {
	operations.OperationTracker
	emitter eventing.EventEmitter
}

func NewToolRecorder(emitter, operationEmitter eventing.EventEmitter) eventing.ToolRecorder {
	return &toolRecorder{
		OperationTracker: operations.NewOperationTracker(operationEmitter),
		emitter:          emitter,
	}
}
