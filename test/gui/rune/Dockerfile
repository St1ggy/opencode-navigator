FROM mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199

ARG DESKTOP_ARCH
ARG DESKTOP_VERSION
ENV NAVIGATOR_DESKTOP_VERSION=${DESKTOP_VERSION}

WORKDIR /opt/navigator-rune-smoke
RUN url="https://github.com/anomalyco/opencode/releases/download/v${DESKTOP_VERSION}" && \
    archive="opencode-desktop-linux-${DESKTOP_ARCH}.deb" && \
    curl --fail --location --retry 3 "$url/$archive" --output "$archive" && \
    curl --fail --location --retry 3 "$url/SHA256SUMS" --output SHA256SUMS && \
    checksum="$(awk -v name="$archive" '$2 == name { print $1 }' SHA256SUMS)" && \
    test -n "$checksum" && printf '%s  %s\n' "$checksum" "$archive" | sha256sum --check && \
    apt-get update --error-on=any && \
    apt-get install --yes --no-install-recommends "./$archive" \
      at-spi2-core dbus-x11 libgl1-mesa-dri openbox python3-pyatspi xauth xdotool xvfb && \
    rm "$archive" SHA256SUMS && rm -rf /var/lib/apt/lists/*

RUN case "$DESKTOP_ARCH" in arm64) cli_arch=arm64 ;; amd64) cli_arch=x64 ;; *) exit 1 ;; esac && \
    npm install --prefix /opt/navigator-rune-cli --ignore-scripts --no-audit --no-fund --no-package-lock --no-save \
      "@opencode/cli-linux-${cli_arch}@${DESKTOP_VERSION}" && \
    ln -s "/opt/navigator-rune-cli/node_modules/@opencode/cli-linux-${cli_arch}/bin/opencode" /usr/local/bin/navigator-rune-server

COPY test/gui/rune/run.mjs ./run.mjs
COPY test/gui/rune/update-network.mjs ./update-network.mjs
COPY test/gui/rune/address-tls.mjs ./address-tls.mjs
COPY test/gui/rune/workspace-server.mjs ./workspace-server.mjs
COPY test/gui/rune/accessibility.py ./accessibility.py
COPY test/gui/rune/mcp-fixture.mjs ./mcp-fixture.mjs
COPY --chmod=755 test/gui/harness/codex-fixture.mjs /usr/local/bin/codex

# Prevent the virtual display from resetting between short-lived X11 clients and Desktop restarts.
CMD ["dbus-run-session", "--", "xvfb-run", "--auto-servernum", "--error-file=/dev/stderr", "--server-args=-noreset -screen 0 1280x900x24", "node", "/opt/navigator-rune-smoke/run.mjs"]
