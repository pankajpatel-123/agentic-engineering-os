/* Copyright 2025. McKinsey & Company */

package a2a

import (
	"fmt"
	"time"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	"k8s.io/apimachinery/pkg/api/meta"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"trpc.group/trpc-go/trpc-a2a-go/protocol"
)

const (
	PhasePending       = "pending"
	PhaseAssigned      = "assigned"
	PhaseRunning       = "running"
	PhaseInputRequired = "input-required"
	PhaseAuthRequired  = "auth-required"
	PhaseCompleted     = "completed"
	PhaseFailed        = "failed"
	PhaseCancelled     = "cancelled"
	PhaseUnknown       = "unknown"
)

const (
	ConditionReasonApprovalRejected         = "ApprovalRejected"
	ConditionReasonApprovalGranted          = "ApprovalGranted"
	ConditionReasonApprovalTimeoutRejected  = "ApprovalTimeoutRejected"
	ConditionReasonApprovalTimeoutProceeded = "ApprovalTimeoutProceeded"
)

const (
	PartKindText = "text"
	PartKindData = "data"
	PartKindFile = "file"
)

func ConvertA2AStateToPhase(state string) string {
	switch state {
	case "submitted":
		return PhaseAssigned
	case "working":
		return PhaseRunning
	case "input-required":
		return PhaseInputRequired
	case "auth-required":
		return PhaseAuthRequired
	case "completed":
		return PhaseCompleted
	case "failed":
		return PhaseFailed
	case "canceled":
		return PhaseCancelled
	case "rejected":
		return PhaseFailed
	default:
		return PhaseUnknown
	}
}

func IsTerminalPhase(phase string) bool {
	return phase == PhaseCompleted || phase == PhaseFailed || phase == PhaseCancelled
}

func convertPartFromProtocol(part interface{}) aeosv1alpha1.A2ATaskPart {
	switch p := part.(type) {
	case *protocol.TextPart:
		return aeosv1alpha1.A2ATaskPart{
			Kind: PartKindText,
			Text: p.Text,
		}
	case *protocol.DataPart:
		return aeosv1alpha1.A2ATaskPart{
			Kind: PartKindData,
			Data: fmt.Sprintf("%v", p.Data),
		}
	case *protocol.FilePart:
		taskPart := aeosv1alpha1.A2ATaskPart{
			Kind: PartKindFile,
		}
		if fileWithURI, ok := p.File.(*protocol.FileWithURI); ok {
			taskPart.URI = fileWithURI.URI
			if fileWithURI.MimeType != nil {
				taskPart.MimeType = *fileWithURI.MimeType
			}
		}
		if fileWithBytes, ok := p.File.(*protocol.FileWithBytes); ok {
			taskPart.Data = fileWithBytes.Bytes
			if fileWithBytes.MimeType != nil {
				taskPart.MimeType = *fileWithBytes.MimeType
			}
		}
		return taskPart
	default:
		return aeosv1alpha1.A2ATaskPart{
			Kind: PartKindText,
			Text: "unknown part type",
		}
	}
}

func convertArtifactsFromProtocol(protocolArtifacts []protocol.Artifact) []aeosv1alpha1.A2ATaskArtifact {
	artifacts := make([]aeosv1alpha1.A2ATaskArtifact, 0, len(protocolArtifacts))
	for _, artifact := range protocolArtifacts {
		var parts []aeosv1alpha1.A2ATaskPart
		for _, part := range artifact.Parts {
			parts = append(parts, convertPartFromProtocol(part))
		}

		metadata := convertMetadataToStringMap(artifact.Metadata)

		if len(parts) > 0 {
			taskArtifact := aeosv1alpha1.A2ATaskArtifact{
				ArtifactID: artifact.ArtifactID,
				Parts:      parts,
				Metadata:   metadata,
			}
			if artifact.Name != nil {
				taskArtifact.Name = *artifact.Name
			}
			if artifact.Description != nil {
				taskArtifact.Description = *artifact.Description
			}
			artifacts = append(artifacts, taskArtifact)
		}
	}
	return artifacts
}

