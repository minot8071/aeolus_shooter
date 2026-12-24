// Authoritative Multiplayer Game Server (Pure Node.js HTTP + RFC-6455 WebSocket)
// Shares the exact same `GameWorld` simulation engine (`src/shared/simulation.js`) as the client!

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_DIFFICULTY,
  DT,
  GAME_MODES,
  PLAYER_SKINS,
  SNAPSHOT_INTERVAL_MS,
  TEAMS,
  generateRandomPlayerName,
  normalizeDifficulty,
} from '../src/shared/constants.js';
import { GameWorld } from '../src/shared/simulation.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

// ==================== RFC-6455 Minimal WebSocket Framing ====================
function encodeWsFrame(str) {
  const payload = Buffer.from(str, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81; // FIN + text frame
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function createWsConnection(socket) {
  let buffer = Buffer.alloc(0);
  const listeners = { message: [], close: [] };

  const conn = {
    open: true,
    send(obj) {
      if (!conn.open || socket.destroyed) return;
      const data = typeof obj === 'string' ? obj : JSON.stringify(obj);
      socket.write(encodeWsFrame(data));
    },
    sendFrame(frameBuf) {
      if (!conn.open || socket.destroyed) return;
      socket.write(frameBuf);
    },
    on(evt, fn) {
      listeners[evt]?.push(fn);
    },
    close() {
      if (!conn.open) return;
      conn.open = false;
      try {
        socket.end(Buffer.from([0x88, 0x00]));
      } catch {
        socket.destroy();
      }
    },
  };

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const firstByte = buffer[0];
      const opcode = firstByte & 0x0f;
      const secondByte = buffer[1];
      const masked = (secondByte & 0x80) !== 0;
      let payloadLen = secondByte & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        payloadLen = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + payloadLen) return;

      const payload = Buffer.alloc(payloadLen);
      if (masked) {
        const mask = buffer.subarray(offset, offset + 4);
        const enc = buffer.subarray(offset + 4, offset + 4 + payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          payload[i] = enc[i] ^ mask[i & 3];
        }
      } else {
        buffer.copy(payload, 0, offset, offset + payloadLen);
      }

      buffer = buffer.subarray(offset + maskLen + payloadLen);

      if (opcode === 0x8) {
        // Close frame
        conn.open = false;
        socket.end();
        for (const fn of listeners.close) fn();
        return;
      }
      if (opcode === 0x9) {
        // Ping -> Pong
        const pong = Buffer.from([0x8a, 0x00]);
        socket.write(pong);
        continue;
      }
      if (opcode === 0x1) {
        const text = payload.toString('utf8');
        for (const fn of listeners.message) fn(text);
      }
    }
  });

  const handleDisconnect = () => {
    if (!conn.open) return;
    conn.open = false;
    for (const fn of listeners.close) fn();
  };
  socket.on('close', handleDisconnect);
  socket.on('error', handleDisconnect);

  return conn;
}

// ==================== Multi-Room Authoritative Match Manager ====================
const rooms = new Map();

function allocateUniquePlayerName(room, rawName) {
  const cleaned = String(rawName || '')
    .replace(/[\r\n\t]/g, ' ')
    .trim();
  const base = (cleaned || generateRandomPlayerName()).slice(0, 16);
  const used = new Set();
  for (const meta of room.playerMeta.values()) {
    if (meta?.name) used.add(meta.name);
  }
  if (!used.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const suffix = `(${n})`;
    const cand = `${base.slice(0, Math.max(1, 16 - suffix.length))}${suffix}`;
    if (!used.has(cand)) return cand;
  }
  return `${base.slice(0, 12)}_${room.nextPlayerSeq}`;
}

function allocatePlayerSkin(room) {
  const usedSkins = new Set();
  for (const meta of room.playerMeta.values()) {
    if (meta?.skin) usedSkins.add(meta.skin);
  }
  for (const skin of PLAYER_SKINS) {
    if (!usedSkins.has(skin)) return skin;
  }
  return PLAYER_SKINS[(room.nextColorSeq++) % PLAYER_SKINS.length];
}

function getOrCreateRoom(
  roomId,
  mode = GAME_MODES.CAMPAIGN,
  mapId = 'compound_breach',
  difficulty = DEFAULT_DIFFICULTY
) {
  let room = rooms.get(roomId);
  if (!room) {
    const isCoop = mode === GAME_MODES.CAMPAIGN || mode === GAME_MODES.COOP_WAVE;
    const world = new GameWorld({
      mapId,
      mode,
      difficulty: normalizeDifficulty(difficulty),
      enableAllies: false,
      botCount: isCoop ? 0 : 4,
    });
    room = {
      id: roomId,
      world,
      clients: new Map(), // playerId -> wsConn
      playerMeta: new Map(), // playerId -> { name, team, loadout, skin }
      pendingEvents: [],
      nextPlayerSeq: 1,
      nextColorSeq: 0,
      hostId: null,
    };
    rooms.set(roomId, room);
  }
  return room;
}

