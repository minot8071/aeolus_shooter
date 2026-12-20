// Unified Network Transport Layer
// - LocalTransport: Zero-latency in-browser simulation for Campaign / Bot PvP / Co-op
// - WebSocketTransport: Live multiplayer client connecting to Node.js Authoritative Server

import { DEFAULT_DIFFICULTY, DT, GAME_MODES, TEAMS, normalizeDifficulty } from '../shared/constants.js';
import { GameWorld } from '../shared/simulation.js';
import { MAPS } from '../shared/maps.js';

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
          this.mapId = packet.mapId;
          this.mapDef = MAPS[packet.mapId] || MAPS.pvp_crossfire;
          this.latestSnapshot = packet.snapshot;
          if (this.onReady) this.onReady(packet);
        } else if (packet.type === 'state') {
          this.latestSnapshot = packet.snapshot;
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

  sendInput(inputCmd) {
    // Preserve edge-triggered commands until next network packet send
    if (inputCmd.reload) this.queuedEdges.reload = true;
    if (inputCmd.quickGrenade) this.queuedEdges.quickGrenade = true;
    if (inputCmd.dash) this.queuedEdges.dash = true;
    if (inputCmd.selectSlot) this.queuedEdges.selectSlot = inputCmd.selectSlot;
    this.latestInput = inputCmd;
  }

  update(frameDt) {
    this.sendAccum += frameDt;
    const hasEdge =
      this.queuedEdges.reload ||
      this.queuedEdges.quickGrenade ||
      this.queuedEdges.dash ||
      this.queuedEdges.selectSlot;

    if (
      this.connected &&
      this.ws?.readyState === WebSocket.OPEN &&
      this.latestInput &&
      (this.sendAccum >= 1 / 30 || hasEdge)
    ) {
      this.sendAccum = 0;
      this.ws.send(
        JSON.stringify({
          type: 'input',
          cmd: {
            ...this.latestInput,
            ...this.queuedEdges,
          },
        })
      );
      this.queuedEdges = {};
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (
      this.connected &&
      this.ws?.readyState === WebSocket.OPEN &&
      nowMs - this.lastPingSent > 2000
    ) {
      this.lastPingSent = nowMs;
      this.ws.send(JSON.stringify({ type: 'ping', clientTime: this.lastPingSent }));
    }

    // Smooth entity interpolation between 20Hz snapshots
    let interpolated = this.latestSnapshot;
    if (this.latestSnapshot) {
      const lerpFactor = Math.min(1, frameDt * 18);
      const units = this.latestSnapshot.units.map((u) => {
        const prev = this.displayUnits.get(u.id);
        if (!prev || Math.hypot(u.x - prev.x, u.y - prev.y) > 160) {
          this.displayUnits.set(u.id, { x: u.x, y: u.y });
          return u;
        }
        prev.x += (u.x - prev.x) * lerpFactor;
        prev.y += (u.y - prev.y) * lerpFactor;
        return { ...u, x: prev.x, y: prev.y };
      });
      interpolated = { ...this.latestSnapshot, units };
    }

    const events = this.pendingEvents;
    this.pendingEvents = [];
    return {
      snapshot: interpolated,
      events,
      localPlayerId: this.localPlayerId,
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
