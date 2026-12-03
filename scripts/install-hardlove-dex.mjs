import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { buildDdexSearchIndex } from "../rom/gen3-export/lib/ddex-search-index.mjs";
import { formatSearchIndexJs } from "../rom/gen3-export/lib/file-formats.mjs";

const [input] = process.argv.slice(2);
assert(input, "Usage: node scripts/install-hardlove-dex.mjs <Hardlove --ddex JSON export>");
const data = JSON.parse(await readFile(input, "utf8"));
assert(/^[a-f\d]{40}$/.test(data.sourceRevision), "Missing Hardlove revision");
for (const key of ["poks", "moves", "abilities", "items", "encs"]) assert(Object.keys(data[key] || {}).length > 1, `Missing ${key}`);

const overrides = new URL("../data/overrides/", import.meta.url);
await writeFile(new URL("hardlove.js", overrides), "var hideEffectIds = true;\nvar overrides = " + JSON.stringify(data, null, 2) + ";\n");
await writeFile(new URL("hardlove_searchindex.js", overrides), formatSearchIndexJs(buildDdexSearchIndex(data)));
console.log(`Installed Hardlove Gold Dex (${data.sourceRevision.slice(0, 8)}): ${Object.keys(data.poks).length} species/forms, ${Object.keys(data.moves).length} moves, ${Object.keys(data.encs).length - 1} locations.`);
