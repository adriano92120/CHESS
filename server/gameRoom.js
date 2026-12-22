import { Chess } from 'chess.js';
import { randomBytes } from 'node:crypto';

export const INITIAL_TIME = 10 * 60 * 1000;
const activeRooms = new Map();

export function publicState(room) {
  const now = Date.now();
  const clocks = { ...room.clocks };
  if (room.started && !room.result && room.players.w.connected && room.players.b.connected) {
    clocks[room.chess.turn()] = Math.max(0, clocks[room.chess.turn()] - (now - room.lastTick));
  }
  return {
    code: room.code, fen: room.chess.fen(), pgn: room.chess.pgn(), turn: room.chess.turn(),
    started: room.started, result: room.result, drawOffer: room.drawOffer,
    clocks, players: {
      w: { name: room.players.w.name, connected: room.players.w.connected, ready: room.players.w.ready },
      b: { name: room.players.b.name, connected: room.players.b.connected, ready: room.players.b.ready },
    },
  };
}

function finish(room, result) {
  room.result = result;
  room.drawOffer = null;
}

function syncClock(room) {
  if (!room.started || room.result) return;
  const now = Date.now();
  const color = room.chess.turn();
  room.clocks[color] = Math.max(0, room.clocks[color] - (now - room.lastTick));
  room.lastTick = now;
  if (room.clocks[color] === 0) finish(room, { winner: color === 'w' ? 'b' : 'w', reason: 'time' });
}

export function createRoom(code = randomBytes(3).toString('hex').toUpperCase()) {
  const chess = new Chess();
  const room = {
    code, chess, started: false, result: null, drawOffer: null,
    clocks: { w: INITIAL_TIME, b: INITIAL_TIME }, lastTick: Date.now(),
    players: {
      w: { token: randomBytes(18).toString('hex'), socketId: null, name: 'Gardien', connected: false, ready: false },
      b: { token: randomBytes(18).toString('hex'), socketId: null, name: 'Ombre', connected: false, ready: false },
    },
  };
  activeRooms.set(code, room);
  return room;
}

export function joinRoom(code, token, socketId, name) {
  const room = activeRooms.get(code);
  if (!room) throw new Error('Ce salon n’existe pas.');
  let color = token ? Object.keys(room.players).find(c => room.players[c].token === token) : null;
  if (!color) color = ['w', 'b'].find(c => !room.players[c].connected);
  if (!color) throw new Error('Ce salon est complet.');
  room.players[color].socketId = socketId;
  room.players[color].connected = true;
  if (name) room.players[color].name = String(name).slice(0, 24);
  return { room, color, token: room.players[color].token };
}

export function leaveRoom(code, socketId) {
  const room = activeRooms.get(code);
  if (!room) return null;
  const color = ['w', 'b'].find(c => room.players[c].socketId === socketId);
  if (!color) return room;
  syncClock(room);
  room.players[color].connected = false;
  room.players[color].ready = false;
  return room;
}

export function roomAction(code, socketId, action, payload = {}) {
  const room = activeRooms.get(code);
  if (!room) throw new Error('Salon introuvable.');
  const color = ['w', 'b'].find(c => room.players[c].socketId === socketId);
  if (!color) throw new Error('Vous ne participez pas à cette partie.');
  if (action === 'ready') {
    room.players[color].ready = true;
    if (room.players.w.ready && room.players.b.ready) {
      room.started = true;
      room.lastTick = Date.now();
    }
    return room;
  }
  if (!room.started || room.result) throw new Error('La partie n’est pas active.');
  if (action === 'resign') {
    finish(room, { winner: color === 'w' ? 'b' : 'w', reason: 'resign' });
    return room;
  }
  if (action === 'draw') {
    if (room.drawOffer === color) throw new Error('Offre déjà envoyée.');
    if (room.drawOffer && room.drawOffer !== color) finish(room, { winner: null, reason: 'agreement' });
    else room.drawOffer = color;
    return room;
  }
  if (action === 'draw-decline') { room.drawOffer = null; return room; }
  if (action === 'move') {
    if (room.chess.turn() !== color) throw new Error('Ce n’est pas votre tour.');
    syncClock(room);
    if (room.result) return room;
    let move;
    try { move = room.chess.move({ from: payload.from, to: payload.to, promotion: payload.promotion || 'q' }); }
    catch { throw new Error('Coup illégal refusé par le serveur.'); }
    room.lastTick = Date.now();
    room.drawOffer = null;
    if (room.chess.isGameOver()) {
      const reason = room.chess.isCheckmate() ? 'checkmate' : room.chess.isStalemate() ? 'stalemate' : 'draw';
      finish(room, { winner: room.chess.isCheckmate() ? color : null, reason });
    }
    return { room, move };
  }
  throw new Error('Action inconnue.');
}

export function tickRooms() {
  for (const room of activeRooms.values()) syncClock(room);
  return activeRooms;
}
export { activeRooms };
