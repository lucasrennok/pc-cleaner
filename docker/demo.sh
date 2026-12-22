#!/usr/bin/env bash
# Desenha o app em uma tela virtual e mostra no navegador, em http://localhost:6080/vnc_lite.html
set -euo pipefail
export DISPLAY=:1
Xvfb "$DISPLAY" -screen 0 1280x860x24 -nolisten tcp &
until [[ -S /tmp/.X11-unix/X1 ]]; do sleep 0.2; done
openbox &
x11vnc -display "$DISPLAY" -forever -shared -nopw -localhost -quiet -rfbport 5900 &
websockify --web /usr/share/novnc 6080 localhost:5900 &
# O container já isola o app, e dentro dele o isolamento do Chromium não consegue ligar.
exec node_modules/electron/dist/electron . --demo --no-sandbox
