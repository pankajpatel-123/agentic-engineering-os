#!/usr/bin/env bash

# Quickstart script to install aeospy CLI tool

set -e -o pipefail

# Configuration
AEOS_CONTROLLER_NAME="aeos-controller"

# Colors for output
green='\033[0;32m'
red='\033[0;31m'
yellow='\033[1;33m'
white='\033[1;37m'
blue='\033[0;34m'
purple='\033[0;35m'
nc='\033[0m'

# Helper function for prompts with auto-confirm support
prompt_user() {
    local message="$1"
    if [ -n "${AEOS_QUICKSTART_PROMPT_YES}" ]; then
        echo "y"
    else
        read -p "$message" -r
        echo "$REPLY"
    fi
}

# Helper function to prompt and check if user confirmed (yes or empty)
prompt_yes_no() {
    local message="$1"
    local reply
    reply=$(prompt_user "$message")
    [[ $reply =~ ^[Yy]$ ]] || [[ -z $reply ]]
}

quickstart() {
    # Check if we're in the project root
    if [ ! -f "version.txt" ]; then
        echo -e "${red}error${nc}: must run from project root directory"
        exit 1
    fi

    # Show version banner
    version=$(cat version.txt | tr -d '\n')
    echo -e "${green}aeos${nc} quickstart ${white}v${version}${nc}"

    if [ "${FORCE:-false}" != true ]; then
        echo -e "Using quickstart is deprecated."
        echo -e "  Install   : ${yellow}aeos install${nc} (recommended)"
        echo -e "  Local dev : ${yellow}devspace dev${nc}"
        echo -e "If you'd like to continue with legacy quickstart, use ${yellow}make quickstart-force${nc} to continue."
        exit 0
    fi

    # Log environment configuration
    [ -n "${AEOS_QUICKSTART_PROMPT_YES}" ] && echo "AEOS_QUICKSTART_PROMPT_YES: ${AEOS_QUICKSTART_PROMPT_YES}"
    [ -n "${AEOS_QUICKSTART_MODEL_TYPE}" ] && echo "AEOS_QUICKSTART_MODEL_TYPE: ${AEOS_QUICKSTART_MODEL_TYPE}"
    [ -n "${AEOS_QUICKSTART_MODEL_VERSION}" ] && echo "AEOS_QUICKSTART_MODEL_VERSION: ${AEOS_QUICKSTART_MODEL_VERSION}"
    [ -n "${AEOS_QUICKSTART_BASE_URL}" ] && echo "AEOS_QUICKSTART_BASE_URL: ${AEOS_QUICKSTART_BASE_URL}"
    [ -n "${AEOS_QUICKSTART_API_VERSION}" ] && echo "AEOS_QUICKSTART_API_VERSION: ${AEOS_QUICKSTART_API_VERSION}"
    [ -n "${AEOS_QUICKSTART_API_KEY}" ] && echo "AEOS_QUICKSTART_API_KEY: (hidden)"
    [ -n "${AEOS_QUICKSTART_CONTROLLER_IMAGE}" ] && echo "AEOS_QUICKSTART_CONTROLLER_IMAGE: ${AEOS_QUICKSTART_CONTROLLER_IMAGE} (enables image caching)"

    # Check essential development tools
    if [[ "$OSTYPE" == "darwin"* ]]; then
        check_tool "uv" "brew install uv" "uv"
    else
        check_tool "uv" "curl -LsSf https://astral.sh/uv/install.sh | sh && source ~/.profile" "uv"
    fi

    check_tool "node" "brew install node" "node"
    check_tool "timeout" "brew install coreutils" 
    check_tool "ruff" "brew install ruff"
    check_tool "golang" "brew install go" "go"
    check_tool "envsubst" "brew install gettext"
    check_tool "yq" "brew install yq"
    check_tool "kubectl" "brew install kubectl"
    check_tool "docker" "brew install --cask docker"
    check_tool "helm" "brew install helm"
    check_tool "npm" "brew install node && npm install -g typescript && npm i -D @types/node"
    check_tool "faeos" "make faeos-build && make faeos-install"
    check_tool "aeos" "make aeos-cli-install"
    check_tool "java" "brew install openjdk"
    check_tool "java" "brew install openjdk" "java -version"
    check_optional_tool "k9s" "brew install k9s"
    check_optional_tool "chainsaw" "brew tap kyverno/chainsaw https://github.com/kyverno/chainsaw && brew install kyverno/chainsaw/chainsaw"

    # Check if docker daemon is running
    if ! docker info > /dev/null 2>&1; then
        echo -e "${red}error${nc}: docker daemon not running"
        echo "start docker desktop or docker daemon"
        exit 1
    else
        echo -e "${green}✔${nc} docker daemon running"
    fi

    # Check if kubernetes cluster is accessible
    if kubectl cluster-info > /dev/null 2>&1; then
        echo -e "${green}✔${nc} kubernetes cluster accessible"
    else
        echo -e "${yellow}warning${nc}: kubernetes cluster not accessible"
        echo "make sure your cluster is running and kubectl context is set"
        echo "for local development"
        # check_tool "minikube"
        if is_installed minikube; then
            echo -e "${green}✔${nc} Minikube is installed"
            minikube start
        # check_tool "kind"
        elif is_installed kind; then
            echo -e "${green}✔${nc} Kind is installed"
            kind create cluster

        else
           echo -e "${yellow}⚠${nc} Neither Minikube nor Kind is installed"
            echo "Choose the Kubernetes tool to install:"
            echo "1) Minikube (default)"
            echo "2) Kind"

            read -r -p "Enter choice [1/2]: " choice

            choice=${choice:-1}  # Default to 1 if empty

            if [[ "$choice" == "1" ]]; then
                brew install minikube
                minikube start
            elif [[ "$choice" == "2" ]]; then
                brew install kind
                kind create cluster
            else
                echo "Invalid choice. Exiting."
                exit 1
            fi
        fi
    fi

    # Note: CRDs will be installed automatically by 'make deploy' via Helm
    echo -e "${blue}info${nc}: cluster resources (CRDs) will be installed automatically during deployment"

    # Check aeos controller status, will warn the user if not deployed.
    check_aeos_controller

    # Wait for webhook to be ready
    sleep 5

    # Check for default model (cluster is now running and kubectl should work)
    if kubectl get model default >/dev/null 2>&1; then
        echo -e "${green}✔${nc} skipping, as default model is already configured"
    else
        echo -e "${yellow}warning${nc}: no default model configured"
        if prompt_yes_no "create default model? (Y/n): "; then
            # Use environment variables if set, otherwise prompt
            model_type=${AEOS_QUICKSTART_MODEL_TYPE:-}
            if [ -z "$model_type" ]; then
                read -p "model type (azure/openai) [default: azure]: " model_type
            fi
            model_type=${model_type:-azure}
            
            # Use environment variables if set, otherwise prompt
            model_version=${AEOS_QUICKSTART_MODEL_VERSION:-}
            if [ -z "$model_version" ]; then
                read -p "model version [default: gpt-4.1-mini]: " model_version
            fi
            model_version=${model_version:-"gpt-4.1-mini"}
            
            base_url=${AEOS_QUICKSTART_BASE_URL:-}
            if [ -z "$base_url" ]; then
                read -p "enter your base URL: " base_url
            fi
            # Remove trailing slash from base URL (if any)
            base_url=$(echo "$base_url" | sed 's:/*$::')

            # Ask for API version only if Azure
            if [ "$model_type" = "azure" ]; then
                API_VERSION=${AEOS_QUICKSTART_API_VERSION:-}
                if [ -z "$API_VERSION" ]; then
                    read -p "enter Azure API version [default: 2024-12-01-preview]: " api_version
                    API_VERSION=${api_version:-2024-12-01-preview}
                fi
            else
                API_VERSION=""
            fi
            
            api_key=${AEOS_QUICKSTART_API_KEY:-}
            if [ -z "$api_key" ]; then
                read -s -n 2000 -p  "enter your API key: "   api_key
                echo
            fi
            # Convert to base64 without line wrapping or spaces
            api_key=$(echo -n "$api_key" | base64 | tr -d '\n' | tr -d ' ')
            
            if [ -n "$api_key" ] && [ -n "$base_url" ]; then
                if [[ "$model_type" = "azure" ]]; then
                  yaml_file="default-model"
                else
                  yaml_file="openai-model"
                fi
                # Use envsubst to apply the configuration
                API_KEY="$api_key" BASE_URL="$base_url" MODEL_TYPE="$model_type" MODEL_VERSION="$model_version" API_VERSION="$API_VERSION" envsubst < samples/quickstart/${yaml_file}.yaml | kubectl apply -f -

                echo -e "${green}✔${nc} default model configured"
            else
                echo -e "${yellow}warning${nc}: skipping default model setup"
            fi
        else
            echo -e "${yellow}warning${nc}: skipping default model setup"
        fi
    fi

    if kubectl get model default >/dev/null 2>&1; then
        # Check for sample agent
        if kubectl get agent sample-agent >/dev/null 2>&1; then
            kubectl patch agent sample-agent --type='merge' -p='{"spec":{"modelRef":{"name":"default"}}}'
            # Add a simple tool to avoid empty tools array that causes Azure OpenAI API errors
            kubectl apply -f samples/tools/get-coordinates.yaml > /dev/null 2>&1 || true
            kubectl patch agent sample-agent --type='merge' -p='{"spec":{"tools":[{"type":"custom","name":"get-coordinates"}]}}'
                
            echo -e "${green}✔${nc} sample agent re-configured"
        else
            echo -e "${yellow}warning${nc}: no sample agent found"
            if prompt_yes_no "create sample agent? (Y/n): "; then
                # Create sample agent based on the sample
                kubectl apply -f samples/tools/get-coordinates.yaml > /dev/null 2>&1 || true
                cat << EOF | kubectl apply -f -
apiVersion: aeos.pankajpatel-123.github.io/v1alpha1
kind: Agent
metadata:
  name: sample-agent
spec:
  prompt: You're a helpful assistant. Provide clear and concise answers.
  modelRef:
    name: default
  tools:
    - type: custom
      name: get-coordinates
EOF
                echo -e "${green}✔${nc} sample agent created"
            else
                echo -e "${yellow}warning${nc}: skipping sample agent setup"
            fi
        fi

        # Test end-to-end functionality with a sample query
        echo "testing system with sample query..."
        if query_output=$(./scripts/query.sh agent/sample-agent "what is 2+2?" 2>&1); then
            echo -e "${green}✔${nc} test query succeeded"
        else
            echo -e "${yellow}warning${nc}: test query failed - system may not be fully ready"
            # Check for specific error types
            if echo "$query_output" | grep -q "403\|Forbidden\|authentication\|unauthorized"; then
                echo -e "${red}error${nc}: Authentication/authorization failed (403)"
                echo "This usually means your API key or credentials are invalid."
                echo ""
                echo "To fix this, create or update your .aeos.env file with correct credentials:"
                if [ -f ".aeos.env" ]; then
                    echo "  Edit existing .aeos.env file:"
                else
                    echo "  Create .aeos.env file (copy from .aeos.env.local as template):"
                    echo "    cp .aeos.env.local .aeos.env"
                fi
                echo "  Update these values:"
                echo "    AEOS_QUICKSTART_API_KEY=your_actual_api_key"
                echo "    AEOS_QUICKSTART_BASE_URL=your_actual_base_url"
                echo ""
                echo -e "Run ${red}make quickstart-reconfigure-default-model${nc} to reconfigure the default model, or use ${red}aeos install${nc} for fresh deployment."
                echo ""
                echo -e "${red}Exiting due to authentication failure.${nc}"
                exit 1
            elif echo "$query_output" | grep -q "timeout\|timed out"; then
                echo -e "${yellow}note${nc}: Query timed out - the system may be slow to respond"
                echo "Try running a query manually: faeos agent sample-agent \"what is 2+2?\""
            else
                echo -e "${yellow}note${nc}: Check controller logs for more details:"
                echo "  kubectl logs -n aeos-system deployment/aeos-controller"
            fi
        fi
    else
        echo -e "${yellow}warning${nc}: No default model found - skipping sample-agent creation"
    fi


    # Check if dashboard is already installed
    dashboard_installed=false
    if kubectl get deployment -n default aeos-dashboard > /dev/null 2>&1; then
        echo -e "${green}✔${nc} aeos dashboard installed"
        dashboard_installed=true
    else
        echo -e "${yellow}warning${nc}: aeos dashboard not installed"
        if prompt_yes_no "install aeos dashboard? (Y/n): "; then
            echo "installing aeos dashboard..."
            if make -j2 aeos-dashboard-install; then
                echo -e "${green}✔${nc} aeos dashboard installed"
                dashboard_installed=true
            else
                echo -e "${red}error${nc}: failed to install aeos dashboard"
                echo "install manually with: make -j2 aeos-dashboard-install"
            fi
        else
            echo -e "${yellow}warning${nc}: skipping dashboard installation"
        fi
    fi

    # Check if aeos-api is already installed
    api_installed=false
    if kubectl get deployment -n default aeos-api > /dev/null 2>&1; then
        echo -e "${green}✔${nc} aeos-api installed"
        api_installed=true
    else
        echo -e "${yellow}warning${nc}: aeos-api not installed"
        if prompt_yes_no "install aeos-api? (Y/n): "; then
            echo "installing aeos-api..."
            if make -j2 aeos-api-install; then
                echo -e "${green}✔${nc} aeos-api installed"
                api_installed=true
            else
                echo -e "${red}error${nc}: failed to install aeos-api"
                echo "install manually with: make -j2 aeos-api-install"
            fi
        else
            echo -e "${yellow}warning${nc}: skipping aeos-api installation"
        fi
    fi

    # If dashboard is installed, check port forwarding status
    if [ "$dashboard_installed" = true ]; then
        # Check if port forwarding is already running
        if pgrep -f "kubectl.*port-forward.*8080:80" > /dev/null; then
            echo -e "${green}✔${nc} dashboard port forward already running on localhost:8080"
        else
            if prompt_yes_no "forward dashboard to localhost:8080? (Y/n): "; then
                echo "starting port forward to localhost:8080..."
                kubectl port-forward -n aeos-system service/localhost-gateway-nginx 8080:80 > /dev/null 2>&1 &
                PORT_FORWARD_PID=$!
                sleep 2
                # Check if port forward is still running
                if kill -0 $PORT_FORWARD_PID 2>/dev/null; then
                    echo -e "${green}✔${nc} dashboard port forward started on localhost:8080"
                else
                    echo -e "${yellow}warning${nc}: failed to start port forward - port 8080 may be in use"
                    echo "try manually: kubectl port-forward -n aeos-system service/localhost-gateway-nginx <port>:80"
                fi
            fi
        fi
    fi

    echo -e "\nquickstart complete! try:\n"
    if [ "$dashboard_installed" = true ]; then
    	echo -e "  dashboard:     ${blue}http://dashboard.127.0.0.1.nip.io:8080/${nc}"
    fi
    if [ "$api_installed" = true ]; then
        echo -e "  api:           ${blue}http://dashboard.127.0.0.1.nip.io:8080/api/docs/${nc} or ${blue}http://aeos-api.127.0.0.1.nip.io:8080/docs/${nc}"
    fi
    echo -e "  docs:          ${blue}https://pankajpatel-123.github.io/agentic-engineering-os/${nc}"
    echo -e "  show agents:   ${white}kubectl get agents${nc}"
    echo -e "  run a query:   ${white}faeos agent sample-agent \"what is 2+2?\"${nc}"
    echo -e "  new project:   ${white}aeos generate project my-agents${nc}"
    echo -e "  aeos help:      ${white}aeos --help${nc}"
    echo -e "                 ${white}faeos completion zsh > ~/.faeos-completion && echo 'source ~/.faeos-completion' >> ~/.zshrc${nc} # install auto-complete"
    echo -e "  check cluster: ${white}k9s${nc}"
    # echo -e "  dev server:    ${white}make dev${nc}"
    # echo -e "  add services:  ${white}make services${nc}"
}

