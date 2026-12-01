import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { toID } from "../rom/gen3-export/lib/ddex-search-index.mjs";

const scope = { exports: {} };
for (const name of ["pokemonnull.js", "pokemonnull_searchindex.js"]) {
  vm.runInNewContext(fs.readFileSync(new URL(`../data/overrides/${name}`, import.meta.url), "utf8"), scope);
}
const { poks, moves, abilities, items, encs } = JSON.parse(JSON.stringify(scope.overrides));
const search = scope.exports.BattleSearchIndex;

test("Pokemon Null species, ability slots and learnsets reflect NullDex", () => {
  assert.equal(poks.Minior.bs.sp, 120);
  assert.equal(poks["Minior-Meteor"].bs.sp, 60);
  assert.deepEqual(poks.Basculin.abs, ["Reckless", "Adaptability", "Mold Breaker"]);
  assert.equal(poks.Greninja.specialAbility, "Battle Bond");
  assert.equal(poks.Bulbasaur.catchRate, 200);
  assert.equal(poks["Mewtwo-Mega-X"].tier, "unobtainable");
  assert.deepEqual(poks.Pikachu.items, ["Light Ball", "Light Ball", null]);
  assert.equal(poks["Raichu-Mega-X"].forme, "Mega-X");
  assert.equal(poks["Raichu-Mega-Y"].forme, "Mega-Y");
  const raichu = poks["Raichu-Mega-X"].learnset_info;
  assert.ok(raichu.learnset.some(([level, move]) => level === 1 && move === "Upper Hand"));
  assert.ok(raichu.tutorsBySource["Slateport Tutor"].includes("Brick Break"));
  assert.deepEqual(poks.Charizard.learnset_info.tutorsBySource["Other tutors"], ["Air Cutter"]);
  assert.deepEqual(poks.Doublade.evos, ["Aegislash"]);
  assert.equal(poks.Doublade.evoParams[0], "Dusk Stone");
  assert.ok(poks.Tyrogue.evoParams.includes("Level 20 (Atk > Def)"));
  for (const name of ["Meowstic-M-Mega", "Tatsugiri-Curly-Mega", "Tatsugiri-Droopy-Mega", "Tatsugiri-Stretchy-Mega"]) {
    assert.ok(poks[name].learnset_info.learnset.length, name);
    assert.ok(search.some(([key, type]) => key === toID(name) && type === "pokemon"));
  }
});

test("Pokemon Null moves and effects reflect NullDex rather than default Showdown", () => {
  assert.equal(moves["Supersonic"].acc, 80);
  assert.equal(moves["Wring Out"].bp, 120);
  assert.equal(moves["Defend Order"].prio, 0);
  assert.equal(moves["Water Shuriken"].cat, "Special");
  assert.equal(moves["Bouncy Bubble"].pp, 15);
  assert.deepEqual(moves["Bouncy Bubble"].drain, [1, 1]);
  assert.match(abilities.illuminate.desc, /Special Attack by one stage/);
  assert.match(items.figyberry.desc, /restores half/);
  assert.match(items.micleberry.desc, /1\.5/);
});

test("Pokemon Null encounter links remain stable and search points to the refreshed data", () => {
  assert.equal(encs.littleroottown0.name, "Littleroot Town");
  assert.equal(encs.icefallcave0.name, "Icicle Cave");
  assert.equal(encs.littleroottown0.old_rod, undefined);
  assert.equal(encs.littleroottown0.super_rod.encs.length, 6);
  assert.ok(encs.victoryroad1f.land.encs.some(({ s }) => s === "Aegislash"));
  assert.ok(encs.meteorfallsb1f1r.surf.encs.every(({ s }) => s === "Minior"));

  const searchRows = new Set(search.filter(row => row.length === 2).map(([key, type]) => `${key}:${type}`));
  assert.equal(search.length, scope.exports.BattleSearchIndexOffset.length);
  for (const row of search) if (row.length === 4) assert.equal(search[row[2]]?.[1], row[1]);
  for (const [key, location] of Object.entries(encs)) {
    if (key === "rates") continue;
    assert.ok(searchRows.has(`${key}:location`), key);
    for (const [method, table] of Object.entries(location)) {
      if (method === "name") continue;
      assert.equal(table.encs.length, encs.rates[method].length, `${key} ${method}`);
      for (const slot of table.encs) {
        assert.ok(poks[slot.s], `${key} ${slot.s}`);
        assert.ok(slot.mn <= slot.mx, `${key} ${slot.s} levels`);
      }
    }
  }
});
