// Before editing, read CLAUDE.md at the repo root, especially "Rules engine".
// Bots must make legal, private-information-safe choices through complete games.
import test from "node:test";
import assert from "node:assert/strict";
import { start, move } from "./game.mjs";
import { chooseBotAction } from "./bot.mjs";
import * as Rooms from "./rooms.mjs";
import { SPECIES } from "./public/species.js";

function tactics() {
  const game = start([{ id: "bot", name: "Jade Wren", bot: true }, { id: "rival", name: "Coral Lark" }]);
  game.turn = 0;
  game.rows = [["duck-1", "robin-4", "magpie-1"], ["owl-1", "robin-5", "magpie-2"], ["toucan-1"], ["parrot-1"]];
  game.players[0].hand = ["robin-1", "toucan-7"];
  return game;
}

test("bots take a smaller capture if it sets up a winning flock this turn", () => {
  const game = tactics();
  const [bot] = game.players;
  bot.collection = SPECIES.filter(s => !["owl", "flamingo"].includes(s.id)).map(s => `${s.id}-2`);
  bot.hand = ["robin-1", "owl-8", "owl-9"];
  game.rows[0].unshift("duck-2", "duck-3", "duck-4", "duck-5", "duck-6");
  const lay = chooseBotAction(game, "bot", () => 0);
  assert.deepEqual(lay, { type: "lay", bird: "robin", row: 1, side: "left" });
  const after = move(game, "bot", lay);
  const flock = chooseBotAction(after, "bot", () => 0);
  assert.deepEqual(flock, { type: "flock", bird: "owl" });
  assert.deepEqual(move(after, "bot", flock).winners, ["bot"]);
});

test("bots favor denying a winning species only when a rival is close to winning", () => {
  const game = tactics();
  const rival = game.players[1];
  const duck = { type: "lay", bird: "robin", row: 0, side: "left" };
  const owl = { ...duck, row: 1 };
  assert.deepEqual(chooseBotAction(game, "bot", () => 0), duck);
  rival.collection = SPECIES.filter(s => !["owl", "flamingo"].includes(s.id)).map(s => `${s.id}-2`);
  assert.deepEqual(chooseBotAction(game, "bot", () => 0), owl);
  const hidden = structuredClone(game);
  hidden.players[1].hand = hidden.players[1].hand.map((_, i) => `flamingo-${i + 1}`);
  hidden.deck.reverse();
  assert.deepEqual(chooseBotAction(hidden, "bot", () => 0), owl);
});

test("bots recognize a large flock that completes the second trio", () => {
  const game = tactics();
  const [bot] = game.players;
  game.phase = "flock";
  bot.collection = ["duck-1", "duck-2", "duck-3", "owl-10"];
  bot.hand = ["flamingo-1", "flamingo-2", "flamingo-3", "owl-1", "owl-2", "owl-3", "owl-4"];
  const action = chooseBotAction(game, "bot", () => 1);
  assert.deepEqual(action, { type: "flock", bird: "owl" });
  assert.equal(move(game, "bot", action).endReason, "pairs");
});

test("bots sometimes spend a near-winning flock when the two choices are close", () => {
  const game = tactics();
  game.players[0].hand = ["owl-6", "owl-7", "magpie-8"];
  game.players[0].collection = SPECIES.filter(s => !["owl", "flamingo"].includes(s.id)).map(s => `${s.id}-3`);
  game.rows = [["duck-1", "owl-1", "robin-2"], ["duck-2"], ["toucan-1"], ["parrot-1"]];
  assert.equal(chooseBotAction(game, "bot", () => 0).bird, "owl");
  assert.equal(chooseBotAction(game, "bot", () => .99).bird, "magpie");
  game.rows[0].unshift("duck-3", "duck-4", "duck-5");
  assert.equal(chooseBotAction(game, "bot", () => .99).bird, "owl");
});

test("an empty-handed bot can skip drawing to remove a rival's large hand", () => {
  const game = tactics();
  game.phase = "draw";
  game.players[0].hand = [];
  game.players[1].hand = Array.from({ length: 10 }, (_, i) => `duck-${i + 1}`);
  assert.deepEqual(chooseBotAction(game, "bot", () => 0), { type: "draw", take: false });
  game.players[1].hand = ["duck-1"];
  assert.deepEqual(chooseBotAction(game, "bot", () => 0), { type: "draw", take: true });
});

test("bots use only their visible state and can finish a game without a browser", () => {
  let game = start([{ id: "bot-a", name: "Jade Wren", bot: true }, { id: "bot-b", name: "Coral Lark", bot: true }]);
  const rng = () => 0.5;
  for (let steps = 0; steps < 2500 && game.phase !== "over"; steps++) {
    const id = game.players[game.turn].id;
    const action = chooseBotAction(game, id, rng);
    assert.ok(action, `missing action in ${game.phase}`);
    if (steps === 0) {
      const hidden = structuredClone(game);
      hidden.deck.reverse();
      hidden.players.find((p) => p.id !== id).hand.reverse();
      assert.deepEqual(chooseBotAction(hidden, id, rng), action);
    }
    game = move(game, id, action);
  }
  assert.equal(game.phase, "over");
  assert.ok(game.winners.length);
});

test("equally useful legal lays vary with a controlled random source", () => {
  const game = start([{ id: "bot", name: "Jade Wren", bot: true }]);
  game.players[0].hand = ["flamingo-1"];
  game.rows = Array.from({ length: 4 }, (_, i) => [`duck-${i + 1}`]);
  const first = chooseBotAction(game, "bot", () => 0);
  let calls = 0;
  const another = chooseBotAction(game, "bot", () => ++calls === 8 ? 1 : 0);
  assert.equal(first.type, "lay");
  assert.equal(another.type, "lay");
  assert.notDeepEqual(first, another);
});

test("a bot with no cards advances a round instead of stalling", () => {
  const game = start([{ id: "bot", name: "Jade Wren", bot: true }]);
  game.players[0].hand = [];
  const action = chooseBotAction(game, "bot", () => 0);
  assert.deepEqual(action, { type: "pass" });
  assert.notEqual(move(game, "bot", action).seq, game.seq);
});

test("bot seats are host-controlled, retain identity in rematches, and never become host", () => {
  let room = Rooms.createRoom("TEST", { id: "human", name: "Human" });
  assert.throws(() => Rooms.addBot(room, "other", { id: "bot-1", name: "Jade Wren", bot: true }), /host/);
  room = Rooms.addBot(room, "human", { id: "bot-1", name: "Jade Wren", bot: true });
  assert.equal(room.players[1].bot, true);
  assert.throws(() => Rooms.join(room, { id: "bot-fake", name: "Fake", bot: true }), /host/);
  const game = Rooms.start(room, "human");
  assert.equal(game.game.players[1].bot, true);
  assert.throws(() => Rooms.removeBot(game, "human", "bot-1"), /before/);
  const finished = { ...game, game: { ...game.game, phase: "over" } };
  assert.equal(Rooms.start(finished, "human").players[1].bot, true);
  assert.equal(Rooms.leave(game, "human").room, null, "the last human leaving closes a bot-only room");
  room = Rooms.removeBot(room, "human", "bot-1");
  assert.equal(room.players.length, 1);
  for (let i = 0; i < 4; i++) room = Rooms.addBot(room, "human", { id: `bot-${i}`, name: `Bot ${i}`, bot: true });
  assert.throws(() => Rooms.addBot(room, "human", { id: "extra", name: "Extra", bot: true }), /full/);
});
