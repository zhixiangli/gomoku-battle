import { DEFAULT_GAME } from './default-game.js';
import {
  BOARD_SIZE,
  COLUMNS,
  HOSHI,
  evaluatePosition,
  formatCoord,
  formatSgf,
  parseSgf,
  parseTournamentJsonl,
} from './replay.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const ORIGIN = 64;
const STEP = 38;
const STONE_RADIUS = 16.5;
const BASE_INTERVAL_MS = 700;

const PLAY_GLYPH_PATH = 'M5 3.2L15.6 10 5 16.8V3.2z';
const PAUSE_GLYPH_PATHS = [
  { x: '4.8', y: '3.5', width: '3.4', height: '13', rx: '0.8' },
  { x: '11.8', y: '3.5', width: '3.4', height: '13', rx: '0.8' },
];

const state = {
  game: null,
  moves: [],
  warnings: [],
  ply: 0,
  showNumbers: true,
  speed: 1,
  timerId: null,
  jsonlGames: [],
  jsonlIndex: -1,
};

const els = {
  boardSvg: document.getElementById('board-svg'),
  layerGrid: document.getElementById('layer-grid'),
  layerCoords: document.getElementById('layer-coords'),
  layerWinLines: document.getElementById('layer-win-lines'),
  layerStones: document.getElementById('layer-stones'),
  layerMarkers: document.getElementById('layer-markers'),
  blackChip: document.getElementById('player-black-chip'),
  whiteChip: document.getElementById('player-white-chip'),
  blackName: document.getElementById('black-name'),
  whiteName: document.getElementById('white-name'),
  statusBadge: document.getElementById('status-badge'),
  plyCounter: document.getElementById('ply-counter'),
  scrubber: document.getElementById('ply-scrubber'),
  btnFirst: document.getElementById('btn-first'),
  btnPrev: document.getElementById('btn-prev'),
  btnPlay: document.getElementById('btn-play'),
  playIcon: document.getElementById('play-icon'),
  playLabel: document.getElementById('play-label'),
  btnNext: document.getElementById('btn-next'),
  btnLast: document.getElementById('btn-last'),
  speedSelect: document.getElementById('speed-select'),
  btnNumbers: document.getElementById('btn-numbers'),
  gameCaption: document.getElementById('game-caption'),
  lastMovePill: document.getElementById('last-move-pill'),
  moveCountLabel: document.getElementById('move-count-label'),
  moveList: document.getElementById('move-list'),
  btnCopySgf: document.getElementById('btn-copy-sgf'),
  tabSgf: document.getElementById('tab-sgf'),
  tabJsonl: document.getElementById('tab-jsonl'),
  panelSgf: document.getElementById('tabpanel-sgf'),
  panelJsonl: document.getElementById('tabpanel-jsonl'),
  sgfInput: document.getElementById('sgf-input'),
  btnLoadSgf: document.getElementById('btn-load-sgf'),
  btnResetDefault: document.getElementById('btn-reset-default'),
  sgfError: document.getElementById('sgf-error'),
  sgfWarning: document.getElementById('sgf-warning'),
  jsonlFile: document.getElementById('jsonl-file'),
  jsonlDropzone: document.getElementById('jsonl-dropzone'),
  jsonlInput: document.getElementById('jsonl-input'),
  btnLoadJsonl: document.getElementById('btn-load-jsonl'),
  jsonlError: document.getElementById('jsonl-error'),
  jsonlGamesSection: document.getElementById('jsonl-games-section'),
  jsonlGamesTitle: document.getElementById('jsonl-games-title'),
  jsonlGameList: document.getElementById('jsonl-game-list'),
  btnClearJsonl: document.getElementById('btn-clear-jsonl'),
};

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  return node;
}

function pointX(col) {
  return ORIGIN + col * STEP;
}

function pointY(row) {
  return ORIGIN + row * STEP;
}

