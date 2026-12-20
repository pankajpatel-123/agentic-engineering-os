set -euo pipefail
cd "$(dirname "$0")"
k() { kubectl --namespace default "$@"; }
k get crd agents.aeos.pankajpatel-123.github.io executionengines.aeos.pankajpatel-123.github.io queries.aeos.pankajpatel-123.github.io >/dev/null
k get service aeos-dashboard >/dev/null
kubectl create namespace aeos-relay --dry-run=client -o yaml | kubectl apply -f -
relay() { kubectl --namespace aeos-relay "$@"; }
relay create configmap codex-personal --from-file=relay.py --dry-run=client -o yaml | relay apply -f -
kubectl apply -f cluster.yaml
relay rollout restart deployment/codex-personal
relay rollout status deployment/codex-personal --timeout=90s
for analyst in ticket-analyst-codex ticket-analyst; do
python3 - "$analyst" <<'PY' | k apply -f -
import json
import sys
from pathlib import Path

print(json.dumps({
    "apiVersion": "aeos.pankajpatel-123.github.io/v1alpha1",
    "kind": "Agent",
    "metadata": {"name": sys.argv[1]},
    "spec": {
        "description": "Personal Codex ticket analysis. Send text from the main laptop dashboard on port 3285.",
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
        "apiVersion": "aeos.pankajpatel-123.github.io/v1alpha1",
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
