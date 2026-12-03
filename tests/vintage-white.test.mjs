import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { toID } from "../rom/gen3-export/lib/ddex-search-index.mjs";

function loadDex(slug) {
  const scope = { exports: {} };
  for (const suffix of ["", "_searchindex"]) {
    vm.runInNewContext(readFileSync(new URL(`../data/overrides/${slug}${suffix}.js`, import.meta.url), "utf8"), scope);
  }
  return JSON.parse(JSON.stringify(scope));
}

const { overrides: original, exports: search } = loadDex("vintagewhite");
const { overrides: plus } = loadDex("vintagewhiteplus");

test("Vintage White v1.0.1 has its own species, learnsets, moves, and encounters", () => {
  assert.deepEqual(original.poks.Delibird.bs, { hp: 50, at: 100, df: 50, sa: 90, sd: 50, sp: 90 });
  assert.equal(plus.poks.Delibird.bs.hp, 110);
  assert.deepEqual(original.poks.Bulbasaur.learnset_info.learnset[0], [1, "Take Down"]);
  assert.deepEqual(plus.poks.Bulbasaur.learnset_info.learnset[0], [1, "Tackle"]);
  assert.equal(original.moves["Rapid Spin"].bp, 20);
  assert.equal(plus.moves["Rapid Spin"].bp, 50);
  assert.equal(original.encs.coldstorage.name, "Cold Storage");
  assert.deepEqual(original.encs.coldstorage.grass.encs[0], { s: "Swinub", mn: 37, mx: 42 });
});

test("Vintage White search covers the exported ROM tables", () => {
  const index = search.BattleSearchIndex;
  assert.equal(search.BattleSearchIndexOffset.length, index.length);
  const results = new Set(index.filter(row => row.length === 2).map(([id, type]) => `${type}:${id}`));
  for (const [section, type] of [["poks", "pokemon"], ["moves", "move"], ["abilities", "ability"], ["items", "item"], ["encs", "location"]]) {
    for (const [key, record] of Object.entries(original[section])) {
      if (type === "location" && key === "rates") continue;
      const id = type === "location" ? key : toID(record.name ?? key);
      if (id) assert.ok(results.has(`${type}:${id}`), `${type}: ${key}`);
    }
  }
});