# Helper function to check tools
is_installed() {
    command -v "$1" >/dev/null 2>&1
}

# Helper function to check and optionally install optional tools
check_optional_tool() {
    local tool_name="$1"
    local install_cmd="$2"
    local check_cmd="${3:-$tool_name}"
    
    if command -v "$check_cmd" > /dev/null 2>&1; then
        echo -e "${green}✔${nc} $tool_name installed"
        return 0
    else
        echo -e "${yellow}warning${nc}: $tool_name not found"
        if prompt_yes_no "install $tool_name? (Y/n): "; then
            echo "installing $tool_name..."
            if eval "$install_cmd" > /dev/null 2>&1; then
                echo -e "${green}✔${nc} $tool_name installed successfully"
                return 0
            else
                echo -e "${red}error${nc}: failed to install $tool_name"
                echo "install manually with: $install_cmd"
                echo -e "${yellow}note${nc}: $tool_name is optional, continuing..."
                return 0
            fi
        else
            echo -e "${yellow}warning${nc}: skipping optional tool $tool_name"
            return 0
        fi
    fi
}

# Helper function to check and optionally install tools
check_tool() {
    local tool_name="$1"
    local install_cmd="$2"
    local check_cmd="${3:-$tool_name}"

    # set command_flags to have "-v" if check_cmd has no spaces
    local command_flags=(); ! (echo "$check_cmd" | grep -q ' ') && command_flags=("-v")

    if command $command_flags $check_cmd > /dev/null 2>&1; then
        echo -e "${green}✔${nc} $tool_name installed"
        return 0
    else
        echo -e "${yellow}warning${nc}: $tool_name not found"
        if prompt_yes_no "install $tool_name? (Y/n): "; then
            echo "installing $tool_name..."
            if eval "$install_cmd" > /dev/null 2>&1; then
                echo -e "${green}✔${nc} $tool_name installed successfully"
                return 0
            else
                echo -e "${red}error${nc}: failed to install $tool_name"
                echo "install manually with: $install_cmd"
                exit 1
            fi
        else
            echo -e "${red}error${nc}: $tool_name is required for development"
            echo "install with: $install_cmd"
            exit 1
        fi
    fi
}

