// Shared Campaign, Mission, and Multiplayer Map Definitions
import { OBSTACLE_TYPES, PICKUP_TYPES, TEAMS } from './constants.js';

/**
 * Helper to build walled rectangular buildings with doorway/window openings on any side.
 * openings: { north: [{ offset, width, type: 'door'|'window'|'cracked' }], south: [...], east: [...], west: [...] }
 */
function buildRoom({
  x,
  y,
  w,
  h,
  floorStyle = 'blue_checker',
  wallThickness = 16,
  openings = {},
  props = [],
}) {
  const obstacles = [];
  const t = wallThickness;

  function buildSpan(startX, startY, length, horizontal, sideOpenings = []) {
    const sorted = [...sideOpenings].sort((a, b) => a.offset - b.offset);
    let cursor = 0;
    for (const op of sorted) {
      if (op.offset > cursor) {
        const segLen = op.offset - cursor;
        obstacles.push({
          x: horizontal ? startX + cursor : startX,
          y: horizontal ? startY : startY + cursor,
          w: horizontal ? segLen : t,
          h: horizontal ? t : segLen,
          type: OBSTACLE_TYPES.WALL,
        });
      }
      if (op.type === 'window') {
        obstacles.push({
          x: horizontal ? startX + op.offset : startX + 3,
          y: horizontal ? startY + 3 : startY + op.offset,
          w: horizontal ? op.width : t - 6,
          h: horizontal ? t - 6 : op.width,
          type: OBSTACLE_TYPES.WINDOW,
        });
      } else if (op.type === 'cracked') {
        obstacles.push({
          x: horizontal ? startX + op.offset : startX,
          y: horizontal ? startY : startY + op.offset,
          w: horizontal ? op.width : t,
          h: horizontal ? t : op.width,
          type: OBSTACLE_TYPES.CRACKED_WALL,
          hp: 140,
          maxHp: 140,
        });
      }
      cursor = op.offset + op.width;
    }
    if (cursor < length) {
      const segLen = length - cursor;
      obstacles.push({
        x: horizontal ? startX + cursor : startX,
        y: horizontal ? startY : startY + cursor,
        w: horizontal ? segLen : t,
        h: horizontal ? t : segLen,
        type: OBSTACLE_TYPES.WALL,
      });
    }
  }

  buildSpan(x, y, w, true, openings.north || []);
  buildSpan(x, y + h - t, w, true, openings.south || []);
  buildSpan(x, y + t, h - t * 2, false, openings.west || []);
  buildSpan(x + w - t, y + t, h - t * 2, false, openings.east || []);

  return {
    floor: { x, y, w, h, style: floorStyle, props },
    obstacles,
  };
}

export const CAMPAIGNS = [
  {
    id: 'urban_war',
    title: '前線據點奪還戰',
    enTitle: 'Urban Strike Ops',
    badge: 'CHAPTER I',
    missions: ['compound_breach', 'hostile_shores'],
  },
  {
    id: 'jungle_pacific',
    title: '迷霧林地裝甲戰',
    enTitle: 'Timberland Armor',
    badge: 'CHAPTER II',
    missions: ['jungle_tanks', 'fortress_ridge'],
  },
  {
    id: 'mutant_ops',
    title: '暮光生化殭屍戰',
    enTitle: 'Bio-Zombie Outbreak',
    badge: 'CHAPTER III',
    missions: ['bio_hazard_lab', 'omega_core'],
  },
];

