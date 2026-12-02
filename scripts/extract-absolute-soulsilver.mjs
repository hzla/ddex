import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { buildOverridesFromRom, normalizeBackupMoveName, readRomFileByPath, readRomOverlayById } from "../rom/dspre_export.js";
import { parseGen4MsgBank } from "../rom/gen4_text.js";
import { Narc } from "../rom/narc.js";

const title = "Absolute SoulSilver: The End";
const slug = "absolutesoulsilver";
const [hackPath, englishPath, charmapPath] = process.argv.slice(2);
assert.ok(charmapPath, "Usage: node scripts/extract-absolute-soulsilver.mjs <hack.nds> <English SoulSilver.nds> <CharTable_HGSS_ACG.txt>");
// The ACG table is an input, not bundled: Xzonn/PokemonChineseTranslationRevise, files/CharTable_HGSS_ACG.txt.
const [hack, english, charmap] = await Promise.all([readFile(hackPath), readFile(englishPath), readFile(charmapPath, "utf8")]);
const sha256 = data => createHash("sha256").update(data).digest("hex");
assert.equal(sha256(hack), "36962e43a3edbe6a473bfb7204d74d2ca9760d5d8c3c73b968b796b93ac7ac9a");
assert.equal(sha256(english), "94ad298c32bbcc623d042ca20f46cfcaa399a8e814260cc5645dfe5f4c167c17");

const readDexFile = (path) => readFile(new URL(path, import.meta.url), "utf8");
function readGlobal(source, binding) {
  return vm.runInNewContext(`${source}\n${binding}`, { exports: {} });
}
const symbolsEn = readGlobal(await readDexFile("../rom/gen4_symbols.js"), "GEN4_SYMBOLS");
const symbolsZh = Object.fromEntries(charmap.split(/\r?\n/).flatMap(line => {
  const match = /^([a-f\d]{4})\t(.+)$/i.exec(line);
  return match ? [[parseInt(match[1], 16), match[2]]] : [];
}));
assert.equal(symbolsZh[0x08f7], "\u706b");

const archive = async (rom, path) => Narc.parse(new Uint8Array(await readRomFileByPath(rom, path)), { allowSizeMismatch: true, allowChunkOverrun: true, allowFileOverrun: true }).files;
const [textEn, textZh, movesEn, movesZh, trainerData] = await Promise.all([
  archive(english, "a/0/2/7"), archive(hack, "a/0/2/7"), archive(english, "a/0/1/1"),
  archive(hack, "a/0/1/1"), archive(hack, "a/0/5/5"),
]);
const bank = (archive, id, symbols) => parseGen4MsgBank(archive[id], { symbols }).entries.map(entry => entry.text.trim());
const en = id => bank(textEn, id, symbolsEn);
const zh = id => bank(textZh, id, symbolsZh);
const zhMoveNames = zh(739);
const vanillaMoveNames = en(750).map(normalizeBackupMoveName);
const moveNames = vanillaMoveNames.slice();
const moveDescriptions = en(749);
assert.equal(zhMoveNames.length, moveNames.length);
// These slots replace the original moves, not just their data.
const replacements = {
  30: ["Drill Run", "The user strikes with a drill. This move has a high critical-hit ratio."],
  35: ["Coil", "The user coils up to raise its Attack and Defense by one stage."],
  55: ["Scald", "The user attacks with hot water. It has a 30% chance to burn."],
  209: ["Wild Charge", "The user attacks in a burst of electricity and takes recoil equal to a quarter of the damage dealt."],
  239: ["Hurricane", "The user attacks with a storm. The in-game text lists a 20% chance to confuse."],
  268: ["Volt Switch", "The user attacks and switches out."],
  319: ["Boomburst", "The user attacks opposing Pokemon with a burst of sound."],
};
const changedDescriptions = {
  16: "A gust of wind with a 10% chance to flinch.",
  21: "The user slams the target with a high critical-hit ratio.",
  65: "The user attacks with a spinning beak. This move has a high critical-hit ratio.",
  128: "The user clamps down on the target two to five times.",
  336: "The user raises its Attack and Speed by one stage.",
  364: "A high-priority attack with a high critical-hit ratio.",
  404: "The user slashes with crossed blades. This move has a high critical-hit ratio.",
  439: "The user fires a huge boulder with a chance to lower the target's Defense.",
  448: "The user attacks with a sound wave that confuses the target.",
};
for (const [id, [name, description]] of Object.entries(replacements)) {
  moveNames[id] = name;
  moveDescriptions[id] = description;
}
for (const [id, description] of Object.entries(changedDescriptions)) moveDescriptions[id] = description;

