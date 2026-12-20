import subprocess
import unittest

from test_greenfield_security import grants, roles


class ReleaseCharts(unittest.TestCase):
    def test_gateway_requires_opt_in(self):
        chart = "services/localhost-gateway/chart"
        self.assertEqual(roles(chart), [])
        self.assertTrue(grants(chart, "services", "--set", "nginxGateway.install=true"))

    def test_argo_workflow_permissions(self):
        chart = "services/argo-workflows/chart"
        self.assertEqual(grants(chart, "pods/exec"), [])
        self.assertEqual(grants(chart, "secrets"), [])
        self.assertEqual(
            grants(chart, "secrets", "--set", "allowAgentCARead=true"),
            [("Role", "aeos-system", ["argo-workflows-agent-ca-certificates"], ["get"])],
        )
        writers = [item for item in grants(chart, "pods") if "create" in item[-1]]
        self.assertEqual(len(writers), 1)
        self.assertEqual(writers[0][:2], ("Role", "aeos-system"))

    def test_minio_credentials_required(self):
        chart = "services/argo-workflows/chart"
        with self.assertRaises(subprocess.CalledProcessError) as error:
            roles(chart, "--set", "minio.enabled=true")
        self.assertIn(b"MinIO accessKey is required", error.exception.stderr)


if __name__ == "__main__":
    unittest.main()
