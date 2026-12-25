import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_GAME } from '../default-game.js';
import {
  BOARD_SIZE,
  COLUMNS,
  WIN_LENGTH,
  encodeMove,
  evaluatePosition,
  findWinningLines,
  formatCoord,
  formatSgf,
  parseSgf,
  parseTournamentJsonl,
} from '../replay.js';

describe('constants and coordinate formatting', () => {
  it('uses a 15x15 freestyle board with A-O columns', () => {
    assert.equal(BOARD_SIZE, 15);
    assert.equal(WIN_LENGTH, 5);
    assert.equal(COLUMNS, 'ABCDEFGHIJKLMNO');
  });

  it('formats 0-based (row, col) as A-O column and 1-15 row', () => {
    assert.equal(formatCoord(0, 0), 'A1');
    assert.equal(formatCoord(7, 7), 'H8');
    assert.equal(formatCoord(9, 3), 'D10');
    assert.equal(formatCoord(13, 7), 'H14');
    assert.equal(formatCoord(8, 2), 'C9');
    assert.equal(formatCoord(14, 14), 'O15');
  });

  it('encodes moves and round-trips hex SGF strings', () => {
    assert.equal(encodeMove({ player: 'B', row: 0, col: 0 }), 'B[00]');
    assert.equal(encodeMove({ player: 'W', row: 10, col: 14 }), 'W[ae]');
    assert.equal(
      formatSgf([
        { player: 'B', row: 7, col: 7 },
        { player: 'W', row: 10, col: 5 },
      ]),
      'B[77];W[a5]',
    );
  });
});

describe('parseSgf', () => {
  it('accepts an empty or whitespace-only string as an empty game', () => {
    const empty = parseSgf('');
    assert.equal(empty.ok, true);
    assert.deepEqual(empty.moves, []);
    assert.deepEqual(empty.warnings, []);

    const spaced = parseSgf('   \n\t  ');
    assert.equal(spaced.ok, true);
    assert.deepEqual(spaced.moves, []);
  });

  it('parses 0-based hex row-then-col coordinates including a-e and A-E', () => {
    const res = parseSgf('B[00];W[78];B[a5];W[Ee];B[e0]');
    assert.equal(res.ok, true);
    assert.deepEqual(res.moves, [
      { ply: 1, player: 'B', row: 0, col: 0, coord: 'A1', token: 'B[00]' },
      { ply: 2, player: 'W', row: 7, col: 8, coord: 'I8', token: 'W[78]' },
      { ply: 3, player: 'B', row: 10, col: 5, coord: 'F11', token: 'B[a5]' },
      { ply: 4, player: 'W', row: 14, col: 14, coord: 'O15', token: 'W[ee]' },
      { ply: 5, player: 'B', row: 14, col: 0, coord: 'A15', token: 'B[e0]' },
    ]);
    assert.deepEqual(res.warnings, []);
  });

  it('trims leading and trailing whitespace around valid input', () => {
    const res = parseSgf('  B[77];W[78]\n');
    assert.equal(res.ok, true);
    assert.equal(res.moves.length, 2);
  });

  it('rejects non-string inputs', () => {
    assert.equal(parseSgf(null).ok, false);
    assert.equal(parseSgf(undefined).ok, false);
    assert.equal(parseSgf(42).ok, false);
  });

  it('rejects malformed tokens and empty semicolon segments', () => {
    for (const bad of [
      'B[77',
      'B77]',
      'B[777]',
      'B[7]',
      'B(77)',
      'B [77]',
      'B[ 7]',
      ';B[77]',
      'B[77];',
      'B[77];;W[78]',
    ]) {
      const res = parseSgf(bad);
      assert.equal(res.ok, false, `expected failure for ${JSON.stringify(bad)}`);
      assert.match(res.error, /move|invalid|empty/i);
    }
  });

  it('rejects invalid player markers', () => {
    for (const bad of ['X[77]', 'b[77]', 'w[77]', '.[77]', '1[77]']) {
      const res = parseSgf(bad);
      assert.equal(res.ok, false, `expected failure for ${bad}`);
      assert.match(res.error, /player|B|W/i);
    }
  });

  it('rejects out-of-range coordinates (f, g, symbols)', () => {
    for (const bad of ['B[7f]', 'B[f0]', 'B[F7]', 'B[7g]', 'B[-1]', 'B[0 ]']) {
      const res = parseSgf(bad);
      assert.equal(res.ok, false, `expected failure for ${bad}`);
      assert.match(res.error, /range|coordinate|hex|invalid/i);
    }
  });

  it('rejects standard SGF with a helpful hint about custom hex encoding', () => {
    const res = parseSgf('(;GM[1]SZ[15];B[hh];W[hi])');
    assert.equal(res.ok, false);
    assert.match(res.error, /standard SGF/i);
    assert.match(res.error, /hex/i);
  });

  it('rejects duplicate occupied intersections', () => {
    const dup1 = parseSgf('B[77];W[77]');
    assert.equal(dup1.ok, false);
    assert.match(dup1.error, /duplicate|occupied/i);

    const dup2 = parseSgf('B[a5];W[11];B[A5]');
    assert.equal(dup2.ok, false);
    assert.match(dup2.error, /duplicate|occupied/i);
  });

  it('matches GomokuFormatter by allowing arbitrary turn order with a warning', () => {
    const res = parseSgf('W[77];W[78]');
    assert.equal(res.ok, true);
    assert.equal(res.moves.length, 2);
    assert.ok(res.warnings.length >= 1);
  });
});

