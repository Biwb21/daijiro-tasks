#!/usr/bin/env bash
set -euo pipefail

MODE="runtime"
if [[ "${1:-}" == "--dev" ]]; then
  MODE="dev"
elif [[ "${1:-}" != "" ]]; then
  echo "Uso: $0 [--dev]"
  echo "  (sem argumentos)  Instala dependências de execução (runtime)"
  echo "  --dev             Instala dependências completas de compilação (Tauri + Rust)"
  exit 1
fi

run_sudo() {
  echo ""
  echo ">>> Executando: sudo $*"
  sudo "$@"
}

if command -v apt-get >/dev/null 2>&1; then
  echo "Sistema detectado: Debian / Ubuntu / Linux Mint / Pop!_OS (apt-get)"
  if [[ "$MODE" == "runtime" ]]; then
    run_sudo apt-get update
    run_sudo apt-get install -y libwebkit2gtk-4.1-0 libayatana-appindicator3-1
  else
    run_sudo apt-get update
    run_sudo apt-get install -y \
      libwebkit2gtk-4.1-dev \
      build-essential \
      curl \
      wget \
      file \
      libxdo-dev \
      libssl-dev \
      libayatana-appindicator3-dev \
      librsvg2-dev \
      patchelf \
      libasound2-dev \
      pkg-config
  fi
elif command -v pacman >/dev/null 2>&1; then
  echo "Sistema detectado: Arch Linux / CachyOS / Manjaro / EndeavourOS (pacman)"
  if [[ "$MODE" == "runtime" ]]; then
    run_sudo pacman -S --needed webkit2gtk-4.1 libayatana-appindicator
  else
    run_sudo pacman -S --needed \
      webkit2gtk-4.1 \
      libayatana-appindicator \
      base-devel \
      curl \
      wget \
      file \
      openssl \
      librsvg \
      patchelf \
      alsa-lib
  fi
elif command -v dnf >/dev/null 2>&1; then
  echo "Sistema detectado: Fedora / Nobara (dnf)"
  if [[ "$MODE" == "runtime" ]]; then
    run_sudo dnf install -y webkit2gtk4.1 libayatana-appindicator-gtk3
  else
    run_sudo dnf install -y \
      webkit2gtk4.1-devel \
      libayatana-appindicator-gtk3-devel \
      openssl-devel \
      curl \
      wget \
      file \
      librsvg2-devel \
      patchelf \
      alsa-lib-devel \
      @development-tools
  fi
elif command -v zypper >/dev/null 2>&1; then
  echo "Sistema detectado: openSUSE (zypper)"
  if [[ "$MODE" == "runtime" ]]; then
    run_sudo zypper install -y libwebkit2gtk-4_1-0 libayatana-appindicator3-1
  else
    run_sudo zypper install -y \
      webkit2gtk4-devel \
      libayatana-appindicator3-devel \
      libopenssl-devel \
      librsvg-devel \
      patchelf \
      alsa-devel \
      gcc \
      gcc-c++ \
      make \
      curl \
      wget \
      file
  fi
else
  echo "Erro: gerenciador de pacotes não suportado automaticamente (esperado: apt-get, pacman, dnf ou zypper)."
  exit 1
fi

echo ""
echo "Dependências instaladas com sucesso."
