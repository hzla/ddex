/* global GEN4_SYMBOLS */
import { Rom as BaseRom } from "./rom.js";
import { installFntPathSupport } from "./rom_fnt.js";
import { Narc } from "./narc.js";
import { parseGen4MsgBank } from "./formats/gen4_text.js";

const TEXT_ENCODER = new TextEncoder();

const Rom = installFntPathSupport(BaseRom);

function resolveAssetUrl(relPath) {
  return new URL(relPath, import.meta.url).toString();
}

class RomBrowser {
  constructor(u8) {
    this.rom = Rom.parse(u8);
    this._narcs = new Map();
    this._narcMeta = new Map();
    this._nextHandle = 1;
  }

  readHeader() {
    const u8 = this.rom._original;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const textDecoder = new TextDecoder("ascii");
    const romId = textDecoder.decode(u8.subarray(0x0c, 0x10)).replace(/\0/g, "");
    const arm9Offset = dv.getUint32(0x20, true);
    const arm9EntryAddress = dv.getUint32(0x24, true);
    const arm9RamAddress = dv.getUint32(0x28, true);
    const arm9Size = dv.getUint32(0x2c, true);
    const arm9OvTOffset = dv.getUint32(0x50, true);
    const arm9OvTSize = dv.getUint32(0x54, true);
    return {
      romId,
      arm9Offset,
      arm9Size,
      arm9EntryAddress,
      arm9RamAddress,
      arm9OvTOffset,
      arm9OvTSize,
    };
  }

  readBytes(offset, length) {
    const u8 = this.rom._original;
    if (offset + length > u8.length) {
      throw new Error("rom.readBytes: range out of bounds");
    }
    const bytes = u8.subarray(offset, offset + length).slice().buffer;
    return { size: length, bytes };
  }

  readFileByPath(path) {
    const id = this.rom.resolvePathToId(path);
    const bytes = this.rom.getFile(id);
    return { size: bytes.length, fileBuffer: bytes.slice().buffer };
  }

  readFileById(id) {
    const bytes = this.rom.getFile(id);
    return { size: bytes.length, fileBuffer: bytes.slice().buffer };
  }

  openNarcAtPath(path) {
    const id = this.rom.resolvePathToId(path);
    const fileBytes = this.rom.getFile(id);
    let narc;
    let sizeMismatch = false;
    let lenient = false;
    try {
      narc = Narc.parse(fileBytes);
    } catch (e) {
      const msg = String(e?.message || "");
      if (msg.includes("header fileSize")) {
        narc = Narc.parse(fileBytes, { allowSizeMismatch: true, allowChunkOverrun: true, allowFileOverrun: true });
        sizeMismatch = true;
        lenient = true;
      } else if (msg.includes("chunk") || msg.includes("GMIF")) {
        narc = Narc.parse(fileBytes, { allowChunkOverrun: true, allowFileOverrun: true });
        lenient = true;
      } else {
        throw e;
      }
    }
    const handle = this._nextHandle++;
    this._narcs.set(handle, narc);
    this._narcMeta.set(handle, { path, id, fileCount: narc.files.length });
    return { handle, fileCount: narc.files.length, sizeMismatch, lenient };
  }

  getNarcSubfile(handle, index) {
    const narc = this._narcs.get(handle);
    if (!narc) throw new Error(`Unknown NARC handle: ${handle}`);
    let sub;
    try {
      sub = narc.getFile(index);
    } catch (err) {
      const meta = this._narcMeta.get(handle);
      console.warn(
        `getNarcSubfile failed: path=${meta?.path ?? "unknown"} id=${meta?.id ?? "?"} handle=${handle} index=${index} fileCount=${meta?.fileCount ?? "?"}`,
        err
      );
      throw err;
    }
    return { size: sub.length, subfileBuffer: sub.slice().buffer };
  }

  closeNarc(handle) {
    this._narcs.delete(handle);
    this._narcMeta.delete(handle);
  }
}

const GAME_IDS = {
  Platinum: ["CPUE", "CPUS", "CPUI", "CPUF", "CPUD", "CPUJ", "CPUP", "JAK7"],
  HeartGold: ["IPKE", "IPKS", "IPKI", "IPKF", "IPKD", "IPKJ"],
  SoulSilver: ["IPGE", "IPGS", "IPGI", "IPGF", "IPGD", "IPGJ"],
};

const TEXT_BANKS = {
  Plat: {
    pokemonNames: [412, 413, 712, 713, 714, 715, 716],
    abilities: 610,
    abilityDescriptions: 612,
    moves: 647,
    moveDescriptions: 646,
    items: 392,
    itemDescriptions: 391,
    locations: 433,
    trainerNames: 618,
    trainerClasses: 619,
    types: 624,
  },
  HGSS: {
    pokemonNames: [237, 238, 817, 818, 819, 820, 821],
    abilities: 720,
    abilityDescriptions: 722,
    moves: 750,
    moveDescriptions: 749,
    items: 222,
    itemDescriptions: 221,
    locations: 279,
    trainerNames: 729,
    trainerClasses: 730,
    types: 735,
  },
};

const NARC_PATHS = {
  Plat: {
    text: "msgdata/pl_msg.narc",
    personal: "poketool/personal/pl_personal.narc",
    learnsets: "poketool/personal/wotbl.narc",
    evolutions: "poketool/personal/evo.narc",
    moveData: "poketool/waza/pl_waza_tbl.narc",
    itemData: "itemtool/itemdata/pl_item_data.narc",
    encounters: "fielddata/encountdata/pl_enc_data.narc",
    eventFiles: "fielddata/eventdata/zone_event.narc",
    scripts: "fielddata/script/scr_seq.narc",
    trainerProperties: "poketool/trainer/trdata.narc",
    trainerParty: "poketool/trainer/trpoke.narc",
    eggMoves: "egg_moves.narc",
  },
  HGSS: {
    text: "a/0/2/7",
    personal: "a/0/0/2",
    learnsets: "a/0/3/3",
    evolutions: "a/0/3/4",
    moveData: "a/0/1/1",
    itemData: "a/0/1/7",
    encountersHG: "a/0/3/7",
    encountersSS: "a/1/3/6",
    eventFiles: "a/0/3/2",
    scripts: "a/0/1/2",
    trainerProperties: "a/0/5/5",
    trainerParty: "a/0/5/6",
    eggMoves: "a/2/2/9",
  },
};

const PERSONAL_EXTRA_FORMS = [
  { monId: 386, description: "Attack" },
  { monId: 386, description: "Defense" },
  { monId: 386, description: "Speed" },
  { monId: 413, description: "Sandy" },
  { monId: 413, description: "Trash" },
  { monId: 487, description: "Origin" },
  { monId: 492, description: "Sky" },
  { monId: 479, description: "Heat" },
  { monId: 479, description: "Wash" },
  { monId: 479, description: "Frost" },
  { monId: 479, description: "Fan" },
  { monId: 479, description: "Mow" },
];

const MOVE_FLAGS = [
  "NONE",
  "CONTACT",
  "PROTECT",
  "MAGIC_COAT",
  "SNATCH",
  "MIRROR_MOVE",
  "KINGSROCK",
  "KEEP_HP_BAR",
  "DEL_SHADOW",
];

const ATTACK_RANGE_DESCRIPTIONS = [
  { value: 0, name: "Opponent or Ally" },
  { value: 1 << 0, name: "Varies" },
  { value: 1 << 1, name: "One Random Opponent" },
  { value: 1 << 2, name: "All Opponents" },
  { value: 1 << 3, name: "All Others" },
  { value: 1 << 4, name: "User" },
  { value: 1 << 5, name: "User Side" },
  { value: 1 << 6, name: "All Sides" },
  { value: 1 << 7, name: "Opponent Side" },
  { value: 1 << 8, name: "One Ally" },
  { value: 1 << 9, name: "User or Ally" },
  { value: 1 << 10, name: "One Opponent" },
];

const BATTLE_SEQUENCE_DESCRIPTIONS = [
  "Hit",
  "Causes Sleep",
  "May Poison (Hit)",
  "Restore own HP by 1/2 damage dealt",
  "May Burn (Hit)",
  "May Freeze (Hit)",
  "May Paralyze (Hit)",
  "Halves target's defense + KOs self",
  "Fails on awake Target; Restore own HP by 1/2 damage dealt",
  "Uses the last move targeted at User by a Pokémon still on field",
  "Raises User's Atk (Status)",
  "Raises User's Def (Status)",
  "Dummy - Raises User's Speed (Status)",
  "Raises User's Sp. Atk (Status)",
  "Dummy - Raises User's Sp. Def (Status)",
  "Dummy - Raises User's Accuracy (Status)",
  "Raises User's Evasion (Status)",
  "Guaranteed hit",
  "Lowers Target's Atk (Status)",
  "Lowers Target's Def (Status)",
  "Lowers Target's Speed (Status)",
  "Dummy - Lowers Target's Sp. Atk (Status)",
  "Dummy - Lowers Target's Sp. Def (Status)",
  "Lowers Target's Accuracy (Status)",
  "Lowers Target's Evasion (Status)",
  "Reset stat changes",
  "Bide effect",
  "Locked into move for 2-3 turns; confuses User after",
  "Force switch",
  "Multi-hit (2-5 times)",
  "Conversion effect",
  "May cause Flinch (Hit)",
  "Restore half of max HP",
  "Badly Poisons",
  "Increase prize money",
  "Sets Light Screen",
  "May Paralyze, Burn, or Freeze (Hit)",
  "Rest effect",
  "OHKO",
  "User charges this turn, attacks next turn with high crit chance",
  "Halve target's HP",
  "Deals 40 damage",
  "Prevents Target from escaping, deals 1/16 Target's max HP damage for 5 turns (Hit)",
  "High crit chance",
  "Hits twice",
  "User loses 1/2 max HP if move misses",
  "Prevents stat reduction",
  "Sharply raises crit chance",
  "1/4 damage recoil",
  "Causes confusion",
  "Sharply raises User's Atk (Status)",
  "Sharply raises User's Def (Status)",
  "Sharply raises User's Speed (Status)",
  "Sharply raises User's Sp. Atk (Status)",
  "Sharply raises User's Sp. Def (Status)",
  "Dummy - Sharply raises User's Accuracy (Status)",
  "Dummy - Sharply raises User's Evasion (Status)",
  "User transforms into Target",
  "Sharply lowers Target's Atk (Status)",
  "Sharply lowers Target's Def (Status)",
  "Sharply lowers Target's Speed (Status)",
  "Dummy - Sharply lowers Target's Sp. Atk (Status)",
  "Sharply lowers Target's Sp. Def (Status)",
  "Dummy - Sharply lowers Target's Accuracy (Status)",
  "Dummy - Sharply lowers Target's Evasion (Status)",
  "Sets Reflect",
  "Causes Poison",
  "Causes Paralysis",
  "Lowers Target's Atk (Hit)",
  "Lowers Target's Def (Hit)",
  "Lowers Target's Speed (Hit)",
  "Lowers Target's Sp. Atk (Hit)",
  "Lowers Target's Sp. Def (Hit)",
  "Lowers Target's Accuracy (Hit)",
  "Dummy - Lowers Target's Evasion (Hit)",
  "User charges this turn, attacks next turn with Flinch chance and high crit chance",
  "May Confuse (Hit)",
  "Multi-hit and may Poison",
  "Priority -1, guaranteed hit",
  "Substitute effect",
  "Requires recharge turn",
  "Raises User's Atk when hit; locked into move until User is KO'd or battle ends",
  "Mimic effect",
  "User uses random move",
  "Causes leech seed",
  "Do nothing",
  "Disables last move used for 4-7 turns",
  "Deals damage equal to User's level",
  "Deals damage equal to User's level x1.5",
  "Deals 2x last amount of damage received",
  "Locks target into last move used for 3-7 turns",
  "Pain Split effect",
  "User must be asleep; May cause Flinch",
  "Conversion2 effect",
  "Next move used by user guaranteed to hit",
  "User permanently replaces move with Target's last used move",
  "Unused 96",
  "Use random known move while asleep",
  "KO from attack causes attacker to be KO'd; active until User's next move",
  "Higher power the less HP user has",
  "Decreases PP of target's last used move by 4",
  "Target will remain with at least 1 HP",
  "Cure party of all status",
  "Priority +1",
  "Hit 3 times",
  "User steals Target's held item",
  "Prevents Target from escaping",
  "Sleeping Target takes 1/4 max HP damage every turn until waking up",
  "Raises Evasion; weak to Stomp/Rollout/Bodyslam",
  "Curse effect",
  "Unused 110",
  "User is protected from attacks this turn if moving first; high likelihood of failure next turn",
  "Sets Spikes; Stacks up to 3",
  "Removes a Ghost-Type Target's Normal and Fighting immunities",
  "All on field are KO'd in 3 turns",
  "Causes Sandstorm",
  "User survives next move with at least 1 HP",
  "Double power each turn, locked into move",
  "Sharply raises Target's Atk and causes Confusion",
  "2x power for every consecutive hit",
  "Causes Infatuation on Target if opposite gender of User",
  "Power based on high Friendship",
  "Randomly heals or damages Target; variable power",
  "Power based on low Friendship",
  "Prevents new status effects for Target for 5 turns",
  "May burn; Thaws User (Hit)",
  "Variable damage; can hit Target using Dig",
  "Pass stat boosts and switch out",
  "If Target switches, hits first with 2x damage",
  "Remove hazards and binding on User's side of field",
  "Deals 20 damage",
  "Unused 131",
  "Restore 1/2 max HP; x1.5 in Sun, x0.5 in other weather",
  "Unused 133",
  "Unused 134",
  "Type and Power determined by user's IVs",
  "Causes Rain",
  "Causes Harsh Sunlight",
  "May raise User's Def (Hit)",
  "May raise User's Atk (Hit)",
  "May raise all of User's stats (Hit)",
  "Unused 141",
  "Raises Atk by 12, loses 1/2 max HP",
  "Copy target stat changes",
  "Deals 2x damage of last move received if it was Special",
  "User raises Def and charges this turn, attacks next turn",
  "Can hit target currently in Fly/Bounce, May cause Flinch (Hit)",
  "2x damage on Target using Move with Move Effect ID #256",
  "Attacks in 2 turns after all moves; ignores type effectiveness",
  "2x Damage on Pokemon using Bounce/Fly",
  "Causes flinch and 2x damage if (a) Target has used Minimize (Hit)",
  "User charges this turn, attacks next turn; instant in Sun",
  "Guaranteed hit in Rain, may Paralyze; can hit invulnerable Fly/Bounce user",
  "Flee from wild Single battle; fails in trainer battles",
  "Hits once with each healthy party member's Atk stat; Typeless",
  "User charges this turn, invulnerable until it attacks next turn",
  "Raises Def and 2x Rollout/ Ice Ball power",
  "Unused 157",
  "Causes Flinch; fails if User was on field last turn",
  "All on field unable to sleep; wakes all sleeping Pokémon",
  "Stockpile +1, raises Def and Sp. Def; Stacks up to 3",
  "Damage determined by Stockpile level",
  "Healing determined by Stockpile level",
  "Unused 163",
  "Causes Hail",
  "Target is unable to use the same attack consecutively",
  "Raises Target's Sp. Atk and causes Confusion",
  "Guaranteed Burn; activates Flash Fire",
  "KOs self and sharply lowers Target's Atk and Sp. Atk",
  "2x power when user has Poison, Paralysis, or Burn",
  "User focuses at start of turn; Fails if User takes damage",
  "2x power if target is Paralyzed; cures target of Paralysis",
  "Redirects all moves to user",
  "Calls attack depending on battle environment",
  "Raises Target Sp. Def and Target's Electric-Type attacks have 2x power next turn",
  "Target can't use status moves for 3-5 turns",
  "Ally's attack deals 1.5x damage this turn",
  "Swaps User's held item with Target's",
  "Copy Target's ability",
  "Restore 1/2 User's max HP to Target at end of next turn",
  "Use random move known by ally",
  "Heal 1/16 max HP per turn; prevents User from escaping",
  "Lowers User's Atk and Def",
  "Reflects status moves back at their user",
  "User replenishes last-used Held-Item",
  "2x power if User has been hit this turn",
  "Removes Light Screen/Reflect from Target's side of the field",
  "Causes sleep next turn",
  "Makes Target unable to use its held item",
  "Set Target's HP equal to User's",
  "Higher power the less damage User has taken",
  "Swaps User's Ability with Target's",
  "Target is prevented from using moves shared with the user",
  "Cures User of Burn, Poison, or Paralysis",
  "PP of attacker's move which causes User KO this turn is reduced to 0",
  "Snatch effect",
  "Increase power with Target's weight",
  "Secondary effect determined by battle environment",
  "1/3 damage recoil",
  "Guaranteed Confusion (Hit)",
  "High crit chance; may Burn (Hit)",
  "Halve Electric-Type move damage",
  "May Badly Poison (Hit)",
  "Changes Move Type to match weather",
  "Harshly Lowers User's Sp. Atk",
  "Lowers Atk and Def",
  "Raises User's Def and Sp. Def",
  "Can hit Target using Move with Move Effect IDs #155, #263 (Hit)",
  "Raises User's Atk and Def",
  "High crit chance, may Poison (Hit)",
  "Halves Fire-Type move damage",
  "Raises User's Sp. Atk and Sp. Def",
  "Raises User's Atk and Speed",
  "Changes User's Type to match Battle Environment",
  "Restores 1/2 max HP and loses Flying-Type",
  "Gravity effect",
  "Dark-Type Target loses Psychic immunity",
  "2x Damage if Target is asleep; Wakes Target",
  "Lowers User's Speed (Hit)",
  "Greater power the slower User is than Target",
  "KOs self and fully heals replacement",
  "2x power when Target is below 1/2 HP",
  "Power and Type determined by User's held berry; berry is consumed",
  "Can only hit Target which has used Protect/Detect this turn",
  "User consumes Target's berry and receives its effect",
  "2x Speed for User's party for 3 turns",
  "Sharply raises random stat",
  "Metal Burst effect",
  "Switches User out after dealing damage (Hit)",
  "Lowers User's Def and Sp. Def (Hit)",
  "2x Power if user moves after target",
  "2x damage if Target has already taken damage this turn",
  "Prevents the use of all items for Target",
  "Power and effect determined by User's held item",
  "Transfers User's status condition to Target",
  "Higher power the less PP the move has",
  "Blocks all sources of healing to the Target",
  "Higher power the more HP Target has",
  "Swaps Atk and Def stats",
  "Suppress Target's ability",
  "User's party immune to crits for 5 turns",
  "Fails if User moves after Target; Steals Target's move and uses it at 1.5x power",
  "User uses the last-used Move",
  "Swap Atk and Sp. Atk changes",
  "Swap Def and Sp. Def changes",
  "Higher power the more stat increases Target has",
  "Fails if User has not used all other known moves at least once",
  "Set ability to Insomnia",
  "Fails if Target selected a status move or has already moved; Moves first",
  "Sets toxic spikes; Stacks up to 2",
  "Swap stat changes",
  "Restore 1/16 max HP every turn",
  "Gives Ground immunity",
  "1/3 damage recoil and Thaws User; May cause Burn to Target (Hit)",
  "1/4 max HP recoil",
  "User charges, becomes invulnerable until attack next turn; vulnerable to Move Effect ID #257",
  "User charges, becomes invulnerable until attack next turn; vulnerable to Move Effect IDs #89, #222",
  "2x damage on targets using move with Move Effect ID #255",
  "Defog effect",
  "Reverses Turn Order for 5 turns; Ignores priority",
  "Always hits in Hail, may cause Freeze",
  "Traps Target; deals 1/16th max HP damage per turn; Can hit Targets using move with Move Effect ID #255",
  "1/3 damage recoil, may cause Paralysis (Hit)",
  "User charges, becomes invulnerable until attack next turn, may cause Paralysis",
  "Unused 264",
  "Harshly lowers Sp. Atk; fails if Target is not opposite gender",
  "Sets stealth rocks",
  "May cause Confusion; chance determined by Chatter sound sample",
  "Type matches held Plate",
  "1/2 damage recoil",
  "KOs self and Full Restores replacement",
  "May harshly lower Target's Sp. Def (Hit)",
  "User charges, becomes invulnerable until attack next turn; ignores Protect/Detect",
  "May cause Flinch and/or Burn; ignores Wonder Guard (Hit)",
  "May cause Flinch and/or Freeze (Hit)",
  "May cause Flinch and/or Paralysis (Hit)",
  "May raise User's Sp. Atk (Hit)",
];

const EVOLUTION_METHOD_NAMES = [
  "None",
  "Friendship220",
  "Friendship220_Day",
  "Friendship220_Night",
  "LevelingUp",
  "Trade",
  "Trade_HeldItem",
  "Item",
  "Atk_Greater_Def",
  "Atk_Equal_Def",
  "Def_Greater_Atk",
  "Personality1",
  "Personality2",
  "FreeSpaceCheck",
  "Shedinja",
  "BeautyThreshold",
  "ItemMale",
  "ItemFemale",
  "HeldItem_Day",
  "HeldItem_Night",
  "KnowsMove",
  "PartyPokemonPresence",
  "LevelingUp_Male",
  "LevelingUp_Female",
  "Loc_MtCoronet",
  "Loc_EternaForest",
  "Loc_Route217",
  "Loc_MossRock",
];

// HG-Engine keeps the vanilla method IDs through 26, then assigns newer
// evolution conditions to IDs that mean something else in other DS engines.
// Keep the method name in the export so downstream display never has to guess
// which numeric table a ROM used.
const HG_ENGINE_EVOLUTION_METHOD_NAMES = [
  ...EVOLUTION_METHOD_NAMES.slice(0, 27),
  "LevelingUp_Day",
  "LevelingUp_Night",
  "LevelingUp_Dusk",
  "LevelingUp_Rain",
  "KnowsMoveType",
  "PartyType_Dark",
  "Trade_SpecificPokemon",
  "LevelingUp_NatureAmped",
  "LevelingUp_NatureLowKey",
  "CriticalHits",
  "DamageTaken",
];

const EVOLUTION_PARAM_MEANING = {
  None: "Ignored",
  Friendship220: "Ignored",
  Friendship220_Day: "Ignored",
  Friendship220_Night: "Ignored",
  LevelingUp: "FromLevel",
  Trade: "Ignored",
  Trade_HeldItem: "ItemName",
  Item: "ItemName",
  Atk_Greater_Def: "FromLevel",
  Atk_Equal_Def: "FromLevel",
  Def_Greater_Atk: "FromLevel",
  Personality1: "FromLevel",
  Personality2: "FromLevel",
  FreeSpaceCheck: "FromLevel",
  Shedinja: "FromLevel",
  BeautyThreshold: "BeautyValue",
  ItemMale: "ItemName",
  ItemFemale: "ItemName",
  HeldItem_Day: "ItemName",
  HeldItem_Night: "ItemName",
  KnowsMove: "MoveName",
  PartyPokemonPresence: "PokemonName",
  LevelingUp_Male: "FromLevel",
  LevelingUp_Female: "FromLevel",
  Loc_MtCoronet: "Ignored",
  Loc_EternaForest: "Ignored",
  Loc_Route217: "Ignored",
  Loc_MossRock: "Ignored",
  LevelingUp_Day: "FromLevel",
  LevelingUp_Night: "FromLevel",
  LevelingUp_Dusk: "FromLevel",
  LevelingUp_Rain: "FromLevel",
  KnowsMoveType: "TypeName",
  PartyType_Dark: "FromLevel",
  Trade_SpecificPokemon: "PokemonName",
  LevelingUp_NatureAmped: "FromLevel",
  LevelingUp_NatureLowKey: "FromLevel",
  CriticalHits: "Count",
  DamageTaken: "DamageValue",
};

const EVOLUTION_METHOD_TO_DDEX = {
  None: "none",
  Friendship220: "levelFriendship",
  Friendship220_Day: "levelFriendshipDay",
  Friendship220_Night: "levelFriendshipNight",
  LevelingUp: "level",
  Trade: "trade",
  Trade_HeldItem: "tradeItem",
  Item: "useItem",
  Atk_Greater_Def: "levelAttackGreater",
  Atk_Equal_Def: "levelAttackEqual",
  Def_Greater_Atk: "levelAttackLess",
  Personality1: "levelPersonalityLow",
  Personality2: "levelPersonalityHigh",
  FreeSpaceCheck: "levelNinjask",
  Shedinja: "levelShedinja",
  BeautyThreshold: "beauty",
  ItemMale: "useItemMale",
  ItemFemale: "useItemFemale",
  HeldItem_Day: "levelHoldDay",
  HeldItem_Night: "levelHoldNight",
  KnowsMove: "levelMove",
  PartyPokemonPresence: "levelParty",
  LevelingUp_Male: "levelMale",
  LevelingUp_Female: "levelFemale",
  Loc_MtCoronet: "levelMtCoronet",
  Loc_EternaForest: "levelEternaForest",
  Loc_Route217: "levelRoute217",
  Loc_MossRock: "levelMossRock",
  LevelingUp_Day: "levelDay",
  LevelingUp_Night: "levelNight",
  LevelingUp_Dusk: "levelDusk",
  LevelingUp_Rain: "levelRain",
  KnowsMoveType: "levelMoveType",
  PartyType_Dark: "levelDarkParty",
  Trade_SpecificPokemon: "tradeSpecies",
  LevelingUp_NatureAmped: "levelNatureAmped",
  LevelingUp_NatureLowKey: "levelNatureLowKey",
  CriticalHits: "criticalHits",
  DamageTaken: "damageTaken",
};

const OW_3D_ENTRIES = new Set([
  91, 92, 93, 94, 95, 96, 101,
  102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116,
]);

class Reader {
  constructor(u8) {
    this.bytes = u8;
    this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    this.off = 0;
  }
  seek(off) { this.off = off; }
  skip(n) { this.off += n; }
  u8() { const v = this.dv.getUint8(this.off); this.off += 1; return v; }
  s8() { const v = this.dv.getInt8(this.off); this.off += 1; return v; }
  u16() { const v = this.dv.getUint16(this.off, true); this.off += 2; return v; }
  s16() { const v = this.dv.getInt16(this.off, true); this.off += 2; return v; }
  u32() { const v = this.dv.getUint32(this.off, true); this.off += 4; return v; }
  s32() { const v = this.dv.getInt32(this.off, true); this.off += 4; return v; }
}

function downloadTextFile(filename, text, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function fetchLines(path, log) {
  try {
    const url = resolveAssetUrl(path);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    return text.split(/\r?\n/);
  } catch (e) {
    if (log) log(`[warn] Failed to read ${path}: ${e?.message || e}`);
    return [];
  }
}

function isReplacementCandidateName(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  if (text === "-----") return false;
  return true;
}

async function loadTrainerClassGenderTable(family, log) {
  const fallbackPath = family === "Plat" ? "./vanilla_texts/plat_genders.txt" : "./vanilla_texts/hgss_genders.txt";
  const lines = await fetchLines(fallbackPath, log);
  const table = [];
  for (let i = 0; i < lines.length; i += 1) {
    const raw = String(lines[i] || "").trim();
    if (!raw) continue;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) continue;
    table[i] = parsed;
  }
  if (table.length && log) {
    log(`Loaded trainer gender table from ${fallbackPath} (${table.length} entries).`);
  }
  return table;
}

function buildReplacementMap(
  vanillaNames,
  romNames,
  {
    log,
    label,
    normalizeKey = (value) => String(value || "").trim(),
    normalizeValue = (value) => String(value || "").trim(),
    normalizeCompare = (value) => String(value || "").trim(),
    caseInsensitiveKeys = false,
  } = {}
) {
  const replacements = {};
  const seenByLookupKey = new Map();
  const max = Math.min(vanillaNames.length, romNames.length);
  for (let i = 0; i < max; i += 1) {
    const vanilla = normalizeKey(vanillaNames[i]);
    const current = normalizeValue(romNames[i]);
    if (!isReplacementCandidateName(vanilla) || !isReplacementCandidateName(current)) continue;
    if (normalizeCompare(vanilla) === normalizeCompare(current)) continue;
    const lookupKey = caseInsensitiveKeys ? vanilla.toLowerCase() : vanilla;
    const existingKey = seenByLookupKey.get(lookupKey);
    if (existingKey) {
      if (replacements[existingKey] !== current && log) {
        log(`[warn] Conflicting ${label || "name"} replacement for "${vanilla}" at index ${i}; keeping "${replacements[existingKey]}", ignoring "${current}".`);
      }
      continue;
    }
    replacements[vanilla] = current;
    seenByLookupKey.set(lookupKey, vanilla);
  }
  return replacements;
}

function normalizeBackupPokemonName(value) {
  let text = String(value || "").trim();
  if (!text) return "";
  text = text.replace(/\s+-\s+/g, "-");

  let suffix = "";
  if (/-Glitched$/i.test(text)) {
    suffix = "-Glitched";
    text = text.replace(/-Glitched$/i, "");
  }

  if (/^burmy-sandy$/i.test(text)) {
    text = "Burmy";
  }

  text = normalizePokemonNamePunctuation(text);

  if (/^nidoran(?:-?f|♀)$/i.test(text)) {
    text = "Nidoran-F";
  } else if (/^nidoran(?:-?m|♂)$/i.test(text)) {
    text = "Nidoran-M";
  }

  if (/^porygon-z$/i.test(text)) {
    text = "Porygon-Z";
  } else {
    try {
      if (typeof BattlePokedex !== "undefined") {
        const entry =
          BattlePokedex[text] ||
          BattlePokedex[String(text)] ||
          BattlePokedex[toID(text)];
        if (entry && entry.name) {
          text = entry.name;
        }
      }
    } catch {
      // fall through to raw text
    }
  }

  if (/^burmy-sandy$/i.test(text)) {
    text = "Burmy";
  }

  return `${normalizePokemonNamePunctuation(text)}${suffix}`;
}

function canonicalizeExportSpeciesName(value) {
  let text = String(value || "").trim();
  if (!text) return "";
  text = normalizePokemonNamePunctuation(text);
  if (/^nidoran(?:-?f|♀)$/i.test(text)) return "Nidoran-F";
  if (/^nidoran(?:-?m|♂)$/i.test(text)) return "Nidoran-M";
  try {
    if (typeof BattlePokedex !== "undefined") {
      const entry =
        BattlePokedex[text] ||
        BattlePokedex[String(text)] ||
        BattlePokedex[toID(text)];
      if (entry && entry.name) text = entry.name;
    }
  } catch {
    // fall through to raw text
  }
  return normalizePokemonNamePunctuation(text);
}

function normalizePokemonNamePunctuation(value) {
  return String(value || "")
    .replace(/\bFarfetch'd\b/gi, (match) => `${match.slice(0, -2)}’d`)
    .replace(/\bSirfetch'd\b/gi, (match) => `${match.slice(0, -2)}’d`);
}

function normalizeBackupSetGender(value) {
  const text = String(value || "").trim();
  if (!text) return value;
  if (/^m$/i.test(text) || /^male$/i.test(text)) return "Male";
  if (/^f$/i.test(text) || /^female$/i.test(text)) return "Female";
  return value;
}

const BACKUP_MOVE_NAME_REPLACEMENTS = {
  Bubblebeam: "Bubble Beam",
  Doubleslap: "Double Slap",
  Solarbeam: "Solar Beam",
  Sonicboom: "Sonic Boom",
  Poisonpowder: "Poison Powder",
  Thunderpunch: "Thunder Punch",
  Thundershock: "Thunder Shock",
  Ancientpower: "Ancient Power",
  Extremespeed: "Extreme Speed",
  Dragonbreath: "Dragon Breath",
  Dynamicpunch: "Dynamic Punch",
  Grasswhistle: "Grass Whistle",
  Featherdance: "Feather Dance",
  "Faint Attack": "Feint Attack",
  Smellingsalt: "Smelling Salts",
  "Roar Of Time": "Roar of Time",
  "U-Turn": "U-turn",
  "V-Create": "V-create",
  "Sand-Attack": "Sand Attack",
  Selfdestruct: "Self-Destruct",
  Softboiled: "Soft-Boiled",
  Vicegrip: "Vise Grip",
  "Hi Jump Kick": "High Jump Kick",
};

const BACKUP_ITEM_NAME_REPLACEMENTS = {
  BlackGlasses: "Black Glasses",
  BrightPowder: "Bright Powder",
  NeverMeltIce: "Never-Melt Ice",
  SilverPowder: "Silver Powder",
  TwistedSpoon: "Twisted Spoon",
};

const BACKUP_MOVE_NAME_REPLACEMENTS_LOWER = Object.keys(BACKUP_MOVE_NAME_REPLACEMENTS).reduce((acc, key) => {
  acc[key.toLowerCase()] = BACKUP_MOVE_NAME_REPLACEMENTS[key];
  return acc;
}, {});

const HIDDEN_POWER_MOVE_TYPES = [
  "Bug",
  "Dark",
  "Dragon",
  "Electric",
  "Fairy",
  "Fighting",
  "Fire",
  "Flying",
  "Ghost",
  "Grass",
  "Ground",
  "Ice",
  "Poison",
  "Psychic",
  "Rock",
  "Steel",
  "Water",
];

const HIDDEN_POWER_MOVE_TYPES_BY_ID = HIDDEN_POWER_MOVE_TYPES.reduce((acc, typeName) => {
  acc[toID(typeName)] = typeName;
  return acc;
}, {});

function normalizeHiddenPowerMoveName(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return text;
  const spacedMatch = text.match(/^(?:hp|hidden power)\s+(.+)$/i);
  if (spacedMatch) {
    const typeName = spacedMatch[1].replace(/^\[|\]$/g, "").trim();
    const typeId = toID(typeName);
    return `HP ${HIDDEN_POWER_MOVE_TYPES_BY_ID[typeId] || titleCaseWord(typeName)}`;
  }
  const compactId = toID(text);
  for (const [typeId, typeName] of Object.entries(HIDDEN_POWER_MOVE_TYPES_BY_ID)) {
    if (compactId === `hp${typeId}` || compactId === `hiddenpower${typeId}`) {
      return `HP ${typeName}`;
    }
  }
  return text;
}

const BACKUP_ITEM_NAME_REPLACEMENTS_LOWER = Object.keys(BACKUP_ITEM_NAME_REPLACEMENTS).reduce((acc, key) => {
  acc[key.toLowerCase()] = BACKUP_ITEM_NAME_REPLACEMENTS[key];
  return acc;
}, {});

export function normalizeBackupMoveName(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (Object.prototype.hasOwnProperty.call(BACKUP_MOVE_NAME_REPLACEMENTS, text)) {
    return BACKUP_MOVE_NAME_REPLACEMENTS[text];
  }
  const lowered = text.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(BACKUP_MOVE_NAME_REPLACEMENTS_LOWER, lowered)) {
    return BACKUP_MOVE_NAME_REPLACEMENTS_LOWER[lowered];
  }
  return normalizeHiddenPowerMoveName(text);
}

function normalizeBackupItemName(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  if (Object.prototype.hasOwnProperty.call(BACKUP_ITEM_NAME_REPLACEMENTS, text)) {
    return BACKUP_ITEM_NAME_REPLACEMENTS[text];
  }
  const lowered = text.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(BACKUP_ITEM_NAME_REPLACEMENTS_LOWER, lowered)) {
    return BACKUP_ITEM_NAME_REPLACEMENTS_LOWER[lowered];
  }
  return text;
}

const HGE_SAVE_SPECIES_NAMES_BY_ID = {
  496: "deoxysattack",
  497: "deoxysdefense",
  498: "deoxysspeed",
  499: "wormadamsandy",
  500: "wormadamtrashy",
  501: "giratinaorigin",
  502: "shayminsky",
  503: "rotomheat",
  504: "rotomwash",
  505: "rotomfrost",
  506: "rotomfan",
  507: "rotommow",
};

const HGE_SAVE_SPECIES_NAME_REPLACEMENTS = {
  flechinder: "fletchinder",
  crabomnabl: "crabominable",
  blacefalon: "blacephalon",
  corvsquire: "corvisquire",
  corviknite: "corviknight",
  baraskewda: "barraskewda",
  centskorch: "centiskorch",
  poltegeist: "polteageist",
  stonjorner: "stonjourner",
  basclegion: "basculegion",
  mewscarada: "meowscarada",
  squawkbily: "squawkabilly",
  kilowatrel: "kilowattrel",
  bramblgast: "brambleghast",
  dudunspars: "dudunsparce",
  brutebonet: "brutebonnet",
  fluttrmane: "fluttermane",
  slithrwing: "slitherwing",
  sandyshock: "sandyshocks",
  ironneck: "ironjugulis",
  roarinmoon: "roaringmoon",
  ironvalor: "ironvaliant",
  walkngwake: "walkingwake",
  polchgeist: "poltchageist",
  fezanditi: "fezandipiti",
  gouginfire: "gougingfire",
  ironbolder: "ironboulder",
};

const HGE_CALC_SPECIES_DISPLAY_NAMES = {
  deoxysattack: "Deoxys-Attack",
  deoxysdefense: "Deoxys-Defense",
  deoxysspeed: "Deoxys-Speed",
  wormadamsandy: "Wormadam-Sandy",
  wormadamtrashy: "Wormadam-Trash",
  giratinaorigin: "Giratina-Origin",
  shayminsky: "Shaymin-Sky",
  rotomheat: "Rotom-Heat",
  rotomwash: "Rotom-Wash",
  rotomfrost: "Rotom-Frost",
  rotomfan: "Rotom-Fan",
  rotommow: "Rotom-Mow",
  fletchinder: "Fletchinder",
  aegislash: "Aegislash-Shield",
  crabominable: "Crabominable",
  blacephalon: "Blacephalon",
  corvisquire: "Corvisquire",
  corviknight: "Corviknight",
  barraskewda: "Barraskewda",
  centiskorch: "Centiskorch",
  polteageist: "Polteageist",
  stonjourner: "Stonjourner",
  basculegion: "Basculegion",
  meowscarada: "Meowscarada",
  squawkabilly: "Squawkabilly",
  kilowattrel: "Kilowattrel",
  brambleghast: "Brambleghast",
  dudunsparce: "Dudunsparce",
  brutebonnet: "Brute Bonnet",
  fluttermane: "Flutter Mane",
  slitherwing: "Slither Wing",
  sandyshocks: "Sandy Shocks",
  ironjugulis: "Iron Jugulis",
  roaringmoon: "Roaring Moon",
  ironvaliant: "Iron Valiant",
  walkingwake: "Walking Wake",
  poltchageist: "Poltchageist",
  fezandipiti: "Fezandipiti",
  gougingfire: "Gouging Fire",
  ironboulder: "Iron Boulder",
};

function normalizeHgeSaveSpeciesName(name, index) {
  if (Object.prototype.hasOwnProperty.call(HGE_SAVE_SPECIES_NAMES_BY_ID, index)) {
    return HGE_SAVE_SPECIES_NAMES_BY_ID[index];
  }
  const speciesId = toID(normalizeBackupPokemonName(name));
  return HGE_SAVE_SPECIES_NAME_REPLACEMENTS[speciesId] || speciesId;
}