// 60Hz Wall-Clock Real-Time Simulation Loop across active rooms
let lastSimMs = performance.now();
let simAccum = 0;
setInterval(() => {
  const nowMs = performance.now();
  if (rooms.size === 0) {
    lastSimMs = nowMs;
    simAccum = 0;
    return;
  }
  const elapsed = Math.min(0.12, Math.max(0, (nowMs - lastSimMs) / 1000));
  lastSimMs = nowMs;
  simAccum += elapsed;
  let steps = 0;
  while (simAccum >= DT && steps < 8) {
    for (const [roomId, room] of rooms.entries()) {
      if (room.clients.size === 0) {
        rooms.delete(roomId);
        continue;
      }
      room.world.step(DT);
      const evts = room.world.consumeEvents();
      if (evts.length) room.pendingEvents.push(...evts);
    }
    simAccum -= DT;
    steps++;
  }
}, 16).unref();

// 30Hz Network Snapshot Broadcast Loop (encode once per room)
setInterval(() => {
  for (const room of rooms.values()) {
    if (room.clients.size === 0) continue;
    const snapshot = room.world.getSnapshot();
    snapshot.hostId = room.hostId;
    const packet = JSON.stringify({
      type: 'state',
      snapshot,
      events: room.pendingEvents,
    });
    room.pendingEvents = [];
    const frameBuf = encodeWsFrame(packet);
    for (const ws of room.clients.values()) {
      ws.sendFrame(frameBuf);
    }
  }
}, SNAPSHOT_INTERVAL_MS).unref();

