import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';

test('roque des blancs déplace roi et tour', () => {
  const chess = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  chess.move({ from: 'e1', to: 'g1' });
  assert.equal(chess.get('g1')?.type, 'k');
  assert.equal(chess.get('f1')?.type, 'r');
});
test('prise en passant retire bien le pion', () => {
  const chess = new Chess('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2');
  chess.move({ from: 'e5', to: 'd6' });
  assert.equal(chess.get('d5'), undefined);
  assert.equal(chess.get('d6')?.color, 'w');
});
test('promotion en dame', () => {
  const chess = new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  chess.move({ from: 'a7', to: 'a8', promotion: 'q' });
  assert.equal(chess.get('a8')?.type, 'q');
});
test('échec et mat du berger', () => {
  const chess = new Chess();
  for (const move of ['f3', 'e5', 'g4', 'Qh4#']) chess.move(move);
  assert.equal(chess.isCheckmate(), true);
});
test('pat correctement détecté', () => {
  const chess = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(chess.isStalemate(), true);
});
test('export PGN non vide', () => {
  const chess = new Chess(); chess.move('e4'); chess.move('e5');
  assert.match(chess.pgn(), /1\. e4 e5/);
});
