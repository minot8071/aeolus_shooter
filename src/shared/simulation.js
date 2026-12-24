// Authoritative 2D Top-Down Combat Simulation Engine
// Zero DOM/Canvas dependencies: runs identically in Browser (LocalTransport) and Node.js (Multiplayer Server)

import {
  DEFAULT_DIFFICULTY,
  DT,
  GAME_MODES,
  OBSTACLE_TYPES,
  PICKUP_TYPES,
  PLAYER_SKINS,
  TEAMS,
  getDifficultyConfig,
  normalizeDifficulty,
} from './constants.js';
import {
  DEFAULT_LOADOUT,
  WEAPONS,
  computeFalloffMultiplier,
  createWeaponInstance,
} from './weapons.js';
import { MAPS } from './maps.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function distSq(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function getTankDamageMultiplier(cause) {
  switch (cause) {
    case 'explosion':
      return 1.25;
    case 'tesla':
      return 0.65;
    case 'sniper':
      return 0.22;
    case 'fire':
    case 'flame':
      return 0.2;
    case 'bullet':
      return 0.08;
    case 'melee':
      return 0.06;
    case 'pellet':
      return 0.05;
    default:
      return 0.15;
  }
}

/**
 * Segment (x1,y1)->(x2,y2) vs AABB (rx,ry,rw,rh) intersection t in [0,1], or null
 */
function segmentIntersectsRect(x1, y1, x2, y2, rx, ry, rw, rh) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let tmin = 0;
  let tmax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (x1 < rx || x1 > rx + rw) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (rx - x1) * inv;
    let t2 = (rx + rw - x1) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (y1 < ry || y1 > ry + rh) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (ry - y1) * inv;
    let t2 = (ry + rh - y1) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin;
}

/**
 * Segment (x1,y1)->(x2,y2) vs Circle (cx,cy,r) intersection t in [0,1], or null
 */
function segmentIntersectsCircle(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const fx = x1 - cx;
  const fy = y1 - cy;

  const a = dx * dx + dy * dy;
  if (a < 1e-8) {
    return fx * fx + fy * fy <= r * r ? 0 : null;
  }
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / (2 * a);
  const t2 = (-b + disc) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  if (t2 >= 0 && t2 <= 1 && c <= 0) return 0;
  return null;
}

const ARCHETYPES = {
  rifleman: {
    name: '步槍哨兵',
    hp: 85,
    armor: 15,
    speed: 134,
    radius: 16,
    weapon: 'g36',
    sight: 520,
    preferDist: 275,
    fireRateScale: 0.66,
    spreadAdd: 0.038,
    score: 100,
    skin: 'enemy_olive',
    team: TEAMS.BRAVO,
  },
  smg: {
    name: '突擊衝鋒兵',
    hp: 75,
    armor: 10,
    speed: 154,
    radius: 15,
    weapon: 'mp7',
    sight: 470,
    preferDist: 185,
    fireRateScale: 0.62,
    spreadAdd: 0.048,
    score: 110,
    skin: 'enemy_urban',
    team: TEAMS.BRAVO,
  },
  shotgun: {
    name: '破門霰彈兵',
    hp: 105,
    armor: 25,
    speed: 148,
    radius: 16,
    weapon: 'spas12',
    sight: 430,
    preferDist: 140,
    fireRateScale: 0.7,
    spreadAdd: 0.045,
    score: 130,
    skin: 'enemy_beret',
    team: TEAMS.BRAVO,
  },
  grenadier: {
    name: '戰術擲彈兵',
    hp: 95,
    armor: 25,
    speed: 126,
    radius: 16,
    weapon: 'g36',
    throwsNades: true,
    sight: 540,
    preferDist: 310,
    fireRateScale: 0.58,
    spreadAdd: 0.042,
    score: 150,
    skin: 'enemy_khaki',
    team: TEAMS.BRAVO,
  },
  sniper: {
    name: '精準狙擊手',
    hp: 75,
    armor: 0,
    speed: 118,
    radius: 15,
    weapon: 'svd',
    sight: 760,
    preferDist: 480,
    fireRateScale: 0.55,
    spreadAdd: 0.018,
    score: 160,
    skin: 'enemy_ghillie',
    team: TEAMS.BRAVO,
  },
  heavy: {
    name: '重裝機槍兵',
    hp: 175,
    armor: 85,
    speed: 104,
    radius: 19,
    weapon: 'm249',
    sight: 520,
    preferDist: 260,
    fireRateScale: 0.58,
    spreadAdd: 0.055,
    score: 220,
    skin: 'enemy_heavy',
    team: TEAMS.BRAVO,
  },
  tank: {
    name: '重甲戰車',
    hp: 520,
    armor: 180,
    speed: 60,
    radius: 44,
    weapon: 'tank_he',
    isTank: true,
    sight: 720,
    preferDist: 380,
    fireRateScale: 0.62,
    spreadAdd: 0.016,
    score: 500,
    skin: 'tank_olive',
    team: TEAMS.BRAVO,
  },
  guard_pistol: {
    name: '實驗室保安',
    hp: 52,
    armor: 0,
    speed: 122,
    radius: 15,
    weapon: 'dual_m9',
    sight: 460,
    preferDist: 210,
    fireRateScale: 0.3,
    spreadAdd: 0.085,
    score: 85,
    skin: 'enemy_urban',
    team: TEAMS.BRAVO,
  },
  mutant_runner: {
    name: '疾行殭屍',
    hp: 95,
    armor: 0,
    speed: 204,
    radius: 15,
    weapon: 'combat_blade',
    isMutant: true,
    sight: 520,
    preferDist: 32,
    fireRateScale: 0.88,
    spreadAdd: 0,
    score: 120,
    skin: 'mutant_red',
    team: TEAMS.MUTANT,
  },
  mutant_brute: {
    name: '巨型暴君殭屍',
    hp: 320,
    armor: 60,
    speed: 138,
    radius: 23,
    weapon: 'combat_blade',
    throwsAcid: true,
    isMutant: true,
    sight: 540,
    preferDist: 42,
    fireRateScale: 0.82,
    spreadAdd: 0,
    score: 320,
    skin: 'mutant_brute',
    team: TEAMS.MUTANT,
  },
};

export class GameWorld {
  constructor({
    mapId = 'compound_breach',
    mode = GAME_MODES.CAMPAIGN,
    difficulty = DEFAULT_DIFFICULTY,
    enableAllies = false,
    botCount = 5,
  } = {}) {
    this.mode = mode;
    this.difficulty = normalizeDifficulty(difficulty);
    this.enableAllies = enableAllies;
    this.botCount = botCount;
    this.nextId = 1;
    this.tick = 0;
    this.time = 0;
    this.events = [];
    this.killFeed = [];
    this.teamScores = {
      [TEAMS.ALPHA]: 0,
      [TEAMS.BRAVO]: 0,
    };
    this.wave = 1;
    this.waveTimer = 0;
    this.missionCompleted = false;
    this.missionFailed = false;
    this.sectorCleared = false;

    this.loadMap(mapId);
  }

  allocId(prefix = 'e') {
    return `${prefix}_${this.nextId++}`;
  }

  loadMap(mapId) {
    const template = MAPS[mapId] || MAPS.compound_breach;
    this.mapId = template.id;
    this.mapDef = template;
    this.width = template.width;
    this.height = template.height;

    // Deep-clone dynamic map elements so destructible cover resets cleanly per match
    this.obstacles = template.obstacles.map((o, idx) => ({
      ...o,
      id: `obs_${idx}`,
      destroyed: false,
    }));

    this.pickups = template.pickups.map((p, idx) => ({
      ...p,
      id: `pk_${idx}`,
      active: true,
      respawnTimer: 0,
    }));

    this.units = new Map();
    this.inputs = new Map();
    this.projectiles = [];
    this.grenades = [];
    this.hazardZones = [];
    this.events = [];
    this.missionCompleted = false;
    this.missionFailed = false;
    this.sectorCleared = false;
    this.wave = 1;
    this.waveTimer = 0;

    if (this.mode === GAME_MODES.CAMPAIGN) {
      // Spawn Campaign Enemies
      for (const e of template.enemies) {
        this.spawnAiUnit(e.archetype, e.x, e.y);
      }
      // Spawn Allied Green-Helmet Squadmates
      if (this.enableAllies && template.allySpawns) {
        for (const a of template.allySpawns) {
          this.spawnAllyUnit(a.name, a.x, a.y, a.weapon);
        }
      }
    } else if (this.mode === GAME_MODES.PVP_TDM || this.mode === GAME_MODES.PVP_FFA) {
      this.populateMultiplayerBots();
    } else if (this.mode === GAME_MODES.COOP_WAVE) {
      if (this.enableAllies) {
        this.spawnAllyUnit('Sgt. Woods', 260, 560, 'f2000');
        this.spawnAllyUnit('Cpl. Mason', 260, 720, 'm249');
      }
      this.spawnWave(1);
    }
  }

  populateMultiplayerBots() {
    const botNames = [
      'Ghost_TW',
      'Viper_07',
      'IronWolf',
      'ZeroCool',
      'Kestrel',
      'Raptor_X',
    ];
    const primaries = ['f2000', 'g36', 'spas12', 'm249', 'svd', 'tesla'];
    const secondaries = ['mp7', 'deagle', 'dual_m9', 'sawed_off'];

    for (let i = 0; i < this.botCount; i++) {
      const team =
        this.mode === GAME_MODES.PVP_FFA
          ? TEAMS.FFA
          : i % 2 === 0
            ? TEAMS.BRAVO
            : TEAMS.ALPHA;
      const spawn = this.pickSpawnPoint(team);
      const id = this.allocId('bot');
      const loadout = {
        1: primaries[i % primaries.length],
        2: secondaries[i % secondaries.length],
        3: 'he_frag',
        4: i % 3 === 0 ? 'rpg7' : 'm79',
      };
      const unit = this.createSoldierEntity({
        id,
        name: `[BOT] ${botNames[i % botNames.length]}`,
        x: spawn.x,
        y: spawn.y,
        team,
        loadout,
        isBotPlayer: true,
        isHuman: false,
        skin:
          team === TEAMS.ALPHA
            ? 'ally_green'
            : team === TEAMS.BRAVO
              ? 'enemy_urban'
              : 'specops_tan',
      });
      this.units.set(id, unit);
    }
  }

  spawnWave(waveNum) {
    const count = 6 + waveNum * 3;
    const pool =
      waveNum === 1
        ? ['rifleman', 'smg', 'shotgun']
        : waveNum === 2
          ? ['rifleman', 'smg', 'shotgun', 'grenadier', 'mutant_runner']
          : ['rifleman', 'heavy', 'grenadier', 'mutant_runner', 'mutant_brute', 'tank'];

    const bravoSpawns = this.mapDef.teamSpawns?.[TEAMS.BRAVO] || [
      { x: this.width - 220, y: 260 },
      { x: this.width - 220, y: this.height - 260 },
      { x: this.width - 220, y: this.height / 2 },
    ];

    for (let i = 0; i < count; i++) {
      const arch =
        i === count - 1 && waveNum >= 2
          ? 'tank'
          : pool[i % pool.length];
      const base = bravoSpawns[i % bravoSpawns.length];
      const jitterX = ((i * 53) % 140) - 70;
      const jitterY = ((i * 89) % 140) - 70;
      const pos = this.findFreePosition(
        clamp(base.x + jitterX, 90, this.width - 90),
        clamp(base.y + jitterY, 90, this.height - 90),
        arch === 'tank' ? 44 : 18
      );
      this.spawnAiUnit(arch, pos.x, pos.y);
    }
    this.emitEvent({ type: 'waveStart', wave: waveNum });
  }

  pickSpawnPoint(team) {
    const list =
      this.mapDef.teamSpawns?.[team] ||
      this.mapDef.teamSpawns?.[TEAMS.ALPHA] || [this.mapDef.playerSpawn];
    const chosen = list[Math.floor(Math.random() * list.length)] || {
      x: 240,
      y: 640,
    };
    return this.findFreePosition(chosen.x, chosen.y, 18);
  }

  findFreePosition(x, y, radius) {
    const pos = { x, y };
    this.resolveCircleObstacles(pos, radius);
    return pos;
  }

