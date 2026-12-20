{{/*
Resource name. Defaults to "aeos-completions" so the central install keeps a
stable Service name; per-tenant installs may override via fullnameOverride.
*/}}
{{- define "aeos-completions.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else if .Values.nameOverride -}}
{{- .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
aeos-completions
{{- end -}}
{{- end -}}

{{/*
Namespace for the chart's resources. Follows the release namespace unless
explicitly overridden with .Values.namespace (backward compatibility).
*/}}
{{- define "aeos-completions.namespace" -}}
{{- .Values.namespace | default .Release.Namespace -}}
{{- end -}}

{{/*
ServiceAccount name. When serviceAccount.create is true the chart provisions a
namespace-local SA (per-tenant); otherwise it reuses the shared
serviceAccountName (aeos-controller by default).
*/}}
{{- define "aeos-completions.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (include "aeos-completions.fullname" .) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "aeos-controller" .Values.serviceAccountName -}}
{{- end -}}
{{- end -}}