function canonicalizeHgeExportSpeciesName(name, index) {
  const speciesId = normalizeHgeSaveSpeciesName(name, index);
  return HGE_CALC_SPECIES_DISPLAY_NAMES[speciesId] ||
    canonicalizeExportSpeciesName(speciesId);
}

function normalizeSaveDexDisplayName(collectionName, name, normalize) {
  const text = normalize(name);
  if (!text) return "";
  const collection =
    typeof window !== "undefined" && window[collectionName]
      ? window[collectionName]
      : null;
  const entry = collection && collection[toID(text)];
  return entry && entry.name ? entry.name : text;
}

function normalizeName(value) {
  if (!value) return "";
  return String(value)
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+/g, "");
}

function parseNumeric(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (/^0x[0-9a-f]+$/i.test(raw)) {
    const parsed = Number.parseInt(raw, 16);
    return Number.isNaN(parsed) ? null : parsed;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function groupEventOverworldsByEventFileID(eventOverworlds) {
  const grouped = {};
  for (const entry of eventOverworlds) {
    const key = String(entry.EventFileID);
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(entry);
  }
  return grouped;
}

function groupHiddenItemEventsByEventFileID(hiddenItemEvents) {
  const grouped = {};
  for (const entry of hiddenItemEvents) {
    const key = String(entry.EventFileID);
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(entry);
  }
  return grouped;
}

function parseScriptText(text, options = {}) {
  if (!text) return null;
  const lines = text.split(/\r?\n/);

  const blocks = [];
  const commonScriptIds = Array.isArray(options.commonScriptIds) && options.commonScriptIds.length
    ? options.commonScriptIds
    : [2016, 2044];
  const commonScriptRegex = new RegExp(`^CommonScript\\s+(${commonScriptIds.join("|")})\\b`, "i");
  const byId = new Map();
  let current = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const scriptMatch = /^\s*Script\s+(\d+):\s*$/i.exec(line);
    const functionMatch = /^\s*Function\s+(\d+):\s*$/i.exec(line);
    if (scriptMatch || functionMatch) {
      if (current) {
        current.end = i - 1;
        blocks.push(current);
      }
      const type = scriptMatch ? "script" : "function";
      const id = Number.parseInt((scriptMatch || functionMatch)[1], 10);
      current = { type, id, start: i, end: lines.length - 1 };
      byId.set(`${type}:${id}`, current);
    }
  }
  if (current) blocks.push(current);

  const lineToBlock = new Array(lines.length).fill(null);
  for (const block of blocks) {
    for (let i = block.start; i <= block.end && i < lines.length; i += 1) {
      lineToBlock[i] = block;
    }
  }

  const reverseFunctionCallers = new Map();
  const functionRefRegex = /\b(?:Jump\w*|Call\w*)\b.*\bFunction#(\d+)\b/i;
  const useScriptRegex = /\bUseScript_#(\d+)\b/i;
  const commonScriptItemVarIds = new Set([0x8004, 32772]);
  const commonScriptQuantityVarIds = new Set([0x8005, 32773]);

  function parseSetVarLine(rawLine) {
    const match = /^\s*SetVar\s+([^\s]+)\s+([^\s]+)\s*$/i.exec(rawLine);
    if (!match) return null;
    return {
      varId: parseNumeric(match[1]),
      value: parseNumeric(match[2]),
    };
  }

  function addReverseFunctionEdge(targetFn, callerBlock) {
    if (!reverseFunctionCallers.has(targetFn)) {
      reverseFunctionCallers.set(targetFn, new Set());
    }
    reverseFunctionCallers.get(targetFn).add(callerBlock);
  }

  function directScriptTargetsForFunction(block) {
    const targets = [];
    for (let i = block.start; i <= block.end; i += 1) {
      const line = lines[i].trim();
      if (!line) continue;
      const m = useScriptRegex.exec(line);
      if (m) {
        const scriptId = Number.parseInt(m[1], 10);
        if (!Number.isNaN(scriptId)) targets.push(scriptId);
      }
    }
    return targets;
  }

  for (const block of blocks) {
    for (let i = block.start; i <= block.end; i += 1) {
      const line = lines[i].trim();
      if (!line) continue;
      const functionRef = functionRefRegex.exec(line);
      if (functionRef) {
        const targetFn = Number.parseInt(functionRef[1], 10);
        if (!Number.isNaN(targetFn)) addReverseFunctionEdge(targetFn, block);
      }
    }
  }

  function findOriginScriptForLine(lineIndex) {
    const startBlock = lineToBlock[lineIndex];
    if (!startBlock) return null;
    if (startBlock.type === "script") return startBlock.id;

    const queue = [startBlock];
    const seen = new Set([`${startBlock.type}:${startBlock.id}`]);
    while (queue.length > 0) {
      const block = queue.shift();
      if (block.type === "script") return block.id;
      for (const scriptId of directScriptTargetsForFunction(block)) {
        if (!Number.isNaN(scriptId)) return scriptId;
      }
      const callers = reverseFunctionCallers.get(block.id);
      if (!callers) continue;
      for (const caller of callers) {
        const key = `${caller.type}:${caller.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          queue.push(caller);
        }
      }
    }
    return null;
  }

  const found = [];
  const trainerBattles = [];
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line) continue;

    const commonScriptMatch = commonScriptRegex.exec(line);
    if (commonScriptMatch) {
      let itemId = null;
      let quantity = null;
      for (let j = i - 1; j >= 0; j -= 1) {
        const setVar = parseSetVarLine(lines[j]);
        if (!setVar) continue;
        if (itemId === null && commonScriptItemVarIds.has(setVar.varId)) itemId = setVar.value;
        if (quantity === null && commonScriptQuantityVarIds.has(setVar.varId)) quantity = setVar.value;
        if (itemId !== null && quantity !== null) break;
      }
      if (itemId !== null) {
        found.push({
          source: "commonScript",
          itemId,
          quantity,
          lineIndex: i,
          originScriptNumber: findOriginScriptForLine(i),
        });
      }
      continue;
    }

    const giveItemMatch = /^\s*GiveItem\s+([^\s,]+)[\s,]+([^\s,]+)[\s,]+([^\s,]+)/i.exec(line);
    if (giveItemMatch) {
      const var1 = giveItemMatch[1];
      if (/^ITEM_/i.test(var1)) {
        const cleaned = normalizeName(var1.replace(/^ITEM_/i, ""));
        found.push({
          source: "giveItemNamed",
          itemName: cleaned,
          lineIndex: i,
          originScriptNumber: findOriginScriptForLine(i),
        });
      }
    }

    const trainerBattleMatch = /^\s*TrainerBattle\s+([^\s,]+)/i.exec(line);
    if (trainerBattleMatch) {
      const trainerToken = String(trainerBattleMatch[1] || "").trim();
      const suffixMatch = /_(\d+)$/.exec(trainerToken);
      if (suffixMatch) {
        const trainerId = Number.parseInt(suffixMatch[1], 10);
        if (!Number.isNaN(trainerId)) {
          trainerBattles.push({
            source: "trainerBattle",
            trainerToken,
            trainerId,
            lineIndex: i,
            originScriptNumber: findOriginScriptForLine(i),
          });
        }
      }
    }
  }

  return { found, trainerBattles };
}

function extractScriptTutorData(scriptsTextMap, pokemonNames, { moveNames } = {}) {
  const bySpecies = new Map();
  const byScript = new Map();
  const byScriptSpecies = new Map();
  if (!scriptsTextMap || scriptsTextMap.size === 0) return { bySpecies, byScript, byScriptSpecies };

  const moveNameIndex = new Map();
  if (Array.isArray(moveNames)) {
    for (const name of moveNames) {
      const key = toID(name);
      if (key && !moveNameIndex.has(key)) moveNameIndex.set(key, name);
    }
  }

  const moveDex = typeof window !== "undefined" ? window.BattleMovedex : null;
  const moveTokenRegex = /\bMOVE_[A-Z0-9_]+\b/i;

  function resolveMoveName(moveToken) {
    if (!moveToken) return null;
    const key = toID(moveToken.replace(/^MOVE_/i, ""));
    if (!key) return null;
    const dexName = moveDex && moveDex[key] && moveDex[key].name;
    if (dexName) return dexName;
    const indexed = moveNameIndex.get(key);
    if (indexed) return indexed;
    const raw = moveToken.replace(/^MOVE_/i, "").replace(/_/g, " ").toLowerCase();
    return raw.replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }

  for (const [scriptId, text] of scriptsTextMap.entries()) {
    if (!text) continue;
    const lines = text.split(/\r?\n/);
    let currentFunction = null;
    const functionMoves = new Map();
    const functionMatched = new Map();

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const fnMatch = /^\s*Function\s+(\d+):\s*$/i.exec(line);
      if (fnMatch) {
        currentFunction = Number.parseInt(fnMatch[1], 10);
        continue;
      }
      const moveMatch = /^\s*ChangePartyPokemonMove\b/i.exec(line);
      if (!moveMatch || currentFunction == null) continue;
      const tokenMatch = moveTokenRegex.exec(line);
      if (!tokenMatch) continue;
      const moveName = resolveMoveName(tokenMatch[0]);
      if (!moveName) continue;
      if (!functionMoves.has(currentFunction)) functionMoves.set(currentFunction, new Set());
      functionMoves.get(currentFunction).add(moveName);
    }

    if (functionMoves.size === 0) continue;

    const scriptMoves = new Set();
    for (const set of functionMoves.values()) {
      for (const moveName of set) scriptMoves.add(moveName);
    }
    if (scriptMoves.size > 0) byScript.set(scriptId, scriptMoves);

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim();
      const jumpMatch = /^\s*JumpIf\s+EQUAL\s+Function#(\d+)\b/i.exec(line);
      if (!jumpMatch) continue;
      const fnId = Number.parseInt(jumpMatch[1], 10);
      if (Number.isNaN(fnId)) continue;
      const moves = functionMoves.get(fnId);
      if (!moves || moves.size === 0) continue;

      let pokemonId = null;
      for (let j = i - 1; j >= 0; j -= 1) {
        const prev = lines[j];
        if (/^\s*(Function|Script)\s+\d+:\s*$/i.test(prev)) break;
        const cmpMatch = /^\s*CompareVarValue\s+(0x800[0-9a-fA-F]+)\s+([^\s]+)\s*$/i.exec(prev);
        if (cmpMatch) {
          const parsedId = parseNumeric(cmpMatch[2]);
          if (parsedId !== null && parsedId >= 0 && parsedId < pokemonNames.length) {
            pokemonId = parsedId;
          }
          break;
        }
      }

      if (pokemonId == null) continue;
      if (!bySpecies.has(pokemonId)) bySpecies.set(pokemonId, new Set());
      const dest = bySpecies.get(pokemonId);
      for (const moveName of moves) dest.add(moveName);

      if (!byScriptSpecies.has(scriptId)) byScriptSpecies.set(scriptId, new Map());
      const byMon = byScriptSpecies.get(scriptId);
      if (!byMon.has(pokemonId)) byMon.set(pokemonId, new Set());
      const destByScript = byMon.get(pokemonId);
      for (const moveName of moves) destByScript.add(moveName);
      functionMatched.set(fnId, true);
    }

    const unresolved = [];
    for (const [fnId, moves] of functionMoves.entries()) {
      if (functionMatched.get(fnId)) continue;
      for (const moveName of moves) unresolved.push(moveName);
    }
    if (unresolved.length) {
      // Suppress verbose tutor-resolution debug output during ROM load.
    }
  }

  return { bySpecies, byScript, byScriptSpecies };
}

function extractPlatinumScriptedRockSmashEncounters(scriptsTextMap, pokemonNames, { log } = {}) {
  if (!scriptsTextMap || scriptsTextMap.size === 0) return null;

  const speciesByScriptToken = new Map();
  for (let i = 0; i < pokemonNames.length; i += 1) {
    const name = pokemonNames[i];
    if (!name || name === "-----") continue;
    speciesByScriptToken.set(`SPECIES_${formatStringForScripting(name)}`, canonicalizeExportSpeciesName(name));
  }

  function parseBlocks(text) {
    const lines = String(text || "").split(/\r?\n/);
    const blocks = [];
    const byKey = new Map();
    let current = null;

    function finishBlock(end) {
      if (!current) return;
      current.end = end;
      current.lines = lines.slice(current.start + 1, current.end + 1);
      blocks.push(current);
      byKey.set(`${current.type}:${current.id}`, current);
    }

    for (let i = 0; i < lines.length; i += 1) {
      const scriptMatch = /^\s*Script\s+(\d+):\s*$/i.exec(lines[i]);
      const functionMatch = /^\s*Function\s+(\d+):\s*$/i.exec(lines[i]);
      if (!scriptMatch && !functionMatch) continue;
      finishBlock(i - 1);
      current = {
        type: scriptMatch ? "script" : "function",
        id: Number.parseInt((scriptMatch || functionMatch)[1], 10),
        start: i,
        end: lines.length - 1,
        lines: [],
      };
    }
    finishBlock(lines.length - 1);
    return { blocks, byKey };
  }

  function collectReachableWildBattles(parsed, startBlocks) {
    const queue = startBlocks.slice();
    const seen = new Set();
    const wilds = [];
    const wildKeys = new Set();

    while (queue.length > 0) {
      const block = queue.shift();
      const blockKey = `${block.type}:${block.id}`;
      if (seen.has(blockKey)) continue;
      seen.add(blockKey);

      for (const rawLine of block.lines) {
        const line = rawLine.trim();
        if (!line) continue;

        const wildMatch = /^\s*WildBattle\s+(SPECIES_[A-Z0-9_]+)\s+([^\s]+)\s*$/i.exec(line);
        if (wildMatch) {
          const speciesToken = wildMatch[1].toUpperCase();
          const level = parseNumeric(wildMatch[2]);
          const speciesName =
            speciesByScriptToken.get(speciesToken) ||
            canonicalizeExportSpeciesName(speciesToken.replace(/^SPECIES_/i, "").replace(/_/g, " "));
          const key = `${speciesName}|${level ?? ""}`;
          if (!wildKeys.has(key)) {
            wildKeys.add(key);
            wilds.push({
              s: speciesName,
              mn: level ?? 0,
            });
          }
        }

        const functionRefs = line.matchAll(/\b(?:Jump\w*|Call\w*)\b.*?\bFunction#(\d+)\b/gi);
        for (const ref of functionRefs) {
          const fnId = Number.parseInt(ref[1], 10);
          if (Number.isNaN(fnId)) continue;
          const target = parsed.byKey.get(`function:${fnId}`);
          if (target) queue.push(target);
        }
      }
    }

    return wilds;
  }

  const candidates = [];
  for (const [scriptFileId, text] of scriptsTextMap.entries()) {
    if (!/\bCMD_670\s+1\b/i.test(text) || !/\bCreateJournalData\s+24\b/i.test(text)) continue;
    const parsed = parseBlocks(text);
    const startBlocks = parsed.blocks.filter((block) => {
      const body = block.lines.join("\n");
      return /\bCMD_670\s+1\b/i.test(body) && /\bCreateJournalData\s+24\b/i.test(body);
    });
    if (!startBlocks.length) continue;

    const encs = collectReachableWildBattles(parsed, startBlocks);
    if (!encs.length) continue;
    candidates.push({ scriptFileId, encs });
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => b.encs.length - a.encs.length || Number(a.scriptFileId) - Number(b.scriptFileId));
  const best = candidates[0];
  const rates = best.encs.map(() => 1);
  if (log) {
    log(`Platinum scripted Rock Smash encounters: script=${best.scriptFileId}, slots=${best.encs.length}`);
  }
  return {
    scriptFileId: Number(best.scriptFileId),
    encs: best.encs,
    rates,
  };
}

function getPlatinumRockSmashLocationKeys(mapHeaders, groupedEventOverworlds, locationNamesRaw) {
  const wildLocationKeys = new Set();
  const standaloneLocationNameIds = new Set();
  let totalHeaders = 0;
  for (const header of mapHeaders) {
    const eventFileID = parseNumeric(header.EventFileID);
    if (!Number.isFinite(eventFileID)) continue;
    const overworlds = groupedEventOverworlds[String(eventFileID)] || [];
    const hasRockSmashObject = overworlds.some((entry) => {
      const owSpriteID = parseNumeric(entry.OwSpriteID ?? entry.owSpriteID);
      const overlayTableEntry = parseNumeric(entry.OverlayTableEntry ?? entry.OverworldTableEntry ?? entry.overworldTableEntry);
      return owSpriteID === 0x53 || overlayTableEntry === 0x53;
    });
    if (!hasRockSmashObject) continue;
    totalHeaders += 1;
    const locationNameId = parseNumeric(header.MapNameIndexInTextArchive);
    if (!Number.isFinite(locationNameId) || locationNameId < 0 || locationNameId >= locationNamesRaw.length) {
      continue;
    }
    const wildId = parseNumeric(header.WildPokemonFileID);
    if (Number.isFinite(wildId) && wildId !== 65535) {
      wildLocationKeys.add(`${wildId}|${locationNameId}`);
    } else {
      standaloneLocationNameIds.add(locationNameId);
    }
  }
  return { wildLocationKeys, standaloneLocationNameIds, totalHeaders };
}

function getOverworldEntityForScript(eventOverworldEntries, scriptNumber) {
  if (scriptNumber === null || scriptNumber === undefined) return null;
  const entry = eventOverworldEntries.find(
    (row) => parseNumeric(row.ScriptNumber) === parseNumeric(scriptNumber)
  );
  if (!entry) return null;
  return {
    overworldTableEntry:
      entry.OverlayTableEntry ?? entry.OverworldTableEntry ?? entry.overworldTableEntry ?? null,
    overworldIndex: entry.OverworldIndex ?? null,
    owSpriteID: entry.OwSpriteID ?? entry.owSpriteID ?? null,
    orientation: entry.Orientation ?? entry.orientation ?? null,
    scriptNumber: parseNumeric(entry.ScriptNumber),
  };
}

function buildItemLocationIndex(
  groupedEventOverworlds,
  groupedHiddenItemEvents,
  mapHeaders,
  itemNamesRaw,
  locationNamesRaw,
  scriptsTextMap,
  options = {}
) {
  const itemData = {};
  const dedupe = new Set();
  let eventScriptCount = 0;
  let hiddenItemCount = 0;
  let scriptParseCount = 0;
  let scriptFileFoundCount = 0;
  let scriptFileMissingCount = 0;
  function addRecord(itemNameRaw, locationRaw, payload) {
    const itemName = normalizeName(itemNameRaw);
    const locationName = normalizeName(locationRaw);
    if (!itemName || !locationName) return;

    if (!itemData[itemName]) {
      itemData[itemName] = { itemName, records: [] };
    }

    const key = [
      itemName,
      locationName,
      payload.foundMethod,
      payload.eventFileID,
      payload.headerID,
      payload.scriptFileID,
      payload.scriptNumber,
      payload.overworldTableEntry,
      payload.overworldIndex,
    ].join("|");

    if (dedupe.has(key)) return;
    dedupe.add(key);

    const record = {
      locationName,
      locationRaw,
      foundMethod: payload.foundMethod,
      headerID: payload.headerID,
      eventFileID: payload.eventFileID,
      scriptFileID: payload.scriptFileID,
      scriptNumber: payload.scriptNumber ?? null,
      overworldTableEntry: payload.overworldTableEntry ?? null,
      overworldIndex: payload.overworldIndex ?? null,
      owSpriteID: payload.owSpriteID ?? null,
      orientation: payload.orientation ?? null,
      quantity: payload.quantity ?? null,
      hiddenItemScriptIndex: payload.hiddenItemScriptIndex ?? null,
      hiddenItemFlag: payload.hiddenItemFlag ?? null,
      hiddenItemRange: payload.hiddenItemRange ?? null,
      xCoord: payload.xCoord ?? null,
      yCoord: payload.yCoord ?? null,
      zPosition: payload.zPosition ?? null,
      source: payload.source,
    };
    itemData[itemName].records.push(record);
    if (payload.foundMethod === "event_script_number") eventScriptCount += 1;
    if (payload.foundMethod === "hidden_item") hiddenItemCount += 1;
    if (payload.foundMethod === "script_parse") scriptParseCount += 1;
  }

  for (const mapHeader of mapHeaders) {
    const headerID = parseNumeric(mapHeader.HeaderID);
    const eventFileID = String(mapHeader.EventFileID);
    const scriptFileIDRaw = parseNumeric(mapHeader.ScriptFileID);
    const scriptFileID = scriptFileIDRaw !== null ? (scriptFileIDRaw & 0xFFFF) : null;
    const mapNameIndex = parseNumeric(mapHeader.MapNameIndexInTextArchive);

    const locationRaw =
      mapNameIndex !== null && mapNameIndex >= 0 && mapNameIndex < locationNamesRaw.length
        ? locationNamesRaw[mapNameIndex]
        : `unknown_location_${mapNameIndex}`;

    const eventEntries = groupedEventOverworlds[eventFileID] || [];
    const hiddenItemEntries = groupedHiddenItemEvents[eventFileID] || [];

    for (const entry of eventEntries) {
      const scriptNumber = parseNumeric(entry.ScriptNumber);
      if (scriptNumber === null) continue;
      if (scriptNumber >= GEN4_VISIBLE_ITEM_SCRIPT_OFFSET && scriptNumber < GEN4_HIDDEN_ITEM_SCRIPT_OFFSET) {
        const itemIndex = scriptNumber - GEN4_VISIBLE_ITEM_SCRIPT_OFFSET;
        if (itemIndex >= 0 && itemIndex < itemNamesRaw.length) {
          const itemRaw = itemNamesRaw[itemIndex];
          addRecord(itemRaw, locationRaw, {
            foundMethod: "event_script_number",
            source: "event_overworld",
            headerID,
            eventFileID,
            scriptFileID,
            scriptNumber,
            overworldTableEntry:
              entry.OverlayTableEntry ?? entry.OverworldTableEntry ?? entry.overworldTableEntry ?? null,
            overworldIndex: entry.OverworldIndex ?? null,
            owSpriteID: entry.OwSpriteID ?? entry.owSpriteID ?? null,
            orientation: entry.Orientation ?? entry.orientation ?? null,
          });
        }
      }
    }

    for (const entry of hiddenItemEntries) {
      const itemIndex = parseNumeric(entry.ItemID);
      if (itemIndex === null || itemIndex < 0 || itemIndex >= itemNamesRaw.length) continue;
      const itemRaw = itemNamesRaw[itemIndex];
      addRecord(itemRaw, locationRaw, {
        foundMethod: "hidden_item",
        source: "hidden_spawnable",
        headerID,
        eventFileID,
        scriptFileID,
        scriptNumber: parseNumeric(entry.ScriptNumber),
        hiddenItemScriptIndex: parseNumeric(entry.HiddenItemScriptIndex),
        hiddenItemFlag: parseNumeric(entry.HiddenItemFlag),
        hiddenItemRange: parseNumeric(entry.Range),
        quantity: parseNumeric(entry.Quantity),
        xCoord: parseNumeric(entry.XCoord),
        yCoord: parseNumeric(entry.YCoord),
        zPosition: parseNumeric(entry.ZPosition),
        overworldTableEntry: null,
        overworldIndex: parseNumeric(entry.SpawnableIndex),
        owSpriteID: null,
        orientation: null,
      });
    }

    if (scriptFileID === null) continue;
    const scriptText = scriptsTextMap.get(scriptFileID);
    if (scriptText) scriptFileFoundCount += 1;
    else scriptFileMissingCount += 1;
    const parsed = parseScriptText(scriptText, { commonScriptIds: options.commonScriptIds });
    if (!parsed) continue;

    for (const found of parsed.found) {
      let itemRaw = null;
      if (found.source === "commonScript") {
        const idx = found.itemId;
        if (idx !== null && idx >= 0 && idx < itemNamesRaw.length) {
          itemRaw = itemNamesRaw[idx];
        }
      } else if (found.source === "giveItemNamed") {
        itemRaw = found.itemName;
      }
      if (!itemRaw) continue;

      const ow = getOverworldEntityForScript(eventEntries, found.originScriptNumber);
      addRecord(itemRaw, locationRaw, {
        foundMethod: "script_parse",
        source: found.source,
        headerID,
        eventFileID,
        scriptFileID,
        scriptNumber: found.originScriptNumber,
        overworldTableEntry: ow ? ow.overworldTableEntry : null,
        overworldIndex: ow ? ow.overworldIndex : null,
        owSpriteID: ow ? ow.owSpriteID : null,
        orientation: ow ? ow.orientation : null,
      });
    }
  }

  const byItem = Object.keys(itemData)
    .sort()
    .reduce((acc, key) => {
      acc[key] = itemData[key].records;
      return acc;
    }, {});

  return {
    byItem,
    totalItems: Object.keys(byItem).length,
    totalRecords: Object.values(byItem).reduce((sum, list) => sum + list.length, 0),
    stats: { eventScriptCount, hiddenItemCount, scriptParseCount, scriptFileFoundCount, scriptFileMissingCount },
  };
}

function decodeCommandParamValue(rawBytes) {
  if (!rawBytes || !rawBytes.length) return null;
  let value = 0;
  for (let i = 0; i < rawBytes.length; i += 1) {
    value |= (rawBytes[i] << (8 * i));
  }
  return value >>> 0;
}

function isItemLikeCommandParameter(commandInfo, index) {
  const type = String(commandInfo?.parameterTypes?.[index] || "");
  const value = String(commandInfo?.parameterValues?.[index] || "");
  return /\bitem\b/i.test(type) || /\bitem\b/i.test(value);
}

function isExcludedRawItemIdParameter(commandInfo, index) {
  const type = String(commandInfo?.parameterTypes?.[index] || "");
  const value = String(commandInfo?.parameterValues?.[index] || "");
  const commandName = String(commandInfo?.name || "");
  const haystack = `${commandName} ${type} ${value}`.toLowerCase();
  return /\b(function|message|text|string|script|variable|var|flag|badge|trainer|species|pokemon|move|sound|map|door|direction|comparison|menu|option|bank|action|movement)\b/.test(haystack);
}

function getItemGrantCommonScriptIdsForFamily(family) {
  return family === "HGSS" ? new Set([2033, 2009]) : new Set([2016, 2044]);
}

function isCommonScriptItemArgVarId(varId) {
  return varId === 0x8004 || varId === 32772;
}

function isCommonScriptQuantityArgVarId(varId) {
  return varId === 0x8005 || varId === 32773;
}

function collectBlockCommonScriptItemGrantMatches(block, scriptCtx, itemNameById) {
  const commonScriptIds = getItemGrantCommonScriptIdsForFamily(scriptCtx.family);
  const matches = [];
  const rawParamSkips = new Set();

  for (let commandIndex = 0; commandIndex < (block?.commands || []).length; commandIndex += 1) {
    const cmd = block.commands[commandIndex];
    const commandInfo = scriptCtx.db.scrcmd.get(cmd.id);
    if (!commandInfo || commandInfo.name !== "CommonScript") continue;
    const commonScriptId = cmd.params.length ? decodeCommandParamValue(cmd.params[0]) : null;
    if (commonScriptId === null || !commonScriptIds.has(commonScriptId)) continue;

    let itemId = null;
    let quantity = null;
    let itemSourceCommandIndex = null;
    let quantitySourceCommandIndex = null;

    for (let prevIndex = commandIndex - 1; prevIndex >= 0; prevIndex -= 1) {
      const prevCmd = block.commands[prevIndex];
      const prevInfo = scriptCtx.db.scrcmd.get(prevCmd.id);
      if (!prevInfo || prevInfo.name !== "SetVar" || prevCmd.params.length < 2) continue;
      const varId = decodeCommandParamValue(prevCmd.params[0]);
      const value = decodeCommandParamValue(prevCmd.params[1]);
      if (varId === null || value === null) continue;

      if (itemId === null && isCommonScriptItemArgVarId(varId)) {
        itemId = value;
        itemSourceCommandIndex = prevIndex;
        rawParamSkips.add(`${prevIndex}|1|${value}`);
      } else if (quantity === null && isCommonScriptQuantityArgVarId(varId)) {
        quantity = value;
        quantitySourceCommandIndex = prevIndex;
      }

      if (itemId !== null && quantity !== null) break;
    }

    if (itemId === null || !itemNameById.has(itemId)) continue;
    matches.push({
      commandIndex,
      commonScriptId,
      itemId,
      itemName: itemNameById.get(itemId),
      quantity,
      itemSourceCommandIndex,
      quantitySourceCommandIndex,
    });
  }

  return { matches, rawParamSkips };
}

const PLATINUM_COMMON_MART_STOCK = [
  { itemName: "Poke Ball", requiredBadges: 1 },
  { itemName: "Great Ball", requiredBadges: 3 },
  { itemName: "Ultra Ball", requiredBadges: 4 },
  { itemName: "Potion", requiredBadges: 1 },
  { itemName: "Super Potion", requiredBadges: 2 },
  { itemName: "Hyper Potion", requiredBadges: 4 },
  { itemName: "Max Potion", requiredBadges: 5 },
  { itemName: "Full Restore", requiredBadges: 6 },
  { itemName: "Revive", requiredBadges: 3 },
  { itemName: "Antidote", requiredBadges: 1 },
  { itemName: "Parlyz Heal", requiredBadges: 1 },
  { itemName: "Awakening", requiredBadges: 2 },
  { itemName: "Burn Heal", requiredBadges: 2 },
  { itemName: "Ice Heal", requiredBadges: 2 },
  { itemName: "Full Heal", requiredBadges: 4 },
  { itemName: "Escape Rope", requiredBadges: 2 },
  { itemName: "Repel", requiredBadges: 2 },
  { itemName: "Super Repel", requiredBadges: 3 },
  { itemName: "Max Repel", requiredBadges: 4 },
];

const PLATINUM_SPECIALTY_MART_STOCKS = [
  { martId: 0, martLabel: "Jubilife Mart specialties", itemNames: ["Air Mail", "Heal Ball"] },
  { martId: 1, martLabel: "Oreburgh Mart specialties", itemNames: ["Tunnel Mail", "Heal Ball", "Net Ball"] },
  { martId: 2, martLabel: "Floaroma Mart specialties", itemNames: ["Bloom Mail", "Heal Ball", "Net Ball"] },
  { martId: 3, martLabel: "Eterna Mart specialties", itemNames: ["Air Mail", "Heal Ball", "Net Ball", "Nest Ball"] },
  { martId: 4, martLabel: "Eterna Herb Shop stock", itemNames: ["Heal Powder", "Energypowder", "Energy Root", "Revival Herb"] },
  { martId: 5, martLabel: "Hearthome Mart specialties", itemNames: ["Heart Mail", "Heal Ball", "Net Ball", "Nest Ball"] },
  { martId: 6, martLabel: "Solaceon Mart specialties", itemNames: ["Air Mail", "Net Ball", "Nest Ball", "Dusk Ball"] },
  { martId: 7, martLabel: "Pastoria Mart specialties", itemNames: ["Air Mail", "Nest Ball", "Dusk Ball", "Quick Ball"] },
  {
    martId: 8,
    martLabel: "Veilstone Dept. Store 1F right",
    itemNames: [
      "Potion",
      "Super Potion",
      "Hyper Potion",
      "Max Potion",
      "Revive",
      "Antidote",
      "Parlyz Heal",
      "Burn Heal",
      "Ice Heal",
      "Awakening",
      "Full Heal",
    ],
  },
  {
    martId: 9,
    martLabel: "Veilstone Dept. Store 1F left",
    itemNames: [
      "Poke Ball",
      "Great Ball",
      "Ultra Ball",
      "Escape Rope",
      "Poke Doll",
      "Repel",
      "Super Repel",
      "Max Repel",
      "Grass Mail",
      "Flame Mail",
      "Bubble Mail",
      "Space Mail",
    ],
  },
  {
    martId: 10,
    martLabel: "Veilstone Dept. Store 2F upper",
    itemNames: ["X Speed", "X Attack", "X Defense", "Guard Spec.", "Dire Hit", "X Accuracy", "X Special", "X Sp. Def"],
  },
  { martId: 11, martLabel: "Veilstone Dept. Store 2F middle", itemNames: ["Protein", "Iron", "Calcium", "Zinc", "Carbos", "HP Up"] },
  { martId: 12, martLabel: "Veilstone Dept. Store 3F upper", itemNames: ["TM83", "TM17", "TM54", "TM20", "TM33", "TM16", "TM70"] },
  { martId: 13, martLabel: "Veilstone Dept. Store 3F lower", itemNames: ["TM38", "TM25", "TM14", "TM22", "TM52", "TM15"] },
  { martId: 14, martLabel: "Celestic Mart specialties", itemNames: ["Air Mail", "Dusk Ball", "Quick Ball", "Timer Ball"] },
  { martId: 15, martLabel: "Snowpoint Mart specialties", itemNames: ["Snow Mail", "Dusk Ball", "Quick Ball", "Timer Ball"] },
  { martId: 16, martLabel: "Canalave Mart specialties", itemNames: ["Air Mail", "Quick Ball", "Timer Ball", "Repeat Ball"] },
  { martId: 17, martLabel: "Sunyshore Mart specialties", itemNames: ["Steel Mail", "Luxury Ball"] },
  {
    martId: 18,
    martLabel: "Pokemon League Mart specialties",
    itemNames: ["Heal Ball", "Net Ball", "Nest Ball", "Dusk Ball", "Quick Ball", "Timer Ball", "Repeat Ball", "Luxury Ball"],
  },
  { martId: 19, martLabel: "Veilstone Dept. Store B1F", itemNames: ["Figy Berry", "Wiki Berry", "Mago Berry", "Aguav Berry", "Iapapa Berry"] },
];

const PLATINUM_DECOR_MART_STOCKS = [
  { martId: 0, martLabel: "Veilstone Dept. Store 4F upper decor", itemNames: ["Yellow Cushion", "Cupboard", "TV", "Refrigerator", "Pretty Sink"] },
  { martId: 1, martLabel: "Veilstone Dept. Store 4F lower decor", itemNames: ["Munchlax Doll", "Bonsly Doll", "Mime Jr. Doll", "Mantyke Doll", "Buizel Doll", "Chatot Doll"] },
];

const PLATINUM_SEAL_MART_STOCKS = [
  { martId: 0, martLabel: "Sunyshore Market Monday seals", itemNames: ["Heart Seal A", "Star Seal B", "Fire Seal A", "Song Seal A", "Line Seal C", "Ele Seal B", "Party Seal D"] },
  { martId: 1, martLabel: "Sunyshore Market Tuesday seals", itemNames: ["Heart Seal B", "Star Seal C", "Fire Seal B", "Flora Seal A", "Song Seal B", "Line Seal D", "Ele Seal C"] },
  { martId: 2, martLabel: "Sunyshore Market Wednesday seals", itemNames: ["Heart Seal C", "Star Seal D", "Fire Seal C", "Flora Seal B", "Song Seal C", "Smoke Seal A", "Ele Seal D"] },
  { martId: 3, martLabel: "Sunyshore Market Thursday seals", itemNames: ["Heart Seal D", "Foamy Seal A", "Fire Seal D", "Flora Seal C", "Song Seal D", "Star Seal E", "Smoke Seal B"] },
  { martId: 4, martLabel: "Sunyshore Market Friday seals", itemNames: ["Foamy Seal B", "Party Seal A", "Flora Seal D", "Song Seal E", "Heart Seal E", "Star Seal F", "Smoke Seal C"] },
  { martId: 5, martLabel: "Sunyshore Market Saturday seals", itemNames: ["Foamy Seal C", "Party Seal B", "Flora Seal E", "Song Seal F", "Heart Seal F", "Line Seal A", "Smoke Seal D"] },
  { martId: 6, martLabel: "Sunyshore Market Sunday seals", itemNames: ["Star Seal A", "Song Seal G", "Foamy Seal D", "Flora Seal F", "Line Seal B", "Ele Seal A", "Party Seal C"] },
];

const PLATINUM_UNDERGROUND_TREASURE_ITEMS = [
  "Oval Stone",
  "Odd Keystone",
  "Sun Stone",
  "Star Piece",
  "Moon Stone",
  "Hard Stone",
  "Thunderstone",
  "Everstone",
  "Fire Stone",
  "Water Stone",
  "Leaf Stone",
  "Nugget",
  "Helix Fossil",
  "Dome Fossil",
  "Claw Fossil",
  "Root Fossil",
  "Old Amber",
  "Rare Bone",
  "Revive",
  "Max Revive",
  "Red Shard",
  "Blue Shard",
  "Yellow Shard",
  "Green Shard",
  "Heart Scale",
  "Armor Fossil",
  "Skull Fossil",
  "Light Clay",
  "Iron Ball",
  "Icy Rock",
  "Smooth Rock",
  "Heat Rock",
  "Damp Rock",
  "Flame Plate",
  "Splash Plate",
  "Zap Plate",
  "Meadow Plate",
  "Icicle Plate",
  "Fist Plate",
  "Toxic Plate",
  "Earth Plate",
  "Sky Plate",
  "Mind Plate",
  "Insect Plate",
  "Stone Plate",
  "Spooky Plate",
  "Draco Plate",
  "Dread Plate",
  "Iron Plate",
];

const PLATINUM_MINING_SPHERE_ITEMS = [
  "Small Prism Sphere",
  "Small Pale Sphere",
  "Small Red Sphere",
  "Small Blue Sphere",
  "Small Green Sphere",
  "Large Prism Sphere",
  "Large Pale Sphere",
  "Large Red Sphere",
  "Large Blue Sphere",
  "Large Green Sphere",
];

const PLATINUM_MINING_ROCK_ITEMS = [
  "Rock 1",
  "Rock 2",
  "Rock 3",
  "Rock 4",
  "Rock 5",
  "Rock 6",
  "Rock 7",
];

const PLATINUM_MINING_OBJECT_SIZE = 20;
const PLATINUM_MINING_WIDTH_OFFSET = 12;
const PLATINUM_MINING_HEIGHT_OFFSET = 13;
const PLATINUM_MINING_ITEM_ID_OFFSET = 14;
const PLATINUM_MINING_SPHERE_COUNT = PLATINUM_MINING_SPHERE_ITEMS.length;
const PLATINUM_MINING_TREASURE_START = 11;
const PLATINUM_MINING_TREASURE_MAX = PLATINUM_MINING_TREASURE_START + PLATINUM_UNDERGROUND_TREASURE_ITEMS.length;
const PLATINUM_MINING_ROCK_START = PLATINUM_MINING_TREASURE_MAX;
const PLATINUM_MINING_ROCK_MAX = PLATINUM_MINING_ROCK_START + PLATINUM_MINING_ROCK_ITEMS.length - 1;

function buildLoadedItemLookup(itemNamesRaw) {
  const itemNameById = new Map();
  const itemIdByKey = new Map();

  for (let i = 0; i < itemNamesRaw.length; i += 1) {
    const itemName = String(itemNamesRaw[i] || "").trim();
    if (!itemName) continue;
    const itemKey = normalizeName(itemName);
    if (!itemKey) continue;
    itemNameById.set(i, itemName);
    if (!itemIdByKey.has(itemKey)) itemIdByKey.set(itemKey, i);
  }

  return { itemNameById, itemIdByKey };
}

function resolveLoadedItemIdByName(itemIdByKey, itemName) {
  const key = normalizeName(itemName);
  if (!key || !itemIdByKey.has(key)) return null;
  return itemIdByKey.get(key);
}

function getPlatinumMiningObjectDisplayName(miningObjectId) {
  if (miningObjectId >= 1 && miningObjectId <= PLATINUM_MINING_SPHERE_COUNT) {
    return PLATINUM_MINING_SPHERE_ITEMS[miningObjectId - 1];
  }
  if (miningObjectId >= PLATINUM_MINING_TREASURE_START && miningObjectId < PLATINUM_MINING_TREASURE_MAX) {
    return PLATINUM_UNDERGROUND_TREASURE_ITEMS[miningObjectId - PLATINUM_MINING_TREASURE_START];
  }
  if (miningObjectId >= PLATINUM_MINING_ROCK_START && miningObjectId <= PLATINUM_MINING_ROCK_MAX) {
    return PLATINUM_MINING_ROCK_ITEMS[miningObjectId - PLATINUM_MINING_ROCK_START];
  }
  return `Mining Object ${miningObjectId}`;
}

function findPlatinumMiningTableOffset(overlayData) {
  const signatures = [
    {
      matchType: "strict_prefix_12",
      prefixItemIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      prefixWidths: [4, 4, 4, 4, 4, 6, 6, 6, 6, 6, 6, 8],
      prefixHeights: [4, 4, 4, 4, 4, 6, 6, 6, 6, 6, 6, 8],
    },
    {
      matchType: "relaxed_sphere_prefix_10",
      prefixItemIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      prefixWidths: [4, 4, 4, 4, 4, 6, 6, 6, 6, 6],
      prefixHeights: [4, 4, 4, 4, 4, 6, 6, 6, 6, 6],
    },
  ];

  for (const signature of signatures) {
    const maxOffset = overlayData.length - (PLATINUM_MINING_OBJECT_SIZE * signature.prefixItemIds.length);

    for (let offset = 0; offset <= maxOffset; offset += 1) {
      let matched = true;
      for (let i = 0; i < signature.prefixItemIds.length; i += 1) {
        const base = offset + (i * PLATINUM_MINING_OBJECT_SIZE);
        if (overlayData[base + PLATINUM_MINING_ITEM_ID_OFFSET] !== signature.prefixItemIds[i]) {
          matched = false;
          break;
        }
        if (overlayData[base + PLATINUM_MINING_WIDTH_OFFSET] !== signature.prefixWidths[i]) {
          matched = false;
          break;
        }
        if (overlayData[base + PLATINUM_MINING_HEIGHT_OFFSET] !== signature.prefixHeights[i]) {
          matched = false;
          break;
        }
      }
      if (matched) {
        return { offset, matchType: signature.matchType };
      }
    }
  }

  return null;
}

function countPlatinumMiningEntryValiditySignals(entry, overlay) {
  let invalidSignals = 0;
  const overlayStart = Number(overlay?.ramAddress || 0) >>> 0;
  const overlayEnd = overlayStart + (Number(overlay?.ramSize || 0) >>> 0);
  const shapePointer = Number(entry?.shapePointer || 0) >>> 0;

  if (shapePointer !== 0) {
    const pointerInOverlay = overlayStart > 0 && shapePointer >= overlayStart && shapePointer < overlayEnd;
    if (!pointerInOverlay) invalidSignals += 1;
  }
  if ((entry?.padding || 0) !== 0) invalidSignals += 1;
  if ((entry?.spriteNarcIndex || 0) > 255) invalidSignals += 1;
  if ((entry?.paletteNarcIndex || 0) > 255) invalidSignals += 1;
  return invalidSignals;
}

function buildPlatinumMiningTableDebugData(overlay5, itemNamesRaw) {
  const scenarios = [
    { key: "preNatDexOddTID", weightField: "oddTIDWeight", nationalDex: false, trainerIdParity: "odd" },
    { key: "preNatDexEvenTID", weightField: "evenTIDWeight", nationalDex: false, trainerIdParity: "even" },
    { key: "postNatDexOddTID", weightField: "oddTIDNatDexWeight", nationalDex: true, trainerIdParity: "odd" },
    { key: "postNatDexEvenTID", weightField: "evenTIDNatDexWeight", nationalDex: true, trainerIdParity: "even" },
  ];

  if (!overlay5 || !overlay5.data || !itemNamesRaw) {
    return {
      tableName: "Platinum Underground mining object table",
      source: "underground_overlay_scan",
      status: "not_available",
      failureReason: "The Platinum underground overlay or item name data was unavailable.",
      entries: [],
      scenarioTotals: Object.fromEntries(scenarios.map((scenario) => [scenario.key, 0])),
      scenarios,
      aggregates: { byBagItemId: {} },
    };
  }
  const tableMatch = findPlatinumMiningTableOffset(overlay5.data);
  if (!tableMatch) {
    return {
      tableName: "Platinum Underground mining object table",
      source: "underground_overlay_scan",
      status: "not_found",
      failureReason: "No matching mining table signature was found in the Platinum underground overlay.",
      overlayId: overlay5.overlayId,
      overlayLength: overlay5.data.length,
      entries: [],
      scenarioTotals: Object.fromEntries(scenarios.map((scenario) => [scenario.key, 0])),
      scenarios,
      aggregates: { byBagItemId: {} },
    };
  }
  const tableOffset = tableMatch.offset;

  const { itemIdByKey } = buildLoadedItemLookup(itemNamesRaw);
  const entries = [];
  const maxEntries = 128;
  const reader = new Reader(overlay5.data);

  for (let index = 0; index < maxEntries; index += 1) {
    const entryOffset = tableOffset + (index * PLATINUM_MINING_OBJECT_SIZE);
    if (entryOffset + PLATINUM_MINING_OBJECT_SIZE > overlay5.data.length) break;
    reader.seek(entryOffset);

    const shapePointer = reader.u32();
    const oddTIDWeight = reader.u16();
    const evenTIDWeight = reader.u16();
    const oddTIDNatDexWeight = reader.u16();
    const evenTIDNatDexWeight = reader.u16();
    const width = reader.u8();
    const height = reader.u8();
    const miningObjectId = reader.u8();
    const padding = reader.u8();
    const spriteNarcIndex = reader.u16();
    const paletteNarcIndex = reader.u16();

    if (
      miningObjectId < 1 ||
      miningObjectId > PLATINUM_MINING_ROCK_MAX ||
      width === 0 ||
      height === 0 ||
      width > 12 ||
      height > 12
    ) {
      break;
    }

    const invalidSignalCount = countPlatinumMiningEntryValiditySignals({
      shapePointer,
      padding,
      spriteNarcIndex,
      paletteNarcIndex,
    }, overlay5);
    if (invalidSignalCount >= 2) break;

    let category = "unknown";
    let bagItemName = null;
    let bagItemId = null;
    if (miningObjectId >= 1 && miningObjectId <= PLATINUM_MINING_SPHERE_COUNT) {
      category = "sphere";
    } else if (miningObjectId >= PLATINUM_MINING_TREASURE_START && miningObjectId < PLATINUM_MINING_TREASURE_MAX) {
      category = "treasure";
      bagItemName = PLATINUM_UNDERGROUND_TREASURE_ITEMS[miningObjectId - PLATINUM_MINING_TREASURE_START] || null;
      bagItemId = bagItemName ? resolveLoadedItemIdByName(itemIdByKey, bagItemName) : null;
    } else if (miningObjectId >= PLATINUM_MINING_ROCK_START && miningObjectId <= PLATINUM_MINING_ROCK_MAX) {
      category = "rock";
    }

    entries.push({
      index,
      entryOffset,
      shapePointer,
      oddTIDWeight,
      evenTIDWeight,
      oddTIDNatDexWeight,
      evenTIDNatDexWeight,
      width,
      height,
      miningObjectId,
      miningObjectName: getPlatinumMiningObjectDisplayName(miningObjectId),
      category,
      bagItemId,
      bagItemName,
      spriteNarcIndex,
      paletteNarcIndex,
      padding,
      invalidSignalCount,
    });
  }

  const pickableEntries = entries.filter((entry) => entry.miningObjectId < PLATINUM_MINING_TREASURE_MAX);
  const scenarioTotals = {};
  const aggregateByBagItemId = {};

  for (const scenario of scenarios) {
    scenarioTotals[scenario.key] = pickableEntries.reduce((sum, entry) => sum + (entry[scenario.weightField] || 0), 0);
  }

  for (const entry of entries) {
    entry.scenarioWeights = {};
    entry.scenarioProbabilities = {};
    for (const scenario of scenarios) {
      const weight = entry[scenario.weightField] || 0;
      const totalWeight = scenarioTotals[scenario.key] || 0;
      entry.scenarioWeights[scenario.key] = weight;
      entry.scenarioProbabilities[scenario.key] = totalWeight > 0 ? (weight / totalWeight) : 0;
    }

    if (entry.category !== "treasure" || entry.bagItemId === null) continue;
    const key = String(entry.bagItemId);
    if (!aggregateByBagItemId[key]) {
      aggregateByBagItemId[key] = {
        bagItemId: entry.bagItemId,
        bagItemName: entry.bagItemName,
        miningObjectIds: [],
        entryIndexes: [],
        weights: {},
        probabilities: {},
      };
      for (const scenario of scenarios) {
        aggregateByBagItemId[key].weights[scenario.key] = 0;
      }
    }
    aggregateByBagItemId[key].miningObjectIds.push(entry.miningObjectId);
    aggregateByBagItemId[key].entryIndexes.push(entry.index);
    for (const scenario of scenarios) {
      aggregateByBagItemId[key].weights[scenario.key] += entry[scenario.weightField] || 0;
    }
  }

  for (const aggregate of Object.values(aggregateByBagItemId)) {
    for (const scenario of scenarios) {
      const totalWeight = scenarioTotals[scenario.key] || 0;
      aggregate.probabilities[scenario.key] = totalWeight > 0 ? (aggregate.weights[scenario.key] / totalWeight) : 0;
    }
  }

  return {
    tableName: "Platinum Underground mining object table",
    source: "underground_overlay_scan",
    status: "ok",
    matchType: tableMatch.matchType,
    overlayId: overlay5.overlayId,
    tableOffset,
    objectSize: PLATINUM_MINING_OBJECT_SIZE,
    buriedItemCountRange: { min: 2, max: 4, firstTimeFixedCount: 3 },
    entries,
    scenarioTotals,
    scenarios,
    aggregates: {
      byBagItemId: aggregateByBagItemId,
    },
  };
}

function resolvePlatMartCatalogItems(stockEntries, itemIdByKey) {
  const resolved = [];
  for (const stockEntry of stockEntries) {
    const itemName = typeof stockEntry === "string" ? stockEntry : stockEntry.itemName;
    const itemId = resolveLoadedItemIdByName(itemIdByKey, itemName);
    if (itemId === null) continue;
    resolved.push({
      itemId,
      itemName,
      requiredBadges:
        stockEntry && typeof stockEntry === "object" && Number.isFinite(stockEntry.requiredBadges)
          ? stockEntry.requiredBadges
          : null,
    });
  }
  return resolved;
}

function buildPlatinumMartCatalogIndex(itemIdByKey) {
  const specialtiesById = new Map();
  const decorById = new Map();
  const sealsById = new Map();

  for (const stock of PLATINUM_SPECIALTY_MART_STOCKS) {
    specialtiesById.set(stock.martId, {
      martType: "specialties",
      martId: stock.martId,
      martLabel: stock.martLabel,
      stockSource: "plat_source_default",
      items: resolvePlatMartCatalogItems(stock.itemNames, itemIdByKey),
    });
  }
  for (const stock of PLATINUM_DECOR_MART_STOCKS) {
    decorById.set(stock.martId, {
      martType: "decor",
      martId: stock.martId,
      martLabel: stock.martLabel,
      stockSource: "plat_source_default",
      items: resolvePlatMartCatalogItems(stock.itemNames, itemIdByKey),
    });
  }
  for (const stock of PLATINUM_SEAL_MART_STOCKS) {
    sealsById.set(stock.martId, {
      martType: "seal",
      martId: stock.martId,
      martLabel: stock.martLabel,
      stockSource: "plat_source_default",
      items: resolvePlatMartCatalogItems(stock.itemNames, itemIdByKey),
    });
  }

  return {
    common: {
      martType: "common",
      martId: null,
      martLabel: "Common Poke Mart stock",
      stockSource: "plat_source_default",
      items: resolvePlatMartCatalogItems(PLATINUM_COMMON_MART_STOCK, itemIdByKey),
    },
    specialtiesById,
    decorById,
    sealsById,
  };
}

function getPlatinumMartCatalogForCommand(commandInfo, cmd, platMartCatalogs) {
  const commandName = String(commandInfo?.name || "");
  if (commandName === "PokeMartCommon") return platMartCatalogs.common;

  const martId = cmd.params.length ? decodeCommandParamValue(cmd.params[0]) : null;
  if (martId === null) return null;
  if (commandName === "PokeMartSpecialties") return platMartCatalogs.specialtiesById.get(martId) || null;
  if (commandName === "PokeMartDecor") return platMartCatalogs.decorById.get(martId) || null;
  if (commandName === "PokeMartSeal") return platMartCatalogs.sealsById.get(martId) || null;
  return null;
}

function buildPlatinumUndergroundSystemReferences(itemIdByKey) {
  const byItemId = new Map();

  for (const itemName of PLATINUM_UNDERGROUND_TREASURE_ITEMS) {
    const itemId = resolveLoadedItemIdByName(itemIdByKey, itemName);
    if (itemId === null) continue;
    byItemId.set(itemId, [
      {
        referenceKind: "system_flow",
        flowType: "underground_mining_spawn",
        source: "plat_source_default",
        title: "Underground mining treasure",
        detail: `${itemName} is part of Platinum's Underground mining treasure pool.`,
      },
      {
        referenceKind: "system_flow",
        flowType: "underground_treasure_to_bag_item",
        source: "plat_source_default",
        title: "Underground treasure conversion",
        detail: `${itemName} is converted from an Underground treasure slot into a bag item outside map scripts.`,
      },
      {
        referenceKind: "system_flow",
        flowType: "underground_treasure_vendor_flow",
        source: "plat_source_default",
        title: "Underground treasure vendor flow",
        detail: `${itemName} participates in Underground treasure inventory/vendor flows rather than a normal map GiveItem script.`,
      },
    ]);
  }

  return byItemId;
}

