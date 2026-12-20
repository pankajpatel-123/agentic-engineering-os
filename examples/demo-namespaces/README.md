# Demo Namespaces

Example namespace configurations for Aeos demos. These namespaces will automatically appear on the landing page.

## Creating Demo Namespaces

```bash
kubectl apply -f kyc-demo.yaml
```

## Labels Required

For a namespace to appear as a demo on the landing page:

- **Label:** `aeos.pankajpatel-123.github.io/landing-page: "true"` (required)
- **Annotation:** `aeos.pankajpatel-123.github.io/landing-page-name: "Display Name"` (optional, defaults to namespace name)
- **Annotation:** `aeos.pankajpatel-123.github.io/landing-page-description: "Description text"` (optional)

## Next Steps

After creating namespaces, deploy Aeos services into each:

```bash
# Deploy Aeos dashboard and API to kyc-demo namespace
cd services/aeos-dashboard
devspace deploy -n kyc-demo

cd ../aeos-api
devspace deploy -n kyc-demo
```

## Accessing Demos

### Local Development (minikube)

Run `minikube tunnel` to expose LoadBalancer:
```bash
minikube tunnel
# Keep this running - requires sudo
```

Then access the same URLs above.
