// Before editing, read CLAUDE.md at the repo root, especially "Rules engine".
// Bot decisions use the same redacted view a player receives, never the deck or other hands.
import { counts, view } from "./game.mjs";
import { SPECIES, speciesOf } from "./public/species.js";

const count = (cards, bird) => cards.filter((card) => speciesOf(card) === bird).length;
function pick(options, rng) {
  const winning = options.filter(option => option.wins);
  const candidates = winning.length ? winning : options;
  return candidates.reduce((best, option) => {
    const score = option.score + rng() * 2.5;
    return score > best.score ? { action: option.action, score } : best;
  }, { score: -Infinity }).action;
}

function pickLay(options, rng) {
  if (options.some(option => option.wins)) return pick(options, rng);
  const spending = options.filter(option => option.spendsNearWin);
  const keeping = options.filter(option => !option.spendsNearWin);
  if (!spending.length || !keeping.length) return pick(options, rng);

  const bestScore = group => Math.max(...group.map(option => option.score));
  const gap = bestScore(spending) - bestScore(keeping);
  // These are heuristic scores. Only mix the two plans when their best moves are close.
  const closeMargin = 2;
  if (Math.abs(gap) > closeMargin) return pick(gap > 0 ? spending : keeping, rng);
  const spendChance = .5 + .25 * gap / closeMargin;
  return pick(rng() < spendChance ? spending : keeping, rng);
}

function collectionState(cards) {
  const birds = counts(cards);
  const totals = Object.values(birds);
  return { birds, species: totals.filter(n => n > 0).length, trios: totals.filter(n => n >= 3).length };
}

function flockValue(collection, bird, available, style) {
  const have = collection.birds[bird.id];
  const keep = available >= bird.big ? 2 : 1;
  const addsSpecies = have === 0;
  const addsTrio = have < 3 && have + keep >= 3;
  const wins = (addsSpecies && collection.species === 6) || (addsTrio && collection.trios === 1);
  const score = have >= 3 ? 0
    : keep * 2 + (addsSpecies ? 3 * style.variety : 0)
      + (addsTrio ? 5 * style.trios : have + keep === 2 ? style.trios : 0);
  return { score, wins };
}

const STYLES = [
  { variety: 1.18, trios: .94, defense: .94 },
  { variety: .94, trios: 1.18, defense: .94 },
  { variety: .98, trios: .98, defense: 1.18 },
];

function personality(id) {
  let hash = 0;
  for (const letter of id) hash = (Math.imul(hash, 31) + letter.codePointAt(0)) >>> 0;
  return STYLES[hash % STYLES.length];
}

function knownHands(events) {
  const hands = new Map();
  for (const event of events) {
    if (event.type === "start" || event.type === "round") hands.clear();
    if (event.type === "kick" || event.type === "spectate") hands.delete(event.player);
    if (event.type === "capture") {
      const hand = hands.get(event.player) ?? new Set();
      for (const card of event.cards) hand.add(card);
      hands.set(event.player, hand);
    }
    if (event.type === "lay" || event.type === "flock") {
      const hand = hands.get(event.player);
      if (hand) for (const card of hand) if (speciesOf(card) === event.species) hand.delete(card);
    }
  }
  return hands;
}

function winningThreshold(collection, bird) {
  const have = collection.birds[bird.id];
  if ((collection.species === 6 && have === 0) || (collection.trios === 1 && have === 2)) return bird.small;
  if (collection.trios === 1 && have === 1) return bird.big;
  return Infinity;
}

function threatWeights(visible, memory) {
  const weights = new Map();
  for (let distance = 1; distance < visible.players.length; distance++) {
    const rival = visible.players[(visible.turn + distance) % visible.players.length];
    const collection = collectionState(rival.collection);
    const opportunity = Math.min(1, rival.handCount / 5) / distance;
    for (const bird of SPECIES) {
      const threshold = winningThreshold(collection, bird);
      if (!Number.isFinite(threshold)) continue;
      const known = count([...(memory.get(rival.id) ?? [])], bird.id);
      const threat = (threshold === bird.small ? 4 : 2) + (known === threshold - 1 ? 2 : 0);
      if (threat) weights.set(bird.id, Math.max(weights.get(bird.id) ?? 0, threat * opportunity));
    }
  }
  return weights;
}

function wireRisk(wire, rival) {
  if (!rival) return 0;
  const { collection, known, unknown } = rival;
  let risk = 0;
  for (const ordered of [wire, [...wire].reverse()]) {
    const prefix = new Map();
    const seen = new Set();
    for (const card of ordered) {
      const anchor = speciesOf(card);
      if (!seen.has(anchor) && (unknown || known[anchor])) {
        const chance = known[anchor] ? 1 : .3;
        for (const [id, amount] of prefix) {
          const needed = collection.get(id) - known[id];
          if (needed <= 0) continue;
          // Unknown cards can help fill a gap, but count them less than evidence on the table.
          if (amount >= needed) risk = Math.max(risk, chance * 5);
          else if (amount + unknown >= needed) risk = Math.max(risk, chance * amount / needed * 2);
        }
      }
      seen.add(anchor);
      if (collection.has(anchor)) prefix.set(anchor, (prefix.get(anchor) ?? 0) + 1);
    }
  }
  return risk;
}

