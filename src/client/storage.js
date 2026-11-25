// Safe Storage Wrapper (works seamlessly in regular browsers and sandboxed iframes)

const memoryStore = new Map();
const STORAGE_KEY = 'aeolus_save_v1';

const DEFAULT_SAVE = {
  playerName: 'Aeolus_01',
  totalScore: 0,
  clearedMissions: [],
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

export function loadProfile() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SAVE,
        ...parsed,
        loadout: { ...DEFAULT_SAVE.loadout, ...(parsed.loadout || {}) },
      };
    }
  } catch {
    if (memoryStore.has(STORAGE_KEY)) {
      return memoryStore.get(STORAGE_KEY);
    }
  }
  return { ...DEFAULT_SAVE, loadout: { ...DEFAULT_SAVE.loadout } };
}

export function saveProfile(profile) {
  const copy = {
    ...DEFAULT_SAVE,
    ...profile,
    loadout: { ...DEFAULT_SAVE.loadout, ...(profile.loadout || {}) },
  };
  memoryStore.set(STORAGE_KEY, copy);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
  } catch {
    // Sandboxed environment fallback uses memoryStore
  }
  return copy;
}
