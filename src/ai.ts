// Demande un coup à l'ordinateur.
// Niveaux 1 à 3 : moteur maison (src/aiWorker.ts). Niveaux 4 et 5 : Stockfish (public/stockfish/, licence GPL v3).
// Si Stockfish ne démarre pas sur l'appareil, on retombe sur le moteur maison au niveau Difficile.
import type { AiLevel, AiReply } from './aiWorker';

export type AiMove = { from: string; to: string; promotion?: string };

// ---------- Moteur maison ----------
let home: Worker | null = null;
let homeId = 0;
const homeWaiting = new Map<number, (move: AiMove | null) => void>();

function homeMove(fen: string, level: AiLevel): Promise<AiMove | null> {
  if (!home) {
    home = new Worker(new URL('./aiWorker.ts', import.meta.url), { type: 'module' });
    home.onmessage = (event: MessageEvent<AiReply>) => {
      homeWaiting.get(event.data.id)?.(event.data.move);
      homeWaiting.delete(event.data.id);
    };
  }
  const id = ++homeId;
  return new Promise(resolve => { homeWaiting.set(id, resolve); home!.postMessage({ id, fen, level }); });
}

// ---------- Stockfish ----------
const STOCKFISH_URL = '/stockfish/stockfish-19-lite-single.js';
type Job = { fen: string; level: AiLevel; resolve: (move: AiMove | null) => void };
let stockfish: Worker | null = null;
let broken = false;      // Stockfish inutilisable sur cet appareil
let ready = false;       // le moteur a répondu « readyok »
let current: Job | null = null;
let searching = false;   // une commande « go » est en cours
let discard = false;     // le prochain « bestmove » appartient à une demande abandonnée
let queued: Job | null = null;
let watchdog = 0;

function fallback(job: Job | null) { if (job) homeMove(job.fen, 3).then(job.resolve); }

function giveUp() {
  broken = true;
  console.warn('[IA] Stockfish indisponible : moteur maison utilisé à la place.');
  window.clearTimeout(watchdog);
  stockfish?.terminate(); stockfish = null;
  fallback(current); fallback(queued);
  current = null; queued = null;
}

function go(job: Job) {
  current = job; searching = true;
  const master = job.level >= 5;
  // « Skill Level » va de 0 à 20 : 20 est la pleine force, 8 fait encore des fautes rattrapables.
  stockfish!.postMessage(`setoption name Skill Level value ${master ? 20 : 8}`);
  stockfish!.postMessage(`position fen ${job.fen}`);
  stockfish!.postMessage(`go movetime ${master ? 2000 : 1000}`);
  window.clearTimeout(watchdog);
  watchdog = window.setTimeout(giveUp, 20000);
}

function onLine(line: string) {
  if (line === 'readyok') { ready = true; if (current && !searching) go(current); return; }
  if (!line.startsWith('bestmove')) return;
  window.clearTimeout(watchdog);
  searching = false;
  const job = current; current = null;
  const text = line.split(' ')[1] || '';
  const move = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(text) ? { from: text.slice(0, 2), to: text.slice(2, 4), promotion: text[4] } : null;
  console.info(`[IA] Stockfish joue ${text} (niveau ${job?.level})`);
  if (discard) discard = false; else job?.resolve(move);
  if (queued) { const next = queued; queued = null; go(next); }
}

function stockfishMove(fen: string, level: AiLevel): Promise<AiMove | null> {
  if (broken) return homeMove(fen, 3);
  return new Promise(resolve => {
    const job: Job = { fen, level, resolve };
    try {
      if (!stockfish) {
        stockfish = new Worker(STOCKFISH_URL);
        stockfish.onmessage = event => onLine(String(event.data));
        stockfish.onerror = giveUp;
        stockfish.postMessage('uci');
        stockfish.postMessage('isready');
        current = job;
        watchdog = window.setTimeout(giveUp, 20000);
        return;
      }
      if (searching) {
        // Une recherche devenue inutile tourne encore (partie quittée, coup annulé) : on l'arrête et on enchaîne.
        discard = true; queued?.resolve(null); queued = job; stockfish.postMessage('stop');
      } else if (ready) go(job);
      else { current?.resolve(null); current = job; }
    } catch { current = job; giveUp(); }
  });
}

export async function requestAiMove(fen: string, level: AiLevel): Promise<AiMove | null> {
  const started = Date.now();
  const move = await (level >= 4 ? stockfishMove(fen, level) : homeMove(fen, level));
  // Petite attente minimale pour que le coup ne paraisse pas instantané.
  const wait = 600 - (Date.now() - started);
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
  return move;
}
