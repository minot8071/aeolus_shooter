// Shared constants between Client and Authoritative Multiplayer Server

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const SNAPSHOT_INTERVAL_MS = 33; // 30Hz network state sync

export const TEAMS = {
  FFA: 0,
  ALPHA: 1,   // Player & Allied Squad (US / Coalition Olive & Tan)
  BRAVO: 2,   // Opposing Forces / Red Team in PvP
  MUTANT: 3,  // Bio-Mutant Swarm
};

export const GAME_MODES = {
  CAMPAIGN: 'campaign',
  PVP_TDM: 'pvp_tdm',
  PVP_FFA: 'pvp_ffa',
  COOP_WAVE: 'coop_wave',
};

export const DIFFICULTIES = {
  recruit: {
    id: 'recruit',
    name: '新兵',
    tierLabel: '簡單',
    fullLabel: '新兵 (簡單)',
    medal: 'bronze',
    medalLabel: '銅章',
    damageDealtMult: 1.2,
    damageTakenMult: 0.9,
    summary: '玩家傷害 +20% · 受到傷害 -10%',
    rankOrder: 1,
  },
  veteran: {
    id: 'veteran',
    name: '老鳥',
    tierLabel: '適中',
    fullLabel: '老鳥 (適中)',
    medal: 'silver',
    medalLabel: '銀章',
    damageDealtMult: 1.0,
    damageTakenMult: 1.0,
    summary: '標準傷害 100% · 標準受傷 100%',
    rankOrder: 2,
  },
  elite: {
    id: 'elite',
    name: '精銳',
    tierLabel: '困難',
    fullLabel: '精銳 (困難)',
    medal: 'gold',
    medalLabel: '金章',
    damageDealtMult: 0.9,
    damageTakenMult: 1.1,
    summary: '玩家傷害 -10% · 受到傷害 +10%',
    rankOrder: 3,
  },
};

export const DIFFICULTY_ORDER = ['recruit', 'veteran', 'elite'];

export const DEFAULT_DIFFICULTY = 'veteran';

export const PLAYER_SKINS = [
  'player_specops',
  'player_p2',
  'player_p3',
  'player_p4',
  'player_p5',
  'player_p6',
];

export const PLAYER_CALLSIGN_PREFIXES = [
  '狂風',
  '蒼鷹',
  '銀狼',
  '烈豹',
  '飛狐',
  '戰隼',
  '夜梟',
  '雷獅',
];

export function generateRandomPlayerName() {
  const prefix =
    PLAYER_CALLSIGN_PREFIXES[
      Math.floor(Math.random() * PLAYER_CALLSIGN_PREFIXES.length)
    ];
  const num = 10 + Math.floor(Math.random() * 90);
  return `${prefix}_${num}`;
}

export function normalizeDifficulty(diffId) {
  return DIFFICULTIES[diffId] ? diffId : DEFAULT_DIFFICULTY;
}

export function getDifficultyConfig(diffId) {
  return DIFFICULTIES[normalizeDifficulty(diffId)];
}

export const OBSTACLE_TYPES = {
  WALL: 'wall',                 // Solid building wall: blocks movement & bullets
  CRACKED_WALL: 'cracked_wall', // Breachable wall: destroyed by high explosives
  WINDOW: 'window',             // Glass/frame: blocks movement, bullets pass through
  SANDBAG: 'sandbag',           // Low tactical cover: destructible, reduces incoming hit chance slightly
  CRATE: 'crate',               // Wooden/ammo crate: destructible, can drop supplies
  VEHICLE: 'vehicle',           // Military truck / APC hull: solid cover
  WATER: 'water',               // Deep river water: blocks movement, bullets pass over
};

export const PICKUP_TYPES = {
  MEDKIT: 'medkit',
  ARMOR: 'armor',
  AMMO: 'ammo',
};

export const SHOP_ITEMS = {
  escort: {
    id: 'escort',
    name: '戰術護衛',
    cost: 600,
    maxPerSortie: 2,
  },
  heavyArmor: {
    id: 'heavyArmor',
    name: '重型戰術護甲',
    cost: 500,
    armorValue: 200,
  },
};

export const RANKS = [
  { minScore: 0, title: '新進隊員 (Recruit)', en: 'Recruit' },
  { minScore: 600, title: '一等特務 (Scout)', en: 'Scout' },
  { minScore: 1500, title: '戰術下士 (Corporal)', en: 'Corporal' },
  { minScore: 3000, title: '突擊中士 (Sergeant)', en: 'Sergeant' },
  { minScore: 5200, title: '特戰上士 (Staff Sgt)', en: 'Staff Sergeant' },
  { minScore: 8000, title: '先鋒少尉 (Lieutenant)', en: 'Lieutenant' },
  { minScore: 12000, title: '狂風上尉 (Captain)', en: 'Captain' },
  { minScore: 18000, title: '傳奇指揮官 (Commander)', en: 'Commander' },
];

export function getRankForScore(score) {
  let current = RANKS[0];
  for (const r of RANKS) {
    if (score >= r.minScore) current = r;
  }
  return current;
}
