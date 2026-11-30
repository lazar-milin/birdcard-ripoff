// Before editing, read CLAUDE.md at the repo root, especially "Client".
const BIRD = [
  "................", ".........bbb....", "........bwwwb...", "........bwbbbg..",
  ".......bwwwwggg.", "......bwwwwgb...", "bbbbbgbwwggb....", ".bggggggggwb....",
  "..bbgggwwwwb....", "....bggwwwb.....", ".....bbbbb......",
];
const PALETTE = { b: "#346d9c", w: "#fff1bf", g: "#b9733b" };

function sprite(facing) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 16;
  const ctx = canvas.getContext("2d");
  BIRD.forEach((row, y) => [...row].forEach((pixel, x) => {
    if (pixel === ".") return;
    ctx.fillStyle = PALETTE[pixel];
    ctx.fillRect(facing === 1 ? x : 15 - x, y, 1, 1);
  }));
  return canvas;
}

function cloud(id) {
  return document.querySelector(`#app .game-scoreboard [data-player="${CSS.escape(id)}"]`);
}

async function fly({ from, to }) {
  const source = cloud(from);
  const target = cloud(to);
  if (!source || !target) return;
  const a = source.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const stacked = a.bottom <= b.top || b.bottom <= a.top;
  const facing = stacked || b.left >= a.left ? 1 : -1;
  const start = { x: a.left + (stacked ? 24 : a.width / 2), y: a.top + 18 };
  const impact = { x: facing === 1 ? b.left + 24 : b.right - 24, y: b.top + 48 };
  const dx = impact.x - start.x;
  const dy = impact.y - start.y;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const effects = [];

  function effect(className, x, y) {
    const el = document.createElement("div");
    el.className = className;
    el.style.left = x + "px";
    el.style.top = y + "px";
    el.setAttribute("aria-hidden", "true");
    document.body.append(el);
    effects.push(el);
    return el;
  }

  function pose(x, y, angle, scale = 1) {
    return `translate(${x}px,${y}px) rotate(${angle * facing}deg) scale(${scale})`;
  }

  try {
    if (!reduced) {
      const bird = effect("bonk-bird", start.x - 18, start.y - 18);
      const bendX = stacked ? Math.min(a.left, b.left) - start.x - 22 : dx * .54;
      const bendY = stacked ? dy * .53 : dy * .54 - 44;
      bird.append(sprite(facing));
      await bird.animate([
        { transform: pose(0, 0, -18) },
        { transform: pose(bendX, bendY, 0), offset: .54 },
        { transform: pose(dx, dy, 22) },
      ], { duration: 480, fill: "forwards", easing: "ease-in-out" }).finished;
      if (!target.isConnected) return;

      target.animate([
        { translate: "0" }, { translate: `${8 * facing}px -2px` },
        { translate: `${-4 * facing}px 1px` }, { translate: "0" },
      ], 310);
      const puff = effect("bonk-puff", impact.x - 10, impact.y - 11);
      puff.animate([
        { transform: "scale(.6)", opacity: 1 },
        { transform: `translate(${-23 * facing}px,-34px) scale(1.3)`, opacity: 0 },
      ], { duration: 520, fill: "forwards" });
      bird.animate([
        { transform: pose(dx, dy, 22) },
        { transform: pose(dx - 64 * facing, dy - 53, -28, .7), opacity: 0 },
      ], { duration: 460, fill: "forwards", easing: "ease-out" });
    }
    const flash = effect("bonk-flash", Math.max(0, Math.min(impact.x + 14, innerWidth - 64)), impact.y - 26);
    flash.textContent = "BONK!!!";
    await flash.animate([
      { opacity: 0 }, { opacity: 1, offset: .1 }, { opacity: 1, offset: .45 }, { opacity: 0 },
    ], 720).finished;
  } finally {
    effects.forEach((el) => el.remove());
  }
}

export function playBonks(previous, room) {
  if (document.hidden || !room?.game || previous?.code !== room.code || previous.game?.id !== room.game.id) return;
  const last = previous.bonks?.at(-1)?.id ?? 0;
  for (const bonk of room.bonks ?? []) {
    if (bonk.id > last) fly(bonk).catch(() => {});
  }
}