func convertHistoryFromProtocol(protocolHistory []protocol.Message) []aeosv1alpha1.A2ATaskMessage {
	history := make([]aeosv1alpha1.A2ATaskMessage, 0, len(protocolHistory))
	for _, msg := range protocolHistory {
		var msgParts []aeosv1alpha1.A2ATaskPart
		for _, part := range msg.Parts {
			msgParts = append(msgParts, convertPartFromProtocol(part))
		}

		msgMetadata := convertMetadataToStringMap(msg.Metadata)

		if len(msgParts) > 0 {
			historyMessage := aeosv1alpha1.A2ATaskMessage{
				MessageID: msg.MessageID,
				Role:      string(msg.Role),
				Parts:     msgParts,
				Metadata:  msgMetadata,
			}
			history = append(history, historyMessage)
		}
	}
	return history
}

func convertStatusMessageFromProtocol(statusMessage *protocol.Message) (*aeosv1alpha1.A2ATaskMessage, []aeosv1alpha1.A2ATaskPart) {
	if statusMessage == nil {
		return nil, nil
	}

	msgParts := make([]aeosv1alpha1.A2ATaskPart, 0, len(statusMessage.Parts))
	for _, part := range statusMessage.Parts {
		msgParts = append(msgParts, convertPartFromProtocol(part))
	}

	msgMetadata := convertMetadataToStringMap(statusMessage.Metadata)

	message := &aeosv1alpha1.A2ATaskMessage{
		MessageID: statusMessage.MessageID,
		Role:      string(statusMessage.Role),
		Parts:     msgParts,
		Metadata:  msgMetadata,
	}

	return message, msgParts
}

func convertMetadataToStringMap(metadata map[string]any) map[string]string {
	result := make(map[string]string)
	for k, v := range metadata {
		result[k] = fmt.Sprintf("%v", v)
	}
	return result
}

func PopulateA2ATaskStatusFromProtocol(status *aeosv1alpha1.A2ATaskStatus, task *protocol.Task) {
	artifacts := convertArtifactsFromProtocol(task.Artifacts)
	history := convertHistoryFromProtocol(task.History)
	taskMetadata := convertMetadataToStringMap(task.Metadata)

	message, msgParts := convertStatusMessageFromProtocol(task.Status.Message)
	if len(msgParts) > 0 {
		history = append(history, *message)
	}

	status.ProtocolState = string(task.Status.State)
	status.Phase = ConvertA2AStateToPhase(string(task.Status.State))
	status.ContextID = task.ContextID
	status.Artifacts = artifacts
	status.History = history
	status.ProtocolMetadata = taskMetadata
	status.LastStatusMessage = message
	status.LastStatusTimestamp = task.Status.Timestamp
}

func MergeArtifacts(existingStatus, newStatus *aeosv1alpha1.A2ATaskStatus) {
	existingArtifactIds := make(map[string]bool)
	for _, artifact := range existingStatus.Artifacts {
		existingArtifactIds[artifact.ArtifactID] = true
	}

	for _, newArtifact := range newStatus.Artifacts {
		if !existingArtifactIds[newArtifact.ArtifactID] {
			existingStatus.Artifacts = append(existingStatus.Artifacts, newArtifact)
		}
	}
}

func MergeHistory(existingStatus, newStatus *aeosv1alpha1.A2ATaskStatus) {
	if len(newStatus.History) == 0 {
		return
	}

	existingMessageIds := make(map[string]bool)
	for _, existingMsg := range existingStatus.History {
		if existingMsg.MessageID != "" {
			existingMessageIds[existingMsg.MessageID] = true
		}
	}

	for _, newMsg := range newStatus.History {
		if newMsg.MessageID != "" && !existingMessageIds[newMsg.MessageID] {
			existingStatus.History = append(existingStatus.History, newMsg)
			existingMessageIds[newMsg.MessageID] = true
		}
	}
}

