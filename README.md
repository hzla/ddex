# Dynamic Dex

based on [Lhea's Porydex](https://github.com/lhearachel/porydex)

## Features for Players
The following info is automatically generated when using the companion tools for Dynamic Dex on top of the original porydex. 

### Items
Shows changes from vanilla descriptions

Shows locations where found and obtainment methods

Gen 4 Methods include: Ground pickup, NPC gifts, Wild Held Items

Gen 5 Methods include: Ground pickup, commonscript trainer rewards, marts

<img width="458" height="151" alt="Screenshot 2026-02-11 at 2 52 59 PM" src="https://github.com/user-attachments/assets/ca167c5f-24f7-4f9a-afd9-29f8afe3f79b" />
<img width="473" height="225" alt="Screenshot 2026-02-11 at 2 53 18 PM" src="https://github.com/user-attachments/assets/b090436c-d790-4f8b-a98d-e995138e1705" />

### Pokemon 

Shows changes from vanilla data

Shows evolution parameters on pre-evolutions

<img width="469" height="328" alt="Screenshot 2026-02-11 at 2 41 06 PM" src="https://github.com/user-attachments/assets/8356d869-d067-4d85-8c23-f782202e5dac" />

Added routing tab on pokemon pages for nuzlockers (optimizing encounter order to raise the chances of getting a pokemon)

<img width="913" height="897" alt="Screenshot 2026-05-03 at 1 28 42 PM" src="https://github.com/user-attachments/assets/1095241b-7de8-43c7-813c-de6f466b3cc1" />


### Moves

Shows changes from vanilla data (move base power, accuracy, and description)
<img width="463" height="222" alt="Screenshot 2026-02-11 at 2 42 17 PM" src="https://github.com/user-attachments/assets/fc485ad7-cbb5-4230-81f1-3925fb5ab1ed" />

### Abilities
<img width="327" height="82" alt="Screenshot 2026-02-11 at 2 48 14 PM" src="https://github.com/user-attachments/assets/a91713f0-78b1-4dc5-b144-b57d77e4c18c" />


### Locations/Wild Encounters

Now supports any format for wild encounter table names, just specify in the `rates` property

Can import encounters if using Dynamic Calc or by manual clicking encounters to mark as caught

Displayed moveset of wild encounters at the level they appear at

Takes into account dupes to show updated encounter rates for nuzlockers

<img width="1276" height="933" alt="Screenshot 2026-05-03 at 1 26 24 PM" src="https://github.com/user-attachments/assets/b586a53e-20d7-46e2-a851-319632ddc852" />


## Feature for Romhack Developers

To regenerate the bundled Hardlove Gold overrides and search index, follow the
[Hardlove Gold data refresh guide](https://github.com/hzla/Dynamic-Calc-Decomps/blob/decomp/scripts/hardlove-data-refresh.md)
in the calculator repository.

Load any Gen 3 Romhack by uploading the .gba file and .toml file from HexManiac Advance

Load any Gen 4 Romhack by uploading the .nds file 

Once a rom has been loaded, you can view a local Damage Calculator from the More Tab or download the raw javascript calc/dex exported data

### Pixelmon data imports

Choose **Load Pixelmon ZIP** to upload a ZIP of the mod's `data/pixelmon`
folder. Archives containing `data/pixelmon/`, `pixelmon/`, or its contents
(`species/`, `moves/`, etc.) are supported. Include both species and moves;
the importer ignores unrelated Minecraft resources.

The dex imports species/forms, base stats, types, abilities, evolutions,
learnsets (including each generation's TMs, tutors, and egg moves), move
values/flags, referenced items, biome spawn records, and NPC trainer sets.
Browse and filter fixed teams and random pools in **More → Pixelmon Trainer
Teams**. Spawn tables display numeric rarity weights rather than encounter
percentages; hover over a row to inspect its spawn conditions. Biome tags
remain tag names.

**More → Open Calc** opens Dynamic Calc and automatically sends the imported
stats, moves, and trainer sets using Gen 8 damage, critical hit, type chart,
and switch-in rules. **Sync Data to Calc** resends the current import. Both dex
and calculator data are saved in IndexedDB and restored after reload;
**Reset Data** clears the active import. Existing dex and calc downloads also
work with the imported data.

Pixelmon's Java ability/effect implementations are not executed by the
calculator. Supported numerical move metadata is imported; known move and
ability behavior follows the calculator's Gen 8 engine. Generic Z/Max move
power/category placeholders are left to that engine. Trainer pool entries
without explicit levels start at Lv 100 in the calculator;
adjust them before calculating. Unspecified moves remain empty unless a
fixed level allows a default learnset to be resolved. No Pokémon graphics
are included in a data-only ZIP; the dex uses its existing sprite assets.

<img width="314" height="299" alt="Screenshot 2026-05-03 at 1 34 45 PM" src="https://github.com/user-attachments/assets/2d7aed5b-fa54-4eac-93fb-14ddba4aa697" />

### Local Vercel Dev

Use `npm run dev:vercel` instead of invoking `vercel dev` directly. The wrapper disables the Vercel CLI update notifier, which can crash with `spawn EBADF` after the local server starts on Vercel CLI 48.12.0.



If you are done developing your romhack and want to permanently host your Calc/Dex data so that users can view it without having to upload a rom, contact hzla on discord.

### Current Permanently hosted romhack dexes:

- Renegade Platinum
- Platinum Kaizo
- Blaze Black 2 Redux
- Vintage White Plus
- Sterling Silver
- Hardlove Gold
- Pokemon Null
- Pokemon Unbound
- Sacred Gold
- Autumn Red
- Cascade White 
- Blinding White

### Refreshing Pokemon Null

Run `node scripts/sync-pokemon-null-dex.mjs` to refresh the bundled Pokemon
Null Dex and search index from [NullDex](https://nulldex.pokemon0null.workers.dev/).
The sync keeps Ddex's existing encounter links, wild held items, tutor
locations, and other details not published by NullDex. Run `npm test` before
committing the generated files.

### Refreshing Hardlove Gold

Use the same `beta_hardlove` checkout and trainer list as the calculator. From
the calculator repo, export the Dex JSON without rewriting its backup data.
This uses Python 3 to run Hardlove's own TM and tutor compatibility builder:

```sh
node scripts/update_hardlove_from_source.cjs <hardlove-checkout> <trainer-list> --ddex /tmp/hardlove-dex.json
```

From ddex, install both the override and the search index:

```sh
node scripts/install-hardlove-dex.mjs /tmp/hardlove-dex.json
node --test tests/hardlove.test.mjs
```

The export covers source species, moves, abilities, learnsets, evolutions, wild
held items, standard wild encounter tables, and the starter gift. It does not
export Headbutt, Safari Zone, or item pickup locations.