const classesZh = zh(720);
const trainerClasses = en(730);
const changedClasses = {
  7: "Hoenn Rival", 10: "Sinnoh Elite Four", 15: "Sweetheart", 16: "Hoenn Champion",
  17: "New Group Trainer", 18: "Sinnoh Champion", 20: "New Group Officer", 21: "New Group Officer",
  22: "Sinnoh Gym Leader", 23: "Rival", 26: "New Group Executive", 27: "New Group Trainer",
  28: "Sinnoh Gym Leader", 29: "Sinnoh Gym Leader", 30: "Trainer", 31: "Magician", 32: "Trainer",
  33: "Trainer", 35: "Trainer", 44: "New Group Boss", 45: "New Group Executive", 48: "Trainer",
  49: "New Group Executive", 50: "New Group Member", 51: "Executive", 52: "Trainer", 56: "Coordinator",
  58: "Elite Four", 59: "Elite Four", 63: "Burglar", 64: "Trainer", 69: "Trainer", 71: "Galactic Boss",
  81: "Battle Expert", 92: "New Group Trainer", 95: "Sinnoh Trainer", 96: "Coordinator",
  113: "Lost Scientist", 115: "Trainer", 119: "Passerby", 120: "Mysterious Youth",
  121: "Boy from the Future", 125: "Sinnoh Trainer", 126: "Coordinator", 127: "Sinnoh Trainer",
  128: "Coordinator",
};
assert.equal(classesZh.length, trainerClasses.length);
for (const [id, name] of Object.entries(changedClasses)) trainerClasses[id] = name;

// Canonical English names for recognizable story characters. Romanize the hack's
// other names instead of assigning the unrelated vanilla trainer for that ID.
const storyNames = {
  "\u94f6": "Silver", "\u5c0f\u5149": "Dawn", "\u5c0f\u8f89": "Lucas", "\u771f\u53f8": "Paul",
  "\u5c0f\u7eaf": "Barry", "\u963f\u901f": "Falkner", "\u963f\u7b14": "Bugsy", "\u5c0f\u831c": "Whitney",
  "\u5c0f\u677e": "Morty", "\u67f3\u4f2f": "Pryce", "\u871c\u67d1": "Jasmine", "\u963f\u56db": "Chuck",
  "\u4f0a\u5439": "Clair", "\u4e00\u6811": "Will", "\u963f\u6854": "Koga", "\u5e0c\u5df4": "Bruno",
  "\u68a8\u82b1": "Karen", "\u6e21": "Lance", "\u5c0f\u521a": "Brock", "\u5c0f\u971e": "Misty",
  "\u9a6c\u5fd7\u58eb": "Lt. Surge", "\u8389\u4f73": "Erika", "\u963f\u674f": "Janine",
  "\u5a1c\u59ff": "Sabrina", "\u590f\u4f2f": "Blaine", "\u8d64\u7ea2": "Red", "\u9752\u7eff": "Blue",
  "\u963f\u67f3": "Aaron", "\u5170\u65af": "Proton", "\u4e0b\u5c5e": "Grunt", "\u4ece\u5c5e": "Grunt",
};

// These characters were verified against their Chinese names and roles. Use hack
// trainer IDs so a reused name or a repurposed vanilla slot cannot match by itself.
const confirmedStoryTrainers = {
  Ariana: [117, 478, 479, 674],
  Archer: [118, 485],
  Argenta: [372, 519, 708],
  Bertha: [565, 626, 643, 646, 647],
  Blue: [261, 727],
  Bruno: [418, 704],
  Buck: [13, 44, 125, 438, 527, 671],
  Caitlin: [559],
  Candice: [579, 632, 633, 634, 635],
  Cheryl: [126, 141, 348, 388, 619, 667],
  Colress: [652, 653],
  Cynthia: [71, 120],
  Dahlia: [710],
  Darach: [511, 514, 531, 711],
  "Dawn+": [334],
  Erika: [723],
  Ethan: [172, 371, 448],
  Eusine: [498],
  Flint: [441, 644],
  "Gary Oak": [229],
  Giovanni: [543, 700],
  Jessilina: [553, 557, 654],
  Karen: [246, 345, 705],
  Lyra: [173, 370, 447, 452],
  Marley: [449, 455, 513, 574, 668],
  May: [105, 346],
  Mira: [11, 78, 124, 338, 360, 437, 669],
  "Nurse Joy": [615, 618],
  Palmer: [515, 544, 707],
  Petrel: [165, 487, 488, 499, 636],
  Red: [260],
  Riley: [130, 454, 620, 621, 670, 684],
  Steven: [453, 541],
  Thorton: [376, 394, 516, 709],
  Volkner: [440, 525],
};
const officialStoryNameById = new Map(Object.entries(confirmedStoryTrainers)
  .flatMap(([name, ids]) => ids.map(id => [id, name])));