function buildScriptFileUsageIndexes(groupedEventOverworlds, mapHeaders, locationNamesRaw) {
  const mapHeadersByScriptFileID = new Map();
  const overworldsByScriptKey = new Map();

  function pushUnique(list, entry, keyBuilder) {
    const key = keyBuilder(entry);
    if (list.some((existing) => keyBuilder(existing) === key)) return;
    list.push(entry);
  }

  for (const mapHeader of mapHeaders) {
    const headerID = parseNumeric(mapHeader.HeaderID);
    const eventFileID = String(mapHeader.EventFileID);
    const scriptFileIDRaw = parseNumeric(mapHeader.ScriptFileID);
    const scriptFileID = scriptFileIDRaw !== null ? (scriptFileIDRaw & 0xFFFF) : null;
    if (scriptFileID === null) continue;

    const mapNameIndex = parseNumeric(mapHeader.MapNameIndexInTextArchive);
    const locationRaw =
      mapNameIndex !== null && mapNameIndex >= 0 && mapNameIndex < locationNamesRaw.length
        ? locationNamesRaw[mapNameIndex]
        : `unknown_location_${mapNameIndex}`;
    const locationName = normalizeName(locationRaw);
    const mapHeaderRecord = {
      headerID,
      eventFileID,
      scriptFileID,
      locationName,
      locationRaw,
    };

    if (!mapHeadersByScriptFileID.has(scriptFileID)) mapHeadersByScriptFileID.set(scriptFileID, []);
    pushUnique(
      mapHeadersByScriptFileID.get(scriptFileID),
      mapHeaderRecord,
      (entry) => `${entry.headerID}|${entry.eventFileID}|${entry.scriptFileID}|${entry.locationRaw}`
    );

    const eventEntries = groupedEventOverworlds[eventFileID] || [];
    for (const eventEntry of eventEntries) {
      const scriptNumber = parseNumeric(eventEntry.ScriptNumber);
      if (scriptNumber === null) continue;
      const scriptKey = `${scriptFileID}|${scriptNumber}`;
      if (!overworldsByScriptKey.has(scriptKey)) overworldsByScriptKey.set(scriptKey, []);
      pushUnique(
        overworldsByScriptKey.get(scriptKey),
        {
          ...mapHeaderRecord,
          scriptNumber,
          overworldIndex: parseNumeric(eventEntry.OverworldIndex),
          owID: parseNumeric(eventEntry.OwID),
          overlayTableEntry: parseNumeric(
            eventEntry.OverlayTableEntry ?? eventEntry.OverworldTableEntry ?? eventEntry.overworldTableEntry
          ),
          owSpriteID: parseNumeric(eventEntry.OwSpriteID ?? eventEntry.owSpriteID),
          orientation: parseNumeric(eventEntry.Orientation ?? eventEntry.orientation),
        },
        (entry) =>
          [
            entry.headerID,
            entry.eventFileID,
            entry.scriptFileID,
            entry.scriptNumber,
            entry.overworldIndex,
            entry.owID,
          ].join("|")
      );
    }
  }

  return { mapHeadersByScriptFileID, overworldsByScriptKey };
}

function buildRootScriptResolver(parsedScript, scriptDb) {
  const reverseCallers = new Map();

  function addReverseEdge(targetKey, callerKey) {
    if (!reverseCallers.has(targetKey)) reverseCallers.set(targetKey, new Set());
    reverseCallers.get(targetKey).add(callerKey);
  }

  function readFunctionTargets(commands, commandInfoById) {
    const targets = [];
    for (const cmd of commands || []) {
      const info = commandInfoById.get(cmd.id);
      const types = info?.parameterTypes || [];
      for (let i = 0; i < cmd.params.length; i += 1) {
        if (types[i] !== "Function") continue;
        const value = decodeCommandParamValue(cmd.params[i]);
        if (value !== null && Number.isFinite(value) && value > 0) targets.push(value);
      }
    }
    return targets;
  }

  function registerBlock(blockType, blockId, block) {
    const callerKey = `${blockType}:${blockId}`;
    if (block.usedScriptId > 0) {
      addReverseEdge(`script:${block.usedScriptId}`, callerKey);
      return;
    }
    const targets = readFunctionTargets(block.commands, scriptDb.scrcmd);
    for (const target of targets) {
      addReverseEdge(`function:${target}`, callerKey);
    }
  }

  for (let i = 0; i < parsedScript.scripts.length; i += 1) {
    registerBlock("script", i + 1, parsedScript.scripts[i]);
  }
  for (let i = 0; i < parsedScript.functions.length; i += 1) {
    registerBlock("function", i + 1, parsedScript.functions[i]);
  }

  return function resolveRootScripts(blockType, blockId) {
    const out = new Set();
    const queue = [`${blockType}:${blockId}`];
    const seen = new Set(queue);
    if (blockType === "script") out.add(blockId);
    while (queue.length > 0) {
      const key = queue.shift();
      const callers = reverseCallers.get(key);
      if (!callers) continue;
      for (const callerKey of callers) {
        if (seen.has(callerKey)) continue;
        seen.add(callerKey);
        const [callerType, callerIdRaw] = callerKey.split(":");
        const callerId = Number.parseInt(callerIdRaw, 10);
        if (callerType === "script") out.add(callerId);
        queue.push(callerKey);
      }
    }
    return Array.from(out).sort((a, b) => a - b);
  };
}

function buildItemScriptReferenceDebugData({
  groupedEventOverworlds,
  mapHeaders,
  locationNamesRaw,
  scriptsParsedMap,
  scriptCtx,
  itemNamesRaw,
}) {
  const { itemNameById, itemIdByKey } = buildLoadedItemLookup(itemNamesRaw);

  const { mapHeadersByScriptFileID, overworldsByScriptKey } = buildScriptFileUsageIndexes(
    groupedEventOverworlds,
    mapHeaders,
    locationNamesRaw
  );

  const platMartCatalogs = scriptCtx.family === "Plat" ? buildPlatinumMartCatalogIndex(itemIdByKey) : null;
  const platUndergroundSystemRefs = scriptCtx.family === "Plat" ? buildPlatinumUndergroundSystemReferences(itemIdByKey) : new Map();

  const byItemKey = {};
  const byItemId = {};
  const byItemRefKeys = new Map();

  function ensureItemBucket(itemId, itemName) {
    const itemKey = normalizeName(itemName);
    if (!byItemKey[itemKey]) {
      byItemKey[itemKey] = {
        itemId,
        itemKey,
        itemName,
        references: [],
        systemReferences: [],
      };
      byItemRefKeys.set(itemKey, new Set());
    }
    byItemId[String(itemId)] = byItemKey[itemKey];
    return byItemKey[itemKey];
  }

  function pushReference(bucket, dedupeKey, reference) {
    const refKeySet = byItemRefKeys.get(bucket.itemKey);
    if (refKeySet.has(dedupeKey)) return;
    refKeySet.add(dedupeKey);
    bucket.references.push(reference);
  }

  function pushSystemReference(itemId, itemName, systemReference) {
    const bucket = ensureItemBucket(itemId, itemName);
    const refKeySet = byItemRefKeys.get(bucket.itemKey);
    const dedupeKey = [
      "system",
      systemReference.flowType || systemReference.title || systemReference.detail,
      systemReference.source || "",
    ].join("|");
    if (refKeySet.has(dedupeKey)) return;
    refKeySet.add(dedupeKey);
    bucket.systemReferences.push({
      itemId,
      itemName,
      ...systemReference,
    });
  }

  for (const [scriptFileID, parsedScript] of scriptsParsedMap.entries()) {
    if (!parsedScript || parsedScript.isLevelScript) continue;
    const resolveRootScripts = buildRootScriptResolver(parsedScript, scriptCtx.db);

    function scanBlock(blockType, blockId, block) {
      if (!block || block.usedScriptId > 0) return;
      const rootScripts = resolveRootScripts(blockType, blockId);
      if (!rootScripts.length) return;
      const commonScriptGrantData = collectBlockCommonScriptItemGrantMatches(block, scriptCtx, itemNameById);
      const commonScriptGrantByCommandIndex = new Map(
        commonScriptGrantData.matches.map((match) => [match.commandIndex, match])
      );

      for (let commandIndex = 0; commandIndex < (block.commands || []).length; commandIndex += 1) {
        const cmd = block.commands[commandIndex];
        const commandInfo = scriptCtx.db.scrcmd.get(cmd.id);
        if (!commandInfo) continue;
        const commandText = formatCommand(cmd, scriptCtx);
        const martCatalog = platMartCatalogs
          ? getPlatinumMartCatalogForCommand(commandInfo, cmd, platMartCatalogs)
          : null;
        const commonScriptGrant = commonScriptGrantByCommandIndex.get(commandIndex) || null;

        const matchedParams = [];
        const matchedParamIndexes = new Set();
        for (let paramIndex = 0; paramIndex < cmd.params.length; paramIndex += 1) {
          if (!isItemLikeCommandParameter(commandInfo, paramIndex)) continue;
          const itemId = decodeCommandParamValue(cmd.params[paramIndex]);
          if (itemId === null || !itemNameById.has(itemId)) continue;
          matchedParamIndexes.add(paramIndex);
          matchedParams.push({
            paramIndex,
            itemId,
            itemName: itemNameById.get(itemId),
            referenceKind: "direct_item_param",
            matchConfidence: "high",
            parameterType: String(commandInfo?.parameterTypes?.[paramIndex] || ""),
            parameterValueLabel: String(commandInfo?.parameterValues?.[paramIndex] || ""),
          });
        }

        for (let paramIndex = 0; paramIndex < cmd.params.length; paramIndex += 1) {
          if (matchedParamIndexes.has(paramIndex)) continue;
          if (isExcludedRawItemIdParameter(commandInfo, paramIndex)) continue;
          const itemId = decodeCommandParamValue(cmd.params[paramIndex]);
          if (itemId === null || !itemNameById.has(itemId)) continue;
          if (commonScriptGrantData.rawParamSkips.has(`${commandIndex}|${paramIndex}|${itemId}`)) continue;
          matchedParams.push({
            paramIndex,
            itemId,
            itemName: itemNameById.get(itemId),
            referenceKind: "raw_item_id_param",
            matchConfidence: "low",
            parameterType: String(commandInfo?.parameterTypes?.[paramIndex] || ""),
            parameterValueLabel: String(commandInfo?.parameterValues?.[paramIndex] || ""),
          });
        }

        for (const match of matchedParams) {
          const bucket = ensureItemBucket(match.itemId, match.itemName);
          for (const rootScriptNumber of rootScripts) {
            const dedupeKey = [
              scriptFileID,
              rootScriptNumber,
              match.referenceKind,
              blockType,
              blockId,
              cmd.id,
              match.paramIndex,
              match.itemId,
            ].join("|");

            const scriptKey = `${scriptFileID}|${rootScriptNumber}`;
            pushReference(bucket, dedupeKey, {
              scriptFileID,
              scriptNumber: rootScriptNumber,
              referenceKind: match.referenceKind,
              matchConfidence: match.matchConfidence,
              sourceBlockType: blockType,
              sourceBlockId: blockId,
              commandId: cmd.id,
              commandHex: `0x${cmd.id.toString(16).toUpperCase().padStart(4, "0")}`,
              commandName: commandInfo.name || `CMD_${cmd.id.toString(16).toUpperCase()}`,
              commandText,
              matchedParamIndex: match.paramIndex,
              matchedParamType: match.parameterType,
              matchedParamValueLabel: match.parameterValueLabel,
              itemId: match.itemId,
              itemName: match.itemName,
              mapHeadersUsingScriptFile: (mapHeadersByScriptFileID.get(scriptFileID) || []).slice(),
              overworldsUsingScript: (overworldsByScriptKey.get(scriptKey) || []).slice(),
            });
          }
        }

        if (commonScriptGrant) {
          const bucket = ensureItemBucket(commonScriptGrant.itemId, commonScriptGrant.itemName);
          for (const rootScriptNumber of rootScripts) {
            const dedupeKey = [
              scriptFileID,
              rootScriptNumber,
              "common_script_item_grant",
              blockType,
              blockId,
              cmd.id,
              commonScriptGrant.commonScriptId,
              commonScriptGrant.itemId,
              commonScriptGrant.quantity,
            ].join("|");
            const scriptKey = `${scriptFileID}|${rootScriptNumber}`;
            pushReference(bucket, dedupeKey, {
              scriptFileID,
              scriptNumber: rootScriptNumber,
              referenceKind: "common_script_item_grant",
              matchConfidence: "high",
              sourceBlockType: blockType,
              sourceBlockId: blockId,
              commandId: cmd.id,
              commandHex: `0x${cmd.id.toString(16).toUpperCase().padStart(4, "0")}`,
              commandName: commandInfo.name || `CMD_${cmd.id.toString(16).toUpperCase()}`,
              commandText,
              matchedParamIndex: 0,
              matchedParamType: "CommonScript",
              matchedParamValueLabel: `CommonScript ${commonScriptGrant.commonScriptId}`,
              itemId: commonScriptGrant.itemId,
              itemName: commonScriptGrant.itemName,
              quantity: commonScriptGrant.quantity,
              commonScriptId: commonScriptGrant.commonScriptId,
              itemSourceCommandIndex: commonScriptGrant.itemSourceCommandIndex,
              quantitySourceCommandIndex: commonScriptGrant.quantitySourceCommandIndex,
              mapHeadersUsingScriptFile: (mapHeadersByScriptFileID.get(scriptFileID) || []).slice(),
              overworldsUsingScript: (overworldsByScriptKey.get(scriptKey) || []).slice(),
            });
          }
        }

        if (!martCatalog || !martCatalog.items.length) continue;
        for (const stockItem of martCatalog.items) {
          const bucket = ensureItemBucket(stockItem.itemId, stockItem.itemName);
          for (const rootScriptNumber of rootScripts) {
            const dedupeKey = [
              scriptFileID,
              rootScriptNumber,
              "mart_stock",
              martCatalog.martType,
              martCatalog.martId,
              stockItem.itemId,
            ].join("|");
            const scriptKey = `${scriptFileID}|${rootScriptNumber}`;
            pushReference(bucket, dedupeKey, {
              scriptFileID,
              scriptNumber: rootScriptNumber,
              referenceKind: "mart_stock",
              matchConfidence: "medium",
              sourceBlockType: blockType,
              sourceBlockId: blockId,
              commandId: cmd.id,
              commandHex: `0x${cmd.id.toString(16).toUpperCase().padStart(4, "0")}`,
              commandName: commandInfo.name || `CMD_${cmd.id.toString(16).toUpperCase()}`,
              commandText,
              matchedParamIndex: null,
              matchedParamType: null,
              matchedParamValueLabel: null,
              itemId: stockItem.itemId,
              itemName: stockItem.itemName,
              martType: martCatalog.martType,
              martId: martCatalog.martId,
              martLabel: martCatalog.martLabel,
              martStockSource: martCatalog.stockSource,
              requiredBadges: stockItem.requiredBadges,
              mapHeadersUsingScriptFile: (mapHeadersByScriptFileID.get(scriptFileID) || []).slice(),
              overworldsUsingScript: (overworldsByScriptKey.get(scriptKey) || []).slice(),
            });
          }
        }
      }
    }

    for (let i = 0; i < parsedScript.scripts.length; i += 1) {
      scanBlock("script", i + 1, parsedScript.scripts[i]);
    }
    for (let i = 0; i < parsedScript.functions.length; i += 1) {
      scanBlock("function", i + 1, parsedScript.functions[i]);
    }
  }

  for (const [itemId, itemName] of itemNameById.entries()) {
    const systemReferences = platUndergroundSystemRefs.get(itemId);
    if (!systemReferences || !systemReferences.length) continue;
    for (const systemReference of systemReferences) {
      pushSystemReference(itemId, itemName, systemReference);
    }
  }

  for (const bucket of Object.values(byItemKey)) {
    bucket.references.sort((a, b) => {
      if (a.referenceKind !== b.referenceKind) return a.referenceKind.localeCompare(b.referenceKind);
      if (a.scriptFileID !== b.scriptFileID) return a.scriptFileID - b.scriptFileID;
      if (a.scriptNumber !== b.scriptNumber) return a.scriptNumber - b.scriptNumber;
      if (a.commandId !== b.commandId) return a.commandId - b.commandId;
      if (a.sourceBlockType !== b.sourceBlockType) return a.sourceBlockType.localeCompare(b.sourceBlockType);
      return a.sourceBlockId - b.sourceBlockId;
    });
    bucket.systemReferences.sort((a, b) => {
      const aKey = `${a.flowType || ""}|${a.title || ""}|${a.detail || ""}`;
      const bKey = `${b.flowType || ""}|${b.title || ""}|${b.detail || ""}`;
      return aKey.localeCompare(bKey);
    });
  }

  const scriptFileUsageById = {};
  for (const [scriptFileID, records] of mapHeadersByScriptFileID.entries()) {
    scriptFileUsageById[String(scriptFileID)] = records.slice();
  }

  return { byItemKey, byItemId, scriptFileUsageById };
}

function buildWildHeldItemReferenceDebugData({
  encounters,
  mapHeaders,
  locationNamesRaw,
  itemNamesRaw,
  pokemonNamesRaw,
  personalEntries,
}) {
  const byItemKey = {};
  const byItemId = {};
  const byItemRefKeys = new Map();
  const mapHeadersByEncounterFileID = new Map();
  const speciesHeldItemsBySpeciesId = new Map();

  function pushUnique(list, entry, keyBuilder) {
    const key = keyBuilder(entry);
    if (list.some((existing) => keyBuilder(existing) === key)) return;
    list.push(entry);
  }

  function ensureItemBucket(itemId, itemName) {
    const itemKey = normalizeName(itemName);
    if (!byItemKey[itemKey]) {
      byItemKey[itemKey] = {
        itemId,
        itemKey,
        itemName,
        references: [],
      };
      byItemRefKeys.set(itemKey, new Set());
    }
    byItemId[String(itemId)] = byItemKey[itemKey];
    return byItemKey[itemKey];
  }

  function pushReference(bucket, dedupeKey, reference) {
    const refKeySet = byItemRefKeys.get(bucket.itemKey);
    if (refKeySet.has(dedupeKey)) return;
    refKeySet.add(dedupeKey);
    bucket.references.push(reference);
  }

  function makeHeaderRecord(mapHeader) {
    const headerID = parseNumeric(mapHeader.HeaderID);
    const eventFileID = String(mapHeader.EventFileID);
    const scriptFileIDRaw = parseNumeric(mapHeader.ScriptFileID);
    const scriptFileID = scriptFileIDRaw !== null ? (scriptFileIDRaw & 0xFFFF) : null;
    const encounterFileIDRaw = parseNumeric(mapHeader.WildPokemonFileID);
    const encounterFileID = encounterFileIDRaw !== null ? (encounterFileIDRaw & 0xFFFF) : null;
    const mapNameIndex = parseNumeric(mapHeader.MapNameIndexInTextArchive);
    const locationRaw =
      mapNameIndex !== null && mapNameIndex >= 0 && mapNameIndex < locationNamesRaw.length
        ? locationNamesRaw[mapNameIndex]
        : `unknown_location_${mapNameIndex}`;
    return {
      headerID,
      eventFileID,
      scriptFileID,
      encounterFileID,
      locationName: normalizeName(locationRaw),
      locationRaw,
    };
  }

  function pushHeaderRecord(encounterFileID, record) {
    if (!Number.isFinite(encounterFileID)) return;
    if (!mapHeadersByEncounterFileID.has(encounterFileID)) mapHeadersByEncounterFileID.set(encounterFileID, []);
    pushUnique(
      mapHeadersByEncounterFileID.get(encounterFileID),
      record,
      (entry) => `${entry.headerID}|${entry.eventFileID}|${entry.scriptFileID}|${entry.encounterFileID}|${entry.locationRaw}`
    );
  }

  function addSpeciesHeldItem(speciesId, itemId, heldItemSlot) {
    if (!Number.isFinite(speciesId) || !Number.isFinite(itemId) || itemId <= 0 || itemId >= itemNamesRaw.length) return;
    if (!speciesHeldItemsBySpeciesId.has(speciesId)) speciesHeldItemsBySpeciesId.set(speciesId, []);
    const itemName = itemNamesRaw[itemId] ?? `ITEM_${itemId}`;
    speciesHeldItemsBySpeciesId.get(speciesId).push({
      itemId,
      itemName,
      heldItemSlot,
      heldItemRole: heldItemSlot === 1 ? "common" : heldItemSlot === 2 ? "rare" : "other",
    });
  }

  function buildGrassSlots(list, walkingLevels) {
    if (!Array.isArray(list)) return [];
    return list.map((record, index) => ({
      ...record,
      level: Array.isArray(walkingLevels) ? (walkingLevels[index] ?? null) : null,
    }));
  }

  function scanSlotList(encounterFileID, encounterType, slots, mapHeadersUsingEncounterFile) {
    if (!Array.isArray(slots) || !slots.length) return;
    for (let i = 0; i < slots.length; i += 1) {
      const slotRecord = slots[i];
      if (!slotRecord) continue;
      const speciesId = parseNumeric(slotRecord.species);
      if (!Number.isFinite(speciesId) || speciesId <= 0) continue;
      const heldItems = speciesHeldItemsBySpeciesId.get(speciesId) || [];
      if (!heldItems.length) continue;
      const speciesName =
        String(slotRecord.speciesName || "").trim() ||
        pokemonNamesRaw[speciesId] ||
        `SPECIES_${speciesId}`;

      for (let j = 0; j < heldItems.length; j += 1) {
        const heldItem = heldItems[j];
        const bucket = ensureItemBucket(heldItem.itemId, heldItem.itemName);
        const dedupeKey = [
          encounterFileID,
          encounterType,
          slotRecord.slot ?? i,
          speciesId,
          heldItem.itemId,
          heldItem.heldItemSlot,
          slotRecord.level ?? "",
          slotRecord.minLv ?? "",
          slotRecord.maxLv ?? "",
        ].join("|");
        pushReference(bucket, dedupeKey, {
          encounterFileID,
          encounterType,
          slot: parseNumeric(slotRecord.slot ?? i),
          speciesId,
          speciesName,
          heldItemSlot: heldItem.heldItemSlot,
          heldItemRole: heldItem.heldItemRole,
          level: parseNumeric(slotRecord.level),
          minLv: parseNumeric(slotRecord.minLv),
          maxLv: parseNumeric(slotRecord.maxLv),
          mapHeadersUsingEncounterFile: mapHeadersUsingEncounterFile.slice(),
        });
      }
    }
  }

  for (let i = 0; i < mapHeaders.length; i += 1) {
    const record = makeHeaderRecord(mapHeaders[i]);
    if (!Number.isFinite(record.encounterFileID)) continue;
    pushHeaderRecord(record.encounterFileID, record);
  }

  for (let speciesId = 0; speciesId < personalEntries.length; speciesId += 1) {
    const entry = personalEntries[speciesId];
    if (!entry) continue;
    addSpeciesHeldItem(speciesId, parseNumeric(entry.item1), 1);
    addSpeciesHeldItem(speciesId, parseNumeric(entry.item2), 2);
  }

  const encounterList = Array.isArray(encounters) ? encounters : [];
  for (let i = 0; i < encounterList.length; i += 1) {
    const encounter = encounterList[i];
    if (!encounter || encounter.blank) continue;
    const encounterFileID = parseNumeric(encounter.fileId);
    if (!Number.isFinite(encounterFileID)) continue;
    const mapHeadersUsingEncounterFile = (mapHeadersByEncounterFileID.get(encounterFileID) || []).slice();

    scanSlotList(encounterFileID, "walking", encounter.walking, mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "time_day", encounter.timeSpecific && encounter.timeSpecific.day, mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "time_night", encounter.timeSpecific && encounter.timeSpecific.night, mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "grass_morning", buildGrassSlots(encounter.grass && encounter.grass.morning, encounter.walkingLevels), mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "grass_day", buildGrassSlots(encounter.grass && encounter.grass.day, encounter.walkingLevels), mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "grass_night", buildGrassSlots(encounter.grass && encounter.grass.night, encounter.walkingLevels), mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "surf", encounter.surf, mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "rock_smash", encounter.rockSmash, mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "old_rod", encounter.oldRod, mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "good_rod", encounter.goodRod, mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "super_rod", encounter.superRod, mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "swarm", encounter.swarms, mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "pokegear_hoenn", encounter.pokegearMusic && encounter.pokegearMusic.hoenn, mapHeadersUsingEncounterFile);
    scanSlotList(encounterFileID, "pokegear_sinnoh", encounter.pokegearMusic && encounter.pokegearMusic.sinnoh, mapHeadersUsingEncounterFile);
  }

  for (const bucket of Object.values(byItemKey)) {
    bucket.references.sort((a, b) => {
      if (a.encounterFileID !== b.encounterFileID) return a.encounterFileID - b.encounterFileID;
      if (a.encounterType !== b.encounterType) return a.encounterType.localeCompare(b.encounterType);
      if (a.speciesName !== b.speciesName) return a.speciesName.localeCompare(b.speciesName);
      if (a.slot !== b.slot) return (a.slot ?? Number.POSITIVE_INFINITY) - (b.slot ?? Number.POSITIVE_INFINITY);
      return a.heldItemSlot - b.heldItemSlot;
    });
  }

  return { byItemKey, byItemId };
}