function buildStaticBoard() {
  const end = ORIGIN + (BOARD_SIZE - 1) * STEP;

  for (let i = 0; i < BOARD_SIZE; i += 1) {
    const pos = ORIGIN + i * STEP;
    const isEdge = i === 0 || i === BOARD_SIZE - 1;
    const width = isEdge ? 2 : 1.15;
    const opacity = isEdge ? 0.92 : 0.72;

    els.layerGrid.appendChild(
      svgEl('line', {
        x1: pos,
        y1: ORIGIN,
        x2: pos,
        y2: end,
        stroke: '#5a3f1d',
        'stroke-width': width,
        opacity,
      }),
    );
    els.layerGrid.appendChild(
      svgEl('line', {
        x1: ORIGIN,
        y1: pos,
        x2: end,
        y2: pos,
        stroke: '#5a3f1d',
        'stroke-width': width,
        opacity,
      }),
    );

    const colLabel = svgEl('text', {
      x: pos,
      y: 36,
      class: 'coord-label',
    });
    colLabel.textContent = COLUMNS[i];
    els.layerCoords.appendChild(colLabel);

    const rowLabel = svgEl('text', {
      x: 34,
      y: pos,
      class: 'coord-label',
    });
    rowLabel.textContent = String(i + 1);
    els.layerCoords.appendChild(rowLabel);
  }

  for (const [r, c] of HOSHI) {
    els.layerGrid.appendChild(
      svgEl('circle', {
        cx: pointX(c),
        cy: pointY(r),
        r: 3.8,
        fill: '#3d2a12',
      }),
    );
  }
}

function renderPlayGlyph(isPlaying) {
  els.playIcon.replaceChildren();
  const icon = svgEl('svg', { viewBox: '0 0 20 20', width: 14, height: 14 });
  if (isPlaying) {
    for (const rect of PAUSE_GLYPH_PATHS) {
      icon.appendChild(svgEl('rect', { ...rect, fill: 'currentColor' }));
    }
  } else {
    icon.appendChild(
      svgEl('path', {
        d: PLAY_GLYPH_PATH,
        fill: 'currentColor',
      }),
    );
  }
  els.playIcon.appendChild(icon);
}

function stopPlayback() {
  if (state.timerId !== null) {
    window.clearInterval(state.timerId);
    state.timerId = null;
  }
  updatePlaybackButton();
}

function startPlayback() {
  if (state.moves.length === 0) {
    return;
  }
  if (state.ply >= state.moves.length) {
    state.ply = 0;
    renderBoardState();
  }
  if (state.timerId !== null) {
    window.clearInterval(state.timerId);
  }
  const intervalMs = Math.max(80, Math.round(BASE_INTERVAL_MS / state.speed));
  state.timerId = window.setInterval(() => {
    if (state.ply >= state.moves.length) {
      stopPlayback();
      return;
    }
    state.ply += 1;
    renderBoardState();
    if (state.ply >= state.moves.length) {
      stopPlayback();
    }
  }, intervalMs);
  updatePlaybackButton();
}

function togglePlayback() {
  if (state.timerId !== null) {
    stopPlayback();
  } else {
    startPlayback();
  }
}

function setPly(nextPly, { pause = true } = {}) {
  if (pause) {
    stopPlayback();
  }
  const clamped = Math.max(0, Math.min(Math.trunc(nextPly), state.moves.length));
  if (clamped === state.ply) {
    updateTransportButtons();
    return;
  }
  state.ply = clamped;
  renderBoardState();
}

function updatePlaybackButton() {
  const isPlaying = state.timerId !== null;
  const empty = state.moves.length === 0;
  els.btnPlay.disabled = empty;
  els.btnPlay.setAttribute('aria-pressed', String(isPlaying));
  els.btnPlay.setAttribute('aria-label', isPlaying ? 'Pause' : 'Play');
  els.playLabel.textContent = isPlaying ? 'Pause' : 'Play';
  renderPlayGlyph(isPlaying);
}

function updateTransportButtons() {
  const total = state.moves.length;
  els.btnFirst.disabled = state.ply <= 0;
  els.btnPrev.disabled = state.ply <= 0;
  els.btnNext.disabled = state.ply >= total;
  els.btnLast.disabled = state.ply >= total;
  els.scrubber.disabled = total === 0;
  els.scrubber.max = String(total);
  els.scrubber.value = String(state.ply);
  const pct = total === 0 ? 0 : (state.ply / total) * 100;
  els.scrubber.style.setProperty('--progress', `${pct}%`);
  updatePlaybackButton();
}

