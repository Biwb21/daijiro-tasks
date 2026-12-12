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
- **Quadro Kanban e Calendário Mensal:** alternador `Lista | Quadro` (colunas *Início*, *Em andamento* e *Concluído*) e grade mensal integrada com painel diário e reagendamento via arrasto.
- **Timer / Pomodoro integrado e companheiro Daijiro:** gatilho `▶` direto em hábitos e tarefas, linha de progresso 8-bit no topo da janela, Modo Foco expandido e avatar pixel-art do Daijiro no rodapé.
- **Notificações nativas, Bandeja e Autostart:** lembretes em segundo plano no Rust (mesmo com a janela fechada), ícone na bandeja do sistema e opção de iniciar com o sistema.
- **Visual escuro confortável aos olhos:** paleta fosca inspirada no *Daijiro Ink*, sem `#ffffff` puro e com tipografia `VT323` no conteúdo.

## Instalação no Linux

Baixe o pacote correspondente na aba [**Releases**](../../releases):

### Debian / Ubuntu / Linux Mint / Pop!_OS

```bash
sudo apt install ./Daijiro.Tasks_*.deb
```

*(O `.deb` instala todas as dependências automaticamente.)*

### Fedora / Nobara

```bash
sudo dnf install ./Daijiro.Tasks-*.rpm
```

### openSUSE

```bash
sudo zypper install ./Daijiro.Tasks-*.rpm
```

### Arch / CachyOS / Manjaro / EndeavourOS (`.AppImage`)

```bash
chmod +x Daijiro.Tasks_*.AppImage
./Daijiro.Tasks_*.AppImage
```

Caso prefira instalar manualmente as dependências de sistema no Arch (ou em qualquer distro suportada):

```bash
sudo pacman -S webkit2gtk-4.1 libayatana-appindicator
# ou automaticamente pelo script do repositório:
./scripts/install-deps.sh
```

> **Dica para GNOME:** no ambiente GNOME, é necessário ter a extensão **AppIndicator and KStatusNotifierItem Support** ativa para que o ícone da bandeja apareça na barra superior.

## Desenvolvimento local

### 1. Dependências do sistema (Linux)

Use o script universal para instalar automaticamente todas as dependências de compilação da sua distribuição (Ubuntu/Debian, Arch/CachyOS/Manjaro, Fedora/Nobara ou openSUSE):

```bash
./scripts/install-deps.sh --dev
```

Também é necessário ter **Rust** (`rustup`) e **Node.js 20+** instalados.

### 2. Executar, testar e compilar

```bash
npm install
npm run tauri dev
```

Outros comandos úteis:

```bash
npm test              # Testes do parser, hábitos, Pomodoro, Kanban e calendário
npm run build         # Verificação TypeScript + bundle Vite
npm run tauri build   # Gera os pacotes .deb, .rpm e .AppImage localmente
```

## Licença

Distribuído sob a licença **GNU General Public License v3.0 (GPL-3.0)**. Veja o arquivo [LICENSE](LICENSE) para mais detalhes.