export const MAPS = {
  // =========================================================================
  // MISSION 1-1: Urban Compound (Directly inspired by image.png & image_2.png)
  // =========================================================================
  compound_breach: (() => {
    const r1 = buildRoom({
      x: 60,
      y: 60,
      w: 390,
      h: 430,
      floorStyle: 'red_checker',
      openings: {
        south: [
          { offset: 80, width: 70, type: 'window' },
          { offset: 230, width: 95, type: 'door' },
        ],
        east: [{ offset: 160, width: 80, type: 'cracked' }],
      },
      props: [
        { type: 'rug', x: 175, y: 140, w: 170, h: 220 },
        { type: 'sofa', x: 82, y: 310, w: 62, h: 130 },
      ],
    });

    const r2 = buildRoom({
      x: 780,
      y: 60,
      w: 580,
      h: 450,
      floorStyle: 'blue_checker',
      openings: {
        west: [{ offset: 180, width: 105, type: 'door' }],
        south: [
          { offset: 110, width: 100, type: 'window' },
          { offset: 360, width: 105, type: 'door' },
        ],
      },
      props: [
        { type: 'desk', x: 840, y: 420, w: 150, h: 48 },
        { type: 'torpedo_rack', x: 1180, y: 95, w: 130, h: 42 },
        { type: 'torpedo_rack', x: 1180, y: 245, w: 130, h: 42 },
      ],
    });

    const rStart = buildRoom({
      x: 60,
      y: 860,
      w: 370,
      h: 360,
      floorStyle: 'blue_checker',
      openings: {
        north: [{ offset: 130, width: 110, type: 'door' }],
        east: [{ offset: 90, width: 110, type: 'door' }],
      },
      props: [],
    });

    const rBarracks = buildRoom({
      x: 430,
      y: 770,
      w: 480,
      h: 450,
      floorStyle: 'wood_herringbone',
      openings: {
        west: [{ offset: 180, width: 110, type: 'door' }],
        north: [
          { offset: 90, width: 80, type: 'window' },
          { offset: 220, width: 95, type: 'door' },
          { offset: 350, width: 75, type: 'window' },
        ],
        east: [{ offset: 220, width: 100, type: 'door' }],
      },
      props: [
        { type: 'bed', x: 458, y: 805, w: 74, h: 155 },
        { type: 'bunk', x: 460, y: 1080, w: 145, h: 52 },
        { type: 'bunk', x: 460, y: 1145, w: 145, h: 52 },
        { type: 'locker', x: 855, y: 820, w: 34, h: 180 },
      ],
    });

    const rWashroom = buildRoom({
      x: 1210,
      y: 780,
      w: 470,
      h: 440,
      floorStyle: 'navy_checker',
      openings: {
        west: [{ offset: 110, width: 105, type: 'door' }],
        north: [{ offset: 160, width: 95, type: 'window' }],
      },
      props: [
        { type: 'stall', x: 1232, y: 855, w: 54, h: 42 },
        { type: 'stall', x: 1232, y: 925, w: 54, h: 42 },
        { type: 'stall', x: 1232, y: 995, w: 54, h: 42 },
        { type: 'puddle', x: 1295, y: 910, w: 95, h: 75 },
      ],
    });

    const rooms = [r1, r2, rStart, rBarracks, rWashroom];
    return {
      id: 'compound_breach',
      name: '園區前哨突襲',
      enName: 'Outpost Breach',
      palette: 'arid_olive',
      enemySpeedScale: 0.92,
      aiReactionDelay: 0.26,
      width: 1760,
      height: 1280,
      story: '敵軍武裝部隊佔領了前線補給站與指揮據點！狂風特攻隊將獨自滲透清場，善用門窗視角與牆角反彈手榴彈各個擊破！',
      subNote: '戰術提示：手榴彈遇牆壁會物理反彈，可透過門窗或彈牆切入死角！肅清後前往 [撤離直升機]！',
      playerSpawn: { x: 210, y: 1060 },
      allySpawns: [
        { x: 285, y: 1020, weapon: 'g36', name: 'Cpl. Miller' },
        { x: 165, y: 970, weapon: 'mp7', name: 'Pvt. Vance' },
      ],
      teamSpawns: {
        [TEAMS.ALPHA]: [
          { x: 210, y: 1060 },
          { x: 290, y: 1020 },
          { x: 170, y: 960 },
        ],
        [TEAMS.BRAVO]: [
          { x: 1560, y: 240 },
          { x: 1480, y: 980 },
          { x: 1120, y: 260 },
        ],
      },
      extractionZone: { x: 1560, y: 180, r: 95, label: 'THIS WAY' },
      floors: rooms.map((r) => r.floor),
      obstacles: [
        ...rooms.flatMap((r) => r.obstacles),
        // Central Camo Military Truck (iconic centerpiece from image.png!)
        { x: 765, y: 535, w: 138, h: 245, type: OBSTACLE_TYPES.VEHICLE, variant: 'camo_truck' },
        // Courtyard Sandbags & Crates
        { x: 315, y: 725, w: 95, h: 32, type: OBSTACLE_TYPES.SANDBAG, hp: 180, maxHp: 180 },
        { x: 990, y: 635, w: 110, h: 32, type: OBSTACLE_TYPES.SANDBAG, hp: 180, maxHp: 180 },
        { x: 1420, y: 540, w: 105, h: 32, type: OBSTACLE_TYPES.SANDBAG, hp: 180, maxHp: 180 },
        { x: 565, y: 350, w: 54, h: 54, type: OBSTACLE_TYPES.CRATE, hp: 90, maxHp: 90 },
        { x: 1060, y: 980, w: 56, h: 56, type: OBSTACLE_TYPES.CRATE, hp: 90, maxHp: 90 },
      ],
      foliage: [
        { x: 540, y: 105, r: 58 },
        { x: 1580, y: 110, r: 64 },
        { x: 110, y: 780, r: 56 },
        { x: 990, y: 890, r: 50 },
        { x: 1080, y: 1190, r: 62 },
      ],
      pickups: [
        { x: 1290, y: 155, type: PICKUP_TYPES.MEDKIT },
        { x: 985, y: 1095, type: PICKUP_TYPES.MEDKIT },
        { x: 1405, y: 855, type: PICKUP_TYPES.MEDKIT },
        { x: 515, y: 995, type: PICKUP_TYPES.ARMOR },
        { x: 1485, y: 835, type: PICKUP_TYPES.ARMOR },
        { x: 660, y: 640, type: PICKUP_TYPES.AMMO },
      ],
      enemies: [
        { x: 590, y: 590, archetype: 'rifleman' },
        { x: 640, y: 690, archetype: 'smg' },
        { x: 240, y: 290, archetype: 'shotgun' },
        { x: 350, y: 380, archetype: 'rifleman' },
        { x: 680, y: 860, archetype: 'shotgun' },
        { x: 760, y: 980, archetype: 'rifleman' },
        { x: 940, y: 420, archetype: 'heavy' },
        { x: 1080, y: 340, archetype: 'rifleman' },
        { x: 1260, y: 220, archetype: 'grenadier' },
        { x: 1480, y: 340, archetype: 'sniper' },
        { x: 1080, y: 1080, archetype: 'rifleman' },
        { x: 1360, y: 980, archetype: 'shotgun' },
        { x: 1560, y: 940, archetype: 'heavy' },
      ],
    };
  })(),

  // =========================================================================
  // MISSION 1-2: Hostile Shores (Directly inspired by image_4.png briefing!)
  // =========================================================================
  hostile_shores: (() => {
    const westPost = buildRoom({
      x: 90,
      y: 440,
      w: 320,
      h: 360,
      floorStyle: 'wood_herringbone',
      openings: {
        east: [
          { offset: 60, width: 75, type: 'window' },
          { offset: 155, width: 95, type: 'door' },
        ],
        north: [{ offset: 110, width: 90, type: 'door' }],
      },
      props: [{ type: 'desk', x: 130, y: 510, w: 110, h: 46 }],
    });

    const eastHQ = buildRoom({
      x: 1380,
      y: 360,
      w: 390,
      h: 520,
      floorStyle: 'red_checker',
      openings: {
        west: [
          { offset: 80, width: 85, type: 'window' },
          { offset: 215, width: 105, type: 'door' },
          { offset: 365, width: 85, type: 'window' },
        ],
        north: [{ offset: 150, width: 100, type: 'cracked' }],
      },
      props: [
        { type: 'rug', x: 1500, y: 470, w: 180, h: 280 },
        { type: 'torpedo_rack', x: 1610, y: 395, w: 120, h: 40 },
      ],
    });

    return {
      id: 'hostile_shores',
      name: '雙橋河岸強襲',
      enName: 'Riverbank Crossing',
      palette: 'arid_olive',
      enemySpeedScale: 0.96,
      aiReactionDelay: 0.24,
      width: 1860,
      height: 1280,
      story: '河岸對面集結了敵軍哨兵與裝甲戰車，企圖封鎖雙木橋！搶佔橋頭沙包掩體，壓制對岸守軍並登上東岸 [撤離直升機]！',
      subNote: '戰術提示：遠距離交火時步槍與狙擊槍最有效，散彈槍過遠會大幅衰減傷害！',
      playerSpawn: { x: 220, y: 620 },
      allySpawns: [
        { x: 280, y: 550, weapon: 'f2000', name: 'Sgt. Foley' },
        { x: 280, y: 710, weapon: 'm249', name: 'Cpl. Ramirez' },
      ],
      teamSpawns: {
        [TEAMS.ALPHA]: [{ x: 220, y: 620 }, { x: 260, y: 300 }, { x: 260, y: 960 }],
        [TEAMS.BRAVO]: [{ x: 1620, y: 620 }, { x: 1560, y: 220 }, { x: 1560, y: 1020 }],
      },
      extractionZone: { x: 1640, y: 180, r: 95, label: 'THIS WAY' },
      floors: [
        westPost.floor,
        eastHQ.floor,
        // Two Concrete Bridges across the river
        { x: 740, y: 250, w: 340, h: 170, style: 'concrete_bridge', props: [] },
        { x: 740, y: 840, w: 340, h: 170, style: 'concrete_bridge', props: [] },
      ],
      obstacles: [
        ...westPost.obstacles,
        ...eastHQ.obstacles,
        // River segments (leave openings for the 2 bridges at y: 250..420 and y: 840..1010)
        { x: 790, y: 0, w: 240, h: 250, type: OBSTACLE_TYPES.WATER },
        { x: 790, y: 420, w: 240, h: 420, type: OBSTACLE_TYPES.WATER },
        { x: 790, y: 1010, w: 240, h: 270, type: OBSTACLE_TYPES.WATER },
        // Bridge & Shoreline Sandbags
        { x: 640, y: 280, w: 34, h: 110, type: OBSTACLE_TYPES.SANDBAG, hp: 200, maxHp: 200 },
        { x: 640, y: 870, w: 34, h: 110, type: OBSTACLE_TYPES.SANDBAG, hp: 200, maxHp: 200 },
        { x: 1120, y: 270, w: 36, h: 125, type: OBSTACLE_TYPES.SANDBAG, hp: 200, maxHp: 200 },
        { x: 1120, y: 865, w: 36, h: 125, type: OBSTACLE_TYPES.SANDBAG, hp: 200, maxHp: 200 },
        { x: 520, y: 560, w: 125, h: 210, type: OBSTACLE_TYPES.VEHICLE, variant: 'camo_truck' },
        { x: 1220, y: 610, w: 58, h: 58, type: OBSTACLE_TYPES.CRATE, hp: 100, maxHp: 100 },
      ],
      foliage: [
        { x: 480, y: 140, r: 62 },
        { x: 490, y: 1120, r: 65 },
        { x: 1260, y: 130, r: 64 },
        { x: 1250, y: 1140, r: 64 },
      ],
      pickups: [
        { x: 180, y: 495, type: PICKUP_TYPES.MEDKIT },
        { x: 610, y: 480, type: PICKUP_TYPES.AMMO },
        { x: 1240, y: 490, type: PICKUP_TYPES.MEDKIT },
        { x: 1240, y: 760, type: PICKUP_TYPES.ARMOR },
        { x: 1670, y: 780, type: PICKUP_TYPES.MEDKIT },
      ],
      enemies: [
        { x: 920, y: 335, archetype: 'smg' },
        { x: 940, y: 925, archetype: 'smg' },
        { x: 1190, y: 320, archetype: 'rifleman' },
        { x: 1210, y: 410, archetype: 'grenadier' },
        { x: 1190, y: 910, archetype: 'rifleman' },
        { x: 1220, y: 1000, archetype: 'heavy' },
        { x: 1310, y: 620, archetype: 'tank' }, // Armored Tank guarding the far bank!
        { x: 1510, y: 520, archetype: 'shotgun' },
        { x: 1620, y: 640, archetype: 'heavy' },
        { x: 1580, y: 780, archetype: 'rifleman' },
        { x: 1490, y: 210, archetype: 'sniper' },
        { x: 1520, y: 1080, archetype: 'sniper' },
      ],
    };
  })(),

  // =========================================================================
  // MISSION 2-1: Jungle Tank Ambush
  // =========================================================================
  jungle_tanks: (() => {
    const startOutpost = buildRoom({
      x: 70,
      y: 920,
      w: 320,
      h: 300,
      floorStyle: 'wood_cabin',
      openings: {
        north: [{ offset: 75, width: 95, type: 'door' }],
        east: [
          { offset: 60, width: 70, type: 'window' },
          { offset: 165, width: 95, type: 'door' },
        ],
      },
      props: [{ type: 'desk', x: 100, y: 955, w: 90, h: 42 }],
    });

    const cabin = buildRoom({
      x: 1310,
      y: 70,
      w: 390,
      h: 310,
      floorStyle: 'wood_cabin',
      openings: {
        south: [
          { offset: 85, width: 105, type: 'door' },
          { offset: 245, width: 80, type: 'window' },
        ],
        west: [{ offset: 110, width: 95, type: 'door' }],
      },
      props: [
        { type: 'bed', x: 1590, y: 105, w: 78, h: 155 },
        { type: 'stall', x: 1340, y: 95, w: 52, h: 44 },
      ],
    });

    return {
      id: 'jungle_tanks',
      name: '林地重甲伏擊',
      enName: 'Timberland Ambush',
      palette: 'jungle_green',
      enemySpeedScale: 1.04,
      enemyHpScale: 1.08,
      enemyFireRateScale: 1.08,
      aiReactionDelay: 0.19,
      width: 1800,
      height: 1280,
      story: '敵軍重裝坦克車隊正在穿越林地谷地！先依託前哨木屋掩體整裝，逐一伏擊分駐兩側的戰車，並抵達北側 [撤離直升機]！',
      subNote: '戰術提示：戰車裝甲極厚，小口徑步槍僅能刮傷！請務必切換 RPG-7 或手榴彈爆破裝甲，先突破西側戰車再推進東側！',
      playerSpawn: { x: 185, y: 1080 },
      allySpawns: [
        { x: 255, y: 1060, weapon: 'm249', name: 'Sgt. Woods' },
        { x: 155, y: 1140, weapon: 'g36', name: 'Cpl. Mason' },
      ],
      teamSpawns: {
        [TEAMS.ALPHA]: [{ x: 185, y: 1080 }, { x: 255, y: 1060 }],
        [TEAMS.BRAVO]: [{ x: 1480, y: 220 }, { x: 1380, y: 820 }],
      },
      extractionZone: { x: 1540, y: 215, r: 90, label: 'THIS WAY' },
      floors: [startOutpost.floor, cabin.floor],
      obstacles: [
        ...startOutpost.obstacles,
        ...cabin.obstacles,
        // Diagonal / Stepped Sandbag Trench Line
        { x: 1040, y: 95, w: 42, h: 135, type: OBSTACLE_TYPES.SANDBAG, hp: 210, maxHp: 210 },
        { x: 1105, y: 265, w: 42, h: 135, type: OBSTACLE_TYPES.SANDBAG, hp: 210, maxHp: 210 },
        { x: 1210, y: 440, w: 125, h: 38, type: OBSTACLE_TYPES.SANDBAG, hp: 210, maxHp: 210 },
        { x: 1365, y: 525, w: 135, h: 38, type: OBSTACLE_TYPES.SANDBAG, hp: 210, maxHp: 210 },
        // Spawn Exit Cover & Tank-Separating Mid-Field Cover
        { x: 260, y: 710, w: 110, h: 84, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 520, y: 940, w: 110, h: 86, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 430, y: 1110, w: 36, h: 95, type: OBSTACLE_TYPES.SANDBAG, hp: 220, maxHp: 220 },
        { x: 760, y: 640, w: 120, h: 210, type: OBSTACLE_TYPES.VEHICLE, variant: 'camo_truck' },
        // Jungle Boulders & Crates
        { x: 620, y: 310, w: 96, h: 78, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 1240, y: 960, w: 108, h: 84, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 520, y: 690, w: 58, h: 58, type: OBSTACLE_TYPES.CRATE, hp: 100, maxHp: 100 },
      ],
      foliage: [
        { x: 260, y: 180, r: 78 },
        { x: 350, y: 290, r: 66 },
        { x: 190, y: 740, r: 80 },
        { x: 580, y: 1080, r: 72 },
        { x: 880, y: 470, r: 68 },
        { x: 960, y: 1090, r: 75 },
        { x: 1560, y: 720, r: 78 },
        { x: 1620, y: 1060, r: 74 },
      ],
      pickups: [
        { x: 140, y: 1020, type: PICKUP_TYPES.AMMO },
        { x: 640, y: 1060, type: PICKUP_TYPES.ARMOR },
        { x: 950, y: 610, type: PICKUP_TYPES.MEDKIT },
        { x: 990, y: 880, type: PICKUP_TYPES.AMMO },
        { x: 1130, y: 115, type: PICKUP_TYPES.MEDKIT },
        { x: 1440, y: 130, type: PICKUP_TYPES.MEDKIT },
        { x: 1515, y: 130, type: PICKUP_TYPES.ARMOR },
      ],
      enemies: [
        // Two Battle Tanks stationed separately across the valley (engaged sequentially)
        { x: 540, y: 470, archetype: 'tank' },
        { x: 1290, y: 760, archetype: 'tank' },
        // Infantry Escort & Trench Defenders (no frame-1 LOS into startOutpost)
        { x: 450, y: 680, archetype: 'rifleman' },
        { x: 660, y: 860, archetype: 'smg' },
        { x: 700, y: 510, archetype: 'rifleman' },
        { x: 910, y: 560, archetype: 'heavy' },
        { x: 820, y: 990, archetype: 'grenadier' },
        { x: 960, y: 720, archetype: 'smg' },
        { x: 1185, y: 210, archetype: 'heavy' },
        { x: 1215, y: 335, archetype: 'grenadier' },
        { x: 1330, y: 410, archetype: 'rifleman' },
        { x: 1380, y: 310, archetype: 'shotgun' },
        { x: 1460, y: 475, archetype: 'sniper' },
        { x: 1580, y: 620, archetype: 'sniper' },
        { x: 1470, y: 230, archetype: 'shotgun' },
        { x: 1110, y: 1050, archetype: 'rifleman' },
      ],
    };
  })(),

  // =========================================================================
  // MISSION 2-2: Fortress Ridge (Heavy Jungle Bunker Assault)
  // =========================================================================
  fortress_ridge: (() => {
    const bunkerWest = buildRoom({
      x: 420,
      y: 260,
      w: 420,
      h: 360,
      floorStyle: 'concrete_bridge',
      openings: {
        south: [
          { offset: 70, width: 85, type: 'window' },
          { offset: 185, width: 95, type: 'cracked' },
          { offset: 305, width: 75, type: 'window' },
        ],
        east: [{ offset: 125, width: 100, type: 'door' }],
      },
      props: [{ type: 'torpedo_rack', x: 470, y: 300, w: 125, h: 42 }],
    });

    const bunkerCore = buildRoom({
      x: 980,
      y: 180,
      w: 580,
      h: 460,
      floorStyle: 'navy_checker',
      openings: {
        west: [{ offset: 180, width: 105, type: 'door' }],
        south: [
          { offset: 110, width: 95, type: 'window' },
          { offset: 250, width: 110, type: 'door' },
          { offset: 410, width: 95, type: 'cracked' },
        ],
      },
      props: [
        { type: 'desk', x: 1180, y: 250, w: 170, h: 52 },
        { type: 'torpedo_rack', x: 1390, y: 225, w: 130, h: 42 },
        { type: 'torpedo_rack', x: 1390, y: 305, w: 130, h: 42 },
      ],
    });

    return {
      id: 'fortress_ridge',
      name: '山谷鋼鐵堡壘',
      enName: 'Fortress Ridge',
      palette: 'jungle_green',
      enemySpeedScale: 1.07,
      enemyHpScale: 1.14,
      enemyFireRateScale: 1.12,
      aiReactionDelay: 0.17,
      width: 1800,
      height: 1280,
      story: '深入林地腹地的敵軍指揮要塞設有多層沙包與鋼筋暗堡，重兵雲集。突破外圍雙戰車防線，攻入核心指揮室並抵達 [撤離直升機]！',
      subNote: '戰術提示：堡壘南側有裂縫牆面，使用 RPG-7 或 M67 手榴彈可炸開奇襲路線兼摧毀戰車！',
      playerSpawn: { x: 240, y: 1110 },
      allySpawns: [
        { x: 340, y: 1110, weapon: 'f2000', name: 'Lt. Price' },
        { x: 160, y: 1050, weapon: 'spas12', name: 'Sgt. Soap' },
      ],
      teamSpawns: {
        [TEAMS.ALPHA]: [{ x: 240, y: 1110 }, { x: 340, y: 1110 }],
        [TEAMS.BRAVO]: [{ x: 1280, y: 340 }, { x: 620, y: 420 }],
      },
      extractionZone: { x: 1270, y: 260, r: 90, label: 'THIS WAY' },
      floors: [bunkerWest.floor, bunkerCore.floor],
      obstacles: [
        ...bunkerWest.obstacles,
        ...bunkerCore.obstacles,
        { x: 320, y: 940, w: 104, h: 82, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 430, y: 780, w: 140, h: 36, type: OBSTACLE_TYPES.SANDBAG, hp: 220, maxHp: 220 },
        { x: 760, y: 820, w: 150, h: 36, type: OBSTACLE_TYPES.SANDBAG, hp: 220, maxHp: 220 },
        { x: 1160, y: 790, w: 150, h: 36, type: OBSTACLE_TYPES.SANDBAG, hp: 220, maxHp: 220 },
        { x: 1460, y: 860, w: 135, h: 225, type: OBSTACLE_TYPES.VEHICLE, variant: 'camo_truck' },
        { x: 220, y: 620, w: 96, h: 80, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 900, y: 520, w: 58, h: 58, type: OBSTACLE_TYPES.CRATE, hp: 100, maxHp: 100 },
      ],
      foliage: [
        { x: 150, y: 350, r: 78 },
        { x: 640, y: 1080, r: 75 },
        { x: 1040, y: 1100, r: 72 },
        { x: 1660, y: 540, r: 76 },
      ],
      pickups: [
        { x: 290, y: 1045, type: PICKUP_TYPES.AMMO },
        { x: 520, y: 920, type: PICKUP_TYPES.AMMO },
        { x: 840, y: 940, type: PICKUP_TYPES.ARMOR },
        { x: 940, y: 680, type: PICKUP_TYPES.MEDKIT },
        { x: 520, y: 360, type: PICKUP_TYPES.MEDKIT },
        { x: 1060, y: 540, type: PICKUP_TYPES.MEDKIT },
        { x: 1480, y: 540, type: PICKUP_TYPES.ARMOR },
        { x: 1340, y: 720, type: PICKUP_TYPES.AMMO },
      ],
      enemies: [
        { x: 500, y: 720, archetype: 'rifleman' },
        { x: 830, y: 750, archetype: 'heavy' },
        { x: 1230, y: 730, archetype: 'grenadier' },
        { x: 760, y: 950, archetype: 'tank' },
        { x: 1360, y: 960, archetype: 'tank' },
        { x: 610, y: 660, archetype: 'heavy' },
        { x: 980, y: 760, archetype: 'grenadier' },
        { x: 1030, y: 980, archetype: 'rifleman' },
        { x: 540, y: 460, archetype: 'shotgun' },
        { x: 710, y: 430, archetype: 'rifleman' },
        { x: 640, y: 340, archetype: 'sniper' },
        { x: 1120, y: 420, archetype: 'heavy' },
        { x: 1290, y: 480, archetype: 'shotgun' },
        { x: 1450, y: 410, archetype: 'sniper' },
        { x: 1270, y: 310, archetype: 'heavy' },
        { x: 1420, y: 260, archetype: 'shotgun' },
        { x: 1580, y: 740, archetype: 'rifleman' },
      ],
    };
  })(),

  // =========================================================================
  // MISSION 3-1: Bio-Hazard Lab (3-Zone Enlarged Outbreak: Crossfire / Pure Zombie / Pure Military)
  // =========================================================================
  bio_hazard_lab: (() => {
    const entryGate = buildRoom({
      x: 80,
      y: 1460,
      w: 320,
      h: 320,
      floorStyle: 'concrete_bridge',
      openings: {
        north: [{ offset: 75, width: 95, type: 'door' }],
        east: [{ offset: 125, width: 95, type: 'door' }],
      },
      props: [{ type: 'desk', x: 110, y: 1690, w: 115, h: 46 }],
    });

    // Zone B: Pure Zombie Northwest Labs
    const zombieLabWest = buildRoom({
      x: 120,
      y: 120,
      w: 660,
      h: 500,
      floorStyle: 'blue_checker',
      openings: {
        south: [{ offset: 240, width: 130, type: 'door' }],
        east: [{ offset: 195, width: 115, type: 'cracked' }],
      },
      props: [
        { type: 'puddle', x: 310, y: 310, w: 150, h: 110 },
        { type: 'desk', x: 180, y: 170, w: 150, h: 48 },
      ],
    });

    const zombieHoldingBay = buildRoom({
      x: 880,
      y: 160,
      w: 500,
      h: 420,
      floorStyle: 'red_checker',
      openings: {
        west: [{ offset: 155, width: 115, type: 'door' }],
        south: [{ offset: 185, width: 130, type: 'door' }],
      },
      props: [{ type: 'puddle', x: 1050, y: 310, w: 140, h: 100 }],
    });

    // Zone A: Crossfire South-Central Outbreak Hall
    const southOutbreakHall = buildRoom({
      x: 780,
      y: 1240,
      w: 680,
      h: 520,
      floorStyle: 'red_checker',
      openings: {
        north: [
          { offset: 120, width: 95, type: 'window' },
          { offset: 280, width: 125, type: 'door' },
          { offset: 480, width: 95, type: 'window' },
        ],
        west: [{ offset: 200, width: 120, type: 'door' }],
        east: [{ offset: 200, width: 120, type: 'door' }],
      },
      props: [{ type: 'rug', x: 990, y: 1380, w: 260, h: 210 }],
    });

    // Zone C: Pure Military East & Northeast Garrison
    const militaryHQ = buildRoom({
      x: 1860,
      y: 120,
      w: 740,
      h: 560,
      floorStyle: 'navy_checker',
      openings: {
        west: [{ offset: 215, width: 125, type: 'door' }],
        south: [{ offset: 285, width: 130, type: 'door' }],
      },
      props: [
        { type: 'desk', x: 2080, y: 200, w: 160, h: 50 },
        { type: 'torpedo_rack', x: 2380, y: 170, w: 145, h: 44 },
        { type: 'torpedo_rack', x: 2380, y: 250, w: 145, h: 44 },
      ],
    });

    const eastGarrison = buildRoom({
      x: 1940,
      y: 1120,
      w: 620,
      h: 580,
      floorStyle: 'blue_checker',
      openings: {
        north: [{ offset: 235, width: 130, type: 'door' }],
        west: [{ offset: 225, width: 130, type: 'door' }],
        south: [{ offset: 195, width: 110, type: 'window' }],
      },
      props: [
        { type: 'puddle', x: 2140, y: 1350, w: 135, h: 95 },
        { type: 'desk', x: 2320, y: 1210, w: 140, h: 48 },
      ],
    });

    return {
      id: 'bio_hazard_lab',
      name: '暮光生科封鎖區',
      enName: 'Twilight Bio-Lab',
      palette: 'mutant_wasteland',
      enemySpeedScale: 1.1,
      enemyHpScale: 1.2,
      enemyFireRateScale: 1.18,
      aiReactionDelay: 0.15,
      width: 2720,
      height: 1920,
      story: '園區分為三大戰區：南中庭正爆發「⚔ 屍潮與保安混戰區」、西北實驗室是孤立的「☣ 純殭屍區」，東北軍區則是「🪖 純敵軍裝甲防線」！清剿全區後前往東北角 [撤離直升機]！',
      subNote: '戰術提示：殭屍會蓄力「撲擊突襲」，看到警示線立刻按 [Space] 翻滾閃避！不同區域可採取各自擊破戰術！',
      playerSpawn: { x: 200, y: 1620 },
      allySpawns: [
        { x: 280, y: 1580, weapon: 'tesla', name: 'SpecOps Vega' },
        { x: 190, y: 1520, weapon: 'spas12', name: 'SpecOps Hicks' },
      ],
      teamSpawns: {
        [TEAMS.ALPHA]: [{ x: 200, y: 1620 }, { x: 280, y: 1580 }],
        [TEAMS.BRAVO]: [{ x: 2400, y: 360 }, { x: 2220, y: 1420 }],
      },
      extractionZone: { x: 2420, y: 360, r: 95, label: 'THIS WAY' },
      floors: [
        entryGate.floor,
        zombieLabWest.floor,
        zombieHoldingBay.floor,
        southOutbreakHall.floor,
        militaryHQ.floor,
        eastGarrison.floor,
      ],
      obstacles: [
        ...entryGate.obstacles,
        ...zombieLabWest.obstacles,
        ...zombieHoldingBay.obstacles,
        ...southOutbreakHall.obstacles,
        ...militaryHQ.obstacles,
        ...eastGarrison.obstacles,
        { x: 520, y: 1180, w: 125, h: 36, type: OBSTACLE_TYPES.SANDBAG, hp: 220, maxHp: 220 },
        { x: 1560, y: 900, w: 140, h: 36, type: OBSTACLE_TYPES.SANDBAG, hp: 220, maxHp: 220 },
        { x: 1760, y: 760, w: 135, h: 220, type: OBSTACLE_TYPES.VEHICLE, variant: 'camo_truck' },
        { x: 410, y: 920, w: 110, h: 86, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 1580, y: 310, w: 110, h: 90, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 1620, y: 1380, w: 110, h: 86, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 580, y: 980, w: 60, h: 60, type: OBSTACLE_TYPES.CRATE, hp: 100, maxHp: 100 },
        { x: 1720, y: 1140, w: 60, h: 60, type: OBSTACLE_TYPES.CRATE, hp: 100, maxHp: 100 },
      ],
      foliage: [
        { x: 170, y: 1020, r: 74 },
        { x: 840, y: 760, r: 72 },
        { x: 1640, y: 1700, r: 74 },
        { x: 2560, y: 860, r: 78 },
      ],
      pickups: [
        { x: 150, y: 1540, type: PICKUP_TYPES.AMMO },
        { x: 640, y: 1540, type: PICKUP_TYPES.MEDKIT },
        { x: 1140, y: 1500, type: PICKUP_TYPES.ARMOR },
        { x: 460, y: 360, type: PICKUP_TYPES.ARMOR },
        { x: 460, y: 440, type: PICKUP_TYPES.MEDKIT },
        { x: 1140, y: 380, type: PICKUP_TYPES.AMMO },
        { x: 2240, y: 460, type: PICKUP_TYPES.MEDKIT },
        { x: 2240, y: 1480, type: PICKUP_TYPES.AMMO },
        { x: 1780, y: 1560, type: PICKUP_TYPES.ARMOR },
      ],
      enemies: [
        // --- ZONE A: 混戰區 (South-Central Courtyard & SouthOutbreakHall) ---
        { x: 540, y: 1340, archetype: 'mutant_runner' },
        { x: 650, y: 1320, archetype: 'guard_pistol' },
        { x: 920, y: 1440, archetype: 'mutant_brute' },
        { x: 1070, y: 1450, archetype: 'guard_pistol' },
        { x: 1040, y: 1580, archetype: 'mutant_runner' },
        { x: 1190, y: 1380, archetype: 'guard_pistol' },
        { x: 860, y: 1040, archetype: 'mutant_runner' },

        // --- ZONE B: 純殭屍區 (Northwest & North-Central Bio-Labs) ---
        { x: 310, y: 430, archetype: 'mutant_runner' },
        { x: 510, y: 290, archetype: 'mutant_brute' },
        { x: 610, y: 480, archetype: 'mutant_runner' },
        { x: 360, y: 780, archetype: 'mutant_runner' },
        { x: 680, y: 720, archetype: 'mutant_brute' },
        { x: 1020, y: 340, archetype: 'mutant_runner' },
        { x: 1180, y: 270, archetype: 'mutant_brute' },
        { x: 1220, y: 460, archetype: 'mutant_runner' },
        { x: 1090, y: 700, archetype: 'mutant_runner' },

        // --- ZONE C: 純敵軍封鎖區 (East & Northeast Garrison) ---
        { x: 2020, y: 880, archetype: 'tank' },
        { x: 2020, y: 430, archetype: 'heavy' },
        { x: 2240, y: 310, archetype: 'grenadier' },
        { x: 2440, y: 490, archetype: 'sniper' },
        { x: 2140, y: 610, archetype: 'rifleman' },
        { x: 2080, y: 1250, archetype: 'heavy' },
        { x: 2280, y: 1380, archetype: 'shotgun' },
        { x: 2420, y: 1520, archetype: 'grenadier' },
        { x: 2040, y: 1550, archetype: 'sniper' },
        { x: 2360, y: 980, archetype: 'heavy' },
      ],
    };
  })(),

  // =========================================================================
  // MISSION 3-2: Omega Core (3-Zone Enlarged Final Fortress: North Zombie / Center Crossfire / East-South Armor)
  // =========================================================================
  omega_core: (() => {
    const westBunker = buildRoom({
      x: 80,
      y: 800,
      w: 320,
      h: 400,
      floorStyle: 'concrete_bridge',
      openings: {
        north: [{ offset: 95, width: 95, type: 'door' }],
        south: [{ offset: 95, width: 95, type: 'door' }],
        east: [
          { offset: 50, width: 70, type: 'window' },
          { offset: 280, width: 70, type: 'window' },
        ],
      },
      props: [{ type: 'desk', x: 110, y: 960, w: 80, h: 120 }],
    });

    // Zone A: North Pure Zombie Hive
    const northHive = buildRoom({
      x: 640,
      y: 120,
      w: 820,
      h: 420,
      floorStyle: 'blue_checker',
      openings: {
        west: [{ offset: 145, width: 115, type: 'door' }],
        east: [{ offset: 145, width: 110, type: 'cracked' }],
        south: [{ offset: 340, width: 130, type: 'door' }],
      },
      props: [
        { type: 'puddle', x: 860, y: 260, w: 160, h: 110 },
        { type: 'torpedo_rack', x: 1210, y: 175, w: 145, h: 42 },
      ],
    });

    // Zone C (South Wing): Pure Military Barracks
    const southBarracks = buildRoom({
      x: 640,
      y: 1460,
      w: 760,
      h: 400,
      floorStyle: 'red_checker',
      openings: {
        west: [{ offset: 135, width: 115, type: 'door' }],
        east: [{ offset: 135, width: 115, type: 'door' }],
        north: [{ offset: 310, width: 125, type: 'door' }],
      },
      props: [{ type: 'rug', x: 910, y: 1560, w: 220, h: 180 }],
    });

    // Zone B: Central Reactor Crossfire Core
    const centerCore = buildRoom({
      x: 1020,
      y: 690,
      w: 720,
      h: 620,
      floorStyle: 'navy_checker',
      openings: {
        north: [{ offset: 295, width: 130, type: 'door' }],
        south: [{ offset: 295, width: 130, type: 'door' }],
        west: [{ offset: 245, width: 130, type: 'door' }],
        east: [{ offset: 245, width: 130, type: 'door' }],
      },
      props: [{ type: 'puddle', x: 1300, y: 930, w: 160, h: 140 }],
    });

    // Zone C (East Armor Forts)
    const eastNorthFort = buildRoom({
      x: 2220,
      y: 180,
      w: 520,
      h: 420,
      floorStyle: 'navy_checker',
      openings: {
        west: [{ offset: 145, width: 120, type: 'door' }],
        south: [{ offset: 195, width: 125, type: 'door' }],
      },
      props: [{ type: 'desk', x: 2420, y: 240, w: 150, h: 48 }],
    });

    const eastSouthFort = buildRoom({
      x: 2220,
      y: 1400,
      w: 520,
      h: 420,
      floorStyle: 'navy_checker',
      openings: {
        west: [{ offset: 145, width: 120, type: 'door' }],
        north: [{ offset: 195, width: 125, type: 'door' }],
      },
      props: [{ type: 'torpedo_rack', x: 2440, y: 1660, w: 140, h: 44 }],
    });

    return {
      id: 'omega_core',
      name: '奧米加核心決戰',
      enName: 'Omega Reactor Core',
      palette: 'mutant_wasteland',
      enemySpeedScale: 1.13,
      enemyHpScale: 1.28,
      enemyFireRateScale: 1.24,
      aiReactionDelay: 0.13,
      width: 2880,
      height: 2000,
      story: '最終決戰分成三大戰線：北翼是高密度「☣ 純殭屍巢穴」、中央反應爐正在爆發「⚔ 屍潮混戰」、南翼與東側則是「🪖 三輛重甲戰車純敵軍防線」！突破所有戰區並搭上東側 [撤離直升機]！',
      subNote: '戰術提示：戰車使用近炸 HE 榴彈、殭屍會蓄力撲擊，善用 [Space] 翻滾與各區掩體逐一突破！',
      playerSpawn: { x: 205, y: 1000 },
      allySpawns: [
        { x: 275, y: 900, weapon: 'tesla', name: 'Capt. Sheppard' },
        { x: 275, y: 1100, weapon: 'm249', name: 'Sgt. Reyes' },
      ],
      teamSpawns: {
        [TEAMS.ALPHA]: [{ x: 205, y: 1000 }, { x: 275, y: 900 }, { x: 275, y: 1100 }],
        [TEAMS.BRAVO]: [{ x: 2560, y: 1000 }, { x: 2480, y: 380 }, { x: 2480, y: 1600 }],
      },
      extractionZone: { x: 2600, y: 1000, r: 100, label: 'THIS WAY' },
      floors: [
        westBunker.floor,
        northHive.floor,
        southBarracks.floor,
        centerCore.floor,
        eastNorthFort.floor,
        eastSouthFort.floor,
      ],
      obstacles: [
        ...westBunker.obstacles,
        ...northHive.obstacles,
        ...southBarracks.obstacles,
        ...centerCore.obstacles,
        ...eastNorthFort.obstacles,
        ...eastSouthFort.obstacles,
        { x: 540, y: 620, w: 120, h: 36, type: OBSTACLE_TYPES.SANDBAG, hp: 230, maxHp: 230 },
        { x: 540, y: 1340, w: 120, h: 36, type: OBSTACLE_TYPES.SANDBAG, hp: 230, maxHp: 230 },
        { x: 1940, y: 720, w: 145, h: 36, type: OBSTACLE_TYPES.SANDBAG, hp: 230, maxHp: 230 },
        { x: 1940, y: 1240, w: 145, h: 36, type: OBSTACLE_TYPES.SANDBAG, hp: 230, maxHp: 230 },
        { x: 640, y: 880, w: 130, h: 220, type: OBSTACLE_TYPES.VEHICLE, variant: 'camo_truck' },
        { x: 2260, y: 890, w: 130, h: 220, type: OBSTACLE_TYPES.VEHICLE, variant: 'camo_truck' },
        { x: 1680, y: 280, w: 110, h: 88, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 1680, y: 1620, w: 110, h: 88, type: OBSTACLE_TYPES.WALL, variant: 'rock' },
        { x: 860, y: 720, w: 60, h: 60, type: OBSTACLE_TYPES.CRATE, hp: 100, maxHp: 100 },
        { x: 1880, y: 980, w: 60, h: 60, type: OBSTACLE_TYPES.CRATE, hp: 100, maxHp: 100 },
      ],
      foliage: [
        { x: 210, y: 260, r: 74 },
        { x: 210, y: 1740, r: 74 },
        { x: 1920, y: 260, r: 76 },
        { x: 1920, y: 1740, r: 76 },
      ],
      pickups: [
        { x: 150, y: 880, type: PICKUP_TYPES.AMMO },
        { x: 470, y: 340, type: PICKUP_TYPES.MEDKIT },
        { x: 470, y: 1660, type: PICKUP_TYPES.ARMOR },
        { x: 1050, y: 340, type: PICKUP_TYPES.ARMOR },
        { x: 1020, y: 1660, type: PICKUP_TYPES.MEDKIT },
        { x: 1380, y: 800, type: PICKUP_TYPES.AMMO },
        { x: 2440, y: 400, type: PICKUP_TYPES.MEDKIT },
        { x: 2440, y: 1560, type: PICKUP_TYPES.ARMOR },
        { x: 2440, y: 1000, type: PICKUP_TYPES.AMMO },
        { x: 1840, y: 1290, type: PICKUP_TYPES.MEDKIT },
      ],
      enemies: [
        // --- ZONE A: 北側純殭屍區 (NorthHive & North Approach) ---
        { x: 460, y: 440, archetype: 'mutant_runner' },
        { x: 760, y: 310, archetype: 'mutant_runner' },
        { x: 960, y: 220, archetype: 'mutant_brute' },
        { x: 1120, y: 360, archetype: 'mutant_runner' },
        { x: 1320, y: 300, archetype: 'mutant_brute' },
        { x: 1390, y: 440, archetype: 'mutant_runner' },
        { x: 790, y: 590, archetype: 'mutant_runner' },
        { x: 1560, y: 450, archetype: 'mutant_brute' },

        // --- ZONE B: 中央核心混戰區 (CenterCore & West Approach) ---
        { x: 850, y: 920, archetype: 'mutant_runner' },
        { x: 960, y: 940, archetype: 'guard_pistol' },
        { x: 1160, y: 840, archetype: 'mutant_brute' },
        { x: 1290, y: 850, archetype: 'guard_pistol' },
        { x: 1240, y: 1140, archetype: 'mutant_runner' },
        { x: 1380, y: 1160, archetype: 'guard_pistol' },
        { x: 1520, y: 1000, archetype: 'mutant_brute' },

        // --- ZONE C: 南側與東側純敵軍裝甲防線 ---
        { x: 800, y: 1640, archetype: 'heavy' },
        { x: 980, y: 1540, archetype: 'rifleman' },
        { x: 1180, y: 1680, archetype: 'grenadier' },
        { x: 1310, y: 1560, archetype: 'shotgun' },
        { x: 1560, y: 1620, archetype: 'sniper' },
        { x: 2040, y: 460, archetype: 'tank' },
        { x: 2120, y: 1000, archetype: 'tank' },
        { x: 2040, y: 1540, archetype: 'tank' },
        { x: 2360, y: 360, archetype: 'heavy' },
        { x: 2560, y: 460, archetype: 'sniper' },
        { x: 2360, y: 1580, archetype: 'heavy' },
        { x: 2560, y: 1660, archetype: 'grenadier' },
        { x: 2450, y: 820, archetype: 'rifleman' },
        { x: 2450, y: 1180, archetype: 'shotgun' },
      ],
    };
  })(),

  // =========================================================================
  // MULTIPLAYER ARENA: Symmetrical Tactical PvP / Co-op Map
  // =========================================================================
  pvp_crossfire: (() => {
    const alphaBase = buildRoom({
      x: 80,
      y: 420,
      w: 300,
      h: 440,
      floorStyle: 'blue_checker',
      openings: {
        east: [
          { offset: 70, width: 95, type: 'door' },
          { offset: 275, width: 95, type: 'door' },
        ],
        north: [{ offset: 95, width: 100, type: 'door' }],
        south: [{ offset: 95, width: 100, type: 'door' }],
      },
      props: [],
    });

    const bravoBase = buildRoom({
      x: 1420,
      y: 420,
      w: 300,
      h: 440,
      floorStyle: 'red_checker',
      openings: {
        west: [
          { offset: 70, width: 95, type: 'door' },
          { offset: 275, width: 95, type: 'door' },
        ],
        north: [{ offset: 95, width: 100, type: 'door' }],
        south: [{ offset: 95, width: 100, type: 'door' }],
      },
      props: [],
    });

    const midHall = buildRoom({
      x: 700,
      y: 440,
      w: 400,
      h: 400,
      floorStyle: 'wood_herringbone',
      openings: {
        north: [{ offset: 140, width: 120, type: 'door' }],
        south: [{ offset: 140, width: 120, type: 'door' }],
        west: [
          { offset: 60, width: 70, type: 'window' },
          { offset: 150, width: 100, type: 'door' },
          { offset: 270, width: 70, type: 'window' },
        ],
        east: [
          { offset: 60, width: 70, type: 'window' },
          { offset: 150, width: 100, type: 'door' },
          { offset: 270, width: 70, type: 'window' },
        ],
      },
      props: [],
    });

    return {
      id: 'pvp_crossfire',
      name: '十字交火競技場 (Multiplayer)',
      enName: 'Crossfire Arena',
      palette: 'arid_olive',
      width: 1800,
      height: 1280,
      story: '專為多人連線對戰與小隊生存設計的對稱戰術競技場。爭奪中央軍械室補給，擊敗對手奪取最高積分！',
      subNote: '支援 WebSocket 即時多人連線對戰（PvP 團隊死鬥 / 自由混戰）與 AI 模擬對戰！',
      playerSpawn: { x: 220, y: 640 },
      allySpawns: [],
      teamSpawns: {
        [TEAMS.ALPHA]: [
          { x: 210, y: 540 },
          { x: 210, y: 740 },
          { x: 240, y: 220 },
          { x: 240, y: 1060 },
        ],
        [TEAMS.BRAVO]: [
          { x: 1590, y: 540 },
          { x: 1590, y: 740 },
          { x: 1560, y: 220 },
          { x: 1560, y: 1060 },
        ],
        [TEAMS.FFA]: [
          { x: 210, y: 640 },
          { x: 1590, y: 640 },
          { x: 900, y: 160 },
          { x: 900, y: 1120 },
          { x: 460, y: 220 },
          { x: 1340, y: 220 },
          { x: 460, y: 1060 },
          { x: 1340, y: 1060 },
        ],
      },
      extractionZone: null,
      floors: [alphaBase.floor, bravoBase.floor, midHall.floor],
      obstacles: [
        ...alphaBase.obstacles,
        ...bravoBase.obstacles,
        ...midHall.obstacles,
        { x: 520, y: 250, w: 120, h: 34, type: OBSTACLE_TYPES.SANDBAG, hp: 200, maxHp: 200 },
        { x: 1160, y: 250, w: 120, h: 34, type: OBSTACLE_TYPES.SANDBAG, hp: 200, maxHp: 200 },
        { x: 520, y: 990, w: 120, h: 34, type: OBSTACLE_TYPES.SANDBAG, hp: 200, maxHp: 200 },
        { x: 1160, y: 990, w: 120, h: 34, type: OBSTACLE_TYPES.SANDBAG, hp: 200, maxHp: 200 },
        { x: 510, y: 550, w: 110, h: 180, type: OBSTACLE_TYPES.VEHICLE, variant: 'camo_truck' },
        { x: 1180, y: 550, w: 110, h: 180, type: OBSTACLE_TYPES.VEHICLE, variant: 'camo_truck' },
      ],
      foliage: [
        { x: 900, y: 250, r: 60 },
        { x: 900, y: 1030, r: 60 },
      ],
      pickups: [
        { x: 900, y: 640, type: PICKUP_TYPES.ARMOR, respawnSec: 15 },
        { x: 900, y: 170, type: PICKUP_TYPES.MEDKIT, respawnSec: 12 },
        { x: 900, y: 1110, type: PICKUP_TYPES.MEDKIT, respawnSec: 12 },
        { x: 460, y: 640, type: PICKUP_TYPES.AMMO, respawnSec: 14 },
        { x: 1340, y: 640, type: PICKUP_TYPES.AMMO, respawnSec: 14 },
      ],
      enemies: [],
    };
  })(),
};
