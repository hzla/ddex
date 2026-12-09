import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { toID } from "../rom/gen3-export/lib/ddex-search-index.mjs";

const scope = {exports: {}};
for (const file of ["hardlove.js", "hardlove_searchindex.js"]) {
  vm.runInNewContext(readFileSync(new URL(`../data/overrides/${file}`, import.meta.url), "utf8"), scope);
}
const data = JSON.parse(JSON.stringify(scope.overrides));
const { BattleSearchIndex, BattleSearchIndexOffset } = scope.exports;

test("Hardlove follows the same beta species, moves and forms as the calculator", () => {
  assert.equal(data.sourceRevision, "dfccd29cee84d4c78e0a7abad4e1f3ab03fda021");
  assert.equal(data.poks.Bulbasaur.bs.hp, 45);
  assert.equal(data.moves.Slash.bp, 80);
  assert.equal(data.moves["Meteor Assault"].bp, 170);
  assert.equal(data.moves["Sunsteel Strike"].flags.contact, false);
  assert.equal(data.moves["Sleep Powder"].pp, 10);
  assert.equal(data.moves.Soak.acc, true);
  assert.deepEqual(data.poks["Linoone-Galar"].abs, ["Quick Feet", "Gluttony", "Quick Feet"]);
  assert(data.poks.Lopunny.learnset_info.learnset.some(([level, move]) => level === 31 && move === "Return"));
  assert.equal(data.poks["Farfetch’d-Galar"].baseSpecies, "Farfetch’d");
  assert(data.poks.Raichu.otherFormes.includes("Raichu-Mega-Y"));
  assert.equal(data.poks["Walking Wake"].name, "Walking Wake");
  assert.match(data.abilities.eelevate.desc, /Levitate/);
  assert.match(data.items.infinitecandy.desc, /never runs out/);
});

test("evolutions, wild slots, and learnsets reference exported names", () => {
  assert.deepEqual(data.poks.Bulbasaur.evos, ["Ivysaur"]);
  assert.deepEqual(data.poks.Bulbasaur.evoParams, [16]);
  assert.deepEqual(data.encs.newbarktown.gift.encs.map(slot => slot.s), ["Turtwig", "Litten", "Froakie"]);
  assert.equal(data.encs.route29.grass.encs.length, 12);
  assert(data.encs.route29.grass.encs.some(slot => slot.s === "Zigzagoon-Galar"));
  for (const mon of Object.values(data.poks)) {
    const info = mon.learnset_info;
    for (const move of [...info.learnset.map(([, name]) => name), ...info.tms, ...info.tutors, ...info.eggMoves]) {
      assert(data.moves[move], `${mon.name}: missing move ${move}`);
    }
    if (!mon.evos) continue;
    for (const field of ["evoMethods", "evoMethodIds", "evoParams", "evoLevels"]) {
      assert.equal(mon[field].length, mon.evos.length, `${mon.name}: ${field} length`);
    }
    for (const target of mon.evos) assert(data.poks[target], `${mon.name}: missing evolution ${target}`);
  }
  for (const [key, location] of Object.entries(data.encs)) {
    if (key === "rates") continue;
    for (const [method, section] of Object.entries(location)) {
      if (!section.encs) continue;
      assert.equal(section.encs.length, (section.rates || data.encs.rates[method]).length);
      for (const slot of section.encs) assert(data.poks[slot.s], `${location.name}: missing Pokemon ${slot.s}`);
    }
  }
});

test("the paired search index can resolve source-specific records", () => {
  assert.equal(BattleSearchIndex.length, BattleSearchIndexOffset.length);
  for (const [name, type] of [["Walking Wake", "pokemon"], ["Raichu-Mega-Y", "pokemon"], ["Meteor Assault", "move"],
    ["Infinite Candy", "item"], ["Eelevate", "ability"], ["New Bark Town", "location"]]) {
    assert(BattleSearchIndex.some(row => row[0] === toID(name) && row[1] === type && row.length === 2), name);
  }
});

test("Hardlove lists TMs and tutors from the ROM's compatibility tables", () => {
  const info = name => data.poks[name].learnset_info;
  assert(info("Venusaur").tms.includes("Seed Bomb"), "a level-up move in the ROM TM list is compatible");
  assert(!info("Venusaur").tms.includes("Terrain Pulse"), "a move outside the ROM TM list is not a TM");
  assert(!info("Enamorus").tms.includes("Explosion"), "the ROM builder does not accept the source typo");
  assert(info("Muk").tms.includes("Explosion"), "a valid entry survives");
  assert(!info("Ponyta-Galar").tutors.includes("Expanding Force"));
  assert(!info("Lokix").tutors.includes("Bug Bite"));
  assert(info("Urshifu-Rapid-Strike").tutors.includes("Whirlpool"));
  assert.deepEqual(info("Venusaur-Gmax").tms, [], "this form has no ROM compatibility row");
});
