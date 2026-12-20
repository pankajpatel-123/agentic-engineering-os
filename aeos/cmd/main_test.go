/* Copyright 2025. McKinsey & Company */

package main

import (
	"flag"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/pankajpatel-123/agentic-engineering-os/aeos/internal/apiserver"
	"sigs.k8s.io/controller-runtime/pkg/log/zap"
)

func TestValidateRole(t *testing.T) {
	cases := []struct {
		role    string
		wantErr string
	}{
		{"apiserver", ""},
		{"controller", ""},
		{"postgres-cleanup", ""},
		{"", "is required"},
		{"combined", "is invalid"},
		{"APISERVER", "is invalid"},
		{"api-server", "is invalid"},
	}
	for _, c := range cases {
		err := validateRole(c.role)
		if c.wantErr == "" {
			if err != nil {
				t.Errorf("validateRole(%q) = %v, want nil", c.role, err)
			}
			continue
		}
		if err == nil {
			t.Errorf("validateRole(%q) = nil, want error containing %q", c.role, c.wantErr)
			continue
		}
		if !strings.Contains(err.Error(), c.wantErr) {
			t.Errorf("validateRole(%q) error = %q, want substring %q", c.role, err.Error(), c.wantErr)
		}
	}
}

func TestWatchNamespaces(t *testing.T) {
	cases := []struct {
		env  string
		want []string
	}{
		{"", nil},
		{"   ", nil},
		{"team-a", []string{"team-a"}},
		{"team-a,aeos-system", []string{"team-a", "aeos-system"}},
		{" team-a , aeos-system ,", []string{"team-a", "aeos-system"}},
	}
	for _, c := range cases {
		t.Setenv("AEOS_WATCH_NAMESPACES", c.env)
		got := watchNamespaces()
		if !slices.Equal(got, c.want) {
			t.Errorf("watchNamespaces() with %q = %v, want %v", c.env, got, c.want)
		}
	}
}

// runParseFlags resets flag state, sets os.Args, and invokes parseFlags so each
// subtest gets an isolated FlagSet.
func runParseFlags(t *testing.T, args []string) struct {
	config
	zapOpts     zap.Options
	showVersion bool
} {
	t.Helper()
	oldArgs := os.Args
	oldFlagSet := flag.CommandLine
	t.Cleanup(func() {
		os.Args = oldArgs
		flag.CommandLine = oldFlagSet
	})
	flag.CommandLine = flag.NewFlagSet("test", flag.ContinueOnError)
	os.Args = args
	return parseFlags()
}

func TestParseFlags(t *testing.T) {
	cases := []struct {
		name            string
		args            []string
		wantConfig      config
		wantShowVersion bool
	}{
		{
			name: "defaults when flags omitted",
			args: []string{"cmd"},
			wantConfig: config{
				metricsAddr:                "0",
				probeAddr:                  ":8081",
				secureMetrics:              true,
				webhookCertName:            "tls.crt",
				webhookCertKey:             "tls.key",
				metricsCertName:            "tls.crt",
				metricsCertKey:             "tls.key",
				completionsAddr:            "http://aeos-completions.aeos-system",
				maxConcurrentQueries:       32,
				maxConcurrentReconciles:    4,
				defaultMemoryAutoProvision: true,
			},
		},
		{
			name: "every flag overridden",
			args: []string{
				"cmd",
				"--metrics-bind-address=:9000",
				"--health-probe-bind-address=:9001",
				"--leader-elect=true",
				"--metrics-secure=false",
				"--webhook-cert-path=/tmp/webhook",
				"--webhook-cert-name=webhook.crt",
				"--webhook-cert-key=webhook.key",
				"--metrics-cert-path=/tmp/metrics",
				"--metrics-cert-name=metrics.crt",
				"--metrics-cert-key=metrics.key",
				"--enable-http2=true",
				"--version=true",
				"--completions-addr=http://example.local",
				"--role=apiserver",
				"--max-concurrent-queries=10",
				"--max-concurrent-reconciles=5",
			},
			wantConfig: config{
				metricsAddr:                ":9000",
				probeAddr:                  ":9001",
				enableLeaderElection:       true,
				secureMetrics:              false,
				webhookCertPath:            "/tmp/webhook",
				webhookCertName:            "webhook.crt",
				webhookCertKey:             "webhook.key",
				metricsCertPath:            "/tmp/metrics",
				metricsCertName:            "metrics.crt",
				metricsCertKey:             "metrics.key",
				enableHTTP2:                true,
				completionsAddr:            "http://example.local",
				role:                       "apiserver",
				maxConcurrentQueries:       10,
				maxConcurrentReconciles:    5,
				defaultMemoryAutoProvision: true,
			},
			wantShowVersion: true,
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			result := runParseFlags(t, c.args)
			if result.config != c.wantConfig {
				t.Errorf("config mismatch\n got: %+v\nwant: %+v", result.config, c.wantConfig)
			}
			if result.showVersion != c.wantShowVersion {
				t.Errorf("showVersion = %v, want %v", result.showVersion, c.wantShowVersion)
			}
		})
	}
}

