// Unified Network Transport Layer
// - LocalTransport: Zero-latency in-browser simulation for Campaign / Bot PvP / Co-op
// - WebSocketTransport: Live multiplayer client connecting to Node.js Authoritative Server

import {
  DEFAULT_DIFFICULTY,
  DT,
  GAME_MODES,
  OBSTACLE_TYPES,
  TEAMS,
  normalizeDifficulty,
} from '../shared/constants.js';
import { GameWorld } from '../shared/simulation.js';
import { MAPS } from '../shared/maps.js';
import { WEAPONS } from '../shared/weapons.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerpAngle(from, to, t) {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * t;
}

function resolvePredictedCollisions(pos, radius, mapDef, destroyedIds) {
  if (!mapDef) return;
  const obstacles = mapDef.obstacles || [];
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < obstacles.length; i++) {
      if (destroyedIds && destroyedIds.has(`obs_${i}`)) continue;
      const obs = obstacles[i];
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
  pos.x = clamp(pos.x, radius + 8, mapDef.width - radius - 8);
  pos.y = clamp(pos.y, radius + 8, mapDef.height - radius - 8);
}

function hitsSolidObstacle(x, y, mapDef, destroyedIds) {
  if (!mapDef) return false;
  const obstacles = mapDef.obstacles || [];
  for (let i = 0; i < obstacles.length; i++) {
    if (destroyedIds && destroyedIds.has(`obs_${i}`)) continue;
    const obs = obstacles[i];
    if (obs.type === OBSTACLE_TYPES.WINDOW || obs.type === OBSTACLE_TYPES.WATER) continue;
    if (x >= obs.x && x <= obs.x + obs.w && y >= obs.y && y <= obs.y + obs.h) {
      return true;
    }
  }
  return false;
}

function stepPredictedUnit(state, entry, mapDef, destroyedIds) {
  const stepDt = entry.dt;
  if (state.dashCooldown > 0) state.dashCooldown = Math.max(0, state.dashCooldown - stepDt);
  if (state.dashTimer > 0) state.dashTimer = Math.max(0, state.dashTimer - stepDt);

  if (entry.stunned) return;

  if (entry.dashTriggered && state.dashCooldown <= 0) {
    let dx = entry.moveX;
    let dy = entry.moveY;
    const len = Math.hypot(dx, dy);
    if (len > 0.05) {
      dx /= len;
      dy /= len;
    } else {
      dx = Math.cos(entry.aimAngle || state.hullAngle || 0);
      dy = Math.sin(entry.aimAngle || state.hullAngle || 0);
    }
    state.dashDirX = dx;
    state.dashDirY = dy;
    state.dashTimer = 0.2;
    state.dashCooldown = 1.45;
  }

  const baseSpeed = 224;
  let vx = 0;
  let vy = 0;
  if (state.dashTimer > 0) {
    vx = state.dashDirX * baseSpeed * 2.55;
    vy = state.dashDirY * baseSpeed * 2.55;
  } else {
    let mx = entry.moveX;
    let my = entry.moveY;
    const mlen = Math.hypot(mx, my);
    if (mlen > 1) {
      mx /= mlen;
      my /= mlen;
    }
    vx = mx * baseSpeed * (entry.speedMult || 1);
    vy = my * baseSpeed * (entry.speedMult || 1);
    if (mlen > 0.1) {
      state.hullAngle = Math.atan2(my, mx);
    }
  }

  state.x += vx * stepDt;
  state.y += vy * stepDt;
  resolvePredictedCollisions(state, 16, mapDef, destroyedIds);
}

export function normalizeWsUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) {
    if (
      typeof window !== 'undefined' &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:')
    ) {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${window.location.host}/ws`;
    }
    return 'ws://localhost:3000/ws';
  }

  let candidate = s;
  if (/^https?:\/\//i.test(candidate)) {
    candidate = candidate.replace(/^http/i, 'ws');
  } else if (!/^wss?:\/\//i.test(candidate)) {
    const slashIdx = candidate.indexOf('/');
    const hostPart = slashIdx >= 0 ? candidate.slice(0, slashIdx) : candidate;
    const pathPart = slashIdx >= 0 ? candidate.slice(slashIdx) : '';
    const withPort = hostPart.includes(':') ? hostPart : `${hostPart}:3000`;
    candidate = `ws://${withPort}${pathPart}`;
  }

  try {
    const parsed = new URL(candidate);
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
    }
    return parsed.toString();
  } catch {
    return candidate;
  }
}

