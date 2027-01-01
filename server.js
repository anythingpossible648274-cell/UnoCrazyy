'use strict';

const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer, WebSocket } = require('ws');
const { UnoRoom, randomRoomCode, MAX_PLAYERS } = require('./game/unoEngine');
const { GameDB } = require('./game/db');
const { handleAccountMessage } = require('./game/accountHandlers');

const PORT = parseInt(process.env.PORT || '8080', 10);
const HOST =
  process.env.HOST ||
  (process.env.K_SERVICE || process.env.RENDER || process.env.NODE_ENV === 'production'
    ? '0.0.0.0'
    : '127.0.0.1');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new GameDB();

const rooms = new Map(); // code -> UnoRoom
const socketsByClient = new Map(); // ws -> { roomCode, playerId, token, userId, sessionToken, isGuest }
const roomSockets = new Map(); // code -> Set<ws>

function getRoomSockets(code) {
  let set = roomSockets.get(code);
  if (!set) {
    set = new Set();
    roomSockets.set(code, set);
  }
  return set;
}

function safeSend(ws, payload) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > 256 * 1024) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore closed socket race
  }
}

function broadcastRoomState(room, fx = null) {
  const set = roomSockets.get(room.code);
  if (!set || set.size === 0) return;
  for (const ws of set) {
    const meta = socketsByClient.get(ws);
    if (!meta || meta.roomCode !== room.code) continue;
    safeSend(ws, {
      type: 'state',
      state: room.getStateForPlayer(meta.playerId),
      fx: fx || undefined
    });
  }
}

function broadcastRoomFxOnly(room, fx) {
  const set = roomSockets.get(room.code);
  if (!set || set.size === 0) return;
  const serialized = JSON.stringify({ type: 'fx', fx });
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 256 * 1024) {
      try { ws.send(serialized); } catch {}
    }
  }
}

function getOnlineUserIds() {
  const ids = new Set();
  for (const meta of socketsByClient.values()) {
    if (meta && meta.userId) ids.add(meta.userId);
  }
  return ids;
}

function sendToUser(userId, payload) {
  if (!userId) return;
  for (const [ws, meta] of socketsByClient.entries()) {
    if (meta && meta.userId === userId) {
      safeSend(ws, payload);
    }
  }
}

function broadcastGlobal(payload) {
  const serialized = JSON.stringify(payload);
  for (const ws of socketsByClient.keys()) {
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 256 * 1024) {
      try { ws.send(serialized); } catch {}
    }
  }
}

function broadcastFriendsForUser(userId) {
  const user = db.data.users[userId];
  if (!user) return;
  sendToUser(userId, {
    type: 'friends_data',
    ...db.getFriendsSnapshot(user, getOnlineUserIds())
  });
}

function pushAccountUpdate(userId) {
  const user = db.data.users[userId];
  if (!user) return;
  sendToUser(userId, {
    type: 'account_update',
    profile: db.getPrivateProfile(user)
  });
}

function syncUserCosmeticsInRooms(user) {
  if (!user) return;
  const avatarKey = db.getAvatarKeyForUser(user);
  const cosmetics = db.getCosmeticsForUser(user);
  for (const room of rooms.values()) {
    let changed = false;
    for (const p of room.players) {
      if (p.accountId === user.id) {
        p.avatar = avatarKey;
        p.cosmetics = cosmetics;
        changed = true;
      }
    }
    if (changed) {
      broadcastRoomState(room);
    }
  }
}

const LOBBY_DISCONNECT_GRACE_MS = 15000;
const lobbyDisconnectTimers = new Map(); // `${code}:${playerId}` -> Timeout

function cancelLobbyDisconnectTimer(code, playerId) {
  const key = `${code}:${playerId}`;
  const t = lobbyDisconnectTimers.get(key);
  if (t) {
    clearTimeout(t);
    lobbyDisconnectTimers.delete(key);
  }
}

function clearLobbyDisconnectTimersForRoom(code) {
  const prefix = `${code}:`;
  for (const [key, t] of lobbyDisconnectTimers.entries()) {
    if (key.startsWith(prefix)) {
      clearTimeout(t);
      lobbyDisconnectTimers.delete(key);
    }
  }
}

