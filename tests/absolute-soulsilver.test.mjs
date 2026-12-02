import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const scope = { exports: {} };
for (const file of ["absolutesoulsilver.js", "absolutesoulsilver_searchindex.js"]) {
  vm.runInNewContext(fs.readFileSync(new URL(`../data/overrides/${file}`, import.meta.url), "utf8"), scope);
}

test("Absolute SoulSilver exposes its replacements under the correct English names", () => {
  const { moves } = scope.overrides;
  for (const [from, to, id, type, power, accuracy] of [
    ["Horn Attack", "Drill Run", 30, "Ground", 80, 100],
    ["Wrap", "Coil", 35, "Poison", 0, 0],
    ["Water Gun", "Scald", 55, "Water", 80, 100],
    ["Spark", "Wild Charge", 209, "Electric", 90, 100],
    ["Twister", "Hurricane", 239, "Flying", 120, 80],
    ["Charge", "Volt Switch", 268, "Electric", 70, 100],
    ["Metal Sound", "Boomburst", 319, "Normal", 140, 100],
  ]) {
    assert.equal(moves[from], undefined);
    assert.deepEqual([moves[to].num + 1, moves[to].t, moves[to].bp, moves[to].acc], [id, type, power, accuracy]);
  }
  assert.deepEqual(Array.from(moves.Clamp.multihit), [2, 5]);
  assert.equal(moves.Boomburst.target, "allAdjacentFoes");
  assert.equal(moves.Scald.e_chance, 30);
  assert.equal(moves["Rock Wrecker"].e_chance, 30);
});

test("Absolute SoulSilver supplies English species, encounters, and search results", () => {
  const { poks, encs } = scope.overrides;
  assert.doesNotMatch(JSON.stringify(scope.overrides), /[\u3040-\u30ff\u3400-\u9fff]/u);
  assert.equal(poks.Bulbasaur.abs[0], "Chlorophyll");
  assert.equal(poks.Pikachu.bs.hp, 45);
  assert.equal(scope.overrides.type_chart.Poison.Water, 1.3);
  assert.equal(encs.route29.name, "Route 29");
  assert.equal(encs.route29.time_morning.encs.length, 12);
  const { BattleSearchIndex, BattleSearchIndexOffset } = scope.exports;
  assert.equal(BattleSearchIndex.length, BattleSearchIndexOffset.length);
  assert.ok(BattleSearchIndex.some(([id, kind, ref]) => id === "boomburst" && kind === "move" && ref === undefined));
  assert.ok(!BattleSearchIndex.some(([id, kind]) => kind === "move" && id === "watergun"));
  for (const row of BattleSearchIndex) {
    if (row.length > 2) assert.equal(BattleSearchIndex[row[2]]?.[1], row[1], row.join(" "));
  }
});
