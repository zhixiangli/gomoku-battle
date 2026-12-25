export const BOARD_SIZE = 15;
export const WIN_LENGTH = 5;
export const COLUMNS = 'ABCDEFGHIJKLMNO';
export const HOSHI = [
  [3, 3],
  [3, 11],
  [7, 7],
  [11, 3],
  [11, 11],
];

const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

const HEX_DIGIT = /^[0-9a-f]$/i;

export function formatCoord(row, col) {
  return `${COLUMNS[col]}${row + 1}`;
}

export function encodeMove(move) {
  return `${move.player}[${move.row.toString(16)}${move.col.toString(16)}]`;
}

export function formatSgf(moves) {
  return moves.map(encodeMove).join(';');
}

function decodeHexCoord(ch, label, token, index) {
  if (!HEX_DIGIT.test(ch)) {
    return {
      ok: false,
      error: `Move ${index} (${token}): invalid hex ${label} coordinate "${ch}" (expected 0-9 or a-e).`,
    };
  }
  const value = Number.parseInt(ch, 16);
  if (value < 0 || value >= BOARD_SIZE) {
    return {
      ok: false,
      error: `Move ${index} (${token}): ${label} coordinate "${ch}" is out of range (expected 0-9 or a-e).`,
    };
  }
  return { ok: true, value };
}

function looksLikeStandardSgf(trimmed) {
  return trimmed.startsWith('(') || /\b(?:GM|SZ|FF|PB|PW|RE)\[/.test(trimmed);
}

/**
 * Parse Gomoku Battle's custom 0-indexed hex move history (e.g. "B[77];W[78]").
 * Matches GomokuFormatter.toHistory: 5-char tokens P[rc], row first then column,
 * hex digits 0-9 / a-e (case-insensitive), semicolon-separated with no empty entries,
 * and no duplicate occupied cells. Non-alternating turn orders are accepted with a
 * warning so arbitrary board snapshots still render.
 */
export function parseSgf(input) {
  if (typeof input !== 'string') {
    return { ok: false, moves: [], warnings: [], error: 'Move history must be a string.' };
  }

  const trimmed = input.trim();
  if (trimmed === '') {
    return { ok: true, moves: [], warnings: [] };
  }

  if (looksLikeStandardSgf(trimmed)) {
    return {
      ok: false,
      moves: [],
      warnings: [],
      error:
        'This looks like standard SGF. Gomoku Battle uses custom 0-indexed hex row/col tokens (e.g. B[77];W[78] with digits 0-9, a-e).',
    };
  }

  const tokens = trimmed.split(';');
  const occupied = new Map();
  const moves = [];
  const warnings = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const index = i + 1;

    if (token === '') {
      return {
        ok: false,
        moves: [],
        warnings: [],
        error: `Empty move segment at position ${index}. Remove leading, trailing, or repeated semicolons.`,
      };
    }

    if (token.length !== 5 || token[1] !== '[' || token[4] !== ']') {
      return {
        ok: false,
        moves: [],
        warnings: [],
        error: `Invalid move ${index} ("${token}"). Expected 5-character token like B[77] or W[a5].`,
      };
    }

    const player = token[0];
    if (player !== 'B' && player !== 'W') {
      return {
        ok: false,
        moves: [],
        warnings: [],
        error: `Move ${index} ("${token}"): invalid player "${player}" (expected uppercase B or W).`,
      };
    }

    const rowRes = decodeHexCoord(token[2], 'row', token, index);
    if (!rowRes.ok) {
      return { ok: false, moves: [], warnings: [], error: rowRes.error };
    }
    const colRes = decodeHexCoord(token[3], 'column', token, index);
    if (!colRes.ok) {
      return { ok: false, moves: [], warnings: [], error: colRes.error };
    }

    const row = rowRes.value;
    const col = colRes.value;
    const key = `${row},${col}`;
    if (occupied.has(key)) {
      return {
        ok: false,
        moves: [],
        warnings: [],
        error: `Move ${index} ("${token}"): intersection ${formatCoord(row, col)} is already occupied by move ${occupied.get(key)}.`,
      };
    }

    const expectedPlayer = i % 2 === 0 ? 'B' : 'W';
    if (player !== expectedPlayer) {
      if (i === 0) {
        warnings.push('Move 1 starts with White instead of Black.');
      } else {
        warnings.push(`Move ${index} (${formatCoord(row, col)}) does not alternate turns.`);
      }
    }

    occupied.set(key, index);
    moves.push({
      ply: index,
      player,
      row,
      col,
      coord: formatCoord(row, col),
      token: `${player}[${row.toString(16)}${col.toString(16)}]`,
    });
  }

  return { ok: true, moves, warnings };
}

function createEmptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
}