function buildTrainerLocationIndex(groupedEventOverworlds, mapHeaders, locationNamesRaw, options = {}) {
  const trainerCount = Number.isFinite(options.trainerCount) ? options.trainerCount : 0;
  const log = options.log;
  const byTrainer = new Map();
  const dedupe = new Set();
  let overworldMatchCount = 0;

  function locationRawFromMapHeader(mapHeader) {
    const mapNameIndex = parseNumeric(mapHeader.MapNameIndexInTextArchive);
    return mapNameIndex !== null && mapNameIndex >= 0 && mapNameIndex < locationNamesRaw.length
      ? locationNamesRaw[mapNameIndex]
      : `unknown_location_${mapNameIndex}`;
  }

  function addRecord(trainerId, locationRaw, payload) {
    if (!Number.isFinite(trainerId) || trainerId < 0 || trainerId >= trainerCount) return;
    const normalizedLocation = normalizeName(locationRaw);
    if (!normalizedLocation) return;
    const key = [
      trainerId,
      normalizedLocation,
      payload.source,
      payload.headerID,
      payload.eventFileID,
      payload.scriptFileID,
      payload.scriptNumber,
      payload.owSpriteID,
      payload.orientation,
    ].join("|");
    if (dedupe.has(key)) return;
    dedupe.add(key);

    if (!byTrainer.has(trainerId)) byTrainer.set(trainerId, []);
    byTrainer.get(trainerId).push({
      trainerId,
      locationName: normalizedLocation,
      locationRaw,
      source: payload.source,
      headerID: payload.headerID,
      eventFileID: payload.eventFileID,
      scriptFileID: payload.scriptFileID,
      scriptNumber: payload.scriptNumber ?? null,
      spriteId: payload.owSpriteID ?? null,
      orientation: payload.orientation ?? null,
    });
    if (payload.source === "event_script_number") overworldMatchCount += 1;
  }

  for (const mapHeader of mapHeaders) {
    const headerID = parseNumeric(mapHeader.HeaderID);
    const eventFileID = String(mapHeader.EventFileID);
    const scriptFileIDRaw = parseNumeric(mapHeader.ScriptFileID);
    const scriptFileID = scriptFileIDRaw !== null ? (scriptFileIDRaw & 0xFFFF) : null;
    const locationRaw = locationRawFromMapHeader(mapHeader);

    const eventEntries = groupedEventOverworlds[eventFileID] || [];
    for (const entry of eventEntries) {
      const scriptNumber = parseNumeric(entry.ScriptNumber);
      if (scriptNumber === null) continue;
      if (scriptNumber >= 3000 && scriptNumber < 3000 + trainerCount) {
        addRecord(scriptNumber - 3000, locationRaw, {
          source: "event_script_number",
          headerID,
          eventFileID,
          scriptFileID,
          scriptNumber,
          owSpriteID: parseNumeric(entry.OwSpriteID ?? entry.owSpriteID),
          orientation: parseNumeric(entry.Orientation ?? entry.orientation),
        });
      }
    }
  }

  const canonicalByTrainer = {};
  for (const [trainerId, records] of byTrainer.entries()) {
    const overworldRecord = records.find((r) => r.source === "event_script_number");
    const locationRecord = overworldRecord || records[0] || null;
    canonicalByTrainer[trainerId] = {
      location: locationRecord ? (locationRecord.locationRaw || locationRecord.locationName) : "unknown_location",
      spriteId: overworldRecord && Number.isFinite(overworldRecord.spriteId) ? overworldRecord.spriteId : null,
      orientation: overworldRecord && Number.isFinite(overworldRecord.orientation) ? overworldRecord.orientation : null,
    };
  }

  if (log) {
    log(`Trainer locations: trainers=${Object.keys(canonicalByTrainer).length}, overworldMatches=${overworldMatchCount}`);
  }

  return {
    byTrainer: canonicalByTrainer,
    stats: {
      trainerCount: Object.keys(canonicalByTrainer).length,
      overworldMatchCount,
    },
  };
}

function applyTrainerLocationDataToFormattedSets(formattedSets, trainerLocationById) {
  const out = {};
  const formatSetNameWithLocation = (setName, location) => {
    const base = String(setName || "").trimEnd();
    if (!location || location === "unknown_location") return `${base} `;
    const locationText = sanitizeFormattedSetTitleText(location);
    if (!locationText) return `${base} `;
    return `${base} |${locationText}| `;
  };
  const trainerMetaById = new Map();
  for (const sets of Object.values(formattedSets || {})) {
    for (const setData of Object.values(sets || {})) {
      const trainerId = Number(setData?.tr_id);
      if (!Number.isFinite(trainerId)) continue;
      if (trainerMetaById.has(trainerId)) continue;
      const loc = trainerLocationById[trainerId];
      const location = loc && loc.location ? loc.location : "unknown_location";
      trainerMetaById.set(trainerId, {
        trainerClassName: setData?._trainerClassName || "",
        trainerName: setData?._trainerName || "",
        location,
      });
    }
  }
  const trainerInstanceById = {};
  const trainerDupes = new Map();
  const trainerIds = Array.from(trainerMetaById.keys()).sort((a, b) => a - b);
  for (const trainerId of trainerIds) {
    const meta = trainerMetaById.get(trainerId);
    const key = [
      sanitizeFormattedSetTitleText(meta.trainerClassName),
      sanitizeFormattedSetTitleText(meta.trainerName),
      sanitizeFormattedSetTitleText(meta.location),
    ].join("::");
    const instance = (trainerDupes.get(key) || 0) + 1;
    trainerDupes.set(key, instance);
    trainerInstanceById[trainerId] = instance;
  }
  for (const [speciesName, sets] of Object.entries(formattedSets || {})) {
    out[speciesName] = {};
    for (const [, setData] of Object.entries(sets || {})) {
      const trainerId = Number(setData?.tr_id);
      const loc = Number.isFinite(trainerId) ? trainerLocationById[trainerId] : null;
      const location = loc && loc.location ? loc.location : "unknown_location";
      const trainerInstance = Number.isFinite(trainerId) ? (trainerInstanceById[trainerId] || 1) : 1;
      const baseSetName = makeFormattedSetTitle({
        level: Number(setData?.level) || 0,
        stars: Number(setData?._dupeStars) || 0,
        trainerClassName: setData?._trainerClassName || "",
        trainerName: setData?._trainerName || "",
        trainerInstance,
      });
      const finalSetName = formatSetNameWithLocation(baseSetName, location);
      const nextSetData = {
        ...setData,
        location,
        spriteId: loc ? (loc.spriteId ?? null) : null,
        orientation: loc ? (loc.orientation ?? null) : null,
      };
      delete nextSetData._trainerClassName;
      delete nextSetData._trainerName;
      delete nextSetData._dupeStars;
      out[speciesName][finalSetName] = nextSetData;
    }
  }
  return out;
}

