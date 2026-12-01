import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { getLheaOldTrainerTraits } from "../rom/dspre_export.js";

const scope = { exports: {} };
for (const file of ["platinumkaizo.js", "platinumkaizo_searchindex.js", "platinumkaizo_customdesc.js"]) {
  vm.runInNewContext(fs.readFileSync(new URL(`../data/overrides/${file}`, import.meta.url), "utf8"), scope);
}

test("the older LHEA trainer patch uses the final PID for gender and ability", () => {
  // Jolteon (285:2) keeps an odd PID selector from a preceding slot.
  assert.deepEqual(getLheaOldTrainerTraits({
    pid: 15408157, speciesGenderRatio: 127, firstAbility: 9, secondAbility: 24,
  }), { gender: "F", ability: 24 });
  // Cresselia (409:5) requests ability 2 but has only one defined ability.
  assert.deepEqual(getLheaOldTrainerTraits({
    pid: 15869929, speciesGenderRatio: 254, firstAbility: 26, secondAbility: 0,
  }), { gender: "F", ability: 26 });
});

test("Pumpkin Patch is a named encounter location and Pumpkin move data is present", () => {
  const { encs, items, moves, poks } = scope.overrides;
  const { BattleSearchIndex, BattleSearchIndexOffset } = scope.exports;
  assert.equal(moves["Pay Day"].bp, 70);
  assert.equal(moves["Pay Day"].acc, 0);
  assert.equal(moves.Selfdestruct.pp, 1);
  assert.equal(moves["Triple Kick"].bp, 20);
  assert.equal(moves["Rock Wrecker"].bp, 20);
  assert.equal(moves.Sketch.prio, -1);
  assert.match(scope.customOverrides.moveDescs.sketch, /moves and Ability/);
  assert.ok(items.reapercloth.ground_locations.includes("turnbackcave"));
  assert.equal(poks.CHARMANDER.bs.sp, 65);
  assert.equal(encs.thepumpkinpatch.locationNameId, 126);
  assert.equal(encs.thepumpkinpatch.grass.encs[0].s, "SMEARGLE");
  for (const key of ["unknown186", "unknown202", "unknown203"]) assert.equal(encs[key], undefined);
  assert.equal(BattleSearchIndex.length, BattleSearchIndexOffset.length);
  assert.ok(BattleSearchIndex.some(([id, kind, ref]) => id === "thepumpkinpatch" && kind === "location" && ref === undefined));
});