function formatStatus(pos) {
  if (pos.winner === 'B') {
    return { text: 'Black wins', kind: 'win', winnerSide: 'B' };
  }
  if (pos.winner === 'W') {
    return { text: 'White wins', kind: 'win', winnerSide: 'W' };
  }
  if (pos.isDraw) {
    return { text: 'Draw', kind: 'draw', winnerSide: null };
  }
  if (pos.ply === pos.total && state.game.source === 'jsonl' && state.game.result) {
    const label = state.game.winner
      ? `${state.game.result} (${state.game.winner})`
      : state.game.result;
    return { text: label, kind: 'neutral', winnerSide: null };
  }
  if (pos.total === 0) {
    return { text: 'Empty board', kind: 'neutral', winnerSide: null };
  }
  if (pos.ply === 0) {
    return { text: 'Start · Black to move', kind: 'neutral', winnerSide: null };
  }
  return {
    text: pos.nextTurn === 'B' ? 'Black to move' : 'White to move',
    kind: 'neutral',
    winnerSide: null,
  };
}

function renderBoardState() {
  const pos = evaluatePosition(state.moves, state.ply);

  // Winning line highlight beneath stones so move numbers stay legible.
  els.layerWinLines.replaceChildren();
  for (const line of pos.winningLines) {
    const first = line[0];
    const last = line[line.length - 1];
    const attrs = {
      x1: pointX(first.col),
      y1: pointY(first.row),
      x2: pointX(last.col),
      y2: pointY(last.row),
      'stroke-linecap': 'round',
    };
    els.layerWinLines.appendChild(
      svgEl('line', {
        ...attrs,
        stroke: '#16a34a',
        'stroke-opacity': '0.46',
        'stroke-width': '22',
      }),
    );
    els.layerWinLines.appendChild(
      svgEl('line', {
        ...attrs,
        stroke: '#86efac',
        'stroke-opacity': '0.92',
        'stroke-width': '5',
        'data-winning-line': 'true',
      }),
    );
  }

  // Stones and optional move numbers.
  els.layerStones.replaceChildren();
  for (let i = 0; i < pos.ply; i += 1) {
    const move = state.moves[i];
    const cx = pointX(move.col);
    const cy = pointY(move.row);
    const isLast = i === pos.ply - 1;
    const isWinning = pos.winningCells.has(`${move.row},${move.col}`);
    const isBlack = move.player === 'B';

    const group = svgEl('g', {
      class: 'stone',
      'data-ply': move.ply,
      'data-player': move.player,
      'data-row': move.row,
      'data-col': move.col,
      'data-coord': move.coord,
      'data-last-move': String(isLast),
      'data-winning-stone': String(isWinning),
    });

    // Soft contact shadow.
    group.appendChild(
      svgEl('circle', {
        cx: cx + 1.3,
        cy: cy + 2.1,
        r: STONE_RADIUS,
        fill: 'rgba(22, 14, 4, 0.34)',
      }),
    );

    // Stone body.
    group.appendChild(
      svgEl('circle', {
        cx,
        cy,
        r: STONE_RADIUS,
        fill: isBlack ? 'url(#stone-black-grad)' : 'url(#stone-white-grad)',
        stroke: isBlack ? '#08090b' : '#8f8779',
        'stroke-width': '1',
      }),
    );

    if (isWinning) {
      group.appendChild(
        svgEl('circle', {
          cx,
          cy,
          r: STONE_RADIUS + 2.2,
          fill: 'none',
          stroke: '#22c55e',
          'stroke-width': '3',
        }),
      );
    }

    if (state.showNumbers) {
      const text = svgEl('text', {
        x: cx,
        y: cy + 0.4,
        class: 'stone-number',
        'font-size': move.ply >= 100 ? '10.5' : '12',
        fill: isBlack ? '#f4f1ea' : '#1b1d20',
      });
      text.textContent = String(move.ply);
      group.appendChild(text);
    }

    els.layerStones.appendChild(group);
  }

  // Last-move ring.
  els.layerMarkers.replaceChildren();
  if (pos.lastMove !== null) {
    const cx = pointX(pos.lastMove.col);
    const cy = pointY(pos.lastMove.row);
    const isAlsoWin = pos.winningCells.has(`${pos.lastMove.row},${pos.lastMove.col}`);
    els.layerMarkers.appendChild(
      svgEl('circle', {
        cx,
        cy,
        r: isAlsoWin ? STONE_RADIUS + 5.1 : STONE_RADIUS + 2.6,
        fill: 'none',
        stroke: '#e85d4a',
        'stroke-width': '2.6',
        'data-last-move-ring': 'true',
        'data-coord': pos.lastMove.coord,
      }),
    );
  }

  // Status banner and player indicators.
  const status = formatStatus(pos);
  els.statusBadge.textContent = status.text;
  els.statusBadge.classList.toggle('is-win', status.kind === 'win');
  els.statusBadge.classList.toggle('is-draw', status.kind === 'draw');
  els.plyCounter.textContent = `Move ${pos.ply} / ${pos.total}`;

  els.blackChip.classList.toggle('is-winner', status.winnerSide === 'B');
  els.whiteChip.classList.toggle('is-winner', status.winnerSide === 'W');
  els.blackChip.classList.toggle('is-active', status.winnerSide === null && pos.nextTurn === 'B');
  els.whiteChip.classList.toggle('is-active', status.winnerSide === null && pos.nextTurn === 'W');

  if (pos.lastMove) {
    const side = pos.lastMove.player === 'B' ? 'Black' : 'White';
    els.lastMovePill.textContent = `Last: #${pos.lastMove.ply} ${side} ${pos.lastMove.coord} (${pos.lastMove.token})`;
    els.lastMovePill.hidden = false;
  } else {
    els.lastMovePill.textContent = 'Opening position';
    els.lastMovePill.hidden = false;
  }

  const winSummary =
    pos.winningLines.length > 0
      ? ` Winning line: ${pos.winningLines
          .map((line) => `${formatCoord(line[0].row, line[0].col)} to ${formatCoord(line.at(-1).row, line.at(-1).col)}`)
          .join(', ')}.`
      : '';
  els.boardSvg.setAttribute(
    'aria-label',
    `15 by 15 Gomoku board, move ${pos.ply} of ${pos.total}. ${status.text}.${winSummary}`,
  );

  // Sync move list highlights.
  const buttons = els.moveList.querySelectorAll('.move-item');
  for (const btn of buttons) {
    const btnPly = Number.parseInt(btn.dataset.ply, 10);
    btn.classList.toggle('is-current', btnPly === pos.ply);
    btn.classList.toggle('is-future', btnPly > pos.ply);
    btn.classList.toggle('is-winning', pos.winPly !== null && btnPly === pos.winPly);
    if (btnPly === pos.ply) {
      btn.setAttribute('aria-current', 'step');
      if (typeof btn.scrollIntoView === 'function') {
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    } else {
      btn.removeAttribute('aria-current');
    }
  }

  updateTransportButtons();
}

function renderMoveList() {
  els.moveList.replaceChildren();
  const count = state.moves.length;
  els.moveCountLabel.textContent = count === 1 ? '1 move' : `${count} moves`;
  els.btnCopySgf.disabled = count === 0;

  if (count === 0) {
    const empty = document.createElement('p');
    empty.className = 'move-list-empty';
    empty.textContent = 'No moves in this game yet.';
    els.moveList.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const move of state.moves) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'move-item';
    btn.dataset.ply = String(move.ply);
    btn.setAttribute('role', 'listitem');
    btn.setAttribute(
      'aria-label',
      `Move ${move.ply}: ${move.player === 'B' ? 'Black' : 'White'} ${move.coord}`,
    );

    const num = document.createElement('span');
    num.className = 'move-item-num';
    num.textContent = `${move.ply}.`;

    const pip = document.createElement('span');
    pip.className = `stone-pip ${move.player === 'B' ? 'stone-pip--black' : 'stone-pip--white'}`;
    pip.setAttribute('aria-hidden', 'true');

    const coord = document.createElement('span');
    coord.className = 'move-item-coord';
    coord.textContent = move.coord;

    const hex = document.createElement('span');
    hex.className = 'move-item-hex';
    hex.textContent = move.token;

    btn.append(num, pip, coord, hex);
    btn.addEventListener('click', () => setPly(move.ply));
    fragment.appendChild(btn);
  }
  els.moveList.appendChild(fragment);
}