function normName(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function normalizeDesc(s) {
  if (s == null) return "";
  return String(s)
    .replace(/\\xE000/g, " ")
    .replace(/\uE000/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCaseWord(s) {
  if (s == null) return "";
  const lower = String(s).trim().toLowerCase();
  return lower ? lower[0].toUpperCase() + lower.slice(1) : "";
}

function titleCaseType(s) {
  if (s == null) return "";
  const lower = String(s).trim().toLowerCase();
  return lower ? lower[0].toUpperCase() + lower.slice(1) : "";
}

function parseBool(raw) {
  if (typeof raw === "boolean") return raw;
  const cleaned = String(raw).trim().replace(/^\[/, "").replace(/\]$/, "").toLowerCase();
  if (cleaned === "true" || cleaned === "1") return true;
  return false;
}

function parseEvolutionCell(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  if (!s) return null;
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  const parts = s.split("|");
  if (parts.length < 3) return null;
  return { method: parts[0], param: parts[1], target: parts[2] };
}

export function mapEvoMethod(method) {
  const m = String(method || "");
  if (Object.prototype.hasOwnProperty.call(EVOLUTION_METHOD_TO_DDEX, m)) {
    return EVOLUTION_METHOD_TO_DDEX[m];
  }
  if (m.includes("Friendship")) return "levelFriendship";
  if (m.includes("Trade") && m.includes("Item")) return "tradeItem";
  if (m.includes("Trade")) return "trade";
  if (m.includes("Item")) return "useItem";
  if (m.includes("KnowsMove")) return "levelMove";
  if (m.includes("LevelingUp")) return "level";
  return "levelExtra";
}

export function evolutionMethodName(methodId, { hgEngine = false } = {}) {
  const names = hgEngine ? HG_ENGINE_EVOLUTION_METHOD_NAMES : EVOLUTION_METHOD_NAMES;
  return names[methodId] ?? String(methodId);
}

function evolutionMethodId(methodName) {
  const vanillaId = EVOLUTION_METHOD_NAMES.indexOf(methodName);
  if (vanillaId >= 0) return vanillaId;
  return HG_ENGINE_EVOLUTION_METHOD_NAMES.indexOf(methodName);
}

function normalizeEvoParam(raw) {
  if (raw == null) return "";
  const param = String(raw).trim();
  if (!param || param.toLowerCase() === "ignored" || param === "-") return "";
  if (/^\d+$/.test(param)) return Number(param);
  return param;
}

function buildSpeciesData(personalData, learnsetData, evolutionData, tmhmData, { tutorsBySpecies, tutorsBySource } = {}) {
  const evoByName = new Map();
  const preEvoByTarget = new Map();

  for (let i = 0; i < evolutionData.length; i += 1) {
    const evoEntry = evolutionData[i];
    if (!evoEntry || !evoEntry.Name || evoEntry.Name === "-----") continue;
    const sourceName = canonicalizeExportSpeciesName(evoEntry.Name);
    const evoColumns = Object.keys(evoEntry)
      .filter((key) => key === "[Method|Param|Target]" || key.startsWith("[Method|Param|Target]"))
      .sort((a, b) => {
        const aNum = Number(a.replace("[Method|Param|Target]", "")) || 0;
        const bNum = Number(b.replace("[Method|Param|Target]", "")) || 0;
        return aNum - bNum;
      });

    for (const column of evoColumns) {
      const parsed = parseEvolutionCell(evoEntry[column]);
      if (!parsed) continue;
      const methodId = evolutionMethodId(parsed.method);
      const mappedMethod = mapEvoMethod(parsed.method);
      const param = normalizeEvoParam(parsed.param);
      const target = canonicalizeExportSpeciesName(parsed.target);
      if (!target) continue;

      const existingEvos = evoByName.get(sourceName) || [];
      existingEvos.push({ target, method: mappedMethod, methodId, param });
      evoByName.set(sourceName, existingEvos);

      if (!preEvoByTarget.has(target)) {
        preEvoByTarget.set(target, { method: mappedMethod, methodId, param });
      }
    }
  }

  const out = {};
  for (let i = 0; i < personalData.length; i += 1) {
    const entry = personalData[i];
    if (!entry || !entry.Name || entry.Name === "-----") continue;

    const name = canonicalizeExportSpeciesName(entry.Name);
    const num = Number(entry.ID);
    const type1 = titleCaseType(entry.Type1);
    const type2 = titleCaseType(entry.Type2);
    const types = type2 && type2 !== type1 ? [type1, type2] : [type1];

    const item1 = String(entry.Item1 || "").trim() || "None";
    const item2 = String(entry.Item2 || "").trim() || "None";

    const bs = {
      hp: Number(String(entry.BaseHP || "0").trim()),
      at: Number(String(entry.BaseAttack || "0").trim()),
      df: Number(String(entry.BaseDefense || "0").trim()),
      sa: Number(String(entry.BaseSpecialAttack || "0").trim()),
      sd: Number(String(entry.BaseSpecialDefense || "0").trim()),
      sp: Number(String(entry.BaseSpeed || "0").trim()),
    };
    const rawCatchRate = typeof entry.CatchRate === "undefined" ? "" : String(entry.CatchRate).trim();
    const catchRate = rawCatchRate === "" ? null : Number(rawCatchRate);

    const learnsetEntry = learnsetData[i] || {};
    const learnset = [];
    const levelKeys = Object.keys(learnsetEntry)
      .filter((k) => k.startsWith("LevelMove"))
      .sort((a, b) => {
        const an = Number(a.replace("LevelMove", ""));
        const bn = Number(b.replace("LevelMove", ""));
        return an - bn;
      });
    for (const key of levelKeys) {
      const raw = String(learnsetEntry[key] || "").trim();
      if (!raw) continue;
      const parts = raw.split("|");
      if (parts.length < 2) continue;
      const levelStr = String(parts[0]).trim();
      const moveName = String(parts.slice(1).join("|")).trim();
      if (!moveName) continue;
      const level = /^\d+$/.test(levelStr) ? Number(levelStr) : levelStr;
      learnset.push([level, moveName]);
    }

    const tmEntry = tmhmData[i] || {};
    const tms = [];
    for (const key of Object.keys(tmEntry)) {
      if (key === "ID" || key === "Name") continue;
      if (!parseBool(tmEntry[key])) continue;
      const moveName = key.includes(" - ") ? key.split(" - ", 2)[1] : key;
      tms.push(String(moveName).trim());
    }

    const ability1 = String(entry.Ability1 || "").trim();
    let ability2 = String(entry.Ability2 || "").trim();
    if (!ability2 || ability2 === "-") ability2 = "-";
    let ability3 = String(entry.Ability3 || "").trim();
    if (!ability3 || ability3 === "-") ability3 = "-";
    const abs = [ability1 || "-", ability2, ability3];

    const tutors = tutorsBySpecies && Array.isArray(tutorsBySpecies[i]) ? tutorsBySpecies[i] : null;
    const tutorSources =
      tutorsBySource && tutorsBySource[i] && Object.keys(tutorsBySource[i]).length
        ? tutorsBySource[i]
        : null;
    const species = {
      name,
      num,
      types,
      items: [item1, item2, null],
      bs,
      learnset_info: { learnset, tms, ...(tutors ? { tutors } : {}), ...(tutorSources ? { tutorsBySource: tutorSources } : {}) },
      abs,
    };
    if (Number.isFinite(catchRate)) species.catchRate = catchRate;

    const evoInfo = evoByName.get(name);
    if (Array.isArray(evoInfo) && evoInfo.length) {
      species.evos = evoInfo.map((entry) => entry.target);
      species.evoMethods = evoInfo.map((entry) => entry.method);
      species.evoParams = evoInfo.map((entry) => entry.param);
      species.evoMethodIds = evoInfo.map((entry) => entry.methodId);
    }

    const preEvoInfo = preEvoByTarget.get(name);
    if (preEvoInfo) {
      species.evoType = preEvoInfo.method;
      if (preEvoInfo.method === "level" || preEvoInfo.method === "levelExtra") {
        if (typeof preEvoInfo.param === "number") species.evoLevel = preEvoInfo.param;
      } else if (preEvoInfo.method === "useItem") {
        if (preEvoInfo.param !== "") species.evoItem = String(preEvoInfo.param);
      } else if (preEvoInfo.method === "levelMove") {
        if (preEvoInfo.param !== "") species.evoMove = String(preEvoInfo.param);
      }
    }

    out[name] = species;
  }

  return out;
}

function buildMovesData(moveData) {
  const out = {};
  for (const entry of moveData) {
    if (!entry) continue;
    const name = String(entry["Move Name"] || "").trim();
    const rawId = Number(String(entry["Move ID"] || "").trim());
    if (!name || name === "-" || !Number.isFinite(rawId) || rawId <= 0) continue;
    const effectId = parseNumeric(entry["Effect ID"] ?? entry.effect ?? entry["Effect"]);
    const effectChance = parseNumeric(
      entry["Side Effect Probability"] ??
        entry.sideEffectProbability ??
        entry["Effect Chance"] ??
        entry.effectChance
    );

    const move = {
      t: titleCaseType(entry["Move Type"]),
      bp: Number(String(entry.Power || "0").trim()),
      cat: titleCaseWord(entry["Move Split"]),
      pp: Number(String(entry.PP || "0").trim()),
      acc: Number(String(entry.Accuracy || "0").trim()),
      prio: Number(String(entry.Priority || "0").trim()),
      name,
      num: rawId - 1,
      e_id: Number.isFinite(effectId) ? effectId : 0,
    };
    if (Number.isFinite(effectChance)) move.e_chance = effectChance;
    out[name] = move;
  }
  return out;
}

function mapSpeciesToBackupPoks(speciesData) {
  const out = {};
  const baseStatsByNormalizedName = {};
  for (const [name, entry] of Object.entries(speciesData || {})) {
    const normalizedName = normalizeBackupPokemonName(name);
    if (!normalizedName) continue;
    if (!entry || !entry.bs) continue;
    baseStatsByNormalizedName[normalizedName] = {
      hp: Number(entry.bs.hp || 0),
      at: Number(entry.bs.at || 0),
      df: Number(entry.bs.df || 0),
      sa: Number(entry.bs.sa || 0),
      sd: Number(entry.bs.sd || 0),
      sp: Number(entry.bs.sp || 0),
    };
  }

  for (const [name, entry] of Object.entries(speciesData || {})) {
    const normalizedName = normalizeBackupPokemonName(name);
    if (!normalizedName) continue;
    const bs = entry && entry.bs
      ? {
          hp: Number(entry.bs.hp || 0),
          at: Number(entry.bs.at || 0),
          df: Number(entry.bs.df || 0),
          sa: Number(entry.bs.sa || 0),
          sd: Number(entry.bs.sd || 0),
          sp: Number(entry.bs.sp || 0),
        }
      : { hp: 0, at: 0, df: 0, sa: 0, sd: 0, sp: 0 };
    const species = { bs };
    if (Array.isArray(entry.types) && entry.types.length) {
      species.types = entry.types.slice();
    }
    if (Array.isArray(entry.abs) && entry.abs.length) {
      const abilities = {};
      if (entry.abs[0] && entry.abs[0] !== "-") abilities["0"] = entry.abs[0];
      if (entry.abs[1] && entry.abs[1] !== "-") abilities["1"] = entry.abs[1];
      if (entry.abs[2] && entry.abs[2] !== "-") abilities.H = entry.abs[2];
      if (Object.keys(abilities).length) species.abilities = abilities;
    }
    const learnsetRaw = Array.isArray(entry?.learnset_info?.learnset) ? entry.learnset_info.learnset : [];
    const tmsRaw = Array.isArray(entry?.learnset_info?.tms) ? entry.learnset_info.tms : [];
    species.learnset_info = {
      learnset: learnsetRaw.map((row) => [row?.[0], normalizeBackupMoveName(row?.[1])]),
      tms: tmsRaw.map((move) => normalizeBackupMoveName(move)),
    };
    out[normalizedName] = species;

    if (/\s-\s/.test(String(name || ""))) {
      const baseRawName = String(name).split(/\s-\s/, 1)[0].trim();
      const normalizedBaseName = normalizeBackupPokemonName(baseRawName);
      const glitchedName = normalizeBackupPokemonName(`${normalizedName}-Glitched`);
      const baseStats = baseStatsByNormalizedName[normalizedBaseName] || bs;
      const glitchedSpecies = {
        ...species,
        bs: {
          hp: Number(baseStats.hp || 0),
          at: Number(baseStats.at || 0),
          df: Number(baseStats.df || 0),
          sa: Number(baseStats.sa || 0),
          sd: Number(baseStats.sd || 0),
          sp: Number(baseStats.sp || 0),
        },
      };
      if (Array.isArray(species.types)) glitchedSpecies.types = species.types.slice();
      if (species.abilities && typeof species.abilities === "object") {
        glitchedSpecies.abilities = { ...species.abilities };
      }
      if (species.learnset_info && typeof species.learnset_info === "object") {
        glitchedSpecies.learnset_info = {
          learnset: Array.isArray(species.learnset_info.learnset)
            ? species.learnset_info.learnset.map((row) => [row?.[0], row?.[1]])
            : [],
          tms: Array.isArray(species.learnset_info.tms) ? species.learnset_info.tms.slice() : [],
        };
      }
      out[glitchedName] = glitchedSpecies;
    }
  }
  return out;
}

function mapMovesToBackupMoves(movesData) {
  const out = {};
  for (const [name, entry] of Object.entries(movesData || {})) {
    const normalizedName = normalizeBackupMoveName(name);
    if (!normalizedName) continue;
    if (Object.prototype.hasOwnProperty.call(out, normalizedName)) continue;
    const move = {
      basePower: Number(entry.bp || 0),
      pp: Number(entry.pp || 0),
    };
    if (Number.isFinite(entry.acc)) move.acc = Number(entry.acc);
    if (entry.t) move.type = entry.t;
    if (entry.cat) move.category = entry.cat;
    if (Number.isFinite(entry.prio)) move.priority = Number(entry.prio);
    if (Number.isFinite(entry.e_id)) move.e_id = Number(entry.e_id);
    out[normalizedName] = move;
  }
  return out;
}

function buildGlitchedSpeciesRedirects(speciesData) {
  const redirects = {};
  for (const name of Object.keys(speciesData || {})) {
    if (!/\s-\s/.test(String(name || ""))) continue;
    const normalizedName = normalizeBackupPokemonName(name);
    if (!normalizedName || /-Glitched$/i.test(normalizedName)) continue;
    redirects[normalizedName] = normalizeBackupPokemonName(`${normalizedName}-Glitched`);
  }
  return redirects;
}

function normalizeBackupTrainerNameText(value) {
  return String(value || "").replaceAll("CみとみいrVとぷい", "Barry");
}

function buildBackupDataPayload({ formattedSets, speciesData, movesData, poksReplacements, moveReplacements }) {
  const backupPoks = mapSpeciesToBackupPoks(speciesData);
  const glitchedSpeciesRedirects = buildGlitchedSpeciesRedirects(speciesData);
  const normalizedFormattedSets = {};
  const normalizeSetMoves = (moves) => {
    if (!Array.isArray(moves)) return moves;
    return moves.map((move) => {
      const text = String(move || "").trim();
      if (!text || text === "-") return "-";
      return normalizeBackupMoveName(text);
    });
  };
  for (const [speciesName, sets] of Object.entries(formattedSets || {})) {
    const normalizedSpeciesNameRaw = normalizeBackupPokemonName(speciesName);
    if (!normalizedSpeciesNameRaw) continue;
    const redirectedSpeciesName = glitchedSpeciesRedirects[normalizedSpeciesNameRaw];
    const normalizedSpeciesName =
      redirectedSpeciesName && Object.prototype.hasOwnProperty.call(backupPoks, redirectedSpeciesName)
        ? redirectedSpeciesName
        : normalizedSpeciesNameRaw;
    if (!normalizedFormattedSets[normalizedSpeciesName]) {
      normalizedFormattedSets[normalizedSpeciesName] = {};
    }
    for (const [setName, setData] of Object.entries(sets || {})) {
      const normalizedSetName = normalizeBackupTrainerNameText(setName);
      const nextSetData = setData && typeof setData === "object"
        ? {
            ...setData,
            moves: normalizeSetMoves(setData.moves),
            item: normalizeBackupItemName(setData.item),
            reward_item: normalizeBackupItemName(setData.reward_item),
            ...(setData.gender ? { gender: normalizeBackupSetGender(setData.gender) } : {}),
          }
        : setData;
      normalizedFormattedSets[normalizedSpeciesName][normalizedSetName] = nextSetData;
    }
  }
  const backupData = {
    formatted_sets: normalizedFormattedSets,
    poks: backupPoks,
    moves: mapMovesToBackupMoves(movesData),
  };
  if (Object.keys(glitchedSpeciesRedirects).length) {
    backupData._meta = {
      glitched_species_redirects: glitchedSpeciesRedirects,
    };
  }
  if (poksReplacements && Object.keys(poksReplacements).length) {
    backupData.poks_replacements = poksReplacements;
  }
  if (moveReplacements && Object.keys(moveReplacements).length) {
    backupData.move_replacements = moveReplacements;
  }
  return backupData;
}

function toID(text) {
  let value = text;
  if (value != null && value.id) {
    value = value.id;
  } else if (value != null && value.userid) {
    value = value.userid;
  }
  if (typeof value !== "string" && typeof value !== "number") return "";
  return ("" + value)
    .toLowerCase()
    .replace(/é/g, "e")
    .replace(/♀/g, "f")
    .replace(/♂/g, "m")
    .replace(/[^a-z0-9]+/g, "");
}

export function buildRomSaveIncludes({
  personalEntries,
  pokemonNames,
  moveNames,
  itemNames,
  abilityNames,
}) {
  const growths = [];
  const expYields = {};

  for (let i = 0; i < personalEntries.length; i += 1) {
    const entry = personalEntries[i] || {};
    growths.push(Number.isFinite(entry.growthCurve) ? entry.growthCurve : 0);

    const speciesId = toID(pokemonNames[i] || "");
    if (!speciesId) continue;
    expYields[speciesId] = Number.isFinite(entry.givenExp) ? entry.givenExp : 0;
  }

  const normalizeIndexedNames = (names, normalize, zeroFallback) =>
    (Array.isArray(names) ? names : []).map((name, index) => {
      const normalized = normalize(name, index);
      if (normalized) return normalized;
      if (index === 0 && zeroFallback) return zeroFallback;
      return String(index);
    });

  return {
    poks: normalizeIndexedNames(
      pokemonNames,
      normalizeHgeSaveSpeciesName,
      "none"
    ),
    moves: normalizeIndexedNames(
      moveNames,
      (name) => normalizeSaveDexDisplayName("BattleMovedex", name, normalizeBackupMoveName),
      "-"
    ),
    items: normalizeIndexedNames(
      itemNames,
      (name) => normalizeSaveDexDisplayName("BattleItems", name, normalizeBackupItemName),
      "None"
    ),
    growths,
    abilities: normalizeIndexedNames(
      abilityNames,
      (name) =>
        normalizeSaveDexDisplayName(
          "BattleAbilities",
          name,
          (value) => String(value || "").trim()
        ),
      "None"
    ),
    expYields,
  };
}

function buildOverridesAndSearchIndex(data, options) {
  const log = options?.log;
  const gameName = (options?.gameName || data.romId || "rom").toLowerCase();

  const moveData = parseCsvLines(data.csv.moves);
  const personalData = parseCsvLines(data.csv.pokemonPersonal);
  const learnsetData = parseCsvLines(data.csv.learnsets);
  const evolutionData = parseCsvLines(data.csv.evolutions);
  const tmhmData = parseCsvLines(data.csv.tmhm);
  const mapHeaders = parseCsvLines(data.csv.mapHeaders);
  const eventOverworlds = parseCsvLines(data.csv.eventOverworlds);
  const hiddenItemEvents = Array.isArray(data.csv.hiddenItemEvents) ? parseCsvLines(data.csv.hiddenItemEvents) : [];
  if (log) {
    log(`Parsed CSV rows: mapHeaders=${mapHeaders.length}, eventOverworlds=${eventOverworlds.length}, hiddenItemEvents=${hiddenItemEvents.length}`);
    if (mapHeaders.length > 0) {
      log(`MapHeaders sample: ${JSON.stringify(mapHeaders[0])}`);
    }
    if (eventOverworlds.length > 0) {
      log(`EventOverworlds sample: ${JSON.stringify(eventOverworlds[0])}`);
    }
    if (hiddenItemEvents.length > 0) {
      log(`HiddenItemEvents sample: ${JSON.stringify(hiddenItemEvents[0])}`);
    }
    log(`Scripts parsed: ${data.scriptsTextMap ? data.scriptsTextMap.size : 0}`);
    log(`Text banks: items=${data.texts.itemNames?.length ?? 0}, itemDesc=${data.texts.itemDescriptions?.length ?? 0}, abilities=${data.texts.abilityNames?.length ?? 0}, moves=${data.texts.moveNames?.length ?? 0}`);
  }

  const groupedEventOverworlds = groupEventOverworldsByEventFileID(eventOverworlds);
  const groupedHiddenItemEvents = groupHiddenItemEventsByEventFileID(hiddenItemEvents);
  const platinumRockSmashEncounters =
    data.family === "Plat"
      ? extractPlatinumScriptedRockSmashEncounters(data.scriptsTextMap, data.texts.pokemonNames, { log })
      : null;
  const platinumRockSmashLocationKeys =
    platinumRockSmashEncounters && platinumRockSmashEncounters.encs.length
      ? getPlatinumRockSmashLocationKeys(mapHeaders, groupedEventOverworlds, data.texts.locationNames)
      : { wildLocationKeys: new Set(), standaloneLocationNameIds: new Set(), totalHeaders: 0 };
  const commonScriptIds = data.family === "HGSS" ? [2033, 2009] : [2016, 2044];
  const itemLocations = buildItemLocationIndex(
    groupedEventOverworlds,
    groupedHiddenItemEvents,
    mapHeaders,
    data.texts.itemNames,
    data.texts.locationNames,
    data.scriptsTextMap,
    { commonScriptIds }
  );
  const scriptTutorData = extractScriptTutorData(
    data.scriptsTextMap,
    data.texts.pokemonNames,
    { moveNames: data.texts.moveNames }
  );
  const trainerLocations = buildTrainerLocationIndex(
    groupedEventOverworlds,
    mapHeaders,
    data.texts.locationNames,
    { trainerCount: data.trainerCount || 0, log }
  );
  const formattedSetsWithLocations = applyTrainerLocationDataToFormattedSets(
    data.formattedSets || {},
    trainerLocations.byTrainer
  );
  if (log) {
    log(`Item locations: ${itemLocations.totalRecords} records, ${itemLocations.totalItems} items (event=${itemLocations.stats.eventScriptCount}, hidden=${itemLocations.stats.hiddenItemCount}, script=${itemLocations.stats.scriptParseCount}).`);
    log(`Script files: found=${itemLocations.stats.scriptFileFoundCount}, missing=${itemLocations.stats.scriptFileMissingCount}`);
    if (!data.scriptsTextMap || data.scriptsTextMap.size === 0) {
      log("[warn] No script text files parsed; script-based item locations will be missing.");
    }
  }

  const movesData = buildMovesData(moveData);

  const tutorsRaw = data.tutors || {};
  const tutorMoves = Array.isArray(tutorsRaw.moves) ? tutorsRaw.moves : [];
  const tutorCompat = Array.isArray(tutorsRaw.compat) ? tutorsRaw.compat : [];
  const monCount = personalData.length;
  const tutorsBySpeciesSets = Array.from({ length: monCount }, () => new Set());
  let tutorsBySource = null;
  let hasTutorData = false;
  let tutorsInfo = null;

  if (data.family === "Plat" && tutorMoves.length && tutorCompat.length) {
    const tutorLocations = [
      "Route 212",
      "Survival Area",
      "Snowpoint City",
    ];

    const tutorMoveInfo = tutorMoves.map((entry, index) => {
      const moveName = data.texts.moveNames[entry.moveId] ?? `MOVE_${entry.moveId}`;
      return {
        index: index + 1,
        moveId: entry.moveId,
        moveName,
        shards: {
          red: entry.red,
          blue: entry.blue,
          green: entry.green,
          yellow: entry.yellow,
        },
        tutorId: entry.tutorId,
        tutorLocation: tutorLocations[entry.tutorId] || `Tutor_${entry.tutorId}`,
      };
    });

    tutorsInfo = {
      ShardTutor: {
        kind: "shard",
        tutors: [
          { id: 0, location: "Route 212" },
          { id: 1, location: "Survival Area" },
          { id: 2, location: "Snowpoint City" },
        ],
        moves: tutorMoveInfo,
      },
    };

    const compatIndexOffset = (!data.texts.pokemonNames || !data.texts.pokemonNames[0] || data.texts.pokemonNames[0] === "-----")
      ? 1
      : 0;
    if (log) log(`[tutor-debug] compat index offset=${compatIndexOffset}`);

    for (let rowIndex = 0; rowIndex < tutorCompat.length; rowIndex += 1) {
      const speciesIndex = rowIndex + compatIndexOffset;
      if (speciesIndex >= tutorsBySpeciesSets.length) break;
      const row = tutorCompat[rowIndex];
      const shardMoves = [];
      for (let bitIndex = 0; bitIndex < tutorMoves.length; bitIndex += 1) {
        const byteIndex = Math.floor(bitIndex / 8);
        if (byteIndex >= row.length) break;
        const bit = bitIndex % 8;
        if (row[byteIndex] & (1 << bit)) {
          const moveId = tutorMoves[bitIndex].moveId;
          const moveName = data.texts.moveNames[moveId] ?? `MOVE_${moveId}`;
          tutorsBySpeciesSets[speciesIndex].add(moveName);
          shardMoves.push(moveName);
        }
      }
      if (shardMoves.length) {
        if (!tutorsBySource) {
          tutorsBySource = Array.from({ length: tutorsBySpeciesSets.length }, () => ({}));
        }
        tutorsBySource[speciesIndex].ShardTutor = shardMoves;
      }
    }
    hasTutorData = true;

    if (log) {
      const sampleCount = Math.min(5, tutorCompat.length);
      for (let rowIndex = 0; rowIndex < sampleCount; rowIndex += 1) {
        const speciesIndex = rowIndex + compatIndexOffset;
        if (speciesIndex >= tutorsBySpeciesSets.length) break;
        const row = tutorCompat[rowIndex];
        const bits = [];
        const moves = [];
        for (let bitIndex = 0; bitIndex < tutorMoves.length; bitIndex += 1) {
          const byteIndex = Math.floor(bitIndex / 8);
          if (byteIndex >= row.length) break;
          const bit = bitIndex % 8;
          if (row[byteIndex] & (1 << bit)) {
            bits.push(bitIndex + 1);
            const moveId = tutorMoves[bitIndex].moveId;
            const moveName = data.texts.moveNames[moveId] ?? `MOVE_${moveId}`;
            moves.push(moveName);
          }
        }
        const monName = data.texts.pokemonNames[speciesIndex] ?? `SPECIES_${speciesIndex}`;
        log(`[tutor-debug] row=${rowIndex} idx=${speciesIndex} name=${monName} bytes=${row.map((b) => b.toString(16).padStart(2, "0")).join(" ")} moves=${moves.join(", ") || "-"}`);
      }
    }
  }

  if (scriptTutorData && scriptTutorData.bySpecies && scriptTutorData.bySpecies.size) {
    for (const [speciesId, moves] of scriptTutorData.bySpecies.entries()) {
      if (speciesId < 0 || speciesId >= tutorsBySpeciesSets.length) continue;
      for (const moveName of moves) tutorsBySpeciesSets[speciesId].add(moveName);
      hasTutorData = true;
    }
  }

  if (scriptTutorData && scriptTutorData.byScriptSpecies && scriptTutorData.byScriptSpecies.size) {
    if (!tutorsBySource) {
      tutorsBySource = Array.from({ length: tutorsBySpeciesSets.length }, () => ({}));
    }
    for (const [scriptId, monMap] of scriptTutorData.byScriptSpecies.entries()) {
      const key = `Script${scriptId}Tutor`;
      for (const [speciesId, moves] of monMap.entries()) {
        if (speciesId < 0 || speciesId >= tutorsBySource.length) continue;
        const list = Array.from(moves);
        if (!list.length) continue;
        tutorsBySource[speciesId][key] = list;
      }
    }
  }

  if (scriptTutorData && scriptTutorData.byScript && scriptTutorData.byScript.size) {
    if (!tutorsInfo) tutorsInfo = {};
    for (const [scriptId, moves] of scriptTutorData.byScript.entries()) {
      const key = `Script${scriptId}Tutor`;
      tutorsInfo[key] = {
        kind: "script",
        scriptFileId: scriptId,
        moves: Array.from(moves),
      };
    }
  }

  const tutorsBySpecies = hasTutorData
    ? tutorsBySpeciesSets.map((set) => Array.from(set))
    : null;

  const tutorsDebug = {};
  if (hasTutorData) {
    for (let i = 0; i < tutorsBySpeciesSets.length; i += 1) {
      const monName = data.texts.pokemonNames[i] ?? `SPECIES_${i}`;
      for (const moveName of tutorsBySpeciesSets[i]) {
        if (!tutorsDebug[moveName]) tutorsDebug[moveName] = [];
        tutorsDebug[moveName].push(monName);
      }
    }
  }

  const speciesData = buildSpeciesData(personalData, learnsetData, evolutionData, tmhmData, { tutorsBySpecies, tutorsBySource });

  return Promise.all([
    fetchLines("./vanilla_texts/moves.txt", log),
    fetchLines("./vanilla_texts/ability_descriptions.txt", log),
    fetchLines("./vanilla_texts/move_descriptions.txt", log),
    fetchLines("./vanilla_texts/pokedex.txt", log),
  ]).then(([vanillaMoves, vanillaAbilityDesc, vanillaDesc, vanillaPokedex]) => {
        const textsAbilities = data.texts.abilityNames;
        const textsItems = data.texts.itemNames;
        const textsMoves = data.texts.moveNames;
        const textsAbilityDesc = data.texts.abilityDescriptions;
        const textsItemDesc = data.texts.itemDescriptions;
        const textsLocations = data.texts.locationNames;
        const textsDesc = data.texts.moveDescriptions;
        const textsPokemon = data.texts.pokemonNames;

        if (textsMoves.length !== vanillaMoves.length) {
          if (log) log(`[warn] moves.txt length mismatch: ${textsMoves.length} vs ${vanillaMoves.length}`);
        }
        if (textsDesc.length !== vanillaDesc.length) {
          if (log) log(`[warn] move_descriptions length mismatch: ${textsDesc.length} vs ${vanillaDesc.length}`);
        }
        if (textsAbilityDesc.length !== vanillaAbilityDesc.length) {
          if (log) log(`[warn] ability_descriptions length mismatch: ${textsAbilityDesc.length} vs ${vanillaAbilityDesc.length}`);
        }
        if (textsItems.length !== textsItemDesc.length) {
          if (log) log(`[warn] items length mismatch: ${textsItems.length} vs ${textsItemDesc.length}`);
        }

        const nameMismatches = new Set();
        for (const move of Object.values(movesData)) {
          const num = move.num;
          const idx = num + 1;
          if (idx < textsMoves.length && idx < vanillaMoves.length) {
            const t = textsMoves[idx];
            const v = vanillaMoves[idx];
            if (normName(t) !== normName(v)) nameMismatches.add(num);
          }
        }

        const outMoves = {};
        for (const [key, move] of Object.entries(movesData)) {
          const num = move.num;
          const idx = num + 1;
          const desc = idx < textsDesc.length ? normalizeDesc(textsDesc[idx]) : "-";
          const oldDesc = idx < vanillaDesc.length ? normalizeDesc(vanillaDesc[idx]) : "-";
          const nextMove = { ...move, desc };
          if (!nameMismatches.has(num) && oldDesc !== desc) {
            nextMove.oldDesc = oldDesc;
          }
          outMoves[key] = nextMove;
        }

        const abilitiesOut = {};
        const maxAbilities = Math.min(textsAbilities.length, textsAbilityDesc.length);
        for (let i = 0; i < maxAbilities; i += 1) {
          const name = textsAbilities[i];
          const key = normName(name);
          if (!key) continue;
          const desc = normalizeDesc(textsAbilityDesc[i]);
          if (!desc) continue;

          const oldDesc = normalizeDesc(vanillaAbilityDesc[i]);
          const entry = { name, desc };
          if (oldDesc && oldDesc !== desc) entry.oldDesc = oldDesc;
          abilitiesOut[key] = entry;
        }

        const itemToWilds = {};
        for (const [pokeKey, poke] of Object.entries(speciesData)) {
          const itemList = Array.isArray(poke.items)
            ? poke.items
            : Array.isArray(poke.item)
              ? poke.item
              : [];
          for (const rawItem of itemList) {
            if (!rawItem || rawItem === "None") continue;
            if (!itemToWilds[rawItem]) itemToWilds[rawItem] = new Set();
            itemToWilds[rawItem].add(poke.name || pokeKey);
          }
        }

        const undergroundLocationKey = "theunderground";
        const undergroundLocationName = "The Underground";
        const miningTable =
          data.family === "Plat" &&
          data.debug &&
          data.debug.miningTable &&
          data.debug.miningTable.status === "ok"
            ? data.debug.miningTable
            : null;
        const undergroundBagItemIds = new Set();
        if (miningTable && miningTable.aggregates && miningTable.aggregates.byBagItemId) {
          for (const [bagItemId, aggregate] of Object.entries(miningTable.aggregates.byBagItemId)) {
            const weights = aggregate && aggregate.weights ? aggregate.weights : null;
            const hasAnyWeight = weights
              ? Object.values(weights).some((value) => Number(value || 0) > 0)
              : false;
            if (hasAnyWeight) undergroundBagItemIds.add(Number(bagItemId));
          }
        }

        const itemsOut = {};
        const byItem = itemLocations && itemLocations.byItem ? itemLocations.byItem : {};
        for (let i = 0; i < textsItems.length; i += 1) {
          const name = textsItems[i];
          const key = normName(name);
          if (!key) continue;

          const desc = normalizeDesc(textsItemDesc[i]);
          if (!desc) continue;

          const entry = { name, desc };

          const locationRecords = byItem[key] || [];
          const ground = new Set();
          const hiddenGround = new Set();
          const npcs = [];
          const npcKeySet = new Set();

          for (const record of locationRecords) {
            if (record.foundMethod === "event_script_number" && record.locationName) {
              ground.add(record.locationName);
            } else if (record.foundMethod === "hidden_item" && record.locationName) {
              ground.add(record.locationName);
              hiddenGround.add(record.locationName);
            } else if (record.foundMethod === "script_parse" && record.locationName) {
              const spriteID =
                record.owSpriteID !== null && record.owSpriteID !== undefined
                  ? Number.parseInt(record.owSpriteID, 10)
                  : null;
              const orientation =
                record.orientation !== null && record.orientation !== undefined
                  ? Number.parseInt(record.orientation, 10)
                  : null;
              const npcKey = `${spriteID === null || Number.isNaN(spriteID) ? "nosprite" : spriteID}|${record.locationName}|${orientation === null || Number.isNaN(orientation) ? "na" : orientation}`;
              if (!npcKeySet.has(npcKey)) {
                npcKeySet.add(npcKey);
                npcs.push({
                  spriteID: spriteID === null || Number.isNaN(spriteID) ? null : spriteID,
                  location: record.locationName,
                  orientation: orientation === null || Number.isNaN(orientation) ? 0 : orientation,
                });
              }
            }
          }

          if (undergroundBagItemIds.has(i)) {
            ground.add(undergroundLocationKey);
          }

          const wildSet = itemToWilds[name];
          if (ground.size > 0) entry.ground_locations = Array.from(ground);
          if (hiddenGround.size > 0) entry.hidden_ground_locations = Array.from(hiddenGround);
          if (wildSet && wildSet.size > 0) entry.wilds = Array.from(wildSet);
          if (npcs.length > 0) entry.npcs = npcs;
          itemsOut[key] = entry;
        }

        const isHGSS = data.family === "HGSS";
        const grassRates = [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1];
        const surfRates = [60, 30, 5, 4, 1];
        const hasPlatinumRockSmash =
          !isHGSS &&
          platinumRockSmashEncounters &&
          Array.isArray(platinumRockSmashEncounters.encs) &&
          platinumRockSmashEncounters.encs.length > 0 &&
          (
            platinumRockSmashLocationKeys.wildLocationKeys.size > 0 ||
            platinumRockSmashLocationKeys.standaloneLocationNameIds.size > 0
          );

        const encounterTypes = isHGSS
          ? [
              "time_morning",
              "surf",
              "old_rod",
              "good_rod",
              "super_rod",
              "rock_smash",
              "swarm",
              "time_day",
              "time_night",
              "hoenn_music",
              "sinnoh_music",
            ]
          : [
              "grass",
              "surf",
              "old_rod",
              "good_rod",
              "super_rod",
              "radar",
              "swarm",
              "time_day",
              "time_night",
              "dual_ruby",
              "dual_sapphire",
              "dual_emerald",
              "dual_fire_red",
              "dual_leaf_green",
              ...(hasPlatinumRockSmash ? ["rock_smash"] : []),
            ];

        const defaultRates = isHGSS
          ? {
              time_morning: grassRates,
              surf: surfRates,
              old_rod: surfRates,
              good_rod: surfRates,
              super_rod: surfRates,
              rock_smash: [90, 10],
              swarm: grassRates.slice(0, 4),
              time_day: grassRates,
              time_night: grassRates,
              hoenn_music: [20, 20],
              sinnoh_music: [20, 20],
            }
          : {
              grass: grassRates,
              surf: surfRates,
              old_rod: [60, 30, 5, 4, 1],
              good_rod: [40, 40, 15, 4, 1],
              super_rod: [40, 40, 15, 4, 1],
              radar: [10, 10, 1, 1],
              swarm: [20, 20],
              time_day: [10, 10],
              time_night: [10, 10],
              dual_ruby: [4, 4],
              dual_sapphire: [4, 4],
              dual_emerald: [4, 4],
              dual_fire_red: [4, 4],
              dual_leaf_green: [4, 4],
              ...(hasPlatinumRockSmash ? { rock_smash: platinumRockSmashEncounters.rates } : {}),
            };

        const locationNameRecords = [];
        for (let idx = 0; idx < textsLocations.length; idx += 1) {
          const rawName = String(textsLocations[idx] || "").trim();
          if (!rawName) continue;
          locationNameRecords.push({ rawName, locationNameId: idx });
        }

        function assignLocationSectionNames(records, sectionCounts) {
          const recordsByRawName = new Map();
          for (const record of records) {
            if (!record || !record.rawName) continue;
            if (!recordsByRawName.has(record.rawName)) recordsByRawName.set(record.rawName, []);
            recordsByRawName.get(record.rawName).push(record);
          }

          for (const group of recordsByRawName.values()) {
            group.sort((a, b) => {
              const aLocationNameId = Number.isFinite(a.locationNameId) ? a.locationNameId : Number.MAX_SAFE_INTEGER;
              const bLocationNameId = Number.isFinite(b.locationNameId) ? b.locationNameId : Number.MAX_SAFE_INTEGER;
              if (aLocationNameId !== bLocationNameId) return aLocationNameId - bLocationNameId;
              const aWildId = Number.isFinite(a.wildId) ? a.wildId : Number.MAX_SAFE_INTEGER;
              const bWildId = Number.isFinite(b.wildId) ? b.wildId : Number.MAX_SAFE_INTEGER;
              return aWildId - bWildId;
            });

            for (const record of group) {
              const count = (sectionCounts.get(record.rawName) || 0) + 1;
              sectionCounts.set(record.rawName, count);
              record.name = count > 1 ? `${record.rawName} Section ${count}` : record.rawName;
            }
          }
        }

        const mappedLocationRecords = [];
        const mappedLocationDedupe = new Set();
        for (const header of mapHeaders) {
          const wildId = Number.parseInt(header.WildPokemonFileID, 10);
          if (!Number.isFinite(wildId) || wildId === 65535) continue;
          const idx = Number.parseInt(header.MapNameIndexInTextArchive, 10);
          const rawName =
            Number.isFinite(idx) && idx >= 0 && idx < textsLocations.length && String(textsLocations[idx] || "").trim()
              ? String(textsLocations[idx] || "").trim()
              : `unknown_${wildId}`;
          const locationNameId = Number.isFinite(idx) ? idx : null;
          const dedupeKey = [wildId, locationNameId, rawName].join("|");
          if (mappedLocationDedupe.has(dedupeKey)) continue;
          mappedLocationDedupe.add(dedupeKey);
          mappedLocationRecords.push({ wildId, rawName, locationNameId });
        }

        const locationSectionCounts = new Map();
        assignLocationSectionNames(mappedLocationRecords, locationSectionCounts);

        const fileIdToLocations = new Map();
        for (const record of mappedLocationRecords) {
          if (!fileIdToLocations.has(record.wildId)) fileIdToLocations.set(record.wildId, []);
          fileIdToLocations.get(record.wildId).push({
            name: record.name,
            locationNameId: record.locationNameId,
          });
        }

        const mappedLocationNameIds = new Set(
          mappedLocationRecords
            .map((record) => record.locationNameId)
            .filter((locationNameId) => Number.isFinite(locationNameId))
        );
        const locationNameInfoList = [];
        for (const record of locationNameRecords) {
          if (mappedLocationNameIds.has(record.locationNameId)) continue;
          const count = (locationSectionCounts.get(record.rawName) || 0) + 1;
          locationSectionCounts.set(record.rawName, count);
          locationNameInfoList.push({
            name: count > 1 ? `${record.rawName} Section ${count}` : record.rawName,
            locationNameId: record.locationNameId,
          });
        }

        function makeEncEntry(record) {
          if (!record || record.speciesName === "-----") return null;
          const mn =
            record.minLv !== undefined && record.minLv !== null
              ? record.minLv
              : record.level !== undefined && record.level !== null
                ? record.level
                : 0;
          return { s: record.speciesName, mn };
        }

        function addPlatinumRockSmashEncounters(loc, wildId = null) {
          if (!hasPlatinumRockSmash || !loc) return;
          const locationNameId = parseNumeric(loc.locationNameId);
          if (!Number.isFinite(locationNameId)) return;
          const wildIdNumber = parseNumeric(wildId);
          const hasWildLocation =
            Number.isFinite(wildIdNumber) &&
            platinumRockSmashLocationKeys.wildLocationKeys.has(`${wildIdNumber}|${locationNameId}`);
          const hasStandaloneLocation = platinumRockSmashLocationKeys.standaloneLocationNameIds.has(locationNameId);
          if (!hasWildLocation && !hasStandaloneLocation) return;
          loc.rock_smash = {
            encs: platinumRockSmashEncounters.encs.map((enc) => ({ ...enc })),
          };
        }

        const locationsOut = {};
        const encounterList = Array.isArray(data.encounters)
          ? data.encounters
          : [];

        for (const entry of encounterList) {
          if (!entry || entry.blank) continue;
          const fileId = entry.fileId;
          const locationInfos = fileIdToLocations.get(fileId) || [{
            name: `unknown_${fileId}`,
            locationNameId: null,
          }];

          for (const locationInfo of locationInfos) {
            const rawName = locationInfo.name;
            const key = normName(rawName);
            if (!key) continue;

            const loc = { name: rawName, locationNameId: locationInfo.locationNameId };
            for (const type of encounterTypes) {
              loc[type] = { encs: [] };
            }

            if (Array.isArray(entry.walking)) {
              for (const rec of entry.walking) {
                const enc = makeEncEntry(rec);
                if (enc) loc.grass.encs.push(enc);
              }
            } else if (entry.grass && Array.isArray(entry.walkingLevels)) {
              if (Array.isArray(entry.grass.morning)) {
                for (let idx = 0; idx < entry.grass.morning.length; idx += 1) {
                  const rec = entry.grass.morning[idx];
                  if (!rec) continue;
                  const level = entry.walkingLevels[idx] ?? 0;
                  const enc = makeEncEntry({ ...rec, level });
                  if (enc) loc.time_morning.encs.push(enc);
                }
              }
              if (Array.isArray(entry.grass.day)) {
                for (let idx = 0; idx < entry.grass.day.length; idx += 1) {
                  const rec = entry.grass.day[idx];
                  if (!rec) continue;
                  const level = entry.walkingLevels[idx] ?? 0;
                  const enc = makeEncEntry({ ...rec, level });
                  if (enc) loc.time_day.encs.push(enc);
                }
              }
              if (Array.isArray(entry.grass.night)) {
                for (let idx = 0; idx < entry.grass.night.length; idx += 1) {
                  const rec = entry.grass.night[idx];
                  if (!rec) continue;
                  const level = entry.walkingLevels[idx] ?? 0;
                  const enc = makeEncEntry({ ...rec, level });
                  if (enc) loc.time_night.encs.push(enc);
                }
              }
            }
            if (Array.isArray(entry.surf)) {
              for (const rec of entry.surf) {
                const enc = makeEncEntry(rec);
                if (enc) loc.surf.encs.push(enc);
              }
            }
            if (Array.isArray(entry.rockSmash)) {
              for (const rec of entry.rockSmash) {
                const enc = makeEncEntry(rec);
                if (enc) loc.rock_smash.encs.push(enc);
              }
            }
            if (Array.isArray(entry.oldRod)) {
              for (const rec of entry.oldRod) {
                const enc = makeEncEntry(rec);
                if (enc) loc.old_rod.encs.push(enc);
              }
            }
            if (Array.isArray(entry.goodRod)) {
              for (const rec of entry.goodRod) {
                const enc = makeEncEntry(rec);
                if (enc) loc.good_rod.encs.push(enc);
              }
            }
            if (Array.isArray(entry.superRod)) {
              for (const rec of entry.superRod) {
                const enc = makeEncEntry(rec);
                if (enc) loc.super_rod.encs.push(enc);
              }
            }
            if (Array.isArray(entry.radar)) {
              for (const rec of entry.radar) {
                const enc = makeEncEntry(rec);
                if (enc) loc.radar.encs.push(enc);
              }
            }
            if (Array.isArray(entry.swarms)) {
              for (const rec of entry.swarms) {
                const enc = makeEncEntry(rec);
                if (enc) loc.swarm.encs.push(enc);
              }
            }

            if (entry.pokegearMusic) {
              const hoenn = Array.isArray(entry.pokegearMusic.hoenn) ? entry.pokegearMusic.hoenn : [];
              const sinnoh = Array.isArray(entry.pokegearMusic.sinnoh) ? entry.pokegearMusic.sinnoh : [];
              for (const rec of hoenn) {
                const enc = makeEncEntry(rec);
                if (enc) loc.hoenn_music.encs.push(enc);
              }
              for (const rec of sinnoh) {
                const enc = makeEncEntry(rec);
                if (enc) loc.sinnoh_music.encs.push(enc);
              }
            }

            if (entry.timeSpecific) {
              const day = Array.isArray(entry.timeSpecific.day) ? entry.timeSpecific.day : [];
              for (const rec of day) {
                const enc = makeEncEntry(rec);
                if (enc) loc.time_day.encs.push(enc);
              }
              const night = Array.isArray(entry.timeSpecific.night) ? entry.timeSpecific.night : [];
              for (const rec of night) {
                const enc = makeEncEntry(rec);
                if (enc) loc.time_night.encs.push(enc);
              }
            }

            if (entry.dualSlot) {
              const dualMap = [
                ["ruby", "dual_ruby"],
                ["sapphire", "dual_sapphire"],
                ["emerald", "dual_emerald"],
                ["fireRed", "dual_fire_red"],
                ["leafGreen", "dual_leaf_green"],
              ];
              for (const [srcKey, destKey] of dualMap) {
                const list = Array.isArray(entry.dualSlot[srcKey]) ? entry.dualSlot[srcKey] : [];
                for (const rec of list) {
                  const enc = makeEncEntry(rec);
                  if (enc) loc[destKey].encs.push(enc);
                }
              }
            }

            addPlatinumRockSmashEncounters(loc, fileId);
            locationsOut[key] = loc;
          }
        }

        for (const locationInfo of locationNameInfoList) {
          const key = normName(locationInfo.name);
          if (!key || locationsOut[key]) continue;
          const loc = {
            name: locationInfo.name,
            locationNameId: locationInfo.locationNameId,
          };
          addPlatinumRockSmashEncounters(loc);
          locationsOut[key] = loc;
        }

        if (undergroundBagItemIds.size > 0 && !locationsOut[undergroundLocationKey]) {
          locationsOut[undergroundLocationKey] = {
            name: undergroundLocationName,
            locationNameId: null,
            synthetic: true,
          };
        }

        const ratesOut = {};
        for (const type of encounterTypes) {
          if (isHGSS && type === "swarm") continue;
          ratesOut[type] = defaultRates[type] || [];
        }
        locationsOut.rates = ratesOut;
        if (log && locationsOut.rates) {
          log(`Overrides encs.rates: ${JSON.stringify(locationsOut.rates)}`);
        }

        const poksReplacements = buildReplacementMap(vanillaPokedex, textsPokemon, {
          log,
          label: "pokemon",
          normalizeKey: normalizeBackupPokemonName,
          normalizeValue: normalizeBackupPokemonName,
          normalizeCompare: normalizeName,
          caseInsensitiveKeys: true,
        });
        const moveReplacements = buildReplacementMap(vanillaMoves, textsMoves, {
          log,
          label: "move",
          normalizeKey: normalizeBackupMoveName,
          normalizeValue: normalizeBackupMoveName,
          normalizeCompare: normalizeName,
        });

        const overrides = {
          poks: speciesData,
          encs: locationsOut,
          moves: outMoves,
          items: itemsOut,
          abilities: abilitiesOut,
          ...(tutorsInfo ? { tutors: tutorsInfo } : {}),
          ...(hasTutorData ? { tutorsDebug } : {}),
        };

        if (log) {
          const itemKeys = Object.keys(itemsOut);
          log(`Overrides counts: poks=${Object.keys(speciesData).length}, moves=${Object.keys(outMoves).length}, items=${itemKeys.length}, abilities=${Object.keys(abilitiesOut).length}`);
          if (itemKeys.length <= 5) {
            log(`Item keys sample: ${JSON.stringify(itemKeys)}`);
          } else {
            log(`Item keys sample: ${JSON.stringify(itemKeys.slice(0, 5))}`);
          }
          const rawItemNames = data.texts.itemNames || [];
          const sampleNames = rawItemNames.slice(0, 10).map((x) => String(x || "").trim());
          log(`Item names sample[0..9]: ${JSON.stringify(sampleNames)}`);
        }

        const aliases = window.BattleAliases || {};
        const typeChart = window.BattleTypeChart || {};
        if (!typeChart || Object.keys(typeChart).length === 0) {
          if (log) log("[warn] Type chart not loaded; search index counts may be incomplete.");
        }

        function getItem(collection, str) {
          if (collection[str]) return collection[str];
          if (aliases[str]) return { name: collection[aliases[str]] };
          return { name: str };
        }

        let index = [];
        index = index.concat(Object.keys(speciesData).map((x) => normalizeName(x) + " pokemon"));
        index = index.concat(Object.keys(outMoves).map((x) => normalizeName(x) + " move"));
        index = index.concat(Object.keys(itemsOut).map((x) => x + " item"));
        index = index.concat(Object.keys(abilitiesOut).map((x) => x + " ability"));
        index = index.concat(Object.keys(typeChart).map((x) => toID(x) + " type"));
        index = index.concat(Object.keys(locationsOut)
          .filter((x) => x !== "rates")
          .map((x) => toID(x) + " location"));
        index = index.concat(["physical", "special", "status"].map((x) => toID(x) + " category"));

        const compoundTable = aliases;
        function generateAlias(id, name, type) {
          name = compoundTable[id] || name;
          if (type === "pokemon" && !compoundTable[id]) {
            const species = speciesData[id];
            const baseid = toID(species.baseSpecies);
            if (baseid !== id) {
              name = (compoundTable[baseid] || species.baseSpecies) + " " + species.forme;
            }
          }
          if (name.endsWith(" Mega-X") || name.endsWith(" Mega-Y")) {
            index.push("mega" + toID(name.slice(0, -7) + name.slice(-1)) + " " + type + " " + id + " 0");
            index.push("m" + toID(name.slice(0, -7) + name.slice(-1)) + " " + type + " " + id + " 0");
            index.push("mega" + toID(name.slice(-1)) + " " + type + " " + id + " " + toID(name.slice(0, -7)).length);
          } else if (name.endsWith(" Mega")) {
            index.push("mega" + toID(name.slice(0, -5)) + " " + type + " " + id + " 0");
            index.push("m" + toID(name.slice(0, -5)) + " " + type + " " + id + " 0");
          } else if (name.endsWith(" Alola")) {
            index.push("alolan" + toID(name.slice(0, -6)) + " " + type + " " + id + " 0");
          } else if (name.endsWith(" Galar")) {
            index.push("galarian" + toID(name.slice(0, -6)) + " " + type + " " + id + " 0");
          } else if (name.endsWith(" Hisui")) {
            index.push("hisuian" + toID(name.slice(0, -6)) + " " + type + " " + id + " 0");
          }
          const fullSplit = name.split(/ |-/).map(toID);
          if (fullSplit.length < 2) return;
          const fullAcronym = fullSplit.map((x) => x.charAt(0)).join("") + fullSplit.at(-1).slice(1);
          index.push("" + fullAcronym + " " + type + " " + id + " 0");
          for (let i = 1; i < fullSplit.length; i += 1) {
            index.push("" + fullSplit.slice(i).join("") + " " + type + " " + id + " " + fullSplit.slice(0, i).join("").length);
          }
          const spaceSplit = name.split(" ").map(toID);
          if (spaceSplit.length !== fullSplit.length) {
            const spaceAcronym = spaceSplit.map((x) => x.charAt(0)).join("") + spaceSplit.at(-1).slice(1);
            if (spaceAcronym !== fullAcronym) index.push("" + spaceAcronym + " " + type + " " + id + " 0");
          }
        }

        for (const id in speciesData) {
          const name = speciesData[id].name;
          if (speciesData[id].isCosmeticForme) continue;
          generateAlias(id, name, "pokemon");
        }
        for (const id in outMoves) {
          const name = outMoves[id].name;
          generateAlias(id, name, "move");
        }
        for (const id in itemsOut) {
          const name = itemsOut[id].name;
          generateAlias(id, name, "item");
        }
        for (const id in abilitiesOut) {
          const name = abilitiesOut[id].name;
          generateAlias(id, name, "ability");
        }
        for (const id in locationsOut) {
          if (id === "rates") continue;
          const name = locationsOut[id].name;
          generateAlias(id, name, "location");
        }

        const ultraBeasts = {
          ub01symbiont: "nihilego",
          ub02absorption: "buzzwole",
          ub02beauty: "pheromosa",
          ub03lightning: "xurkitree",
          ub04blade: "kartana",
          ub04blaster: "celesteela",
          ub05glutton: "guzzlord",
          ubburst: "blacephalon",
          ubassembly: "stakataka",
          ubadhesive: "poipole",
          ubstinger: "naganadel",
        };
        for (const [ubCode, id] of Object.entries(ultraBeasts)) {
          index.push(`${ubCode} pokemon ${id} 0`);
        }

        index.sort();
        if (index.indexOf("grass type") !== -1 && index.indexOf("grass egggroup") !== -1) {
          index[index.indexOf("grass type")] = "grass egggroup";
          index[index.indexOf("grass egggroup")] = "grass type";
        }
        if (index.indexOf("fairy type") !== -1 && index.indexOf("fairy egggroup") !== -1) {
          index[index.indexOf("fairy type")] = "fairy egggroup";
          index[index.indexOf("fairy egggroup")] = "fairy type";
        }
        if (index.indexOf("flying type") !== -1 && index.indexOf("flying egggroup") !== -1) {
          index[index.indexOf("flying type")] = "flying egggroup";
          index[index.indexOf("flying egggroup")] = "flying type";
        }
        if (index.indexOf("dragon type") !== -1 && index.indexOf("dragon egggroup") !== -1) {
          index[index.indexOf("dragon type")] = "dragon egggroup";
          index[index.indexOf("dragon egggroup")] = "dragon type";
        }
        if (index.indexOf("bug type") !== -1 && index.indexOf("bug egggroup") !== -1) {
          index[index.indexOf("bug type")] = "bug egggroup";
          index[index.indexOf("bug egggroup")] = "bug type";
        }
        if (index.indexOf("psychic type") !== -1 && index.indexOf("psychic move") !== -1) {
          index[index.indexOf("psychic type")] = "psychic move";
          index[index.indexOf("psychic move")] = "psychic type";
        }
        if (index.indexOf("ditto pokemon") !== -1 && index.indexOf("ditto egggroup") !== -1) {
          index[index.indexOf("ditto pokemon")] = "ditto egggroup";
          index[index.indexOf("ditto egggroup")] = "ditto pokemon";
        }

        const BattleSearchIndex = index.map((x) => {
          const parts = x.split(" ");
          if (parts.length > 3) {
            parts[3] = Number(parts[3]);
            parts[2] = index.indexOf(parts[2] + " " + parts[1]);
          }
          return parts;
        });

        const BattleSearchIndexOffset = BattleSearchIndex.map((entry) => {
          const id = entry[0];
          let name = "";
          switch (entry[1]) {
            case "pokemon": name = getItem(speciesData, id).name || id; break;
            case "move": name = getItem(outMoves, id).name || id; break;
            case "item": name = getItem(itemsOut, id).name || id; break;
            case "ability": name = getItem(abilitiesOut, id).name || id; break;
            case "location": name = getItem(locationsOut, id).name || id; break;
            case "article": name = "" || ""; break;
          }
          let res = "";
          let nonAlnum = 0;
          for (let i = 0, j = 0; i < id.length; i += 1, j += 1) {
            while (!/[a-zA-Z0-9]/.test(name[j])) {
              j += 1;
              nonAlnum += 1;
            }
            res += nonAlnum;
          }
          if (nonAlnum) return res;
          return "";
        });

        const BattleSearchCountIndex = {};
        for (const type in typeChart) {
          BattleSearchCountIndex[type + " move"] = Object.keys(outMoves)
            .filter((id) => (outMoves[id].type === type)).length;
        }
        for (const type in typeChart) {
          BattleSearchCountIndex[type + " pokemon"] = Object.keys(speciesData)
            .filter((id) => (!speciesData[id].isCosmeticForme && speciesData[id].types.indexOf(type) >= 0)).length;
        }

        let searchBuf = "// DO NOT EDIT - automatically built with build-tools/build-indexes\n\n";
        searchBuf += "exports.BattleSearchIndex = " + JSON.stringify(BattleSearchIndex) + ";\n\n";
        searchBuf += "exports.BattleSearchIndexOffset = " + JSON.stringify(BattleSearchIndexOffset) + ";\n\n";
        searchBuf += "exports.BattleSearchCountIndex = " + JSON.stringify(BattleSearchCountIndex) + ";\n\n";
        searchBuf += "exports.BattleArticleTitles = {};\n\n";

        const backupData = buildBackupDataPayload({
          formattedSets: formattedSetsWithLocations,
          speciesData,
          movesData: outMoves,
          poksReplacements,
          moveReplacements,
        });

        return {
          gameName,
          overrides,
          backupData,
          searchIndex: BattleSearchIndex,
          searchIndexOffset: BattleSearchIndexOffset,
          searchIndexCount: BattleSearchCountIndex,
          itemLocationStats: itemLocations.stats,
          itemLocations,
        };
      });
}

export async function buildOverridesFromRom(arrayBuffer, { log, textOverrides, hgssLayout } = {}) {
  const u8 = new Uint8Array(arrayBuffer);
  const editor = new RomBrowser(u8);
  const header = editor.readHeader();
  const titleRaw = new TextDecoder("ascii").decode(u8.subarray(0x00, 0x0C));
  const romTitle = titleRaw.replace(/\0/g, "").trim() || header.romId;
  const data = await collectDspreData(editor, { log: log || (() => {}), textOverrides, hgssLayout });
  const built = await buildOverridesAndSearchIndex(data, { log });
  const includes = data.includes || null;
  const backupData = built.backupData
    ? { ...built.backupData, title: romTitle, ...(includes ? { includes } : {}) }
    : null;
  return {
    overrides: built.overrides,
    backupData,
    includes,
    searchIndex: built.searchIndex,
    searchIndexOffset: built.searchIndexOffset,
    searchIndexCount: built.searchIndexCount,
    itemLocationStats: built.itemLocationStats || null,
    debug: {
      ...(data.debug || {}),
      itemLocations: built.itemLocations || null,
    },
    scriptTexts: data.scriptsTextMap ? Object.fromEntries(data.scriptsTextMap.entries()) : null,
    texts: data.texts,
    romTitle,
    romFamily: data.family,
    romVersion: data.version,
    romExpanded: !!data.expandedHgssLearnsets,
  };
}

export async function readRomFileByPath(arrayBuffer, path) {
  const editor = new RomBrowser(new Uint8Array(arrayBuffer));
  const file = editor.readFileByPath(path);
  return file.fileBuffer;
}

export async function readRomOverlayById(arrayBuffer, overlayId) {
  const editor = new RomBrowser(new Uint8Array(arrayBuffer));
  const header = editor.readHeader();
  const ovtBytes = await editor.readBytes(header.arm9OvTOffset, header.arm9OvTSize);
  const overlayTable = parseOverlayTable(new Uint8Array(ovtBytes.bytes));
  const normalizedOverlayId = Number.parseInt(String(overlayId), 10);
  if (!Number.isFinite(normalizedOverlayId)) {
    throw new Error("Overlay id must be numeric.");
  }
  const overlay = await readOverlay(editor, overlayTable, normalizedOverlayId);
  if (!overlay || !overlay.data) {
    throw new Error(`Overlay ${normalizedOverlayId} not found in ROM.`);
  }
  return {
    overlayId: normalizedOverlayId,
    fileId: overlay.fileId,
    compressed: !!(overlay.flags & 1),
    ramAddress: overlay.ramAddress,
    ramSize: overlay.ramSize,
    data: overlay.data.buffer.slice(
      overlay.data.byteOffset,
      overlay.data.byteOffset + overlay.data.byteLength
    ),
  };
}

export async function listRomOverlays(arrayBuffer) {
  const editor = new RomBrowser(new Uint8Array(arrayBuffer));
  const header = editor.readHeader();
  const ovtBytes = await editor.readBytes(header.arm9OvTOffset, header.arm9OvTSize);
  const overlayTable = parseOverlayTable(new Uint8Array(ovtBytes.bytes));
  return Array.from(overlayTable.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([overlayId, entry]) => ({
      overlayId,
      fileId: entry.fileId,
      ramAddress: entry.ramAddress,
      ramSize: entry.ramSize,
      bssSize: entry.bssSize,
      staticInitStart: entry.staticInitStart,
      staticInitEnd: entry.staticInitEnd,
      compressedSize: entry.compressedSize,
      flags: entry.flags,
      compressed: !!(entry.flags & 1),
    }));
}

function detectGame(romId) {
  if (GAME_IDS.Platinum.includes(romId)) return { family: "Plat", version: "Platinum" };
  if (GAME_IDS.HeartGold.includes(romId)) return { family: "HGSS", version: "HeartGold" };
  if (GAME_IDS.SoulSilver.includes(romId)) return { family: "HGSS", version: "SoulSilver" };
  return null;
}

async function readTextFallback(path) {
  try {
    const url = resolveAssetUrl(path);
    const res = await fetch(url);
    if (!res.ok) return [];
    const text = await res.text();
    return text.split(/\r?\n/);
  } catch {
    return [];
  }
}

function parseTextBank(u8) {
  const model = parseGen4MsgBank(u8, { symbols: GEN4_SYMBOLS });
  return model.entries.map((e) => e.text ?? "");
}

function appendForms(baseNames, totalCount) {
  const extraCount = totalCount - baseNames.length;
  if (extraCount <= 0) return baseNames.slice();

  const extraNames = [];
  for (let i = 0; i < extraCount && i < PERSONAL_EXTRA_FORMS.length; i += 1) {
    const extra = PERSONAL_EXTRA_FORMS[i];
    const base = baseNames[extra.monId] ?? `UNKNOWN_${extra.monId}`;
    extraNames.push(`${base} - ${extra.description}`);
  }
  return baseNames.concat(extraNames);
}

function csvLine(values) {
  return values.join(",");
}

function normalizeTypeName(name) {
  if (name === "???") return "Fairy";
  return name;
}

function parseCsvText(csvText, delimiter = ",") {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const char = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (next === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char === "\r") {
      if (next === "\n") {
        continue;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  if (rows.length === 0) return [];
  const headers = rows[0].map((h, idx) => (h.trim() === "" ? `column_${idx + 1}` : h.trim()));
  const dataRows = rows.slice(1).filter((r) => r.some((cell) => cell !== ""));
  return dataRows.map((cells) => {
    const obj = {};
    for (let i = 0; i < headers.length; i += 1) {
      obj[headers[i]] = i < cells.length ? cells[i] : "";
    }
    return obj;
  });
}

function parseCsvLines(lines, delimiter = ",") {
  return parseCsvText(lines.join("\n"), delimiter);
}

function attackRangeName(target) {
  for (const r of ATTACK_RANGE_DESCRIPTIONS) {
    if (r.value === target) return r.name;
  }
  const names = [];
  for (const r of ATTACK_RANGE_DESCRIPTIONS) {
    if (r.value !== 0 && (target & r.value)) names.push(r.name);
  }
  return names.length ? names.join("|") : "Unknown";
}

function moveFlagsString(flagField) {
  const flags = [];
  for (let i = 1; i < MOVE_FLAGS.length; i += 1) {
    if (flagField & (1 << (i - 1))) flags.push(MOVE_FLAGS[i]);
  }
  return `[${flags.join("|")}]`;
}

export function describeBattleEffect(effectId) {
  const numericId = Number(effectId);
  if (!Number.isFinite(numericId) || numericId < 0) return `UnknownEffect_${effectId}`;
  if (numericId < BATTLE_SEQUENCE_DESCRIPTIONS.length) return BATTLE_SEQUENCE_DESCRIPTIONS[numericId];
  return `UnknownEffect_${numericId}`;
}

function battleEffectDesc(effectId) {
  return describeBattleEffect(effectId);
}

export function formatEvolutionParam(methodName, param, names) {
  const meaning = EVOLUTION_PARAM_MEANING[methodName] || "Ignored";
  if (meaning === "Ignored") return "Ignored";
  if (meaning === "FromLevel") return String(param);
  if (meaning === "BeautyValue") return String(param);
  if (meaning === "ItemName") return names.itemNames[param] ?? `ITEM_${param}`;
  if (meaning === "MoveName") return names.moveNames[param] ?? `MOVE_${param}`;
  if (meaning === "PokemonName") return names.pokemonNames[param] ?? `SPECIES_${param}`;
  if (meaning === "TypeName") return names.typeNames[param] ?? `TYPE_${param}`;
  if (meaning === "Count" || meaning === "DamageValue") return String(param);
  return String(param);
}

function crc32(u8) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i += 1) {
    crc ^= u8[i];
    for (let j = 0; j < 8; j += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xEDB88320 & mask);
    }
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function makeZip(entries) {
  const encoder = new TextEncoder();
  const files = [];
  let offset = 0;
  const central = [];

  for (const entry of entries) {
    const name = entry.path.replace(/\\\\/g, "/");
    const nameBytes = encoder.encode(name);
    const data = entry.data instanceof Uint8Array ? entry.data : new Uint8Array(entry.data);
    const crc = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const dv = new DataView(localHeader.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0, true);
    dv.setUint16(8, 0, true);
    dv.setUint16(10, 0, true);
    dv.setUint16(12, 0, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, data.length, true);
    dv.setUint32(22, data.length, true);
    dv.setUint16(26, nameBytes.length, true);
    dv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    files.push(localHeader, data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(centralHeader.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(8, 0, true);
    cdv.setUint16(10, 0, true);
    cdv.setUint16(12, 0, true);
    cdv.setUint16(14, 0, true);
    cdv.setUint32(16, crc, true);
    cdv.setUint32(20, data.length, true);
    cdv.setUint32(24, data.length, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint16(30, 0, true);
    cdv.setUint16(32, 0, true);
    cdv.setUint16(34, 0, true);
    cdv.setUint16(36, 0, true);
    cdv.setUint32(38, 0, true);
    cdv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    central.push(centralHeader);

    offset += localHeader.length + data.length;
  }

  const centralSize = central.reduce((sum, b) => sum + b.length, 0);
  const end = new Uint8Array(22);
  const edv = new DataView(end.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(4, 0, true);
  edv.setUint16(6, 0, true);
  edv.setUint16(8, entries.length, true);
  edv.setUint16(10, entries.length, true);
  edv.setUint32(12, centralSize, true);
  edv.setUint32(16, offset, true);
  edv.setUint16(20, 0, true);

  const total = [...files, ...central, end];
  const outLen = total.reduce((s, b) => s + b.length, 0);
  const out = new Uint8Array(outLen);
  let pos = 0;
  for (const chunk of total) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}

function detectAppendedData(data) {
  for (let possibleAmt = 0; possibleAmt < 0x20; possibleAmt += 4) {
    const headerOffset = data.length - possibleAmt - 8;
    if (headerOffset < 0) return null;
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const compLenHeaderLen = dv.getUint32(headerOffset, true);
    const headerLen = compLenHeaderLen >>> 24;
    const compressedLen = compLenHeaderLen & 0xFFFFFF;
    if (headerLen < 8) continue;
    if (compressedLen > data.length) continue;
    let ok = true;
    for (let i = data.length - possibleAmt - headerLen; i < data.length - possibleAmt - 8; i += 1) {
      if (data[i] !== 0xFF) { ok = false; break; }
    }
    if (ok) return possibleAmt;
  }
  return null;
}

function decompressCode(data) {
  const appendedDataAmount = detectAppendedData(data);
  if (appendedDataAmount == null) return data;

  let appendedData = new Uint8Array(0);
  let main = data;
  if (appendedDataAmount > 0) {
    appendedData = data.subarray(data.length - appendedDataAmount);
    main = data.subarray(0, data.length - appendedDataAmount);
  }

  if (main.length >= 4 && main.subarray(main.length - 4).every((b) => b === 0)) {
    return main;
  }

  const dv = new DataView(main.buffer, main.byteOffset, main.byteLength);
  const headerOffset = main.length - 8;
  const compLenHeaderLen = dv.getUint32(headerOffset, true);
  const extraSize = dv.getUint32(headerOffset + 4, true);
  const headerLen = compLenHeaderLen >>> 24;
  let compressedLen = compLenHeaderLen & 0xFFFFFF;
  if (compressedLen >= main.length) compressedLen = main.length;

  const passthroughLen = main.length - compressedLen;
  const passthroughData = main.subarray(0, passthroughLen);
  const compData = main.subarray(passthroughLen, passthroughLen + compressedLen - headerLen);
  const decompData = new Uint8Array(main.length + extraSize - passthroughLen);

  let currentOutSize = 0;
  const decompLen = decompData.length;
  let readBytes = 0;
  let flags = 0;
  let mask = 1;

  while (currentOutSize < decompLen) {
    if (mask === 1) {
      if (readBytes >= compressedLen) throw new Error("Not enough data to decompress");
      flags = compData[compData.length - 1 - readBytes];
      readBytes += 1;
      mask = 0x80;
    } else {
      mask >>= 1;
    }

    if (flags & mask) {
      if (readBytes + 1 >= compData.length) throw new Error("Not enough data to decompress");
      const byte1 = compData[compData.length - 1 - readBytes]; readBytes += 1;
      const byte2 = compData[compData.length - 1 - readBytes]; readBytes += 1;
      const length = (byte1 >> 4) + 3;
      let disp = (((byte1 & 0x0F) << 8) | byte2) + 3;
      if (disp > currentOutSize) {
        if (currentOutSize < 2) throw new Error("Bad disp in decompression");
        disp = 2;
      }
      let bufIdx = currentOutSize - disp;
      for (let i = 0; i < length; i += 1) {
        const next = decompData[decompData.length - 1 - bufIdx];
        bufIdx += 1;
        decompData[decompData.length - 1 - currentOutSize] = next;
        currentOutSize += 1;
      }
    } else {
      if (readBytes > compData.length) throw new Error("Not enough data to decompress");
      const next = compData[compData.length - 1 - readBytes];
      readBytes += 1;
      decompData[decompData.length - 1 - currentOutSize] = next;
      currentOutSize += 1;
    }
  }

  const out = new Uint8Array(passthroughData.length + decompData.length + appendedData.length);
  out.set(passthroughData, 0);
  out.set(decompData, passthroughData.length);
  out.set(appendedData, passthroughData.length + decompData.length);
  return out;
}

async function readOverlay(editor, overlayTable, overlayId) {
  const entry = overlayTable.get(overlayId);
  if (!entry) return null;
  const { fileId, flags } = entry;
  const res = await editor.readFileById(fileId);
  let data = new Uint8Array(res.fileBuffer);
  if (flags & 1) {
    data = decompressCode(data);
  }
  return { ...entry, data };
}

function parseOverlayTable(u8) {
  const table = new Map();
  const r = new Reader(u8);
  while (r.off + 32 <= u8.length) {
    const ovId = r.u32();
    const ramAddress = r.u32();
    const ramSize = r.u32();
    const bssSize = r.u32();
    const staticInitStart = r.u32();
    const staticInitEnd = r.u32();
    const fileId = r.u32();
    const compressedSizeFlags = r.u32();
    const compressedSize = compressedSizeFlags & 0xFFFFFF;
    const flags = compressedSizeFlags >>> 24;
    table.set(ovId, {
      ovId,
      ramAddress,
      ramSize,
      bssSize,
      staticInitStart,
      staticInitEnd,
      fileId,
      compressedSize,
      flags,
    });
  }
  return table;
}

function parsePersonal(u8) {
  const r = new Reader(u8);
  const baseHP = r.u8();
  const baseAtk = r.u8();
  const baseDef = r.u8();
  const baseSpeed = r.u8();
  const baseSpAtk = r.u8();
  const baseSpDef = r.u8();
  const type1 = r.u8();
  const type2 = r.u8();
  const catchRate = r.u8();
  const givenExp = r.u8();
  r.u16(); // evData
  const item1 = r.u16();
  const item2 = r.u16();
  const genderVec = r.u8();
  r.u8(); // eggSteps
  r.u8(); // baseFriendship
  const growthCurve = r.u8();
  r.u8(); // eggGroup1
  r.u8(); // eggGroup2
  const firstAbility = r.u8();
  const secondAbility = r.u8();
  r.u8(); // escapeRate
  r.u8(); // colorAndFlip
  const alignmentU16 = r.u16(); // alignment (unused in vanilla)
  const tm1 = r.u32();
  const tm2 = r.u32();
  const tm3 = r.u32();
  const tm4 = r.u32();
  const machines = new Set();
  const bits = [tm1, tm2, tm3, tm4];
  for (let i = 0; i < bits.length; i += 1) {
    const chunk = bits[i];
    for (let b = 0; b < 32; b += 1) {
      if (chunk & (1 << b)) machines.add(i * 32 + b);
    }
  }
  const abilityU16 = firstAbility | (secondAbility << 8);
  return {
    baseHP,
    baseAtk,
    baseDef,
    baseSpeed,
    baseSpAtk,
    baseSpDef,
    type1,
    type2,
    catchRate,
    item1,
    item2,
    firstAbility,
    secondAbility,
    abilityU16,
    alignmentU16,
    genderVec,
    givenExp,
    growthCurve,
    machines,
  };
}

function parseLearnset(u8, { expanded = false } = {}) {
  const r = new Reader(u8);
  const list = [];
  if (expanded) {
    while (r.off + 4 <= u8.length) {
      const move = r.u16();
      const level = r.u16();
      if (move === 0xFFFF || level === 0xFFFF) break;
      if (move === 0) continue;
      list.push({ level, move });
    }
    return list;
  }
  while (r.off + 2 <= u8.length) {
    const entry = r.u16();
    if (entry === 0xFFFF) break;
    const move = entry & ((1 << 9) - 1);
    const level = (entry >> 9) & ((1 << 7) - 1);
    list.push({ level, move });
  }
  return list;
}

function readExpandedLearnsetPair(u8, pairIndex) {
  const off = pairIndex * 4;
  return {
    move: u8[off] | (u8[off + 1] << 8),
    level: u8[off + 2] | (u8[off + 3] << 8),
  };
}

function parsePackedLearnsetBlock(u8, blockIndex, blockPairs) {
  const list = [];
  const basePair = blockIndex * blockPairs;
  for (let j = 0; j < blockPairs; j += 1) {
    const pairIndex = basePair + j;
    if ((pairIndex + 1) * 4 > u8.length) break;
    const { move, level } = readExpandedLearnsetPair(u8, pairIndex);
    if (move === 0xFFFF || level === 0xFFFF) break;
    if (move === 0) continue;
    list.push({ level, move });
  }
  return list;
}

function isPlausiblePackedLearnsetLayout(u8, blockPairs, blockCount, monCount) {
  if (!Number.isInteger(blockPairs) || blockPairs <= 0) return false;
  if (!Number.isInteger(blockCount) || blockCount < monCount) return false;

  let populatedPairs = 0;
  const sampleBlocks = Math.min(monCount, 64);
  for (let i = 0; i < sampleBlocks; i += 1) {
    let terminated = false;
    for (let j = 0; j < blockPairs; j += 1) {
      const { move, level } = readExpandedLearnsetPair(u8, i * blockPairs + j);
      if (move === 0xFFFF || level === 0xFFFF) {
        terminated = true;
        continue;
      }
      if (move === 0) continue;
      if (terminated || level > 100) return false;
      populatedPairs += 1;
    }
  }
  return populatedPairs > 0;
}

function inferPackedHgEngineLearnsetLayout(u8, monCount) {
  const pairCount = Math.floor(u8.length / 4);
  if (!Number.isInteger(monCount) || monCount <= 0 || pairCount <= 0) return null;

  if (pairCount % monCount === 0) {
    return { blockPairs: pairCount / monCount, blockCount: monCount, reservedCapacity: false };
  }
  if (pairCount % (monCount + 1) === 0) {
    return { blockPairs: pairCount / (monCount + 1), blockCount: monCount + 1, reservedCapacity: false };
  }

  // Packed HG-Engine tables can be allocated for more species than the
  // personal NARC currently contains. Species 0 is empty, so the first real
  // move pair also marks the fixed record width.
  let firstDataPair = 0;
  while (firstDataPair < pairCount) {
    const { move, level } = readExpandedLearnsetPair(u8, firstDataPair);
    if (move !== 0 && move !== 0xFFFF && level !== 0xFFFF) break;
    firstDataPair += 1;
  }
  if (firstDataPair <= 0 || pairCount % firstDataPair !== 0) return null;

  const blockCount = pairCount / firstDataPair;
  if (!isPlausiblePackedLearnsetLayout(u8, firstDataPair, blockCount, monCount)) return null;
  return { blockPairs: firstDataPair, blockCount, reservedCapacity: blockCount > monCount };
}

export function parsePackedHgEngineLearnsets(u8, monCount, { log } = {}) {
  const pairCount = Math.floor(u8.length / 4);
  const layout = inferPackedHgEngineLearnsetLayout(u8, monCount);
  const learnsets = [];

  if (layout) {
    const { blockPairs, blockCount, reservedCapacity } = layout;
    if (log) {
      if (reservedCapacity) {
        log(`HG-Engine packed learnsets detected with reserved capacity (blockPairs=${blockPairs}, blocks=${blockCount}, mons=${monCount}).`);
      } else {
        log(`HG-Engine packed learnsets detected (blockPairs=${blockPairs}, blocks=${blockCount}).`);
      }
    }

    const allBlocks = [];
    for (let i = 0; i < blockCount; i += 1) {
      allBlocks.push(parsePackedLearnsetBlock(u8, i, blockPairs));
    }

    if (allBlocks.length === monCount + 1) {
      const firstEmpty = allBlocks[0].length === 0;
      const lastEmpty = allBlocks[allBlocks.length - 1].length === 0;
      if (firstEmpty && !lastEmpty) {
        allBlocks.shift();
        if (log) log("HG-Engine packed learnsets: dropped empty leading block.");
      } else if (lastEmpty && !firstEmpty) {
        allBlocks.pop();
        if (log) log("HG-Engine packed learnsets: dropped empty trailing block.");
      }
    }

    learnsets.push(...allBlocks.slice(0, monCount));
  } else {
    if (log) {
      log(`[warn] HG-Engine packed learnsets: unable to infer block size (pairCount=${pairCount}, mons=${monCount}). Falling back to terminator scan.`);
    }
    const r = new Reader(u8);
    for (let i = 0; i < monCount && r.off + 4 <= u8.length; i += 1) {
      const list = [];
      while (r.off + 4 <= u8.length) {
        const move = r.u16();
        const level = r.u16();
        if (move === 0xFFFF || level === 0xFFFF) break;
        if (move === 0) continue;
        list.push({ level, move });
      }
      learnsets.push(list);
    }
  }

  if (learnsets.length < monCount) {
    if (log) log(`[warn] HG-Engine packed learnsets ended early (${learnsets.length}/${monCount}).`);
    while (learnsets.length < monCount) learnsets.push([]);
  }
  return learnsets;
}

function learnsetAtLevel(list, level) {
  const moves = [];
  for (const entry of list) {
    if (entry.level > level) continue;
    if (entry.move === 0) continue;
    if (!moves.includes(entry.move)) {
      if (moves.length >= 4) moves.shift();
      moves.push(entry.move);
    }
  }
  while (moves.length < 4) moves.push(0);
  return moves;
}

function parseEvolution(u8) {
  const r = new Reader(u8);
  const out = [];
  for (let i = 0; i < 7; i += 1) {
    const method = r.s16();
    const param = r.s16();
    const target = r.s16();
    out.push({ method, param, target });
  }
  return out;
}

function parseMove(u8) {
  const r = new Reader(u8);
  return {
    battleeffect: r.u16(),
    split: r.u8(),
    damage: r.u8(),
    movetype: r.u8(),
    accuracy: r.u8(),
    pp: r.u8(),
    sideEffectProbability: r.u8(),
    target: r.u16(),
    priority: r.s8(),
    flagField: r.u8(),
  };
}

function parseEncounterDPPt(u8) {
  const r = new Reader(u8);
  const walkingRate = r.u32() & 0xFF;
  const walkingLevels = new Uint8Array(12);
  const walkingPokemon = new Uint32Array(12);
  for (let i = 0; i < 12; i += 1) {
    walkingLevels[i] = r.u32() & 0xFF;
    walkingPokemon[i] = r.u32();
  }
  const swarmPokemon = new Uint16Array(2);
  for (let i = 0; i < 2; i += 1) swarmPokemon[i] = r.u32() & 0xFFFF;
  const dayPokemon = new Uint32Array(2);
  const nightPokemon = new Uint32Array(2);
  for (let i = 0; i < 2; i += 1) dayPokemon[i] = r.u32();
  for (let i = 0; i < 2; i += 1) nightPokemon[i] = r.u32();
  const radarPokemon = new Uint32Array(4);
  for (let i = 0; i < 4; i += 1) radarPokemon[i] = r.u32();
  const regionalForms = new Uint32Array(5);
  for (let i = 0; i < 5; i += 1) regionalForms[i] = r.u32();
  const unknownTable = r.u32();
  const rubyPokemon = new Uint32Array(2);
  const sapphirePokemon = new Uint32Array(2);
  const emeraldPokemon = new Uint32Array(2);
  const fireRedPokemon = new Uint32Array(2);
  const leafGreenPokemon = new Uint32Array(2);
  for (let i = 0; i < 2; i += 1) rubyPokemon[i] = r.u32();
  for (let i = 0; i < 2; i += 1) sapphirePokemon[i] = r.u32();
  for (let i = 0; i < 2; i += 1) emeraldPokemon[i] = r.u32();
  for (let i = 0; i < 2; i += 1) fireRedPokemon[i] = r.u32();
  for (let i = 0; i < 2; i += 1) leafGreenPokemon[i] = r.u32();
  const surfRate = r.u32() & 0xFF;
  const surfMaxLevels = new Uint8Array(5);
  const surfMinLevels = new Uint8Array(5);
  const surfPokemon = new Uint16Array(5);
  for (let i = 0; i < 5; i += 1) {
    surfMaxLevels[i] = r.u8();
    surfMinLevels[i] = r.u8();
    r.skip(2);
    surfPokemon[i] = r.u32() & 0xFFFF;
  }
  r.seek(0x124);
  const oldRodRate = r.u32() & 0xFF;
  const oldRodMaxLevels = new Uint8Array(5);
  const oldRodMinLevels = new Uint8Array(5);
  const oldRodPokemon = new Uint16Array(5);
  for (let i = 0; i < 5; i += 1) {
    oldRodMaxLevels[i] = r.u8();
    oldRodMinLevels[i] = r.u8();
    r.skip(2);
    oldRodPokemon[i] = r.u32() & 0xFFFF;
  }
  const goodRodRate = r.u32() & 0xFF;
  const goodRodMaxLevels = new Uint8Array(5);
  const goodRodMinLevels = new Uint8Array(5);
  const goodRodPokemon = new Uint16Array(5);
  for (let i = 0; i < 5; i += 1) {
    goodRodMaxLevels[i] = r.u8();
    goodRodMinLevels[i] = r.u8();
    r.skip(2);
    goodRodPokemon[i] = r.u32() & 0xFFFF;
  }
  let superRodRate = 0;
  let superRodMaxLevels = null;
  let superRodMinLevels = null;
  let superRodPokemon = null;
  try {
    superRodRate = r.u32() & 0xFF;
    superRodMaxLevels = new Uint8Array(5);
    superRodMinLevels = new Uint8Array(5);
    superRodPokemon = new Uint16Array(5);
    for (let i = 0; i < 5; i += 1) {
      superRodMaxLevels[i] = r.u8();
      superRodMinLevels[i] = r.u8();
      r.skip(2);
      superRodPokemon[i] = r.u32() & 0xFFFF;
    }
  } catch {
    superRodRate = 0;
    superRodMaxLevels = null;
    superRodMinLevels = null;
    superRodPokemon = null;
  }
  return {
    walkingRate,
    surfRate,
    walkingLevels,
    walkingPokemon,
    swarmPokemon,
    dayPokemon,
    nightPokemon,
    radarPokemon,
    regionalForms,
    unknownTable,
    rubyPokemon,
    sapphirePokemon,
    emeraldPokemon,
    fireRedPokemon,
    leafGreenPokemon,
    surfRate,
    surfMaxLevels,
    surfMinLevels,
    surfPokemon,
    oldRodRate,
    oldRodMaxLevels,
    oldRodMinLevels,
    oldRodPokemon,
    goodRodRate,
    goodRodMaxLevels,
    goodRodMinLevels,
    goodRodPokemon,
    superRodRate,
    superRodMaxLevels,
    superRodMinLevels,
    superRodPokemon,
  };
}

export function parseEncounterHGSS(u8) {
  const r = new Reader(u8);
  const walkingRate = r.u8();
  const surfRate = r.u8();
  const rockSmashRate = r.u8();
  const oldRodRate = r.u8();
  const goodRodRate = r.u8();
  const superRodRate = r.u8();
  r.skip(2);
  const walkingLevels = new Uint8Array(12);
  for (let i = 0; i < 12; i += 1) walkingLevels[i] = r.u8();
  const morningPokemon = new Uint16Array(12);
  const dayPokemon = new Uint16Array(12);
  const nightPokemon = new Uint16Array(12);
  for (let i = 0; i < 12; i += 1) morningPokemon[i] = r.u16();
  for (let i = 0; i < 12; i += 1) dayPokemon[i] = r.u16();
  for (let i = 0; i < 12; i += 1) nightPokemon[i] = r.u16();
  const hoennMusicPokemon = new Uint16Array(2);
  const sinnohMusicPokemon = new Uint16Array(2);
  for (let i = 0; i < 2; i += 1) hoennMusicPokemon[i] = r.u16();
  for (let i = 0; i < 2; i += 1) sinnohMusicPokemon[i] = r.u16();
  const surfMinLevels = new Uint8Array(5);
  const surfMaxLevels = new Uint8Array(5);
  const surfPokemon = new Uint16Array(5);
  for (let i = 0; i < 5; i += 1) {
    surfMinLevels[i] = r.u8();
    surfMaxLevels[i] = r.u8();
    surfPokemon[i] = r.u16();
  }
  const rockSmashMinLevels = new Uint8Array(2);
  const rockSmashMaxLevels = new Uint8Array(2);
  const rockSmashPokemon = new Uint16Array(2);
  for (let i = 0; i < 2; i += 1) {
    rockSmashMinLevels[i] = r.u8();
    rockSmashMaxLevels[i] = r.u8();
    rockSmashPokemon[i] = r.u16();
  }
  const oldRodMinLevels = new Uint8Array(5);
  const oldRodMaxLevels = new Uint8Array(5);
  const oldRodPokemon = new Uint16Array(5);
  for (let i = 0; i < 5; i += 1) {
    oldRodMinLevels[i] = r.u8();
    oldRodMaxLevels[i] = r.u8();
    oldRodPokemon[i] = r.u16();
  }
  const goodRodMinLevels = new Uint8Array(5);
  const goodRodMaxLevels = new Uint8Array(5);
  const goodRodPokemon = new Uint16Array(5);
  for (let i = 0; i < 5; i += 1) {
    goodRodMinLevels[i] = r.u8();
    goodRodMaxLevels[i] = r.u8();
    goodRodPokemon[i] = r.u16();
  }
  const superRodMinLevels = new Uint8Array(5);
  const superRodMaxLevels = new Uint8Array(5);
  const superRodPokemon = new Uint16Array(5);
  for (let i = 0; i < 5; i += 1) {
    superRodMinLevels[i] = r.u8();
    superRodMaxLevels[i] = r.u8();
    superRodPokemon[i] = r.u16();
  }
  const swarmPokemon = new Uint16Array(4);
  // Sacred Gold stores 192-byte records with only two swarm entries instead
  // of the usual four. Keep the regular encounters and leave absent slots zero.
  for (let i = 0; i < 4 && r.off + 2 <= u8.length; i += 1) swarmPokemon[i] = r.u16();
  return {
    walkingRate,
    surfRate,
    rockSmashRate,
    oldRodRate,
    goodRodRate,
    superRodRate,
    walkingLevels,
    morningPokemon,
    dayPokemon,
    nightPokemon,
    hoennMusicPokemon,
    sinnohMusicPokemon,
    surfMinLevels,
    surfMaxLevels,
    surfPokemon,
    rockSmashMinLevels,
    rockSmashMaxLevels,
    rockSmashPokemon,
    oldRodMinLevels,
    oldRodMaxLevels,
    oldRodPokemon,
    goodRodMinLevels,
    goodRodMaxLevels,
    goodRodPokemon,
    superRodMinLevels,
    superRodMaxLevels,
    superRodPokemon,
    swarmPokemon,
  };
}

let ENCOUNTER_FORM_STRIDE = 1024;

function resolveAltFormName(speciesId, names) {
  if (speciesId < 0) return `UNKNOWN_${speciesId}`;
  const stride = ENCOUNTER_FORM_STRIDE || 1024;
  if (speciesId < stride) {
    if (speciesId >= names.length) return `UNKNOWN_${speciesId}`;
    return names[speciesId];
  }

  const baseId = speciesId % stride;
  const altIndex = Math.floor(speciesId / stride);
  if (baseId < 0 || baseId >= names.length) return `UNKNOWN_${speciesId}`;
  const baseName = names[baseId];

  try {
    if (typeof BattlePokedex !== "undefined") {
      const baseIdStr = toID(baseName);
      const entry = BattlePokedex[baseIdStr];
      if (entry && Array.isArray(entry.otherFormes)) {
        const formName = entry.otherFormes[altIndex - 1];
        if (formName) return formName;
      }
    }
  } catch {
    // fall through to base name
  }

  return baseName || `UNKNOWN_${speciesId}`;
}

function speciesName(speciesId, names) {
  return resolveAltFormName(speciesId, names);
}

function resolveTrainerFormName(speciesId, formId, names) {
  if (speciesId < 0 || speciesId >= names.length) return `SPECIES_${speciesId}`;
  const baseName = names[speciesId];
  if (!formId || formId <= 0) return baseName;

  try {
    if (typeof BattlePokedex !== "undefined") {
      const entry =
        BattlePokedex[speciesId] ||
        BattlePokedex[String(speciesId)] ||
        BattlePokedex[toID(baseName)];
      if (entry && Array.isArray(entry.formeOrder)) {
        if (formId >= 0 && formId < entry.formeOrder.length) {
          const formName = entry.formeOrder[formId];
          if (formName) return formName;
        }
      }
    }
  } catch {
    // fall through to base name
  }

  return baseName;
}

function exportU16Named(arr, names) {
  return Array.from(arr).map((val, slot) => ({
    slot,
    species: val,
    speciesName: speciesName(val, names),
  }));
}

function exportU32Named(arr, names) {
  return Array.from(arr).map((val, slot) => ({
    slot,
    species: val,
    speciesName: speciesName(val, names),
  }));
}

function exportMinMaxU16Named(mons, minLv, maxLv, names) {
  if (!mons || !minLv || !maxLv) return null;
  const list = [];
  const n = Math.min(mons.length, minLv.length, maxLv.length);
  for (let i = 0; i < n; i += 1) {
    list.push({
      slot: i,
      species: mons[i],
      speciesName: speciesName(mons[i], names),
      minLv: minLv[i],
      maxLv: maxLv[i],
    });
  }
  return list;
}

function exportWalkingDPPt(enc, names) {
  const slots = [];
  for (let i = 0; i < 12; i += 1) {
    const speciesId = enc.walkingPokemon[i];
    slots.push({
      slot: i,
      level: enc.walkingLevels[i],
      species: speciesId,
      speciesName: speciesName(speciesId, names),
    });
  }
  return slots;
}

function exportEncountersJson(encounters, meta) {
  return JSON.stringify({
    generatedAt: new Date().toISOString(),
    projectName: meta.romId,
    romID: meta.romId,
    gameFamily: meta.family,
    gameVersion: meta.version,
    gameLanguage: "English",
    encounters,
  }, null, 2) + "\n";
}

const GEN4_VISIBLE_ITEM_SCRIPT_OFFSET = 7000;
const GEN4_HIDDEN_ITEM_SCRIPT_OFFSET = 8000;
const GEN4_HIDDEN_ITEM_SCRIPT_LIMIT = 8800;
const GEN4_HIDDEN_ITEM_FLAG_OFFSET = 730;
const GEN4_HIDDEN_ITEM_TYPE = 2;

function parseEventFileObjects(u8) {
  const r = new Reader(u8);
  const spawnablesCount = r.u32();
  const spawnables = [];
  for (let i = 0; i < spawnablesCount; i += 1) {
    const scriptNumber = r.u16();
    const type = r.u16();
    const xPosition = r.s16();
    const unknown2 = r.u16();
    const yPosition = r.s16();
    const zPosition = r.u32();
    const unknown4 = r.u16();
    const dir = r.u16();
    const unknown5 = r.u16();
    const xMapPosition = xPosition % 32;
    const yMapPosition = yPosition % 32;
    const xMatrixPosition = Math.floor(xPosition / 32);
    const yMatrixPosition = Math.floor(yPosition / 32);
    spawnables.push({
      scriptNumber,
      type,
      unknown2,
      unknown4,
      dir,
      unknown5,
      xMapPosition,
      yMapPosition,
      xMatrixPosition,
      yMatrixPosition,
      zPosition,
    });
  }
  const overworldsCount = r.u32();
  const overworlds = [];
  for (let i = 0; i < overworldsCount; i += 1) {
    const owID = r.u16();
    const overlayTableEntry = r.u16();
    const movement = r.u16();
    const type = r.u16();
    const flag = r.u16();
    const scriptNumber = r.u16();
    const orientation = r.u16();
    const sightRange = r.u16();
    const unknown1 = r.u16();
    const unknown2 = r.u16();
    const xRange = r.u16();
    const yRange = r.u16();
    const xPosition = r.s16();
    const yPosition = r.s16();
    const zPosition = r.u32();
    const xMapPosition = xPosition % 32;
    const yMapPosition = yPosition % 32;
    const xMatrixPosition = Math.floor(xPosition / 32);
    const yMatrixPosition = Math.floor(yPosition / 32);
    overworlds.push({
      owID,
      overlayTableEntry,
      movement,
      type,
      flag,
      scriptNumber,
      orientation,
      sightRange,
      unknown1,
      unknown2,
      xRange,
      yRange,
      xMapPosition,
      yMapPosition,
      xMatrixPosition,
      yMatrixPosition,
      zPosition,
    });
  }
  return { spawnables, overworlds };
}

function readHiddenItemTableEntry(dataView, offset) {
  return {
    itemId: dataView.getUint16(offset, true),
    quantity: dataView.getUint8(offset + 2),
    range: dataView.getUint8(offset + 3),
    pad: dataView.getUint16(offset + 4, true),
    scriptIndex: dataView.getUint16(offset + 6, true),
  };
}

function isPlausibleHiddenItemTableEntry(entry, itemNamesRaw) {
  return !!entry &&
    Number.isFinite(entry.itemId) &&
    entry.itemId > 0 &&
    entry.itemId < itemNamesRaw.length &&
    Number.isFinite(entry.quantity) &&
    entry.quantity > 0 &&
    entry.quantity <= 99 &&
    Number.isFinite(entry.range) &&
    entry.range <= 32 &&
    entry.pad === 0 &&
    Number.isFinite(entry.scriptIndex) &&
    entry.scriptIndex < (GEN4_HIDDEN_ITEM_SCRIPT_LIMIT - GEN4_HIDDEN_ITEM_SCRIPT_OFFSET);
}

function extractGen4HiddenItemTable(arm9, itemNamesRaw, usedHiddenScriptIndexes, options = {}) {
  const log = typeof options.log === "function" ? options.log : null;
  const usedScripts = Array.from(new Set(
    Array.from(usedHiddenScriptIndexes || [])
      .map((value) => Number.parseInt(String(value), 10))
      .filter((value) => Number.isFinite(value) && value >= 0 && value < (GEN4_HIDDEN_ITEM_SCRIPT_LIMIT - GEN4_HIDDEN_ITEM_SCRIPT_OFFSET))
  )).sort((a, b) => a - b);
  if (!arm9 || !arm9.length || !usedScripts.length) return new Map();

  const dataView = new DataView(arm9.buffer, arm9.byteOffset, arm9.byteLength);
  const seenStarts = new Set();
  const runs = [];

  function buildRun(startOffset) {
    const entries = [];
    let cursor = startOffset;
    let prevScriptIndex = -1;
    while (cursor + 8 <= arm9.byteLength) {
      const entry = readHiddenItemTableEntry(dataView, cursor);
      if (!isPlausibleHiddenItemTableEntry(entry, itemNamesRaw)) break;
      if (prevScriptIndex >= 0 && entry.scriptIndex <= prevScriptIndex) break;
      entries.push({ offset: cursor, ...entry });
      prevScriptIndex = entry.scriptIndex;
      cursor += 8;
    }
    return entries;
  }

  for (let offset = 0; offset + 8 <= arm9.byteLength; offset += 2) {
    const entry = readHiddenItemTableEntry(dataView, offset);
    if (!isPlausibleHiddenItemTableEntry(entry, itemNamesRaw)) continue;
    if (!usedHiddenScriptIndexes.has(entry.scriptIndex)) continue;

    let startOffset = offset;
    let lowestScriptIndex = entry.scriptIndex;
    let previousOffset = startOffset - 8;
    while (previousOffset >= 0) {
      const previousEntry = readHiddenItemTableEntry(dataView, previousOffset);
      if (!isPlausibleHiddenItemTableEntry(previousEntry, itemNamesRaw)) break;
      if (previousEntry.scriptIndex >= lowestScriptIndex) break;
      startOffset = previousOffset;
      lowestScriptIndex = previousEntry.scriptIndex;
      previousOffset -= 8;
    }

    if (seenStarts.has(startOffset)) continue;
    seenStarts.add(startOffset);

    const entries = buildRun(startOffset);
    if (!entries.length) continue;
    const matchedScripts = entries
      .filter((candidate) => usedHiddenScriptIndexes.has(candidate.scriptIndex))
      .map((candidate) => candidate.scriptIndex);
    if (!matchedScripts.length) continue;

    runs.push({
      startOffset,
      entries,
      matchedScripts,
      matchedCount: matchedScripts.length,
    });
  }

  runs.sort((a, b) => {
    if (b.matchedCount !== a.matchedCount) return b.matchedCount - a.matchedCount;
    if (b.entries.length !== a.entries.length) return b.entries.length - a.entries.length;
    return a.startOffset - b.startOffset;
  });

  const bestRun = runs[0];
  if (!bestRun) return new Map();

  const matchedSet = new Set(bestRun.matchedScripts);
  const requiredMatchCount = Math.min(3, usedScripts.length);
  if (bestRun.matchedCount < requiredMatchCount) {
    if (log) {
      log(`[warn] Hidden item table scan found only ${bestRun.matchedCount} matched scripts (need ${requiredMatchCount}).`);
    }
    return new Map();
  }

  const table = new Map();
  for (let i = 0; i < bestRun.entries.length; i += 1) {
    const entry = bestRun.entries[i];
    table.set(entry.scriptIndex, {
      scriptIndex: entry.scriptIndex,
      itemId: entry.itemId,
      itemName: itemNamesRaw[entry.itemId] ?? `ITEM_${entry.itemId}`,
      quantity: entry.quantity,
      range: entry.range,
      offset: entry.offset,
    });
  }

  if (log) {
    log(`[hidden-item-debug] tableStart=0x${bestRun.startOffset.toString(16).toUpperCase()} entries=${bestRun.entries.length} matched=${bestRun.matchedCount}/${usedScripts.length}`);
    const missingScripts = usedScripts.filter((scriptIndex) => !matchedSet.has(scriptIndex));
    if (missingScripts.length) {
      log(`[hidden-item-debug] unmatched hidden scripts: ${missingScripts.join(",")}`);
    }
  }

  return table;
}

function parseMapHeaderPlat(arm9, offset) {
  const r = new Reader(arm9);
  r.seek(offset);
  r.u8(); // areaDataID
  r.u8(); // unknown1
  r.u16(); // matrixID
  const scriptFileID = r.u16();
  r.u16(); // levelScriptID
  r.u16(); // textArchiveID
  r.u16(); // musicDayID
  r.u16(); // musicNightID
  const wildPokemon = r.u16();
  const eventFileID = r.u16();
  const locationName = r.u8();
  r.u8(); // areaIcon
  const weatherID = r.u8();
  r.u8(); // cameraAngleID
  r.u16(); // mapSettings
  return { scriptFileID, eventFileID, wildPokemon, weatherID, locationName };
}

function parseMapHeaderHGSS(arm9, offset) {
  const r = new Reader(arm9);
  r.seek(offset);
  const wildPokemon = r.u8();
  r.u8(); // areaDataID
  r.u16(); // coords
  r.u16(); // matrixID
  const scriptFileID = r.u16();
  r.u16(); // levelScriptID
  r.u16(); // textArchiveID
  r.u16(); // musicDayID
  r.u16(); // musicNightID
  const eventFileID = r.u16();
  const locationName = r.u8();
  r.u8(); // areaProperties
  const last32 = r.u32();
  const weatherID = (last32 >> 1) & 0x7F;
  return { scriptFileID, eventFileID, wildPokemon, weatherID, locationName };
}

function parseMapHeaderPlatFromBytes(u8) {
  const r = new Reader(u8);
  r.u8(); // areaDataID
  r.u8(); // unknown1
  r.u16(); // matrixID
  const scriptFileID = r.u16();
  r.u16(); // levelScriptID
  r.u16(); // textArchiveID
  r.u16(); // musicDayID
  r.u16(); // musicNightID
  const wildPokemon = r.u16();
  const eventFileID = r.u16();
  const locationName = r.u8();
  r.u8(); // areaIcon
  const weatherID = r.u8();
  r.u8(); // cameraAngleID
  r.u16(); // mapSettings
  return { scriptFileID, eventFileID, wildPokemon, weatherID, locationName };
}

function parseMapHeaderHGSSFromBytes(u8) {
  const r = new Reader(u8);
  const wildPokemon = r.u8();
  r.u8(); // areaDataID
  r.u16(); // coords
  r.u16(); // matrixID
  const scriptFileID = r.u16();
  r.u16(); // levelScriptID
  r.u16(); // textArchiveID
  r.u16(); // musicDayID
  r.u16(); // musicNightID
  const eventFileID = r.u16();
  const locationName = r.u8();
  r.u8(); // areaProperties
  const last32 = r.u32();
  const weatherID = (last32 >> 1) & 0x7F;
  return { scriptFileID, eventFileID, wildPokemon, weatherID, locationName };
}

function formatTrainerDoc(trainer) {
  const sb = [];
  const formatIvs = (ivs) => {
    if (ivs && typeof ivs === "object") {
      return [ivs.hp, ivs.at, ivs.df, ivs.sa, ivs.sd, ivs.sp].join(" / ");
    }
    return Array(6).fill(ivs).join(" / ");
  };
  sb.push(`[${trainer.index}] ${trainer.trainerClass} ${trainer.trainerName}`);
  const items = trainer.trainerItems.filter((it) => it !== "None");
  if (items.length) {
    sb.push(` @ (${items.join(", ")})`);
  }
  sb.push(":\n\n");

  for (const mon of trainer.party) {
    sb.push(mon.name);
    if (mon.gender !== "random") sb.push(` (${mon.gender})`);
    if (mon.item !== "None") sb.push(` @ ${mon.item}`);
    sb.push(`\nAbility: ${mon.ability}`);
    sb.push(`\nLevel: ${mon.level}`);
    sb.push(`\n${mon.nature} Nature`);
    sb.push(`\nIVs: ${formatIvs(mon.ivs)}`);
    const moves = mon.moves.filter((m) => m !== "None" && m !== "-");
    sb.push(`\n- ${moves.join("\n- ")}`);
    sb.push("\n\n");
  }

  sb.push("\n\n\n");
  return sb.join("");
}

function resolveTrainerAbilityOverride(rawAbilityOverride, lastNonZeroAbilityOverride) {
  const slot = Number(rawAbilityOverride) || 0;
  if (slot === 0) {
    const fallbackSlot = Number(lastNonZeroAbilityOverride) || 1;
    return fallbackSlot > 0 ? fallbackSlot : 1;
  }
  return slot;
}

function deriveTrainerPidMod({
  currentPidMod,
  speciesId,
  speciesGenderRatio,
  rawOverride,
  mode,
}) {
  let pidMod = Number(currentPidMod) || 0;
  const override = Number(rawOverride) || 0;
  const genderOverride = override & 0x0F;
  const abilityOverride = (override >> 4) & 0x0F;

  if (mode === "LHEA_OLD" && override !== 0) {
    pidMod = Number(speciesId) || 0;
    if (genderOverride === 1) pidMod = (Number(speciesGenderRatio) || 0) + 2;
    else if (genderOverride === 2) pidMod = (Number(speciesGenderRatio) || 0) - 2;
  } else if (override !== 0 && genderOverride !== 0) {
    pidMod = Number(speciesGenderRatio) || 0;
    if (genderOverride === 1) pidMod += 2;
    else pidMod -= 2;
  }

  if (abilityOverride === 1) pidMod &= ~1;
  else if (abilityOverride === 2) pidMod |= 1;

  return pidMod >>> 0;
}

function dvGeneratePID(params) {
  let state = (params.trainerId + params.speciesId + params.level + params.difficulty) >>> 0;
  const randStep = () => {
    state = (Math.imul(0x41C64E6D, state) + 0x00006073) >>> 0;
    return state >>> 16;
  };
  let random = state;
  for (let i = 0; i < params.trainerClass; i += 1) {
    random = randStep();
  }
  return ((random << 8) + (Number(params.pidMod) || 0)) >>> 0;
}

function dvNatureFromPid(pid) {
  return (pid % 100) % 25;
}

const NATURES = [
  "Hardy", "Lonely", "Brave", "Adamant", "Naughty",
  "Bold", "Docile", "Relaxed", "Impish", "Lax",
  "Timid", "Hasty", "Serious", "Jolly", "Naive",
  "Modest", "Mild", "Quiet", "Bashful", "Rash",
  "Calm", "Gentle", "Sassy", "Careful", "Quirky",
];

function deriveTrainerSetGenderCode({ speciesGenderRatio, trainerGenderCode }) {
  const ratio = Number(speciesGenderRatio);
  if (ratio === 255) return undefined;
  if (ratio === 127) return Number(trainerGenderCode) === 1 ? "F" : "M";
  if (ratio >= 128) return "F";
  return "M";
}

export function getLheaOldTrainerTraits({ pid, speciesGenderRatio, firstAbility, secondAbility }) {
  // The patch writes the species or gender selector into the PID, not just the
  // ability bit. Later slots can inherit that value even with no override.
  const ratio = speciesGenderRatio;
  return {
    gender: ratio === 255 ? undefined : ratio === 254 || (pid & 0xFF) < ratio ? "F" : "M",
    ability: (pid & 1) && secondAbility ? secondAbility : firstAbility,
  };
}

function sanitizeFormattedSetTitleText(value) {
  return String(value || "")
    .replace(/\[PK\]\[MN\]/g, "Pkmn")
    .replace(/[\[\]\(\)]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function makeFormattedSetTitle({ level, stars, trainerClassName, trainerName, trainerInstance }) {
  const classText = sanitizeFormattedSetTitleText(trainerClassName);
  const trainerText = sanitizeFormattedSetTitleText(trainerName);
  const starText = stars > 0 ? "*".repeat(stars) : "";
  const trainerInstanceText = trainerInstance > 1 ? String(trainerInstance) : "";
  const base = `Lvl ${level}${starText} ${classText} ${trainerText}${trainerInstanceText}`.replace(/\s+/g, " ").trim();
  return `${base} `;
}

const TRAINER_DATA_TYPE_MOVES = 0x01;
const TRAINER_DATA_TYPE_ITEMS = 0x02;
const TRAINER_DATA_TYPE_ABILITY = 0x04;
const TRAINER_DATA_TYPE_BALL = 0x08;
const TRAINER_DATA_TYPE_IV_EV_SET = 0x10;
const TRAINER_DATA_TYPE_NATURE_SET = 0x20;
const TRAINER_DATA_TYPE_SHINY_LOCK = 0x40;
const TRAINER_DATA_TYPE_ADDITIONAL_FLAGS = 0x80;

const TRAINER_DATA_EXTRA_TYPE_STATUS = 0x01;
const TRAINER_DATA_EXTRA_TYPE_HP = 0x02;
const TRAINER_DATA_EXTRA_TYPE_ATK = 0x04;
const TRAINER_DATA_EXTRA_TYPE_DEF = 0x08;
const TRAINER_DATA_EXTRA_TYPE_SPEED = 0x10;
const TRAINER_DATA_EXTRA_TYPE_SP_ATK = 0x20;
const TRAINER_DATA_EXTRA_TYPE_SP_DEF = 0x40;
const TRAINER_DATA_EXTRA_TYPE_TYPES = 0x80;
const TRAINER_DATA_EXTRA_TYPE_PP_COUNTS = 0x100;
const TRAINER_DATA_EXTRA_TYPE_NICKNAME = 0x200;

function readTrainerPropsEntry(u8) {
  const r = new Reader(u8);
  const flags = r.u8();
  const trainerClassLow = r.u8();
  const trDataUnknown = r.u8();
  const partyCount = r.u8();
  const trainerItems = [r.u16(), r.u16(), r.u16(), r.u16()];
  const ai = r.u32();
  const battleTypeRaw = r.u32();
  return {
    dataTypeFlags: flags,
    chooseMoves: (flags & TRAINER_DATA_TYPE_MOVES) !== 0,
    chooseItems: (flags & TRAINER_DATA_TYPE_ITEMS) !== 0,
    chooseAbility: (flags & TRAINER_DATA_TYPE_ABILITY) !== 0,
    chooseBall: (flags & TRAINER_DATA_TYPE_BALL) !== 0,
    chooseIvEv: (flags & TRAINER_DATA_TYPE_IV_EV_SET) !== 0,
    chooseNature: (flags & TRAINER_DATA_TYPE_NATURE_SET) !== 0,
    chooseShinyLock: (flags & TRAINER_DATA_TYPE_SHINY_LOCK) !== 0,
    chooseAdditionalFlags: (flags & TRAINER_DATA_TYPE_ADDITIONAL_FLAGS) !== 0,
    trainerClass: trainerClassLow,
    trainerClassWide: trainerClassLow | (trDataUnknown << 8),
    trDataUnknown,
    partyCount,
    trainerItems,
    ai,
    battleTypeRaw,
    doubleBattle: battleTypeRaw === 2,
  };
}

function readStatBytes(r) {
  return {
    hp: r.u8(),
    at: r.u8(),
    df: r.u8(),
    sp: r.u8(),
    sa: r.u8(),
    sd: r.u8(),
  };
}

function parseTrainerPartyMon(r, props, { expandedHgssLearnsets = false } = {}) {
  const difficulty = r.u8();
  const genderAbilityFlags = r.u8();
  const level = r.u16();
  const monFull = r.u16();
  const speciesMask = expandedHgssLearnsets ? 0x07ff : ((1 << 10) - 1);
  const formShift = expandedHgssLearnsets ? 11 : 10;
  const formMask = expandedHgssLearnsets ? 0x1f : 0x3f;
  const pokeId = monFull & speciesMask;
  const formId = (monFull >> formShift) & formMask;
  let heldItem = null;
  let moves = null;
  let customAbility = null;
  let ball = null;
  let customIvs = null;
  let customEvs = null;
  let natureId = null;
  let shinyLock = null;
  let additionalFlags = null;
  const extras = {};

  if (props.chooseItems) heldItem = r.u16();
  if (props.chooseMoves) {
    moves = [r.u16(), r.u16(), r.u16(), r.u16()].map((v) => (v === 0xFFFF ? 0 : v));
  }
  if (props.chooseAbility) customAbility = r.u16();
  if (props.chooseBall) ball = r.u16();
  if (props.chooseIvEv) {
    customIvs = readStatBytes(r);
    customEvs = readStatBytes(r);
  }
  if (props.chooseNature) natureId = r.u8();
  if (props.chooseShinyLock) shinyLock = r.u8();
  if (props.chooseAdditionalFlags) {
    additionalFlags = r.u32();
    if (additionalFlags & TRAINER_DATA_EXTRA_TYPE_STATUS) extras.status = r.u32();
    if (additionalFlags & TRAINER_DATA_EXTRA_TYPE_HP) extras.hp = r.u16();
    if (additionalFlags & TRAINER_DATA_EXTRA_TYPE_ATK) extras.at = r.u16();
    if (additionalFlags & TRAINER_DATA_EXTRA_TYPE_DEF) extras.df = r.u16();
    if (additionalFlags & TRAINER_DATA_EXTRA_TYPE_SPEED) extras.sp = r.u16();
    if (additionalFlags & TRAINER_DATA_EXTRA_TYPE_SP_ATK) extras.sa = r.u16();
    if (additionalFlags & TRAINER_DATA_EXTRA_TYPE_SP_DEF) extras.sd = r.u16();
    if (additionalFlags & TRAINER_DATA_EXTRA_TYPE_TYPES) extras.types = [r.u8(), r.u8()];
    if (additionalFlags & TRAINER_DATA_EXTRA_TYPE_PP_COUNTS) extras.ppCounts = [r.u8(), r.u8(), r.u8(), r.u8()];
    if (additionalFlags & TRAINER_DATA_EXTRA_TYPE_NICKNAME) {
      extras.nicknameRaw = [];
      for (let i = 0; i < 11; i += 1) extras.nicknameRaw.push(r.u16());
    }
  }
  const ballSeal = r.u16();

  return {
    difficulty,
    genderAbilityFlags,
    level,
    pokeId,
    formId,
    heldItem,
    moves,
    customAbility,
    ball,
    customIvs,
    customEvs,
    natureId,
    shinyLock,
    additionalFlags,
    extras,
    ballSeal,
  };
}

async function loadArm9(editor, header) {
  const res = await editor.readBytes(header.arm9Offset, header.arm9Size);
  const raw = new Uint8Array(res.bytes);
  return decompressCode(raw);
}

function readU16List(u8, offset, count, log) {
  const maxCount = Math.max(0, Math.floor((u8.length - offset) / 2));
  const useCount = Math.min(count, maxCount);
  if (useCount < count && log) {
    log(`[warn] ARM9 read truncated: wanted ${count} u16 at 0x${offset.toString(16)}, got ${useCount}.`);
  }
  const r = new Reader(u8);
  r.seek(offset);
  const out = [];
  for (let i = 0; i < useCount; i += 1) out.push(r.u16());
  return out;
}

function stripSpecialCharacters(input) {
  return input
    .replace(/É/g, "E")
    .replace(/&/g, "AND")
    .replace(/\./g, "")
    .replace(/-/g, "_")
    .replace(/’/g, "")
    .replace(/♂/g, "M")
    .replace(/♀/g, "F");
}

function formatStringForScripting(input) {
  return stripSpecialCharacters(String(input || "").toUpperCase().replace(/\s+/g, "_"));
}

async function loadScriptDatabase(family) {
  const json = family === "Plat" ? window.PLATINUM_SCRCMD_DB : window.HGSS_SCRCMD_DB;
  if (!json) {
    throw new Error("Script database not loaded. Make sure the JS database files are included in index.html.");
  }

  const scrcmd = new Map();
  for (const [key, val] of Object.entries(json.scrcmd || {})) {
    const id = Number.parseInt(key, 16);
    scrcmd.set(id, {
      name: val.name || `CMD_${id.toString(16).toUpperCase()}`,
      parameters: (val.parameters || []).map((n) => Number(n)),
      parameterTypes: (val.parameter_types || []).map((t) => String(t)),
      parameterValues: (val.parameter_values || []).map((t) => String(t)),
      description: val.description || "",
    });
  }

  const comparisonOperators = new Map();
  for (const [key, val] of Object.entries(json.comparisonOperators || {})) {
    const id = Number.parseInt(key, 16);
    comparisonOperators.set(id, val);
  }

  const specialOverworlds = new Map();
  for (const [key, val] of Object.entries(json.specialOverworlds || {})) {
    const id = Number.parseInt(key, 16);
    specialOverworlds.set(id, val);
  }

  const overworldDirections = new Map();
  for (const [key, val] of Object.entries(json.overworldDirections || {})) {
    const id = Number.parseInt(key, 16);
    overworldDirections.set(id, val);
  }

  const sounds = new Map();
  for (const [key, val] of Object.entries(json.sounds || {})) {
    const id = Number.parseInt(key, 10);
    sounds.set(id, val.name || val);
  }

  return { scrcmd, comparisonOperators, specialOverworlds, overworldDirections, sounds };
}

function buildScriptNameMaps(names) {
  const pokemon = new Map();
  const items = new Map();
  const moves = new Map();
  const trainers = new Map();

  names.pokemonNames.forEach((name, idx) => {
    pokemon.set(idx, `SPECIES_${formatStringForScripting(name)}`);
  });
  names.itemNames.forEach((name, idx) => {
    items.set(idx, `ITEM_${formatStringForScripting(name)}`);
  });
  names.moveNames.forEach((name, idx) => {
    moves.set(idx, `MOVE_${formatStringForScripting(name)}`);
  });
  names.trainerNames.forEach((name, idx) => {
    if (idx === 0) {
      trainers.set(idx, "TRAINER_NONE");
    } else {
      trainers.set(idx, `TRAINER_${formatStringForScripting(name)}_${String(idx).padStart(3, "0")}`);
    }
  });

  return { pokemon, items, moves, trainers };
}

function formatNumber(value) {
  if (value >= 4000) return `0x${value.toString(16).toUpperCase()}`;
  return String(value);
}

function formatParam(rawBytes, type, ctx) {
  let value = 0;
  if (rawBytes.length === 1) value = rawBytes[0];
  else if (rawBytes.length === 2) value = rawBytes[0] | (rawBytes[1] << 8);
  else if (rawBytes.length === 4) value = rawBytes[0] | (rawBytes[1] << 8) | (rawBytes[2] << 16) | (rawBytes[3] << 24);

  switch (type) {
    case "Pokemon": return ctx.nameMaps.pokemon.get(value) || formatNumber(value);
    case "Item": return ctx.nameMaps.items.get(value) || formatNumber(value);
    case "Move": return ctx.nameMaps.moves.get(value) || formatNumber(value);
    case "Trainer": return ctx.nameMaps.trainers.get(value) || formatNumber(value);
    case "Sound": return ctx.sounds.get(value) || formatNumber(value);
    case "ComparisonOperator": return ctx.comparisonOperators.get(value) || formatNumber(value);
    case "Function": return `Function#${value}`;
    case "Action": return `Action#${value}`;
    case "CMDNumber": return `CMD_${value.toString(16).toUpperCase()}`;
    case "Overworld": return ctx.specialOverworlds.get(value) || (value < 4000 ? `Overworld.${value}` : formatNumber(value));
    case "OwMovementType": return value < 4000 ? `Move.${value}` : formatNumber(value);
    case "OwMovementDirection": return ctx.overworldDirections.get(value) || formatNumber(value);
    case "Variable":
    case "Flex":
    case "Integer":
    default:
      return formatNumber(value >>> 0);
  }
}

function addParametersFromDatabase(paramList, id, reader, db) {
  const info = db.scrcmd.get(id);
  if (!info) return false;
  const sizes = info.parameters || [];
  for (const size of sizes) {
    if (size === 0xFF) break;
    if (!size) continue;
    const bytes = new Uint8Array(size);
    for (let i = 0; i < size; i += 1) bytes[i] = reader.u8();
    paramList.push(bytes);
  }
  return true;
}

function processRelativeJump(reader, paramList, offsetsList) {
  const relative = reader.s32();
  const offsetFromStart = relative + reader.off;
  if (!offsetsList.includes(offsetFromStart)) offsetsList.push(offsetFromStart);
  const fnIndex = offsetsList.indexOf(offsetFromStart);
  const val = fnIndex + 1;
  paramList.push(new Uint8Array([val & 0xff, (val >> 8) & 0xff, (val >> 16) & 0xff, (val >> 24) & 0xff]));
}

function readCommand(reader, family, version, db, functionOffsets, actionOffsets) {
  const id = reader.u16();
  const params = [];

  if (family === "Plat") {
    switch (id) {
      case 0x16:
      case 0x1A:
        processRelativeJump(reader, params, functionOffsets);
        break;
      case 0x17:
      case 0x18:
      case 0x19:
      case 0x1C:
      case 0x1D:
        params.push(new Uint8Array([reader.u8()]));
        processRelativeJump(reader, params, functionOffsets);
        break;
      case 0x5E:
        params.push(new Uint8Array([reader.u8(), reader.u8()]));
        processRelativeJump(reader, params, actionOffsets);
        break;
      case 0x1CF:
      case 0x1D0:
      case 0x1D1: {
        const p1 = reader.u8();
        params.push(new Uint8Array([p1]));
        if (p1 === 0x2) params.push(new Uint8Array([reader.u8(), reader.u8()]));
        break;
      }
      case 0x21D: {
        const p1 = reader.u16();
        params.push(new Uint8Array([p1 & 0xff, (p1 >> 8) & 0xff]));
        if (p1 === 0 || p1 === 1 || p1 === 2 || p1 === 3) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        } else if (p1 === 4 || p1 === 5) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        }
        break;
      }
      case 0x235: {
        const p1 = reader.s16();
        params.push(new Uint8Array([p1 & 0xff, (p1 >> 8) & 0xff]));
        if (p1 === 0x1 || p1 === 0x3) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        } else if (p1 === 0x4) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        } else if (p1 === 0x0 || p1 === 0x6) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        }
        break;
      }
      case 0x23E: {
        const p1 = reader.s16();
        params.push(new Uint8Array([p1 & 0xff, (p1 >> 8) & 0xff]));
        if (p1 === 0x1 || p1 === 0x3) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        } else if (p1 === 0x5 || p1 === 0x6) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        }
        break;
      }
      case 0x2C4: {
        const p1 = reader.u8();
        params.push(new Uint8Array([p1]));
        if (p1 === 0 || p1 === 1) params.push(new Uint8Array([reader.u8(), reader.u8()]));
        break;
      }
      case 0x2C5:
        if (version === "Platinum") {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        } else {
          addParametersFromDatabase(params, id, reader, db);
        }
        break;
      case 0x2C6:
      case 0x2C9:
      case 0x2CA:
      case 0x2CD:
        if (version !== "Platinum") addParametersFromDatabase(params, id, reader, db);
        break;
      case 0x2CF:
        if (version === "Platinum") {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        } else {
          addParametersFromDatabase(params, id, reader, db);
        }
        break;
      default:
        addParametersFromDatabase(params, id, reader, db);
        break;
    }
  } else {
    switch (id) {
      case 0x16:
      case 0x1A:
        processRelativeJump(reader, params, functionOffsets);
        break;
      case 0x17:
      case 0x18:
      case 0x19:
      case 0x1C:
      case 0x1D:
        params.push(new Uint8Array([reader.u8()]));
        processRelativeJump(reader, params, functionOffsets);
        break;
      case 0x5E:
        params.push(new Uint8Array([reader.u8(), reader.u8()]));
        processRelativeJump(reader, params, actionOffsets);
        break;
      case 0x190:
      case 0x191:
      case 0x192: {
        const p1 = reader.u8();
        params.push(new Uint8Array([p1]));
        if (p1 === 0x2) params.push(new Uint8Array([reader.u8(), reader.u8()]));
        break;
      }
      case 0x1D1: {
        const p1 = reader.s16();
        params.push(new Uint8Array([p1 & 0xff, (p1 >> 8) & 0xff]));
        if (p1 === 0 || p1 === 1 || p1 === 2 || p1 === 3) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        } else if (p1 === 4 || p1 === 5) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        } else if (p1 === 7) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        }
        break;
      }
      case 0x1E9: {
        const p1 = reader.s16();
        params.push(new Uint8Array([p1 & 0xff, (p1 >> 8) & 0xff]));
        if (p1 === 0x1 || p1 === 0x2 || p1 === 0x3) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        } else if (p1 === 0x5 || p1 === 0x6) {
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
          params.push(new Uint8Array([reader.u8(), reader.u8()]));
        }
        break;
      }
      default:
        addParametersFromDatabase(params, id, reader, db);
        break;
    }
  }

  return { id, params };
}

