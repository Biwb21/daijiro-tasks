# Daijiro Tasks

Gerenciador de tarefas e hábitos minimalista para Linux, construído com **Tauri v2**, **Rust**, **TypeScript** e **CSS puro**.

## Principais recursos

- **Entrada rápida em linguagem natural (PT-BR):** extração local e instantânea com `chrono-node` + destaque inline para datas, horários, turnos do dia, recorrência, projetos (`#tag`) e prioridades (`p1`–`p3`).
- **Importador de textos longos e rotinas:** cole listas, parágrafos ou despejos mentais e revise tudo em uma prévia editável antes de salvar, escolhendo entre:
  - **Motor Local** (100% offline e determinístico)
  - **Gemini API**
  - **Ollama** (modelo local)
- **Módulo de Hábitos:** acompanhamento diário na visão *Hoje* e em tela dedicada, com frequência personalizada por dia da semana, 32 ícones, 18 cores, lembretes locais e 4 modos de medição (**Sim/Não**, **Contador**, **Duração** e **Valor**).
- **Blocos arrastáveis com trava cronológica:** tarefas e hábitos unificados na linha do tempo de *Hoje* e *Em breve*, com animações suaves em GPU e trava automática para horários definidos.
- **Timer / Pomodoro integrado:** gatilho `▶` direto em hábitos de duração e tarefas, barra compacta persistente com progresso 8-bit, Modo Foco expandido, aviso sonoro 8-bit e salvamento automático dos minutos focados.
- **Visual escuro confortável aos olhos:** paleta fosca inspirada no *Daijiro Ink*, sem `#ffffff` puro e com tipografia `VT323` no conteúdo.

## Instalação no Linux

Baixe o pacote correspondente na aba [**Releases**](../../releases):

### `.AppImage` (qualquer distribuição Linux)

```bash
chmod +x Daijiro.Tasks_0.2.0_amd64.AppImage
./Daijiro.Tasks_0.2.0_amd64.AppImage
```

### `.deb` (Ubuntu, Debian, Linux Mint, Pop!_OS)

```bash
sudo apt install ./daijiro-tasks_0.2.0_amd64.deb
```

> Os nomes exatos dos arquivos podem variar conforme a versão da release.

## Desenvolvimento local

### 1. Dependências do sistema (Linux)

**Ubuntu / Debian:**

```bash
sudo apt-get update
sudo apt-get install -y \
  libwebkit2gtk-4.1-dev \
  build-essential \
  curl \
  wget \
  file \
  libxdo-dev \
  libssl-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  patchelf
```

**Arch Linux:**

```bash
sudo pacman -S --needed \
  webkit2gtk-4.1 \
  base-devel \
  curl \
  wget \
  file \
  openssl \
  appmenu-gtk-module \
  libappindicator-gtk3 \
  librsvg \
  xdotool
```

Também é necessário ter **Rust** (`rustup`) e **Node.js 20+** instalados.

### 2. Executar, testar e compilar

```bash
npm install
npm run tauri dev
```

Outros comandos úteis:

```bash
npm test              # Testes do parser de linguagem natural e hábitos
npm run build         # Verificação TypeScript + bundle Vite
npm run tauri build   # Gera os pacotes .deb e .AppImage localmente
```

## Licença

Distribuído sob a licença **GNU General Public License v3.0 (GPL-3.0)**. Veja o arquivo [LICENSE](LICENSE) para mais detalhes.
