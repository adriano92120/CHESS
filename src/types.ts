export type Color = 'w' | 'b';
export type RoomState = {
  code: string;
  fen: string;
  pgn: string;
  turn: Color;
  started: boolean;
  result: { winner: Color | null; reason: string } | null;
  drawOffer: Color | null;
  clocks: Record<Color, number>;
  players: Record<Color, { name: string; connected: boolean; ready: boolean }>;
};
export type CameraMode = 'strategic' | 'top' | 'cinematic';
export type Quality = 'high' | 'low';