func TestApiserverConfigFromEnv(t *testing.T) {
	envKeys := []string{
		"AEOS_APISERVER_PORT",
		"AEOS_POSTGRES_HOST",
		"AEOS_POSTGRES_PORT",
		"AEOS_POSTGRES_MAX_OPEN_CONNS",
		"AEOS_POSTGRES_DATABASE",
		"AEOS_POSTGRES_USER",
		"AEOS_POSTGRES_PASSWORD",
		"AEOS_POSTGRES_SSL_MODE",
		"AEOS_APISERVER_AUTH_MODE",
		"AEOS_APISERVER_TLS_CERT_FILE",
		"AEOS_APISERVER_TLS_KEY_FILE",
		"AEOS_POSTGRES_SSL_ROOT_CERT",
		"AEOS_POSTGRES_SSL_CERT",
		"AEOS_POSTGRES_SSL_KEY",
		"AEOS_APISERVER_AUDIT_ENABLED",
		"AEOS_APISERVER_AUDIT_POLICY_FILE",
		"AEOS_APISERVER_AUDIT_LOG_PATH",
		"AEOS_APISERVER_POLICY_CEL_ENABLED",
		"AEOS_APISERVER_POLICY_CEL_REQUIRED",
		"AEOS_APISERVER_POLICY_THIRD_PARTY_WEBHOOKS_ENABLED",
		"AEOS_APISERVER_POLICY_THIRD_PARTY_WEBHOOKS_REQUIRED",
		"AEOS_APISERVER_WATCH_CACHE_ENABLED",
	}

	cases := []struct {
		name    string
		env     map[string]string
		want    apiserver.Config
		wantErr string
	}{
		{
			name: "defaults when env unset",
			env:  map[string]string{},
			// Off with no env: audit is "on by default" only once a policy file exists.
			want: apiserver.Config{PostgresSSL: "require", AuditEnabled: false, AuditLogPath: "-"},
		},
		{
			name: "audit defaults on once a policy file is configured",
			env:  map[string]string{"AEOS_APISERVER_AUDIT_POLICY_FILE": "/etc/aeos/audit/policy.yaml"},
			want: apiserver.Config{
				PostgresSSL:     "require",
				AuditEnabled:    true,
				AuditPolicyFile: "/etc/aeos/audit/policy.yaml",
				AuditLogPath:    "-",
			},
		},
		{
			// Not downgraded to off: applyAudit turns this into a startup error instead.
			name: "explicit audit opt-in without a policy file stays enabled",
			env:  map[string]string{"AEOS_APISERVER_AUDIT_ENABLED": "true"},
			want: apiserver.Config{PostgresSSL: "require", AuditEnabled: true, AuditLogPath: "-"},
		},
		{
			name: "CEL enforcement can be made a startup requirement",
			env:  map[string]string{"AEOS_APISERVER_POLICY_CEL_REQUIRED": "true"},
			want: apiserver.Config{PostgresSSL: "require", AuditLogPath: "-", CELRequired: true},
		},
		{
			name:    "invalid CEL required bool",
			env:     map[string]string{"AEOS_APISERVER_POLICY_CEL_REQUIRED": "sometimes"},
			wantErr: "AEOS_APISERVER_POLICY_CEL_REQUIRED",
		},
		{
			// Enabled is the default, so only an explicit opt-out sets CELDisabled.
			name: "CEL enforcement can be switched off",
			env:  map[string]string{"AEOS_APISERVER_POLICY_CEL_ENABLED": "false"},
			want: apiserver.Config{PostgresSSL: "require", AuditLogPath: "-", CELDisabled: true},
		},
		{
			name: "CEL enabled explicitly leaves enforcement wired",
			env:  map[string]string{"AEOS_APISERVER_POLICY_CEL_ENABLED": "true"},
			want: apiserver.Config{PostgresSSL: "require", AuditLogPath: "-"},
		},
		{
			name:    "invalid CEL enabled bool",
			env:     map[string]string{"AEOS_APISERVER_POLICY_CEL_ENABLED": "maybe"},
			wantErr: "AEOS_APISERVER_POLICY_CEL_ENABLED",
		},
		{
			// The combination one shared flag could not express: webhooks mandatory with CEL
			// left at its best-effort default.
			name: "third-party webhooks can be required independently of CEL",
			env: map[string]string{
				"AEOS_APISERVER_POLICY_THIRD_PARTY_WEBHOOKS_ENABLED":  "true",
				"AEOS_APISERVER_POLICY_THIRD_PARTY_WEBHOOKS_REQUIRED": "true",
			},
			want: apiserver.Config{
				PostgresSSL: "require", AuditLogPath: "-",
				ThirdPartyWebhooks: true, ThirdPartyWebhooksRequired: true,
			},
		},
		{
			name: "watch cache can be enabled",
			env:  map[string]string{"AEOS_APISERVER_WATCH_CACHE_ENABLED": "true"},
			want: apiserver.Config{PostgresSSL: "require", AuditLogPath: "-", WatchCache: true},
		},
		{
			name:    "invalid watch cache bool",
			env:     map[string]string{"AEOS_APISERVER_WATCH_CACHE_ENABLED": "sometimes"},
			wantErr: "AEOS_APISERVER_WATCH_CACHE_ENABLED",
		},
		{
			name:    "invalid third-party webhooks required bool",
			env:     map[string]string{"AEOS_APISERVER_POLICY_THIRD_PARTY_WEBHOOKS_REQUIRED": "sometimes"},
			wantErr: "AEOS_APISERVER_POLICY_THIRD_PARTY_WEBHOOKS_REQUIRED",
		},
		{
			name: "every variable set",
			env: map[string]string{
				"AEOS_APISERVER_PORT":              "8443",
				"AEOS_POSTGRES_HOST":               "db.example.com",
				"AEOS_POSTGRES_PORT":               "5433",
				"AEOS_POSTGRES_MAX_OPEN_CONNS":     "25",
				"AEOS_POSTGRES_DATABASE":           "aeos",
				"AEOS_POSTGRES_USER":               "aeos",
				"AEOS_POSTGRES_PASSWORD":           "secret",
				"AEOS_POSTGRES_SSL_MODE":           "verify-full",
				"AEOS_APISERVER_AUTH_MODE":         "delegated",
				"AEOS_APISERVER_TLS_CERT_FILE":     "/certs/tls.crt",
				"AEOS_APISERVER_TLS_KEY_FILE":      "/certs/tls.key",
				"AEOS_POSTGRES_SSL_ROOT_CERT":      "/etc/aeos/postgres-tls/ca.crt",
				"AEOS_POSTGRES_SSL_CERT":           "/etc/aeos/postgres-tls/tls.crt",
				"AEOS_POSTGRES_SSL_KEY":            "/etc/aeos/postgres-tls/tls.key",
				"AEOS_APISERVER_AUDIT_ENABLED":     "true",
				"AEOS_APISERVER_AUDIT_POLICY_FILE": "/etc/aeos/audit/policy.yaml",
				"AEOS_APISERVER_AUDIT_LOG_PATH":    "/var/log/aeos/audit.log",
			},
			want: apiserver.Config{
				BindPort:        8443,
				PostgresHost:    "db.example.com",
				PostgresPort:    5433,
				PostgresDB:      "aeos",
				PostgresUser:    "aeos",
				PostgresPass:    "secret",
				PostgresSSL:     "verify-full",
				AuthMode:        "delegated",
				TLSCertFile:     "/certs/tls.crt",
				TLSKeyFile:      "/certs/tls.key",
				PostgresSSLRoot: "/etc/aeos/postgres-tls/ca.crt",
				PostgresSSLCert: "/etc/aeos/postgres-tls/tls.crt",
				PostgresSSLKey:  "/etc/aeos/postgres-tls/tls.key",
				AuditEnabled:    true,
				AuditPolicyFile: "/etc/aeos/audit/policy.yaml",
				AuditLogPath:    "/var/log/aeos/audit.log",

				PostgresMaxOpenConns: 25,
			},
		},
		{
			name: "audit can be disabled",
			env:  map[string]string{"AEOS_APISERVER_AUDIT_ENABLED": "false"},
			want: apiserver.Config{PostgresSSL: "require", AuditEnabled: false, AuditLogPath: "-"},
		},
		{
			name:    "invalid audit enabled bool",
			env:     map[string]string{"AEOS_APISERVER_AUDIT_ENABLED": "maybe"},
			wantErr: "AEOS_APISERVER_AUDIT_ENABLED",
		},
		{
			name:    "invalid apiserver port",
			env:     map[string]string{"AEOS_APISERVER_PORT": "not-a-port"},
			wantErr: "AEOS_APISERVER_PORT",
		},
		{
			name:    "invalid postgres port",
			env:     map[string]string{"AEOS_POSTGRES_PORT": "5432a"},
			wantErr: "AEOS_POSTGRES_PORT",
		},
		{
			name: "max open conns is read from env",
			env:  map[string]string{"AEOS_POSTGRES_MAX_OPEN_CONNS": "120"},
			want: apiserver.Config{PostgresSSL: "require", AuditLogPath: "-", PostgresMaxOpenConns: 120},
		},
		{
			name:    "non-numeric max open conns",
			env:     map[string]string{"AEOS_POSTGRES_MAX_OPEN_CONNS": "forty"},
			wantErr: "AEOS_POSTGRES_MAX_OPEN_CONNS",
		},
		{
			name:    "zero max open conns",
			env:     map[string]string{"AEOS_POSTGRES_MAX_OPEN_CONNS": "0"},
			wantErr: "AEOS_POSTGRES_MAX_OPEN_CONNS",
		},
		{
			name:    "negative max open conns",
			env:     map[string]string{"AEOS_POSTGRES_MAX_OPEN_CONNS": "-3"},
			wantErr: "AEOS_POSTGRES_MAX_OPEN_CONNS",
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			for _, key := range envKeys {
				t.Setenv(key, c.env[key])
			}
			got, err := apiserverConfigFromEnv()
			if c.wantErr != "" {
				if err == nil || !strings.Contains(err.Error(), c.wantErr) {
					t.Fatalf("error = %v, want mention of %q", err, c.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != c.want {
				t.Errorf("config mismatch\n got: %+v\nwant: %+v", got, c.want)
			}
		})
	}
}

func TestPostgresCleanupConfig(t *testing.T) {
	for _, k := range []string{
		"AEOS_POSTGRES_HOST", "AEOS_POSTGRES_DATABASE", "AEOS_POSTGRES_USER",
		"AEOS_POSTGRES_PASSWORD", "AEOS_POSTGRES_SSL_MODE", "AEOS_POSTGRES_PORT",
		"AEOS_POSTGRES_SSL_ROOT_CERT", "AEOS_POSTGRES_SSL_CERT", "AEOS_POSTGRES_SSL_KEY",
	} {
		t.Setenv(k, "")
	}

	t.Run("reads env", func(t *testing.T) {
		t.Setenv("AEOS_POSTGRES_HOST", "db")
		t.Setenv("AEOS_POSTGRES_DATABASE", "aeos")
		t.Setenv("AEOS_POSTGRES_USER", "aeos")
		t.Setenv("AEOS_POSTGRES_PASSWORD", "pw")
		t.Setenv("AEOS_POSTGRES_SSL_MODE", "verify-full")
		t.Setenv("AEOS_POSTGRES_PORT", "6000")
		t.Setenv("AEOS_POSTGRES_SSL_ROOT_CERT", "/etc/aeos/postgres-tls/ca.crt")
		t.Setenv("AEOS_POSTGRES_SSL_CERT", "/etc/aeos/postgres-tls/tls.crt")
		t.Setenv("AEOS_POSTGRES_SSL_KEY", "/etc/aeos/postgres-tls/tls.key")

		cfg := postgresCleanupConfig()
		if cfg.Host != "db" || cfg.Database != "aeos" || cfg.User != "aeos" ||
			cfg.Password != "pw" || cfg.SSLMode != "verify-full" || cfg.Port != 6000 ||
			cfg.SSLRootCert != "/etc/aeos/postgres-tls/ca.crt" ||
			cfg.SSLCert != "/etc/aeos/postgres-tls/tls.crt" ||
			cfg.SSLKey != "/etc/aeos/postgres-tls/tls.key" {
			t.Errorf("unexpected config: %+v", cfg)
		}
	})

	t.Run("port left zero when unset or invalid", func(t *testing.T) {
		t.Setenv("AEOS_POSTGRES_PORT", "")
		if cfg := postgresCleanupConfig(); cfg.Port != 0 {
			t.Errorf("Port = %d, want 0 (defaulted downstream)", cfg.Port)
		}
		t.Setenv("AEOS_POSTGRES_PORT", "not-a-number")
		if cfg := postgresCleanupConfig(); cfg.Port != 0 {
			t.Errorf("Port = %d, want 0 for invalid input", cfg.Port)
		}
	})
}

func TestLeaderElectionID(t *testing.T) {
	cases := []struct {
		role string
		want string
	}{
		{"apiserver", "aeos-apiserver-leader"},
		{"controller", "aeos-controller-leader"},
	}
	for _, c := range cases {
		got := leaderElectionID(c.role)
		if got != c.want {
			t.Errorf("leaderElectionID(%q) = %q, want %q", c.role, got, c.want)
		}
	}
}