export class LocalTransport {
  constructor({
    mapId = 'compound_breach',
    mode = GAME_MODES.CAMPAIGN,
    difficulty = DEFAULT_DIFFICULTY,
    playerName = 'Aeolus_01',
    loadout,
    enableAllies = false,
    botCount = 5,
    startArmor = 100,
    escortCount = 0,
    spawnCobra = false,
  }) {
    this.isMultiplayer = false;
    this.world = new GameWorld({
      mapId,
      mode,
      difficulty: normalizeDifficulty(difficulty),
      enableAllies,
      botCount,
    });
    const player = this.world.addPlayer({
      id: 'p_local',
      name: playerName,
      team: TEAMS.ALPHA,
      loadout,
      startArmor,
    });
    if (mode === GAME_MODES.CAMPAIGN || mode === GAME_MODES.COOP_WAVE) {
      this.world.spawnPlayerEscorts(player, escortCount);
      if (spawnCobra) {
        this.world.spawnCobraCar(player);
      }
    }
    this.localPlayerId = player.id;
    this.hostId = player.id;
    this.accum = 0;
    this.pendingEvents = [];
    this.latestSnapshot = this.world.getSnapshot();
  }

  getMapDef() {
    return this.world.mapDef;
  }

  sendInput(inputCmd) {
    this.world.applyInput(this.localPlayerId, inputCmd);
  }

  resetRoom() {
    return false;
  }

  update(frameDt) {
    const capped = Math.min(frameDt, 0.1);
    this.accum += capped;
    while (this.accum >= DT) {
      this.world.step(DT);
      const evts = this.world.consumeEvents();
      if (evts.length) this.pendingEvents.push(...evts);
      this.accum -= DT;
    }
    this.latestSnapshot = this.world.getSnapshot();
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return {
      snapshot: this.latestSnapshot,
      events,
      localPlayerId: this.localPlayerId,
      hostId: this.hostId,
      connected: true,
      pingMs: 0,
    };
  }

  disconnect() {}
}

