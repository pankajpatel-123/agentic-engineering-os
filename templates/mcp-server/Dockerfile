{{- if eq .Values.technology "node" }}
FROM node:22.23.4-alpine@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202

# Install the MCP server package
{{- if .Values.packageSource }}
{{- if eq .Values.packageSource "npm" }}
RUN npm install -g {{ .Values.packageName }}
{{- else if eq .Values.packageSource "local" }}
COPY . /app
WORKDIR /app
RUN npm install
{{- end }}
{{- else }}
COPY . /app
WORKDIR /app
RUN npm install
{{- end }}

# Install mcp-proxy for HTTP transport
RUN npm install -g mcp-proxy

ENV HOME=/tmp DENO_DIR=/tmp/deno
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s CMD ["node", "-e", "require('net').connect(8080,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]

{{- if eq .Values.packageSource "npm" }}
ENTRYPOINT [ "/bin/sh", "-c", "mcp-proxy --port 8080 --host 0.0.0.0 --shell \"{{ .Values.packageName }} stdio\"" ]
{{- else }}
ENTRYPOINT [ "/bin/sh", "-c", "mcp-proxy --port 8080 --host 0.0.0.0 --shell \"node index.js stdio\"" ]
{{- end }}

{{- else if eq .Values.technology "deno" }}
FROM denoland/deno:2.1.8@sha256:09fe33e53edcd79a168d14d5559f7fead91d91ea32350add72488e1050c30f60

USER root

# Install Node.js for mcp-proxy
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

# Install mcp-proxy
RUN npm install -g mcp-proxy

{{- if .Values.packageSource }}
{{- if eq .Values.packageSource "jsr" }}
RUN deno install --global -A --node-modules-dir=auto {{ .Values.packageName }}
{{- else if eq .Values.packageSource "local" }}
COPY . /app
WORKDIR /app
{{- end }}
{{- else }}
COPY . /app
WORKDIR /app
{{- end }}

ENV HOME=/tmp DENO_DIR=/tmp/deno
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s CMD ["node", "-e", "require('net').connect(8080,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]

{{- if eq .Values.packageSource "jsr" }}
ENTRYPOINT [ "/bin/bash", "-c", "mcp-proxy --port 8080 --host 0.0.0.0 --shell \"deno run -A --node-modules-dir=auto {{ .Values.packageName }} stdio\"" ]
{{- else }}
ENTRYPOINT [ "/bin/bash", "-c", "mcp-proxy --port 8080 --host 0.0.0.0 --shell \"deno run -A index.ts stdio\"" ]
{{- end }}

{{- else if eq .Values.technology "go" }}
FROM golang:1.26.9-alpine@sha256:3082400e369fa24d5fc60bca20edab3f6d604e0c5a690ec66b295eff4dd87ade AS go-builder
{{- if .Values.packageSource }}
{{- if eq .Values.packageSource "go-install" }}
RUN go install {{ .Values.packageName }}@latest
{{- else if eq .Values.packageSource "local" }}
COPY . /app
WORKDIR /app
RUN go build -o {{ .Values.mcpServerName }} .
{{- end }}
{{- else }}
COPY . /app
WORKDIR /app
RUN go build -o {{ .Values.mcpServerName }} .
{{- end }}

FROM node:22.23.4-alpine@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202
{{- if eq .Values.packageSource "go-install" }}
COPY --from=go-builder /go/bin/{{ .Values.packageName }} /usr/local/bin/
{{- else }}
COPY --from=go-builder /app/{{ .Values.mcpServerName }} /usr/local/bin/
{{- end }}
RUN npm install -g mcp-proxy

ENV HOME=/tmp DENO_DIR=/tmp/deno
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s CMD ["node", "-e", "require('net').connect(8080,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]

{{- if eq .Values.packageSource "go-install" }}
ENTRYPOINT [ "/bin/sh", "-c", "mcp-proxy --port 8080 --host 0.0.0.0 --shell \"/usr/local/bin/{{ .Values.packageName }} stdio\"" ]
{{- else }}
ENTRYPOINT [ "/bin/sh", "-c", "mcp-proxy --port 8080 --host 0.0.0.0 --shell \"/usr/local/bin/{{ .Values.mcpServerName }} stdio\"" ]
{{- end }}

{{- else if eq .Values.technology "python" }}
FROM python:3.11.13-slim@sha256:9bffe4353b925a1656688797ebc68f9c525e79b1d377a764d232182a519eeec4

WORKDIR /app

{{- if .Values.packageSource }}
{{- if eq .Values.packageSource "pip" }}
RUN pip install {{ .Values.packageName }}
{{- else if eq .Values.packageSource "local" }}
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
{{- end }}
{{- else }}
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
{{- end }}

# Install Node.js for mcp-proxy
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

RUN npm install -g mcp-proxy

ENV HOME=/tmp DENO_DIR=/tmp/deno
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s CMD ["node", "-e", "require('net').connect(8080,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))"]

{{- if eq .Values.packageSource "pip" }}
ENTRYPOINT [ "/bin/bash", "-c", "mcp-proxy --port 8080 --host 0.0.0.0 --shell \"{{ .Values.packageName }} stdio\"" ]
{{- else }}
ENTRYPOINT [ "/bin/bash", "-c", "mcp-proxy --port 8080 --host 0.0.0.0 --shell \"python main.py stdio\"" ]
{{- end }}

{{- end }}