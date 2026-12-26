# RCCService is a 32-bit Windows program, so it runs under Wine and needs an x86 computer.
FROM ubuntu:24.04
RUN dpkg --add-architecture i386 && apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends wine wine32:i386 xvfb libgl1:i386 libgl1-mesa-dri:i386 libglx-mesa0:i386 libosmesa6:i386 \
  && rm -rf /var/lib/apt/lists/* \
  && install -d -o 1000 -g 1000 /rcc /rcc/content /rcc/content/rovix /wine
COPY rcc-start.sh /usr/local/bin/rcc-start
RUN chmod 755 /usr/local/bin/rcc-start
USER 1000
ENV HOME=/wine WINEPREFIX=/wine/prefix WINEARCH=win32 WINEDEBUG=-all WINEDLLOVERRIDES="mscoree,mshtml=;opengl32=b;osmesa32,glu32=n" DISPLAY=:77
RUN wineboot -i && wineserver -w
CMD ["rcc-start"]
