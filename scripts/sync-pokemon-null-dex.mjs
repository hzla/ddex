import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import { battleAbilities, battleItems, battleMovedex, battleTypeChart } from "../rom/gen3-export/data/ddex-base.mjs";
import { buildDdexSearchIndex } from "../rom/gen3-export/lib/ddex-search-index.mjs";

const root = new URL("../data/overrides/", import.meta.url);
const overridePath = new URL("pokemonnull.js", root);
const searchPath = new URL("pokemonnull_searchindex.js", root);
const origin = "https://nulldex.pokemon0null.workers.dev";
const id = name => name.normalize("NFKD").replace(/[^a-z0-9]/gi, "").toLowerCase();
const byId = entries => Object.fromEntries(Object.entries(entries).map(([key, value]) => [id(key), value]));

async function fetchTable(file, name) {
  const response = await fetch(`${origin}/data/${file}.js`, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`NullDex ${file}: HTTP ${response.status}`);
  const script = (await response.text()).trim();
  const prefix = `exports.${name} = `;
  assert.ok(script.startsWith(prefix), `Unexpected NullDex ${file} format`);
  // Porydex emits JSON with trailing commas. Strip them outside quoted text.
  const json = script.slice(prefix.length).replace(/;$/, "")
    .replace(/"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])/gs, token => token === "," ? "" : token);
  return JSON.parse(json);
}

const [species, learnsets, encs, moves, items, abilities, types] = await Promise.all([
  fetchTable("species", "BattlePokedex"), fetchTable("learnsets", "BattleLearnsets"),
  fetchTable("encounters", "BattleLocationdex"), fetchTable("moves", "BattleMovedex"),
  fetchTable("items", "BattleItems"), fetchTable("abilities", "BattleAbilities"),
  fetchTable("typechart", "BattleTypeChart"),
]);
const scope = {};
vm.runInNewContext(await fs.readFile(overridePath, "utf8"), scope);
const dex = structuredClone(scope.overrides);
const oldSpecies = byId(dex.poks);
const oldMoves = byId(dex.moves);
const refSpecies = byId(species);
const refLearnsets = byId(learnsets);
const names = Object.fromEntries(Object.entries(refSpecies).map(([key, value]) =>
  [key, oldSpecies[key]?.name || value.name.trim()]));
const namesForMoves = Object.fromEntries(Object.entries(moves).filter(([key]) => key).map(([key, value]) =>
  [key, oldMoves[key]?.name || battleMovedex[key]?.name || value.name]));
const moveNotes = {
  bouncybubble: "Heals the user for all damage dealt.",
  covet: "Deals damage without taking the target's item.",
  darkvoid: "Puts the target or targets to sleep; not restricted to Darkrai.",
  defog: "Lowers the target's evasion by one stage and removes hazards from both sides, but leaves terrain in place.",
  freezyfrost: "Resets stat changes and inflicts frostbite.",
  icespinner: "Deals damage without clearing terrain.",
  nihillight: "Bypasses Fairy immunity, Protect, and stat changes.",
  obstruct: "Blocks damaging moves and lowers a contact attacker's Defense by one stage.",
  rocksmash: "Always lowers the target's Defense by one stage.",
  terastarstorm: "Has a 50% chance to inflict paralysis, burn, or freeze.",
  thief: "Deals damage without taking the target's item.",
  thunderwave: "Paralyzes the target. The accuracy check is skipped for Electric-type users.",
};
const abilityNotes = {
  battlebond: "Greninja becomes Ash-Greninja after scoring a knockout.",
  illuminate: "Lowers opposing Pokemon's Special Attack by one stage on entry.",
  leafguard: "Prevents critical hits. Also prevents status conditions in sun.",
  libero: "Changes the user's type to match its move, with no once-per-switch limit.",
  magmaarmor: "Prevents freezing and critical hits.",
  terashift: "Changes Terapagos's form when it enters battle.",
};
const pinchBerryStats = { aguavberry: "Sp. Def", figyberry: "Attack", iapapaberry: "Defense",
  magoberry: "Speed", wikiberry: "Sp. Atk" };
const tutorLocationsByMove = new Map();
for (const mon of Object.values(oldSpecies)) {
  for (const [location, moveNames] of Object.entries(mon.learnset_info?.tutorsBySource || {})) {
    if (location === "Other tutors") continue;
    for (const name of moveNames) {
      const key = id(name);
      if (!tutorLocationsByMove.has(key)) tutorLocationsByMove.set(key, new Set());
      tutorLocationsByMove.get(key).add(location);
    }
  }
}

for (const [key, ref] of Object.entries(refSpecies)) {
  const name = names[key];
  const oldKey = { aegislash: "aegislashshield", yamaskgalar: "yamaskgalarian" }[key];
  const mon = oldSpecies[key] || oldSpecies[oldKey] || {};
  const { hp, atk: at, def: df, spe: sp, spa: sa, spd: sd } = ref.baseStats;
  const updated = {
    ...mon, name, num: mon.num ?? ref.num, types: ref.types,
    abs: ["0", "1", "H"].map(slot => ref.abilities[slot] || ""),
    items: mon.items || [null, null, null],
    bs: { hp, at, df, sp, sa, sd },
    catchRate: ref.catchRate,
    tier: ref.tier,
  };
  // Keep ROM-only evolution conditions such as gender and stat comparisons.
  if (ref.evos) {
    updated.evos = ref.evos.map(target => names[id(target)] || target.trim());
    const branches = ref.evos.map(target => {
      const targetId = id(target);
      const oldIndex = (mon.evos || []).findIndex(old =>
        id(old) === targetId || (targetId === "aegislash" && id(old) === "aegislashshield"));
      if (oldIndex >= 0) return [mon.evoMethods[oldIndex], mon.evoParams[oldIndex]];
      const evo = refSpecies[targetId];
      if (evo?.evoItem) return ["useItem", evo.evoItem];
      if (evo?.evoMap) return ["levelExtra", `Level up at ${evo.evoMap}`];
      if (evo?.evoLevel) {
        if (targetId === "basculegion" || targetId === "basculegionf") {
          return ["levelExtra", `Level ${evo.evoLevel} (${targetId.endsWith("f") ? "Female" : "Male"})`];
        }
        return ["level", evo.evoLevel];
      }
      return ["none", ""];
    });
    updated.evoMethods = branches.map(([method]) => method);
    updated.evoParams = branches.map(([, param]) => param);
  }
  for (const field of ["eggGroups", "gender", "genderRatio", "heightm", "weightkg", "evoLevel", "evoType",
    "evoCondition", "evoItem", "evoMap", "baseSpecies", "forme", "prevo", "otherFormes"]) {
    if (ref[field] !== undefined) updated[field] = ref[field];
  }
  if (ref.prevo) updated.prevo = names[id(ref.prevo)] || ref.prevo.trim();
  if (ref.baseSpecies) updated.baseSpecies = names[id(ref.baseSpecies)] || ref.baseSpecies.trim();
  if (ref.forme && ref.baseSpecies && ref.name.startsWith(`${ref.baseSpecies}-`)) {
    // Ddex builds the displayed name from these fields; "Mega" alone loses X/Y.
    updated.forme = ref.name.trim().slice(ref.baseSpecies.length + 1);
  }
  if (ref.otherFormes) updated.otherFormes = ref.otherFormes.map(form => names[id(form)] || form.trim());
  if (ref.abilities.S) updated.specialAbility = ref.abilities.S;

  const data = refLearnsets[key]?.learnset;
  assert.ok(data, `Missing NullDex learnset for ${name}`);
  const info = { ...mon.learnset_info, learnset: [], tms: [], tutors: [] };
  const tutorGroups = {};
  for (const [moveId, sources] of Object.entries(data)) {
    const moveName = namesForMoves[moveId];
    assert.ok(moveName, `Unresolved NullDex move ${moveId} for ${name}`);
    for (const source of sources) {
      if (source === "M") info.tms.push(moveName);
      else if (source === "T") {
        info.tutors.push(moveName);
        const known = Object.entries(mon.learnset_info?.tutorsBySource || {})
          .filter(([location, entries]) => location !== "Other tutors" && entries.some(entry => id(entry) === moveId))
          .map(([location]) => location);
        for (const location of known.length ? known : tutorLocationsByMove.get(moveId) || ["Other tutors"]) {
          (tutorGroups[location] ||= []).push(moveName);
        }
      } else {
        assert.match(source, /^L\d+$/);
        info.learnset.push([Number(source.slice(1)), moveName]);
      }
    }
  }
  info.learnset.sort(([a, x], [b, y]) => a - b || x.localeCompare(y));
  info.tms.sort();
  info.tutors.sort();
  delete info.tutorsBySource;
  if (info.tutors.length) {
    const previousOrder = Object.keys(mon.learnset_info?.tutorsBySource || {});
    info.tutorsBySource = Object.fromEntries([...new Set([...previousOrder, ...Object.keys(tutorGroups)])]
      .filter(key => tutorGroups[key]).map(key => [key, tutorGroups[key].sort()]));
  }
  updated.learnset_info = info;
  dex.poks[name] = updated;
}

for (const [key, ref] of Object.entries(moves)) {
  if (!key) continue; // NullDex's empty move slot.
  const name = namesForMoves[key];
  const old = oldMoves[key];
  const base = battleMovedex[key];
  assert.ok(old || base, `NullDex move has no local description: ${key}`);
  dex.moves[name] = {
    ...old, name, t: ref.type, bp: ref.basePower, cat: ref.category, pp: ref.pp,
    acc: ref.accuracy === true ? 0 : ref.accuracy, prio: ref.priority,
    critRatio: ref.critRatio || 1, desc: moveNotes[key] ?? old?.desc ?? base?.desc ?? base?.shortDesc ?? "",
    ...(ref.flags && { flags: { ...old?.flags, ...ref.flags } }),
  };
}
dex.moves[namesForMoves.bouncybubble].drain = [1, 1];

for (const [key, desc] of Object.entries(abilityNotes)) {
  assert.ok(abilities[key], `Unknown NullDex ability: ${key}`);
  dex.abilities[key] = { ...dex.abilities[key], name: abilities[key].name, desc };
}
for (const [key, ability] of Object.entries(abilities)) {
  assert.ok(dex.abilities[key] || battleAbilities[key], `NullDex ability missing from Ddex: ${ability.name}`);
}

// Most item data is shared. Preserve the ROM-only items and their locations.
for (const [key, item] of Object.entries(items)) {
  assert.ok(dex.items[key] || battleItems[key], `NullDex item missing from Ddex: ${item.name}`);
  for (const field of ["fling", "naturalGift", "megaStone", "megaEvolves", "forcedForme", "isBerry", "isPokeball"]) {
    if (item[field] !== undefined) assert.deepEqual(battleItems[key]?.[field], item[field], `${key} ${field}`);
  }
}
for (const [key, stat] of Object.entries(pinchBerryStats)) {
  dex.items[key].desc = `At or below 25% HP, restores half the holder's maximum HP. Confuses holders with a Nature that lowers ${stat}.`;
}
dex.items.micleberry.desc = "At or below 25% HP, multiplies the holder's next move's accuracy by 1.5.";
dex.items.stick = { ...dex.items.stick, name: "Stick",
  desc: "Raises Farfetch'd's critical-hit rate by two stages." };
for (const [key, type] of Object.entries(types)) {
  assert.deepEqual(battleTypeChart[key]?.damageTaken, type.damageTaken, `${key} type matchups`);
}

const { rates } = encs;
const locationIds = {
  alteringcave1: "alteringcave", icefallcave0: "iciclecave",
  terracaveend0: "landcaveend", terracaveentrance0: "landcaveentrance",
};
const methods = { land: "land", surf: "surf", rock: "rock_smash", fish: "super_rod" };
const locations = { rates: { land: rates.land, surf: rates.surf, rock_smash: rates.rock, super_rod: rates.fish.super } };
const mapped = new Set();
for (const key of Object.keys(dex.encs)) {
  if (key === "rates") continue;
  // Keep Ddex's stable route IDs (including those saved with caught encounters).
  const refId = locationIds[key] || (encs[key] ? key : key.replace(/0$/, ""));
  const ref = encs[refId];
  assert.ok(ref && !mapped.has(refId), `Unresolved or repeated NullDex location: ${key}`);
  mapped.add(refId);
  const location = { name: ref.name.replace(/(\d)Grove\b/g, "$1 Grove").replace(/\b(\d)Bf\b/g, "B$1F") };
  for (const [method, localMethod] of Object.entries(methods)) {
    if (!ref[method]?.encs?.length) continue;
    location[localMethod] = { encs: ref[method].encs.map(slot => {
      const s = names[id(slot.species)];
      assert.ok(s, `Unknown species in NullDex encounters: ${slot.species}`);
      return { s, mn: slot.minLvl, mx: slot.maxLvl };
    }) };
    assert.equal(location[localMethod].encs.length, locations.rates[localMethod].length, `${key} ${method}`);
  }
  locations[key] = location;
}
assert.equal(mapped.size, Object.keys(encs).length - 1);
dex.encs = locations;

const index = buildDdexSearchIndex({
  ...dex,
  moves: Object.fromEntries(Object.entries(dex.moves).map(([key, move]) => [key, { ...move, type: move.t }])),
});
await fs.writeFile(overridePath, `var overrides = ${JSON.stringify(dex, null, 2)};\n`);
await fs.writeFile(searchPath, "// DO NOT EDIT - generated by scripts/sync-pokemon-null-dex.mjs\n\n" +
  Object.entries(index).map(([name, value]) => `exports.${name} = ${JSON.stringify(value, null, 2)};\n`).join("\n"));
console.log(`Synced ${Object.keys(refSpecies).length} species and learnsets, ${Object.keys(moves).length - 1} moves and ${mapped.size} encounter areas.`);