function parseScriptFile(u8, ctx) {
  const reader = new Reader(u8);
  const scriptOffsets = [];
  const functionOffsets = [];
  const actionOffsets = [];
  let isLevelScript = true;

  while (reader.off + 4 <= u8.length) {
    const checker = reader.u16();
    reader.off -= 2;
    const value = reader.u32();
    if (value === 0 && scriptOffsets.length === 0) {
      isLevelScript = true;
      return { isLevelScript: true, scripts: [], functions: [] };
    }
    if (checker === 0xFD13) {
      reader.off -= 4;
      isLevelScript = false;
      break;
    }
    const offsetFromStart = value + reader.off;
    scriptOffsets.push(offsetFromStart);
  }

  if (isLevelScript) return { isLevelScript: true, scripts: [], functions: [] };

  reader.u16(); // skip 0xFD13

  const scripts = [];
  for (let i = 0; i < scriptOffsets.length; i += 1) {
    const offset = scriptOffsets[i];
    const index = scriptOffsets.indexOf(offset);
    if (index !== i) {
      scripts.push({ usedScriptId: index + 1, commands: [] });
      continue;
    }
    reader.seek(offset);
    const commands = [];
    while (reader.off < u8.length) {
      const cmd = readCommand(reader, ctx.family, ctx.version, ctx.db, functionOffsets, actionOffsets);
      commands.push(cmd);
      if (ctx.endCodes.has(cmd.id)) break;
    }
    scripts.push({ usedScriptId: -1, commands });
  }

  const functions = [];
  for (let i = 0; i < functionOffsets.length; i += 1) {
    const offset = functionOffsets[i];
    const posInList = scriptOffsets.indexOf(offset);
    if (posInList !== -1) {
      functions.push({ usedScriptId: posInList + 1, commands: [] });
      continue;
    }
    reader.seek(offset);
    const commands = [];
    while (reader.off < u8.length) {
      const cmd = readCommand(reader, ctx.family, ctx.version, ctx.db, functionOffsets, actionOffsets);
      commands.push(cmd);
      if (ctx.endCodes.has(cmd.id)) break;
    }
    functions.push({ usedScriptId: -1, commands });
  }

  return { isLevelScript: false, scripts, functions };
}