function scheduleLobbyDisconnectRemoval(code, playerId) {
  cancelLobbyDisconnectTimer(code, playerId);
  const key = `${code}:${playerId}`;
  const timer = setTimeout(() => {
    lobbyDisconnectTimers.delete(key);
    const room = rooms.get(code);
    if (!room || room.phase !== 'lobby') return;
    const p = room.getPlayer(playerId);
    if (!p || p.connected) return;

    const res = room.removePlayer(playerId);
    if (res.empty) {
      clearLobbyDisconnectTimersForRoom(code);
      room.clearAllTimers();
      rooms.delete(code);
      roomSockets.delete(code);
    } else {
      broadcastRoomState(room, [
        { type: 'system', text: `${res.removed.name} disconnected.` }
      ]);
    }
    broadcastLobbyList();
  }, LOBBY_DISCONNECT_GRACE_MS);
  lobbyDisconnectTimers.set(key, timer);
}

function getOpenRoomsList() {
  const list = [];
  for (const room of rooms.values()) {
    const activeSockets = roomSockets.get(room.code);
    const host = room.getPlayer(room.hostId);
    const hasConnectedHost = Boolean(host && !host.isBot && host.connected);
    const hasSocket = Boolean(activeSockets && activeSockets.size > 0);
    if (hasSocket && hasConnectedHost && room.isPublic && room.phase === 'lobby' && room.players.length < MAX_PLAYERS) {
      list.push(room.getPublicSummary());
    }
  }
  list.sort((a, b) => b.playerCount - a.playerCount);
  return list.slice(0, 20);
}

function broadcastLobbyList() {
  const list = getOpenRoomsList();
  for (const [ws, meta] of socketsByClient.entries()) {
    if (!meta.roomCode) {
      safeSend(ws, { type: 'rooms', rooms: list });
    }
  }
}

function createRoomInstance(hostName, hostAvatar, isPublic = true, hostExtraMeta = null) {
  let code = randomRoomCode();
  while (rooms.has(code)) code = randomRoomCode();

  const room = new UnoRoom(code, hostName, hostAvatar, isPublic, (evt) => {
    if (evt.type === 'state') {
      broadcastRoomState(room);
      broadcastLobbyList();
    } else if (evt.type === 'fx') {
      if (evt.includeState) {
        broadcastRoomState(room, evt.fx);
        broadcastLobbyList();
      } else {
        broadcastRoomFxOnly(room, evt.fx);
      }
    } else if (evt.type === 'round_complete') {
      const summary = evt.summary || {};
      const isTeam = Boolean(room.isTeamMode && room.isTeamMode());
      const teamFormat = room.teamFormat || 'single';
      const winningTeam = summary.winningTeam || null;
      const mode = room.mode || 'classic';
      const participants = evt.players || [];

      for (const p of participants) {
        if (!p.accountId) continue;
        const won = isTeam
          ? Boolean(winningTeam && p.team === winningTeam)
          : p.finishedRank === 1 || p.id === summary.winnerId;
        const opponentSummaries = participants
          .filter((op) => op.id !== p.id && op.accountId)
          .map((op) => ({ userId: op.accountId, username: op.name }));
        try {
          const reward = db.recordMatchResult(p.accountId, {
            won,
            rank: p.finishedRank || 0,
            mode,
            isTeam,
            teamFormat,
            opponentSummaries
          });
          if (reward) {
            sendToUser(p.accountId, {
              type: 'match_rewards',
              reward
            });
            pushAccountUpdate(p.accountId);
          }
        } catch (err) {
          console.error('[DB] recordMatchResult error:', err);
        }
      }
    }
  });
  if (hostExtraMeta && room.players[0]) {
    room.players[0].accountId = hostExtraMeta.accountId || null;
    room.players[0].cosmetics = hostExtraMeta.cosmetics ? { ...hostExtraMeta.cosmetics } : null;
  }
  rooms.set(code, room);
  return room;
}