function collectRun(board, startRow, startCol, dr, dc, player) {
  let r = startRow;
  let c = startCol;
  while (
    r - dr >= 0 &&
    r - dr < BOARD_SIZE &&
    c - dc >= 0 &&
    c - dc < BOARD_SIZE &&
    board[r - dr][c - dc] === player
  ) {
    r -= dr;
    c -= dc;
  }

  const run = [];
  while (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE && board[r][c] === player) {
    run.push({ row: r, col: c });
    r += dr;
    c += dc;
  }
  return run;
}

/**
 * Find all freestyle winning runs (>= 5 consecutive stones) formed by moves[0..ply-1].
 * Checks each move incrementally so the first winning player is reported even if extra
 * trailing moves appear in a log.
 */
export function findWinningLines(moves, ply = moves.length) {
  const clamped = Math.max(0, Math.min(ply, moves.length));
  const board = createEmptyBoard();

  for (let i = 0; i < clamped; i += 1) {
    const move = moves[i];
    board[move.row][move.col] = move.player;

    const lines = [];
    for (const [dr, dc] of DIRECTIONS) {
      const run = collectRun(board, move.row, move.col, dr, dc, move.player);
      if (run.length >= WIN_LENGTH) {
        lines.push(run);
      }
    }

    if (lines.length > 0) {
      const cells = new Set();
      for (const line of lines) {
        for (const pt of line) {
          cells.add(`${pt.row},${pt.col}`);
        }
      }
      return { winner: move.player, winPly: i + 1, lines, cells };
    }
  }

  return { winner: null, winPly: null, lines: [], cells: new Set() };
}

export function evaluatePosition(moves, ply = moves.length) {
  const total = moves.length;
  const clamped = Math.max(0, Math.min(Math.trunc(ply), total));
  const board = createEmptyBoard();

  for (let i = 0; i < clamped; i += 1) {
    const move = moves[i];
    board[move.row][move.col] = move;
  }

  const lastMove = clamped > 0 ? moves[clamped - 1] : null;
  const win = findWinningLines(moves, clamped);
  const isDraw = win.winner === null && clamped >= BOARD_SIZE * BOARD_SIZE;

  let nextTurn = null;
  if (win.winner === null && !isDraw) {
    if (lastMove === null) {
      nextTurn = 'B';
    } else {
      nextTurn = lastMove.player === 'B' ? 'W' : 'B';
    }
  }

  return {
    ply: clamped,
    total,
    board,
    lastMove,
    winner: win.winner,
    winPly: win.winPly,
    winningLines: win.lines,
    winningCells: win.cells,
    isDraw,
    nextTurn,
  };
}

/**
 * Parse newline-delimited JSON tournament logs matching:
 * {"game":1,"black":"...","white":"...","result":"...","winner":"...","sgf":"..."}
 */
export function parseTournamentJsonl(text) {
  if (typeof text !== 'string') {
    return { ok: false, games: [], error: 'JSONL input must be text.' };
  }

  const rawLines = text.split(/\r?\n/);
  const games = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i].trim();
    const lineNumber = i + 1;
    if (line === '') {
      continue;
    }

    let record;
    try {
      record = JSON.parse(line);
    } catch (err) {
      return {
        ok: false,
        games: [],
        error: `Line ${lineNumber}: invalid JSON (${err.message}).`,
      };
    }

    if (record === null || typeof record !== 'object' || Array.isArray(record)) {
      return {
        ok: false,
        games: [],
        error: `Line ${lineNumber}: expected a JSON object.`,
      };
    }

    for (const field of ['black', 'white', 'result', 'sgf']) {
      if (typeof record[field] !== 'string') {
        return {
          ok: false,
          games: [],
          error: `Line ${lineNumber}: missing or non-string "${field}" field.`,
        };
      }
    }

    if (
      record.game !== undefined &&
      typeof record.game !== 'number' &&
      typeof record.game !== 'string'
    ) {
      return {
        ok: false,
        games: [],
        error: `Line ${lineNumber}: "game" must be a number or string.`,
      };
    }

    if (
      record.winner !== undefined &&
      record.winner !== null &&
      typeof record.winner !== 'string'
    ) {
      return {
        ok: false,
        games: [],
        error: `Line ${lineNumber}: "winner" must be a string or null.`,
      };
    }

    const parsed = parseSgf(record.sgf);
    if (!parsed.ok) {
      return {
        ok: false,
        games: [],
        error: `Line ${lineNumber}: ${parsed.error}`,
      };
    }

    games.push({
      game: record.game ?? games.length + 1,
      black: record.black,
      white: record.white,
      result: record.result,
      winner: record.winner ?? null,
      sgf: record.sgf.trim(),
      moves: parsed.moves,
      warnings: parsed.warnings,
    });
  }

  if (games.length === 0) {
    return {
      ok: false,
      games: [],
      error: 'No games found. Provide one JSON object per line.',
    };
  }

  return { ok: true, games };
}
