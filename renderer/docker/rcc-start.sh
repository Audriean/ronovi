#!/bin/bash
# Keeps RCCService running, and starts it again when it stops or when the renderer asks for it.
[ -f /source/RCCService.exe ] || { echo "Put your RCCService folder's files in renderer/docker/rcc first."; exit 1; }
cp -r --no-preserve=all /source/. /rcc/
rm -f /tmp/.X77-lock /rcc/content/rovix/restart
Xvfb :77 -screen 0 1024x768x24 +extension GLX >/dev/null 2>&1 &
sleep 1
cd /rcc || exit 1
while true; do
  wine RCCService.exe -Console >/dev/null 2>&1 &
  while kill -0 $! 2>/dev/null && [ ! -e content/rovix/restart ]; do sleep 1; done
  wineserver -k
  wait $!
  rm -f content/rovix/restart
  echo "RCCService stopped. Starting it again."
  sleep 1
done