// ==================== HTTP Static Server + WS Upgrade ====================
export function createGameServer() {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    if (reqUrl.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          activeRooms: Array.from(rooms.values()).map((r) => ({
            id: r.id,
            players: r.clients.size,
            mode: r.world.mode,
            mapId: r.world.mapId,
            difficulty: r.world.difficulty,
            hostId: r.hostId,
          })),
        })
      );
      return;
    }

    let relPath = reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname;
    relPath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    const absPath = path.join(ROOT_DIR, relPath);

    if (!absPath.startsWith(ROOT_DIR)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.readFile(absPath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      const ext = path.extname(absPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(data);
    });
  });

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');

    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n')
    );

    socket.setNoDelay(true);
    const ws = createWsConnection(socket);
    let joinedRoom = null;
    let playerId = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw);
        if (msg.type === 'join' && !joinedRoom) {
          const reqMode = msg.mode || GAME_MODES.PVP_TDM;
          const reqMap = msg.mapId || (reqMode === GAME_MODES.CAMPAIGN ? 'compound_breach' : 'pvp_crossfire');
          const reqDiff = normalizeDifficulty(msg.difficulty);
          const room = getOrCreateRoom(msg.roomId || 'room-1', reqMode, reqMap, reqDiff);
          joinedRoom = room;

          if (
            room.clients.size === 0 &&
            (room.world.mode !== reqMode ||
              room.world.mapId !== reqMap ||
              room.world.difficulty !== reqDiff)
          ) {
            const isCoop = reqMode === GAME_MODES.CAMPAIGN || reqMode === GAME_MODES.COOP_WAVE;
            room.world = new GameWorld({
              mapId: reqMap,
              mode: reqMode,
              difficulty: reqDiff,
              enableAllies: false,
              botCount: isCoop ? 0 : 4,
            });
          }

          // Auto-balance teams in TDM; all human players share ALPHA in Co-op modes
          let alphaCount = 0;
          let bravoCount = 0;
          for (const u of room.world.units.values()) {
            if (u.isHuman) {
              if (u.team === TEAMS.ALPHA) alphaCount++;
              if (u.team === TEAMS.BRAVO) bravoCount++;
            }
          }
          const team =
            room.world.mode === GAME_MODES.CAMPAIGN ||
            room.world.mode === GAME_MODES.COOP_WAVE
              ? TEAMS.ALPHA
              : room.world.mode === GAME_MODES.PVP_FFA
                ? TEAMS.FFA
                : alphaCount <= bravoCount
                  ? TEAMS.ALPHA
                  : TEAMS.BRAVO;

          const isCoopRoom =
            room.world.mode === GAME_MODES.CAMPAIGN ||
            room.world.mode === GAME_MODES.COOP_WAVE;
          const safeArmor = isCoopRoom && Number(msg.startArmor) >= 200 ? 200 : 100;
          const safeEscorts = isCoopRoom
            ? Math.max(0, Math.min(2, Math.floor(Number(msg.escortCount) || 0)))
            : 0;
          const safeCobra = isCoopRoom && Boolean(msg.spawnCobra);

          const pName = allocateUniquePlayerName(room, msg.playerName);
          const assignedSkin = allocatePlayerSkin(room);
          const p = room.world.addPlayer({
            id: `net_${room.nextPlayerSeq++}`,
            name: pName,
            team,
            loadout: msg.loadout,
            startArmor: safeArmor,
            skin: assignedSkin,
          });
          if (isCoopRoom && safeEscorts > 0) {
            room.world.spawnPlayerEscorts(p, safeEscorts);
          }
          if (safeCobra) {
            room.world.spawnCobraCar(p);
          }
          playerId = p.id;
          room.clients.set(playerId, ws);
          room.playerMeta.set(playerId, {
            name: pName,
            team,
            loadout: msg.loadout,
            skin: assignedSkin,
          });
          if (!room.hostId || !room.clients.has(room.hostId)) {
            room.hostId = playerId;
          }

          const welcomeSnap = room.world.getSnapshot();
          welcomeSnap.hostId = room.hostId;
          ws.send({
            type: 'welcome',
            playerId,
            playerName: pName,
            hostId: room.hostId,
            roomId: room.id,
            mapId: room.world.mapId,
            mode: room.world.mode,
            difficulty: room.world.difficulty,
            snapshot: welcomeSnap,
          });
        } else if (msg.type === 'resetRoom' && joinedRoom && playerId) {
          if (joinedRoom.hostId !== playerId) return;
          const nextMode = msg.mode || joinedRoom.world.mode;
          const nextMap = msg.mapId || joinedRoom.world.mapId;
          const nextDiff = normalizeDifficulty(msg.difficulty || joinedRoom.world.difficulty);
          const isCoop = nextMode === GAME_MODES.CAMPAIGN || nextMode === GAME_MODES.COOP_WAVE;
          joinedRoom.world = new GameWorld({
            mapId: nextMap,
            mode: nextMode,
            difficulty: nextDiff,
            enableAllies: false,
            botCount: isCoop ? 0 : 4,
          });
          joinedRoom.pendingEvents = [];
          const reqArmor = isCoop && Number(msg.startArmor) >= 200 ? 200 : 100;
          const reqEscorts = isCoop
            ? Math.max(0, Math.min(2, Math.floor(Number(msg.escortCount) || 0)))
            : 0;
          const reqCobra = isCoop && Boolean(msg.spawnCobra);
          for (const [cid] of joinedRoom.clients.entries()) {
            const meta = joinedRoom.playerMeta.get(cid) || {
              name: 'Soldier',
              team: TEAMS.ALPHA,
              skin: PLAYER_SKINS[0],
            };
            const isRequester = cid === playerId;
            const added = joinedRoom.world.addPlayer({
              id: cid,
              name: meta.name,
              team: isCoop ? TEAMS.ALPHA : meta.team,
              loadout: meta.loadout,
              startArmor: isRequester ? reqArmor : 100,
              skin: meta.skin,
            });
            if (isCoop && isRequester && reqEscorts > 0) {
              joinedRoom.world.spawnPlayerEscorts(added, reqEscorts);
            }
            if (isRequester && reqCobra) {
              joinedRoom.world.spawnCobraCar(added);
            }
          }
          const resetSnap = joinedRoom.world.getSnapshot();
          resetSnap.hostId = joinedRoom.hostId;
          for (const [cid, cws] of joinedRoom.clients.entries()) {
            const meta = joinedRoom.playerMeta.get(cid);
            cws.send({
              type: 'welcome',
              playerId: cid,
              playerName: meta?.name,
              hostId: joinedRoom.hostId,
              roomId: joinedRoom.id,
              mapId: joinedRoom.world.mapId,
              mode: joinedRoom.world.mode,
              difficulty: joinedRoom.world.difficulty,
              snapshot: resetSnap,
            });
          }
        } else if (msg.type === 'input' && joinedRoom && playerId) {
          joinedRoom.world.applyInput(playerId, msg.cmd || {});
        } else if (msg.type === 'ping') {
          ws.send({ type: 'pong', clientTime: msg.clientTime });
        }
      } catch {
        // Ignore invalid JSON frames
      }
    });

    ws.on('close', () => {
      if (joinedRoom && playerId) {
        joinedRoom.clients.delete(playerId);
        joinedRoom.playerMeta.delete(playerId);
        joinedRoom.world.removePlayer(playerId);
        if (joinedRoom.hostId === playerId) {
          joinedRoom.hostId = joinedRoom.clients.keys().next().value || null;
          if (joinedRoom.hostId) {
            joinedRoom.pendingEvents.push({
              type: 'hostChanged',
              hostId: joinedRoom.hostId,
            });
          }
        }
      }
    });
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const srv = createGameServer();
  srv.listen(PORT, '0.0.0.0', () => {
    console.log(`[Aeolus Server] HTTP + WebSocket listening on http://localhost:${PORT}`);
  });
}
