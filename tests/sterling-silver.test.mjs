import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const scope = { exports: {} };
for (const file of ["sterlingsilver.js", "sterlingsilver_searchindex.js"]) {
  vm.runInNewContext(fs.readFileSync(new URL(`../data/overrides/${file}`, import.meta.url), "utf8"), scope);
}
const { poks, encs, moves, items } = JSON.parse(JSON.stringify(scope.overrides));
const { BattleSearchIndex, BattleSearchIndexOffset } = scope.exports;

test("Sterling Silver 1.1.8 preserves the ROM's repurposed species slots and updated data", () => {
  for (const [name, id] of [
    ["Typhlosn-S", 132], ["Torterra-S", 137], ["Drapion-S", 173], ["Weavile-S", 225],
    ["Dusknoir-S", 235], ["Lapras-S", 374], ["Armaldo-S", 440],
    ["Lapras-X", 492], ["Lapras-X - Sky", 502],
  ]) {
    assert.equal(poks[name].num, id, name);
  }
  assert.equal(poks.Beldum, undefined);
  assert.deepEqual(poks.Phanpy.evoParams, [35]);
  assert.equal(poks.Phanpy.abs[0], "Battle Armor");
  assert.deepEqual(poks.Slowpoke.learnset_info.learnset.filter(([lv]) => lv === 36), [[36, "Icy Wind"]]);
  assert.equal(moves.Captivate.pp, 3);
  assert.equal(moves.Charm.pp, 5);
  assert.equal(moves.Barrage.acc, 0);
});

test("Sterling Silver encounter updates are searchable without breaking alias targets", () => {
  assert.deepEqual(encs.darkcave.time_morning.encs[1], { s: "Natu", mn: 6 });
  assert.deepEqual(items.lifeorb.ground_locations, ["route46"]);
  assert.deepEqual(items.tm81.ground_locations, ["route45"]);
  assert.equal(BattleSearchIndex.length, BattleSearchIndexOffset.length);

  const primary = new Set(BattleSearchIndex.filter(row => row.length === 2).map(([id, kind]) => `${id}:${kind}`));
  for (const id of ["nidoranf", "nidoranm", "laprass", "laprasx", "laprasxsky"]) {
    assert.ok(primary.has(`${id}:pokemon`), id);
  }
  for (const id of ["burnedtowersection2", "darkcavesection2", "icepathsection2", "nationalparksection2"]) {
    assert.ok(primary.has(`${id}:location`), id);
  }
  for (const [id, kind, target] of BattleSearchIndex) {
    if (typeof target === "number" && target >= 0) {
      assert.equal(BattleSearchIndex[target]?.[1], kind, id);
      assert.equal(BattleSearchIndex[target]?.length, 2, id);
    }
  }
});
