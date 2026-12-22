import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { io, type Socket } from 'socket.io-client';
import { Crown, Swords, Users, Globe2, Settings, RotateCcw, Camera, Flag, Handshake, Bot, Copy, Check, ArrowLeft, Undo2, Download, Volume2, VolumeX, Sparkles, Wifi, WifiOff, X } from 'lucide-react';
import ChessScene from './ChessScene';
import { SERVER_URL } from './config';
import type { AiLevel } from './aiWorker';
import { requestAiMove } from './ai';
import type { CameraMode, Color, Quality, RoomState } from './types';

const initialTime = 600000;
const formatTime = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const resultText = (result: { winner: Color | null; reason: string } | null) => {
  if (!result) return '';
  const reasons: Record<string, string> = { checkmate: 'Échec et mat', resign: 'Abandon', time: 'Temps écoulé', stalemate: 'Pat', agreement: 'Nulle acceptée', draw: 'Nulle' };
  return `${reasons[result.reason] || 'Partie terminée'}${result.winner ? ` · Victoire des ${result.winner === 'w' ? 'Gardiens' : 'Ombres'}` : ''}`;
};

const cloneGame = (source: Chess) => { const copy = new Chess(); if (source.pgn()) copy.loadPgn(source.pgn()); else copy.load(source.fen()); return copy; };

