<div align="center">
  <h1 align="center"><code>aeos</code></h1>
  <h4 align="center">AEOS Command Line Interface</h4>

  <hr>

  <p align="center">
    <a href="#quickstart">Quickstart</a> •
    <a href="https://pankajpatel-123.github.io/agentic-engineering-os/">Documentation</a>
  </p>
  <p align="center">
    <a href="https://github.com/pankajpatel-123/agentic-engineering-os/actions/workflows/cicd.yaml"><img src="https://github.com/pankajpatel-123/agentic-engineering-os/actions/workflows/cicd.yaml/badge.svg" alt="CI/CD"></a>
    <a href="https://www.npmjs.com/package/@pankajpatel-123/aeos"><img src="https://img.shields.io/npm/v/@pankajpatel-123/aeos.svg" alt="npm version"></a>
  </p>
</div>

## Quickstart

Ensure you have [Node.js](https://nodejs.org/en/download) and [Helm](https://helm.sh/docs/intro/install/) installed. Then run the following commands to install AEOS:

```bash
# Install the 'aeos' CLI:
npm install -g @pankajpatel-123/aeos

# Install AEOS:
aeos install

# Optionally configure a 'default' model to use for agents:
aeos models create default

# Run the dashboard:
aeos dashboard
```

In most cases the default installation options will be sufficient. This will install the AEOS dependencies, the controller, the APIs and the dashboard. You can optionally setup a `default` model that will be the default used by agents. You will need a Kubernetes cluster to install AEOS into, you can use [Minikube](https://minikube.sigs.k8s.io/docs/start), [Kind](https://kind.sigs.k8s.io/docs/user/quick-start/), [Docker Desktop](https://docs.docker.com/desktop/kubernetes/) or similar to run a local cluster. The `install` command will warn if any required dependencies are missing.

User guides, developer guides, operations guides and API reference documentation is all available at:

https://pankajpatel-123.github.io/agentic-engineering-os/

The [Quickstart](https://pankajpatel-123.github.io/agentic-engineering-os/quickstart/) guide will walk you through the process of configuring a model, creating an agent and running basic queries.

To troubleshoot an installation, run `aeos status`.

## Configuration

You can customize AEOS service installations using a `.aeosrc.yaml` file in your home directory (`~/.aeosrc.yaml`) or project directory. This allows you to override service properties like enabled status, namespace, or chart location.

See [`.aeosrc.template.yaml`](.aeosrc.template.yaml) for a complete reference of all available configuration options.

Example `.aeosrc.yaml`:

```yaml
services:
  localhost-gateway:
    enabled: true
  aeos-controller:
    namespace: custom-namespace
```

This example enables the `localhost-gateway` service (disabled by default) and changes the namespace for `aeos-controller`.

### Installing Agents @ Scale

To install the Agents @ Scale platform with JFrog container registry credentials:

```yaml
services:
  agents-at-scale:
    enabled: true
    installArgs:
      - --set
      - containerRegistry.enabled=true
      - --set
      - containerRegistry.username=YOUR_USERNAME
      - --set
      - containerRegistry.password=YOUR_PASSWORD
```

Replace `YOUR_USERNAME` and `YOUR_PASSWORD` with your JFrog credentials.

See [.aeosrc.yaml.sample](.aeosrc.yaml.sample) for a complete example with all available options.
