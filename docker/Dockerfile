# Três usos do mesmo código, sem instalar nada no PC e sem tocar no Windows:
#   testes   roda tudo contra um Windows de mentira
#   demo     abre o app com dados inventados, visto pelo navegador
#   analise  roda os analisadores de segurança
FROM node:24-bookworm-slim AS base
ENV CI=1 HUSKY=0 ELECTRON_CACHE=/app/.cache/electron
WORKDIR /app
RUN chown node:node /app
USER 1000
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM base AS com-electron
USER 0
# Bibliotecas que o Electron usa para desenhar a janela.
# hadolint ignore=DL3008
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates curl git libasound2 libatk-bridge2.0-0 libatk1.0-0 libcups2 libdrm2 libgbm1 libgtk-3-0 libicu-dev libnss3 libxcomposite1 libxdamage1 libxfixes3 libxkbcommon0 libxrandr2 unzip xauth xvfb \
	&& rm -rf /var/lib/apt/lists/*
USER 1000
RUN node node_modules/electron/install.js

FROM com-electron AS testes
USER 0
SHELL ["/bin/bash", "-o", "pipefail", "-c"]
# O PowerShell roda os scripts de src/ps com os comandos do Windows trocados por versões falsas.
RUN curl -fsSL -o /tmp/pwsh.tgz https://github.com/PowerShell/PowerShell/releases/download/v7.5.4/powershell-7.5.4-linux-x64.tar.gz \
	&& echo "1fd7983fe56ca9e6233f126925edb24bf6b6b33e356b69996d925c4db94e2fef  /tmp/pwsh.tgz" | sha256sum --check --quiet \
	&& mkdir -p /opt/pwsh && tar -xzf /tmp/pwsh.tgz -C /opt/pwsh && chmod +x /opt/pwsh/pwsh \
	&& ln -s /opt/pwsh/pwsh /usr/local/bin/pwsh && rm /tmp/pwsh.tgz
USER 1000
COPY --chown=node:node . .
CMD ["bash", "docker/testar.sh"]

FROM com-electron AS demo
USER 0
# hadolint ignore=DL3008
RUN apt-get update \
	&& apt-get install -y --no-install-recommends novnc openbox websockify x11vnc \
	&& rm -rf /var/lib/apt/lists/*
USER 1000
COPY --chown=node:node . .
RUN npm run construir
EXPOSE 6080
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s CMD ["curl", "-fsS", "-o", "/dev/null", "http://127.0.0.1:6080/vnc_lite.html"]
CMD ["bash", "docker/demo.sh"]

FROM base AS analise
USER 0
# hadolint ignore=DL3008
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ca-certificates curl git pipx \
	&& rm -rf /var/lib/apt/lists/*
COPY ferramentas/instalar-analisadores.sh /tmp/
RUN bash /tmp/instalar-analisadores.sh /usr/local/bin
USER 1000
ENV PATH=/home/node/.local/bin:$PATH
RUN pipx install semgrep==1.190.0 && pipx install zizmor==1.33.1 && pipx install actionlint-py==1.7.12.25 && pipx install shellcheck-py==0.12.0.1
COPY --chown=node:node . .
CMD ["bash", "ferramentas/analisar.sh"]
