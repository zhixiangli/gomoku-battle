// Recorded game_id == 0: 50 moves, Black (Alpha-Beta Search) vs White (AlphaZero at 5,000 sims).
// White wins D4-D8 via a 5-step continuous-four VCF (40 D5, 42 C4, 44 D4, 46 D7, 48 D6 open four
// D4-D7, 49 D3 blocked by Black, 50 D8 wins; 0 ignored fours, elapsed: 862.4s).
export const DEFAULT_GAME = Object.freeze({
  game: 0,
  title: 'Alpha-Beta Search vs AlphaZero',
  subtitle: 'Recorded 50-move game · AlphaZero at 5,000 MCTS sims · 862.4 s',
  black: 'Alpha-Beta Search',
  white: 'AlphaZero (5,000 sims)',
  result: 'White wins',
  winner: 'W',
  summary: 'White wins D4–D8 via a 5-step continuous-four VCF (0 ignored fours).',
  elapsedSeconds: 862.4,
  sgf: 'B[77];W[68];B[57];W[67];B[66];W[75];B[88];W[99];B[55];W[44];B[56];W[54];B[76];W[46];B[47];W[96];B[74];W[65];B[58];W[59];B[69];W[36];B[7a];W[8b];B[79];W[78];B[97];W[a6];B[6a];W[5b];B[9a];W[8a];B[6c];W[34];B[6b];W[6d];B[24];W[45];B[27];W[43];B[42];W[32];B[21];W[33];B[35];W[63];B[72];W[53];B[23];W[73]',
});