function nextRival(visible, memory) {
  if (visible.players.length < 2) return null;
  const player = visible.players[(visible.turn + 1) % visible.players.length];
  const state = collectionState(player.collection);
  const collection = new Map();
  for (const bird of SPECIES) {
    const threshold = winningThreshold(state, bird);
    if (Number.isFinite(threshold)) collection.set(bird.id, threshold);
  }
  if (!collection.size || !player.handCount) return null;
  const cards = [...(memory.get(player.id) ?? [])];
  return { collection, known: counts(cards), unknown: Math.max(0, player.handCount - cards.length) };
}

function shouldDraw(visible, actor, memory) {
  if (actor.hand.length || visible.players.length === 1) return true;
  const rivals = visible.players.filter(player => player.id !== actor.id);
  const available = visible.deckCount + visible.discardCount + rivals.reduce((sum, rival) => sum + rival.handCount, 0);
  if (available < 8 * visible.players.length)
    return rivals.some(rival => rival.collection.length >= actor.collection.length);
  return !rivals.some(rival => {
    if (rival.handCount >= 10) return true;
    const cards = [...(memory.get(rival.id) ?? [])];
    const collection = collectionState(rival.collection);
    return SPECIES.some(bird => count(cards, bird.id) >= winningThreshold(collection, bird));
  });
}

export function chooseBotAction(game, id, rng = Math.random) {
  const visible = view(game, id);
  const actor = visible.players[visible.turn];
  if (actor?.id !== id || visible.phase === "over") return null;
  const hand = actor.hand;
  const style = personality(id);
  const memory = visible.phase === "flock" ? null : knownHands(visible.events);
  if (visible.phase === "draw") return { type: "draw", take: shouldDraw(visible, actor, memory) };
  const collection = collectionState(actor.collection);
  if (visible.phase === "flock") {
    const options = [{ action: { type: "pass" }, score: 2.5 }];
    for (const bird of SPECIES) {
      const available = count(hand, bird.id);
      if (available >= bird.small)
        options.push({ action: { type: "flock", bird: bird.id }, ...flockValue(collection, bird, available, style) });
    }
    return pick(options, rng);
  }
  const threats = threatWeights(visible, memory);
  const rival = nextRival(visible, memory);
  const previousRisk = visible.rows.map(wire => wireRisk(wire, rival));
  const handCounts = counts(hand);
  const options = [];
  for (const bird of SPECIES) {
    const laying = handCounts[bird.id];
    if (!laying) continue;
    const spendsNearWin = laying === winningThreshold(collection, bird) - 1;
    const preserve = spendsNearWin ? 3
      : collection.birds[bird.id] === 0 && laying === bird.small - 1 ? 1.5 : 0;
    for (let row = 0; row < visible.rows.length; row++) for (const side of ["left", "right"]) {
      const wire = side === "left" ? visible.rows[row] : [...visible.rows[row]].reverse();
      const match = wire.findIndex((card) => speciesOf(card) === bird.id);
      const captured = match > 0 ? wire.slice(0, match) : [];
      const result = [...hand.filter((card) => speciesOf(card) !== bird.id), ...captured];
      const resultCounts = counts(result);
      const ready = SPECIES.filter(s => resultCounts[s.id] >= s.small)
        .map(s => flockValue(collection, s, resultCounts[s.id], style));
      const newSpecies = new Set(captured.map(speciesOf).filter(id => !handCounts[id])).size;
      const denied = captured.reduce((sum, card) => sum + (threats.get(speciesOf(card)) ?? 0), 0);
      const exposed = (threats.get(bird.id) ?? 0) * Math.min(laying, bird.small) * .6;
      const projected = [...hand.filter(card => speciesOf(card) === bird.id), ...wire.slice(captured.length)];
      const riskChange = wireRisk(projected, rival) - previousRisk[row];
      options.push({
        action: { type: "lay", bird: bird.id, row, side },
        wins: ready.some(flock => flock.wins),
        spendsNearWin,
        score: captured.length * 2.2 + Math.max(0, ...ready.map(flock => flock.score)) * .8
          + newSpecies * 1.3 + (captured.length ? 1 : 0) - (result.length === 0 ? 1 : 0)
          + (denied - exposed - riskChange) * style.defense - preserve,
      });
    }
  }
  return options.length ? pickLay(options, rng) : { type: "pass" };
}
