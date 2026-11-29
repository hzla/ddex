import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { toID } from "../rom/gen3-export/lib/ddex-search-index.mjs";

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const scope = { exports: {} };
for (const suffix of ["", "_searchindex"]) {
  vm.runInNewContext(read(`data/overrides/wishywashywhite2redux${suffix}.js`), scope);
}
const { overrides: data, exports: search } = JSON.parse(JSON.stringify(scope));

test("Redux exports the updated learnsets, wild items, and move effects", () => {
  assert.equal(Object.keys(data.poks).length, 707);
  assert.equal(Object.keys(data.moves).length, 559);
  assert.ok(data.poks.Bulbasaur.learnset_info.tutors.includes("Grass Pledge"));
  assert.deepEqual(data.poks.Chinchou.items, ["None", "Deep Sea Scale", "None"]);
  assert.deepEqual(data.poks.Carvanha.items, ["None", "Deep Sea Tooth", "None"]);
  assert.equal(data.moves["Karate Chop"].critRatio, 2);
  assert.deepEqual(data.moves["Take Down"].recoil, [1, 4]);
  assert.deepEqual(data.moves.Absorb.drain, [1, 2]);
  assert.deepEqual(data.moves.Recover.heal, [1, 2]);
  assert.match(data.moves.Recover.desc, /restores its own HP/);
});

test("Redux tutor moves are loaded by the Dex and remain searchable", () => {
  const source = read("js/overrides.js");
  const runtime = {
    BattlePokedex: {}, BattleLearnsets: {}, BattleMovedex: {},
    unrecognizedPoks: {}, truncatedSpeciesNames: {},
  };
  vm.runInNewContext(source.slice(source.indexOf("function copyOptionalMoveOverrideFields("),
    source.indexOf("function checkAndLoadScript(")), runtime);
  runtime.overrideMoveData(data.moves);
  runtime.overrideMonData(data.poks);
  assert.deepEqual(Array.from(runtime.BattleLearnsets.bulbasaur.learnset.grasspledge), ["T"]);
  assert.deepEqual(runtime.BattleMovedex.recover.heal, [1, 2]);
  const entries = new Set(search.BattleSearchIndex.map(([id, kind]) => `${kind}:${id}`));
  for (const [species, mon] of Object.entries(data.poks)) {
    assert.ok(entries.has(`pokemon:${toID(species)}`), species);
    for (const move of mon.learnset_info.tutors) {
      const id = toID(move);
      assert.ok(runtime.BattleMovedex[id], `${species}: ${move}`);
      assert.ok(entries.has(`move:${id}`), move);
    }
  }
});
