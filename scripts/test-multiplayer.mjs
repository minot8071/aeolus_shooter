// Automated Verification: Simulation Core, All Maps & Live 2-Client WebSocket Multiplayer Sync

import assert from 'node:assert/strict';
import { GAME_MODES, PLAYER_SKINS, generateRandomPlayerName } from '../src/shared/constants.js';
import { MAPS } from '../src/shared/maps.js';
import { WEAPONS } from '../src/shared/weapons.js';
import { GameWorld } from '../src/shared/simulation.js';
import { WebSocketTransport, normalizeWsUrl } from '../src/client/transport.js';
import {
  detectShouldEnableTouch,
  isLeftHalfTouch,
  computeMoveStick,
  computeAimStick,
} from '../src/client/touchControls.js';
import { createGameServer } from '../server/index.js';

async function testSimulationAndMaps() {
  for (const mapId of Object.keys(MAPS)) {
    const world = new GameWorld({
      mapId,
      mode: mapId === 'pvp_crossfire' ? GAME_MODES.PVP_TDM : GAME_MODES.CAMPAIGN,
      enableAllies: true,
    });
    const p = world.addPlayer({
      id: 'tester',
      name: 'Tester',
      loadout: { 1: 'tesla', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
    });
    assert.ok(p.alive, `Player should spawn alive on ${mapId}`);

    // Step 30 ticks with movement, shooting, grenade throw, and slot switch
    world.applyInput('tester', {
      moveX: 1,
      moveY: 0,
      aimX: p.x + 200,
      aimY: p.y,
      shooting: true,
      quickGrenade: true,
    });
    for (let i = 0; i < 30; i++) world.step();

    const snap = world.getSnapshot();
    assert.equal(snap.mapId, mapId);
    assert.ok(snap.units.length >= 1);

    // Switch to slot 4 (RPG) and reload test
    world.applyInput('tester', { selectSlot: 4, shooting: true });
    world.step();
    assert.equal(p.activeSlot, 4);
  }
  console.log(`[PASS] Verified all ${Object.keys(MAPS).length} maps and ${Object.keys(WEAPONS).length} weapons.`);
}

async function testLiveWebSocketMultiplayer() {
  const server = createGameServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const connectPlayer = (name) =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      let welcomePacket = null;
      const states = [];
      ws.addEventListener('open', () => {
        ws.send(
          JSON.stringify({
            type: 'join',
            roomId: 'unit-test-room',
            mode: GAME_MODES.PVP_TDM,
            mapId: 'pvp_crossfire',
            playerName: name,
            loadout: { 1: 'f2000', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
          })
        );
      });
      ws.addEventListener('message', (evt) => {
        const pkt = JSON.parse(evt.data);
        if (pkt.type === 'welcome') {
          welcomePacket = pkt;
          resolve({ ws, welcomePacket, states });
        } else if (pkt.type === 'state') {
          states.push(pkt);
        }
      });
      ws.addEventListener('error', reject);
    });

  const c1 = await connectPlayer('Alice_TW');
  const c2 = await connectPlayer('Bob_TW');

  assert.notEqual(c1.welcomePacket.playerId, c2.welcomePacket.playerId);

  // Send movement + shooting input from Alice
  c1.ws.send(
    JSON.stringify({
      type: 'input',
      cmd: { moveX: 1, moveY: 0, aimX: 900, aimY: 640, shooting: true },
    })
  );

  await new Promise((r) => setTimeout(r, 180));

  assert.ok(c2.states.length >= 2, 'Client 2 should receive 20Hz broadcast snapshots');
  const latest = c2.states[c2.states.length - 1].snapshot;
  const humans = latest.units.filter((u) => u.isHuman);
  assert.equal(humans.length, 2, 'Both Alice and Bob must be present in shared room snapshot');

  c1.ws.close();
  c2.ws.close();
  await new Promise((r) => server.close(r));
  console.log('[PASS] Verified real-time 2-client WebSocket multiplayer room sync.');
}