function showFeedback(el, message) {
  if (!message) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.textContent = message;
  el.hidden = false;
}

function loadGame(game, moves, warnings = [], initialPly = moves.length) {
  stopPlayback();
  state.game = game;
  state.moves = moves;
  state.warnings = warnings;
  state.ply = Math.max(0, Math.min(initialPly, moves.length));

  els.blackName.textContent = game.black;
  els.whiteName.textContent = game.white;
  els.gameCaption.textContent = game.caption;
  els.sgfInput.value = formatSgf(moves);
  showFeedback(els.sgfError, '');
  showFeedback(els.sgfWarning, warnings.length > 0 ? warnings[0] : '');

  renderMoveList();
  renderBoardState();
}

function loadDefaultGame() {
  state.jsonlGames = [];
  state.jsonlIndex = -1;
  els.jsonlGamesSection.hidden = true;
  els.jsonlGameList.replaceChildren();
  showFeedback(els.jsonlError, '');

  const parsed = parseSgf(DEFAULT_GAME.sgf);
  loadGame(
    {
      source: 'default',
      black: DEFAULT_GAME.black,
      white: DEFAULT_GAME.white,
      result: DEFAULT_GAME.result,
      winner: DEFAULT_GAME.winner,
      caption: `${DEFAULT_GAME.subtitle} — ${DEFAULT_GAME.summary}`,
    },
    parsed.moves,
    parsed.warnings,
    parsed.moves.length,
  );
}