# Helper function to build and install faeos CLI tool
build_and_install_faeos() {
    echo "building and installing faeos CLI tool..."
    
    # Check if we have the faeos service directory
    if [ ! -d "tools/faeos" ]; then
        echo -e "${yellow}warning${nc}: faeos service directory not found"
        echo "skipping faeos installation"
        return 0
    fi
    
    echo "building faeos CLI tool..."
    if (make faeos-build) > /dev/null 2>&1; then
        echo -e "${green}✔${nc} faeos built successfully"
        
        mkdir -p "$HOME/.local/bin" 2>/dev/null || true
        
        if cp out/faeos/faeos "$HOME/.local/bin/faeos" > /dev/null 2>&1 && chmod +x "$HOME/.local/bin/faeos" > /dev/null 2>&1; then
            echo -e "${green}✔${nc} faeos installed to $HOME/.local/bin/faeos"
            
            if ! echo "$PATH" | grep -q "$HOME/.local/bin"; then
                echo ""
                echo -e "${yellow}note${nc}: Please add $HOME/.local/bin to your PATH if not already added:"
                echo '  export PATH="$HOME/.local/bin:$PATH"'

                export PATH="$HOME/.local/bin:$PATH"
                echo -e "${green}✔${nc} Added to PATH for this session"
            fi
            return 0
        else
            echo -e "${yellow}warning${nc}: failed to install faeos to $HOME/.local/bin"
            
            if cp out/faeos/faeos /usr/local/bin/faeos > /dev/null 2>&1 && chmod +x /usr/local/bin/faeos > /dev/null 2>&1; then
                echo -e "${green}✔${nc} faeos installed to /usr/local/bin"
                return 0
            else
                if sudo cp out/faeos/faeos /usr/local/bin/faeos > /dev/null 2>&1 && sudo chmod +x /usr/local/bin/faeos > /dev/null 2>&1; then
                    echo -e "${green}✔${nc} faeos installed to /usr/local/bin (with sudo)"
                    return 0
                else
                    echo -e "${yellow}warning${nc}: failed to install faeos"
                    echo "you can manually copy with one of these commands:"
                    echo "  mkdir -p \$HOME/.local/bin && cp out/faeos/faeos \$HOME/.local/bin/faeos && chmod +x \$HOME/.local/bin/faeos"
                    echo "  sudo cp out/faeos/faeos /usr/local/bin/faeos && sudo chmod +x /usr/local/bin/faeos"
                    return 1
                fi
            fi
        fi
    else
        echo -e "${yellow}warning${nc}: failed to build faeos"
        echo "you can build manually with: make faeos-build"
        return 1
    fi
}