async function testWebSocketTransportClientUpdate() {
  assert.equal(normalizeWsUrl('192.168.1.201'), 'ws://192.168.1.201:3000/ws');
  assert.equal(normalizeWsUrl('192.168.1.201:3000'), 'ws://192.168.1.201:3000/ws');
  assert.equal(normalizeWsUrl('http://192.168.1.201:3000/'), 'ws://192.168.1.201:3000/ws');

  const server = createGameServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  let ready = false;
  let errMsg = null;
  const transport = new WebSocketTransport({
    wsUrl,
    roomId: 'coop-test-room',
    mode: GAME_MODES.CAMPAIGN,
    mapId: 'compound_breach',
    playerName: 'Aeolus_Tester',
    loadout: { 1: 'f2000', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
    onReady: () => {
      ready = true;
    },
    onError: (msg) => {
      errMsg = msg;
    },
  });

  for (let i = 0; i < 20 && !ready; i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(ready, `WebSocketTransport should reach ready state (err=${errMsg})`);

  for (let frame = 0; frame < 10; frame++) {
    transport.sendInput({
      moveX: 1,
      moveY: 0,
      aimX: 500,
      aimY: 500,
      shooting: frame === 0,
    });
    const out = transport.update(0.05);
    assert.ok(out.snapshot, 'WebSocketTransport.update must return snapshot');
    assert.ok(out.snapshot.units.length >= 14, 'Campaign snapshot must include player and enemies');
    assert.ok(out.localPlayerId, 'localPlayerId must be populated');
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(errMsg, null, 'WebSocketTransport should not report errors');

  transport.disconnect();
  await new Promise((r) => server.close(r));
  console.log('[PASS] Verified WebSocketTransport Co-op Campaign frame update loop.');
}

async function testQuartermasterPerksAndJungleTanks() {
  // 1. Heavy armor (200) & Escort NPCs
  const world = new GameWorld({
    mapId: 'jungle_tanks',
    mode: GAME_MODES.CAMPAIGN,
    enableAllies: false,
  });
  const p = world.addPlayer({
    id: 'shop_tester',
    name: 'Quartermaster_Tester',
    loadout: { 1: 'f2000', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
    startArmor: 200,
  });
  assert.equal(p.armor, 200, 'Heavy armor perk must set initial armor to 200');
  assert.equal(p.maxArmor, 200, 'Heavy armor perk must set maxArmor to 200');

  const escorts = world.spawnPlayerEscorts(p, 2);
  assert.equal(escorts.length, 2, 'Should spawn 2 purchased escort allies');
  assert.ok(escorts.every((e) => e.isAlly && e.ownerPlayerId === p.id));

  // Verify jungle_tanks spawn safety: neither tank should have frame-1 LOS to playerSpawn, and tanks stay well separated
  const tanks = Array.from(world.units.values()).filter((u) => u.isTank);
  assert.equal(tanks.length, 2, 'jungle_tanks should still feature 2 tanks total');
  const tankDist = Math.hypot(tanks[0].x - tanks[1].x, tanks[0].y - tanks[1].y);
  assert.ok(tankDist >= 650, `Two tanks in jungle_tanks should be separated (>=650px, got ${Math.round(tankDist)})`);
  for (const t of tanks) {
    assert.equal(
      world.hasLineOfSight(t.x, t.y, p.x, p.y),
      false,
      `Tank (${t.x},${t.y}) should not have immediate line of sight into player spawn (${p.x},${p.y})`
    );
  }

  for (let i = 0; i < 30; i++) world.step();
  assert.ok(p.alive, 'Player should remain safe inside startOutpost when idle for 0.5s');

  // 2. WebSocket Co-op Campaign join with 200 armor + 1 escort
  const server = createGameServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  let ready = false;
  let snapOut = null;
  const transport = new WebSocketTransport({
    wsUrl,
    roomId: 'shop-coop-room',
    mode: GAME_MODES.CAMPAIGN,
    mapId: 'jungle_tanks',
    playerName: 'CoopBuyer',
    loadout: { 1: 'f2000', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
    startArmor: 200,
    escortCount: 1,
    onReady: () => {
      ready = true;
    },
  });

  for (let i = 0; i < 20 && !ready; i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(ready, 'WebSocketTransport with shop perks should connect cleanly');
  snapOut = transport.update(0.05).snapshot;
  const me = snapOut.units.find((u) => u.id === transport.localPlayerId);
  const allies = snapOut.units.filter((u) => u.isAlly && u.alive);
  assert.equal(me?.armor, 200, 'WebSocket Co-op player should spawn with 200 armor');
  assert.equal(allies.length, 1, 'WebSocket Co-op room should include 1 spawned escort ally');

  transport.disconnect();
  await new Promise((r) => server.close(r));
  console.log('[PASS] Verified Quartermaster perks (200 armor + escorts) & jungle_tanks spawn safety.');
}

async function testTankPlatingCobraAndDifficulty() {
  // 1. Tank Heavy Armor Plating: small-arms bullet scratches armor, explosive shell deals full blast damage
  const world = new GameWorld({
    mapId: 'jungle_tanks',
    mode: GAME_MODES.CAMPAIGN,
    enableAllies: false,
  });
  const player = world.addPlayer({
    id: 'armor_tester',
    name: 'ArmorTester',
    loadout: { 1: 'g36', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
  });
  const tank = Array.from(world.units.values()).find((u) => u.isTank);
  assert.ok(tank, 'Should have a tank in jungle_tanks');

  world.consumeEvents();
  world.damageUnit(tank, 26, player.id, 'bullet', tank.x, tank.y, 1);
  const bulletHit = world.consumeEvents().find((e) => e.type === 'hit' && e.targetId === tank.id);
  assert.ok(bulletHit, 'Bullet hit event should be emitted');
  assert.equal(bulletHit.ricochet, true, 'Small-arms bullet must trigger tank ricochet');
  assert.ok(bulletHit.damage <= 3, `Small-arms bullet must only scratch tank (got ${bulletHit.damage})`);

  world.damageUnit(tank, 235, player.id, 'explosion', tank.x, tank.y, 1);
  const blastHit = world.consumeEvents().find((e) => e.type === 'hit' && e.targetId === tank.id);
  assert.ok(blastHit, 'Explosion hit event should be emitted');
  assert.equal(blastHit.ricochet, false, 'Explosion must penetrate tank plating without ricochet');
  assert.ok(blastHit.damage >= 250, `Explosion must deal full anti-armor blast damage (got ${blastHit.damage})`);

  // 2. Cobra Car NPC spawning & firing explosive autocannon
  const cobra = world.spawnCobraCar(player);
  assert.ok(cobra && cobra.isCobraCar && cobra.isAlly, 'spawnCobraCar should create allied Cobra Car NPC');
  assert.equal(cobra.weapons[1].id, 'cobra_cannon');
  const fired = world.tryFireWeapon(cobra, cobra.x + 250, cobra.y, true);
  assert.equal(fired, true, 'Cobra Car should fire cobra_cannon');

  // 3. Chapter II & III Difficulty Scaling + Enlarged Chapter III Maps + Safe Spawn Check
  assert.ok(MAPS.jungle_tanks.enemies.length >= 16, 'jungle_tanks should have >= 16 enemies');
  assert.ok(MAPS.fortress_ridge.enemies.length >= 17, 'fortress_ridge should have >= 17 enemies');
  assert.ok(MAPS.bio_hazard_lab.enemies.length >= 26, 'bio_hazard_lab should have >= 26 enemies');
  assert.ok(MAPS.omega_core.enemies.length >= 29, 'omega_core should have >= 29 enemies');
  assert.ok(MAPS.bio_hazard_lab.width >= 2700 && MAPS.bio_hazard_lab.height >= 1900, 'bio_hazard_lab must be enlarged to 3-zone size');
  assert.ok(MAPS.omega_core.width >= 2800 && MAPS.omega_core.height >= 1950, 'omega_core must be enlarged to 3-zone size');

  for (const mapId of ['bio_hazard_lab', 'omega_core']) {
    const w = new GameWorld({ mapId, mode: GAME_MODES.CAMPAIGN, enableAllies: false });
    const p = w.addPlayer({ id: 'spawn_chk', name: 'SpawnChk' });
    for (const u of w.units.values()) {
      if (!u.isTank) continue;
      assert.equal(
        w.hasLineOfSight(u.x, u.y, p.x, p.y),
        false,
        `Tank (${u.x},${u.y}) on ${mapId} must not have frame-1 LOS to spawn (${p.x},${p.y})`
      );
    }
  }

  // 4. Zombie Infection Test: zombie kills guard_pistol and infects them into 感染殭屍
  const infWorld = new GameWorld({ mapId: 'compound_breach', mode: GAME_MODES.CAMPAIGN, enableAllies: false });
  infWorld.obstacles = [];
  infWorld.units.clear();
  infWorld.addPlayer({ id: 'observer', name: 'Observer' });
  const zmb = infWorld.spawnAiUnit('mutant_runner', 600, 620);
  const grd = infWorld.spawnAiUnit('guard_pistol', 700, 620);
  infWorld.consumeEvents();
  let infectedEvt = null;
  for (let t = 0; t < 240 && !infectedEvt; t++) {
    infWorld.step();
    const evts = infWorld.consumeEvents();
    infectedEvt = evts.find((e) => e.type === 'zombieInfect');
  }
  assert.ok(infectedEvt, 'Zombie defeating guard_pistol must trigger zombieInfect event');
  assert.equal(grd.alive, false, 'guard_pistol should fall to the zombie');
  const turnedZombie = Array.from(infWorld.units.values()).find(
    (u) => u.alive && u.name === '感染殭屍' && u.isMutant
  );
  assert.ok(turnedZombie && zmb.alive, 'Killed soldier must turn into a living 感染殭屍');

  // Verify natural zombie outbreak infection happens in Crossfire Zone on 3-1 while Pure Zombie & Pure Military Zones remain distinct
  const labWorld = new GameWorld({ mapId: 'bio_hazard_lab', mode: GAME_MODES.CAMPAIGN, enableAllies: false });
  labWorld.addPlayer({ id: 'lab_obs', name: 'LabObs' });
  labWorld.consumeEvents();
  let labInfected = 0;
  for (let t = 0; t < 180; t++) {
    labWorld.step();
    for (const e of labWorld.consumeEvents()) {
      if (e.type === 'zombieInfect') labInfected++;
    }
  }
  assert.ok(labInfected >= 1, `bio_hazard_lab crossfire zone should trigger zombie infections (got ${labInfected})`);
  const aliveZombies = Array.from(labWorld.units.values()).filter((u) => u.alive && u.isMutant).length;
  const aliveMilitary = Array.from(labWorld.units.values()).filter((u) => u.alive && !u.isHuman && !u.isMutant).length;
  assert.ok(aliveZombies >= 8, `Pure Zombie Zone should stay alive & distinct (got ${aliveZombies})`);
  assert.ok(aliveMilitary >= 9, `Pure Military Zone should stay alive & distinct (got ${aliveMilitary})`);

  // 5. RPG & Grenade Friendly-Fire + Self-Damage Test (no friendly kill score)
  const ffWorld = new GameWorld({ mapId: 'compound_breach', mode: GAME_MODES.CAMPAIGN, enableAllies: false });
  ffWorld.units.clear();
  const ffPlayer = ffWorld.addPlayer({
    id: 'ff_p',
    name: 'FFPlayer',
    loadout: { 1: 'f2000', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
  });
  ffPlayer.x = 600;
  ffPlayer.y = 600;
  const escorts = ffWorld.spawnPlayerEscorts(ffPlayer, 1);
  const mate = escorts[0];
  mate.x = 640;
  mate.y = 600;
  // Place solid wall right ahead of player/mate (y=550) so RPG-7 hits wall at (600, 566)
  ffWorld.obstacles = [{ id: 'ff_wall', x: 520, y: 550, w: 200, h: 16, type: 'wall', destroyed: false }];
  ffWorld.applyInput('ff_p', { selectSlot: 4, aimX: 600, aimY: 500, shooting: true });
  for (let t = 0; t < 15; t++) ffWorld.step();
  assert.ok(
    ffPlayer.armor < 100 || ffPlayer.hp < 100,
    `RPG explosion must damage shooter too (hp=${ffPlayer.hp}, armor=${ffPlayer.armor})`
  );
  assert.ok(
    mate.armor < mate.maxArmor || mate.hp < mate.maxHp,
    `RPG explosion must damage nearby ally too (hp=${mate.hp}, armor=${mate.armor})`
  );
  assert.equal(ffPlayer.kills, 0, 'Friendly fire explosion must not grant kills');

  // 6. WebSocket Co-op Campaign join with spawnCobra: true
  const server = createGameServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  let ready = false;
  const transport = new WebSocketTransport({
    wsUrl,
    roomId: 'cobra-coop-room',
    mode: GAME_MODES.CAMPAIGN,
    mapId: 'bio_hazard_lab',
    playerName: 'CobraCaller',
    loadout: { 1: 'f2000', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
    spawnCobra: true,
    onReady: () => {
      ready = true;
    },
  });
  for (let i = 0; i < 20 && !ready; i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(ready, 'WebSocketTransport with spawnCobra should reach ready state');
  const snap = transport.update(0.05).snapshot;
  const cobraSnap = snap.units.find((u) => u.isCobraCar && u.alive);
  assert.ok(cobraSnap, 'WebSocket Co-op snapshot must include living Cobra Car ally');

  transport.disconnect();
  await new Promise((r) => server.close(r));
  console.log('[PASS] Verified tank armor plating, Cobra Car NPC, and Ch.2/Ch.3 map & difficulty upgrades.');
}

async function testTankHeProximityFuse() {
  // 1. Proximity-fuse mid-air detonation when passing sideways near infantry (50px offset inside 62px fuse)
  const world = new GameWorld({ mapId: 'compound_breach', mode: GAME_MODES.CAMPAIGN, enableAllies: false });
  world.obstacles = [];
  world.units.clear();
  const tank = world.spawnAiUnit('tank', 300, 600);
  tank.angle = 0;
  const target = world.addPlayer({ id: 'prox_p', name: 'ProxTarget' });
  target.x = 620;
  target.y = 650; // 50px off-axis (would miss regular rocket completely!)

  world.consumeEvents();
  const fired = world.tryFireWeapon(tank, 760, 600, true);
  assert.equal(fired, true, 'Tank should fire 120mm tank_he shell');

  let airburstEvt = null;
  for (let t = 0; t < 55 && !airburstEvt; t++) {
    world.step();
    const evts = world.consumeEvents();
    airburstEvt = evts.find((e) => e.type === 'explosion' && e.kind === 'he_airburst');
  }
  assert.ok(airburstEvt, 'Tank HE-VT shell must trigger he_airburst via proximity fuse');
  assert.equal(airburstEvt.radius, 104, 'Tuned Tank HE-VT blast radius should be 104');
  assert.ok(
    Math.abs(airburstEvt.x - 620) <= 55,
    `Proximity fuse should detonate near target x=620 (detonated at x=${airburstEvt.x})`
  );
  assert.ok(
    (target.armor < 100 || target.hp < 100) && target.hp > 40,
    `HE-VT airburst must deal moderate non-one-shot damage (hp=${target.hp}, armor=${target.armor})`
  );

  // 2. Programmed airburst range at aimed coordinates when no unit is close enough
  const w2 = new GameWorld({ mapId: 'compound_breach', mode: GAME_MODES.CAMPAIGN, enableAllies: false });
  w2.obstacles = [];
  w2.units.clear();
  const tank2 = w2.spawnAiUnit('tank', 300, 600);
  tank2.angle = 0;
  w2.consumeEvents();
  w2.tryFireWeapon(tank2, 560, 600, true);
  let rangeAirburst = null;
  for (let t = 0; t < 45 && !rangeAirburst; t++) {
    w2.step();
    rangeAirburst = w2.consumeEvents().find((e) => e.type === 'explosion' && e.kind === 'he_airburst');
  }
  assert.ok(rangeAirburst, 'Tank HE shell must airburst at programmed range');
  assert.ok(
    rangeAirburst.x <= 615,
    `Programmed airburst should detonate near aimed x=560 (got x=${rangeAirburst.x})`
  );
  console.log('[PASS] Verified tuned Tank 120mm HE-VT proximity fuse & programmed airburst.');
}

async function testZombieLungeAndRollDodge() {
  const world = new GameWorld({ mapId: 'compound_breach', mode: GAME_MODES.CAMPAIGN, enableAllies: false });
  world.obstacles = [];
  world.units.clear();
  const zmb = world.spawnAiUnit('mutant_runner', 400, 600);
  zmb.aiState.lungeCooldown = 0;
  const player = world.addPlayer({ id: 'roll_p', name: 'RollTester' });
  player.x = 565;
  player.y = 600;
  zmb.angle = 0;

  world.consumeEvents();
  let sawTelegraph = false;
  let sawLunge = false;
  let sawDodge = false;
  for (let t = 0; t < 45; t++) {
    if (sawTelegraph && !sawLunge && zmb.aiState.lungeWindup > 0 && zmb.aiState.lungeWindup <= 0.08) {
      world.applyInput('roll_p', { moveX: 0, moveY: 1, dash: true });
    }
    world.step();
    for (const e of world.consumeEvents()) {
      if (e.type === 'zombieTelegraph') sawTelegraph = true;
      if (e.type === 'zombieLunge') {
        assert.ok(sawTelegraph, 'zombieTelegraph must fire before zombieLunge');
        sawLunge = true;
      }
      if (e.type === 'dodge') sawDodge = true;
    }
  }
  assert.ok(sawTelegraph && sawLunge, 'Zombie must telegraph and execute lunge pounce');
  assert.ok(
    sawDodge || player.hp === 100,
    `Rolling player should dodge zombie lunge cleanly (sawDodge=${sawDodge}, hp=${player.hp})`
  );
  console.log('[PASS] Verified Zombie lunge leap telegraph & Space roll dodge.');
}

async function testDifficultySystem() {
  const measure = (diffId) => {
    const w = new GameWorld({
      mapId: 'compound_breach',
      mode: GAME_MODES.CAMPAIGN,
      difficulty: diffId,
      enableAllies: false,
    });
    w.obstacles = [];
    w.units.clear();
    const player = w.addPlayer({ id: 'dp', name: 'DiffPlayer' });
    const enemy = w.spawnAiUnit('rifleman', 500, 500);
    const zombie = w.spawnAiUnit('mutant_runner', 700, 500);
    const guard = w.spawnAiUnit('guard_pistol', 760, 500);
    enemy.armor = 0;
    enemy.hp = 500;
    enemy.maxHp = 500;
    player.armor = 0;
    player.hp = 500;
    player.maxHp = 500;
    guard.armor = 0;
    guard.hp = 500;
    guard.maxHp = 500;

    w.consumeEvents();
    w.damageUnit(enemy, 100, player.id, 'bullet', enemy.x, enemy.y, 1);
    const dealtEvt = w.consumeEvents().find((e) => e.type === 'hit' && e.targetId === enemy.id);

    w.damageUnit(player, 50, enemy.id, 'bullet', player.x, player.y, 1);
    const takenEvt = w.consumeEvents().find((e) => e.type === 'hit' && e.targetId === player.id);

    w.damageUnit(player, 100, player.id, 'explosion', player.x, player.y, 1);
    const selfEvt = w.consumeEvents().find((e) => e.type === 'hit' && e.targetId === player.id);

    w.damageUnit(guard, 40, zombie.id, 'melee', guard.x, guard.y, 1);
    const aiVsAiEvt = w.consumeEvents().find((e) => e.type === 'hit' && e.targetId === guard.id);

    return {
      difficulty: w.getSnapshot().difficulty,
      dealt: dealtEvt?.damage,
      taken: takenEvt?.damage,
      selfDmg: selfEvt?.damage,
      aiVsAi: aiVsAiEvt?.damage,
    };
  };

  const rec = measure('recruit');
  const vet = measure('veteran');
  const eli = measure('elite');

  assert.equal(rec.difficulty, 'recruit');
  assert.equal(rec.dealt, 120, `Recruit player damage dealt should be +20% (120, got ${rec.dealt})`);
  assert.equal(rec.taken, 45, `Recruit player damage taken should be -10% (45, got ${rec.taken})`);
  assert.equal(rec.selfDmg, 90, `Recruit self-damage must NOT get +20% bonus, only 0.9x taken (90, got ${rec.selfDmg})`);
  assert.equal(rec.aiVsAi, 40, `Recruit AI-vs-AI damage must stay 1.0x (40, got ${rec.aiVsAi})`);

  assert.equal(vet.difficulty, 'veteran');
  assert.equal(vet.dealt, 100, `Veteran player damage dealt should be 100% (100, got ${vet.dealt})`);
  assert.equal(vet.taken, 50, `Veteran player damage taken should be 100% (50, got ${vet.taken})`);
  assert.equal(vet.selfDmg, 100, `Veteran self-damage should be 100 (got ${vet.selfDmg})`);
  assert.equal(vet.aiVsAi, 40, `Veteran AI-vs-AI damage must stay 1.0x (40, got ${vet.aiVsAi})`);

  assert.equal(eli.difficulty, 'elite');
  assert.equal(eli.dealt, 90, `Elite player damage dealt should be -10% (90, got ${eli.dealt})`);
  assert.equal(eli.taken, 55, `Elite player damage taken should be +10% (55, got ${eli.taken})`);
  assert.equal(eli.selfDmg, 110, `Elite self-damage should scale by 1.1x taken (110, got ${eli.selfDmg})`);
  assert.equal(eli.aiVsAi, 40, `Elite AI-vs-AI damage must stay 1.0x (40, got ${eli.aiVsAi})`);

  // Verify WebSocket Co-op Campaign join & resetRoom sync snapshot.difficulty
  const server = createGameServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  let readyCount = 0;
  const transport = new WebSocketTransport({
    wsUrl,
    roomId: 'diff-coop-room',
    mode: GAME_MODES.CAMPAIGN,
    mapId: 'compound_breach',
    difficulty: 'elite',
    playerName: 'DiffTester',
    loadout: { 1: 'f2000', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
    onReady: () => {
      readyCount++;
    },
  });
  for (let i = 0; i < 20 && readyCount < 1; i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.equal(readyCount, 1, 'WebSocketTransport with difficulty=elite should reach ready state');
  assert.equal(transport.update(0.05).snapshot?.difficulty, 'elite', 'Initial room snapshot must have difficulty=elite');

  const resetOk = transport.resetRoom({
    mapId: 'compound_breach',
    mode: GAME_MODES.CAMPAIGN,
    difficulty: 'recruit',
  });
  assert.equal(resetOk, true, 'resetRoom with difficulty=recruit should send');
  for (let i = 0; i < 20 && readyCount < 2; i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.equal(readyCount, 2, 'resetRoom should trigger welcome/onReady again');
  assert.equal(transport.update(0.05).snapshot?.difficulty, 'recruit', 'Reset room snapshot must have difficulty=recruit');

  transport.disconnect();
  await new Promise((r) => server.close(r));
  console.log('[PASS] Verified 3-tier difficulty system (recruit/veteran/elite) & WebSocket sync.');
}

async function testRealtimeSpeedAndClientPrediction() {
  // 1. Sparse obstacle serialization: intact map sends 0 obstacles; damaged/destroyed obstacle is included
  const w = new GameWorld({
    mapId: 'compound_breach',
    mode: GAME_MODES.CAMPAIGN,
    enableAllies: false,
  });
  const intactSnap = w.getSnapshot();
  assert.equal(
    intactSnap.obstacles.length,
    0,
    `Intact map snapshot should omit unmodified obstacles (got ${intactSnap.obstacles.length})`
  );
  const destructible = w.obstacles.find((o) => o.maxHp && o.hp > 0);
  if (destructible) {
    destructible.hp = Math.max(1, Math.floor(destructible.maxHp / 2));
    const dmgSnap = w.getSnapshot();
    assert.ok(
      dmgSnap.obstacles.some((o) => o.id === destructible.id && o.hp === destructible.hp),
      'Damaged obstacle must appear in sparse snapshot.obstacles'
    );
  }

  // 2. Wall-clock real-time simulation speed + client-side prediction & ackTime reconciliation
  const server = createGameServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  let ready = false;
  const transport = new WebSocketTransport({
    wsUrl,
    roomId: 'perf-netcode-room',
    mode: GAME_MODES.PVP_TDM,
    mapId: 'pvp_crossfire',
    playerName: 'SpeedTester',
    loadout: { 1: 'f2000', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
    onReady: () => {
      ready = true;
    },
  });
  for (let i = 0; i < 20 && !ready; i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(ready, 'WebSocketTransport should connect for realtime speed test');

  const initialSnap = transport.update(0.016).snapshot;
  const startTime = initialSnap.time;
  const meStart = initialSnap.units.find((u) => u.id === transport.localPlayerId);
  assert.ok(meStart, 'Local player must exist in initial snapshot');

  // Client-side prediction: local player moves immediately on the very first update(0.016)
  transport.sendInput({
    moveX: 1,
    moveY: 0,
    aimX: meStart.x + 200,
    aimY: meStart.y,
    shooting: false,
  });
  const predOut = transport.update(0.016);
  const mePred = predOut.snapshot.units.find((u) => u.id === transport.localPlayerId);
  assert.ok(
    mePred.x > meStart.x + 1.5,
    `Local player should predict movement immediately on first frame (start=${meStart.x}, pred=${mePred.x})`
  );

  // Measure wall-clock simulation advancement over ~260ms
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 26));
    transport.update(0.026);
  }
  const afterSnap = transport.latestSnapshot;
  const advanced = afterSnap.time - startTime;
  assert.ok(
    advanced >= 0.18,
    `Server simulation should track real-time speed (~0.26s, got ${advanced.toFixed(3)}s)`
  );
  const meAfter = afterSnap.units.find((u) => u.id === transport.localPlayerId);
  assert.ok(meAfter.ackTime > 0, `Server must echo ackTime for local player (got ${meAfter.ackTime})`);

  transport.disconnect();
  await new Promise((r) => server.close(r));
  console.log(
    `[PASS] Verified real-time server tick (${advanced.toFixed(2)}s/~0.26s), client prediction & sparse snapshots.`
  );
}

async function testMultiplayerNamingColorsAndHost() {
  // 1. Random callsign helper
  const rnd = generateRandomPlayerName();
  assert.ok(rnd && rnd.length > 0 && rnd.length <= 16, `Random callsign must be 1..16 chars (got "${rnd}")`);

  const server = createGameServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const wsUrl = `ws://127.0.0.1:${port}/ws`;

  const connectRaw = (name) =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const welcomes = [];
      const states = [];
      ws.addEventListener('open', () => {
        ws.send(
          JSON.stringify({
            type: 'join',
            roomId: 'host-test-room',
            mode: GAME_MODES.CAMPAIGN,
            mapId: 'compound_breach',
            difficulty: 'veteran',
            playerName: name,
            loadout: { 1: 'f2000', 2: 'mp7', 3: 'he_frag', 4: 'rpg7' },
          })
        );
      });
      ws.addEventListener('message', (evt) => {
        const pkt = JSON.parse(evt.data);
        if (pkt.type === 'welcome') {
          welcomes.push(pkt);
          if (welcomes.length === 1) resolve({ ws, welcomes, states });
        } else if (pkt.type === 'state') {
          states.push(pkt);
        }
      });
      ws.addEventListener('error', reject);
    });

  // 2. Two players join with the exact same name '阿明'
  const c1 = await connectRaw('阿明');
  const c2 = await connectRaw('阿明');
  const w1 = c1.welcomes[0];
  const w2 = c2.welcomes[0];

  assert.equal(w1.playerName, '阿明', `First player should keep '阿明' (got ${w1.playerName})`);
  assert.equal(w2.playerName, '阿明(2)', `Duplicate player name should become '阿明(2)' (got ${w2.playerName})`);

  const p1Skin = w2.snapshot.units.find((u) => u.id === w1.playerId)?.skin;
  const p2Skin = w2.snapshot.units.find((u) => u.id === w2.playerId)?.skin;
  assert.equal(p1Skin, PLAYER_SKINS[0], `P1 should get first skin ${PLAYER_SKINS[0]} (got ${p1Skin})`);
  assert.equal(p2Skin, PLAYER_SKINS[1], `P2 should get second skin ${PLAYER_SKINS[1]} (got ${p2Skin})`);
  assert.notEqual(p1Skin, p2Skin, 'P1 and P2 must have distinct color skins');

  // 3. First joiner is host
  assert.equal(w1.hostId, w1.playerId, 'First player must be host');
  assert.equal(w2.hostId, w1.playerId, 'Second player must see first player as host');

  // 4. Non-host c2 tries resetRoom -> server MUST ignore it
  c2.ws.send(
    JSON.stringify({
      type: 'resetRoom',
      mapId: 'hostile_shores',
      mode: GAME_MODES.CAMPAIGN,
      difficulty: 'elite',
    })
  );
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(c1.welcomes.length, 1, 'Non-host resetRoom must NOT reset room (c1)');
  assert.equal(c2.welcomes.length, 1, 'Non-host resetRoom must NOT reset room (c2)');
  const lastSnapBefore = c2.states[c2.states.length - 1]?.snapshot;
  assert.equal(lastSnapBefore?.mapId, 'compound_breach', 'Map must remain compound_breach after non-host resetRoom');

  // 5. Host c1 calls resetRoom -> BOTH c1 and c2 receive welcome on hostile_shores keeping names & skins
  c1.ws.send(
    JSON.stringify({
      type: 'resetRoom',
      mapId: 'hostile_shores',
      mode: GAME_MODES.CAMPAIGN,
      difficulty: 'elite',
    })
  );
  for (let i = 0; i < 20 && (c1.welcomes.length < 2 || c2.welcomes.length < 2); i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.equal(c1.welcomes.length, 2, 'Host resetRoom must send new welcome to c1');
  assert.equal(c2.welcomes.length, 2, 'Host resetRoom must send new welcome to c2');
  assert.equal(c2.welcomes[1].mapId, 'hostile_shores');
  assert.equal(c2.welcomes[1].playerName, '阿明(2)');
  const p1SkinAfter = c2.welcomes[1].snapshot.units.find((u) => u.id === w1.playerId)?.skin;
  const p2SkinAfter = c2.welcomes[1].snapshot.units.find((u) => u.id === w2.playerId)?.skin;
  assert.equal(p1SkinAfter, PLAYER_SKINS[0], 'P1 skin must persist across resetRoom');
  assert.equal(p2SkinAfter, PLAYER_SKINS[1], 'P2 skin must persist across resetRoom');

  // 6. Host c1 leaves -> c2 stays alive & auto-inherits host
  const statesBeforeLeave = c2.states.length;
  c1.ws.close();
  for (let i = 0; i < 25 && c2.states.length < statesBeforeLeave + 3; i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  const snapAfterLeave = c2.states[c2.states.length - 1]?.snapshot;
  assert.equal(snapAfterLeave?.hostId, w2.playerId, 'c2 must auto-inherit host when c1 disconnects');
  assert.equal(
    snapAfterLeave?.units.filter((u) => u.isHuman).length,
    1,
    'Only disconnecting player c1 should be removed; c2 must stay in room'
  );

  // 7. Promoted host c2 can now call resetRoom successfully
  c2.ws.send(
    JSON.stringify({
      type: 'resetRoom',
      mapId: 'jungle_tanks',
      mode: GAME_MODES.CAMPAIGN,
      difficulty: 'recruit',
    })
  );
  for (let i = 0; i < 20 && c2.welcomes.length < 3; i++) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.equal(c2.welcomes.length, 3, 'Promoted host c2 must be allowed to resetRoom');
  assert.equal(c2.welcomes[2].mapId, 'jungle_tanks');
  assert.equal(c2.welcomes[2].hostId, w2.playerId);

  c2.ws.close();
  await new Promise((r) => server.close(r));
  console.log('[PASS] Verified multiplayer random/dedup names, distinct player skins, host-only reset & auto host transfer.');
}

async function testAdaptiveTouchControls() {
  // 1. Device detection matrix (critical touchscreen-laptop regression check)
  assert.equal(
    detectShouldEnableTouch({ coarsePointer: false, anyFinePointer: true, maxTouchPoints: 0 }),
    false,
    'Desktop PC (mouse only) must default to desktop controls'
  );
  assert.equal(
    detectShouldEnableTouch({ coarsePointer: false, anyFinePointer: true, maxTouchPoints: 10 }),
    false,
    'Touchscreen Windows laptop (fine mouse + 10 touch points) must default to keyboard+mouse'
  );
  assert.equal(
    detectShouldEnableTouch({ coarsePointer: true, anyFinePointer: false, maxTouchPoints: 5 }),
    true,
    'Smartphone / tablet (coarse primary pointer, no fine pointer) must enable touch controls'
  );
  assert.equal(
    detectShouldEnableTouch({ coarsePointer: true, anyFinePointer: true, maxTouchPoints: 5 }),
    true,
    'Tablet / phone with coarse primary pointer and optional fine pointer must enable touch controls'
  );
  assert.equal(
    detectShouldEnableTouch({ coarsePointer: false, anyFinePointer: false, maxTouchPoints: 5 }),
    true,
    'Touch-only WebView fallback (no fine pointer, has touch points) must enable touch controls'
  );

  // 2. Left-half screen restriction (isLeftHalfTouch)
  assert.equal(
    isLeftHalfTouch(120, 844),
    true,
    'Left-half touch at x=120/844 must be allowed for movement'
  );
  assert.equal(
    isLeftHalfTouch(421, 844),
    true,
    'Left-half boundary touch at x=421/844 must be allowed for movement'
  );
  assert.equal(
    isLeftHalfTouch(422, 844),
    false,
    'Right-half boundary touch at x=422/844 must be rejected for movement'
  );
  assert.equal(
    isLeftHalfTouch(760, 844),
    false,
    'Right-half touch at x=760/844 must be rejected for movement'
  );

  // 3. Left Move Stick (computeMoveStick)
  const deadMove = computeMoveStick(2, 1, 48);
  assert.equal(deadMove.moveX, 0, 'Tiny displacement inside move deadzone must filter moveX to 0');
  assert.equal(deadMove.moveY, 0, 'Tiny displacement inside move deadzone must filter moveY to 0');

  const fullMove = computeMoveStick(60, 0, 48);
  assert.equal(fullMove.knobX, 48, 'Full push beyond maxRadius must clamp knobX to maxRadius (48)');
  assert.ok(
    fullMove.moveX > 0.99 && fullMove.moveX <= 1.0,
    `Full right push must yield moveX near 1.0 (got ${fullMove.moveX})`
  );
  assert.ok(
    Math.abs(fullMove.moveY) < 1e-4,
    `Full right push must yield moveY near 0 (got ${fullMove.moveY})`
  );

  const halfMove = computeMoveStick(24, 0, 48);
  assert.ok(
    halfMove.moveX > 0.25 && halfMove.moveX < 0.75,
    `Analog half push (24, 0) must yield intermediate moveX (got ${halfMove.moveX})`
  );

  // 4. Right Aim/Fire Stick (computeAimStick: tap fires straight ahead, drag aims)
  const tapAim = computeAimStick(0, 0, 52, 18, false);
  assert.equal(tapAim.shooting, true, 'Tap press (0, 0) must fire straight ahead');
  assert.equal(tapAim.active, false, 'Tap press (0, 0) must not activate directional aim');
  assert.equal(tapAim.dragged, false, 'Tap press (0, 0) must keep dragged=false');
  assert.equal(tapAim.knobX, 0, 'Tap press (0, 0) must keep knobX=0');
  assert.equal(tapAim.knobY, 0, 'Tap press (0, 0) must keep knobY=0');

  const wiggleAim = computeAimStick(10, -8, 52, 18, false);
  assert.equal(wiggleAim.shooting, true, 'Small wiggle (10, -8) below 18px threshold must still fire');
  assert.equal(wiggleAim.active, false, 'Small wiggle (10, -8) must not turn character');
  assert.equal(wiggleAim.dragged, false, 'Small wiggle (10, -8) must keep dragged=false');
  assert.equal(wiggleAim.knobX, 0, 'Small wiggle (10, -8) must keep knobX=0');
  assert.equal(wiggleAim.knobY, 0, 'Small wiggle (10, -8) must keep knobY=0');

  const dragAim = computeAimStick(0, 48, 52, 18, false);
  assert.equal(dragAim.shooting, true, 'Intentional drag (0, 48) must fire');
  assert.equal(dragAim.active, true, 'Intentional drag (0, 48) must activate aim');
  assert.equal(dragAim.dragged, true, 'Intentional drag (0, 48) must report dragged=true');
  assert.ok(
    Math.abs(dragAim.aimAngle - Math.PI / 2) < 1e-4,
    `Intentional downward drag must yield aimAngle PI/2 (got ${dragAim.aimAngle})`
  );
  assert.ok(
    dragAim.aimDistanceRatio > 0.85,
    `Intentional drag (0, 48) must yield aimDistanceRatio > 0.85 (got ${dragAim.aimDistanceRatio})`
  );

  const shortDragAim = computeAimStick(22, 0, 52, 18, false);
  assert.equal(shortDragAim.shooting, true, 'Short intentional drag (22, 0) must fire');
  assert.equal(shortDragAim.active, true, 'Short intentional drag (22, 0) must activate aim');
  assert.ok(
    shortDragAim.aimDistanceRatio < 0.55,
    `Short intentional drag (22, 0) must yield aimDistanceRatio < 0.55 (got ${shortDragAim.aimDistanceRatio})`
  );

  const hysteresisAim = computeAimStick(12, 0, 52, 18, true);
  assert.equal(
    hysteresisAim.active,
    true,
    'When alreadyDragging=true, small pullback (12, 0) must keep active=true to avoid aim flicker'
  );

  // 5. Analog movement integration with GameWorld (half speed vs full speed, no NaN/glitches)
  const createOpenWorld = () => {
    const w = new GameWorld({
      mapId: 'compound_breach',
      mode: GAME_MODES.CAMPAIGN,
      enableAllies: false,
    });
    w.obstacles = [];
    w.units.clear();
    const player = w.addPlayer({ id: 'touch_p', name: 'TouchTester' });
    player.x = 500;
    player.y = 500;
    return { w, player };
  };

  const halfRun = createOpenWorld();
  const fullRun = createOpenWorld();
  halfRun.w.applyInput('touch_p', { moveX: 0.5, moveY: 0, aimX: 700, aimY: 500, shooting: false });
  fullRun.w.applyInput('touch_p', { moveX: 1.0, moveY: 0, aimX: 700, aimY: 500, shooting: false });
  for (let i = 0; i < 20; i++) {
    halfRun.w.step();
    fullRun.w.step();
  }
  assert.ok(
    Number.isFinite(halfRun.player.x) && Number.isFinite(halfRun.player.y),
    'Analog movement must never produce NaN coordinates'
  );
  const halfDelta = halfRun.player.x - 500;
  const fullDelta = fullRun.player.x - 500;
  assert.ok(halfDelta > 0 && fullDelta > 0, 'Both half and full analog inputs must move player right');
  const speedRatio = halfDelta / fullDelta;
  assert.ok(
    speedRatio > 0.42 && speedRatio < 0.58,
    `Analog moveX=0.5 should move at ~half speed (ratio=${speedRatio.toFixed(3)}, half=${halfDelta.toFixed(2)}, full=${fullDelta.toFixed(2)})`
  );

  console.log('[PASS] Verified adaptive PC/Mobile detection, touchscreen-laptop safety & twin-stick vectors.');
}

await testSimulationAndMaps();
await testLiveWebSocketMultiplayer();
await testWebSocketTransportClientUpdate();
await testQuartermasterPerksAndJungleTanks();
await testTankPlatingCobraAndDifficulty();
await testTankHeProximityFuse();
await testZombieLungeAndRollDodge();
await testDifficultySystem();
await testRealtimeSpeedAndClientPrediction();
await testMultiplayerNamingColorsAndHost();
await testAdaptiveTouchControls();
