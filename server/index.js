import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { createRoom, joinRoom, leaveRoom, publicState, roomAction, activeRooms, tickRooms } from './gameRoom.js';

const args = process.argv.slice(2);
const portArg = args.indexOf('--port');
const port = Number(portArg >= 0 ? args[portArg + 1] : process.env.PORT || 7100);
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: true, credentials: true } });

function emitRoom(room) { io.to(room.code).emit('room:state', publicState(room)); }

io.on('connection', socket => {
  socket.on('room:create', ({ name }, reply = () => {}) => {
    try {
      const room = createRoom();
      const player = joinRoom(room.code, null, socket.id, name);
      socket.join(room.code);
      socket.data.room = room.code;
      reply({ ok: true, code: room.code, color: player.color, token: player.token, state: publicState(room) });
      emitRoom(room);
    } catch (error) { reply({ ok: false, error: error.message }); }
  });
  socket.on('room:join', ({ code, token, name }, reply = () => {}) => {
    try {
      const normalized = String(code || '').toUpperCase();
      const { room, color, token: playerToken } = joinRoom(normalized, token, socket.id, name);
      socket.join(room.code);
      socket.data.room = room.code;
      reply({ ok: true, code: room.code, color, token: playerToken, state: publicState(room) });
      emitRoom(room);
    } catch (error) { reply({ ok: false, error: error.message }); }
  });
  socket.on('room:action', ({ code, action, ...payload }, reply = () => {}) => {
    try {
      const result = roomAction(code, socket.id, action, payload);
      const room = result.room || result;
      reply({ ok: true, state: publicState(room) });
      emitRoom(room);
    } catch (error) { reply({ ok: false, error: error.message }); }
  });
  socket.on('disconnect', () => {
    const room = leaveRoom(socket.data.room, socket.id);
    if (room) emitRoom(room);
  });
});

setInterval(() => {
  tickRooms();
  for (const room of activeRooms.values()) if (room.started) emitRoom(room);
}, 1000).unref();

// Sur l'hébergeur (Render définit RENDER=true), on sert le jeu déjà construit dans dist.
if (process.env.NODE_ENV === 'production' || process.env.RENDER) {
  app.use(express.static('dist'));
  app.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: 'dist' }));
} else {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}

httpServer.listen(port, '0.0.0.0', () => console.log(`Mystic Chess disponible sur http://localhost:${port}`));