export class WebSocketTransport {
  constructor({
    wsUrl,
    roomId = 'room-1',
    mode = GAME_MODES.CAMPAIGN,
    mapId = 'compound_breach',
    difficulty = DEFAULT_DIFFICULTY,
    playerName = 'Aeolus_01',
    loadout,
    startArmor = 100,
    escortCount = 0,
    spawnCobra = false,
    onReady,
    onError,
  }) {
    this.isMultiplayer = true;
    this.wsUrl = normalizeWsUrl(wsUrl);
    this.localPlayerId = null;
    this.hostId = null;
    this.mapId = mapId;
    this.difficulty = normalizeDifficulty(difficulty);
    this.mapDef = MAPS[mapId] || MAPS.pvp_crossfire;
    this.connected = false;
    this.welcomed = false;
    this.failed = false;
    this.latestSnapshot = null;
    this.displayUnits = new Map();
    this.pendingEvents = [];
    this.sendAccum = 0;
    this.pingMs = 0;
    this.lastPingSent = 0;
    this.queuedEdges = {};
    this.localDashEdge = false;
    this.lastSentMoveX = 0;
    this.lastSentMoveY = 0;
    this.lastSentShooting = false;
    this.snapshotAge = 0;
    this.destroyedObsIds = new Set();
    this.predLocal = null;
    this.corrX = 0;
    this.corrY = 0;
    this.inputHistory = [];
    this.onReady = onReady;

    const failOnce = (msg) => {
      if (this.failed) return;
      this.failed = true;
      clearTimeout(this.connectTimer);
      setTimeout(() => {
        if (onError) onError(msg);
      }, 0);
    };

    try {
      this.ws = new WebSocket(this.wsUrl);
    } catch (err) {
      failOnce(err?.message || '無法建立 WebSocket 連線，請確認伺服器網址格式');
      return;
    }

    this.connectTimer = setTimeout(() => {
      if (!this.welcomed) {
        try {
          this.ws?.close();
        } catch {
          // Ignore close error
        }
        failOnce('連線逾時，請確認主機已執行 node server/index.js 且防火牆已放行');
      }
    }, 8000);

    this.ws.addEventListener('open', () => {
      this.connected = true;
      this.ws.send(
        JSON.stringify({
          type: 'join',
          roomId,
          mode,
          mapId,
          difficulty: this.difficulty,
          playerName,
          loadout,
          startArmor,
          escortCount,
          spawnCobra,
        })
      );
    });

    this.ws.addEventListener('message', (msgEvt) => {
      try {
        const packet = JSON.parse(msgEvt.data);
        if (packet.type === 'welcome') {
          this.welcomed = true;
          clearTimeout(this.connectTimer);
          this.localPlayerId = packet.playerId;
          this.hostId = packet.hostId || packet.snapshot?.hostId || null;
          this.mapId = packet.mapId;
          this.mapDef = MAPS[packet.mapId] || MAPS.pvp_crossfire;
          this.latestSnapshot = packet.snapshot;
          this.snapshotAge = 0;
          this.inputHistory = [];
          this.corrX = 0;
          this.corrY = 0;
          this.displayUnits.clear();
          this.destroyedObsIds = new Set();
          for (const o of packet.snapshot?.obstacles || []) {
            if (o.destroyed) this.destroyedObsIds.add(o.id);
          }
          const me = packet.snapshot?.units?.find((u) => u.id === this.localPlayerId);
          this.predLocal = me
            ? {
                x: me.x,
                y: me.y,
                hullAngle: me.hullAngle || 0,
                dashTimer: me.dashTimer || 0,
                dashCooldown: me.dashCooldown || 0,
                dashDirX: 0,
                dashDirY: 0,
              }
            : null;
          if (this.onReady) this.onReady(packet);
        } else if (packet.type === 'state') {
          this.latestSnapshot = packet.snapshot;
          if (packet.snapshot && 'hostId' in packet.snapshot) {
            this.hostId = packet.snapshot.hostId;
          }
          this.snapshotAge = 0;
          this.destroyedObsIds = new Set();
          for (const o of packet.snapshot?.obstacles || []) {
            if (o.destroyed) this.destroyedObsIds.add(o.id);
          }
          this.reconcileLocalPrediction(packet.snapshot);
          if (packet.events?.length) {
            this.pendingEvents.push(...packet.events);
          }
        } else if (packet.type === 'pong') {
          const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          this.pingMs = Math.max(1, Math.round(nowMs - packet.clientTime));
        }
      } catch {
        // Ignore malformed packets
      }
    });

    this.ws.addEventListener('error', () => {
      failOnce('無法連線至多人伺服器，請確認主機已啟動');
    });

    this.ws.addEventListener('close', () => {
      this.connected = false;
      if (!this.welcomed) {
        failOnce('與多人伺服器連線中斷，請確認主機狀態');
      }
    });
  }

  getMapDef() {
    return this.mapDef;
  }

  reconcileLocalPrediction(snapshot) {
    const me = snapshot?.units?.find((u) => u.id === this.localPlayerId);
    if (!me || !me.alive) {
      this.predLocal = me
        ? {
            x: me.x,
            y: me.y,
            hullAngle: me.hullAngle || 0,
            dashTimer: 0,
            dashCooldown: me.dashCooldown || 0,
            dashDirX: 0,
            dashDirY: 0,
          }
        : null;
      this.corrX = 0;
      this.corrY = 0;
      this.inputHistory = [];
      return;
    }

    if (!this.predLocal) {
      this.predLocal = {
        x: me.x,
        y: me.y,
        hullAngle: me.hullAngle || 0,
        dashTimer: me.dashTimer || 0,
        dashCooldown: me.dashCooldown || 0,
        dashDirX: 0,
        dashDirY: 0,
      };
      this.corrX = 0;
      this.corrY = 0;
      return;
    }

    const oldVisX = this.predLocal.x + this.corrX;
    const oldVisY = this.predLocal.y + this.corrY;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const ackTime = me.ackTime || 0;
    const cutoff = nowMs - 1200;

    if (ackTime > 0) {
      this.inputHistory = this.inputHistory.filter(
        (entry) => entry.tEnd > ackTime && entry.tEnd >= cutoff
      );
    } else {
      this.inputHistory = [];
    }

    const reconciled = {
      x: me.x,
      y: me.y,
      hullAngle: me.hullAngle || 0,
      dashTimer: me.dashTimer || 0,
      dashCooldown: me.dashCooldown || 0,
      dashDirX: this.predLocal.dashDirX || 0,
      dashDirY: this.predLocal.dashDirY || 0,
    };

    for (const entry of this.inputHistory) {
      stepPredictedUnit(reconciled, entry, this.mapDef, this.destroyedObsIds);
    }

    this.predLocal = reconciled;
    const dx = oldVisX - reconciled.x;
    const dy = oldVisY - reconciled.y;
    if (Math.hypot(dx, dy) > 110) {
      this.corrX = 0;
      this.corrY = 0;
    } else {
      this.corrX = dx;
      this.corrY = dy;
    }
  }

