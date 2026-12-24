// Safe Storage Wrapper (works seamlessly in regular browsers and sandboxed iframes)

import {
  DEFAULT_DIFFICULTY,
  DIFFICULTIES,
  generateRandomPlayerName,
  normalizeDifficulty,
} from '../shared/constants.js';

const memoryStore = new Map();
const STORAGE_KEY = 'aeolus_save_v1';

const DEFAULT_SAVE = {
  playerName: '',
  totalScore: 0,
  meritPoints: 0,
  escortStock: 0,
  armorStock: 0,
  equipEscorts: 0,
  equipHeavyArmor: false,
  cobraReady: false,
  lastMissionId: 'compound_breach',
  difficulty: DEFAULT_DIFFICULTY,
  clearedMissions: [],
  clearedDifficulties: {},
  allGunsUnlocked: true,
  enableAllies: false,
  goreFx: true,
  soundEnabled: true,
  loadout: {
    1: 'f2000',
    2: 'mp7',
    3: 'he_frag',
    4: 'rpg7',
  },
};

function sanitizeProfile(rawObj) {
  const merged = {
    ...DEFAULT_SAVE,
    ...rawObj,
    loadout: { ...DEFAULT_SAVE.loadout, ...(rawObj?.loadout || {}) },
  };
  if (rawObj && rawObj.meritPoints === undefined) {
    merged.meritPoints = Math.max(0, Math.floor(Number(rawObj.totalScore) || 0));
  }
  merged.totalScore = Math.max(0, Math.floor(Number(merged.totalScore) || 0));
  merged.meritPoints = Math.max(0, Math.floor(Number(merged.meritPoints) || 0));
  merged.escortStock = Math.max(0, Math.floor(Number(merged.escortStock) || 0));
  merged.armorStock = Math.max(0, Math.floor(Number(merged.armorStock) || 0));
  merged.equipEscorts = Math.max(
    0,
    Math.min(2, merged.escortStock, Math.floor(Number(merged.equipEscorts) || 0))
  );
  merged.equipHeavyArmor = Boolean(merged.equipHeavyArmor && merged.armorStock > 0);
  merged.cobraReady = Boolean(merged.cobraReady);
  const cleanName = String(merged.playerName ?? '')
    .replace(/[\r\n\t]/g, ' ')
    .trim()
    .slice(0, 16);
  merged.playerName =
    !cleanName || cleanName === 'Aeolus_01'
      ? generateRandomPlayerName()
      : cleanName;
  merged.difficulty = normalizeDifficulty(merged.difficulty);
  merged.clearedMissions = Array.isArray(merged.clearedMissions)
    ? [...merged.clearedMissions]
    : [];
  const cleanDiffs = {};
  if (rawObj?.clearedDifficulties && typeof rawObj.clearedDifficulties === 'object') {
    for (const [mId, dId] of Object.entries(rawObj.clearedDifficulties)) {
      if (DIFFICULTIES[dId]) {
        cleanDiffs[mId] = dId;
        if (!merged.clearedMissions.includes(mId)) {
          merged.clearedMissions.push(mId);
        }
      }
    }
  }
  merged.clearedDifficulties = cleanDiffs;
  return merged;
}

export function loadProfile() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return sanitizeProfile(JSON.parse(raw));
    }
  } catch {
    if (memoryStore.has(STORAGE_KEY)) {
      return sanitizeProfile(memoryStore.get(STORAGE_KEY));
    }
  }
  return saveProfile({});
}

export function saveProfile(profile) {
  const copy = sanitizeProfile(profile);
  memoryStore.set(STORAGE_KEY, copy);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
  } catch {
    // Sandboxed environment fallback uses memoryStore
  }
  return copy;
}
