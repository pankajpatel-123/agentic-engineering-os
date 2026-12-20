import argparse
import json
import sys


def pools(module):
    for resource in module.get("resources", []):
        if resource.get("mode") == "managed" and resource["type"] == "google_container_node_pool":
            yield resource
    for child in module.get("child_modules", []):
        yield from pools(child)


def check(plan):
    if plan.get("errored") or plan.get("complete") is False or plan.get("deferred_changes"):
        raise ValueError("An error or deferred change prevents verification")
    nodes = list(pools(plan["planned_values"]["root_module"]))
    if not nodes:
        raise ValueError("No managed node pools in plan")
    for node in nodes:
        configs = node["values"].get("node_config") or []
        metadata = configs[0].get("workload_metadata_config") if len(configs) == 1 else None
        if not metadata or len(metadata) != 1 or metadata[0].get("mode") != "GKE_METADATA":
            raise ValueError(f"Unsafe or unknown node metadata mode for {node['address']}")
    return len(nodes)


def test_plan(events):
    nodes = []
    success = False
    for line in events:
        event = json.loads(line)
        if event["type"] == "test_summary":
            success = event["test_summary"]["status"] == "pass"
        for change in event.get("test_plan", {}).get("resource_changes", []):
            if change["type"] == "google_container_node_pool" and change["mode"] == "managed":
                nodes.append({**change, "values": change["change"]["after"]})
    if not success:
        raise ValueError("Terraform test did not pass")
    return {"planned_values": {"root_module": {"resources": nodes}}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--test-events", action="store_true")
    args = parser.parse_args()
    try:
        plan = test_plan(sys.stdin) if args.test_events else json.load(sys.stdin)
        print(f"Verified GKE_METADATA for {check(plan)} node pools")
    except (ValueError, KeyError, TypeError) as error:
        sys.exit(str(error))
