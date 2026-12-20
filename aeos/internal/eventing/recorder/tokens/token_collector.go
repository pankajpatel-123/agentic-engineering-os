package tokens

import (
	"context"

	"github.com/openai/openai-go"
	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
)

type tokenUsageKeyType struct{}

var tokenUsageKey = tokenUsageKeyType{}

type TokenCollector struct{}

func NewTokenCollector() TokenCollector {
	return TokenCollector{}
}

func (tc *TokenCollector) StartTokenCollection(ctx context.Context) context.Context {
	usage := &aeosv1alpha1.TokenUsage{}
	return context.WithValue(ctx, tokenUsageKey, usage)
}

func (tc *TokenCollector) AddTokens(ctx context.Context, promptTokens, completionTokens, totalTokens, cachedTokens int64) {
	usage, ok := ctx.Value(tokenUsageKey).(*aeosv1alpha1.TokenUsage)
	if !ok || usage == nil {
		return
	}

	usage.PromptTokens += promptTokens
	usage.CompletionTokens += completionTokens
	usage.TotalTokens += totalTokens
	usage.CachedTokens += cachedTokens
}

func (tc *TokenCollector) AddTokenUsage(ctx context.Context, usage aeosv1alpha1.TokenUsage) {
	tc.AddTokens(ctx, usage.PromptTokens, usage.CompletionTokens, usage.TotalTokens, usage.CachedTokens)
}

func (tc *TokenCollector) AddCompletionUsage(ctx context.Context, usage openai.CompletionUsage) {
	tc.AddTokens(ctx, usage.PromptTokens, usage.CompletionTokens, usage.TotalTokens, usage.PromptTokensDetails.CachedTokens)
}

func (tc *TokenCollector) GetTokenSummary(ctx context.Context) aeosv1alpha1.TokenUsage {
	usage, ok := ctx.Value(tokenUsageKey).(*aeosv1alpha1.TokenUsage)
	if !ok || usage == nil {
		return aeosv1alpha1.TokenUsage{}
	}

	return *usage
}
