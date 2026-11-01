// Before editing, read CLAUDE.md at the repo root, especially "Client".
// Initial panel positions are conservative enough for a five-player table.
export const CLOUD_MIN_WIDTH = 1100;
export const HAND_MIN_WIDTH = 900;

export function defaultLayout(width, height) {
  const cloudsRight = width >= CLOUD_MIN_WIDTH && height >= 690;
  const handLeft = width >= (cloudsRight ? 1500 : HAND_MIN_WIDTH) && height >= 580;
  return { cloudsRight, handLeft };
}

const key = (panel) => `birdcard-layout-${panel}`;

export function panelPosition(panel, fallback) {
  try {
    const saved = sessionStorage.getItem(key(panel));
    return saved === null ? fallback : saved === "true";
  } catch {
    return fallback;
  }
}

export function setPanelPosition(panel, value) {
  try { sessionStorage.setItem(key(panel), String(value)); } catch { /* Storage may be disabled in an iframe. */ }
}