function renderJsonlGameList() {
  els.jsonlGameList.replaceChildren();
  const count = state.jsonlGames.length;
  els.jsonlGamesTitle.textContent = count === 1 ? 'Loaded Games (1)' : `Loaded Games (${count})`;
  els.jsonlGamesSection.hidden = count === 0;

  const fragment = document.createDocumentFragment();
  state.jsonlGames.forEach((entry, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'game-option';
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', String(index === state.jsonlIndex));
    btn.dataset.gameIndex = String(index);

    const top = document.createElement('div');
    top.className = 'game-option-top';

    const label = document.createElement('span');
    label.textContent = `#${entry.game} · ${entry.black} vs ${entry.white}`;

    const moves = document.createElement('span');
    moves.textContent = `${entry.moves.length}m`;

    top.append(label, moves);

    const sub = document.createElement('div');
    sub.className = 'game-option-sub';
    sub.textContent = entry.winner ? `${entry.result} · winner: ${entry.winner}` : entry.result;

    btn.append(top, sub);
    btn.addEventListener('click', () => selectJsonlGame(index));
    fragment.appendChild(btn);
  });

  els.jsonlGameList.appendChild(fragment);
}

function selectJsonlGame(index) {
  const entry = state.jsonlGames[index];
  if (!entry) {
    return;
  }
  state.jsonlIndex = index;
  renderJsonlGameList();
  loadGame(
    {
      source: 'jsonl',
      black: entry.black,
      white: entry.white,
      result: entry.result,
      winner: entry.winner,
      caption: `JSONL game #${entry.game} · ${entry.result}${entry.winner ? ` (winner: ${entry.winner})` : ''}`,
    },
    entry.moves,
    entry.warnings,
    entry.moves.length,
  );
}

function handleLoadSgf() {
  const parsed = parseSgf(els.sgfInput.value);
  if (!parsed.ok) {
    showFeedback(els.sgfError, parsed.error);
    return;
  }
  state.jsonlIndex = -1;
  renderJsonlGameList();
  loadGame(
    {
      source: 'sgf',
      black: 'Black',
      white: 'White',
      result: '',
      winner: null,
      caption: `Custom hex SGF · ${parsed.moves.length} ${parsed.moves.length === 1 ? 'move' : 'moves'}`,
    },
    parsed.moves,
    parsed.warnings,
    parsed.moves.length,
  );
}