# Helper function to build and install aeos CLI tool
build_and_install_aeos_cli() {
    echo "building and installing aeos CLI tool..."
   
    echo "building aeos CLI tool..."
    if (make aeos-cli-install) > /dev/null 2>&1; then
        echo -e "${green}✔${nc} aeos CLI built successfully"
    else
        echo -e "${yellow}warning${nc}: failed to build aeos CLI"
        echo "you can build manually with: (cd tools/aeos-cli && npm run build)"
        return 1
    fi
}

# Helper function to check aeos controller status.
check_aeos_controller() {
    # Has the controller manager been deployed? Is it available?
    if kubectl get deployment -n aeos-system ${AEOS_CONTROLLER_NAME} > /dev/null 2>&1; then
        if kubectl wait --for=condition=available --timeout=5s deployment/${AEOS_CONTROLLER_NAME} -n aeos-system > /dev/null 2>&1; then
            version=$(kubectl get pods -n aeos-system -l app.kubernetes.io/name=${AEOS_CONTROLLER_NAME} -o jsonpath='{.items[0].metadata.labels.app\.kubernetes\.io/version}')
            echo -e "${green}✔${nc} aeos controller running version ${white}${version}${nc}"
        else
            echo -e "${yellow}warning${nc}: aeos controller not running"
        fi
    else
        echo -e "${yellow}warning${nc}: aeos controller not deployed"
        if prompt_yes_no "deploy aeos controller (this can take some time)? (Y/n): "; then
            echo "deploying aeos controller..."
            if ! (cd aeos && IMAGE="${AEOS_QUICKSTART_CONTROLLER_IMAGE:-${AEOS_CONTROLLER_NAME}}" IMAGE_TAG="${AEOS_QUICKSTART_CONTROLLER_TAG:-latest}" make deploy); then
                echo -e "${red}error${nc}: deployment failed"
                echo
                echo "If you see CRD ownership errors, this means you have an old AEOS installation."
                echo "Please recreate your local cluster to start fresh."
                echo
                echo "For minikube: minikube delete && minikube start"
                echo "For kind: kind delete cluster && kind create cluster"
                return
            fi
            # Wait for controller to be ready before webhook validation can work
            kubectl wait --for=condition=available deployment/${AEOS_CONTROLLER_NAME} -n aeos-system --timeout=300s
            echo -e "${green}✔${nc} aeos controller deployed"
            # Wait for webhook server to fully initialize
            sleep 10
        else
            echo -e "${yellow}warning${nc}: skipping aeos controller deployment"
        fi
    fi
}

if [ -e .aeos.env ]
then
	source .aeos.env
fi

# Run the quickstart
quickstart