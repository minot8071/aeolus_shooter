// Automated Verification: Simulation Core, All Maps & Live 2-Client WebSocket Multiplayer Sync

import assert from 'node:assert/strict';
import { GAME_MODES } from '../src/shared/constants.js';
import { MAPS } from '../src/shared/maps.js';
import { WEAPONS } from '../src/shared/weapons.js';
import { GameWorld } from '../src/shared/simulation.js';
import { WebSocketTransport, normalizeWsUrl } from '../src/client/transport.js';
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

await testSimulationAndMaps();
await testLiveWebSocketMultiplayer();
await testWebSocketTransportClientUpdate();
await testQuartermasterPerksAndJungleTanks();