export default function App() {
  const [screen, setScreen] = useState<'home' | 'game'>('home');
  const [mode, setMode] = useState<'local' | 'online' | 'ai'>('local');
  const [game, setGame] = useState(() => new Chess());
  const [localOutcome, setLocalOutcome] = useState<{ winner: Color | null; reason: string } | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraMode>('strategic');
  const [quality, setQuality] = useState<Quality>('high');
  const [sound, setSound] = useState(true);
  const [modal, setModal] = useState<'online' | 'settings' | 'help' | 'ai' | null>(null);
  const [onlineView, setOnlineView] = useState<'menu' | 'create' | 'join'>('menu');
  const [name, setName] = useState('Voyageur');
  const [joinCode, setJoinCode] = useState('');
  const [room, setRoom] = useState<RoomState | null>(null);
  const [color, setColor] = useState<Color>('w');
  const [networkError, setNetworkError] = useState('');
  const [connected, setConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const [clocks, setClocks] = useState({ w: initialTime, b: initialTime });
  const [confirmResign, setConfirmResign] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const lastLocalTick = useRef(Date.now());
  const lastPosition = useRef('');
  const [aiLevel, setAiLevel] = useState<AiLevel>(2);
  const [aiColor, setAiColor] = useState<Color>('w');

  const applyRoom = useCallback((state: RoomState) => {
    setRoom(state);
    setClocks(state.clocks);
    // Le serveur renvoie l'état chaque seconde (horloges) : on ne touche à l'échiquier et à la
    // pièce sélectionnée que si la position a réellement changé, sinon la sélection saute.
    const position = `${state.fen}|${state.pgn}`;
    if (position === lastPosition.current) return;
    lastPosition.current = position;
    const synced = new Chess(state.fen);
    if (state.pgn) synced.loadPgn(state.pgn);
    setGame(synced);
    setSelected(null);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const code = params.get('room');
    if (code) { setJoinCode(code.toUpperCase()); setOnlineView('join'); setModal('online'); }
  }, []);

  useEffect(() => {
    if (screen !== 'game' || mode === 'online' || localOutcome || game.isGameOver()) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      const elapsed = now - lastLocalTick.current;
      lastLocalTick.current = now;
      setClocks(prev => {
        const next = { ...prev, [game.turn()]: Math.max(0, prev[game.turn()] - elapsed) };
        return next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [screen, mode, game, localOutcome]);

  // Contre l'ordinateur : dès que c'est à lui de jouer, on demande un coup au moteur (en arrière-plan).
  useEffect(() => {
    if (screen !== 'game' || mode !== 'ai' || localOutcome || game.isGameOver() || game.turn() === color) return;
    let cancelled = false;
    requestAiMove(game.fen(), aiLevel).then(move => {
      if (cancelled || !move) return;
      const next = cloneGame(game);
      try { next.move(move); } catch { return; }
      setGame(next); setSelected(null); lastLocalTick.current = Date.now();
    });
    return () => { cancelled = true; };
  }, [screen, mode, game, color, aiLevel, localOutcome]);

  const legalTargets = useMemo(() => selected ? game.moves({ square: selected, verbose: true }).map(m => m.to) : [], [game, selected]);

  const sendAction = useCallback((action: string, payload = {}) => {
    if (!room || !socketRef.current) return;
    socketRef.current.emit('room:action', { code: room.code, action, ...payload }, (response: any) => {
      if (!response.ok) setNetworkError(response.error);
      else { setNetworkError(''); applyRoom(response.state); }
    });
  }, [room, applyRoom]);

  const commitMove = useCallback((from: Square, to: Square, promotionPiece = 'q') => {
    if (mode === 'online') { sendAction('move', { from, to, promotion: promotionPiece }); return; }
    try {
      const next = cloneGame(game);
      next.move({ from, to, promotion: promotionPiece });
      setGame(next); setSelected(null); setPromotion(null); lastLocalTick.current = Date.now();
    } catch { setSelected(null); }
  }, [mode, game, sendAction]);

  const onSquare = useCallback((square: Square) => {
    if (game.isGameOver() || (mode === 'online' && (!room?.started || room.result || game.turn() !== color)) || (mode === 'ai' && (!!localOutcome || game.turn() !== color))) return;
    const piece = game.get(square);
    if (selected && legalTargets.includes(square)) {
      const moving = game.get(selected);
      if (moving?.type === 'p' && (square[1] === '8' || square[1] === '1')) { setPromotion({ from: selected, to: square }); return; }
      commitMove(selected, square);
    } else if (piece && piece.color === game.turn() && (mode === 'local' || piece.color === color)) setSelected(square);
    else setSelected(null);
  }, [game, selected, legalTargets, mode, room, color, commitMove, localOutcome]);

  function connectSocket() {
    if (socketRef.current) return socketRef.current;
    const options = { transports: ['websocket', 'polling'] };
    const socket = SERVER_URL ? io(SERVER_URL, options) : io(options);
    socketRef.current = socket;
    socket.on('connect', () => { setConnected(true); setNetworkError(''); });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setNetworkError('Impossible de contacter le serveur de jeu.'));
    socket.on('room:state', applyRoom);
    return socket;
  }

  function openOnline() { setModal('online'); setOnlineView('menu'); setNetworkError(''); }
  function createOnline() {
    const socket = connectSocket();
    socket.emit('room:create', { name }, (response: any) => {
      if (!response.ok) return setNetworkError(response.error);
      sessionStorage.setItem(`mystic-${response.code}`, response.token);
      setColor(response.color); lastPosition.current = ''; applyRoom(response.state); setMode('online'); setScreen('game'); setModal(null);
      window.history.replaceState(null, '', `?room=${response.code}`);
    });
  }
  function joinOnline() {
    const code = joinCode.trim().toUpperCase();
    const socket = connectSocket();
    socket.emit('room:join', { code, token: sessionStorage.getItem(`mystic-${code}`), name }, (response: any) => {
      if (!response.ok) return setNetworkError(response.error);
      sessionStorage.setItem(`mystic-${code}`, response.token);
      setColor(response.color); lastPosition.current = ''; applyRoom(response.state); setMode('online'); setScreen('game'); setModal(null);
      window.history.replaceState(null, '', `?room=${response.code}`);
    });
  }
  function startLocal() {
    socketRef.current?.disconnect(); socketRef.current = null;
    setGame(new Chess()); setRoom(null); setMode('local'); setColor('w'); setClocks({ w: initialTime, b: initialTime }); setLocalOutcome(null);
    setScreen('game'); setSelected(null); setModal(null); window.history.replaceState(null, '', location.pathname);
  }
  function startAi() {
    socketRef.current?.disconnect(); socketRef.current = null;
    setGame(new Chess()); setRoom(null); setMode('ai'); setColor(aiColor); setClocks({ w: initialTime, b: initialTime }); setLocalOutcome(null);
    lastLocalTick.current = Date.now();
    setScreen('game'); setSelected(null); setModal(null); window.history.replaceState(null, '', location.pathname);
  }
  function goHome() { setScreen('home'); setModal(null); setConfirmResign(false); }
  function undo() { const next = cloneGame(game); next.undo(); if (mode === 'ai' && next.turn() !== color) next.undo(); setGame(next); setSelected(null); lastLocalTick.current = Date.now(); }
  function exportPgn() {
    const blob = new Blob([mode === 'online' ? room?.pgn || '' : game.pgn()], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'mystic-chess.pgn'; a.click(); URL.revokeObjectURL(url);
  }
  const rulesResult: { winner: Color | null; reason: string } | null = game.isGameOver() ? { winner: game.isCheckmate() ? (game.turn() === 'w' ? 'b' : 'w') : null, reason: game.isCheckmate() ? 'checkmate' : game.isStalemate() ? 'stalemate' : 'draw' } : null;
  const result = mode === 'online' ? room?.result : localOutcome || rulesResult;
  const history = game.history();
  const activeColor = game.turn();
  const aiName = `Ordinateur · ${['Facile', 'Moyen', 'Difficile', 'Expert', 'Maître'][aiLevel - 1]}`;
  const statusText = (c: Color) => mode === 'ai' && c !== color ? (activeColor === c && !result ? 'Réfléchit…' : 'Ordinateur') : activeColor === c ? 'À vous de jouer' : 'En réflexion';

  return <main className="app-shell">
    <div className="scene"><ChessScene game={game} selected={selected} legalTargets={legalTargets} onSquare={onSquare} cameraMode={cameraMode} playerColor={mode === 'local' ? activeColor : color} quality={quality} /></div>
    <div className="vignette" />
    <header className="topbar">
      <button className="brand" onClick={goHome} aria-label="Accueil"><span className="brand-mark"><Crown size={22} /></span><span>MYSTIC CHESS<small>REALMS OF ETERNITY</small></span></button>
      <div className="top-actions">
        {screen === 'game' && <><button className="icon-button" onClick={() => setCameraMode(cameraMode === 'strategic' ? 'top' : cameraMode === 'top' ? 'cinematic' : 'strategic')} title="Changer de caméra"><Camera size={19} /></button><button className="icon-button" onClick={exportPgn} title="Exporter la partie"><Download size={19} /></button></>}
        <button className="icon-button" onClick={() => setModal('settings')} title="Paramètres"><Settings size={19} /></button>
      </div>
    </header>

    {screen === 'home' ? <section className="hero">
      <div className="eyebrow"><span /> L'ÉCHIQUIER DES ROYAUMES <span /></div>
      <h1>MYSTIC<br /><em>CHESS</em></h1>
      <p className="subtitle">REALMS OF ETERNITY</p>
      <p className="hero-copy">Deux royaumes. Un destin.<br />Maîtrisez l’art millénaire de la guerre mystique.</p>
      <div className="menu-actions">
        <button className="primary-button" onClick={openOnline}><Globe2 size={19} /> JOUER EN LIGNE <span>›</span></button>
        <button className="secondary-button" onClick={startLocal}><Users size={19} /> JOUER EN LOCAL <span>›</span></button>
        <button className="secondary-button" onClick={() => setModal('ai')}><Bot size={19} /> CONTRE L’ORDINATEUR <span>›</span></button>
      </div>
      <button className="text-button" onClick={() => setModal('help')}>Comment jouer</button>
      <div className="home-footer"><span><Sparkles size={13} /> TEMPLE CÉLESTE</span><span>ÉCHECS 3D · PARTIES EN TEMPS RÉEL</span></div>
    </section> : <>
      <aside className="player-card opponent">
        <div className={`avatar ${activeColor === 'b' ? 'active' : ''}`}><Crown size={20} /></div>
        <div><small>SEIGNEURS DES OMBRES</small><strong>{mode === 'online' ? room?.players.b.name || 'En attente…' : mode === 'ai' ? (color === 'b' ? 'Vous' : aiName) : 'Joueur des Ombres'}</strong><span className="connection">{mode === 'online' && !room?.players.b.connected ? 'Déconnecté' : statusText('b')}</span></div>
        <time className={activeColor === 'b' ? 'active' : ''}>{formatTime(clocks.b)}</time>
      </aside>
      <aside className="player-card current">
        <div className={`avatar light ${activeColor === 'w' ? 'active' : ''}`}><Crown size={20} /></div>
        <div><small>GARDIENS DE LA LUMIÈRE</small><strong>{mode === 'online' ? room?.players.w.name || 'En attente…' : mode === 'ai' ? (color === 'w' ? 'Vous' : aiName) : 'Joueur de Lumière'}</strong><span className="connection">{statusText('w')}</span></div>
        <time className={activeColor === 'w' ? 'active' : ''}>{formatTime(clocks.w)}</time>
      </aside>
      <aside className="game-panel glass">
        <div className="panel-heading"><span>HISTORIQUE</span><small>{mode === 'online' ? `SALON ${room?.code}` : mode === 'ai' ? 'CONTRE L’ORDINATEUR' : 'PARTIE LOCALE'}</small></div>
        <div className="move-list">{history.length === 0 ? <p className="empty-history">La légende commence<br />par un premier mouvement.</p> : Array.from({ length: Math.ceil(history.length / 2) }, (_, i) => <div className="move-row" key={i}><span>{i + 1}.</span><b>{history[i * 2]}</b><b>{history[i * 2 + 1] || ''}</b></div>)}</div>
        {game.inCheck() && !result && <div className="check-banner"><Swords size={15} /> ÉCHEC AU ROI</div>}
        {mode === 'online' && room?.drawOffer && room.drawOffer !== color && !room.result && <div className="draw-offer"><span>Nulle proposée</span><button onClick={() => sendAction('draw')}>Accepter</button><button onClick={() => sendAction('draw-decline')}>Refuser</button></div>}
      </aside>
      <div className="game-controls glass">
        {mode !== 'online' && <button onClick={undo} disabled={mode === 'ai' ? history.length < 2 || activeColor !== color || !!result : history.length === 0} title="Annuler"><Undo2 size={17} /></button>}
        <button onClick={() => setCameraMode('strategic')} title="Recentrer"><RotateCcw size={17} /></button>
        <span className="turn-indicator"><i className={activeColor} /> {result ? 'PARTIE TERMINÉE' : `AUX ${activeColor === 'w' ? 'GARDIENS' : 'OMBRES'}`}</span>
        {mode === 'online' && <button onClick={() => sendAction('draw')} disabled={!room?.started || !!result} title="Proposer une nulle"><Handshake size={17} /></button>}
        <button onClick={() => setConfirmResign(true)} disabled={!!result || (mode === 'online' && !room?.started)} title="Abandonner"><Flag size={17} /></button>
      </div>
      {mode === 'online' && !room?.started && <div className="waiting glass"><Wifi size={20} /><h2>{room?.players.w.connected && room.players.b.connected ? 'Les champions sont réunis' : 'En attente d’un adversaire'}</h2><p>Code du salon : <b>{room?.code}</b></p><button className="primary-button" onClick={() => sendAction('ready')} disabled={room?.players[color].ready}>{room?.players[color].ready ? 'EN ATTENTE DE L’ADVERSAIRE' : 'JE SUIS PRÊT'}</button></div>}
    </>}

    {promotion && <div className="modal-backdrop"><div className="modal glass promotion"><small>ASCENSION</small><h2>Choisissez votre champion</h2><div>{(['q', 'r', 'b', 'n'] as const).map(p => <button key={p} onClick={() => commitMove(promotion.from, promotion.to, p)}>{{ q: '♛', r: '♜', b: '♝', n: '♞' }[p]}</button>)}</div></div></div>}
    {confirmResign && <div className="modal-backdrop"><div className="modal glass"><button className="close" onClick={() => setConfirmResign(false)}><X /></button><small>RENONCER AU COMBAT</small><h2>Abandonner la partie ?</h2><p>Cette décision scellera le destin de votre royaume.</p><div className="modal-actions"><button className="secondary-button" onClick={() => setConfirmResign(false)}>Continuer</button><button className="danger-button" onClick={() => { if (mode === 'online') sendAction('resign'); else setLocalOutcome({ winner: (mode === 'ai' ? color : game.turn()) === 'w' ? 'b' : 'w', reason: 'resign' }); setConfirmResign(false); }}>Abandonner</button></div></div></div>}
    {result && <div className="modal-backdrop"><div className="modal glass result"><Crown size={38} /><small>DESTIN ACCOMPLI</small><h2>{resultText(result)}</h2><div className="modal-actions"><button className="secondary-button" onClick={goHome}>Retour au sanctuaire</button>{mode !== 'online' && <button className="primary-button" onClick={mode === 'ai' ? startAi : startLocal}>Rejouer</button>}</div></div></div>}
    {modal === 'online' && <div className="modal-backdrop"><div className="modal glass online-modal"><button className="close" onClick={() => setModal(null)}><X /></button><small>PORTAIL MULTIJOUEUR</small><h2>{onlineView === 'menu' ? 'Rallier un adversaire' : onlineView === 'create' ? 'Créer un sanctuaire' : 'Rejoindre la bataille'}</h2>
      {onlineView !== 'menu' && <label>Votre nom<input value={name} onChange={e => setName(e.target.value)} maxLength={24} /></label>}
      {onlineView === 'menu' && <><p>Affrontez un autre joueur en temps réel, où qu’il soit.</p><div className="menu-actions"><button className="primary-button" onClick={() => setOnlineView('create')}>CRÉER UNE PARTIE</button><button className="secondary-button" onClick={() => setOnlineView('join')}>REJOINDRE AVEC UN CODE</button></div></>}
      {onlineView === 'create' && <><p>Un code d’invitation unique sera créé pour votre adversaire.</p><button className="primary-button full" onClick={createOnline}>OUVRIR LE PORTAIL</button></>}
      {onlineView === 'join' && <><label>Code du salon<input className="code-input" value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase())} maxLength={6} placeholder="A1B2C3" /></label><button className="primary-button full" onClick={joinOnline} disabled={joinCode.length !== 6}>REJOINDRE</button></>}
      {networkError && <div className="error"><WifiOff size={16} />{networkError}</div>}
      {onlineView !== 'menu' && <button className="text-button" onClick={() => setOnlineView('menu')}><ArrowLeft size={14} /> Retour</button>}
    </div></div>}
    {modal === 'ai' && <div className="modal-backdrop"><div className="modal glass"><button className="close" onClick={() => setModal(null)}><X /></button><small>DUEL SOLITAIRE</small><h2>Défier l’ordinateur</h2>
      <div className="setting-row"><span>Niveau<small>Expert et Maître : moteur Stockfish</small></span><select value={aiLevel} onChange={e => setAiLevel(Number(e.target.value) as AiLevel)}><option value={1}>Facile</option><option value={2}>Moyen</option><option value={3}>Difficile</option><option value={4}>Expert</option><option value={5}>Maître</option></select></div>
      <div className="setting-row"><span>Votre camp<small>Les Gardiens jouent en premier</small></span><select value={aiColor} onChange={e => setAiColor(e.target.value as Color)}><option value="w">Gardiens</option><option value="b">Ombres</option></select></div>
      <button className="primary-button full" onClick={startAi}>COMMENCER</button>
    </div></div>}
    {modal === 'settings' && <div className="modal-backdrop"><div className="modal glass"><button className="close" onClick={() => setModal(null)}><X /></button><small>SANCTUAIRE</small><h2>Paramètres</h2><div className="setting-row"><span>Qualité graphique<small>Réduisez les effets sur mobile</small></span><select value={quality} onChange={e => setQuality(e.target.value as Quality)}><option value="high">Élevée</option><option value="low">Économie</option></select></div><div className="setting-row"><span>Ambiance sonore<small>Préférence audio</small></span><button className="icon-button" onClick={() => setSound(!sound)}>{sound ? <Volume2 /> : <VolumeX />}</button></div><p className="note">Les pièces et le temple sont générés en 3D, sans ressources externes.</p></div></div>}
    {modal === 'help' && <div className="modal-backdrop"><div className="modal glass"><button className="close" onClick={() => setModal(null)}><X /></button><small>GRIMOIRE</small><h2>Comment jouer</h2><p>Sélectionnez une pièce, puis une case illuminée. Toutes les règles officielles sont appliquées : roque, prise en passant, promotion, échec et mat.</p><p>Faites glisser pour orbiter autour du temple, utilisez la molette pour zoomer et l’icône caméra pour changer de perspective.</p><button className="primary-button full" onClick={() => setModal(null)}>ENTRER DANS LE ROYAUME</button></div></div>}
    {screen === 'game' && mode === 'online' && room && <button className="room-code glass" onClick={() => { navigator.clipboard.writeText(SERVER_URL ? `${SERVER_URL}/?room=${room.code}` : `${location.origin}${location.pathname}?room=${room.code}`); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'LIEN COPIÉ' : room.code}<span className={connected ? 'online-dot' : 'offline-dot'} /></button>}
  </main>;
}
