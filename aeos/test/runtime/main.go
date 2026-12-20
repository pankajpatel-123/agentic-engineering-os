package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"

	"k8s.io/client-go/tools/clientcmd"
	api "k8s.io/client-go/tools/clientcmd/api"

	"sigs.k8s.io/controller-runtime/pkg/envtest"
)

func main() {
	local := false
	env := &envtest.Environment{UseExistingCluster: &local, CRDDirectoryPaths: []string{"config/crd/bases"}, ErrorIfCRDPathMissing: true}
	cfg, err := env.Start()
	if err != nil {
		panic(err)
	}
	defer func() {
		if stopErr := env.Stop(); stopErr != nil {
			panic(stopErr)
		}
	}()
	dir, err := os.MkdirTemp("", "aeos-test-")
	if err != nil {
		panic(err)
	}
	defer func() {
		if err := os.RemoveAll(dir); err != nil {
			panic(err)
		}
	}()
	file := filepath.Join(dir, "config")
	c := api.NewConfig()
	c.Clusters["isolated"] = &api.Cluster{Server: cfg.Host, CertificateAuthorityData: cfg.CAData}
	c.AuthInfos["test"] = &api.AuthInfo{ClientCertificateData: cfg.CertData, ClientKeyData: cfg.KeyData}
	c.Contexts["isolated"] = &api.Context{Cluster: "isolated", AuthInfo: "test"}
	c.CurrentContext = "isolated"
	if err = clientcmd.WriteToFile(*c, file); err != nil {
		panic(err)
	}
	fmt.Println("Isolated control plane", cfg.Host, len(env.CRDs), "CRDs")
	cmd := exec.Command("python3", "test/runtime/exercise.py")
	cmd.Env = append(os.Environ(), "KUBECONFIG="+file, "ENABLE_WEBHOOKS=false", "AEOS_DEFAULT_MEMORY_AUTO_PROVISION=false", "PYTHONDONTWRITEBYTECODE=1")
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if err = cmd.Run(); err != nil {
		panic(err)
	}
}
