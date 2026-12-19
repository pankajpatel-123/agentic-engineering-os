set -euo pipefail
cd "$(dirname "$0")"
k() { kubectl --namespace default "$@"; }
k create configmap codex-personal --from-file=relay.py --dry-run=client -o yaml | k apply -f -
k apply -f cluster.yaml
k rollout restart deployment/codex-personal
k rollout status deployment/codex-personal --timeout=90s
for analyst in ticket-analyst-codex ticket-analyst; do
python3 - "$analyst" <<'PY' | k apply -f -
import json
import sys
from pathlib import Path

print(json.dumps({
    "apiVersion": "ark.mckinsey.com/v1alpha1",
    "kind": "Agent",
    "metadata": {"name": sys.argv[1]},
    "spec": {
        "description": "Personal Codex ticket analysis. Send text from the main laptop dashboard on port 3275.",
        "executionEngine": {"name": "codex-personal", "namespace": "default"},
        "prompt": Path("prompt.txt").read_text().strip(),
    },
}))
PY
k wait --for=condition=Available "agent/$analyst" --timeout=60s
done
python3 - <<'PY' | k apply -f -
import json
from pathlib import Path

roles = json.loads(Path("roles.json").read_text())
print(json.dumps({"apiVersion": "v1", "kind": "List", "items": [
    {
        "apiVersion": "ark.mckinsey.com/v1alpha1",
        "kind": "Agent",
        "metadata": {"name": name},
        "spec": {
            "description": "Route a question or submit a change for design review." if name == "ticket-review" else "Greenfield workflow. Start from Projects." if name in ("product-manager", "prd-reviewer", "architecture-reviewer", "delivery-planner", "logic-developer", "ui-developer", "implementation-reviewer", "implementation-qa") else "Internal step of ticket-review. Start from ticket-review.",
            "executionEngine": {"name": "codex-personal", "namespace": "default"},
            "prompt": prompt,
        },
    } for name, prompt in roles.items()
]}))
PY
for role in ticket-review business-analyst solution-architect qa-engineer ticket-reviewer repository-analyst code-explainer code-search product-manager prd-reviewer architecture-reviewer delivery-planner logic-developer ui-developer implementation-reviewer implementation-qa; do
  k wait --for='jsonpath={.status.conditions[?(@.type=="Available")].status}=True' "agent/$role" --timeout=60s
done
