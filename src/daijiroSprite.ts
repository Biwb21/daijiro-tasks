export type DaijiroPose = "sleeping" | "focused" | "paused" | "break" | "happy";

const DARK = "#181a20";
const MID = "#2b2e38";
const LIGHT = "#f0ede6";
const PINK = "#d68c7c";
const MINT = "#7ec2aa";
const ZZZ = "#5d616b";

/**
 * Sprites 32×32 do gato frajola Daijiro em pixel-art nítido.
 * Para customizar por PNGs/SVGs externos no futuro, basta substituir as entradas deste mapa.
 */
const SPRITE_MAP: Record<DaijiroPose, string> = {
  sleeping: `
    <g class="daijiro-zzz" fill="${ZZZ}">
      <rect x="21" y="5" width="5" height="1"/>
      <rect x="24" y="6" width="1" height="1"/>
      <rect x="23" y="7" width="1" height="1"/>
      <rect x="22" y="8" width="1" height="1"/>
      <rect x="21" y="9" width="5" height="1"/>
      <rect x="16" y="10" width="3" height="1"/>
      <rect x="17" y="11" width="1" height="1"/>
      <rect x="16" y="12" width="3" height="1"/>
    </g>
    <!-- Rabo enrolado atrás -->
    <rect x="22" y="20" width="4" height="2" fill="${DARK}"/>
    <rect x="24" y="22" width="3" height="4" fill="${DARK}"/>
    <rect x="20" y="25" width="6" height="2" fill="${DARK}"/>
    <!-- Corpo enroladinho -->
    <rect x="8" y="17" width="15" height="9" fill="${DARK}"/>
    <rect x="10" y="16" width="11" height="1" fill="${DARK}"/>
    <rect x="6" y="19" width="2" height="6" fill="${DARK}"/>
    <rect x="23" y="19" width="2" height="5" fill="${DARK}"/>
    <rect x="10" y="17" width="8" height="2" fill="${MID}"/>
    <!-- Orelhinhas -->
    <rect x="6" y="15" width="3" height="2" fill="${DARK}"/>
    <rect x="13" y="15" width="3" height="2" fill="${DARK}"/>
    <rect x="7" y="16" width="1" height="1" fill="${PINK}"/>
    <rect x="14" y="16" width="1" height="1" fill="${PINK}"/>
    <!-- Cabeça apoiada + máscara frajola -->
    <rect x="6" y="17" width="10" height="8" fill="${DARK}"/>
    <rect x="7" y="21" width="8" height="4" fill="${LIGHT}"/>
    <rect x="10" y="20" width="2" height="1" fill="${LIGHT}"/>
    <!-- Olhos fechados + focinho -->
    <rect x="7" y="20" width="3" height="1" fill="${MID}"/>
    <rect x="12" y="20" width="3" height="1" fill="${MID}"/>
    <rect x="10" y="22" width="2" height="1" fill="${PINK}"/>
    <!-- Patinha dianteira creme -->
    <rect x="16" y="24" width="5" height="2" fill="${LIGHT}"/>
    <rect x="7" y="25" width="4" height="1" fill="${LIGHT}"/>
  `,

  focused: `
    <!-- Orelhas pontudas -->
    <rect x="8" y="5" width="3" height="3" fill="${DARK}"/>
    <rect x="21" y="5" width="3" height="3" fill="${DARK}"/>
    <rect x="9" y="6" width="1" height="2" fill="${PINK}"/>
    <rect x="22" y="6" width="1" height="2" fill="${PINK}"/>
    <!-- Cabeça frajola -->
    <rect x="8" y="8" width="16" height="9" fill="${DARK}"/>
    <rect x="9" y="7" width="14" height="1" fill="${DARK}"/>
    <rect x="7" y="10" width="1" height="6" fill="${DARK}"/>
    <rect x="24" y="10" width="1" height="6" fill="${DARK}"/>
    <!-- Máscara branca -->
    <rect x="15" y="10" width="2" height="3" fill="${LIGHT}"/>
    <rect x="9" y="13" width="14" height="4" fill="${LIGHT}"/>
    <rect x="10" y="17" width="12" height="1" fill="${LIGHT}"/>
    <!-- Olhos atentos com piscada sutil -->
    <g class="daijiro-eye-blink">
      <rect x="10" y="10" width="3" height="3" fill="${LIGHT}"/>
      <rect x="19" y="10" width="3" height="3" fill="${LIGHT}"/>
      <rect x="11" y="11" width="2" height="2" fill="${DARK}"/>
      <rect x="19" y="11" width="2" height="2" fill="${DARK}"/>
      <rect x="11" y="11" width="1" height="1" fill="${MINT}"/>
      <rect x="19" y="11" width="1" height="1" fill="${MINT}"/>
    </g>
    <!-- Focinho e boquinha -->
    <rect x="15" y="14" width="2" height="1" fill="${PINK}"/>
    <rect x="14" y="16" width="4" height="1" fill="${MID}"/>
    <!-- Corpo sentado e peito branco -->
    <rect x="9" y="18" width="14" height="9" fill="${DARK}"/>
    <rect x="13" y="18" width="6" height="8" fill="${LIGHT}"/>
    <rect x="10" y="19" width="2" height="5" fill="${MID}"/>
    <!-- Patas e rabo -->
    <rect x="10" y="25" width="4" height="2" fill="${LIGHT}"/>
    <rect x="18" y="25" width="4" height="2" fill="${LIGHT}"/>
    <rect x="23" y="23" width="3" height="3" fill="${DARK}"/>
    <rect x="25" y="19" width="2" height="5" fill="${DARK}"/>
  `,

  paused: `
    <!-- Orelha esquerda alerta, direita levemente inclinada -->
    <rect x="8" y="5" width="3" height="3" fill="${DARK}"/>
    <rect x="21" y="6" width="4" height="2" fill="${DARK}"/>
    <rect x="9" y="6" width="1" height="2" fill="${PINK}"/>
    <rect x="22" y="7" width="2" height="1" fill="${PINK}"/>
    <!-- Cabeça -->
    <rect x="8" y="8" width="16" height="9" fill="${DARK}"/>
    <rect x="9" y="7" width="14" height="1" fill="${DARK}"/>
    <rect x="7" y="10" width="1" height="6" fill="${DARK}"/>
    <rect x="24" y="10" width="1" height="6" fill="${DARK}"/>
    <!-- Máscara branca -->
    <rect x="15" y="10" width="2" height="3" fill="${LIGHT}"/>
    <rect x="9" y="13" width="14" height="4" fill="${LIGHT}"/>
    <rect x="10" y="17" width="12" height="1" fill="${LIGHT}"/>
    <!-- Olhos olhando de lado esperando -->
    <rect x="10" y="10" width="3" height="2" fill="${LIGHT}"/>
    <rect x="19" y="10" width="3" height="2" fill="${LIGHT}"/>
    <rect x="12" y="10" width="1" height="2" fill="${DARK}"/>
    <rect x="21" y="10" width="1" height="2" fill="${DARK}"/>
    <rect x="15" y="14" width="2" height="1" fill="${PINK}"/>
    <rect x="15" y="16" width="3" height="1" fill="${MID}"/>
    <!-- Corpo sentado -->
    <rect x="9" y="18" width="14" height="9" fill="${DARK}"/>
    <rect x="13" y="18" width="6" height="8" fill="${LIGHT}"/>
    <rect x="10" y="25" width="4" height="2" fill="${LIGHT}"/>
    <rect x="18" y="25" width="4" height="2" fill="${LIGHT}"/>
    <rect x="23" y="24" width="4" height="2" fill="${DARK}"/>
    <rect x="26" y="22" width="2" height="3" fill="${DARK}"/>
  `,

  break: `
    <!-- Vapor tranquilo da xícara -->
    <rect x="24" y="13" width="1" height="2" fill="${MINT}"/>
    <rect x="25" y="15" width="1" height="2" fill="${MINT}"/>
    <rect x="27" y="14" width="1" height="2" fill="${MINT}"/>
    <!-- Orelhas -->
    <rect x="6" y="6" width="3" height="3" fill="${DARK}"/>
    <rect x="17" y="6" width="3" height="3" fill="${DARK}"/>
    <rect x="7" y="7" width="1" height="2" fill="${PINK}"/>
    <rect x="18" y="7" width="1" height="2" fill="${PINK}"/>
    <!-- Cabeça relaxada -->
    <rect x="6" y="9" width="14" height="8" fill="${DARK}"/>
    <rect x="7" y="8" width="12" height="1" fill="${DARK}"/>
    <rect x="5" y="11" width="1" height="5" fill="${DARK}"/>
    <rect x="20" y="11" width="1" height="5" fill="${DARK}"/>
    <rect x="12" y="11" width="2" height="2" fill="${LIGHT}"/>
    <rect x="7" y="13" width="12" height="4" fill="${LIGHT}"/>
    <!-- Olhinhos tranquilos semicerrados -->
    <rect x="8" y="11" width="3" height="1" fill="${LIGHT}"/>
    <rect x="15" y="11" width="3" height="1" fill="${LIGHT}"/>
    <rect x="8" y="12" width="3" height="1" fill="${MID}"/>
    <rect x="15" y="12" width="3" height="1" fill="${MID}"/>
    <rect x="12" y="14" width="2" height="1" fill="${PINK}"/>
    <rect x="11" y="16" width="4" height="1" fill="${MID}"/>
    <!-- Corpo sentado -->
    <rect x="7" y="17" width="12" height="10" fill="${DARK}"/>
    <rect x="10" y="18" width="6" height="8" fill="${LIGHT}"/>
    <rect x="8" y="25" width="4" height="2" fill="${LIGHT}"/>
    <rect x="14" y="25" width="4" height="2" fill="${LIGHT}"/>
    <rect x="4" y="23" width="3" height="3" fill="${DARK}"/>
    <!-- Xícara pixelada ao lado -->
    <rect x="22" y="19" width="6" height="7" fill="${MINT}"/>
    <rect x="23" y="20" width="4" height="5" fill="${MID}"/>
    <rect x="28" y="21" width="2" height="3" fill="${MINT}"/>
    <rect x="23" y="19" width="4" height="1" fill="${LIGHT}"/>
  `,

  happy: `
    <!-- Coração 8-bit acima da cabeça -->
    <rect x="13" y="2" width="2" height="2" fill="${PINK}"/>
    <rect x="17" y="2" width="2" height="2" fill="${PINK}"/>
    <rect x="12" y="3" width="8" height="2" fill="${PINK}"/>
    <rect x="13" y="5" width="6" height="1" fill="${PINK}"/>
    <rect x="15" y="6" width="2" height="1" fill="${PINK}"/>
    <!-- Orelhas animadas -->
    <rect x="8" y="6" width="3" height="3" fill="${DARK}"/>
    <rect x="21" y="6" width="3" height="3" fill="${DARK}"/>
    <rect x="9" y="7" width="1" height="2" fill="${PINK}"/>
    <rect x="22" y="7" width="1" height="2" fill="${PINK}"/>
    <!-- Cabeça frajola -->
    <rect x="8" y="9" width="16" height="8" fill="${DARK}"/>
    <rect x="9" y="8" width="14" height="1" fill="${DARK}"/>
    <rect x="7" y="11" width="1" height="5" fill="${DARK}"/>
    <rect x="24" y="11" width="1" height="5" fill="${DARK}"/>
    <!-- Máscara branca -->
    <rect x="15" y="11" width="2" height="2" fill="${LIGHT}"/>
    <rect x="9" y="13" width="14" height="4" fill="${LIGHT}"/>
    <rect x="10" y="17" width="12" height="1" fill="${LIGHT}"/>
    <!-- Olhos felizes (^ ^) + bochechas rosadas -->
    <rect x="11" y="11" width="1" height="1" fill="${LIGHT}"/>
    <rect x="10" y="12" width="1" height="1" fill="${LIGHT}"/>
    <rect x="12" y="12" width="1" height="1" fill="${LIGHT}"/>
    <rect x="20" y="11" width="1" height="1" fill="${LIGHT}"/>
    <rect x="19" y="12" width="1" height="1" fill="${LIGHT}"/>
    <rect x="21" y="12" width="1" height="1" fill="${LIGHT}"/>
    <rect x="9" y="14" width="2" height="1" fill="${PINK}"/>
    <rect x="21" y="14" width="2" height="1" fill="${PINK}"/>
    <!-- Nariz + sorrisinho -->
    <rect x="15" y="14" width="2" height="1" fill="${PINK}"/>
    <rect x="14" y="15" width="1" height="1" fill="${MID}"/>
    <rect x="17" y="15" width="1" height="1" fill="${MID}"/>
    <rect x="15" y="16" width="2" height="1" fill="${MID}"/>
    <!-- Corpo alegre -->
    <rect x="9" y="18" width="14" height="9" fill="${DARK}"/>
    <rect x="13" y="18" width="6" height="8" fill="${LIGHT}"/>
    <rect x="10" y="25" width="4" height="2" fill="${LIGHT}"/>
    <rect x="18" y="25" width="4" height="2" fill="${LIGHT}"/>
    <rect x="23" y="21" width="3" height="4" fill="${DARK}"/>
    <rect x="25" y="17" width="2" height="5" fill="${DARK}"/>
  `,
};

export function renderDaijiroSpriteSvg(pose: DaijiroPose): string {
  const inner = SPRITE_MAP[pose] ?? SPRITE_MAP.sleeping;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" shape-rendering="crispEdges" class="daijiro-sprite daijiro-pose-${pose}" aria-hidden="true">${inner}</svg>`;
}