// Same character in English SoulSilver: the Chinese ROM name corresponds to
// the original Japanese name, corroborated by class, location or rematch links.
// The rest of the English trainer bank must not be mapped by slot.
const retainedSoulSilverTrainers = new Set([
  5, 6, 9, 10, 16, 24, 27, 28, 29, 36, 46, 47, 50, 51, 52, 53, 57, 58, 62, 64,
  67, 68, 69, 70, 80, 81, 85, 86, 89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99,
  104, 111, 112, 113, 115, 116, 121, 143, 146, 149, 150, 154, 156, 157, 158,
  160, 161, 162, 163, 164, 175, 176, 177, 181, 184, 201, 203, 204, 205, 209, 215,
  230, 231, 232, 233, 234, 235, 236, 237, 238, 242, 248, 249, 251, 277, 290,
  293, 296, 297, 298, 301, 308, 309, 312, 314, 315, 317, 323, 324, 326, 328,
  331, 332, 333, 337, 339, 354, 355, 356, 357, 359, 362, 363, 365, 367, 368,
  369, 373, 374, 377, 378, 379, 380, 381, 383, 384, 385, 386, 387, 390, 391,
  393, 395, 396, 397, 398, 399, 400, 401, 403, 405, 406, 407, 408, 409, 410,
  411, 413, 415, 416, 417, 421, 422, 423, 424, 425, 426, 427, 428, 429, 430,
  431, 432, 433, 434, 435, 456, 457, 458, 459, 464, 465, 468, 469, 470, 480,
  481, 482, 483, 484, 493, 494, 500, 501, 502, 503, 505, 510, 517, 518, 528,
  533, 534, 535, 536, 537, 538, 540, 545, 546, 547, 548, 550, 551, 552, 554,
  558, 569, 572, 573, 575, 576, 577, 578, 580, 581, 582, 583, 584, 585, 586,
  587, 589, 590, 591, 592, 593, 594, 595, 596, 597, 598, 599, 600, 602, 604,
  609, 611, 676, 677, 678, 679, 680, 681, 682, 683, 685, 686, 687, 688, 689,
  690, 691, 692, 693, 694, 695, 696, 697, 698, 699, 729,
]);
const trainerNamesZh = zh(719);
const vanillaTrainerNames = en(729);
assert.equal(trainerNamesZh.length, vanillaTrainerNames.length);
const uconv = process.env.UCONV || (existsSync("/opt/homebrew/opt/icu4c/bin/uconv") ? "/opt/homebrew/opt/icu4c/bin/uconv" : "uconv");
const romanized = execFileSync(uconv, ["-x", "Han-Latin; Latin-ASCII"], { input: trainerNamesZh.join("\n"), encoding: "utf8" }).split("\n");
assert.equal(romanized.length, trainerNamesZh.length);
const trainerNames = trainerNamesZh.map((name, id) => {
  if (officialStoryNameById.has(id)) return officialStoryNameById.get(id);
  if (retainedSoulSilverTrainers.has(id)) return vanillaTrainerNames[id];
  if (Object.hasOwn(storyNames, name)) return storyNames[name];
  const latin = romanized[id].replace(/[^A-Za-z0-9' -]/g, "").trim().replace(/\b[a-z]/g, c => c.toUpperCase());
  return latin && !/\\x[\da-f]{4}/i.test(name) ? latin : `Trainer #${id}`;
});

// Use the existing browser exporter with local assets and the Japanese ARM9 layout.
globalThis.window = globalThis;
const networkFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const raw = String(input);
  const url = raw.startsWith("./") ? new URL(`../rom/${raw.slice(2)}`, import.meta.url) : new URL(raw);
  if (url.protocol !== "file:") return networkFetch(input, init);
  try {
    return new Response(await readFile(url));
  } catch {
    return new Response("", { status: 404 });
  }
};
for (const file of ["gen4_symbols", "platinum_scrcmd_database", "hgss_scrcmd_database"]) {
  vm.runInThisContext(await readDexFile(`../rom/${file}.js`));
}
for (const [file, binding] of Object.entries({
  alias: "BattleAliases", typechart: "BattleTypeChart", moves: "BattleMovedex",
  species: "BattlePokedex", abilities: "BattleAbilities", items: "BattleItems",
})) {
  globalThis[binding] = readGlobal(await readDexFile(`../data/${file}.js`), `exports.${binding}`);
}
const sets = await buildOverridesFromRom(hack, {
  textOverrides: {
    221: en(221), 222: en(222), 237: en(237), 279: en(279), 720: en(720), 722: en(722),
    729: trainerNames, 730: trainerClasses, 735: en(735), 749: moveDescriptions, 750: moveNames,
  },
  hgssLayout: {
    machineOffset: 0xff84c, headerTableOffset: 0xf6390, genderTableOffset: 0xff310,
    deriveTrainerTraitsFromPid: true,
  },
  log: message => {
    if (/party parse failed|party parsed .* bytes|trainer-debug.*family=|encounters parsed|Overrides counts/.test(message)) console.log(message);
  },
});
assert.equal(sets.romVersion, "SoulSilver");
const calc = sets.backupData;
const dex = sets.overrides;
const toID = name => String(name).replace(/[^a-z0-9]/gi, "").toLowerCase();
const calcMoves = new Map(Object.entries(calc.moves).map(([name, data]) => [toID(name), data]));

// Battle effects/flags are not all carried into the generic export. Preserve
// the ROM's targeting and apply the effects the calc already knows how to model.
const spreadTargets = { 4: "allAdjacentFoes", 8: "allAdjacent" };
const targets = { ...spreadTargets, 0: "any", 16: "self" };
const rawEmpty = new Set([468, 469, 470]);
for (const id of rawEmpty) assert.deepEqual(movesZh[id], movesEn[id]);
const moveDifferences = [];
const moveFields = ["effect", "category", "power", "type", "accuracy", "pp", "effectChance", "target", "priority", "flags"];
function readMoveFields(bytes) {
  const row = Buffer.from(bytes);
  return [row.readUInt16LE(0), ...row.subarray(2, 8), row.readUInt16LE(8), row.readInt8(10), row[11]];
}
for (let id = 1; id < moveNames.length; id++) {
  const name = moveNames[id];
  const data = calcMoves.get(toID(normalizeBackupMoveName(name)));
  const move = dex.moves[name];
  assert.ok(data && move, `Missing move ${id}: ${name}`);
  const row = Buffer.from(movesZh[id]);
  const effect = row.readUInt16LE(0);
  const target = row.readUInt16LE(8);
  data.target = targets[target] || data.target || "any";
  data.flags = { contact: Boolean(row[11] & 1), protect: Boolean(row[11] & 2) };
  data.makesContact = data.flags.contact;
  if (row[3] > 0) data.breaksProtect = !data.flags.protect;
  data.e_chance = row[7];
  move.target = data.target;
  move.flags = data.flags;
  if (id === 319) data.flags.sound = true;
  if (effect === 29) data.multihit = move.multihit = [2, 5];
  if (effect === 44) data.multihit = move.multihit = 2;
  if (effect === 48) data.recoil = move.recoil = [1, 4];
  if ([43, 75, 200, 209].includes(effect)) data.critRatio = move.critRatio = 2;
  if (id === 128) delete data.trap;
  if (id === 439) data.recharge = move.recharge = false;
  const before = readMoveFields(movesEn[id]);
  const after = readMoveFields(movesZh[id]);
  const changes = Object.fromEntries(moveFields.flatMap((field, i) => before[i] === after[i] ? [] : [[field, [before[i], after[i]]]]));
  if (Object.keys(changes).length || replacements[id]) {
    moveDifferences.push({ id, vanilla: vanillaMoveNames[id], hack: name, changes });
  }
}
for (const id of rawEmpty) {
  for (const key of [`MOVE_${id}`, `Move_${id}`]) {
    delete calc.moves[key];
    delete dex.moves[key];
  }
}
calc.move_replacements = Object.fromEntries(Object.entries(replacements).map(([id, [name]]) => [toID(vanillaMoveNames[id]), toID(name)]));

// The ROM's table uses tenths. The 254 marker separates entries ignored by Foresight.
const { data: overlayData } = await readRomOverlayById(hack, 12);
const overlay = Buffer.from(overlayData);
const typeStart = overlay.indexOf(Buffer.from("0005050008050a0a050a0b050a0c140a0f14", "hex"));
assert.ok(typeStart >= 0);
const types = ["Normal", "Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel", "???",
  "Fire", "Water", "Grass", "Electric", "Psychic", "Ice", "Dragon", "Dark"];
const chart = Object.fromEntries(types.map(a => [a, Object.fromEntries(types.map(d => [d, 1]))]));
for (let i = typeStart; overlay[i] !== 255; i += 3) {
  const [a, d, multiplier] = overlay.subarray(i, i + 3);
  if (a === 254) continue;
  assert.ok(types[a] && types[d] && [0, 5, 13, 20].includes(multiplier));
  chart[types[a]][types[d]] = multiplier / 10;
}
assert.equal(chart.Poison.Water, 1.3);
assert.equal(chart.Steel.Fighting, 1.3);
assert.equal(chart.Ghost.Steel, 1);
assert.equal(chart.Dark.Steel, 1);
calc.type_chart = chart;
dex.type_chart = chart;
calc.title = title;
delete calc._meta;

const trainerSets = Object.values(calc.formatted_sets).flatMap(Object.values);
const savedTrainerCount = trainerData.reduce((sum, record, id) => sum + (id ? record[3] : 0), 0);
assert.equal(trainerSets.length, savedTrainerCount);
for (const mon of trainerSets) {
  assert.ok(mon.level >= 1 && mon.level <= 100, JSON.stringify(mon));
  assert.ok(!/^(ABILITY|ITEM)_/.test(mon.ability) && !/^ITEM_/.test(mon.item), JSON.stringify(mon));
  for (const move of mon.moves) assert.ok(move === "-" || calcMoves.has(toID(move)), JSON.stringify(mon));
}
assert.ok(Object.keys(dex.encs).length > 100 && dex.encs.route29);
assert.doesNotMatch(JSON.stringify(calc), /[\u3040-\u30ff\u3400-\u9fff]/u);
assert.doesNotMatch(JSON.stringify(dex), /[\u3040-\u30ff\u3400-\u9fff]/u);

const searchRows = sets.searchIndex.flatMap((row, i) => {
  const base = row.length > 2 ? sets.searchIndex[row[2]] : row;
  if (!base || !base[0] || base[1] !== row[1]) return [];
  if (row[1] === "move" && /^move(468|469|470)$/.test(base[0])) return [];
  if (row[1] === "type" && !types.some(type => toID(type) === base[0])) return [];
  return [[row, i]];
});
const newIndices = new Map(searchRows.map(([, i], j) => [i, j]));
const searchIndex = searchRows.map(([row]) => row.length > 2 ? [row[0], row[1], newIndices.get(row[2]), row[3]] : row);
const searchOffsets = searchRows.map(([, i]) => sets.searchIndexOffset[i]);
const counts = Object.fromEntries(types.filter(type => type !== "???").flatMap(type => [
  [`${type} move`, Object.values(dex.moves).filter(move => move.t === type).length],
  [`${type} pokemon`, Object.values(dex.poks).filter(mon => !mon.isCosmeticForme && mon.types.includes(type)).length],
]));
const write = (path, text) => writeFile(new URL(path, import.meta.url), text);
await Promise.all([
  write(`../../Dynamic-Calc-Hgengine/backups/${slug}.js`, `backup_data = ${JSON.stringify(calc)};\n`),
  write(`../data/overrides/${slug}.js`, `var overrides = ${JSON.stringify(dex, null, 2)};\n`),
  write(`../data/overrides/${slug}_searchindex.js`, [
    "// Generated by scripts/extract-absolute-soulsilver.mjs.",
    `exports.BattleSearchIndex = ${JSON.stringify(searchIndex)};`,
    `exports.BattleSearchIndexOffset = ${JSON.stringify(searchOffsets)};`,
    `exports.BattleSearchCountIndex = ${JSON.stringify(counts)};`,
    "exports.BattleArticleTitles = {};",
    "",
  ].join("\n")),
  write("../../Dynamic-Calc-Hgengine/docs/audits/absolute-soulsilver-v1-move-diff.json",
    `${JSON.stringify(moveDifferences, null, 2)}\n`),
]);
console.log(`${Object.keys(calc.poks).length} species/forms, ${trainerSets.length} trainer sets, ${Object.keys(dex.moves).length} moves, ${Object.keys(dex.encs).length} encounter entries`);
console.log(Object.keys(replacements).map(id => [id, zhMoveNames[id], moveNames[id]]));
