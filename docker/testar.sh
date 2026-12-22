#!/usr/bin/env bash
# Todos os testes, na ordem do mais rápido para o mais lento.
set -euo pipefail
npm run verificar
npm run test:scripts
npm run test:caos
npm run construir
xvfb-run -a npm run test:telas