  createSoldierEntity({
    id,
    name,
    x,
    y,
    team,
    loadout = DEFAULT_LOADOUT,
    isHuman = false,
    isAlly = false,
    isBotPlayer = false,
    skin = 'player_specops',
    hp = 100,
    maxHp = 100,
    armor = 100,
    maxArmor = 100,
    speed = 218,
    radius = 16,
  }) {
    const weapons = {
      1: createWeaponInstance(loadout[1] || DEFAULT_LOADOUT[1]),
      2: createWeaponInstance(loadout[2] || DEFAULT_LOADOUT[2]),
      3: createWeaponInstance(loadout[3] || DEFAULT_LOADOUT[3]),
      4: createWeaponInstance(loadout[4] || DEFAULT_LOADOUT[4]),
    };

    return {
      id,
      name,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: 0,
      hullAngle: 0,
      radius,
      team,
      skin,
      isHuman,
      isAlly,
      isBotPlayer,
      isTank: false,
      isMutant: false,
      isCobraCar: false,
      alive: true,
      respawnTimer: 0,
      hp,
      maxHp,
      armor,
      maxArmor,
      baseSpeed: speed,
      activeSlot: 1,
      weapons,
      loadout: { ...loadout },
      kickback: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 0,
      dashDirY: 0,
      stunTimer: 0,
      burnTimer: 0,
      burnSourceId: null,
      kills: 0,
      deaths: 0,
      score: 0,
      shotsFired: 0,
      shotsHit: 0,
      lastAckTime: 0,
      aiState: {
        strafeDir: Math.random() < 0.5 ? 1 : -1,
        strafeTimer: 1 + Math.random() * 1.5,
        nadeCooldown: 4 + Math.random() * 4,
        burstTimer: 0,
        targetId: null,
        cachedSpotId: null,
        scanTicks: 0,
        homeX: x,
        homeY: y,
        patrolX: x,
        patrolY: y,
        patrolTimer: 1.5 + Math.random() * 2.5,
        watchAngle: Math.random() * Math.PI * 2,
        alertState: 'idle',
        alertTimer: 0,
        reactionTimer: 0,
        lastKnownX: x,
        lastKnownY: y,
        stuckTimer: 0,
        wasMoving: false,
        prevTickX: x,
        prevTickY: y,
        fireCadenceTimer: 0.8 + Math.random() * 0.8,
        firePause: false,
        badgeType: null,
        badgeTimer: 0,
        lungeWindup: 0,
        lungeTimer: 0,
        lungeRecover: 0,
        lungeCooldown: 1.5 + Math.random() * 1.5,
        lungeDirX: 0,
        lungeDirY: 0,
        lungeHitDone: false,
      },
    };
  }

  addPlayer({
    id = this.allocId('p'),
    name = '特戰隊員',
    team = TEAMS.ALPHA,
    loadout = DEFAULT_LOADOUT,
    startArmor = 100,
    skin = null,
  } = {}) {
    const spawn =
      this.mode === GAME_MODES.CAMPAIGN
        ? this.findFreePosition(
            this.mapDef.playerSpawn.x + (this.getHumanCount() * 38),
            this.mapDef.playerSpawn.y,
            16
          )
        : this.pickSpawnPoint(team);

    const initArmor = clamp(Math.round(Number(startArmor) || 100), 100, 200);
    const actualTeam = this.mode === GAME_MODES.PVP_FFA ? TEAMS.FFA : team;
    const resolvedSkin =
      actualTeam === TEAMS.BRAVO && this.mode === GAME_MODES.PVP_TDM
        ? 'enemy_urban'
        : skin || PLAYER_SKINS[this.getHumanCount() % PLAYER_SKINS.length];
    const player = this.createSoldierEntity({
      id,
      name,
      x: spawn.x,
      y: spawn.y,
      team: actualTeam,
      loadout,
      isHuman: true,
      skin: resolvedSkin,
      hp: 100,
      maxHp: 100,
      armor: initArmor,
      maxArmor: initArmor,
      speed: 224,
    });

    this.units.set(id, player);
    this.inputs.set(id, {
      moveX: 0,
      moveY: 0,
      aimX: spawn.x + 120,
      aimY: spawn.y,
      shooting: false,
      quickGrenade: false,
      reload: false,
      dash: false,
      selectSlot: 0,
      clientTime: 0,
      elapsedMs: 0,
    });
    return player;
  }

  removePlayer(id) {
    this.units.delete(id);
    this.inputs.delete(id);
  }

  getHumanCount() {
    let n = 0;
    for (const u of this.units.values()) {
      if (u.isHuman) n++;
    }
    return n;
  }

  spawnAllyUnit(name, x, y, weaponId = 'g36', opts = {}) {
    const id = this.allocId('ally');
    const pos = this.findFreePosition(x, y, 16);
    const hp = opts.hp ?? 125;
    const armor = opts.armor ?? 60;
    const unit = this.createSoldierEntity({
      id,
      name,
      x: pos.x,
      y: pos.y,
      team: TEAMS.ALPHA,
      loadout: { 1: weaponId, 2: 'mp7', 3: 'he_frag', 4: 'm79' },
      isAlly: true,
      skin: 'ally_green',
      hp,
      maxHp: hp,
      armor,
      maxArmor: Math.max(100, armor),
      speed: opts.speed ?? 190,
    });
    unit.ownerPlayerId = opts.ownerPlayerId || null;
    this.units.set(id, unit);
    return unit;
  }

  spawnPlayerEscorts(player, count = 0) {
    const n = clamp(Math.floor(Number(count) || 0), 0, 2);
    if (n <= 0 || !player) return [];
    const presets = [
      { name: '護衛 Alpha', weapon: 'f2000', hp: 150, armor: 80, speed: 205, dx: -34, dy: -26 },
      { name: '護衛 Bravo', weapon: 'm249', hp: 165, armor: 90, speed: 198, dx: -34, dy: 28 },
    ];
    const spawned = [];
    for (let i = 0; i < n; i++) {
      const p = presets[i];
      const sx = clamp(player.x + p.dx, 40, this.width - 40);
      const sy = clamp(player.y + p.dy, 40, this.height - 40);
      spawned.push(
        this.spawnAllyUnit(p.name, sx, sy, p.weapon, {
          hp: p.hp,
          armor: p.armor,
          speed: p.speed,
          ownerPlayerId: player.id,
        })
      );
    }
    return spawned;
  }

  spawnCobraCar(player) {
    if (!player) return null;
    const id = this.allocId('cobra');
    const sx = clamp(player.x + 36, 48, this.width - 48);
    const sy = clamp(player.y + 32, 48, this.height - 48);
    const pos = this.findFreePosition(sx, sy, 25);
    const unit = this.createSoldierEntity({
      id,
      name: '眼鏡蛇跑車',
      x: pos.x,
      y: pos.y,
      team: TEAMS.ALPHA,
      loadout: { 1: 'cobra_cannon', 2: 'cobra_cannon', 3: 'he_frag', 4: 'cobra_cannon' },
      isAlly: true,
      skin: 'cobra_car',
      hp: 460,
      maxHp: 460,
      armor: 220,
      maxArmor: 220,
      speed: 265,
      radius: 25,
    });
    unit.isCobraCar = true;
    unit.ownerPlayerId = player.id;
    unit.hullAngle = player.angle || 0;
    unit.angle = player.angle || 0;
    this.units.set(id, unit);
    return unit;
  }

  spawnAiUnit(archetypeKey, x, y) {
    const arch = ARCHETYPES[archetypeKey] || ARCHETYPES.rifleman;
    const id = this.allocId('ai');
    const pos = this.findFreePosition(x, y, arch.radius);
    const isCamp = this.mode === GAME_MODES.CAMPAIGN;
    const speedScale = isCamp ? this.mapDef.enemySpeedScale || 1 : 1;
    const hpScale = isCamp ? this.mapDef.enemyHpScale || 1 : 1;
    const scaledHp = Math.round(arch.hp * hpScale);
    const scaledArmor = arch.armor > 0 ? Math.round(arch.armor * Math.max(1, hpScale * 0.95)) : 0;
    const unit = this.createSoldierEntity({
      id,
      name: arch.name,
      x: pos.x,
      y: pos.y,
      team: arch.team,
      loadout: {
        1: arch.weapon,
        2: 'mp7',
        3: arch.throwsAcid ? 'thermite' : 'he_frag',
        4: 'rpg7',
      },
      isHuman: false,
      skin: arch.skin,
      hp: scaledHp,
      maxHp: scaledHp,
      armor: scaledArmor,
      maxArmor: Math.max(100, scaledArmor),
      speed: arch.speed * speedScale,
      radius: arch.radius,
    });
    const watchAngle = Math.atan2(
      (this.mapDef.playerSpawn?.y || this.height / 2) - pos.y,
      (this.mapDef.playerSpawn?.x || this.width / 2) - pos.x
    ) + (Math.random() - 0.5) * 1.4;
    unit.archetype = archetypeKey;
    unit.archConfig = arch;
    unit.isTank = Boolean(arch.isTank);
    unit.isMutant = Boolean(arch.isMutant);
    unit.hullAngle = watchAngle;
    unit.angle = watchAngle;
    unit.aiState.watchAngle = watchAngle;
    this.units.set(id, unit);
    return unit;
  }

  applyInput(playerId, cmd) {
    const prev = this.inputs.get(playerId);
    if (!prev) return;
    prev.moveX = clamp(Number(cmd.moveX) || 0, -1, 1);
    prev.moveY = clamp(Number(cmd.moveY) || 0, -1, 1);
    if (Number.isFinite(cmd.aimX)) prev.aimX = cmd.aimX;
    if (Number.isFinite(cmd.aimY)) prev.aimY = cmd.aimY;
    prev.shooting = Boolean(cmd.shooting);
    if (cmd.quickGrenade) prev.quickGrenade = true;
    if (cmd.reload) prev.reload = true;
    if (cmd.dash) prev.dash = true;
    if (cmd.selectSlot >= 1 && cmd.selectSlot <= 4) {
      prev.selectSlot = cmd.selectSlot;
    }
    if (Number.isFinite(cmd.clientTime) && cmd.clientTime > 0) {
      prev.clientTime = cmd.clientTime;
      prev.elapsedMs = 0;
    }
  }

  emitEvent(evt) {
    this.events.push(evt);
  }

  consumeEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  areHostile(u1, u2) {
    if (!u1 || !u2 || u1.id === u2.id) return false;
    if (u1.team === TEAMS.FFA || u2.team === TEAMS.FFA) return true;
    return u1.team !== u2.team;
  }

  hasLineOfSight(x1, y1, x2, y2) {
    for (const obs of this.obstacles) {
      if (obs.destroyed) continue;
      if (
        obs.type === OBSTACLE_TYPES.WALL ||
        obs.type === OBSTACLE_TYPES.CRACKED_WALL ||
        obs.type === OBSTACLE_TYPES.VEHICLE
      ) {
        if (
          segmentIntersectsRect(x1, y1, x2, y2, obs.x, obs.y, obs.w, obs.h) !==
          null
        ) {
          return false;
        }
      }
    }
    return true;
  }

  step(dt = DT) {
    this.tick++;
    this.time += dt;

    // 1. Update Pickups Respawn
    for (const pk of this.pickups) {
      if (!pk.active && pk.respawnSec) {
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) {
          pk.active = true;
        }
      }
    }

    // 2. Update Hazard Zones (Fire / Napalm)
    for (let i = this.hazardZones.length - 1; i >= 0; i--) {
      const hz = this.hazardZones[i];
      hz.life -= dt;
      hz.tickAccum = (hz.tickAccum || 0) + dt;
      if (hz.tickAccum >= 0.25) {
        hz.tickAccum -= 0.25;
        for (const u of this.units.values()) {
          if (!u.alive) continue;
          if (distSq(hz.x, hz.y, u.x, u.y) <= (hz.r + u.radius) ** 2) {
            this.damageUnit(u, hz.dps * 0.25, hz.ownerId, 'fire', hz.x, hz.y);
            u.burnTimer = Math.max(u.burnTimer, 1.2);
            u.burnSourceId = hz.ownerId;
          }
        }
      }
      if (hz.life <= 0) this.hazardZones.splice(i, 1);
    }

