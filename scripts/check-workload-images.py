import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
POLICY = Path(__file__).with_name("workload-images.json")


def images(node):
    if isinstance(node, list):
        for item in node:
            yield from images(item)
    elif isinstance(node, dict):
        for key, value in node.items():
            if key in {"containers", "initContainers", "ephemeralContainers"}:
                for container in value or []:
                    yield container["image"]
            else:
                yield from images(value)


def check(source, expected):
    found = {image for doc in yaml.safe_load_all(source) for image in images(doc)}
    if not found or found != set(expected):
        raise ValueError(f"Unexpected or missing image references: {sorted(found ^ set(expected))}")
    return len(found)


def render(path, greenfield, options=()):
    if path.is_file():
        return path.read_bytes()
    release = yaml.safe_load((path / "Chart.yaml").read_bytes())["name"]
    cmd = ["helm", "template", release, str(path), "-n", "image-check"]
    profile = path / "values-greenfield.yaml"
    if greenfield and profile.is_file():
        cmd.extend(["-f", str(profile)])
    for option in options:
        cmd.extend(["--set", option])
    return subprocess.check_output(cmd)


def verify_coverage(report, verified):
    covered = 0
    for result in report["Results"]:
        target = result["Target"].replace("\\", "/")
        for finding in result.get("Misconfigurations", []):
            if finding["ID"] != "KSV-0125":
                continue
            match = re.match(r"Container (\S+) in (\S+) (\S+) ", finding["Message"])
            if not match:
                raise ValueError(f"Unknown registry finding format in {target}")
            container, kind, workload = match.groups()
            for name, source in verified.items():
                if target != name and not target.startswith(name + "/templates/"):
                    continue
                for doc in yaml.safe_load_all(source):
                    if not doc or doc.get("kind", "").lower() != kind:
                        continue
                    if doc["metadata"]["name"] != workload:
                        continue
                    spec = doc["spec"]
                    pod = spec.get("template", {}).get("spec", spec)
                    if any(c["name"] == container for c in pod.get("containers", [])):
                        covered += 1
                        break
                else:
                    continue
                break
            else:
                raise ValueError(f"No verified workload for {target} container {container}")
    return covered


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--greenfield", action="store_true")
    parser.add_argument("--release-charts", action="store_true")
    parser.add_argument("--export", type=Path)
    parser.add_argument("--trivy-report", type=Path)
    args = parser.parse_args()
    verified = {}
    registries = set()
    policy = json.loads(POLICY.read_text(encoding="utf8"))
    optional = json.loads(POLICY.with_name("optional-workload-images.json").read_text(encoding="utf8"))
    options = {}
    if args.release_charts:
        policy.update(json.loads(POLICY.with_name("release-images.json").read_text(encoding="utf8")))
        options["aeos/dist/chart-apiserver"] = [
            "postgresql.user=fixture",
            "postgresql.host=db.invalid",
            "postgresql.passwordSecretName=fixture",
        ]
    count = 0
    if set(optional) - set(policy):
        sys.exit("Optional workload missing from default policy")
    if not policy:
        sys.exit("Empty workload policy")
    for name, expected in policy.items():
        path = (ROOT / name).resolve()
        if not path.is_relative_to(ROOT) or not path.exists():
            sys.exit(f"Invalid workload path: {name}")
        source = render(path, args.greenfield, options.get(name, ()))
        extra = optional.get(name, {})
        for image in expected + extra.get("images", []):
            registry, _, repository = image.partition("/")
            allowed = {"ghcr.io", "docker.io"}
            if name == "services/argo-workflows/chart":
                allowed.add("quay.io")
            if registry not in allowed or not repository:
                sys.exit(f"Unexpected registry for {name}")
            release = re.fullmatch(
                r"ghcr\.io/pankajpatel-123/agentic-engineering-os/aeos-[a-z-]+:\d+\.\d+\.\d+(?:-rc)?",
                image,
            )
            if not release and not re.fullmatch(
                r"[^@]+@sha256:[0-9a-f]{64}", repository
            ):
                sys.exit(f"Third-party image must be pinned by digest for {name}")
            registries.add(registry)
        try:
            count += check(source, expected)
            if extra:
                enabled = render(path, args.greenfield, extra["options"])
                check(enabled, expected + extra["images"])
        except ValueError as exc:
            sys.exit(f"{name}: {exc}")
        verified[name] = source
    if args.trivy_report:
        report = json.loads(args.trivy_report.read_text(encoding="utf8"))
        print(f"Matched {verify_coverage(report, verified)} registry findings to verified renders")
    if args.export:
        args.export.mkdir(mode=0o700)
        manifests = args.export / "manifests"
        manifests.mkdir()
        for name, source in verified.items():
            target = manifests / (name.replace("/", "_") + ".yaml")
            with target.open("xb") as output:
                output.write(source)
        settings = {"ksv0125": {"trusted_registries": sorted(registries)}}
        config = args.export / "data"
        config.mkdir()
        (config / "data.json").write_text(json.dumps(settings), encoding="utf8")
    print(f"Verified {count} image references in {len(policy)} workload definitions")


if __name__ == "__main__":
    main()
