package recorder

import (
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/eventing"
	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/eventing/recorder/operations"
)

type memoryRecorder struct {
	operations.OperationTracker
	emitter eventing.EventEmitter
}

func NewMemoryRecorder(emitter, operationEmitter eventing.EventEmitter) eventing.MemoryRecorder {
	return &memoryRecorder{
		OperationTracker: operations.NewOperationTracker(operationEmitter),
		emitter:          emitter,
	}
}