    // 3. Update All Units (Humans + AI)
    const allUnits = Array.from(this.units.values());
    for (const u of allUnits) {
      if (!u.alive) {
        this.updateDeadUnit(u, dt);
        continue;
      }
      this.updateStatusEffects(u, dt);
      this.updateWeaponsTimers(u, dt);

      if (u.isHuman) {
        this.updateHumanUnit(u, dt);
      } else {
        this.updateAiUnit(u, dt);
      }
    }

    // 4. Soft unit-vs-unit separation + Obstacle collision + Pickup collection
    this.resolveUnitSeparations(allUnits);
    for (const u of allUnits) {
      if (!u.alive) continue;
      this.resolveCircleObstacles(u, u.radius);
      u.x = clamp(u.x, u.radius + 8, this.width - u.radius - 8);
      u.y = clamp(u.y, u.radius + 8, this.height - u.radius - 8);
      this.checkPickups(u);
    }

    // 5. Update Projectiles & Thrown Grenades
    this.updateProjectiles(dt);
    this.updateGrenades(dt);

    // 6. Check Mission / Wave / Extraction Progression
    this.updateObjectives(dt);
  }

  updateDeadUnit(u, dt) {
    if (
      this.mode === GAME_MODES.CAMPAIGN &&
      u.isHuman &&
      !this.missionFailed &&
      !this.missionCompleted
    ) {
      let aliveMate = null;
      for (const m of this.units.values()) {
        if (m.isHuman && m.alive && m.id !== u.id) {
          aliveMate = m;
          break;
        }
      }
      if (aliveMate) {
        u.respawnTimer -= dt;
        if (u.respawnTimer <= 0) {
          const sp = this.findFreePosition(
            clamp(aliveMate.x - 28, 40, this.width - 40),
            clamp(aliveMate.y + 28, 40, this.height - 40),
            u.radius
          );
          u.x = sp.x;
          u.y = sp.y;
          u.hp = Math.round(u.maxHp * 0.75);
          u.armor = Math.round(u.maxArmor * 0.5);
          u.alive = true;
          u.stunTimer = 0;
          u.burnTimer = 0;
          u.kickback = 0;
          for (const slot of [1, 2, 3, 4]) {
            u.weapons[slot] = createWeaponInstance(u.loadout[slot]);
          }
          this.emitEvent({ type: 'respawn', id: u.id, x: u.x, y: u.y });
        }
      }
      return;
    }

    if (
      this.mode === GAME_MODES.PVP_TDM ||
      this.mode === GAME_MODES.PVP_FFA ||
      (this.mode === GAME_MODES.COOP_WAVE && u.isHuman)
    ) {
      u.respawnTimer -= dt;
      if (u.respawnTimer <= 0) {
        const sp = this.pickSpawnPoint(u.team);
        u.x = sp.x;
        u.y = sp.y;
        u.hp = u.maxHp;
        u.armor = 75;
        u.alive = true;
        u.stunTimer = 0;
        u.burnTimer = 0;
        u.kickback = 0;
        for (const slot of [1, 2, 3, 4]) {
          u.weapons[slot] = createWeaponInstance(u.loadout[slot]);
        }
        this.emitEvent({ type: 'respawn', id: u.id, x: u.x, y: u.y });
      }
    }
  }

  updateStatusEffects(u, dt) {
    if (u.stunTimer > 0) u.stunTimer = Math.max(0, u.stunTimer - dt);
    if (u.burnTimer > 0) {
      u.burnTimer = Math.max(0, u.burnTimer - dt);
      if (this.tick % 15 === 0) {
        this.damageUnit(u, 6, u.burnSourceId, 'fire', u.x, u.y);
      }
    }
    if (u.dashCooldown > 0) u.dashCooldown = Math.max(0, u.dashCooldown - dt);
    if (u.dashTimer > 0) u.dashTimer = Math.max(0, u.dashTimer - dt);
  }

  updateWeaponsTimers(u, dt) {
    const activeWep = u.weapons[u.activeSlot];
    const def = WEAPONS[activeWep.id];

    // Recover recoil kickback
    const recover = def?.kickbackRecover || 24;
    if (u.kickback > 0) {
      u.kickback = Math.max(0, u.kickback - recover * dt);
    }

    for (const slot of [1, 2, 3, 4]) {
      const w = u.weapons[slot];
      if (w.cooldown > 0) w.cooldown = Math.max(0, w.cooldown - dt);
    }

    if (activeWep.reloading) {
      activeWep.reloadTimer -= dt;
      if (activeWep.reloadTimer <= 0) {
        const needed = def.magSize - activeWep.mag;
        const transfer = u.isHuman || u.isBotPlayer
          ? Math.min(needed, activeWep.reserve)
          : needed; // AI infantry carry extra field ammo
        activeWep.mag += transfer;
        if (u.isHuman || u.isBotPlayer) {
          activeWep.reserve -= transfer;
        }
        activeWep.reloading = false;
        activeWep.reloadTimer = 0;
      }
    }
  }

  switchSlot(u, newSlot) {
    if (newSlot < 1 || newSlot > 4 || newSlot === u.activeSlot) return;
    const cur = u.weapons[u.activeSlot];
    if (cur.reloading) {
      cur.reloading = false;
      cur.reloadTimer = 0;
    }
    u.activeSlot = newSlot;
    this.emitEvent({ type: 'switchWeapon', unitId: u.id, slot: newSlot, weaponId: u.weapons[newSlot].id });
  }

  startReload(u) {
    const w = u.weapons[u.activeSlot];
    const def = WEAPONS[w.id];
    if (!def || def.slot === 3 || def.projectileType === 'melee') return;
    if (w.reloading || w.mag >= def.magSize) return;
    if ((u.isHuman || u.isBotPlayer) && w.reserve <= 0) return;

    w.reloading = true;
    w.reloadTimer = def.reloadTime;
    this.emitEvent({ type: 'reload', unitId: u.id, weaponId: w.id, duration: def.reloadTime, x: u.x, y: u.y });
  }

  updateHumanUnit(u, dt) {
    const inp = this.inputs.get(u.id);
    if (!inp) return;

    if (inp.selectSlot) {
      this.switchSlot(u, inp.selectSlot);
      inp.selectSlot = 0;
    }

    if (inp.reload) {
      this.startReload(u);
      inp.reload = false;
    }

    u.angle = Math.atan2(inp.aimY - u.y, inp.aimX - u.x);

    if (inp.clientTime > 0) {
      inp.elapsedMs = Math.min(250, (inp.elapsedMs || 0) + dt * 1000);
      u.lastAckTime = Math.round(inp.clientTime + inp.elapsedMs);
    }

    if (u.stunTimer > 0) {
      u.vx = 0;
      u.vy = 0;
      inp.quickGrenade = false;
      inp.dash = false;
      return;
    }

    // Tactical Dash (Space)
    if (inp.dash && u.dashCooldown <= 0) {
      inp.dash = false;
      let dx = inp.moveX;
      let dy = inp.moveY;
      const len = Math.hypot(dx, dy);
      if (len > 0.05) {
        dx /= len;
        dy /= len;
      } else {
        dx = Math.cos(u.angle);
        dy = Math.sin(u.angle);
      }
      u.dashDirX = dx;
      u.dashDirY = dy;
      u.dashTimer = 0.2;
      u.dashCooldown = 1.45;
      this.emitEvent({ type: 'dash', unitId: u.id, x: u.x, y: u.y, dx, dy });
    }
    inp.dash = false;

    const wepDef = WEAPONS[u.weapons[u.activeSlot].id];
    const speedMult = wepDef?.speedMult || 1;

    if (u.dashTimer > 0) {
      u.vx = u.dashDirX * u.baseSpeed * 2.55;
      u.vy = u.dashDirY * u.baseSpeed * 2.55;
    } else {
      let mx = inp.moveX;
      let my = inp.moveY;
      const mlen = Math.hypot(mx, my);
      if (mlen > 1) {
        mx /= mlen;
        my /= mlen;
      }
      u.vx = mx * u.baseSpeed * speedMult;
      u.vy = my * u.baseSpeed * speedMult;
      if (mlen > 0.1) {
        u.hullAngle = Math.atan2(my, mx);
      }
    }

    u.x += u.vx * dt;
    u.y += u.vy * dt;

    // Quick Grenade (Right-Click or G)
    if (inp.quickGrenade) {
      inp.quickGrenade = false;
      this.tryThrowGrenade(u, inp.aimX, inp.aimY);
    }

    // Primary Fire (Left-Click)
    if (inp.shooting) {
      if (u.activeSlot === 3) {
        this.tryThrowGrenade(u, inp.aimX, inp.aimY);
      } else {
        this.tryFireWeapon(u, inp.aimX, inp.aimY);
      }
    }
  }

  notifySound(x, y, directRadius, muffledRadius, sourceTeam) {
    if (this.mode !== GAME_MODES.CAMPAIGN) return;
    for (const cand of this.units.values()) {
      if (!cand.alive || cand.isHuman || cand.isAlly || cand.isBotPlayer) continue;
      if (sourceTeam !== undefined && sourceTeam !== TEAMS.FFA && cand.team === sourceTeam) {
        continue;
      }
      const d = dist(x, y, cand.x, cand.y);
      if (d > directRadius) continue;

      const hasLos = d <= directRadius && this.hasLineOfSight(x, y, cand.x, cand.y);
      if (hasLos) {
        if (cand.aiState.alertState !== 'combat') {
          cand.aiState.reactionTimer = this.mapDef.aiReactionDelay ?? 0.24;
          cand.aiState.badgeType = '!';
          cand.aiState.badgeTimer = 1.5;
        }
        cand.aiState.alertState = 'combat';
        cand.aiState.lastKnownX = x;
        cand.aiState.lastKnownY = y;
        cand.aiState.alertTimer = 5.5;
      } else if (d <= muffledRadius) {
        if (cand.aiState.alertState === 'idle') {
          cand.aiState.alertState = 'investigate';
          cand.aiState.lastKnownX = x;
          cand.aiState.lastKnownY = y;
          cand.aiState.alertTimer = 4.5;
          cand.aiState.badgeType = '?';
          cand.aiState.badgeTimer = 1.6;
        } else if (cand.aiState.alertState === 'investigate') {
          cand.aiState.lastKnownX = x;
          cand.aiState.lastKnownY = y;
          cand.aiState.alertTimer = Math.max(cand.aiState.alertTimer, 4.0);
        }
      }
    }
  }

  stepZombieLunge(u, spottedTarget, spottedDist, dt) {
    if (!u.isMutant) return false;
    const st = u.aiState;
    if (st.lungeCooldown > 0) st.lungeCooldown = Math.max(0, st.lungeCooldown - dt);

    if (st.lungeRecover > 0) {
      st.lungeRecover = Math.max(0, st.lungeRecover - dt);
      this.applyAiMovement(u, 0, 0, 0, dt);
      return true;
    }

    if (st.lungeWindup > 0) {
      st.lungeWindup = Math.max(0, st.lungeWindup - dt);
      if (st.lungeWindup > 0.16 && spottedTarget) {
        u.angle = Math.atan2(spottedTarget.y - u.y, spottedTarget.x - u.x);
      }
      this.applyAiMovement(u, 0, 0, 0, dt);
      if (st.lungeWindup <= 0) {
        st.lungeTimer = 0.24;
        st.lungeHitDone = false;
        st.lungeDirX = Math.cos(u.angle);
        st.lungeDirY = Math.sin(u.angle);
        this.emitEvent({ type: 'zombieLunge', unitId: u.id, x: u.x, y: u.y, angle: u.angle });
      }
      return true;
    }

    if (st.lungeTimer > 0) {
      st.lungeTimer = Math.max(0, st.lungeTimer - dt);
      this.applyAiMovement(u, st.lungeDirX, st.lungeDirY, 2.45, dt);
      if (!st.lungeHitDone) {
        for (const h of this.units.values()) {
          if (!h.alive || !this.areHostile(u, h)) continue;
          if (dist(u.x, u.y, h.x, h.y) <= u.radius + h.radius + 16) {
            if (h.dashTimer > 0) {
              this.emitEvent({ type: 'dodge', unitId: h.id, x: h.x, y: h.y });
              st.lungeHitDone = true;
              break;
            }
            const dmg = u.archetype === 'mutant_brute' ? 58 : 38;
            u.shotsHit++;
            this.damageUnit(h, dmg, u.id, 'melee', h.x, h.y);
            this.emitEvent({
              type: 'slash',
              unitId: u.id,
              isMutant: true,
              x: u.x,
              y: u.y,
              angle: u.angle,
              range: u.radius + 42,
            });
            st.lungeHitDone = true;
            st.lungeTimer = 0;
            st.lungeRecover = 0.28;
            break;
          }
        }
      }
      if (st.lungeTimer <= 0 && !st.lungeHitDone) {
        st.lungeRecover = 0.34;
      }
      return true;
    }

    const maxLungeDist = u.archetype === 'mutant_brute' ? 200 : 235;
    if (
      spottedTarget &&
      spottedTarget.alive &&
      st.reactionTimer <= 0 &&
      st.lungeCooldown <= 0 &&
      spottedDist >= 105 &&
      spottedDist <= maxLungeDist &&
      this.hasLineOfSight(u.x, u.y, spottedTarget.x, spottedTarget.y)
    ) {
      u.angle = Math.atan2(spottedTarget.y - u.y, spottedTarget.x - u.x);
      st.lungeWindup = 0.36;
      st.lungeCooldown = (u.archetype === 'mutant_brute' ? 4.4 : 3.2) + Math.random() * 1.4;
      st.badgeType = '⚡';
      st.badgeTimer = 0.6;
      this.emitEvent({ type: 'zombieTelegraph', unitId: u.id, x: u.x, y: u.y, angle: u.angle });
      this.applyAiMovement(u, 0, 0, 0, dt);
      return true;
    }

    return false;
  }

  updateAiUnit(u, dt) {
    if (u.aiState.badgeTimer > 0) {
      u.aiState.badgeTimer = Math.max(0, u.aiState.badgeTimer - dt);
    }

    if (u.stunTimer > 0) {
      u.vx = 0;
      u.vy = 0;
      u.aiState.wasMoving = false;
      return;
    }

    u.aiState.strafeTimer -= dt;
    if (u.aiState.strafeTimer <= 0) {
      u.aiState.strafeTimer = 0.9 + Math.random() * 1.6;
      u.aiState.strafeDir = Math.random() < 0.5 ? -1 : 1;
    }
    u.aiState.nadeCooldown -= dt;

    // 1. Arena Bots & Co-op Wave Enemies (active map pursuit + LOS combat)
    if (this.mode !== GAME_MODES.CAMPAIGN || u.isBotPlayer) {
      const sightRange = u.isBotPlayer ? 900 : u.isAlly ? (u.isCobraCar ? 720 : 620) : 700;
      let bestTarget = null;
      let bestScore = Infinity;

      for (const other of this.units.values()) {
        if (!other.alive || !this.areHostile(u, other)) continue;
        const d = dist(u.x, u.y, other.x, other.y);
        const los = d <= sightRange && this.hasLineOfSight(u.x, u.y, other.x, other.y);
        const score = los ? d : d * 2.2 + 350;
        if (score < bestScore) {
          bestScore = score;
          bestTarget = { unit: other, dist: d, los };
        }
      }

      let followLeader = null;
      if (u.isAlly) {
        const owner = u.ownerPlayerId ? this.units.get(u.ownerPlayerId) : null;
        if (owner && owner.alive && owner.team === u.team) {
          followLeader = owner;
        } else {
          for (const p of this.units.values()) {
            if (p.isHuman && p.alive && p.team === u.team) {
              followLeader = p;
              break;
            }
          }
        }
      }

      if (
        u.isMutant &&
        this.stepZombieLunge(u, bestTarget?.los ? bestTarget.unit : null, bestTarget?.dist ?? Infinity, dt)
      ) {
        return;
      }

      let moveX = 0;
      let moveY = 0;
      if (bestTarget) {
        const tgt = bestTarget.unit;
        const d = bestTarget.dist;
        const angleToTgt = Math.atan2(tgt.y - u.y, tgt.x - u.x);
        if (u.isTank) {
          const diff = normalizeAngle(angleToTgt - u.angle);
          u.angle += clamp(diff, -1.65 * dt, 1.65 * dt);
        } else {
          u.angle = angleToTgt;
        }
        const preferDist = u.isBotPlayer
          ? 240
          : u.isAlly
            ? (u.isCobraCar ? 260 : 220)
            : u.archConfig?.preferDist || 250;
        if (bestTarget.los) {
          let forward = 0;
          if (d > preferDist + 55) forward = 1;
          else if (d < preferDist - 45 && !u.isMutant) forward = -0.75;
          const strafeWeight = u.isTank ? 0.2 : u.isMutant ? 0.35 : 0.75;
          const perpAngle = angleToTgt + (Math.PI / 2) * u.aiState.strafeDir;
          moveX = Math.cos(angleToTgt) * forward + Math.cos(perpAngle) * strafeWeight;
          moveY = Math.sin(angleToTgt) * forward + Math.sin(perpAngle) * strafeWeight;
          if (
            (u.archConfig?.throwsNades || u.archConfig?.throwsAcid || u.isBotPlayer) &&
            u.aiState.nadeCooldown <= 0 &&
            d > 150 &&
            d < 460
          ) {
            u.aiState.nadeCooldown = 6.5 + Math.random() * 4;
            this.tryThrowGrenade(u, tgt.x, tgt.y);
          } else if (d <= sightRange) {
            const aimAligned =
              !u.isTank || Math.abs(normalizeAngle(angleToTgt - u.angle)) < 0.25;
            if (aimAligned) this.tryFireWeapon(u, tgt.x, tgt.y, true);
          }
        } else {
          const flankAngle = angleToTgt + 0.42 * u.aiState.strafeDir;
          moveX = Math.cos(flankAngle);
          moveY = Math.sin(flankAngle);
        }
      } else if (followLeader) {
        const dLeader = dist(u.x, u.y, followLeader.x, followLeader.y);
        if (dLeader > 135) {
          const ang = Math.atan2(followLeader.y - u.y, followLeader.x - u.x);
          moveX = Math.cos(ang);
          moveY = Math.sin(ang);
          u.angle = ang;
        }
      }

      if (followLeader && dist(u.x, u.y, followLeader.x, followLeader.y) > 420) {
        const ang = Math.atan2(followLeader.y - u.y, followLeader.x - u.x);
        moveX = Math.cos(ang);
        moveY = Math.sin(ang);
      }

      this.applyAiMovement(u, moveX, moveY, 1.0, dt);
      return;
    }

    // 2. Allied Squadmates in Campaign (engage visible hostiles within 500px, stay tethered to leader)
    if (u.isAlly) {
      let followLeader = null;
      const owner = u.ownerPlayerId ? this.units.get(u.ownerPlayerId) : null;
      if (owner && owner.alive && owner.team === u.team) {
        followLeader = owner;
      } else {
        for (const p of this.units.values()) {
          if (p.isHuman && p.alive && p.team === u.team) {
            followLeader = p;
            break;
          }
        }
      }

      let bestTarget = null;
      let bestDist = u.isCobraCar ? 680 : 500;
      for (const other of this.units.values()) {
        if (!other.alive || !this.areHostile(u, other)) continue;
        const d = dist(u.x, u.y, other.x, other.y);
        if (d <= bestDist && this.hasLineOfSight(u.x, u.y, other.x, other.y)) {
          bestDist = d;
          bestTarget = other;
        }
      }

      let moveX = 0;
      let moveY = 0;
      const dLeader = followLeader ? dist(u.x, u.y, followLeader.x, followLeader.y) : 0;
      const maxTether = u.isCobraCar ? 430 : 380;

      if (followLeader && dLeader > maxTether) {
        const ang = Math.atan2(followLeader.y - u.y, followLeader.x - u.x);
        moveX = Math.cos(ang);
        moveY = Math.sin(ang);
        u.angle = bestTarget ? Math.atan2(bestTarget.y - u.y, bestTarget.x - u.x) : ang;
        if (bestTarget) this.tryFireWeapon(u, bestTarget.x, bestTarget.y, true);
      } else if (bestTarget) {
        const angleToTgt = Math.atan2(bestTarget.y - u.y, bestTarget.x - u.x);
        u.angle = angleToTgt;
        let forward = 0;
        const farThresh = u.isCobraCar ? 310 : 265;
        const nearThresh = u.isCobraCar ? 175 : 175;
        if (bestDist > farThresh) forward = u.isCobraCar ? 0.85 : 0.75;
        else if (bestDist < nearThresh) forward = -0.65;
        const perpAngle = angleToTgt + (Math.PI / 2) * u.aiState.strafeDir;
        const strafeAmt = u.isCobraCar ? 0.85 : 0.7;
        moveX = Math.cos(angleToTgt) * forward + Math.cos(perpAngle) * strafeAmt;
        moveY = Math.sin(angleToTgt) * forward + Math.sin(perpAngle) * strafeAmt;
        this.tryFireWeapon(u, bestTarget.x, bestTarget.y, true);
      } else if (followLeader && dLeader > 125) {
        const ang = Math.atan2(followLeader.y - u.y, followLeader.x - u.x);
        moveX = Math.cos(ang);
        moveY = Math.sin(ang);
        u.angle = ang;
      }

      this.applyAiMovement(u, moveX, moveY, 1.0, dt);
      return;
    }

    // 3. Campaign Enemy NPCs: 3-State Tactical Perception ('idle' -> 'investigate' -> 'combat')
    const st = u.aiState;
    if (st.wasMoving) {
      const moved = dist(u.x, u.y, st.prevTickX, st.prevTickY);
      if (moved < 8 * dt) {
        st.stuckTimer += dt;
      } else {
        st.stuckTimer = 0;
      }
    } else {
      st.stuckTimer = 0;
    }
    st.prevTickX = u.x;
    st.prevTickY = u.y;

    const baseSight = u.archConfig?.sight || 520;
    const effectiveSight =
      st.alertState === 'idle' ? baseSight : Math.max(baseSight * 1.65, 860);

    let spottedTarget = null;
    let spottedDist = Infinity;

    if ((st.scanTicks || 0) <= 0) {
      st.scanTicks = 2;
      for (const other of this.units.values()) {
        if (!other.alive || !this.areHostile(u, other)) continue;
        const d = dist(u.x, u.y, other.x, other.y);
        if (d > effectiveSight) continue;
        if (!this.hasLineOfSight(u.x, u.y, other.x, other.y)) continue;

        const angTo = Math.atan2(other.y - u.y, other.x - u.x);
        const inCone = Math.abs(normalizeAngle(angTo - u.angle)) <= 1.4; // ~160 deg front vision cone
        const closeAwareness = d <= 195;
        if (st.alertState !== 'idle' || closeAwareness || inCone) {
          if (d < spottedDist) {
            spottedDist = d;
            spottedTarget = other;
          }
        }
      }
      st.cachedSpotId = spottedTarget ? spottedTarget.id : null;
    } else {
      st.scanTicks--;
      if (st.cachedSpotId) {
        const cached = this.units.get(st.cachedSpotId);
        if (cached && cached.alive && this.areHostile(u, cached)) {
          const d = dist(u.x, u.y, cached.x, cached.y);
          if (d <= effectiveSight) {
            spottedTarget = cached;
            spottedDist = d;
          }
        }
      }
    }

    let moveX = 0;
    let moveY = 0;
    let speedFactor = 1.0;

    if (spottedTarget) {
      if (st.alertState !== 'combat') {
        st.reactionTimer = this.mapDef.aiReactionDelay ?? 0.24;
        st.badgeType = '!';
        st.badgeTimer = 1.6;
      }
      st.alertState = 'combat';
      st.alertTimer = 5.5;
      st.lastKnownX = spottedTarget.x;
      st.lastKnownY = spottedTarget.y;
      st.reactionTimer = Math.max(0, st.reactionTimer - dt);
      st.stuckTimer = 0;

      if (u.isMutant && this.stepZombieLunge(u, spottedTarget, spottedDist, dt)) {
        return;
      }

      const angleToTgt = Math.atan2(spottedTarget.y - u.y, spottedTarget.x - u.x);
      if (u.isTank) {
        const diff = normalizeAngle(angleToTgt - u.angle);
        u.angle += clamp(diff, -1.55 * dt, 1.55 * dt);
      } else {
        const diff = normalizeAngle(angleToTgt - u.angle);
        u.angle += clamp(diff, -7.5 * dt, 7.5 * dt);
      }

      // Infantry fire in tactical bursts rather than relentless robotic streams
      if (!u.isMutant && !u.isTank) {
        st.fireCadenceTimer -= dt;
        if (st.fireCadenceTimer <= 0) {
          st.firePause = !st.firePause;
          st.fireCadenceTimer = st.firePause
            ? 0.28 + Math.random() * 0.2
            : 1.25 + Math.random() * 0.55;
        }
      } else {
        st.firePause = false;
      }

      const aiWepDef = WEAPONS[u.weapons[u.activeSlot].id];
      const wepMaxRange = u.isTank
        ? 950
        : u.isMutant
          ? u.radius + 38
          : aiWepDef?.range || 750;
      const outOfWepRange = spottedDist > wepMaxRange * 0.95;

      const preferDist = u.archConfig?.preferDist || 250;
      const closeMargin = u.isMutant ? 8 : 75;
      const isDefensive =
        u.archetype === 'sniper' ||
        u.archetype === 'heavy' ||
        u.archetype === 'grenadier';
      const distFromHome = dist(u.x, u.y, st.homeX, st.homeY);

      let forward = 0;
      if (outOfWepRange) {
        forward = 1.0;
        speedFactor = 1.08;
      } else if (spottedDist > preferDist + closeMargin) {
        forward = isDefensive && distFromHome > 460 ? 0 : u.isMutant ? 1.0 : 0.85;
      } else if (spottedDist < preferDist - 55 && !u.isMutant) {
        forward = -0.7;
      }

      if (forward === 0 && !u.isMutant) {
        speedFactor = 0.65;
      }

      const strafeWeight = u.isTank ? 0.2 : u.isMutant ? 0.35 : 0.65;
      const perpAngle = angleToTgt + (Math.PI / 2) * st.strafeDir;
      moveX = Math.cos(angleToTgt) * forward + Math.cos(perpAngle) * strafeWeight;
      moveY = Math.sin(angleToTgt) * forward + Math.sin(perpAngle) * strafeWeight;

      if (st.reactionTimer <= 0 && !st.firePause) {
        if (
          (u.archConfig?.throwsNades || u.archConfig?.throwsAcid) &&
          st.nadeCooldown <= 0 &&
          spottedDist > 160 &&
          spottedDist < 450
        ) {
          st.nadeCooldown = 6.8 + Math.random() * 4.0;
          this.tryThrowGrenade(u, spottedTarget.x, spottedTarget.y);
        } else if (spottedDist <= wepMaxRange * 0.96) {
          const aimAligned =
            !u.isTank || Math.abs(normalizeAngle(angleToTgt - u.angle)) < 0.25;
          if (aimAligned) {
            this.tryFireWeapon(u, spottedTarget.x, spottedTarget.y, true);
          }
        }
      }
    } else {
      if (u.isMutant && this.stepZombieLunge(u, null, Infinity, dt)) {
        return;
      }
      if (st.alertState === 'combat') {
        // Lost direct sight: freeze lastKnownX/Y and investigate rather than wallhacking
        st.alertState = 'investigate';
        st.alertTimer = Math.min(st.alertTimer, 4.5);
      }

      if (st.alertState === 'investigate') {
        st.alertTimer -= dt;
        if (st.alertTimer <= 0) {
          st.alertState = 'idle';
        } else {
          const angToLast = Math.atan2(st.lastKnownY - u.y, st.lastKnownX - u.x);
          const scanAng = angToLast + Math.sin(this.time * 2.2 + st.homeX) * 0.42;
          if (u.isTank) {
            const diff = normalizeAngle(scanAng - u.angle);
            u.angle += clamp(diff, -1.3 * dt, 1.3 * dt);
          } else {
            u.angle = scanAng;
          }

          const isHoldPost =
            u.archetype === 'sniper' || u.archetype === 'heavy' || u.isTank;
          const distLastToHome = dist(st.homeX, st.homeY, st.lastKnownX, st.lastKnownY);
          const distToLast = dist(u.x, u.y, st.lastKnownX, st.lastKnownY);

          if (!isHoldPost && distLastToHome <= 440 && distToLast > 42 && st.stuckTimer < 0.6) {
            moveX = Math.cos(angToLast);
            moveY = Math.sin(angToLast);
            speedFactor = 0.62;
          }
        }
      }

      if (st.alertState === 'idle') {
        st.patrolTimer -= dt;
        if (st.patrolTimer <= 0) {
          st.patrolTimer = 2.8 + Math.random() * 1.7;
          const pAng = Math.random() * Math.PI * 2;
          const pDist = 18 + Math.random() * 32;
          const candX = clamp(st.homeX + Math.cos(pAng) * pDist, 60, this.width - 60);
          const candY = clamp(st.homeY + Math.sin(pAng) * pDist, 60, this.height - 60);
          if (this.hasLineOfSight(st.homeX, st.homeY, candX, candY)) {
            st.patrolX = candX;
            st.patrolY = candY;
          } else {
            st.patrolX = st.homeX;
            st.patrolY = st.homeY;
          }
          st.watchAngle = normalizeAngle(st.watchAngle + (Math.random() - 0.5) * 1.6);
        }

        const dPatrol = dist(u.x, u.y, st.patrolX, st.patrolY);
        if (dPatrol > 12 && st.stuckTimer < 0.5 && !u.isTank) {
          const ang = Math.atan2(st.patrolY - u.y, st.patrolX - u.x);
          moveX = Math.cos(ang);
          moveY = Math.sin(ang);
          speedFactor = 0.35;
          const diff = normalizeAngle(ang - u.angle);
          u.angle += clamp(diff, -2.5 * dt, 2.5 * dt);
        } else {
          const targetWatch =
            st.watchAngle + Math.sin(this.time * 0.9 + st.homeX * 0.01) * 0.28;
          const diff = normalizeAngle(targetWatch - u.angle);
          u.angle += clamp(diff, -1.4 * dt, 1.4 * dt);
        }
      }
    }

    this.applyAiMovement(u, moveX, moveY, speedFactor, dt);
  }

  applyAiMovement(u, moveX, moveY, speedFactor, dt) {
    const mlen = Math.hypot(moveX, moveY);
    if (mlen > 0.05) {
      moveX /= mlen;
      moveY /= mlen;
      const spd = u.baseSpeed * speedFactor;
      if (u.isTank) {
        const targetHull = Math.atan2(moveY, moveX);
        const hDiff = normalizeAngle(targetHull - u.hullAngle);
        u.hullAngle += clamp(hDiff, -1.1 * dt, 1.1 * dt);
        u.vx = Math.cos(u.hullAngle) * spd;
        u.vy = Math.sin(u.hullAngle) * spd;
      } else if (u.isCobraCar) {
        const targetHull = Math.atan2(moveY, moveX);
        const hDiff = normalizeAngle(targetHull - u.hullAngle);
        u.hullAngle += clamp(hDiff, -5.5 * dt, 5.5 * dt);
        u.vx = moveX * spd;
        u.vy = moveY * spd;
      } else {
        u.hullAngle = Math.atan2(moveY, moveX);
        u.vx = moveX * spd;
        u.vy = moveY * spd;
      }
      u.x += u.vx * dt;
      u.y += u.vy * dt;
      u.aiState.wasMoving = true;
    } else {
      u.vx = 0;
      u.vy = 0;
      u.aiState.wasMoving = false;
    }
  }

  isSolidForGrenade(obs) {
    return (
      !obs.destroyed &&
      (obs.type === OBSTACLE_TYPES.WALL ||
        obs.type === OBSTACLE_TYPES.CRACKED_WALL ||
        obs.type === OBSTACLE_TYPES.VEHICLE)
    );
  }

  moveGrenadeWithBounce(g, dt) {
    const steps = 2;
    const subDt = dt / steps;
    const r = 5;

    for (let s = 0; s < steps; s++) {
      if (g.elapsed >= g.flightTime) {
        const drag = Math.max(0, 1 - 10 * subDt);
        g.vx *= drag;
        g.vy *= drag;
      }

      g.x += g.vx * subDt;
      for (const obs of this.obstacles) {
        if (!this.isSolidForGrenade(obs)) continue;
        const cx = clamp(g.x, obs.x, obs.x + obs.w);
        const cy = clamp(g.y, obs.y, obs.y + obs.h);
        if (distSq(g.x, g.y, cx, cy) < r * r) {
          g.x = g.vx >= 0 ? obs.x - r - 0.5 : obs.x + obs.w + r + 0.5;
          g.vx = -g.vx * 0.48;
          g.vy *= 0.8;
        }
      }

      g.y += g.vy * subDt;
      for (const obs of this.obstacles) {
        if (!this.isSolidForGrenade(obs)) continue;
        const cx = clamp(g.x, obs.x, obs.x + obs.w);
        const cy = clamp(g.y, obs.y, obs.y + obs.h);
        if (distSq(g.x, g.y, cx, cy) < r * r) {
          g.y = g.vy >= 0 ? obs.y - r - 0.5 : obs.y + obs.h + r + 0.5;
          g.vy = -g.vy * 0.48;
          g.vx *= 0.8;
        }
      }

      if (g.x < 12) {
        g.x = 12;
        g.vx = Math.abs(g.vx) * 0.5;
      } else if (g.x > this.width - 12) {
        g.x = this.width - 12;
        g.vx = -Math.abs(g.vx) * 0.5;
      }
      if (g.y < 12) {
        g.y = 12;
        g.vy = Math.abs(g.vy) * 0.5;
      } else if (g.y > this.height - 12) {
        g.y = this.height - 12;
        g.vy = -Math.abs(g.vy) * 0.5;
      }
    }
  }

  tryThrowGrenade(u, targetX, targetY) {
    const nadeWep = u.weapons[3];
    const def = WEAPONS[nadeWep.id];
    if (!def || nadeWep.cooldown > 0 || nadeWep.mag <= 0) return false;

    nadeWep.mag -= 1;
    nadeWep.cooldown = 60 / def.rpm;

    const dx = targetX - u.x;
    const dy = targetY - u.y;
    const d = Math.hypot(dx, dy);
    const clampedDist = Math.min(Math.max(60, d), def.throwRange || 480);
    const angle = Math.atan2(dy, dx);
    const destX = clamp(u.x + Math.cos(angle) * clampedDist, 24, this.width - 24);
    const destY = clamp(u.y + Math.sin(angle) * clampedDist, 24, this.height - 24);
    const flightTime = clamp(0.32 + clampedDist / 820, 0.35, 0.78);

    this.grenades.push({
      id: this.allocId('gr'),
      ownerId: u.id,
      team: u.team,
      weaponId: def.id,
      x: u.x,
      y: u.y,
      vx: (destX - u.x) / flightTime,
      vy: (destY - u.y) / flightTime,
      elapsed: 0,
      flightTime,
      fuse: Math.max(def.fuseTime, flightTime + 0.2),
      heightZ: 0,
    });

    this.emitEvent({
      type: 'throwGrenade',
      unitId: u.id,
      weaponId: def.id,
      x: u.x,
      y: u.y,
    });
    return true;
  }

  tryFireWeapon(u, aimX, aimY, isAi = false) {
    const w = u.weapons[u.activeSlot];
    const def = WEAPONS[w.id];
    if (!def || w.reloading || w.cooldown > 0) return false;

    if (w.mag <= 0) {
      this.startReload(u);
      return false;
    }

    if (def.projectileType !== 'melee') {
      w.mag -= 1;
    }

    const campRateBoost =
      isAi && !u.isAlly && !u.isBotPlayer && this.mode === GAME_MODES.CAMPAIGN
        ? this.mapDef.enemyFireRateScale || 1
        : 1;
    const rateScale = (isAi && u.archConfig ? u.archConfig.fireRateScale : 1) * campRateBoost;
    w.cooldown = 60 / (def.rpm * rateScale);
    u.shotsFired++;

    const baseAngle = u.isTank
      ? u.angle
      : Math.atan2(aimY - u.y, aimX - u.x);

    // Melee Blade Slash + Bullet Deflection!
    if (def.projectileType === 'melee') {
      this.performMeleeSlash(u, def, baseAngle);
      if (w.mag <= 0) this.startReload(u);
      return true;
    }

    const muzzleDist = u.isTank ? 52 : 22;
    const muzzleX = u.x + Math.cos(baseAngle) * muzzleDist;
    const muzzleY = u.y + Math.sin(baseAngle) * muzzleDist;

    const aiExtraSpread = isAi && u.archConfig ? u.archConfig.spreadAdd : 0;
    const totalSpread =
      def.spread + aiExtraSpread + (u.kickback / 100) * 0.14;

    const isTankHe = def.projectileType === 'tank_he';
    const pellets = def.pellets || 1;
    const baseDmg = isTankHe ? def.damage : u.isTank ? 78 : def.damage;
    const falloffStart = isTankHe ? 960 : u.isTank ? 900 : (def.falloffStart ?? def.range ?? 900);
    const aimDist = dist(muzzleX, muzzleY, aimX, aimY);
    const maxDist = isTankHe
      ? clamp(aimDist + 26, 115, def.range || 960)
      : u.isTank
        ? 950
        : (def.range || 950);
    const minDamageMult = isTankHe || u.isTank ? 1.0 : (def.minDamageMult ?? 1.0);
    const falloffPower = def.falloffPower ?? 1.0;

    for (let i = 0; i < pellets; i++) {
      const jitter = (Math.random() - 0.5) * 2 * totalSpread;
      const ang = baseAngle + jitter;
      const speed =
        def.projectileSpeed * (pellets > 1 ? 0.92 + Math.random() * 0.16 : 1);

      this.projectiles.push({
        id: this.allocId('b'),
        ownerId: u.id,
        team: u.team,
        weaponId: def.id,
        type: def.projectileType,
        x: muzzleX,
        y: muzzleY,
        prevX: u.x,
        prevY: u.y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        angle: ang,
        damage: baseDmg,
        baseDamage: baseDmg,
        falloffStart,
        minDamageMult,
        falloffPower,
        pierceDecay: 1.0,
        blastRadius: isTankHe ? def.blastRadius || 104 : u.isTank ? 104 : def.blastRadius || 0,
        proximityRadius: isTankHe ? def.proximityRadius || 62 : 0,
        armDist: isTankHe ? 68 : 0,
        pierceLeft: def.pierce || 0,
        hitIds: new Set(),
        maxDist,
        traveled: 0,
        color: def.color,
      });
    }

    u.kickback = Math.min(def.kickbackMax || 25, u.kickback + (def.kickbackAdd || 2));
    this.notifySound(u.x, u.y, 580, 145, u.team);

    this.emitEvent({
      type: 'shot',
      unitId: u.id,
      weaponId: def.id,
      isTank: u.isTank,
      x: muzzleX,
      y: muzzleY,
      angle: baseAngle,
    });

    if (w.mag <= 0) {
      this.startReload(u);
    }
    return true;
  }

  performMeleeSlash(u, def, angle) {
    const slashRange = u.isMutant ? u.radius + 38 : def.range;
    // Deflect hostile projectiles in front arc for non-mutant blade wielders!
    if (!u.isMutant) {
      for (const p of this.projectiles) {
        if (p.team === u.team && u.team !== TEAMS.FFA) continue;
        if (p.ownerId === u.id) continue;
        const d = dist(u.x, u.y, p.x, p.y);
        if (d <= slashRange + 15) {
          p.ownerId = u.id;
          p.team = u.team;
          p.vx = Math.cos(angle) * 1100;
          p.vy = Math.sin(angle) * 1100;
          p.angle = angle;
        }
      }
    }

    for (const target of this.units.values()) {
      if (!target.alive || !this.areHostile(u, target)) continue;
      const d = dist(u.x, u.y, target.x, target.y);
      if (d <= slashRange + target.radius) {
        const angTo = Math.atan2(target.y - u.y, target.x - u.x);
        if (Math.abs(normalizeAngle(angTo - angle)) <= 1.25) {
          if (target.dashTimer > 0) {
            this.emitEvent({ type: 'dodge', unitId: target.id, x: target.x, y: target.y });
            continue;
          }
          const dmg = u.archConfig?.isMutant
            ? u.archetype === 'mutant_brute'
              ? 46
              : 28
            : def.damage;
          u.shotsHit++;
          this.damageUnit(target, dmg, u.id, 'melee', target.x, target.y);
        }
      }
    }

    this.emitEvent({
      type: 'slash',
      unitId: u.id,
      isMutant: u.isMutant,
      x: u.x,
      y: u.y,
      angle,
      range: slashRange,
    });
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.prevX = p.x;
      p.prevY = p.y;
      let stepX = p.vx * dt;
      let stepY = p.vy * dt;
      let stepLen = Math.hypot(stepX, stepY);
      const prevTraveled = p.traveled;
      const remaining = Math.max(0, p.maxDist - prevTraveled);
      if (stepLen > remaining && stepLen > 1e-6) {
        const ratio = remaining / stepLen;
        stepX *= ratio;
        stepY *= ratio;
        stepLen = remaining;
      }
      p.x += stepX;
      p.y += stepY;
      p.traveled = prevTraveled + stepLen;

      // Find earliest obstacle intersection along segment
      let bestObsT = 2;
      let hitObs = null;
      for (const obs of this.obstacles) {
        if (obs.destroyed) continue;
        if (obs.type === OBSTACLE_TYPES.WINDOW || obs.type === OBSTACLE_TYPES.WATER) {
          continue; // Bullets & rockets fly through windows and over river water!
        }
        const t = segmentIntersectsRect(
          p.prevX,
          p.prevY,
          p.x,
          p.y,
          obs.x,
          obs.y,
          obs.w,
          obs.h
        );
        if (t !== null && t < bestObsT) {
          bestObsT = t;
          hitObs = obs;
        }
      }

      // Check unit intersections before obstacle hit
      let hitUnit = null;
      let bestUnitT = bestObsT;
      const owner = this.units.get(p.ownerId);

      for (const u of this.units.values()) {
        if (!u.alive || u.id === p.ownerId || p.hitIds.has(u.id)) continue;
        if (owner ? !this.areHostile(owner, u) : u.team === p.team && p.team !== TEAMS.FFA) {
          continue;
        }
        // Dashing soldiers evade regular bullets & pellets with a tactical roll
        if (u.dashTimer > 0 && (p.type === 'bullet' || p.type === 'pellet')) {
          this.emitEvent({ type: 'dodge', unitId: u.id, x: u.x, y: u.y });
          continue;
        }

        const t = segmentIntersectsCircle(
          p.prevX,
          p.prevY,
          p.x,
          p.y,
          u.x,
          u.y,
          u.radius + (p.type === 'flame' ? 10 : 2)
        );
        if (t !== null && t < bestUnitT) {
          bestUnitT = t;
          hitUnit = u;
        }
      }

      const isExplosiveProj = p.type === 'rocket' || p.type === 'tank_he';
      const blastKind = p.type === 'tank_he' ? 'he_airburst' : 'he';

      if (hitUnit) {
        const hx = p.prevX + (p.x - p.prevX) * bestUnitT;
        const hy = p.prevY + (p.y - p.prevY) * bestUnitT;
        const hitDist = prevTraveled + stepLen * bestUnitT;
        const falloffMult = computeFalloffMultiplier(
          {
            falloffStart: p.falloffStart,
            range: p.maxDist,
            minDamageMult: p.minDamageMult,
            falloffPower: p.falloffPower,
          },
          hitDist
        );
        const effectiveDamage = p.baseDamage * falloffMult * (p.pierceDecay ?? 1);

        p.hitIds.add(hitUnit.id);
        if (owner) owner.shotsHit++;

        if (isExplosiveProj) {
          this.triggerExplosion({
            x: hx,
            y: hy,
            radius: p.blastRadius || 155,
            damage: effectiveDamage,
            ownerId: p.ownerId,
            kind: blastKind,
            weaponId: p.weaponId,
          });
          this.projectiles.splice(i, 1);
          continue;
        }

        if (p.type === 'tesla') {
          this.triggerTeslaChain(p, hitUnit, hx, hy, effectiveDamage, falloffMult);
          this.projectiles.splice(i, 1);
          continue;
        }

        if (p.type === 'flame') {
          hitUnit.burnTimer = Math.max(hitUnit.burnTimer, 2.2);
          hitUnit.burnSourceId = p.ownerId;
        }

        this.damageUnit(hitUnit, effectiveDamage, p.ownerId, p.type, hx, hy, falloffMult);

        if (p.pierceLeft > 0) {
          p.pierceLeft -= 1;
          p.pierceDecay = (p.pierceDecay ?? 1) * 0.8;
        } else {
          this.projectiles.splice(i, 1);
          continue;
        }
      } else if (hitObs) {
        const hx = p.prevX + (p.x - p.prevX) * bestObsT;
        const hy = p.prevY + (p.y - p.prevY) * bestObsT;
        const hitDist = prevTraveled + stepLen * bestObsT;
        const falloffMult = computeFalloffMultiplier(
          {
            falloffStart: p.falloffStart,
            range: p.maxDist,
            minDamageMult: p.minDamageMult,
            falloffPower: p.falloffPower,
          },
          hitDist
        );
        const effectiveDamage = p.baseDamage * falloffMult * (p.pierceDecay ?? 1);

        if (isExplosiveProj) {
          const spd = Math.hypot(p.vx, p.vy) || 1;
          this.triggerExplosion({
            x: hx - (p.vx / spd) * 5,
            y: hy - (p.vy / spd) * 5,
            radius: p.blastRadius || 155,
            damage: effectiveDamage,
            ownerId: p.ownerId,
            kind: blastKind,
            weaponId: p.weaponId,
          });
        } else {
          this.damageObstacle(
            hitObs,
            effectiveDamage * (p.type === 'sniper' ? 1.2 : 0.55),
            hx,
            hy
          );
          this.emitEvent({ type: 'wallHit', x: hx, y: hy, projType: p.type });
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      // In-flight Tank HE-VT Anti-Infantry Proximity Fuse
      if (p.type === 'tank_he' && p.traveled >= (p.armDist || 68)) {
        const proxR = p.proximityRadius || 62;
        let proxTriggered = false;
        for (const u of this.units.values()) {
          if (!u.alive || u.id === p.ownerId) continue;
          if (owner ? !this.areHostile(owner, u) : u.team === p.team && p.team !== TEAMS.FFA) {
            continue;
          }
          const d = dist(p.x, p.y, u.x, u.y);
          if (d > proxR) continue;
          if (!this.hasLineOfSight(p.x, p.y, u.x, u.y)) continue;
          const dot = (u.x - p.x) * p.vx + (u.y - p.y) * p.vy;
          if (d <= 38 || dot <= 0) {
            proxTriggered = true;
            break;
          }
        }
        if (proxTriggered) {
          this.triggerExplosion({
            x: p.x,
            y: p.y,
            radius: p.blastRadius || 104,
            damage: p.baseDamage,
            ownerId: p.ownerId,
            kind: 'he_airburst',
            weaponId: p.weaponId,
          });
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      if (
        p.traveled >= p.maxDist ||
        p.x < 0 ||
        p.x > this.width ||
        p.y < 0 ||
        p.y > this.height
      ) {
        if (isExplosiveProj) {
          this.triggerExplosion({
            x: clamp(p.x, 10, this.width - 10),
            y: clamp(p.y, 10, this.height - 10),
            radius: p.blastRadius || 140,
            damage: p.baseDamage,
            ownerId: p.ownerId,
            kind: blastKind,
            weaponId: p.weaponId,
          });
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  triggerTeslaChain(proj, primaryUnit, hx, hy, impactDamage = proj.baseDamage, falloffMult = 1) {
    const def = WEAPONS[proj.weaponId] || WEAPONS.tesla;
    const owner = this.units.get(proj.ownerId);
    this.damageUnit(primaryUnit, impactDamage, proj.ownerId, 'tesla', hx, hy, falloffMult);
    primaryUnit.stunTimer = Math.max(primaryUnit.stunTimer, 0.35);

    const visited = new Set([primaryUnit.id]);
    const arcs = [{ x1: hx, y1: hy, x2: primaryUnit.x, y2: primaryUnit.y }];
    let cur = primaryUnit;

    for (let step = 0; step < (def.chainCount || 3); step++) {
      let nextUnit = null;
      let nextDist = def.chainRange || 165;
      for (const cand of this.units.values()) {
        if (!cand.alive || visited.has(cand.id)) continue;
        if (owner ? !this.areHostile(owner, cand) : cand.team === proj.team) continue;
        const d = dist(cur.x, cur.y, cand.x, cand.y);
        if (d <= nextDist) {
          nextDist = d;
          nextUnit = cand;
        }
      }
      if (!nextUnit) break;
      visited.add(nextUnit.id);
      arcs.push({ x1: cur.x, y1: cur.y, x2: nextUnit.x, y2: nextUnit.y });
      this.damageUnit(
        nextUnit,
        impactDamage * Math.pow(0.76, step + 1),
        proj.ownerId,
        'tesla',
        nextUnit.x,
        nextUnit.y,
        falloffMult
      );
      nextUnit.stunTimer = Math.max(nextUnit.stunTimer, 0.3);
      cur = nextUnit;
    }

    this.emitEvent({ type: 'lightning', x: hx, y: hy, arcs });
  }

  updateGrenades(dt) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.elapsed += dt;
      g.fuse -= dt;

      this.moveGrenadeWithBounce(g, dt);
      const t = clamp(g.elapsed / g.flightTime, 0, 1);
      g.heightZ = g.elapsed < g.flightTime ? Math.sin(t * Math.PI) * 52 : 0;

      if (g.fuse <= 0) {
        const def = WEAPONS[g.weaponId] || WEAPONS.he_frag;
        if (def.projectileType === 'grenade_fire') {
          this.triggerExplosion({
            x: g.x,
            y: g.y,
            radius: def.blastRadius,
            damage: def.damage,
            ownerId: g.ownerId,
            kind: 'fire',
          });
          this.hazardZones.push({
            id: this.allocId('hz'),
            x: g.x,
            y: g.y,
            r: def.blastRadius * 0.85,
            life: def.burnDuration || 4.5,
            dps: def.burnDps || 42,
            ownerId: g.ownerId,
          });
        } else if (def.projectileType === 'grenade_emp') {
          this.triggerExplosion({
            x: g.x,
            y: g.y,
            radius: def.blastRadius,
            damage: def.damage,
            ownerId: g.ownerId,
            kind: 'emp',
            stunSec: def.stunDuration || 3.0,
          });
        } else if (def.projectileType === 'grenade_cluster') {
          this.triggerExplosion({
            x: g.x,
            y: g.y,
            radius: def.blastRadius,
            damage: def.damage,
            ownerId: g.ownerId,
            kind: 'he',
          });
          if (!g.isSubBomb) {
            const count = def.subBombs || 4;
            for (let k = 0; k < count; k++) {
              const ang = (Math.PI * 2 * k) / count + 0.4;
              const subDist = 85;
              const subFlight = 0.35;
              this.grenades.push({
                id: this.allocId('gr'),
                ownerId: g.ownerId,
                team: g.team,
                weaponId: 'he_frag',
                isSubBomb: true,
                customDamage: def.subDamage || 72,
                customRadius: def.subRadius || 92,
                x: g.x,
                y: g.y,
                vx: Math.cos(ang) * (subDist / subFlight),
                vy: Math.sin(ang) * (subDist / subFlight),
                elapsed: 0,
                flightTime: subFlight,
                fuse: 0.42,
                heightZ: 10,
              });
            }
          }
        } else {
          this.triggerExplosion({
            x: g.x,
            y: g.y,
            radius: g.customRadius || def.blastRadius || 150,
            damage: g.customDamage || def.damage || 160,
            ownerId: g.ownerId,
            kind: 'he',
          });
        }
        this.grenades.splice(i, 1);
      }
    }
  }

  triggerExplosion({ x, y, radius, damage, ownerId, kind = 'he', stunSec = 0, weaponId = null }) {
    const owner = this.units.get(ownerId);

    // Damage destructible obstacles (Cracked Walls, Sandbags, Crates)
    for (const obs of this.obstacles) {
      if (obs.destroyed || !obs.hp) continue;
      const cx = clamp(x, obs.x, obs.x + obs.w);
      const cy = clamp(y, obs.y, obs.y + obs.h);
      const d = dist(x, y, cx, cy);
      if (d <= radius) {
        const mult = kind === 'he' ? 2.2 : kind === 'he_airburst' ? 1.6 : 0.9;
        this.damageObstacle(obs, damage * mult * (1 - d / (radius * 1.25)), cx, cy);
      }
    }

    // Damage units in blast radius (shielded by intact solid walls; explosives hurt self & allies too!)
    for (const u of this.units.values()) {
      if (!u.alive) continue;
      if (weaponId === 'cobra_cannon' && owner && !this.areHostile(owner, u)) continue;

      const d = dist(x, y, u.x, u.y);
      if (d <= radius + u.radius) {
        let wallBlocked = false;
        for (const obs of this.obstacles) {
          if (obs.destroyed) continue;
          if (obs.type === OBSTACLE_TYPES.WALL || obs.type === OBSTACLE_TYPES.CRACKED_WALL) {
            if (segmentIntersectsRect(x, y, u.x, u.y, obs.x, obs.y, obs.w, obs.h) !== null) {
              wallBlocked = true;
              break;
            }
          }
        }
        if (wallBlocked) continue;

        const falloff = clamp(1 - d / (radius + u.radius + 25), 0.25, 1);
        let dealt = damage * falloff;
        if (u.id === ownerId) {
          dealt *= 0.55;
        } else if (owner && !this.areHostile(owner, u)) {
          dealt *= 0.65;
        }
        if (u.dashTimer > 0) {
          dealt *= 0.4;
          this.emitEvent({ type: 'dodge', unitId: u.id, x: u.x, y: u.y });
        }
        if (kind === 'emp') {
          u.armor = Math.max(0, u.armor - 65 * falloff);
          if (u.id !== ownerId) {
            u.stunTimer = Math.max(u.stunTimer, stunSec);
          }
        }
        this.damageUnit(u, dealt, ownerId, 'explosion', u.x, u.y);
      }
    }

    this.emitEvent({ type: 'explosion', x, y, radius, kind, isMiniBlast: radius <= 75 });
    this.notifySound(x, y, 460, 250, owner?.team);
  }

  damageObstacle(obs, dmg, hx, hy) {
    if (!obs.hp || obs.destroyed) return;
    obs.hp -= dmg;
    if (obs.hp <= 0) {
      obs.hp = 0;
      obs.destroyed = true;
      this.emitEvent({
        type: 'obstacleDestroyed',
        obsType: obs.type,
        x: obs.x + obs.w / 2,
        y: obs.y + obs.h / 2,
        w: obs.w,
        h: obs.h,
      });
      // Destroyed supply crates have a 55% chance to drop Medkit or Ammo!
      if (obs.type === OBSTACLE_TYPES.CRATE && Math.random() < 0.55) {
        this.pickups.push({
          id: this.allocId('pk'),
          x: obs.x + obs.w / 2,
          y: obs.y + obs.h / 2,
          type: Math.random() < 0.5 ? PICKUP_TYPES.MEDKIT : PICKUP_TYPES.AMMO,
          active: true,
          respawnTimer: 0,
        });
      }
    } else {
      void hx;
      void hy;
    }
  }

  damageUnit(u, rawDamage, attackerId, cause, hx, hy, falloffMult = 1) {
    if (!u.alive || rawDamage <= 0) return;

    let adjustedRaw = rawDamage;
    if (this.mode === GAME_MODES.CAMPAIGN || this.mode === GAME_MODES.COOP_WAVE) {
      const diffCfg = getDifficultyConfig(this.difficulty);
      const attacker = attackerId ? this.units.get(attackerId) : null;
      if (attacker && attacker.isHuman && this.areHostile(attacker, u)) {
        adjustedRaw *= diffCfg.damageDealtMult;
      }
      if (u.isHuman) {
        adjustedRaw *= diffCfg.damageTakenMult;
      }
    }

    let effectiveRaw = adjustedRaw;
    let ricochet = false;
    if (u.isTank) {
      const armorMult = getTankDamageMultiplier(cause);
      effectiveRaw = Math.max(1, adjustedRaw * armorMult);
      ricochet = armorMult <= 0.25;
    } else if (u.isCobraCar && (cause === 'bullet' || cause === 'pellet')) {
      effectiveRaw = Math.max(1, adjustedRaw * 0.5);
    }

    let remaining = effectiveRaw;
    // Armor absorbs 65% of incoming kinetic/blast damage!
    if (u.armor > 0 && cause !== 'fire') {
      const absorb = Math.min(u.armor, remaining * 0.65);
      u.armor -= absorb;
      remaining -= absorb;
    }

    u.hp -= remaining;
    this.emitEvent({
      type: 'hit',
      targetId: u.id,
      attackerId,
      cause,
      isTank: u.isTank,
      isMutant: u.isMutant,
      isCobraCar: Boolean(u.isCobraCar),
      ricochet,
      x: hx ?? u.x,
      y: hy ?? u.y,
      damage: Math.max(1, Math.round(effectiveRaw)),
      falloffMult: Math.round(falloffMult * 100) / 100,
    });

    // Alert attacked Campaign enemy + nearby LOS squadmates
    if (
      this.mode === GAME_MODES.CAMPAIGN &&
      u.hp > 0 &&
      !u.isHuman &&
      !u.isAlly &&
      !u.isBotPlayer
    ) {
      const attacker = attackerId ? this.units.get(attackerId) : null;
      const alertX = attacker ? attacker.x : (hx ?? u.x);
      const alertY = attacker ? attacker.y : (hy ?? u.y);
      u.aiState.alertState = 'combat';
      u.aiState.alertTimer = 6.0;
      u.aiState.lastKnownX = alertX;
      u.aiState.lastKnownY = alertY;
      u.aiState.badgeType = '!';
      u.aiState.badgeTimer = 1.5;

      for (const mate of this.units.values()) {
        if (
          !mate.alive ||
          mate.id === u.id ||
          mate.isHuman ||
          mate.isAlly ||
          mate.isBotPlayer ||
          mate.team !== u.team
        ) {
          continue;
        }
        if (
          mate.aiState.alertState !== 'combat' &&
          dist(u.x, u.y, mate.x, mate.y) <= 280 &&
          this.hasLineOfSight(u.x, u.y, mate.x, mate.y)
        ) {
          mate.aiState.alertState = 'combat';
          mate.aiState.lastKnownX = alertX;
          mate.aiState.lastKnownY = alertY;
          mate.aiState.alertTimer = 6.0;
          mate.aiState.reactionTimer = 0.2;
          mate.aiState.badgeType = '!';
          mate.aiState.badgeTimer = 1.5;
        }
      }
    }

    if (u.hp <= 0) {
      u.hp = 0;
      u.alive = false;
      u.deaths++;
      u.respawnTimer = this.mode === GAME_MODES.CAMPAIGN ? 5.5 : 3.0;

      const attacker = attackerId ? this.units.get(attackerId) : null;
      if (attacker && attacker.id !== u.id && this.areHostile(attacker, u)) {
        attacker.kills++;
        const pts = u.archConfig?.score || 150;
        attacker.score += pts;
        if (attacker.team === TEAMS.ALPHA || attacker.team === TEAMS.BRAVO) {
          this.teamScores[attacker.team] =
            (this.teamScores[attacker.team] || 0) + 1;
        }
      }

      if (u.isTank) {
        // Destroyed tank creates a giant secondary blast + leaves armored wreckage!
        this.emitEvent({
          type: 'explosion',
          x: u.x,
          y: u.y,
          radius: 145,
          kind: 'tank_wreck',
          hullAngle: u.hullAngle,
        });
      }

      const feedEntry = {
        killer: attacker ? attacker.name : '戰場環境',
        victim: u.name,
        cause,
        time: this.time,
      };
      this.killFeed.unshift(feedEntry);
      if (this.killFeed.length > 5) this.killFeed.pop();

      this.emitEvent({
        type: 'kill',
        targetId: u.id,
        attackerId,
        cause,
        isTank: u.isTank,
        isMutant: u.isMutant,
        isCobraCar: Boolean(u.isCobraCar),
        skin: u.skin,
        x: u.x,
        y: u.y,
        angle: u.angle,
      });

      // Zombie Infection: humans/soldiers killed by Zombies turn into fresh Zombies!
      if (attacker && attacker.isMutant && !u.isMutant && !u.isHuman && !u.isTank && !u.isCobraCar) {
        const infected = this.spawnAiUnit('mutant_runner', u.x, u.y);
        infected.name = '感染殭屍';
        infected.stunTimer = 0.35;
        infected.aiState.alertState = 'combat';
        infected.aiState.alertTimer = 6.0;
        infected.aiState.badgeType = '☣';
        infected.aiState.badgeTimer = 2.0;

        this.killFeed.unshift({
          killer: '☣ 屍毒感染',
          victim: `${u.name} 變成了殭屍！`,
          cause: 'infection',
          time: this.time,
        });
        if (this.killFeed.length > 5) this.killFeed.pop();

        this.emitEvent({
          type: 'zombieInfect',
          x: u.x,
          y: u.y,
          victimName: u.name,
        });
      }
    }
  }

  checkPickups(u) {
    // Let Human players & Bot PvP fighters collect pickups (AI campaign grunts leave them for player!)
    if (!u.isHuman && !u.isBotPlayer && !u.isAlly) return;
    if (u.isAlly && u.hp > 65) return; // Allies only grab emergency medkits when low HP

    for (const pk of this.pickups) {
      if (!pk.active) continue;
      if (distSq(u.x, u.y, pk.x, pk.y) <= (u.radius + 22) ** 2) {
        let consumed = false;
        if (pk.type === PICKUP_TYPES.MEDKIT && u.hp < u.maxHp) {
          u.hp = Math.min(u.maxHp, u.hp + 45);
          consumed = true;
        } else if (pk.type === PICKUP_TYPES.ARMOR && u.armor < u.maxArmor) {
          u.armor = Math.min(u.maxArmor, u.armor + 55);
          consumed = true;
        } else if (pk.type === PICKUP_TYPES.AMMO && !u.isAlly) {
          for (const slot of [1, 2, 4]) {
            const w = u.weapons[slot];
            const def = WEAPONS[w.id];
            if (def && def.reserveAmmo > 0) {
              w.reserve = Math.min(def.reserveAmmo * 1.5, w.reserve + def.magSize * 3);
            }
          }
          const g = u.weapons[3];
          const gDef = WEAPONS[g.id];
          if (gDef) g.mag = Math.min(gDef.magSize + 2, g.mag + 3);
          consumed = true;
        }

        if (consumed) {
          pk.active = false;
          if (pk.respawnSec) pk.respawnTimer = pk.respawnSec;
          this.emitEvent({
            type: 'pickup',
            unitId: u.id,
            pickupType: pk.type,
            x: pk.x,
            y: pk.y,
          });
        }
      }
    }
  }

  resolveUnitSeparations(units) {
    for (let i = 0; i < units.length; i++) {
      const a = units[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < units.length; j++) {
        const b = units[j];
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minDist = a.radius + b.radius - 2;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.0001 && d2 < minDist * minDist) {
          const d = Math.sqrt(d2);
          const overlap = (minDist - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          if (!a.isTank) {
            a.x -= nx * overlap;
            a.y -= ny * overlap;
          }
          if (!b.isTank) {
            b.x += nx * overlap;
            b.y += ny * overlap;
          }
        }
      }
    }
  }

  resolveCircleObstacles(pos, radius) {
    for (let pass = 0; pass < 2; pass++) {
      for (const obs of this.obstacles) {
        if (obs.destroyed) continue;
        const cx = clamp(pos.x, obs.x, obs.x + obs.w);
        const cy = clamp(pos.y, obs.y, obs.y + obs.h);
        const dx = pos.x - cx;
        const dy = pos.y - cy;
        const d2 = dx * dx + dy * dy;

        if (d2 < radius * radius) {
          if (d2 > 1e-6) {
            const d = Math.sqrt(d2);
            const push = radius - d;
            pos.x += (dx / d) * push;
            pos.y += (dy / d) * push;
          } else {
            // Center inside AABB: push out via nearest edge
            const left = pos.x - obs.x;
            const right = obs.x + obs.w - pos.x;
            const top = pos.y - obs.y;
            const bottom = obs.y + obs.h - pos.y;
            const m = Math.min(left, right, top, bottom);
            if (m === left) pos.x = obs.x - radius;
            else if (m === right) pos.x = obs.x + obs.w + radius;
            else if (m === top) pos.y = obs.y - radius;
            else pos.y = obs.y + obs.h + radius;
          }
        }
      }
    }
  }

  updateObjectives(dt) {
    if (this.mode === GAME_MODES.CAMPAIGN) {
      let enemiesLeft = 0;
      let humansAlive = 0;
      let humansTotal = 0;

      for (const u of this.units.values()) {
        if (u.isHuman) {
          humansTotal++;
          if (u.alive) humansAlive++;
        } else if (u.alive && u.team !== TEAMS.ALPHA) {
          enemiesLeft++;
        }
      }

      if (humansTotal > 0 && humansAlive === 0 && !this.missionFailed) {
        this.missionFailed = true;
        this.emitEvent({ type: 'missionFailed' });
      }

      if (enemiesLeft === 0 && !this.sectorCleared) {
        this.sectorCleared = true;
        this.emitEvent({ type: 'sectorCleared' });
      }

      // Complete mission when player enters [THIS WAY] extraction zone (or after 9s auto-extract option)
      if (this.sectorCleared && !this.missionCompleted && this.mapDef.extractionZone) {
        const ez = this.mapDef.extractionZone;
        for (const u of this.units.values()) {
          if (u.isHuman && u.alive && dist(u.x, u.y, ez.x, ez.y) <= ez.r + u.radius) {
            this.missionCompleted = true;
            this.emitEvent({ type: 'missionCompleted', mapId: this.mapId });
            break;
          }
        }
      }
    } else if (this.mode === GAME_MODES.COOP_WAVE) {
      let hostiles = 0;
      for (const u of this.units.values()) {
        if (u.alive && u.team !== TEAMS.ALPHA) hostiles++;
      }
      if (hostiles === 0) {
        this.waveTimer += dt;
        if (this.waveTimer >= 3.2) {
          this.waveTimer = 0;
          this.wave += 1;
          this.spawnWave(this.wave);
        }
      }
    }
  }

  getEnemyRemainingCount() {
    let n = 0;
    for (const u of this.units.values()) {
      if (u.alive && u.team !== TEAMS.ALPHA) n++;
    }
    return n;
  }

  /**
   * Compact JSON-serializable state snapshot for 30Hz multiplayer WebSocket broadcast
   */
  getSnapshot() {
    const units = [];
    for (const u of this.units.values()) {
      if (!u.alive && !u.isHuman && !u.isBotPlayer && !u.isAlly) continue;
      const activeWep = u.weapons[u.activeSlot];
      const def = WEAPONS[activeWep.id];
      const unitSnap = {
        id: u.id,
        name: u.name,
        x: Math.round(u.x * 10) / 10,
        y: Math.round(u.y * 10) / 10,
        vx: Math.round(u.vx),
        vy: Math.round(u.vy),
        angle: Math.round(u.angle * 1000) / 1000,
        hullAngle: Math.round(u.hullAngle * 1000) / 1000,
        radius: u.radius,
        team: u.team,
        skin: u.skin,
        isHuman: u.isHuman,
        isAlly: u.isAlly,
        isBotPlayer: u.isBotPlayer,
        isTank: u.isTank,
        isMutant: u.isMutant,
        isCobraCar: Boolean(u.isCobraCar),
        alive: u.alive,
        hp: Math.ceil(u.hp),
        maxHp: u.maxHp,
        armor: Math.ceil(u.armor),
        maxArmor: u.maxArmor,
        activeSlot: u.activeSlot,
        weaponId: activeWep.id,
        dashTimer: Math.round(u.dashTimer * 100) / 100,
        stunTimer: Math.round(u.stunTimer * 100) / 100,
        burnTimer: Math.round(u.burnTimer * 100) / 100,
        alertState: u.aiState?.alertState || 'idle',
        alertBadge: u.aiState?.badgeTimer > 0 ? u.aiState.badgeType : null,
        lungeState:
          u.aiState?.lungeWindup > 0
            ? 'windup'
            : u.aiState?.lungeTimer > 0
              ? 'lunge'
              : null,
      };
      if (u.isHuman) {
        unitSnap.ackTime = u.lastAckTime || 0;
        unitSnap.respawnTimer = Math.round(u.respawnTimer * 10) / 10;
        unitSnap.mag = activeWep.mag;
        unitSnap.reserve = activeWep.reserve;
        unitSnap.reloading = activeWep.reloading;
        unitSnap.reloadProgress = activeWep.reloading
          ? clamp(1 - activeWep.reloadTimer / (def?.reloadTime || 1), 0, 1)
          : 0;
        unitSnap.grenadesLeft = u.weapons[3].mag;
        unitSnap.slotWeapons = {
          1: { id: u.weapons[1].id, mag: u.weapons[1].mag, reserve: u.weapons[1].reserve },
          2: { id: u.weapons[2].id, mag: u.weapons[2].mag, reserve: u.weapons[2].reserve },
          3: { id: u.weapons[3].id, mag: u.weapons[3].mag, reserve: u.weapons[3].reserve },
          4: { id: u.weapons[4].id, mag: u.weapons[4].mag, reserve: u.weapons[4].reserve },
        };
        unitSnap.kickback = Math.round(u.kickback * 10) / 10;
        unitSnap.dashCooldown = Math.round(u.dashCooldown * 10) / 10;
        unitSnap.kills = u.kills;
        unitSnap.deaths = u.deaths;
        unitSnap.score = u.score;
        unitSnap.shotsFired = u.shotsFired;
        unitSnap.shotsHit = u.shotsHit;
      } else if (u.isBotPlayer) {
        unitSnap.kills = u.kills;
        unitSnap.deaths = u.deaths;
        unitSnap.score = u.score;
      }
      units.push(unitSnap);
    }

    const modifiedObstacles = [];
    for (const o of this.obstacles) {
      if (o.destroyed || (o.maxHp && o.hp < o.maxHp)) {
        modifiedObstacles.push({
          id: o.id,
          destroyed: o.destroyed,
          hp: o.hp ? Math.ceil(o.hp) : undefined,
          maxHp: o.maxHp,
        });
      }
    }

    return {
      tick: this.tick,
      time: Math.round(this.time * 100) / 100,
      mapId: this.mapId,
      mode: this.mode,
      difficulty: this.difficulty,
      wave: this.wave,
      sectorCleared: this.sectorCleared,
      missionCompleted: this.missionCompleted,
      missionFailed: this.missionFailed,
      enemiesLeft: this.getEnemyRemainingCount(),
      teamScores: this.teamScores,
      killFeed: this.killFeed,
      units,
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        type: p.type,
        weaponId: p.weaponId,
        x: Math.round(p.x),
        y: Math.round(p.y),
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        prevX: Math.round(p.prevX),
        prevY: Math.round(p.prevY),
        angle: Math.round(p.angle * 100) / 100,
        color: p.color,
        energy:
          Math.round(
            computeFalloffMultiplier(
              {
                falloffStart: p.falloffStart,
                range: p.maxDist,
                minDamageMult: p.minDamageMult,
                falloffPower: p.falloffPower,
              },
              p.traveled
            ) * 100
          ) / 100,
      })),
      grenades: this.grenades.map((g) => ({
        id: g.id,
        weaponId: g.weaponId,
        x: Math.round(g.x),
        y: Math.round(g.y),
        vx: Math.round(g.vx || 0),
        vy: Math.round(g.vy || 0),
        heightZ: Math.round(g.heightZ),
        fuse: Math.round(g.fuse * 100) / 100,
      })),
      hazardZones: this.hazardZones.map((hz) => ({
        id: hz.id,
        x: Math.round(hz.x),
        y: Math.round(hz.y),
        r: hz.r,
        life: Math.round(hz.life * 10) / 10,
      })),
      obstacles: modifiedObstacles,
      pickups: this.pickups.map((pk) => ({
        id: pk.id,
        x: pk.x,
        y: pk.y,
        type: pk.type,
        active: pk.active,
      })),
    };
  }
}