function formatCommand(cmd, ctx) {
  const info = ctx.db.scrcmd.get(cmd.id);
  let name = info?.name || `CMD_${cmd.id.toString(16).toUpperCase()}`;
  const types = info?.parameterTypes || [];
  for (let i = 0; i < cmd.params.length; i += 1) {
    const type = types[i] || "Integer";
    const value = formatParam(cmd.params[i], type, ctx);
    name += ` ${value}`;
  }
  return name;
}

function buildScriptText(script, ctx, fileId) {
  const lines = [];
  const now = new Date().toLocaleString("en-US");
  lines.push("/*");
  lines.push(" * DSPRE Script File");
  lines.push(` * Rom ID: ${ctx.romId}`);
  lines.push(` * Game: ${ctx.family}`);
  lines.push(` * File: ${String(fileId).padStart(4, "0")}`);
  lines.push(` * Generated: ${now}`);
  lines.push(" */");
  lines.push("");
  lines.push("//===== SCRIPTS =====//");

  for (let i = 0; i < script.scripts.length; i += 1) {
    lines.push(`Script ${i + 1}:`);
    const cont = script.scripts[i];
    if (cont.usedScriptId > 0) {
      lines.push(`\tUseScript_#${cont.usedScriptId}`);
    } else {
      for (const cmd of cont.commands) {
        const text = formatCommand(cmd, ctx);
        if (!ctx.endCodes.has(cmd.id)) lines.push(`\t${text}`);
        else lines.push(text);
      }
    }
    lines.push("");
  }

  lines.push("//===== FUNCTIONS =====//");
  for (let i = 0; i < script.functions.length; i += 1) {
    lines.push(`Function ${i + 1}:`);
    const cont = script.functions[i];
    if (cont.usedScriptId > 0) {
      lines.push(`\tUseScript_#${cont.usedScriptId}`);
    } else {
      for (const cmd of cont.commands) {
        const text = formatCommand(cmd, ctx);
        if (!ctx.endCodes.has(cmd.id)) lines.push(`\t${text}`);
        else lines.push(text);
      }
    }
    lines.push("");
  }

  return lines.join("\n");
}