function handleLoadJsonl(rawText) {
  const parsed = parseTournamentJsonl(rawText);
  if (!parsed.ok) {
    showFeedback(els.jsonlError, parsed.error);
    return;
  }
  showFeedback(els.jsonlError, '');
  state.jsonlGames = parsed.games;
  selectJsonlGame(0);
}

function activateTab(tab) {
  const isSgf = tab === 'sgf';
  els.tabSgf.setAttribute('aria-selected', String(isSgf));
  els.tabJsonl.setAttribute('aria-selected', String(!isSgf));
  els.panelSgf.hidden = !isSgf;
  els.panelJsonl.hidden = isSgf;
}

function bindEvents() {
  els.btnFirst.addEventListener('click', () => setPly(0));
  els.btnPrev.addEventListener('click', () => setPly(state.ply - 1));
  els.btnPlay.addEventListener('click', () => togglePlayback());
  els.btnNext.addEventListener('click', () => setPly(state.ply + 1));
  els.btnLast.addEventListener('click', () => setPly(state.moves.length));

  els.scrubber.addEventListener('input', (event) => {
    setPly(Number.parseInt(event.target.value, 10));
  });

  els.speedSelect.addEventListener('change', (event) => {
    const nextSpeed = Number.parseFloat(event.target.value);
    state.speed = Number.isFinite(nextSpeed) && nextSpeed > 0 ? nextSpeed : 1;
    if (state.timerId !== null) {
      startPlayback();
    }
  });

  els.btnNumbers.addEventListener('click', () => {
    state.showNumbers = !state.showNumbers;
    els.btnNumbers.setAttribute('aria-pressed', String(state.showNumbers));
    renderBoardState();
  });

  els.btnCopySgf.addEventListener('click', async () => {
    const text = formatSgf(state.moves);
    if (!text) {
      return;
    }
    const previous = els.btnCopySgf.textContent;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        els.btnCopySgf.textContent = 'Copied';
      } else {
        els.sgfInput.select();
        els.btnCopySgf.textContent = 'Selected';
      }
    } catch {
      els.sgfInput.select();
      els.btnCopySgf.textContent = 'Selected';
    }
    window.setTimeout(() => {
      els.btnCopySgf.textContent = previous;
    }, 1400);
  });

  els.tabSgf.addEventListener('click', () => activateTab('sgf'));
  els.tabJsonl.addEventListener('click', () => activateTab('jsonl'));

  els.btnLoadSgf.addEventListener('click', handleLoadSgf);
  els.btnResetDefault.addEventListener('click', loadDefaultGame);
  els.btnClearJsonl.addEventListener('click', loadDefaultGame);

  els.btnLoadJsonl.addEventListener('click', () => {
    handleLoadJsonl(els.jsonlInput.value);
  });

  els.jsonlFile.addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) {
      return;
    }
    const text = await file.text();
    els.jsonlInput.value = text;
    handleLoadJsonl(text);
    event.target.value = '';
  });

  els.jsonlDropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    els.jsonlDropzone.classList.add('is-dragover');
  });
  els.jsonlDropzone.addEventListener('dragleave', () => {
    els.jsonlDropzone.classList.remove('is-dragover');
  });
  els.jsonlDropzone.addEventListener('drop', async (event) => {
    event.preventDefault();
    els.jsonlDropzone.classList.remove('is-dragover');
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (!file) {
      return;
    }
    const text = await file.text();
    els.jsonlInput.value = text;
    handleLoadJsonl(text);
  });

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    const target = event.target;
    const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
    const isEditable =
      tag === 'textarea' ||
      tag === 'select' ||
      (tag === 'input' && target.type !== 'range') ||
      Boolean(target && target.isContentEditable);

    if (event.key === 'Escape' && state.timerId !== null) {
      stopPlayback();
      return;
    }

    if (event.key === ' ' || event.code === 'Space') {
      if (isEditable || tag === 'input' || tag === 'button' || tag === 'a') {
        return;
      }
      event.preventDefault();
      togglePlayback();
      return;
    }

    if (isEditable || tag === 'input') {
      return;
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setPly(state.ply - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setPly(state.ply + 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setPly(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setPly(state.moves.length);
    }
  });
}

buildStaticBoard();
bindEvents();
loadDefaultGame();