describe('findWinningLines and evaluatePosition', () => {
  const fromCoords = (entries) =>
    entries.map(([player, row, col], idx) => ({
      ply: idx + 1,
      player,
      row,
      col,
      coord: formatCoord(row, col),
      token: encodeMove({ player, row, col }),
    }));

  it('detects horizontal, vertical, and both diagonal 5-in-a-row wins', () => {
    const cases = [
      {
        name: 'horizontal',
        moves: [
          ['B', 7, 3], ['W', 0, 0],
          ['B', 7, 4], ['W', 0, 1],
          ['B', 7, 5], ['W', 0, 2],
          ['B', 7, 6], ['W', 0, 3],
          ['B', 7, 7],
        ],
        expected: ['D8', 'E8', 'F8', 'G8', 'H8'],
      },
      {
        name: 'vertical',
        moves: [
          ['B', 2, 10], ['W', 0, 0],
          ['B', 3, 10], ['W', 0, 1],
          ['B', 4, 10], ['W', 0, 2],
          ['B', 5, 10], ['W', 0, 3],
          ['B', 6, 10],
        ],
        expected: ['K3', 'K4', 'K5', 'K6', 'K7'],
      },
      {
        name: 'down-right diagonal',
        moves: [
          ['B', 9, 3], ['W', 0, 0],
          ['B', 10, 4], ['W', 0, 1],
          ['B', 11, 5], ['W', 0, 2],
          ['B', 12, 6], ['W', 0, 3],
          ['B', 13, 7],
        ],
        expected: ['D10', 'E11', 'F12', 'G13', 'H14'],
      },
      {
        name: 'down-left diagonal (white)',
        moves: [
          ['B', 0, 0], ['W', 4, 10],
          ['B', 0, 1], ['W', 5, 9],
          ['B', 0, 2], ['W', 6, 8],
          ['B', 0, 3], ['W', 7, 7],
          ['B', 1, 0], ['W', 8, 6],
        ],
        expected: ['K5', 'J6', 'I7', 'H8', 'G9'],
      },
    ];

    for (const tc of cases) {
      const moves = fromCoords(tc.moves);
      const before = findWinningLines(moves, moves.length - 1);
      assert.equal(before.winner, null, `${tc.name} should not win one ply early`);
      const after = findWinningLines(moves, moves.length);
      assert.equal(after.winner, moves.at(-1).player, tc.name);
      assert.equal(after.lines.length, 1, tc.name);
      assert.deepEqual(
        after.lines[0].map((p) => formatCoord(p.row, p.col)),
        tc.expected,
        tc.name,
      );
    }
  });

  it('treats overlines (6+ consecutive stones) as a freestyle win', () => {
    const moves = fromCoords([
      ['B', 5, 2], ['W', 0, 0],
      ['B', 5, 3], ['W', 0, 1],
      ['B', 5, 4], ['W', 0, 2],
      ['B', 5, 6], ['W', 0, 3],
      ['B', 5, 7], ['W', 1, 0],
      ['B', 5, 5],
    ]);
    const res = findWinningLines(moves, moves.length);
    assert.equal(res.winner, 'B');
    assert.equal(res.lines[0].length, 6);
    assert.equal(res.cells.size, 6);
  });

  it('reports the earliest winning move when trailing moves exist', () => {
    const moves = fromCoords([
      ['B', 0, 0], ['W', 14, 0],
      ['B', 0, 1], ['W', 14, 1],
      ['B', 0, 2], ['W', 14, 2],
      ['B', 0, 3], ['W', 14, 3],
      ['B', 0, 4], ['W', 14, 4],
    ]);
    const res = findWinningLines(moves, 10);
    assert.equal(res.winner, 'B');
    assert.equal(res.winPly, 9);
  });

  it('returns all winning lines when one move completes two axes', () => {
    const moves = fromCoords([
      ['B', 7, 3], ['B', 7, 4], ['B', 7, 5], ['B', 7, 6],
      ['B', 3, 7], ['B', 4, 7], ['B', 5, 7], ['B', 6, 7],
      ['B', 7, 7],
    ]);
    const res = findWinningLines(moves, moves.length);
    assert.equal(res.winner, 'B');
    assert.equal(res.lines.length, 2);
    assert.equal(res.cells.size, 9);
  });

  it('detects a draw on a full 225-stone board with no five-in-a-row', () => {
    // Matches GameRefereeTest.isDraw alternating 2-row pattern.
    const entries = [];
    for (let r = 0; r < 15; r += 1) {
      for (let c = 0; c < 15; c += 1) {
        let player = (c & 1) === 0 ? 'B' : 'W';
        if (((r >> 1) & 1) === 0) {
          player = player === 'B' ? 'W' : 'B';
        }
        entries.push([player, r, c]);
      }
    }
    const moves = fromCoords(entries);
    const pos = evaluatePosition(moves, 225);
    assert.equal(pos.winner, null);
    assert.equal(pos.isDraw, true);
    assert.equal(pos.nextTurn, null);
  });

  it('clamps out-of-bounds ply values cleanly', () => {
    const moves = parseSgf('B[77];W[78]').moves;
    assert.equal(evaluatePosition(moves, -5).ply, 0);
    assert.equal(evaluatePosition(moves, -5).lastMove, null);
    assert.equal(evaluatePosition(moves, -5).nextTurn, 'B');
    assert.equal(evaluatePosition(moves, 99).ply, 2);
    assert.equal(evaluatePosition(moves, 99).lastMove.coord, 'I8');
    assert.equal(evaluatePosition(moves, 99).nextTurn, 'B');
  });
});

