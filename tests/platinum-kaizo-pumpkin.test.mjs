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
  const { encs, moves, poks } = scope.overrides;
  const { BattleSearchIndex, BattleSearchIndexOffset } = scope.exports;
  assert.equal(moves["Pay Day"].bp, 70);
  assert.equal(moves["Pay Day"].acc, 0);
  assert.equal(moves.Selfdestruct.pp, 1);
  assert.equal(moves["Triple Kick"].bp, 20);
  assert.equal(moves["Rock Wrecker"].bp, 20);
  assert.equal(moves.Sketch.prio, -1);
  assert.match(scope.customOverrides.moveDescs.sketch, /moves and Ability/);
  assert.equal(poks.CHARMANDER.bs.sp, 65);
  assert.equal(encs.thepumpkinpatch.locationNameId, 126);
  assert.equal(encs.thepumpkinpatch.grass.encs[0].s, "SMEARGLE");
  for (const key of ["unknown186", "unknown202", "unknown203"]) assert.equal(encs[key], undefined);
  assert.equal(BattleSearchIndex.length, BattleSearchIndexOffset.length);
  assert.ok(BattleSearchIndex.some(([id, kind, ref]) => id === "thepumpkinpatch" && kind === "location" && ref === undefined));
});

test("Nightmare uses the pre-Pumpkin overrides and search index", () => {
  const nightmare = { exports: {} };
  for (const suffix of [".js", "_searchindex.js", "_customdesc.js"]) {
    const url = new URL(`../data/overrides/platinumkaizonightmare${suffix}`, import.meta.url);
    vm.runInNewContext(fs.readFileSync(url, "utf8"), nightmare);
  }
  assert.equal(nightmare.overrides.moves["Pay Day"].bp, 40);
  assert.equal(nightmare.overrides.moves["Pay Day"].acc, 100);
  assert.equal(nightmare.overrides.encs.thepumpkinpatch, undefined);
  const { BattleSearchIndex, BattleSearchIndexOffset } = nightmare.exports;
  assert.equal(BattleSearchIndex.length, BattleSearchIndexOffset.length);
  assert.ok(!BattleSearchIndex.some(([id]) => id === "thepumpkinpatch"));
  assert.ok(nightmare.customOverrides);
});

test("Pumpkin Patch 1.2.1 JAK7 updates level-up moves, Sketch text, and Oreburgh Gate 1F", () => {
  const { encs, moves, poks } = scope.overrides;
  const learns = (species, level, move) =>
    poks[species].learnset_info.learnset.some(([l, m]) => level === l && move === m);
  for (const [species, level, move] of [
    ["DEWGONG", 34, "Whirlpool"], ["FLAREON", 40, "Fire Spin"],
    ["QUAGSIRE", 37, "Sand Tomb"], ["MILTANK", 37, "Stomp"],
    ["PLUSLE", 38, "Discharge"], ["MINUN", 38, "Discharge"],
    ["MONFERNO", 80, "Mach Punch"], ["GLACEON", 1, "Gravity"],
  ]) assert.ok(learns(species, level, move), `${species}: ${move} at ${level}`);
  for (const [species, level, move] of [
    ["DEWGONG", 1, "Whirlpool"], ["VAPOREON", 57, "Roar"],
    ["PLUSLE", 42, "Discharge"], ["MINUN", 42, "Discharge"],
    ["MONFERNO", 99, "Mach Punch"], ["GLACEON", 1, "Ice Fang"],
  ]) assert.ok(!learns(species, level, move), `${species}: no ${move} at ${level}`);
  assert.ok(learns("VAPOREON", 8, "Roar"));
  const slots = encs.oreburghgate.grass.encs;
  assert.equal(slots[9].s, "SANDSHREW");
  assert.equal(slots[9].mn, 7);
  assert.equal(slots[11].s, "MACHOP");
  assert.equal(slots[11].mn, 7);
  assert.match(moves.Sketch.desc, /heavy weather/);
  assert.match(scope.customOverrides.moveDescs.sketch, /weather other than fog.*Gravity/);
});

test("Pumpkin item locations reflect the moved and removed pickups", () => {
  const { items } = scope.overrides;
  const { itemLocations } = scope.customOverrides;
  assert.deepEqual(Array.from(items.reapercloth.ground_locations), ["turnbackcave"]);
  assert.match(itemLocations.reapercloth, /exactly three rooms/);
  for (const key of ["rarebone", "stardust"]) {
    assert.ok(items[key].ground_locations.includes("turnbackcave"));
    assert.ok(!items[key].npcs?.some((npc) => npc.location === "turnbackcave"));
  }
  assert.ok(items.razorclaw.ground_locations.includes("galactichq"));
  assert.ok(!items.razorclaw.ground_locations.includes("turnbackcave"));
  assert.deepEqual(Array.from(items.razorfang.ground_locations), ["battlepark", "route225"]);
  assert.ok(!items.muscleband.ground_locations.includes("route217"));
  for (const key of ["dubiousdisc", "poweranklet"]) {
    assert.ok(!items[key].ground_locations?.includes("galactichq"));
  }
  for (const key of ["tm58", "tm69"]) {
    for (const field of ["ground_locations", "hidden_ground_locations", "marts", "npcs"]) {
      assert.equal(items[key][field], undefined);
    }
  }
});

test("Pumpkin item data includes verified gifts, prizes, and shops", () => {
  const { items } = scope.overrides;
  const { itemLocations } = scope.customOverrides;
  assert.ok(items.ragecandybar.ground_locations.includes("canalavecity"));
  assert.ok(items.ragecandybar.npcs.some(({ location }) => location === "jubilifetv"));
  assert.match(itemLocations.ragecandybar, /Harbor Inn, Friday 11:59PM, Jubilife TV Interview/);
  assert.match(itemLocations.ragecandybar, /Trainer ID dependent.*unlock a PC wallpaper/);
  assert.ok(items.pokeball.npcs.some(({ location }) => location === "twinleaftown"));
  assert.ok(items.lumberry.npcs.some(({ location }) => location === "palpark"));
  assert.ok(!items.burnheal.npcs?.some(({ location }) => location === "palpark"));
  assert.ok(items.shinystone.marts.includes("Veilstone Department Store vending machine"));
  assert.ok(items.repel.marts.includes("Sandgem Town (1 badge)"));
  assert.ok(items.netball.marts.includes("Oreburgh City"));
  assert.ok(items.repeatball.marts.includes("Canalave City"));
});

test("all Platinum Kaizo items, including RageCandyBar, are indexed and aliases still resolve", () => {
  const { BattleSearchIndex: index, BattleSearchIndexOffset: offsets } = scope.exports;
  const itemIds = new Set(index.filter((row) => row[1] === "item" && row.length === 2).map(([id]) => id));
  assert.equal(index.length, offsets.length);
  assert.ok(itemIds.has("ragecandybar"));
  for (const id of Object.keys(scope.overrides.items)) {
    if (id !== "none") assert.ok(itemIds.has(id), id);
  }
  for (const [i, row] of index.entries()) {
    if (i > 0) assert.ok(index[i - 1][0] <= row[0]);
    if (row.length === 2) continue;
    const target = index[row[2]];
    assert.equal(target?.[1], row[1]);
    assert.equal(target.length, 2);
  }
});
