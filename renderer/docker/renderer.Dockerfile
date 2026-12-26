FROM mcr.microsoft.com/powershell:lts-ubuntu-22.04
RUN install -d -o 1000 -g 1000 /store /app/home
COPY RovixRenderer.ps1 Assets.cs avatar.lua /app/
USER 1000
ENV HOME=/app/home POWERSHELL_TELEMETRY_OPTOUT=1
CMD ["pwsh", "-NoProfile", "-File", "/app/RovixRenderer.ps1", "-RccHost", "rcc", "-RccFolder", "/rcc", "-Store", "/store"]