describe('DEFAULT_GAME (real game_id 0)', () => {
  it('matches the recorded 50-move AlphaZero win and D4-D8 VCF winning line', () => {
    assert.equal(DEFAULT_GAME.game, 0);
    assert.equal(DEFAULT_GAME.black, 'Alpha-Beta Search');
    assert.equal(DEFAULT_GAME.white, 'AlphaZero (5,000 sims)');
    assert.equal(DEFAULT_GAME.winner, 'W');

    const parsed = parseSgf(DEFAULT_GAME.sgf);
    assert.equal(parsed.ok, true, parsed.error);
    assert.equal(parsed.moves.length, 50);
    assert.deepEqual(parsed.warnings, []);
    assert.equal(parsed.moves[0].coord, 'H8');
    assert.equal(parsed.moves[39].coord, 'D5');
    assert.equal(parsed.moves[41].coord, 'C4');
    assert.equal(parsed.moves[43].coord, 'D4');
    assert.equal(parsed.moves[45].coord, 'D7');
    assert.equal(parsed.moves[47].coord, 'D6');
    assert.equal(parsed.moves[48].coord, 'D3');
    assert.equal(parsed.moves[48].player, 'B');
    assert.equal(parsed.moves[49].coord, 'D8');
    assert.equal(parsed.moves[49].player, 'W');

    for (let ply = 0; ply < 50; ply += 1) {
      assert.equal(
        findWinningLines(parsed.moves, ply).winner,
        null,
        `expected no win at ply ${ply}`,
      );
    }

    const finalPos = evaluatePosition(parsed.moves, 50);
    assert.equal(finalPos.winner, 'W');
    assert.equal(finalPos.winningLines.length, 1);
    assert.deepEqual(
      finalPos.winningLines[0].map((p) => formatCoord(p.row, p.col)),
      ['D4', 'D5', 'D6', 'D7', 'D8'],
    );
  });
});

describe('parseTournamentJsonl', () => {
  it('parses valid JSONL records and skips blank lines', () => {
    const input = [
      JSON.stringify({
        game: 1,
        black: 'Alpha-Beta',
        white: 'AlphaZero',
        result: 'BLACK_WIN',
        winner: 'Alpha-Beta',
        sgf: 'B[77];W[78];B[79]',
      }),
      '',
      JSON.stringify({
        game: 2,
        black: 'AlphaZero',
        white: 'Alpha-Beta',
        result: 'DRAW',
        winner: null,
        sgf: '',
      }),
      '',
    ].join('\n');

    const res = parseTournamentJsonl(input);
    assert.equal(res.ok, true, res.error);
    assert.equal(res.games.length, 2);
    assert.equal(res.games[0].game, 1);
    assert.equal(res.games[0].moves.length, 3);
    assert.equal(res.games[0].result, 'BLACK_WIN');
    assert.equal(res.games[1].winner, null);
    assert.equal(res.games[1].moves.length, 0);
  });

  it('rejects empty JSONL input', () => {
    const res = parseTournamentJsonl('  \n\n ');
    assert.equal(res.ok, false);
    assert.match(res.error, /no games|empty/i);
  });

  it('reports line numbers for invalid JSON, missing fields, and bad SGF', () => {
    const badJson = '{"game":1,"black":"A","white":"B","result":"WIN","winner":"A","sgf":""}\n{oops}';
    const r1 = parseTournamentJsonl(badJson);
    assert.equal(r1.ok, false);
    assert.match(r1.error, /line 2/i);

    const missingField = JSON.stringify({ game: 1, black: 'A', white: 'B', result: 'WIN' });
    const r2 = parseTournamentJsonl(missingField);
    assert.equal(r2.ok, false);
    assert.match(r2.error, /line 1/i);
    assert.match(r2.error, /sgf/i);

    const badSgf = JSON.stringify({
      game: 1,
      black: 'A',
      white: 'B',
      result: 'WIN',
      winner: 'A',
      sgf: 'B[7f]',
    });
    const r3 = parseTournamentJsonl(badSgf);
    assert.equal(r3.ok, false);
    assert.match(r3.error, /line 1/i);
  });
});