function detachSocketFromRoom(ws, removeFromGame = false) {
  const meta = socketsByClient.get(ws);
  if (!meta || !meta.roomCode) return;

  const code = meta.roomCode;
  const playerId = meta.playerId;
  const room = rooms.get(code);
  const set = roomSockets.get(code);
  if (set) {
    set.delete(ws);
    if (set.size === 0) roomSockets.delete(code);
  }

  if (room) {
    if (removeFromGame) {
      cancelLobbyDisconnectTimer(code, playerId);
      const res = room.removePlayer(playerId);
      if (res.empty) {
        clearLobbyDisconnectTimersForRoom(code);
        room.clearAllTimers();
        rooms.delete(code);
        roomSockets.delete(code);
      } else {
        broadcastRoomState(room, [
          { type: 'system', text: `${res.removed.name} left the room.` }
        ]);
      }
    } else {
      const p = room.getPlayer(playerId);
      if (p) {
        p.connected = false;
        broadcastRoomState(room);
        if (room.phase === 'lobby') {
          scheduleLobbyDisconnectRemoval(code, playerId);
        }
      }
    }
  }

  meta.roomCode = null;
  meta.playerId = null;
  meta.token = null;
  broadcastLobbyList();
}

// REST helpers
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, uptime: process.uptime() });
});

app.get('/api/rooms', (_req, res) => {
  res.json({ rooms: getOpenRoomsList() });
});

