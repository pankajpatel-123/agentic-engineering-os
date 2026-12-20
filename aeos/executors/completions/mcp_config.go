package completions

import (
	"os"
	"strconv"
	"time"

	aeosmcp "github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/mcp"
)

const (
	mcpMaxAttemptsEnv         = "AEOS_MCP_TOOL_CALL_MAX_ATTEMPTS"
	mcpRetryBudgetSecondsEnv  = "AEOS_MCP_TOOL_CALL_RETRY_BUDGET_SECONDS"
	defaultMCPMaxAttempts     = 3
	defaultMCPRetryBudgetSecs = 30
)

func mcpToolCallRetryConfig() aeosmcp.RetryConfig {
	cfg := aeosmcp.RetryConfig{
		MaxAttempts: defaultMCPMaxAttempts,
		Budget:      defaultMCPRetryBudgetSecs * time.Second,
	}
	if v, err := strconv.Atoi(os.Getenv(mcpMaxAttemptsEnv)); err == nil && v > 0 {
		cfg.MaxAttempts = v
	}
	if v, err := strconv.Atoi(os.Getenv(mcpRetryBudgetSecondsEnv)); err == nil && v > 0 {
		cfg.Budget = time.Duration(v) * time.Second
	}
	return cfg
}
