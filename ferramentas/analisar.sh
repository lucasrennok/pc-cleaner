#!/usr/bin/env bash
# Roda todos os analisadores de segurança e mostra o resumo no fim. Um que falha não esconde os outros.
# Uso: ferramentas/analisar.sh [nome...]   Sem nomes, roda todos.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
todos=(gitleaks audit osv semgrep trivy hadolint actionlint zizmor shellcheck)
[[ $# -gt 0 ]] && escolhidos=("$@") || escolhidos=("${todos[@]}")
falhas=()

rodar() {
	case "$1" in
		# Com histórico, olha todos os commits. Sem o Git ainda, olha os arquivos.
		gitleaks) if [[ -d .git ]]; then gitleaks git --redact --no-banner; else gitleaks dir . --redact --no-banner; fi ;;
		audit) npm audit --audit-level=moderate ;;
		osv) osv-scanner scan source --lockfile package-lock.json ;;
		semgrep)
			# As duas regras de fora foram conferidas: o relatório escapa cada campo, e a tela só chama o que está na lista da Api.
			semgrep scan --metrics=off --error --severity WARNING --severity ERROR --exclude testes \
				--config .semgrep --config p/typescript --config p/react --config p/security-audit --config p/secrets \
				--exclude-rule javascript.lang.security.html-in-template-string.html-in-template-string \
				--exclude-rule javascript.lang.security.audit.unsafe-dynamic-method.unsafe-dynamic-method .
			;;
		trivy) trivy fs --quiet --scanners vuln,misconfig,secret --severity MEDIUM,HIGH,CRITICAL --exit-code 1 --skip-dirs node_modules --skip-dirs instalador . ;;
		hadolint) hadolint docker/Dockerfile ;;
		actionlint) actionlint ;;
		zizmor) zizmor --persona=pedantic .github ;;
		shellcheck) shellcheck ferramentas/*.sh docker/*.sh .husky/pre-commit .husky/pre-push .husky/commit-msg ;;
		*) echo "Analisador desconhecido: $1" && return 1 ;;
	esac
}

for a in "${escolhidos[@]}"; do
	printf '\n== %s ==\n' "$a"
	rodar "$a" || falhas+=("$a")
done
if ((${#falhas[@]})); then
	printf '\nCom problema: %s\n' "${falhas[*]}"
	exit 1
fi
printf '\nTudo certo: %s\n' "${escolhidos[*]}"
