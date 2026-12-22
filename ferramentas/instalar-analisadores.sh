#!/usr/bin/env bash
# Baixa os analisadores em uma pasta, em versão fixa e com o código conferido. Usado pela pipeline e pelo Docker.
set -euo pipefail
destino="${1:?Diga a pasta de destino}"
mkdir -p "$destino"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

baixar() { # endereço, sha256, arquivo
	curl -fsSL --retry 3 -o "$tmp/$3" "$1"
	echo "$2  $tmp/$3" | sha256sum --check --quiet
}

gh=https://github.com
baixar "$gh/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz" 551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb gitleaks.tgz
baixar "$gh/hadolint/hadolint/releases/download/v2.17.0/hadolint-linux-x86_64" f6b18723466c74b16396a3d9a7018a7822592978a7246ddb6f4e2de1357706b3 hadolint
baixar "$gh/google/osv-scanner/releases/download/v2.8.1/osv-scanner_linux_amd64" 57f5f728d1d2e5fe74c38e9e900d3ce707316b206360cfc3a798eb997d183b1f osv-scanner
baixar "$gh/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz" c9504e6ff8184b91e8e7266c84ad8538f76347f1e5488e07cb083855883cd9a6 trivy.tgz
tar -xzf "$tmp/gitleaks.tgz" -C "$destino" gitleaks
tar -xzf "$tmp/trivy.tgz" -C "$destino" trivy
install -m 755 "$tmp/hadolint" "$tmp/osv-scanner" "$destino"
