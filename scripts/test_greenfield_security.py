import json
import runpy
import subprocess
import unittest
from pathlib import Path

import yaml

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
workloads = runpy.run_path(str(HERE / "check-workload-images.py"))
check_plan = runpy.run_path(str(HERE / "check-gke-plan.py"))["check"]


def roles(chart, *options):
    path = ROOT / chart
    cmd = ["helm", "template", "check", str(path), "-n", "aeos-system"]
    profile = path / "values-greenfield.yaml"
    if profile.exists():
        cmd.extend(["-f", str(profile)])
    source = subprocess.check_output([*cmd, *options], stderr=subprocess.PIPE)
    return [
        doc
        for doc in yaml.safe_load_all(source)
        if doc and doc["kind"] in {"Role", "ClusterRole"}
    ]


def grants(chart, resource, *options):
    return [
        (role["kind"], role["metadata"].get("namespace"), rule.get("resourceNames"), sorted(rule["verbs"]))
        for role in roles(chart, *options)
        for rule in role.get("rules", [])
        if {resource, "*"}.intersection(rule.get("resources", []))
    ]


class GreenfieldSecurity(unittest.TestCase):
    def test_apiserver_named_secrets(self):
        chart = "aeos/dist/chart-apiserver"
        options = ["--set", "postgresql.user=test,postgresql.host=db.invalid,postgresql.passwordSecretName=db"]
        self.assertEqual(grants(chart, "secrets", *options), [])
        enabled = grants(chart, "secrets", *options, "--set", "parameterSecretNames[0]=allowed")
        self.assertEqual(len(enabled), 2)
        for kind, namespace, names, verbs in enabled:
            self.assertEqual(kind, "Role")
            self.assertIn(namespace, {"default", "aeos-system"})
            self.assertEqual(names, ["allowed"])
            self.assertEqual(verbs, ["get"])

    def test_write_flags(self):
        with self.assertRaises(subprocess.CalledProcessError):
            roles("aeos/dist/chart", "--set", "rbac.allowSecretWrites=true")
        writers = grants(
            "aeos/dist/chart", "secrets", "--set", "rbac.watchSecrets=true,rbac.allowSecretWrites=true"
        )
        self.assertEqual(len(writers), 2)
        for kind, _, _, verbs in writers:
            self.assertEqual(kind, "Role")
            self.assertEqual(verbs, ["create", "get", "list", "update", "watch"])
        for values in ("deployer=false", "deployer=off"):
            with self.assertRaises(subprocess.CalledProcessError):
                roles("charts/aeos-access", "--set-string", values)

    def test_access_is_opt_in(self):
        chart = "charts/aeos-access"
        self.assertEqual(roles(chart), [])
        reader = grants(chart, "secrets", "--set", "marketplaceReaders[0]=mirror")
        self.assertEqual(reader, [("Role", "aeos-system", ["marketplace-source-mirror-auth"], ["get"])])
        with self.assertRaises(subprocess.CalledProcessError):
            roles(chart, "--set", "deployer=true")

    def test_repository_defaults(self):
        for chart in ("aeos/dist/chart", "aeos/executors/completions/chart", "services/aeos-api/chart"):
            source = workloads["render"](ROOT / chart, False)
            for doc in yaml.safe_load_all(source):
                if doc and doc["kind"] in {"Role", "ClusterRole"}:
                    for rule in doc.get("rules", []):
                        self.assertFalse({"secrets", "*"}.intersection(rule.get("resources", [])))
                        if "configmaps" in rule.get("resources", []):
                            self.assertFalse(set(rule["verbs"]) - {"get", "list", "watch"})

    def test_report_coverage(self):
        report = {"Results": [{"Target": "other.yaml", "Misconfigurations": [
            {"ID": "KSV-0125", "Message": "Container agent in pod test (namespace: default)"}
        ]}]}
        with self.assertRaises(ValueError):
            workloads["verify_coverage"](report, {})

    def test_broker_dns(self):
        for name in (
            "aeos/dist/chart",
            "aeos/executors/completions/chart",
            "services/aeos-api/chart",
            "aeos/config/manager/manager.yaml",
        ):
            source = workloads["render"](ROOT / name, True)
            deployments = [doc for doc in yaml.safe_load_all(source) if doc and doc["kind"] == "Deployment"]
            self.assertTrue(deployments)
            for deployment in deployments:
                options = deployment["spec"]["template"]["spec"]["dnsConfig"]["options"]
                self.assertEqual([o["value"] for o in options if o["name"] == "ndots"], ["4"])

    def test_controller(self):
        self.assertEqual(grants("aeos/dist/chart", "secrets"), [])
        self.assertCountEqual(
            grants("aeos/dist/chart", "secrets", "--set", "rbac.watchSecrets=true"),
            [("Role", ns, None, ["get", "list", "watch"]) for ns in ("aeos-system", "default")],
        )

    def test_completions(self):
        chart = "aeos/executors/completions/chart"
        self.assertEqual(grants(chart, "secrets"), [])
        self.assertCountEqual(
            grants(chart, "secrets", "--set", "rbac.secretNames[0]=model"),
            [("Role", ns, ["model"], ["get"]) for ns in ("aeos-system", "default")],
        )

    def test_api(self):
        chart = "services/aeos-api/chart"
        self.assertEqual(grants(chart, "secrets"), [])
        self.assertEqual(grants(chart, "configmaps"), [("Role", "aeos-system", None, ["get", "list"])])

    def test_dashboard(self):
        self.assertFalse(any(set(g[-1]) - {"get", "watch", "list"} for g in grants("services/aeos-dashboard/chart", "configmaps")))
        options = ["--set", "marketplaceSources[0].name=example,marketplaceSources[0].namespace=demo"]
        writes = [
            rule for rule in grants("services/aeos-dashboard/chart", "configmaps", *options)
            if set(rule[-1]) - {"get", "watch", "list"}
        ]
        self.assertEqual(writes, [("Role", "demo", ["marketplace-sources"], ["create", "get", "patch"])])

    def test_broker(self):
        self.assertFalse(grants("services/aeos-broker/chart", "deployments"))
        writes = [
            rule for rule in grants("services/aeos-broker/chart", "deployments", "--set", "restartController.enabled=true")
            if set(rule[-1]) - {"get", "watch", "list"}
        ]
        self.assertEqual(len(writes), 1)
        kind, namespace, names, verbs = writes[0]
        self.assertEqual((kind, namespace), ("Role", "aeos-system"))
        self.assertCountEqual(names, ["aeos-controller", "aeos-controller-devspace", "aeos-completions"])
        self.assertEqual(verbs, ["get", "list", "patch", "watch"])

    def test_lookalike_registry(self):
        image = "ghcr.io/example/model:1"
        for key in ("containers", "initContainers", "ephemeralContainers"):
            with self.assertRaises(ValueError):
                workloads["check"](json.dumps({key: [{"image": "fake" + image}]}), [image])

    def test_plan(self):
        pool = {"address": "test", "mode": "managed", "type": "google_container_node_pool"}
        root = {"child_modules": [{"resources": [pool]}]}
        plan = {"planned_values": {"root_module": root}}
        config = {}
        pool["values"] = {"node_config": [config]}
        for mode in (None, "GCE_METADATA", "GKE_METADATA"):
            config["workload_metadata_config"] = [{"mode": mode}]
            if mode == "GKE_METADATA":
                self.assertEqual(check_plan(plan), 1)
            else:
                with self.assertRaises(ValueError):
                    check_plan(plan)
        with self.assertRaises(ValueError):
            check_plan(dict(plan, complete=False))


if __name__ == "__main__":
    unittest.main()
