import json, pathlib, subprocess, sys, threading, time, uuid
from http.server import ThreadingHTTPServer

sys.path.insert(0, "../tools/codex-personal")
import relay


def k(*args, data=None):
    return (
        subprocess.check_output(
            ["kubectl", "--request-timeout=8s", *args],
            input=json.dumps(data).encode() if data else None,
        )
        .decode()
        .strip()
    )


def create(api, kind, name, spec):
    print(
        k(
            "create",
            "-f",
            "-",
            data={
                "apiVersion": api,
                "kind": kind,
                "metadata": {"name": name, "namespace": "default"},
                "spec": spec,
            },
        ),
        flush=True,
    )


group = "aeos.pankajpatel-123.github.io"
query = "test-" + uuid.uuid4().hex
engine = "codex-personal"
if k("config", "current-context") != "isolated":
    raise RuntimeError("Expected isolated Kubernetes context")
resources = json.loads(k("get", "crd", "-o", "json"))["items"]
if len(resources) != 11 or not all(
    item["spec"]["group"] == group for item in resources
):
    raise RuntimeError("Unexpected Kubernetes resources")
server = ThreadingHTTPServer(("127.0.0.1", 0), relay.Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
manager = subprocess.Popen(
    [
        "./bin/manager",
        "--role=controller",
        "--health-probe-bind-address=0",
        "--metrics-bind-address=0",
    ]
)
try:
    create(
        group + "/v1prealpha1",
        "ExecutionEngine",
        engine,
        {"address": {"value": "http://127.0.0.1:" + str(server.server_port)}},
    )
    create(
        group + "/v1alpha1",
        "Agent",
        "ticket-analyst",
        {
            "executionEngine": {"name": engine, "namespace": "default"},
            "prompt": "Answer the query",
        },
    )
    print(
        k("wait", "--timeout=30s", "--for=condition=Available", "agent/ticket-analyst")
    )
    create(
        group + "/v1alpha1",
        "Query",
        query,
        {"input": "AEOS check", "target": {"name": "ticket-analyst", "type": "agent"}},
    )
    request = pathlib.Path("/tmp", query, "request")
    for _ in range(150):
        if request.exists():
            break
        time.sleep(0.1)
    if not request.exists():
        raise RuntimeError(k("get", "query", query, "-o", "yaml"))
    payload = json.loads(
        subprocess.check_output(
            [sys.executable, relay.__file__, "exchange", query],
            input=b'{"answer":"verified AEOS"}\n',
            timeout=10,
        )
    )
    assert payload == {"name": query, "input": "AEOS check"}, payload
    print(
        k(
            "wait",
            "--timeout=20s",
            "--for=jsonpath={.status.phase}=done",
            "query/" + query,
        )
    )
    result = json.loads(k("get", "query", query, "-o", "json"))["status"]
    assert result["response"]["content"] == "verified AEOS", result
    print(query, result["phase"], result["response"]["content"])
finally:
    manager.terminate()
    try:
        manager.wait(timeout=15)
    except subprocess.TimeoutExpired:
        manager.kill()
        manager.wait()
    server.shutdown()
    server.server_close()
