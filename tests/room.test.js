import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, joinRoom, roomAction, leaveRoom, activeRooms } from '../server/gameRoom.js';

function setup() {
  const room = createRoom();
  const white = joinRoom(room.code, null, 'white-socket', 'Alice');
  const black = joinRoom(room.code, null, 'black-socket', 'Bob');
  roomAction(room.code, 'white-socket', 'ready');
  roomAction(room.code, 'black-socket', 'ready');
  return { room, white, black };
}
test('salon limité à deux joueurs et démarrage par prêts', () => {
  const { room } = setup();
  assert.equal(room.started, true);
  assert.throws(() => joinRoom(room.code, null, 'third', 'Eve'), /complet/);
});
test('serveur refuse coup hors tour et coup illégal', () => {
  const { room } = setup();
  assert.throws(() => roomAction(room.code, 'black-socket', 'move', { from: 'e7', to: 'e5' }), /tour/);
  assert.throws(() => roomAction(room.code, 'white-socket', 'move', { from: 'e2', to: 'e5' }), /illégal/);
});
test('deux clients synchronisent un coup légal', () => {
  const { room } = setup();
  roomAction(room.code, 'white-socket', 'move', { from: 'e2', to: 'e4' });
  assert.equal(room.chess.turn(), 'b');
  assert.equal(room.chess.get('e4')?.color, 'w');
  roomAction(room.code, 'black-socket', 'move', { from: 'e7', to: 'e5' });
  assert.match(room.chess.pgn(), /e4 e5/);
});
test('reconnexion avec jeton et refus double coup', () => {
  const { room, white } = setup();
  leaveRoom(room.code, 'white-socket');
  const rejoined = joinRoom(room.code, white.token, 'new-socket', 'Alice');
  assert.equal(rejoined.color, 'w');
  roomAction(room.code, 'new-socket', 'move', { from: 'e2', to: 'e4' });
  assert.throws(() => roomAction(room.code, 'new-socket', 'move', { from: 'd2', to: 'd4' }), /tour/);
});
test('accord de nulle et abandon', () => {
  const { room } = setup();
  roomAction(room.code, 'white-socket', 'draw');
  roomAction(room.code, 'black-socket', 'draw');
  assert.equal(room.result.reason, 'agreement');
  const second = setup();
  roomAction(second.room.code, 'white-socket', 'resign');
  assert.equal(second.room.result.winner, 'b');
});
test.after(() => activeRooms.clear());
