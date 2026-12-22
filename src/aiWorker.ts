// Moteur de l'ordinateur. Il tourne dans un « worker » (en arrière-plan) pour ne pas figer l'affichage 3D.
// Méthode classique : recherche alpha-bêta + évaluation matériel/position, sans dépendance externe.
// Pour la vitesse, il utilise les fonctions internes de chess.js 1.4 (_moves, _makeMove, _undoMove, _board) :
// elles évitent de calculer la notation de chaque coup. À revérifier si chess.js est mis à jour.
import { Chess } from 'chess.js';

export type AiLevel = 1 | 2 | 3 | 4 | 5; // 4 et 5 sont joués par Stockfish (voir src/ai.ts)
export type AiRequest = { id: number; fen: string; level: AiLevel };
export type AiReply = { id: number; fen: string; move: { from: string; to: string; promotion?: string } | null };

type RawMove = { from: number; to: number; piece: string; captured?: string; promotion?: string };
type Engine = {
  _moves(options?: { legal?: boolean }): RawMove[];
  _makeMove(move: RawMove): void;
  _undoMove(): unknown;
  _board: ({ type: string; color: string } | undefined)[];
  turn(): 'w' | 'b';
  inCheck(): boolean;
};

const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100000;

// Tables de position, vues du côté blanc (ligne 0 = rangée 8).
const PST: Record<string, number[]> = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};

let deadline = 0;
let nodes = 0;
class Timeout extends Error {}
const tick = () => { if ((++nodes & 127) === 0 && Date.now() > deadline) throw new Timeout(); };
const squareName = (index: number) => 'abcdefgh'[index & 7] + (8 - (index >> 4));

// Score du point de vue du joueur qui doit jouer. L'échiquier interne a 128 cases (format « 0x88 »).
function evaluate(engine: Engine): number {
  let score = 0;
  const board = engine._board;
  for (let i = 0; i < 120; i++) {
    if (i & 0x88) { i += 7; continue; }
    const piece = board[i];
    if (!piece) continue;
    const rank = i >> 4, file = i & 7;
    const value = VALUE[piece.type] + PST[piece.type][(piece.color === 'w' ? rank : 7 - rank) * 8 + file];
    score += piece.color === 'w' ? value : -value;
  }
  return engine.turn() === 'w' ? score : -score;
}

const weight = (m: RawMove) => (m.captured ? 10 * VALUE[m.captured] - VALUE[m.piece] : 0) + (m.promotion ? 800 : 0);
const ordered = (moves: RawMove[]) => moves.sort((a, b) => weight(b) - weight(a));

// Prolonge la recherche sur les prises, pour ne pas s'arrêter au milieu d'un échange.
function quiesce(engine: Engine, alpha: number, beta: number, depth: number): number {
  tick();
  const stand = evaluate(engine);
  if (depth === 0) return stand;
  if (stand >= beta) return beta;
  if (stand > alpha) alpha = stand;
  for (const move of ordered(engine._moves({ legal: true }).filter(m => m.captured || m.promotion))) {
    engine._makeMove(move);
    let score: number;
    try { score = -quiesce(engine, -beta, -alpha, depth - 1); } finally { engine._undoMove(); }
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function search(engine: Engine, depth: number, alpha: number, beta: number, ply: number, quiet: number): number {
  tick();
  const moves = engine._moves({ legal: true });
  if (moves.length === 0) return engine.inCheck() ? -MATE + ply : 0;
  if (depth === 0) return quiet ? quiesce(engine, alpha, beta, quiet) : evaluate(engine);
  for (const move of ordered(moves)) {
    engine._makeMove(move);
    let score: number;
    try { score = -search(engine, depth - 1, -beta, -alpha, ply + 1, quiet); } finally { engine._undoMove(); }
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

type Scored = { move: RawMove; score: number };

// Note chaque coup possible. Fenêtre complète : les notes servent aussi à choisir un coup « humain » aux niveaux faciles.
function rootScores(engine: Engine, depth: number, quiet: number, first?: RawMove): Scored[] {
  const moves = ordered(engine._moves({ legal: true }));
  if (first) { const i = moves.findIndex(m => m.from === first.from && m.to === first.to && m.promotion === first.promotion); if (i > 0) moves.unshift(moves.splice(i, 1)[0]); }
  const scored: Scored[] = [];
  let best = -Infinity;
  for (const move of moves) {
    engine._makeMove(move);
    let score: number;
    // Au niveau difficile, un coup nettement moins bon que le meilleur est coupé plus tôt (gain de temps).
    try { score = -search(engine, depth - 1, -Infinity, depth > 2 ? -best + 60 : Infinity, 1, quiet); } finally { engine._undoMove(); }
    scored.push({ move, score });
    if (score > best) best = score;
  }
  return scored.sort((a, b) => b.score - a.score);
}

function choose(fen: string, level: AiLevel): RawMove | null {
  const engine = new Chess(fen) as unknown as Engine;
  if (engine._moves({ legal: true }).length === 0) return null;
  // Facile : 1 coup d'avance, sans suivre les échanges. Moyen : 2 coups. Difficile : jusqu'à 4, dans la limite du temps.
  const maxDepth = level === 1 ? 1 : level === 2 ? 2 : 4;
  const quiet = level === 1 ? 0 : level === 2 ? 2 : 4;
  deadline = Date.now() + (level >= 3 ? 3000 : 1200); nodes = 0;
  let best: Scored[] = engine._moves({ legal: true }).map(move => ({ move, score: 0 }));
  for (let depth = 1; depth <= maxDepth; depth++) {
    try { best = rootScores(engine, depth, quiet, depth > 1 ? best[0].move : undefined); }
    catch (error) { if (error instanceof Timeout) break; throw error; }
  }
  // Facile : se trompe souvent. Moyen : hésite entre des coups proches. Difficile : joue le meilleur trouvé.
  if (level === 1 && Math.random() < 0.3) return best[Math.floor(Math.random() * best.length)].move;
  const margin = level === 1 ? 100 : level === 2 ? 25 : 0;
  const pool = best.filter(entry => entry.score >= best[0].score - margin);
  return pool[Math.floor(Math.random() * pool.length)].move;
}

self.onmessage = (event: MessageEvent<AiRequest>) => {
  const { id, fen, level } = event.data;
  let move: RawMove | null = null;
  try { move = choose(fen, level); } catch { move = null; }
  // Secours : si le moteur échoue, on joue un coup légal au hasard plutôt que de bloquer la partie.
  let reply: AiReply;
  if (move) reply = { id, fen, move: { from: squareName(move.from), to: squareName(move.to), promotion: move.promotion } };
  else {
    const legal = new Chess(fen).moves({ verbose: true });
    const any = legal[Math.floor(Math.random() * legal.length)];
    reply = { id, fen, move: any ? { from: any.from, to: any.to, promotion: any.promotion } : null };
  }
  (self as unknown as Worker).postMessage(reply);
};