async function collectDspreData(editor, { log, textOverrides, hgssLayout }) {
  log("Reading ROM header...");
  const header = await editor.readHeader();
  const romId = header.romId;
  let game = detectGame(romId);
  if (!game) {
    try {
      log(`[warn] Unknown ROM ID "${romId}". Attempting Platinum fallback detection...`);
      const probe = await editor.openNarcAtPath("poketool/personal/pl_personal.narc");
      const hasEntries = probe && Number.isFinite(probe.fileCount) && probe.fileCount > 0;
      await editor.closeNarc(probe.handle);
      if (hasEntries) {
        game = { family: "Plat", version: "Platinum" };
        log("[warn] Fallback detection: treating ROM as Platinum (pl_personal.narc present).");
      }
    } catch (e) {
      log(`[warn] Platinum fallback detection failed: ${e?.message || e}`);
    }
  }
  if (!game) {
    game = { family: "Plat", version: "Platinum" };
    log("[warn] Unknown ROM ID; defaulting to Platinum.");
  }
  const family = game.family;
  const version = game.version;
  const layout = family === "HGSS" ? hgssLayout : null;
  log(`ROM ID: ${romId} (${version})`);

  log("Loading ARM9...");
  const arm9 = await loadArm9(editor, header);

  log("Parsing overlay table...");
  const ovtBytes = await editor.readBytes(header.arm9OvTOffset, header.arm9OvTSize);
  const overlayTable = parseOverlayTable(new Uint8Array(ovtBytes.bytes));

  const overlay5 = await readOverlay(editor, overlayTable, 5);
  const overlay23 = await readOverlay(editor, overlayTable, 23);
  const overlay1 = await readOverlay(editor, overlayTable, 1);
  const overlay131 = await readOverlay(editor, overlayTable, 131);

  const textBanks = TEXT_BANKS[family];
  const paths = NARC_PATHS[family];

  log("Loading text banks...");
  const textNarc = await editor.openNarcAtPath(paths.text);
  if (typeof window !== "undefined" && window.DDEX_SCAN_TEXTBANKS) {
    try {
      log("Debug: scanning all text banks for length 2550-2560...");
      const matches = [];
      for (let i = 0; i < textNarc.fileCount; i += 1) {
        const { subfileBuffer } = await editor.getNarcSubfile(textNarc.handle, i);
        const entries = parseTextBank(new Uint8Array(subfileBuffer));
        const len = Array.isArray(entries) ? entries.length : 0;
        if (len >= 2550 && len <= 2560) {
          matches.push({ bank: i, length: len });
        }
      }
      log(`Debug: text banks with length 2550-2560: ${JSON.stringify(matches)}`);
    } catch (e) {
      log(`[warn] Debug text bank scan failed: ${e?.message || e}`);
    }
  }
  const readTextBank = async (bankId) => {
    if (textOverrides && Object.hasOwn(textOverrides, bankId)) return textOverrides[bankId].slice();
    const { subfileBuffer } = await editor.getNarcSubfile(textNarc.handle, bankId);
    return parseTextBank(new Uint8Array(subfileBuffer));
  };

  let pokemonNames = [];
  try {
    pokemonNames = await readTextBank(textBanks.pokemonNames[0]);
  } catch {
    pokemonNames = await readTextFallback("./texts/pokedex.txt");
    log(`[warn] Falling back to texts/pokedex.txt for pokemon names`);
  }

  let abilityNames = [];
  try {
    abilityNames = await readTextBank(textBanks.abilities);
  } catch {
    abilityNames = await readTextFallback("./texts/abilities.txt");
    log(`[warn] Falling back to texts/abilities.txt for abilities`);
  }

  let moveNames = [];
  try {
    moveNames = await readTextBank(textBanks.moves);
  } catch {
    moveNames = await readTextFallback("./texts/moves.txt");
    log(`[warn] Falling back to texts/moves.txt for moves`);
  }

  let moveDescriptions = [];
  try {
    moveDescriptions = await readTextBank(textBanks.moveDescriptions);
  } catch {
    moveDescriptions = await readTextFallback("./texts/move_descriptions.txt");
    log(`[warn] Falling back to texts/move_descriptions.txt for move descriptions`);
  }

  let itemNames = [];
  try {
    itemNames = await readTextBank(textBanks.items);
  } catch {
    itemNames = await readTextFallback("./texts/items.txt");
    log(`[warn] Falling back to texts/items.txt for items`);
  }

  let itemDescriptions = [];
  try {
    itemDescriptions = await readTextBank(textBanks.itemDescriptions);
    if (!Array.isArray(itemDescriptions) || itemDescriptions.length <= 1) {
      throw new Error(`Item descriptions bank invalid (len=${itemDescriptions?.length ?? 0})`);
    }
  } catch {
    itemDescriptions = await readTextFallback("./texts/item_descriptions.txt");
    log(`[warn] Falling back to texts/item_descriptions.txt for item descriptions`);
  }

  let abilityDescriptions = [];
  try {
    if (textBanks.abilityDescriptions == null) {
      throw new Error("No ability descriptions bank configured.");
    }
    abilityDescriptions = await readTextBank(textBanks.abilityDescriptions);
  } catch {
    abilityDescriptions = await readTextFallback("./texts/ability_descriptions.txt");
    log(`[warn] Falling back to texts/ability_descriptions.txt for ability descriptions`);
  }

  let locationNames = [];
  try {
    locationNames = await readTextBank(textBanks.locations);
  } catch {
    locationNames = await readTextFallback("./texts/locations.txt");
    log(`[warn] Falling back to texts/locations.txt for locations`);
  }

  let trainerNames = [];
  try {
    trainerNames = await readTextBank(textBanks.trainerNames);
  } catch {
    trainerNames = await readTextFallback("./texts/tr_names.txt");
    log(`[warn] Falling back to texts/tr_names.txt for trainer names`);
  }

  let trainerClasses = [];
  try {
    trainerClasses = await readTextBank(textBanks.trainerClasses);
  } catch {
    trainerClasses = await readTextFallback("./texts/tr_classes.txt");
    log(`[warn] Falling back to texts/tr_classes.txt for trainer classes`);
  }

  let typeNames = [];
  try {
    typeNames = await readTextBank(textBanks.types);
  } catch {
    typeNames = [];
    log(`[warn] Unable to read type names; will emit UnknownType_*`);
  }

  await editor.closeNarc(textNarc.handle);

  const personalNarc = await editor.openNarcAtPath(paths.personal);
  const learnsetNarc = await editor.openNarcAtPath(paths.learnsets);
  const evolutionNarc = await editor.openNarcAtPath(paths.evolutions);
  const moveNarc = await editor.openNarcAtPath(paths.moveData);
  const trainerPropsNarc = await editor.openNarcAtPath(paths.trainerProperties);
  const trainerPartyNarc = await editor.openNarcAtPath(paths.trainerParty);

  log("Parsing personal data...");
  const personalEntries = [];
  for (let i = 0; i < personalNarc.fileCount; i += 1) {
    const { subfileBuffer } = await editor.getNarcSubfile(personalNarc.handle, i);
    personalEntries.push(parsePersonal(new Uint8Array(subfileBuffer)));
  }

  pokemonNames = appendForms(pokemonNames, personalEntries.length);
  const expandedHgssLearnsets = family === "HGSS" && personalEntries.length > 700;
  if (expandedHgssLearnsets) {
    pokemonNames = pokemonNames.map((name, index) =>
      canonicalizeHgeExportSpeciesName(name, index)
    );
    log(`Detected HG-Engine ROM (expanded learnsets). personal entries=${personalEntries.length}`);
  }

  if (typeof window !== "undefined" && window.BattleAliases && pokemonNames.length) {
    let removedAliasCount = 0;
    for (const name of pokemonNames) {
      const key = toID(name);
      if (key && Object.prototype.hasOwnProperty.call(window.BattleAliases, key)) {
        delete window.BattleAliases[key];
        removedAliasCount += 1;
      }
    }
    if (removedAliasCount) {
      log(`Removed ${removedAliasCount} BattleAliases entries matching ROM species names.`);
    }
  }

  const isValidAbilityId = (id) => {
    if (!Number.isFinite(id) || id < 0 || id >= abilityNames.length) return false;
    const name = String(abilityNames[id] ?? "").trim();
    if (!name || name === "-" || name === "-----") return false;
    return true;
  };

  ENCOUNTER_FORM_STRIDE = expandedHgssLearnsets ? 2048 : 1024;
  if (expandedHgssLearnsets) {
    log(`HG-Engine encounter form stride set to ${ENCOUNTER_FORM_STRIDE}.`);
  }

  let expandedAbility3 = null;
  if (expandedHgssLearnsets) {
    try {
      const abilityNarc = await editor.openNarcAtPath("a/0/2/8");
      const { subfileBuffer } = await editor.getNarcSubfile(abilityNarc.handle, 7);
      await editor.closeNarc(abilityNarc.handle);
      const raw = new Uint8Array(subfileBuffer);
      const r = new Reader(raw);
      const entries = Math.floor(raw.length / 2);
      const count = Math.min(entries, personalEntries.length);
      expandedAbility3 = [];
      for (let i = 0; i < count; i += 1) expandedAbility3.push(r.u16());
      if (count < personalEntries.length) {
        log(`[warn] HG-Engine ability3 list shorter than personal entries (${count}/${personalEntries.length}).`);
      }
      log(`HG-Engine ability3 list loaded (entries=${expandedAbility3.length}).`);
    } catch (err) {
      expandedAbility3 = null;
      log(`[warn] Failed to load HG-Engine ability3 list: ${err.message || String(err)}`);
    }
  }

  if (expandedHgssLearnsets) {
    let has16BitAbilities = false;
    for (const entry of personalEntries) {
      const ability2U16 = entry.alignmentU16;
      if (ability2U16 === 0) continue;
      if (!isValidAbilityId(ability2U16)) continue;
      has16BitAbilities = true;
      break;
    }

    if (has16BitAbilities) {
      for (const entry of personalEntries) {
        entry.firstAbility = entry.abilityU16;
        entry.secondAbility = entry.alignmentU16;
      }
      log(`HG-Engine 16-bit abilities detected (entries updated=${personalEntries.length}).`);
    }
  }

  let tutorMoves = [];
  let tutorCompat = [];
  if (family === "Plat" && overlay5) {
    const poolOffset = 0x2FF64;
    const poolEnd = 0x3012B;
    const poolStride = 12;
    const maxPoolBytes = poolEnd - poolOffset + 1;
    const poolCount = Math.floor(maxPoolBytes / poolStride);
    if (poolOffset + maxPoolBytes <= overlay5.data.length) {
      const r = new Reader(overlay5.data);
      r.seek(poolOffset);
      for (let i = 0; i < poolCount; i += 1) {
        const moveId = r.u16();
        const red = r.u8();
        const blue = r.u8();
        const green = r.u8();
        const yellow = r.u8();
        r.skip(2);
        const tutorId = r.u8();
        r.skip(3);
        tutorMoves.push({ moveId, red, blue, green, yellow, tutorId });
      }
      log(`Platinum tutor pool loaded (entries=${tutorMoves.length}).`);
    } else {
      log("[warn] Platinum tutor pool offset outside overlay5.");
    }

    const compatOffset = 0x3012C;
    const compatStride = 5;
    const compatBytes = personalEntries.length * compatStride;
    if (compatOffset + compatBytes <= overlay5.data.length) {
      const r = new Reader(overlay5.data);
      r.seek(compatOffset);
      for (let i = 0; i < personalEntries.length; i += 1) {
        const row = [r.u8(), r.u8(), r.u8(), r.u8(), r.u8()];
        tutorCompat.push(row);
      }
      log(`Platinum tutor compatibility loaded (entries=${tutorCompat.length}).`);
    } else {
      log("[warn] Platinum tutor compatibility offset outside overlay5.");
    }
  }

  log("Parsing learnsets...");
  const learnsets = [];
  if (expandedHgssLearnsets) {
    log(`HG-Engine learnset NARC fileCount=${learnsetNarc.fileCount}`);
  }
  if (expandedHgssLearnsets && learnsetNarc.fileCount === 1) {
    const { subfileBuffer } = await editor.getNarcSubfile(learnsetNarc.handle, 0);
    const u8 = new Uint8Array(subfileBuffer);
    const monCount = personalEntries.length;
    learnsets.push(...parsePackedHgEngineLearnsets(u8, monCount, { log }));
  } else {
    for (let i = 0; i < learnsetNarc.fileCount; i += 1) {
      const { subfileBuffer } = await editor.getNarcSubfile(learnsetNarc.handle, i);
      if (expandedHgssLearnsets) {
        const byteLen = subfileBuffer?.byteLength ?? 0;
        log(`HG-Engine learnset subfile[${i}] size=${byteLen}`);
      }
      learnsets.push(parseLearnset(new Uint8Array(subfileBuffer), { expanded: expandedHgssLearnsets }));
    }
  }
  log(`Learnset[1] = ${JSON.stringify(learnsets[1] ?? [])}`);

  log("Parsing evolutions...");
  const evolutions = [];
  for (let i = 0; i < evolutionNarc.fileCount; i += 1) {
    const { subfileBuffer } = await editor.getNarcSubfile(evolutionNarc.handle, i);
    evolutions.push(parseEvolution(new Uint8Array(subfileBuffer)));
  }

  log("Parsing move data...");
  const moveData = [];
  for (let i = 0; i < moveNarc.fileCount; i += 1) {
    const { subfileBuffer } = await editor.getNarcSubfile(moveNarc.handle, i);
    moveData.push(parseMove(new Uint8Array(subfileBuffer)));
  }

  await editor.closeNarc(personalNarc.handle);
  await editor.closeNarc(learnsetNarc.handle);
  await editor.closeNarc(evolutionNarc.handle);
  await editor.closeNarc(moveNarc.handle);

  log("Reading machine moves...");
  const machineOffset = family === "Plat" ? 0xF0BFC : layout?.machineOffset ?? 0x1000CC;
  const machineMoves = readU16List(arm9, machineOffset, 100, log);
  const machineMoveNames = machineMoves.map((id) => moveNames[id] ?? `UNK_${id}`);

  log("Building CSV outputs...");
  const pokemonPersonalCsv = [];
  const personalHeaders = [
    "ID",
    "Name",
    "Type1",
    "Type2",
    "BaseHP",
    "BaseAttack",
    "BaseDefense",
    "BaseSpecialAttack",
    "BaseSpecialDefense",
    "BaseSpeed",
    "CatchRate",
    "Ability1",
    "Ability2",
    ...(expandedAbility3 ? ["Ability3"] : []),
    "Item1",
    "Item2",
  ];
  pokemonPersonalCsv.push(personalHeaders.join(","));
  for (let i = 0; i < personalEntries.length; i += 1) {
    const entry = personalEntries[i];
    const t1 = normalizeTypeName(typeNames[entry.type1] ?? `UnknownType_${entry.type1}`);
    const t2 = normalizeTypeName(typeNames[entry.type2] ?? `UnknownType_${entry.type2}`);
    const ability3Id = expandedAbility3 ? expandedAbility3[i] : null;
    const ability3Name =
      expandedAbility3 && Number.isFinite(ability3Id)
        ? abilityNames[ability3Id] ?? `ABILITY_${ability3Id}`
        : "";
    const row = [
      i,
      pokemonNames[i] ?? `UNKNOWN_${i}`,
      t1,
      t2,
      entry.baseHP,
      entry.baseAtk,
      entry.baseDef,
      entry.baseSpAtk,
      entry.baseSpDef,
      entry.baseSpeed,
      entry.catchRate,
      abilityNames[entry.firstAbility] ?? `ABILITY_${entry.firstAbility}`,
      abilityNames[entry.secondAbility] ?? `ABILITY_${entry.secondAbility}`,
      ...(expandedAbility3 ? [ability3Name] : []),
      itemNames[entry.item1] ?? `ITEM_${entry.item1}`,
      itemNames[entry.item2] ?? `ITEM_${entry.item2}`,
    ];
    pokemonPersonalCsv.push(csvLine(row));
  }

  const learnsetCsv = [];
  const learnsetLimit = expandedHgssLearnsets ? 40 : 20;
  if (expandedHgssLearnsets) {
    log(`HG-Engine learnset format enabled (LevelMove columns=${learnsetLimit}).`);
  }
  learnsetCsv.push(["ID", "Name", ...Array.from({ length: learnsetLimit }, (_, i) => `LevelMove${i}`)].join(","));
  for (let i = 0; i < learnsets.length; i += 1) {
    const moves = learnsets[i];
    const cells = [String(i), pokemonNames[i] ?? `UNKNOWN_${i}`];
    let count = 0;
    for (const entry of moves) {
      if (count >= learnsetLimit) break;
      const moveName = moveNames[entry.move] ?? `MOVE_${entry.move}`;
      cells.push(`${entry.level}|${moveName}`);
      count += 1;
    }
    while (count < learnsetLimit) {
      cells.push("");
      count += 1;
    }
    learnsetCsv.push(cells.join(","));
  }

  const evolutionCsv = [];
  const maxEvolutionCount = evolutions.reduce((max, list) => {
    const count = Array.isArray(list)
      ? list.filter((evo) => evo && evo.target !== 0).length
      : 0;
    return Math.max(max, count);
  }, 0);
  const evolutionHeaders = ["ID", "Name"];
  for (let i = 0; i < maxEvolutionCount; i += 1) {
    evolutionHeaders.push(i === 0 ? "[Method|Param|Target]" : `[Method|Param|Target]${i + 1}`);
  }
  evolutionCsv.push(evolutionHeaders.join(","));
  for (let i = 0; i < evolutions.length; i += 1) {
    const list = evolutions[i];
    const row = [String(i), pokemonNames[i] ?? `UNKNOWN_${i}`];
    for (const evo of list) {
      if (evo.target === 0) break;
      const methodName = evolutionMethodName(evo.method, { hgEngine: expandedHgssLearnsets });
      const paramString = formatEvolutionParam(methodName, evo.param, {
        itemNames,
        moveNames,
        pokemonNames,
        typeNames,
      });
      const targetName = pokemonNames[evo.target] ?? `UNKNOWN_${evo.target}`;
      row.push(`[${methodName}|${paramString}|${targetName}]`);
    }
    while (row.length < evolutionHeaders.length) row.push("");
    evolutionCsv.push(row.join(","));
  }

  const moveCsv = [];
  moveCsv.push("Move ID,Move Name,Move Type,Move Split,Power,Accuracy,Priority,Side Effect Probability,PP,Range,Flags,Effect ID,Effect Description");
  for (let i = 0; i < moveData.length; i += 1) {
    const m = moveData[i];
    const typeStr = normalizeTypeName(typeNames[m.movetype] ?? `UnknownType_${m.movetype}`);
    const splitStr = ["PHYSICAL", "SPECIAL", "STATUS"][m.split] ?? m.split;
    const row = [
      i,
      moveNames[i] ?? `MOVE_${i}`,
      typeStr,
      splitStr,
      m.damage,
      m.accuracy,
      m.priority,
      m.sideEffectProbability,
      m.pp,
      attackRangeName(m.target),
      moveFlagsString(m.flagField),
      m.battleeffect,
      battleEffectDesc(m.battleeffect),
    ];
    moveCsv.push(row.join(","));
  }

  const tmhmCsv = [];
  const tmHeader = ["ID", "Name"];
  for (let i = 0; i < machineMoveNames.length; i += 1) {
    const label = i < 92 ? `TM${String(i + 1).padStart(2, "0")}` : `HM${String(i - 92 + 1).padStart(2, "0")}`;
    tmHeader.push(`${label} - ${machineMoveNames[i]}`);
  }
  tmhmCsv.push(tmHeader.join(","));
  for (let i = 0; i < personalEntries.length; i += 1) {
    const entry = personalEntries[i];
    const bits = [];
    for (let b = 0; b < machineMoveNames.length; b += 1) {
      bits.push(entry.machines.has(b) ? "true" : "false");
    }
    tmhmCsv.push(`${i},${pokemonNames[i] ?? `UNKNOWN_${i}`},[${bits.join(",")}]`);
  }

  log("Parsing egg moves...");
  const eggMoveCsv = [];
  eggMoveCsv.push("SpeciesID,SpeciesName,MoveID,MoveName");
  if (family === "HGSS") {
    try {
      const eggNarc = await editor.openNarcAtPath(paths.eggMoves);
      const { subfileBuffer } = await editor.getNarcSubfile(eggNarc.handle, 0);
      await editor.closeNarc(eggNarc.handle);
      const eggU8 = new Uint8Array(subfileBuffer);
      const r = new Reader(eggU8);
      let currentSpecies = null;
      while (r.off + 2 <= eggU8.length) {
        const val = r.u16();
        if (val === 0xFFFF) break;
        if (val > 20000) {
          currentSpecies = val - 20000;
        } else if (currentSpecies != null) {
          const speciesName = pokemonNames[currentSpecies] ?? `SPECIES_${currentSpecies}`;
          const moveName = moveNames[val] ?? `MOVE_${val}`;
          eggMoveCsv.push(`${currentSpecies},${speciesName},${val},${moveName}`);
        }
      }
    } catch (err) {
      if (expandedHgssLearnsets) {
        log(`[warn] HG-Engine egg moves skipped due to error: ${err.message || String(err)}`);
      } else {
        throw err;
      }
    }
  } else {
    if (!overlay5) {
      log("[warn] Overlay 5 not available; egg move data skipped.");
    } else {
      const offset = 0x29222;
      const r = new Reader(overlay5.data);
      r.seek(offset);
      let currentSpecies = null;
      while (r.off + 2 <= overlay5.data.length) {
        const val = r.u16();
        if (val === 0xFFFF) break;
        if (val > 20000) {
          currentSpecies = val - 20000;
        } else if (currentSpecies != null) {
          const speciesName = pokemonNames[currentSpecies] ?? `SPECIES_${currentSpecies}`;
          const moveName = moveNames[val] ?? `MOVE_${val}`;
          eggMoveCsv.push(`${currentSpecies},${speciesName},${val},${moveName}`);
        }
      }
    }
  }

  log("Parsing encounters...");
  const encounters = [];
  let encounterPath = family === "HGSS"
    ? (version === "HeartGold" ? paths.encountersHG : paths.encountersSS)
    : paths.encounters;

  const openEncounterNarc = async (path) => {
    const narc = await editor.openNarcAtPath(path);
    let score = 0;
    try {
      if (family === "HGSS" && narc.fileCount > 1) {
        const { subfileBuffer } = await editor.getNarcSubfile(narc.handle, 1);
        const u8 = new Uint8Array(subfileBuffer);
        const enc = parseEncounterHGSS(u8);
        const distinctLevels = new Set(Array.from(enc.walkingLevels)).size;
        const distinctMorning = new Set(Array.from(enc.morningPokemon)).size;
        score = distinctLevels + distinctMorning;
      }
    } catch {
      score = 0;
    }
    return { narc, score };
  };

  if (family === "HGSS") {
    const primary = encounterPath;
    const alt = encounterPath.startsWith("data/") ? encounterPath.slice(5) : `data/${encounterPath}`;
    let chosen = null;
    try {
      const primaryRes = await openEncounterNarc(primary);
      const altRes = await openEncounterNarc(alt);
      if (log) {
        log(`HGSS encounter path scores: ${primary}=${primaryRes.score}, ${alt}=${altRes.score}`);
      }
      if (altRes.score > primaryRes.score) {
        await editor.closeNarc(primaryRes.narc.handle);
        chosen = { path: alt, narc: altRes.narc };
      } else {
        await editor.closeNarc(altRes.narc.handle);
        chosen = { path: primary, narc: primaryRes.narc };
      }
    } catch {
      chosen = { path: encounterPath, narc: await editor.openNarcAtPath(encounterPath) };
    }
    encounterPath = chosen.path;
    var encounterNarc = chosen.narc;
  } else {
    var encounterNarc = await editor.openNarcAtPath(encounterPath);
  }
  if (log && (encounterNarc.sizeMismatch || encounterNarc.lenient)) {
    log("[warn] Encounter NARC parsed leniently; offsets may be unreliable.");
  }
  let hgssWalkingSampleLogged = false;
  for (let i = 0; i < encounterNarc.fileCount; i += 1) {
    try {
      const { subfileBuffer } = await editor.getNarcSubfile(encounterNarc.handle, i);
      const u8 = new Uint8Array(subfileBuffer);
      if (family === "HGSS") {
        const enc = parseEncounterHGSS(u8);
        if (!hgssWalkingSampleLogged && i === 1) {
          hgssWalkingSampleLogged = true;
          const rawLevels = Array.from(u8.slice(8, 20));
          log(`HGSS encounter[${i}] walkingRate=${enc.walkingRate} levels=${Array.from(enc.walkingLevels).join(",")}`);
          log(`HGSS encounter[${i}] raw walking level bytes=${rawLevels.join(",")}`);
          log(`HGSS encounter[${i}] morning=${Array.from(enc.morningPokemon).slice(0, 12).join(",")}`);
          log(`HGSS encounter[${i}] day=${Array.from(enc.dayPokemon).slice(0, 12).join(",")}`);
          log(`HGSS encounter[${i}] night=${Array.from(enc.nightPokemon).slice(0, 12).join(",")}`);
        }
        encounters.push({
          fileId: i,
          rates: {
            walking: enc.walkingRate,
            surf: enc.surfRate,
            rockSmash: enc.rockSmashRate,
            oldRod: enc.oldRodRate,
            goodRod: enc.goodRodRate,
            superRod: enc.superRodRate,
          },
          walkingLevels: Array.from(enc.walkingLevels),
          grass: {
            morning: exportU16Named(enc.morningPokemon, pokemonNames),
            day: exportU16Named(enc.dayPokemon, pokemonNames),
            night: exportU16Named(enc.nightPokemon, pokemonNames),
          },
          surf: exportMinMaxU16Named(enc.surfPokemon, enc.surfMinLevels, enc.surfMaxLevels, pokemonNames),
          rockSmash: exportMinMaxU16Named(enc.rockSmashPokemon, enc.rockSmashMinLevels, enc.rockSmashMaxLevels, pokemonNames),
          oldRod: exportMinMaxU16Named(enc.oldRodPokemon, enc.oldRodMinLevels, enc.oldRodMaxLevels, pokemonNames),
          goodRod: exportMinMaxU16Named(enc.goodRodPokemon, enc.goodRodMinLevels, enc.goodRodMaxLevels, pokemonNames),
          superRod: exportMinMaxU16Named(enc.superRodPokemon, enc.superRodMinLevels, enc.superRodMaxLevels, pokemonNames),
          swarms: exportU16Named(enc.swarmPokemon, pokemonNames),
          pokegearMusic: {
            hoenn: exportU16Named(enc.hoennMusicPokemon, pokemonNames),
            sinnoh: exportU16Named(enc.sinnohMusicPokemon, pokemonNames),
          },
        });
      } else {
        const enc = parseEncounterDPPt(u8);
        encounters.push({
          fileId: i,
          rates: {
            walking: enc.walkingRate,
            surf: enc.surfRate,
            oldRod: enc.oldRodRate,
            goodRod: enc.goodRodRate,
            superRod: enc.superRodRate,
          },
          walking: exportWalkingDPPt(enc, pokemonNames),
          timeSpecific: {
            day: exportU32Named(enc.dayPokemon, pokemonNames),
            night: exportU32Named(enc.nightPokemon, pokemonNames),
          },
          radar: exportU32Named(enc.radarPokemon, pokemonNames),
          dualSlot: {
            ruby: exportU32Named(enc.rubyPokemon, pokemonNames),
            sapphire: exportU32Named(enc.sapphirePokemon, pokemonNames),
            emerald: exportU32Named(enc.emeraldPokemon, pokemonNames),
            fireRed: exportU32Named(enc.fireRedPokemon, pokemonNames),
            leafGreen: exportU32Named(enc.leafGreenPokemon, pokemonNames),
          },
          swarms: exportU16Named(enc.swarmPokemon, pokemonNames),
          forms: {
            regionalForms: Array.from(enc.regionalForms),
            unknownTable: enc.unknownTable,
          },
          surf: exportMinMaxU16Named(enc.surfPokemon, enc.surfMinLevels, enc.surfMaxLevels, pokemonNames),
          oldRod: exportMinMaxU16Named(enc.oldRodPokemon, enc.oldRodMinLevels, enc.oldRodMaxLevels, pokemonNames),
          goodRod: exportMinMaxU16Named(enc.goodRodPokemon, enc.goodRodMinLevels, enc.goodRodMaxLevels, pokemonNames),
          superRod: exportMinMaxU16Named(enc.superRodPokemon, enc.superRodMinLevels, enc.superRodMaxLevels, pokemonNames),
        });
      }
    } catch (e) {
      log(`[warn] Encounter file ${i} parse failed; leaving blank. ${e?.message || e}`);
      encounters.push({ fileId: i, blank: true, error: e?.message || String(e) });
    }
  }
  await editor.closeNarc(encounterNarc.handle);

  log("Parsing event overworlds...");
  const eventOverworldCsv = [];
  const hiddenItemEventsCsv = [];
  eventOverworldCsv.push("EventFileID,OverworldIndex,OwID,OverlayTableEntry,OwSpriteID,Movement,Type,Flag,ScriptNumber,Orientation,SightRange,Unknown1,Unknown2,XRange,YRange,XMatrix,YMatrix,XMap,YMap,XCoord,YCoord,ZPosition,IsAlias");
  hiddenItemEventsCsv.push("EventFileID,SpawnableIndex,SpawnableType,ScriptNumber,HiddenItemScriptIndex,HiddenItemFlag,ItemID,Quantity,Range,Direction,Unknown2,Unknown4,Unknown5,XMatrix,YMatrix,XMap,YMap,XCoord,YCoord,ZPosition");
  const eventNarc = await editor.openNarcAtPath(paths.eventFiles);
  const eventFileCount = eventNarc.fileCount;

  const overworldTable = new Map();
  if (family === "Plat" && overlay5) {
    const tableOffset = 0x2BC34;
    if (tableOffset + 8 <= overlay5.data.length) {
      const r = new Reader(overlay5.data);
      r.seek(tableOffset);
      while (r.off + 8 <= overlay5.data.length) {
        const entryId = r.u32();
        if (entryId === 0xFFFF) break;
        const spriteId = r.u32();
        overworldTable.set(entryId, spriteId);
      }
    } else {
      log("[warn] Platinum overworld table offset outside overlay5.");
    }
  } else if (family === "HGSS" && overlay1) {
    const pointerAddr = 0x021F92FC;
    const pointerOffset = pointerAddr - overlay1.ramAddress;
    if (pointerOffset >= 0 && pointerOffset + 4 <= overlay1.data.length) {
      const r = new Reader(overlay1.data);
      r.seek(pointerOffset);
      const tableRam = r.u32();
      let tableData = overlay1;
      if (overlay131 && tableRam >= overlay131.ramAddress && tableRam < overlay131.ramAddress + overlay131.data.length) {
        tableData = overlay131;
      }
      const tableOffset = tableRam - tableData.ramAddress;
      const tr = new Reader(tableData.data);
      tr.seek(tableOffset);
      while (tr.off + 6 <= tableData.data.length) {
        const entryId = tr.u16();
        if (entryId === 0xFFFF) break;
        const spriteId = tr.u16();
        tr.u16(); // properties
        overworldTable.set(entryId, spriteId);
      }
    } else {
      log("[warn] Unable to read HGSS overworld table pointer from overlay 1.");
    }
  }

  const hiddenItemScriptIndexesUsed = new Set();
  const parsedEventObjects = [];

  for (let i = 0; i < eventNarc.fileCount; i += 1) {
    const { subfileBuffer } = await editor.getNarcSubfile(eventNarc.handle, i);
    const parsed = parseEventFileObjects(new Uint8Array(subfileBuffer));
    parsedEventObjects.push(parsed);
    const overworlds = parsed.overworlds;
    const spawnables = parsed.spawnables;
    for (let j = 0; j < spawnables.length; j += 1) {
      const spawnable = spawnables[j];
      if (
        spawnable.type === GEN4_HIDDEN_ITEM_TYPE &&
        spawnable.scriptNumber >= GEN4_HIDDEN_ITEM_SCRIPT_OFFSET &&
        spawnable.scriptNumber < GEN4_HIDDEN_ITEM_SCRIPT_LIMIT
      ) {
        hiddenItemScriptIndexesUsed.add(spawnable.scriptNumber - GEN4_HIDDEN_ITEM_SCRIPT_OFFSET);
      }
    }
    for (let j = 0; j < overworlds.length; j += 1) {
      const ow = overworlds[j];
      const xCoord = ow.xMapPosition + 32 * ow.xMatrixPosition;
      const yCoord = ow.yMapPosition + 32 * ow.yMatrixPosition;
      const isAlias = ow.scriptNumber === 0xFFFF ? 1 : 0;
      let owSpriteIdStr = "";
      if (!OW_3D_ENTRIES.has(ow.overlayTableEntry)) {
        const spriteId = overworldTable.get(ow.overlayTableEntry);
        if (spriteId != null) owSpriteIdStr = String(spriteId);
      }
      eventOverworldCsv.push([
        i,
        j,
        ow.owID,
        ow.overlayTableEntry,
        owSpriteIdStr,
        ow.movement,
        ow.type,
        ow.flag,
        ow.scriptNumber,
        ow.orientation,
        ow.sightRange,
        ow.unknown1,
        ow.unknown2,
        ow.xRange,
        ow.yRange,
        ow.xMatrixPosition,
        ow.yMatrixPosition,
        ow.xMapPosition,
        ow.yMapPosition,
        xCoord,
        yCoord,
        ow.zPosition,
        isAlias,
      ].join(","));
    }
  }

  const hiddenItemTableByScriptIndex = extractGen4HiddenItemTable(
    arm9,
    itemNames,
    hiddenItemScriptIndexesUsed,
    { log }
  );
  if (hiddenItemScriptIndexesUsed.size > 0 && hiddenItemTableByScriptIndex.size === 0) {
    log("[warn] Hidden item events were found, but the hidden item table could not be resolved from ARM9.");
  }

  for (let i = 0; i < parsedEventObjects.length; i += 1) {
    const parsed = parsedEventObjects[i];
    const spawnables = parsed && Array.isArray(parsed.spawnables) ? parsed.spawnables : [];
    for (let j = 0; j < spawnables.length; j += 1) {
      const spawnable = spawnables[j];
      if (spawnable.type !== GEN4_HIDDEN_ITEM_TYPE) continue;
      if (
        spawnable.scriptNumber < GEN4_HIDDEN_ITEM_SCRIPT_OFFSET ||
        spawnable.scriptNumber >= GEN4_HIDDEN_ITEM_SCRIPT_LIMIT
      ) {
        continue;
      }
      const xCoord = spawnable.xMapPosition + 32 * spawnable.xMatrixPosition;
      const yCoord = spawnable.yMapPosition + 32 * spawnable.yMatrixPosition;
      const hiddenItemScriptIndex = spawnable.scriptNumber - GEN4_HIDDEN_ITEM_SCRIPT_OFFSET;
      const hiddenItem = hiddenItemTableByScriptIndex.get(hiddenItemScriptIndex) || null;
      const hiddenItemFlag = hiddenItemScriptIndex + GEN4_HIDDEN_ITEM_FLAG_OFFSET;
      hiddenItemEventsCsv.push([
        i,
        j,
        spawnable.type,
        spawnable.scriptNumber,
        hiddenItemScriptIndex,
        hiddenItemFlag,
        hiddenItem ? hiddenItem.itemId : "",
        hiddenItem ? hiddenItem.quantity : "",
        hiddenItem ? hiddenItem.range : "",
        spawnable.dir,
        spawnable.unknown2,
        spawnable.unknown4,
        spawnable.unknown5,
        spawnable.xMatrixPosition,
        spawnable.yMatrixPosition,
        spawnable.xMapPosition,
        spawnable.yMapPosition,
        xCoord,
        yCoord,
        spawnable.zPosition,
      ].join(","));
    }
  }
  await editor.closeNarc(eventNarc.handle);

  log("Parsing map headers...");
  const mapHeadersCsv = [];
  mapHeadersCsv.push("HeaderID,ScriptFileID,EventFileID,MapNameIndexInTextArchive,WildPokemonFileID,WeatherID");
  let dynamicHeaders = null;
  const dynamicPath = family === "Plat"
    ? ["data/debug/cb_edit/d_test.narc", "debug/cb_edit/d_test.narc"]
    : ["a/0/5/0"];
  const isHeaderValid = (headerBytes) => {
    if (!headerBytes || headerBytes.length < 24) return false;
    const h = family === "Plat"
      ? parseMapHeaderPlatFromBytes(headerBytes)
      : parseMapHeaderHGSSFromBytes(headerBytes);
    const scriptOk = h.scriptFileID === 0xFFFF || h.scriptFileID < trainerPropsNarc.fileCount || h.scriptFileID < 6000;
    const eventOk = h.eventFileID === 0xFFFF || h.eventFileID < eventFileCount;
    return scriptOk && eventOk;
  };

  for (const path of dynamicPath) {
    try {
      const candidate = await editor.openNarcAtPath(path);
      if (candidate && candidate.fileCount > 0) {
        const sampleCount = Math.min(5, candidate.fileCount);
        let validCount = 0;
        for (let i = 0; i < sampleCount; i += 1) {
          const { subfileBuffer } = await editor.getNarcSubfile(candidate.handle, i);
          const headerBytes = new Uint8Array(subfileBuffer);
          if (isHeaderValid(headerBytes)) validCount += 1;
        }
        if (validCount >= Math.max(1, Math.floor(sampleCount * 0.6))) {
          dynamicHeaders = candidate;
          break;
        }
      }
      if (candidate) await editor.closeNarc(candidate.handle);
    } catch {
      dynamicHeaders = null;
    }
  }

  if (dynamicHeaders) {
    log("Detected dynamic header patch. Reading headers from NARC...");
    for (let i = 0; i < dynamicHeaders.fileCount; i += 1) {
      const { subfileBuffer } = await editor.getNarcSubfile(dynamicHeaders.handle, i);
      const headerBytes = new Uint8Array(subfileBuffer);
      if (headerBytes.length < 24) {
        log(`[warn] Header file ${i} too small (${headerBytes.length} bytes), skipping.`);
        continue;
      }
      const h = family === "Plat"
        ? parseMapHeaderPlatFromBytes(headerBytes)
        : parseMapHeaderHGSSFromBytes(headerBytes);
      mapHeadersCsv.push([i, h.scriptFileID, h.eventFileID, h.locationName, h.wildPokemon, h.weatherID].join(","));
    }
    await editor.closeNarc(dynamicHeaders.handle);
  } else {
    let mapnameLength = 0;
    try {
      const mapnameRes = await editor.readFileByPath("fielddata/maptable/mapname.bin");
      mapnameLength = new Uint8Array(mapnameRes.fileBuffer).length;
    } catch {
      log("[warn] Unable to read mapname.bin for header count; defaulting to 1024.");
      mapnameLength = 16 * 1024;
    }
    const headerCount = Math.floor(mapnameLength / 16);
    const headerTableOffset = family === "Plat" ? 0xE601C : layout?.headerTableOffset ?? 0xF6BE0;
    for (let i = 0; i < headerCount; i += 1) {
      const offset = headerTableOffset + i * 24;
      if (offset + 24 > arm9.length) {
        log(`[warn] ARM9 header table exceeds ARM9 size at header ${i}, stopping.`);
        break;
      }
      const h = family === "Plat"
        ? parseMapHeaderPlat(arm9, offset)
        : parseMapHeaderHGSS(arm9, offset);
      mapHeadersCsv.push([i, h.scriptFileID, h.eventFileID, h.locationName, h.wildPokemon, h.weatherID].join(","));
    }
  }

  log("Parsing trainers...");
  const trainerText = [];
  const formattedSets = {};
  const trainersWithNonZeroAbilitySlot = [];
  const trainerProps = [];
  for (let i = 0; i < trainerPropsNarc.fileCount; i += 1) {
    try {
      const { subfileBuffer } = await editor.getNarcSubfile(trainerPropsNarc.handle, i);
      trainerProps.push(readTrainerPropsEntry(new Uint8Array(subfileBuffer)));
    } catch (e) {
      log(`[warn] Trainer props ${i} parse failed; skipping trainer. ${e?.message || e}`);
      trainerProps.push(null);
    }
  }
  const trainerCount = trainerProps.length;
  const hasExpandedTrainerFlags = trainerProps.some((props) => props && (props.dataTypeFlags & ~0x03) !== 0);
  const hgEngineTrainerData = expandedHgssLearnsets || hasExpandedTrainerFlags;
  if (hgEngineTrainerData) {
    for (const props of trainerProps) {
      if (props) props.trainerClass = props.trainerClassWide;
    }
    log("Detected HG-Engine trainer data; using expanded trainer-party fields.");
  }

  const genderTableFromText = await loadTrainerClassGenderTable(family, log);
  const genderTableOffset = family === "Plat" ? 0xF0714 : layout?.genderTableOffset ?? 0xFFB90;
  const genderTableLength = family === "Plat" ? 105 : 128;
  const genderTableArm9 = arm9.subarray(genderTableOffset, genderTableOffset + genderTableLength);
  const trainerClassGenderCode = (id) => {
    if (layout?.genderTableOffset != null) return genderTableArm9[id] ?? 0;
    const fromText = genderTableFromText[id];
    if (fromText !== undefined) return fromText;
    return genderTableArm9[id] ?? 0;
  };

  const arm9Matches = (offset, bytes) => bytes.every((value, idx) => arm9[offset + idx] === value);
  const aiBackportEnabled = family === "Plat" && arm9Matches(0x793B8, [0xF0, 0xB5, 0x93, 0xB0]);
  const oldLheaTrainerBackport = aiBackportEnabled && arm9Matches(0x795A2, [0x1D, 0x1C, 0x0F, 0x23]);
  const trainerPidMode = oldLheaTrainerBackport
    ? "LHEA_OLD"
    : (family === "HGSS" || aiBackportEnabled ? "HGSS" : "DPPT");
  log(`[trainer-debug] family=${family} romId=${romId} aiBackportEnabled=${aiBackportEnabled} oldLheaTrainerBackport=${oldLheaTrainerBackport} trainerPidMode=${trainerPidMode}`);
  const trainerClassNameSeen = new Map();

  for (let i = 1; i < trainerPartyNarc.fileCount; i += 1) {
    const props = trainerProps[i];
    if (!props) continue;
    let party = [];
    try {
      const { subfileBuffer } = await editor.getNarcSubfile(trainerPartyNarc.handle, i);
      const r = new Reader(new Uint8Array(subfileBuffer));
      const max = Math.min(props.partyCount, 6);
      for (let p = 0; p < max; p += 1) {
        party.push(parseTrainerPartyMon(r, props, { expandedHgssLearnsets }));
      }
      if (r.off !== subfileBuffer.byteLength && subfileBuffer.byteLength > 0) {
        log(`[trainer-debug] Trainer ${i} party parsed ${r.off}/${subfileBuffer.byteLength} bytes.`);
      }
    } catch (e) {
      log(`[warn] Trainer ${i} party parse failed; skipping trainer. ${e?.message || e}`);
      continue;
    }

    const trainerClassName = trainerClasses[props.trainerClass] ?? `CLASS_${props.trainerClass}`;
    const trainerName = trainerNames[i] ?? `TRAINER_${i}`;
    const trainerClassKey = sanitizeFormattedSetTitleText(trainerClassName);
    const trainerNameKey = sanitizeFormattedSetTitleText(trainerName);
    const trainerDupKey = `${trainerClassKey}::${trainerNameKey}`;
    const trainerInstance = (trainerClassNameSeen.get(trainerDupKey) || 0) + 1;
    trainerClassNameSeen.set(trainerDupKey, trainerInstance);
    const trainerGenderCode = trainerClassGenderCode(props.trainerClass);
    const battleType = props.doubleBattle ? "Doubles" : "Singles";
    const speciesLevelSeen = new Map();
    const nonZeroAbilitySlotMons = [];
    let lastNonZeroAbilityOverride = 1;
    let pidMod = trainerGenderCode === 1 ? 0x78 : 0x88;
    const partyOut = party.map((mon, subIndex) => {
      const rawAbilityOverride = mon.genderAbilityFlags >> 4;
      const abilityOverride = resolveTrainerAbilityOverride(rawAbilityOverride, lastNonZeroAbilityOverride);
      if (rawAbilityOverride !== 0) lastNonZeroAbilityOverride = rawAbilityOverride;
      const baseGenderRatio = personalEntries[mon.pokeId]?.genderVec ?? 0;
      if (trainerPidMode !== "DPPT") {
        pidMod = deriveTrainerPidMod({
          currentPidMod: pidMod,
          speciesId: mon.pokeId,
          speciesGenderRatio: baseGenderRatio,
          rawOverride: mon.genderAbilityFlags,
          mode: trainerPidMode,
        });
      }
      const pid = dvGeneratePID({
        trainerId: i,
        trainerClass: props.trainerClass,
        speciesId: mon.pokeId,
        level: mon.level,
        difficulty: mon.difficulty,
        pidMod,
      });
      const nature = mon.natureId != null
        ? (NATURES[mon.natureId] || NATURES[0])
        : (NATURES[dvNatureFromPid(pid)] || NATURES[0]);
      const firstAbility = personalEntries[mon.pokeId]?.firstAbility ?? 0;
      const secondAbility = personalEntries[mon.pokeId]?.secondAbility ?? firstAbility;
      const pidTraits = trainerPidMode === "LHEA_OLD" || layout?.deriveTrainerTraitsFromPid ? getLheaOldTrainerTraits({
        pid, speciesGenderRatio: baseGenderRatio, firstAbility, secondAbility,
      }) : null;
      const setGender = pidTraits ? pidTraits.gender : deriveTrainerSetGenderCode({
        speciesGenderRatio: baseGenderRatio,
        trainerGenderCode,
      });
      let abilityIndex = firstAbility;
      if (mon.customAbility != null && mon.customAbility !== 0) {
        abilityIndex = mon.customAbility;
      } else if (pidTraits) {
        abilityIndex = pidTraits.ability;
      } else if (abilityOverride === 2) {
        abilityIndex = secondAbility;
      }
      const ability = abilityNames[abilityIndex] ?? `ABILITY_${abilityIndex}`;
      const item = mon.heldItem != null && mon.heldItem !== 0
        ? (itemNames[mon.heldItem] ?? `ITEM_${mon.heldItem}`)
        : "None";
      const fallbackIvs = Math.floor((mon.difficulty * 31) / 255);
      const ivs = mon.customIvs || {
        hp: fallbackIvs,
        at: fallbackIvs,
        df: fallbackIvs,
        sa: fallbackIvs,
        sd: fallbackIvs,
        sp: fallbackIvs,
      };
      let movesOut = [];
      if (mon.moves) {
        movesOut = mon.moves.map((m) => moveNames[m] ?? "None");
      } else {
        const learnset = learnsets[mon.pokeId] ?? [];
        movesOut = learnsetAtLevel(learnset, mon.level).map((m) => moveNames[m] ?? "None");
      }
      const speciesName = resolveTrainerFormName(mon.pokeId, mon.formId, pokemonNames);
      if (rawAbilityOverride !== 0) {
        nonZeroAbilitySlotMons.push({
          subIndex,
          species: speciesName,
          level: mon.level,
          abilitySlot: rawAbilityOverride,
          ability,
        });
      }
      const dupeKey = `${speciesName}::${mon.level}`;
      const seenCount = (speciesLevelSeen.get(dupeKey) || 0) + 1;
      speciesLevelSeen.set(dupeKey, seenCount);
      const dupeStars = Math.max(0, seenCount - 1);
      let setName = makeFormattedSetTitle({
        level: mon.level,
        stars: dupeStars,
        trainerClassName,
        trainerName,
        trainerInstance,
      });
      if (!formattedSets[speciesName]) formattedSets[speciesName] = {};
      if (Object.prototype.hasOwnProperty.call(formattedSets[speciesName], setName)) {
        let collisionStars = Math.max(0, seenCount - 1);
        do {
          collisionStars += 1;
          setName = makeFormattedSetTitle({
            level: mon.level,
            stars: collisionStars,
            trainerClassName,
            trainerName,
            trainerInstance,
          });
        } while (Object.prototype.hasOwnProperty.call(formattedSets[speciesName], setName));
        if (log) {
          log(`[warn] Resolved duplicate formatted set title for ${speciesName}: ${setName.trimEnd()}`);
        }
      }
      formattedSets[speciesName][setName] = {
        level: mon.level,
        tr_id: i,
        ai: props.ai,
        battle_type: battleType,
        reward_item: "",
        form: mon.formId ? String(mon.formId) : "",
        item,
        ivs,
        ...(mon.customEvs ? { evs: mon.customEvs } : {}),
        nature,
        moves: movesOut.map((move) => (move && move !== "None" ? move : "-")),
        sub_index: subIndex,
        ability,
        ...(setGender ? { gender: setGender } : {}),
        _trainerClassName: trainerClassName,
        _trainerName: trainerName,
        _dupeStars: dupeStars,
      };
      return {
        name: speciesName,
        gender: setGender || "random",
        item,
        ability,
        level: mon.level,
        nature,
        ivs,
        evs: mon.customEvs || null,
        moves: movesOut,
      };
    });

    const trainerItems = props.trainerItems.map((id) => (id ? (itemNames[id] ?? `ITEM_${id}`) : "None"));
    const trainerData = {
      index: i,
      trainerName,
      trainerClass: trainerClassName,
      trainerItems,
      party: partyOut,
    };
    trainerText.push(formatTrainerDoc(trainerData));
    if (nonZeroAbilitySlotMons.length) {
      trainersWithNonZeroAbilitySlot.push({
        trainerId: i,
        trainerClass: trainerClassName,
        trainerName,
        battleType,
        pokemon: nonZeroAbilitySlotMons,
      });
    }
  }

  await editor.closeNarc(trainerPropsNarc.handle);
  await editor.closeNarc(trainerPartyNarc.handle);

  log("Preparing scripts export...");
  const scriptDb = await loadScriptDatabase(family);
  const nameMaps = buildScriptNameMaps({ pokemonNames, itemNames, moveNames, trainerNames });
  const scriptCtx = {
    db: scriptDb,
    comparisonOperators: scriptDb.comparisonOperators,
    specialOverworlds: scriptDb.specialOverworlds,
    overworldDirections: scriptDb.overworldDirections,
    sounds: scriptDb.sounds,
    nameMaps,
    endCodes: new Set([0x2, 0x16, 0x1B]),
    family,
    version,
    romId,
  };

  const scriptsEntries = [];
  const scriptsTextMap = new Map();
  const scriptsParsedMap = new Map();
  try {
    const scriptsNarc = await editor.openNarcAtPath(paths.scripts);
    if (scriptsNarc.sizeMismatch || scriptsNarc.lenient) {
      log("[warn] Script NARC parsed leniently; some scripts may be truncated.");
    }
    for (let i = 0; i < scriptsNarc.fileCount; i += 1) {
      try {
        const { subfileBuffer } = await editor.getNarcSubfile(scriptsNarc.handle, i);
        if (scriptsNarc.lenient && subfileBuffer.byteLength === 0) {
          log(`[warn] Script file ${i} is empty (possible NARC truncation).`);
          continue;
        }
        const parsed = parseScriptFile(new Uint8Array(subfileBuffer), scriptCtx);
        if (parsed.isLevelScript) continue;
        if (!parsed.scripts.length) continue;
        scriptsParsedMap.set(i, parsed);
        const txt = buildScriptText(parsed, scriptCtx, i);
        scriptsTextMap.set(i, txt);
        scriptsEntries.push({
          path: `scripts/${String(i).padStart(4, "0")}.txt`,
          data: TEXT_ENCODER.encode(txt + "\n"),
        });
      } catch (e) {
        log(`[warn] Script file ${i} parse failed: ${e?.message || e}`);
      }
    }
    await editor.closeNarc(scriptsNarc.handle);
  } catch (e) {
    log(`[warn] Scripts export skipped: ${e?.message || e}`);
    scriptsEntries.push({
      path: "scripts/README.txt",
      data: TEXT_ENCODER.encode(`Scripts export skipped due to error: ${e?.message || e}\n`),
    });
  }

  const debugMapHeaders = parseCsvLines(mapHeadersCsv);
  const debugEventOverworlds = parseCsvLines(eventOverworldCsv);
  const debugHiddenItemEvents = parseCsvLines(hiddenItemEventsCsv);
  const debugGroupedEventOverworlds = groupEventOverworldsByEventFileID(debugEventOverworlds);
  const debugGroupedHiddenItemEvents = groupHiddenItemEventsByEventFileID(debugHiddenItemEvents);
  const itemLocations = buildItemLocationIndex(
    debugGroupedEventOverworlds,
    debugGroupedHiddenItemEvents,
    debugMapHeaders,
    itemNames,
    locationNames,
    scriptsTextMap,
    { commonScriptIds: family === "HGSS" ? [2033, 2009] : [2016, 2044] }
  );
  const itemScriptReferences = buildItemScriptReferenceDebugData({
    groupedEventOverworlds: debugGroupedEventOverworlds,
    mapHeaders: debugMapHeaders,
    locationNamesRaw: locationNames,
    scriptsParsedMap,
    scriptCtx,
    itemNamesRaw: itemNames,
  });
  const wildHeldItemReferences = buildWildHeldItemReferenceDebugData({
    encounters,
    mapHeaders: debugMapHeaders,
    locationNamesRaw: locationNames,
    itemNamesRaw: itemNames,
    pokemonNamesRaw: pokemonNames,
    personalEntries,
  });
  const miningTable = family === "Plat"
    ? buildPlatinumMiningTableDebugData(overlay23, itemNames)
    : null;

  return {
    romId,
    family,
    version,
    expandedHgssLearnsets,
    includes: buildRomSaveIncludes({
      personalEntries,
      pokemonNames,
      moveNames,
      itemNames,
      abilityNames,
    }),
    tutors: {
      moves: tutorMoves,
      compat: tutorCompat,
    },
    csv: {
      pokemonPersonal: pokemonPersonalCsv,
      learnsets: learnsetCsv,
      evolutions: evolutionCsv,
      moves: moveCsv,
      tmhm: tmhmCsv,
      eggMoves: eggMoveCsv,
      eventOverworlds: eventOverworldCsv,
      hiddenItemEvents: hiddenItemEventsCsv,
      mapHeaders: mapHeadersCsv,
    },
    encounters,
    trainerText,
    trainerCount,
    debug: {
      trainersWithNonZeroAbilitySlot,
      itemScriptReferences,
      itemLocations,
      wildHeldItemReferences,
      miningTable,
    },
    formattedSets,
    scriptsEntries,
    scriptsTextMap,
    texts: {
      pokemonNames,
      abilityNames,
      abilityDescriptions,
      moveNames,
      moveDescriptions,
      itemNames,
      itemDescriptions,
      trainerNames,
      trainerClasses,
      typeNames,
      locationNames,
    },
  };
}