  sendInput(inputCmd) {
    // Preserve edge-triggered commands until next network packet send
    if (inputCmd.reload) this.queuedEdges.reload = true;
    if (inputCmd.quickGrenade) this.queuedEdges.quickGrenade = true;
    if (inputCmd.dash) {
      this.queuedEdges.dash = true;
      this.localDashEdge = true;
    }
    if (inputCmd.selectSlot) this.queuedEdges.selectSlot = inputCmd.selectSlot;
    this.latestInput = inputCmd;
  }

  update(frameDt) {
    const dt = Math.min(0.1, Math.max(0.001, frameDt));
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.sendAccum += dt;
    const hasEdge =
      this.queuedEdges.reload ||
      this.queuedEdges.quickGrenade ||
      this.queuedEdges.dash ||
      this.queuedEdges.selectSlot;
    const stateChanged =
      this.latestInput &&
      (this.latestInput.moveX !== this.lastSentMoveX ||
        this.latestInput.moveY !== this.lastSentMoveY ||
        Boolean(this.latestInput.shooting) !== this.lastSentShooting);

    if (
      this.connected &&
      this.ws?.readyState === WebSocket.OPEN &&
      this.latestInput &&
      (hasEdge || stateChanged || this.sendAccum >= 1 / 40)
    ) {
      this.sendAccum = 0;
      this.lastSentMoveX = this.latestInput.moveX || 0;
      this.lastSentMoveY = this.latestInput.moveY || 0;
      this.lastSentShooting = Boolean(this.latestInput.shooting);
      this.ws.send(
        JSON.stringify({
          type: 'input',
          cmd: {
            ...this.latestInput,
            ...this.queuedEdges,
            clientTime: Math.round(nowMs),
          },
        })
      );
      this.queuedEdges = {};
    }

    if (
      this.connected &&
      this.ws?.readyState === WebSocket.OPEN &&
      nowMs - this.lastPingSent > 2000
    ) {
      this.lastPingSent = nowMs;
      this.ws.send(JSON.stringify({ type: 'ping', clientTime: this.lastPingSent }));
    }

    // Step local player prediction immediately so movement & aiming feel zero-latency
    const meServer = this.latestSnapshot?.units?.find((u) => u.id === this.localPlayerId);
    const dashTriggered = this.localDashEdge;
    this.localDashEdge = false;
    if (meServer && meServer.alive && this.predLocal && this.latestInput) {
      const wepDef = WEAPONS[meServer.weaponId];
      const aimAngle = Math.atan2(
        this.latestInput.aimY - (this.predLocal.y + this.corrY),
        this.latestInput.aimX - (this.predLocal.x + this.corrX)
      );
      const entry = {
        tEnd: nowMs,
        dt,
        moveX: clamp(Number(this.latestInput.moveX) || 0, -1, 1),
        moveY: clamp(Number(this.latestInput.moveY) || 0, -1, 1),
        speedMult: wepDef?.speedMult || 1,
        stunned: (meServer.stunTimer || 0) > 0,
        dashTriggered,
        aimAngle,
      };
      stepPredictedUnit(this.predLocal, entry, this.mapDef, this.destroyedObsIds);
      this.inputHistory.push(entry);
      if (this.inputHistory.length > 180) {
        this.inputHistory.splice(0, this.inputHistory.length - 180);
      }
      const decay = Math.exp(-16 * dt);
      this.corrX *= decay;
      this.corrY *= decay;
    }

    // Smooth remote entity interpolation + projectile/grenade extrapolation between 30Hz snapshots
    this.snapshotAge = Math.min(0.1, this.snapshotAge + dt);
    const extrapDt = Math.min(0.055, this.snapshotAge);
    let interpolated = this.latestSnapshot;
    if (this.latestSnapshot) {
      const lerpFactor = Math.min(1, dt * 22);
      const seenIds = new Set();
      const units = this.latestSnapshot.units.map((u) => {
        seenIds.add(u.id);
        if (u.id === this.localPlayerId && u.alive && this.predLocal) {
          const visX = this.predLocal.x + this.corrX;
          const visY = this.predLocal.y + this.corrY;
          const instantAngle = this.latestInput
            ? Math.atan2(this.latestInput.aimY - visY, this.latestInput.aimX - visX)
            : u.angle;
          return {
            ...u,
            x: visX,
            y: visY,
            angle: instantAngle,
            hullAngle: this.predLocal.hullAngle,
            dashTimer: Math.max(u.dashTimer || 0, this.predLocal.dashTimer || 0),
          };
        }

        const targetX = u.x + (u.vx || 0) * extrapDt;
        const targetY = u.y + (u.vy || 0) * extrapDt;
        const prev = this.displayUnits.get(u.id);
        if (!prev || Math.hypot(targetX - prev.x, targetY - prev.y) > 160) {
          this.displayUnits.set(u.id, {
            x: targetX,
            y: targetY,
            angle: u.angle || 0,
            hullAngle: u.hullAngle || 0,
          });
          return { ...u, x: targetX, y: targetY };
        }
        prev.x += (targetX - prev.x) * lerpFactor;
        prev.y += (targetY - prev.y) * lerpFactor;
        prev.angle = lerpAngle(prev.angle, u.angle || 0, lerpFactor);
        prev.hullAngle = lerpAngle(prev.hullAngle, u.hullAngle || 0, lerpFactor);
        return {
          ...u,
          x: prev.x,
          y: prev.y,
          angle: prev.angle,
          hullAngle: prev.hullAngle,
        };
      });
      for (const id of this.displayUnits.keys()) {
        if (!seenIds.has(id)) this.displayUnits.delete(id);
      }

      const projExtrapDt = this.snapshotAge;
      const projectiles = (this.latestSnapshot.projectiles || []).map((p) => {
        if (!p.vx && !p.vy) return p;
        const dx = (p.vx || 0) * projExtrapDt;
        const dy = (p.vy || 0) * projExtrapDt;
        const nx = p.x + dx;
        const ny = p.y + dy;
        if (hitsSolidObstacle(nx, ny, this.mapDef, this.destroyedObsIds)) {
          return p;
        }
        return {
          ...p,
          x: nx,
          y: ny,
          prevX: p.prevX + dx,
          prevY: p.prevY + dy,
        };
      });

      const grenades = (this.latestSnapshot.grenades || []).map((g) => ({
        ...g,
        x: g.x + (g.vx || 0) * extrapDt,
        y: g.y + (g.vy || 0) * extrapDt,
        fuse: Math.max(0, (g.fuse || 0) - this.snapshotAge),
      }));

      interpolated = { ...this.latestSnapshot, units, projectiles, grenades };
    }

    const events = this.pendingEvents;
    this.pendingEvents = [];
    return {
      snapshot: interpolated,
      events,
      localPlayerId: this.localPlayerId,
      hostId: this.hostId,
      connected: this.connected,
      pingMs: this.pingMs,
    };
  }

  disconnect() {
    this.failed = true;
    clearTimeout(this.connectTimer);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close error
      }
    }
  }

  resetRoom({
    mapId,
    mode,
    difficulty = DEFAULT_DIFFICULTY,
    startArmor = 100,
    escortCount = 0,
    spawnCobra = false,
  }) {
    if (this.connected && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'resetRoom',
          mapId,
          mode,
          difficulty: normalizeDifficulty(difficulty),
          startArmor,
          escortCount,
          spawnCobra,
        })
      );
      return true;
    }
    return false;
  }
}