func UpdateA2ATaskStatus(a2aTaskStatus *aeosv1alpha1.A2ATaskStatus, task *protocol.Task) {
	if task == nil {
		return
	}

	oldPhase := a2aTaskStatus.Phase
	newTaskData := aeosv1alpha1.A2ATaskStatus{}
	PopulateA2ATaskStatusFromProtocol(&newTaskData, task)

	if len(a2aTaskStatus.History) == 0 && len(a2aTaskStatus.Artifacts) == 0 {
		PopulateA2ATaskStatusFromProtocol(a2aTaskStatus, task)
		setTaskTimestamps(a2aTaskStatus, oldPhase, task)
		return
	}

	MergeArtifacts(a2aTaskStatus, &newTaskData)
	MergeHistory(a2aTaskStatus, &newTaskData)

	a2aTaskStatus.ProtocolState = newTaskData.ProtocolState
	a2aTaskStatus.ProtocolMetadata = newTaskData.ProtocolMetadata
	a2aTaskStatus.ContextID = newTaskData.ContextID
	a2aTaskStatus.LastStatusMessage = newTaskData.LastStatusMessage
	a2aTaskStatus.LastStatusTimestamp = newTaskData.LastStatusTimestamp

	setTaskTimestamps(a2aTaskStatus, oldPhase, task)
}

func setTaskTimestamps(status *aeosv1alpha1.A2ATaskStatus, oldPhase string, task *protocol.Task) {
	newPhase := ConvertA2AStateToPhase(string(task.Status.State))
	status.Phase = newPhase

	if oldPhase == PhasePending && status.StartTime == nil {
		if timestamp := parseProtocolTimestamp(task.Status.Timestamp); timestamp != nil {
			status.StartTime = timestamp
		}
	}

	if !IsTerminalPhase(oldPhase) && IsTerminalPhase(newPhase) {
		if timestamp := parseProtocolTimestamp(task.Status.Timestamp); timestamp != nil {
			status.CompletionTime = timestamp
		}
	}
}

func parseProtocolTimestamp(rfc3339Timestamp string) *metav1.Time {
	if rfc3339Timestamp == "" {
		return nil
	}
	parsedTime, err := time.Parse(time.RFC3339, rfc3339Timestamp)
	if err != nil {
		return nil
	}
	timestamp := metav1.NewTime(parsedTime)
	return &timestamp
}

// IsUserRejection checks if an A2ATask was explicitly rejected by a user.
// Returns true if the task has a Completed condition with reason ApprovalRejected.
func IsUserRejection(task *aeosv1alpha1.A2ATask) bool {
	cond := meta.FindStatusCondition(task.Status.Conditions, string(aeosv1alpha1.A2ATaskCompleted))
	return cond != nil && cond.Reason == ConditionReasonApprovalRejected
}

// IsHITLApprovalTask reports whether the A2ATask originated from a human-in-the-loop
// approval flow. Approval tasks are created directly by the executor and carry no
// A2AServerRef; external A2A agent tasks (blocking or streaming) always reference the
// A2AServer they poll. Only approval tasks are resumable by the completions executor.
func IsHITLApprovalTask(task *aeosv1alpha1.A2ATask) bool {
	return task.Spec.A2AServerRef == nil
}

// IsResumableDenial reports whether the agent should resume to handle the denial
// gracefully. Covers both explicit user rejection and timeout-driven rejection so
// that the agent can respond to the user in either case.
func IsResumableDenial(task *aeosv1alpha1.A2ATask) bool {
	cond := meta.FindStatusCondition(task.Status.Conditions, string(aeosv1alpha1.A2ATaskCompleted))
	if cond == nil {
		return false
	}
	return cond.Reason == ConditionReasonApprovalRejected ||
		cond.Reason == ConditionReasonApprovalTimeoutRejected
}

// IsTimeoutRejection reports whether the A2ATask was rejected because the
// approval timeout expired (as opposed to an explicit user rejection).
func IsTimeoutRejection(task *aeosv1alpha1.A2ATask) bool {
	cond := meta.FindStatusCondition(task.Status.Conditions, string(aeosv1alpha1.A2ATaskCompleted))
	return cond != nil && cond.Reason == ConditionReasonApprovalTimeoutRejected
}
