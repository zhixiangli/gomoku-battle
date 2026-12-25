// Recorded game_id == 2: 29 moves, Black (Alpha-Beta Search) vs White (AlphaZero at 400 sims).
// Black wins D10-H14 after White blocks C9 on move 28 (elapsed: 136.8s).
export const DEFAULT_GAME = Object.freeze({
  game: 2,
  title: 'Alpha-Beta Search vs AlphaZero',
  subtitle: 'Recorded 29-move game · AlphaZero at 400 MCTS sims · 136.8 s',
  black: 'Alpha-Beta Search',
  white: 'AlphaZero (400 sims)',
  result: 'Black wins',
  winner: 'B',
  summary: 'Black wins D10–H14 after White blocks C9.',
  elapsedSeconds: 136.8,
  sgf: 'B[87];W[76];B[85];W[97];B[96];W[a5];B[86];W[88];B[74];W[a7];B[84];W[83];B[63];W[52];B[a6];W[64];B[95];W[b7];B[a4];W[b3];B[94];W[b4];B[93];W[92];B[c6];W[b6];B[b5];W[82];B[d7]',
});