app.get('/api/admin/backup', (req, res) => {
  const token = req.query.token || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const user = token ? db.getUserBySession(String(token)) : null;
  if (!user || user.role !== 'admin') {
    res.status(403).json({ error: 'Admin authentication required.' });
    return;
  }
  const snapshot = db.getSafeBackupSnapshot();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="uno-royale-backup-${stamp}.json"`);
  res.send(JSON.stringify(snapshot, null, 2));
});

// SPA fallback
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api/')) {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
    return;
  }
  next();
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  socketsByClient.set(ws, {
    roomCode: null,
    playerId: null,
    token: null,
    userId: null,
    sessionToken: null,
    isGuest: false
  });
  safeSend(ws, { type: 'rooms', rooms: getOpenRoomsList() });

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    ws.isAlive = true;
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      safeSend(ws, { type: 'error', message: 'Invalid message format.' });
      return;
    }

    const meta = socketsByClient.get(ws);
    if (!meta) return;

    try {
      const handledAccount = handleAccountMessage({
        msg,
        ws,
        meta,
        db,
        rooms,
        safeSend,
        getOnlineUserIds,
        sendToUser,
        broadcastGlobal,
        broadcastFriendsForUser,
        pushAccountUpdate,
        syncUserCosmeticsInRooms
      });
      if (handledAccount) return;

    switch (msg.type) {
      case 'ping': {
        safeSend(ws, { type: 'pong', serverNow: Date.now() });
        break;
      }

      case 'sync_state': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room || !room.getPlayer(meta.playerId)) {
          safeSend(ws, {
            type: 'reconnect_failed',
            reason: 'Room expired or server restarted — please create or join a new table.'
          });
          break;
        }
        room.ensureHealthyProgress();
        safeSend(ws, {
          type: 'state',
          state: room.getStateForPlayer(meta.playerId)
        });
        break;
      }

      case 'list_rooms': {
        safeSend(ws, { type: 'rooms', rooms: getOpenRoomsList() });
        break;
      }

      case 'create_room': {
        detachSocketFromRoom(ws, true);
        const authUser = meta.userId ? db.data.users[meta.userId] : null;
        if (authUser && db.isUserBanned(authUser)) {
          safeSend(ws, { type: 'auth_cleared', reason: 'Your account has been suspended or banned.' });
          meta.userId = null;
          meta.sessionToken = null;
          break;
        }
        const hostName = authUser ? authUser.username : msg.name;
        const hostAvatar = authUser ? db.getAvatarKeyForUser(authUser) : msg.avatar;
        const extraMeta = authUser
          ? { accountId: authUser.id, cosmetics: db.getCosmeticsForUser(authUser) }
          : null;
        const room = createRoomInstance(hostName, hostAvatar, msg.isPublic !== false, extraMeta);
        const host = room.players[0];

        meta.roomCode = room.code;
        meta.playerId = host.id;
        meta.token = host.token;
        getRoomSockets(room.code).add(ws);

        safeSend(ws, {
          type: 'joined',
          roomCode: room.code,
          playerId: host.id,
          token: host.token,
          state: room.getStateForPlayer(host.id)
        });
        broadcastLobbyList();
        break;
      }

      case 'join_room': {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          safeSend(ws, { type: 'error', message: `Room "${code}" not found.` });
          break;
        }

        // Check reconnect by token first
        if (msg.token) {
          const existing = room.getPlayerByToken(msg.token);
          if (existing) {
            detachSocketFromRoom(ws, false);
            cancelLobbyDisconnectTimer(room.code, existing.id);
            existing.connected = true;
            meta.roomCode = room.code;
            meta.playerId = existing.id;
            meta.token = existing.token;
            getRoomSockets(room.code).add(ws);

            safeSend(ws, {
              type: 'joined',
              roomCode: room.code,
              playerId: existing.id,
              token: existing.token,
              reconnected: true,
              state: room.getStateForPlayer(existing.id)
            });
            broadcastRoomState(room);
            broadcastLobbyList();
            break;
          }
        }

        const authUser = meta.userId ? db.data.users[meta.userId] : null;
        if (authUser && db.isUserBanned(authUser)) {
          safeSend(ws, { type: 'auth_cleared', reason: 'Your account has been suspended or banned.' });
          meta.userId = null;
          meta.sessionToken = null;
          break;
        }
        const joinName = authUser ? authUser.username : msg.name;
        const joinAvatar = authUser ? db.getAvatarKeyForUser(authUser) : msg.avatar;
        const extraMeta = authUser
          ? { accountId: authUser.id, cosmetics: db.getCosmeticsForUser(authUser) }
          : null;
        const res = room.addPlayer(joinName, joinAvatar, false, extraMeta);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
          break;
        }

        detachSocketFromRoom(ws, true);
        meta.roomCode = room.code;
        meta.playerId = res.player.id;
        meta.token = res.player.token;
        getRoomSockets(room.code).add(ws);

        safeSend(ws, {
          type: 'joined',
          roomCode: room.code,
          playerId: res.player.id,
          token: res.player.token,
          state: room.getStateForPlayer(res.player.id)
        });
        broadcastRoomState(room, [
          { type: 'player_join', playerId: res.player.id, name: res.player.name }
        ]);
        broadcastLobbyList();
        break;
      }

      case 'reconnect': {
        const code = String(msg.code || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room || !msg.token) {
          safeSend(ws, { type: 'reconnect_failed' });
          break;
        }
        const player = room.getPlayerByToken(msg.token);
        if (!player) {
          safeSend(ws, { type: 'reconnect_failed' });
          break;
        }

        cancelLobbyDisconnectTimer(room.code, player.id);
        player.connected = true;
        meta.roomCode = room.code;
        meta.playerId = player.id;
        meta.token = player.token;
        getRoomSockets(room.code).add(ws);

        safeSend(ws, {
          type: 'joined',
          roomCode: room.code,
          playerId: player.id,
          token: player.token,
          reconnected: true,
          state: room.getStateForPlayer(player.id)
        });
        broadcastRoomState(room);
        broadcastLobbyList();
        break;
      }

      case 'leave_room': {
        detachSocketFromRoom(ws, true);
        safeSend(ws, { type: 'left' });
        safeSend(ws, { type: 'rooms', rooms: getOpenRoomsList() });
        break;
      }

      case 'add_bot': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        if (meta.playerId !== room.hostId) {
          safeSend(ws, { type: 'error', message: 'Only the host can add bots.' });
          break;
        }
        const res = room.addPlayer('', null, true);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
          break;
        }
        broadcastRoomState(room, [
          { type: 'player_join', playerId: res.player.id, name: res.player.name }
        ]);
        broadcastLobbyList();
        break;
      }

      case 'kick_player': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        if (meta.playerId !== room.hostId) {
          safeSend(ws, { type: 'error', message: 'Only the host can remove players.' });
          break;
        }
        if (room.phase !== 'lobby') {
          safeSend(ws, { type: 'error', message: 'Cannot kick players during a game.' });
          break;
        }
        const targetId = msg.targetId;
        if (targetId === meta.playerId) break;

        // Notify kicked socket if human
        const set = roomSockets.get(room.code);
        if (set) {
          for (const client of set) {
            const cm = socketsByClient.get(client);
            if (cm && cm.playerId === targetId) {
              safeSend(client, { type: 'kicked', message: 'You were removed from the room by the host.' });
              set.delete(client);
              cm.roomCode = null;
              cm.playerId = null;
              cm.token = null;
            }
          }
        }

        const res = room.removePlayer(targetId);
        if (!res.empty) {
          broadcastRoomState(room);
        }
        broadcastLobbyList();
        break;
      }

      case 'update_settings': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.updateSettings(meta.playerId, msg.settings || {});
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
          break;
        }
        broadcastRoomState(room);
        broadcastLobbyList();
        break;
      }

      case 'set_team': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.setPlayerTeam(meta.playerId, msg.targetId || meta.playerId, msg.team);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
          break;
        }
        broadcastRoomState(room);
        break;
      }

      case 'start_game': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.startGame(meta.playerId);
        if (res.error) {
          safeSend(ws, {
            type: 'error',
            message: res.error,
            modal: Boolean(res.errorTitle),
            title: res.errorTitle || 'Cannot Start Match'
          });
        }
        break;
      }

      case 'return_lobby': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.returnToLobby(meta.playerId);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
        }
        break;
      }

      case 'play_card': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.playCard(meta.playerId, msg.cardUid, msg.chosenColor, false, msg.swapTargetId);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
        }
        break;
      }

      case 'play_cards': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.playCards(meta.playerId, msg.cardUids, msg.chosenColor, msg.swapTargetId);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
        }
        break;
      }

      case 'draw_card': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.drawAction(meta.playerId);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
        }
        break;
      }

      case 'pass_turn': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.passTurn(meta.playerId);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
        }
        break;
      }

      case 'call_uno': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.callUno(meta.playerId);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
        }
        break;
      }

      case 'catch_uno': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.catchUno(meta.playerId, msg.targetId);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
        }
        break;
      }

      case 'liar_throw': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.liarThrow(meta.playerId, msg.cardUids, msg.claim);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
        }
        break;
      }

      case 'liar_vote': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        const res = room.liarVote(meta.playerId, msg.action);
        if (res.error) {
          safeSend(ws, { type: 'error', message: res.error });
        }
        break;
      }

      case 'emote': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) break;
        room.sendEmote(meta.playerId, msg.emote);
        break;
      }

      default:
        break;
    }
    } catch (err) {
      console.error(`[WS] error handling message "${msg.type}":`, err);
      safeSend(ws, { type: 'error', message: 'Temporary game glitch — resyncing table.' });
      const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
      if (room) {
        try {
          room.ensureHealthyProgress();
          broadcastRoomState(room);
        } catch (recErr) {
          console.error('[WS] room recovery failed:', recErr);
        }
      }
    }
  });

  ws.on('close', () => {
    const meta = socketsByClient.get(ws);
    const closedUserId = meta ? meta.userId : null;
    detachSocketFromRoom(ws, false); // keep seat alive for reconnect!
    socketsByClient.delete(ws);
    if (closedUserId && db.data.users[closedUserId]) {
      for (const fid of db.data.users[closedUserId].friends || []) {
        broadcastFriendsForUser(fid);
      }
    }
  });
});

// Lightweight server-side watchdog: prevents any room from ever stalling past its deadline
const watchdog = setInterval(() => {
  for (const room of rooms.values()) {
    if (room.phase !== 'playing') continue;
    try {
      const recovered = room.ensureHealthyProgress();
      if (recovered) {
        broadcastRoomState(room);
      }
    } catch (err) {
      console.error(`[Watchdog ${room.code}] error:`, err);
    }
  }
}, 10000);

// Keep-alive ping & stale room cleanup
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }

  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const activeSockets = roomSockets.get(code);
    const hasConnectedSockets = activeSockets && activeSockets.size > 0;
    const idleMs = now - room.updatedAt;
    const staleEmptyLobby = room.phase === 'lobby' && !hasConnectedSockets && idleMs > 20 * 1000;
    if (staleEmptyLobby || (!hasConnectedSockets && idleMs > 10 * 60 * 1000) || idleMs > 3 * 60 * 60 * 1000) {
      clearLobbyDisconnectTimersForRoom(code);
      room.clearAllTimers();
      rooms.delete(code);
      roomSockets.delete(code);
    }
  }
}, 25000);

wss.on('close', () => {
  clearInterval(heartbeat);
  clearInterval(watchdog);
});

server.listen(PORT, HOST, () => {
  console.log(`UNO Royale server running at http://localhost:${PORT}`);
});
