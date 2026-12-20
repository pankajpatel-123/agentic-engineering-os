const AEOS_DOCS = 'https://pankajpatel-123.github.io/agentic-engineering-os';
const MARKETPLACE_DOCS =
  'https://mckinsey.github.io/agents-at-scale-marketplace';

export const DOCS_URLS = {
  root: `${AEOS_DOCS}/`,
  a2aServers: `${AEOS_DOCS}/reference/resources/a2aserver/`,
  a2aTasks: `${AEOS_DOCS}/reference/resources/a2atask/`,
  agents: `${AEOS_DOCS}/user-guide/agents/`,
  apiKeys: `${AEOS_DOCS}/developer-guide/authentication/#api-key-authentication`,
  configurations: `${AEOS_DOCS}/user-guide/configurations/`,
  events: `${AEOS_DOCS}/developer-guide/logging-and-events/`,
  executionEngines: `${AEOS_DOCS}/reference/resources/executionengine/`,
  fileGateway: `${MARKETPLACE_DOCS}/services/file-gateway/`,
  fileGatewaySizeLimits: `${MARKETPLACE_DOCS}/services/file-gateway/#file-size-limitations`,
  memory: `${AEOS_DOCS}/reference/resources/memory/`,
  models: `${AEOS_DOCS}/user-guide/models/`,
  observability: `${AEOS_DOCS}/developer-guide/observability/`,
  queries: `${AEOS_DOCS}/user-guide/queries/`,
  secretLabels: `${AEOS_DOCS}/user-guide/secrets/#create-a-secret-with-kubectl`,
  teams: `${AEOS_DOCS}/user-guide/teams/`,
  tools: `${AEOS_DOCS}/user-guide/tools/`,
} as const;
