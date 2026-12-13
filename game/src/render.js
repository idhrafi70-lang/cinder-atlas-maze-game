// All drawing: the inked maze board, the atlas sidebar that fills as you
// chart, and the title / victory panels. Canvas 2D only, no image assets —
// every wall, flame and sprite is painted from the state each frame.

import { STAGE, BOARD, SIDEBAR, LEVELS, RELICS } from './config.js';
import { cellIndex, distancesFrom, ashGateState } from './maze.js';
import { cellHash } from './random.js';
import { chartedShare, formatTime, streakWindow, SCREEN_TITLE, SCREEN_WIN, SCREEN_CAMPAIGN, SCREEN_FAILED, SCREEN_DRAFT } from './world.js';
import { currentObjective, scoreBreakdown, medalsFor, totalStars } from './score.js';

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

export function boardGeometry(maze) {
  const cell = Math.min(BOARD.width / maze.cols, BOARD.height / maze.rows);
  return {
    cell,
    ox: BOARD.x + (BOARD.width - cell * maze.cols) / 2,
    oy: BOARD.y + (BOARD.height - cell * maze.rows) / 2,
  };
}

export function cellAtPoint(state, x, y) {
  const geo = boardGeometry(state.maze);
  const cx = Math.floor((x - geo.ox) / geo.cell);
  const cy = Math.floor((y - geo.oy) / geo.cell);
  if (cx < 0 || cy < 0 || cx >= state.maze.cols || cy >= state.maze.rows) return null;
  return { x: cx, y: cy };
}

/** Clickable rectangles for the current screen; the main loop hit-tests
 * mouse clicks against these and the renderer paints them. */
export function buttonsFor(state) {
  const buttons = [];
  if (state.screen === SCREEN_TITLE) {
    buttons.push({ id: 'start', x: 210, y: 548, width: 300, height: 56, label: 'Begin charting' });
    buttons.push({ id: 'new-seed', x: 526, y: 548, width: 190, height: 56, label: '↻ New atlas' });
    LEVELS.forEach((level, i) => {
      buttons.push({
        id: 'level', level: i,
        x: 150 + i * 86, y: 472, width: 76, height: 52,
        label: `${i + 1}`, sub: ['Ember', 'Soot', 'Verdigris', 'Cinder', 'Ashen', 'Heart'][i],
        locked: i >= state.unlocked,
      });
    });
  } else if (state.screen === SCREEN_FAILED) {
    buttons.push({ id: 'restart', x: 300, y: 512, width: 240, height: 54, label: 'Retry depth ↺' });
    buttons.push({ id: 'menu', x: 556, y: 512, width: 200, height: 54, label: 'Atlas menu' });
  } else if (state.screen === SCREEN_DRAFT) {
    (state.draftOffers || []).forEach((id, i) => {
      buttons.push({ id: 'relic', index: i, relic: id, x: 150 + i * 340, y: 252, width: 300, height: 308, label: id });
    });
  } else if (state.screen === SCREEN_WIN || state.screen === SCREEN_CAMPAIGN) {
    const last = state.levelIndex >= LEVELS.length - 1;
    // One centred row (277..703, panel centre 490); the menu button below
    // spans exactly the same edges, so the panel reads as one block.
    buttons.push({ id: last ? 'menu' : 'next', x: 277, y: 512, width: 240, height: 54, label: last ? 'Back to the atlas' : 'Draft a relic →' });
    buttons.push({ id: 'restart', x: 533, y: 512, width: 170, height: 54, label: 'Replay' });
    if (!last) buttons.push({ id: 'menu', x: 277, y: 578, width: 426, height: 44, label: 'Atlas menu' });
  } else {
    buttons.push({ id: 'lantern', x: SIDEBAR.x + 19, y: 618, width: 98, height: 44, label: '✦ Lantern' });
    buttons.push({ id: 'warp', x: SIDEBAR.x + 125, y: 618, width: 98, height: 44, label: '◎ Warp E' });
    buttons.push({ id: 'restart', x: SIDEBAR.x + 231, y: 618, width: 98, height: 44, label: '↺ Restart' });
  }
  return buttons;
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function panel(ctx, x, y, width, height, fill = 'rgba(13,17,26,0.92)') {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  roundRect(ctx, x, y, width, height, 16);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
  roundRect(ctx, x, y, width, height, 16);
  ctx.strokeStyle = 'rgba(232,179,75,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function flame(ctx, x, y, size, colour, flicker) {
  ctx.save();
  ctx.translate(x, y);
  const sway = Math.sin(flicker * 7 + x) * size * 0.08;
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 2.4);
  gradient.addColorStop(0, 'rgba(255,190,80,0.5)');
  gradient.addColorStop(1, 'rgba(255,150,50,0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(0, 0, size * 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -size * 1.25);
  ctx.quadraticCurveTo(size * 0.75 + sway, -size * 0.2, size * 0.42, size * 0.55);
  ctx.quadraticCurveTo(size * 0.2, size * 0.95, 0, size * 0.95);
  ctx.quadraticCurveTo(-size * 0.2, size * 0.95, -size * 0.42, size * 0.55);
  ctx.quadraticCurveTo(-size * 0.75 + sway, -size * 0.2, 0, -size * 1.25);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, size * 0.35, size * 0.24, size * 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3c4';
  ctx.fill();
  ctx.restore();
}

function drawBackground(ctx, state) {
  const gradient = ctx.createLinearGradient(0, 0, 0, STAGE.height);
  gradient.addColorStop(0, '#101623');
  gradient.addColorStop(0.55, '#0b0f18');
  gradient.addColorStop(1, '#080a10');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  // Drifting ash motes.
  ctx.fillStyle = 'rgba(255,214,150,0.5)';
  for (let i = 0; i < 70; i += 1) {
    const x = (cellHash(i, 3) * STAGE.width + state.time * (4 + cellHash(i, 4) * 7)) % STAGE.width;
    const y = (cellHash(i, 5) * STAGE.height + Math.sin(state.time * 0.6 + i) * 6 + STAGE.height) % STAGE.height;
    ctx.globalAlpha = 0.12 + cellHash(i, 6) * 0.3;
    ctx.beginPath();
    ctx.arc(x, y, 1 + cellHash(i, 7) * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawHeader(ctx, state) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f4e3bb';
  ctx.font = `700 38px ${SERIF}`;
  ctx.fillText('CINDER ATLAS', BOARD.x, 52);
  ctx.fillStyle = '#e8b34b';
  ctx.font = `600 17px ${SANS}`;
  const objective = state.gateOpen
    ? 'The Dawn Gate stands open — run for the light, the Cinder Wisp is coming!'
    : `Gather ${state.level.embers} embers · chain a streak · ash gates cycle · dodge the Cinder Wisp`;
  ctx.fillText(objective, BOARD.x + 2, 78);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9fb4c7';
  ctx.font = `600 16px ${SANS}`;
  ctx.fillText(`DEPTH ${state.levelIndex + 1} / ${LEVELS.length}`, BOARD.x + BOARD.width, 40);
  ctx.fillStyle = '#f4e3bb';
  ctx.font = `italic 600 21px ${SERIF}`;
  ctx.fillText(state.level.name, BOARD.x + BOARD.width, 66);
}

function drawMaze(ctx, state) {
  const { maze, level } = state;
  const palette = level.palette;
  const geo = boardGeometry(maze);
  const { cell, ox, oy } = geo;
  const px = (cx) => ox + cx * cell;
  const py = (cy) => oy + cy * cell;

  // Board frame and floor.
  panel(ctx, BOARD.x - 10, BOARD.y - 10, BOARD.width + 20, BOARD.height + 20, 'rgba(10,13,20,0.96)');
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      const charted = state.charted[cellIndex(maze, x, y)];
      ctx.fillStyle = (x + y) % 2 === 0 ? palette.floorA : palette.floorB;
      ctx.fillRect(px(x), py(y), cell + 0.5, cell + 0.5);
      if (charted === 2) {
        ctx.fillStyle = 'rgba(255,196,92,0.20)';
        ctx.fillRect(px(x), py(y), cell + 0.5, cell + 0.5);
      } else if (charted === 1) {
        ctx.fillStyle = 'rgba(255,220,150,0.07)';
        ctx.fillRect(px(x), py(y), cell + 0.5, cell + 0.5);
      }
      // Floor grit.
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      for (let g = 0; g < 3; g += 1) {
        ctx.fillRect(
          px(x) + cellHash(x, y, g) * (cell - 3),
          py(y) + cellHash(y, x, g + 9) * (cell - 3),
          2, 2,
        );
      }
    }
  }

  // Ink trail: the route already charted, dotted in gold.
  ctx.fillStyle = palette.ink;
  for (const idx of state.trail) {
    const cx = idx % maze.cols;
    const cy = Math.floor(idx / maze.cols);
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(px(cx + 0.5), py(cy + 0.5), Math.max(2.2, cell * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Chalk marks.
  ctx.strokeStyle = 'rgba(240,244,248,0.9)';
  ctx.lineWidth = Math.max(2, cell * 0.07);
  ctx.lineCap = 'round';
  for (const idx of state.chalk) {
    const cx = idx % maze.cols;
    const cy = Math.floor(idx / maze.cols);
    const r = cell * 0.22;
    ctx.beginPath();
    ctx.moveTo(px(cx + 0.5) - r, py(cy + 0.5) - r);
    ctx.lineTo(px(cx + 0.5) + r, py(cy + 0.5) + r);
    ctx.moveTo(px(cx + 0.5) + r, py(cy + 0.5) - r);
    ctx.lineTo(px(cx + 0.5) - r, py(cy + 0.5) + r);
    ctx.stroke();
  }

  // Click-to-walk route preview: dotted ink to the hovered corridor, so a
  // click is a plan you can see before you commit your steps to it.
  if (state.previewPath && state.previewPath.length > 0 && state.screen === 'play') {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = Math.max(2.5, cell * 0.09);
    ctx.lineCap = 'round';
    ctx.setLineDash([0.1, cell * 0.34]);
    ctx.beginPath();
    ctx.moveTo(px(state.player.x), py(state.player.y));
    for (const step of state.previewPath) ctx.lineTo(px(step.x + 0.5), py(step.y + 0.5));
    ctx.stroke();
    ctx.setLineDash([]);
    const end = state.previewPath[state.previewPath.length - 1];
    ctx.strokeStyle = 'rgba(255,217,122,0.95)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(px(end.x + 0.5), py(end.y + 0.5), cell * 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Lantern hint sparks.
  if (state.time < state.hintUntil && state.hintPath.length > 0) {
    state.hintPath.forEach((step, i) => {
      const pulse = 0.55 + 0.45 * Math.sin(state.time * 6 - i * 0.7);
      ctx.globalAlpha = Math.max(0.15, pulse) * (1 - i / (state.hintPath.length + 2));
      flame(ctx, px(step.x + 0.5), py(step.y + 0.5), cell * 0.16, '#ffd166', state.time + i);
    });
    ctx.globalAlpha = 1;
  }

  for (const ember of maze.embers) {
    if (!ember.taken) flame(ctx, px(ember.x + 0.5), py(ember.y + 0.5), cell * 0.3, '#ff9a3d', state.time + ember.x);
  }

  // Walls: shadow pass, body pass, highlight pass.
  const passes = [
    { dy: cell * 0.09, colour: 'rgba(0,0,0,0.45)', width: cell * 0.34 },
    { dy: 0, colour: palette.wallSide, width: cell * 0.34 },
    { dy: -cell * 0.045, colour: palette.wallTop, width: cell * 0.26 },
  ];
  ctx.lineCap = 'round';
  for (const pass of passes) {
    ctx.strokeStyle = pass.colour;
    ctx.lineWidth = pass.width;
    ctx.beginPath();
    for (const cellDef of maze.cells) {
      const x0 = px(cellDef.x);
      const y0 = py(cellDef.y) + pass.dy;
      if (cellDef.walls.n) { ctx.moveTo(x0, y0); ctx.lineTo(x0 + cell, y0); }
      if (cellDef.walls.w) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 + cell); }
      if (cellDef.y === maze.rows - 1 && cellDef.walls.s) { ctx.moveTo(x0, y0 + cell); ctx.lineTo(x0 + cell, y0 + cell); }
      if (cellDef.x === maze.cols - 1 && cellDef.walls.e) { ctx.moveTo(x0 + cell, y0); ctx.lineTo(x0 + cell, y0 + cell); }
    }
    ctx.stroke();
  }
  // Wall-top sparkle line.
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = Math.max(1, cell * 0.035);
  ctx.beginPath();
  for (const cellDef of maze.cells) {
    const x0 = px(cellDef.x);
    const y0 = py(cellDef.y) - cell * 0.1;
    if (cellDef.walls.n) { ctx.moveTo(x0 + 2, y0); ctx.lineTo(x0 + cell - 2, y0); }
  }
  ctx.stroke();

  drawAshGates(ctx, state, geo);
  drawGate(ctx, state, geo);
  for (const shard of maze.shards) {
    if (!shard.taken) drawShard(ctx, state, geo, shard);
  }
  for (const portal of maze.portals) drawPortal(ctx, state, geo, portal);
  drawStartMarker(ctx, state, geo);
  drawPlayer(ctx, state, geo);
  if (state.screen === 'play') drawObjectiveArrow(ctx, state, geo);
  for (const wisp of state.wisps) drawWisp(ctx, state, geo, wisp);
  drawEntityLabels(ctx, state, geo);

  // Particles and floating notes.
  for (const particle of state.particles) {
    ctx.globalAlpha = 1 - particle.age / particle.life;
    ctx.fillStyle = particle.colour;
    ctx.beginPath();
    ctx.arc(px(particle.x), py(particle.y), Math.max(1.5, particle.size * cell), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  for (const item of state.floaters) {
    const rise = item.age * cell * 0.7;
    // Hold full strength long enough to read, then fade at the very end —
    // a warning that spends its life half-transparent helps nobody.
    const spent = item.age / item.life;
    ctx.globalAlpha = spent < 0.65 ? 1 : Math.max(0, 1 - (spent - 0.65) / 0.35);
    ctx.font = `800 ${Math.min(21, Math.max(14, cell * 0.46))}px ${SANS}`;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 4;
    const fx = Math.max(BOARD.x + 90, Math.min(BOARD.x + BOARD.width - 90, px(item.x)));
    ctx.strokeText(item.text, fx, py(item.y) - rise);
    ctx.fillStyle = item.colour;
    ctx.fillText(item.text, fx, py(item.y) - rise);
  }
  ctx.globalAlpha = 1;

  drawStreakPill(ctx, state);

  // Hover cell highlight.
  if (state.hoverCell && state.screen === 'play') {
    ctx.strokeStyle = 'rgba(255,217,122,0.85)';
    ctx.lineWidth = 2;
    roundRect(ctx, px(state.hoverCell.x) + 2, py(state.hoverCell.y) + 2, cell - 4, cell - 4, 6);
    ctx.stroke();
  }
}


/** Ash gates: stone slabs on the braid shortcuts, cycling open and shut.
 * Open is a pale frame you can slip through; shut is a grey slab with
 * glowing cracks; the last two seconds before a flip the cracks flare and
 * a countdown pill names what is about to happen. */
function drawAshGates(ctx, state, geo) {
  const { cell } = geo;
  for (const gate of state.maze.ashGates || []) {
    const info = ashGateState(gate, state.time);
    const mx = geo.ox + ((gate.ax + gate.bx) / 2 + 0.5) * cell;
    const my = geo.oy + ((gate.ay + gate.by) / 2 + 0.5) * cell;
    const vertical = gate.bx !== gate.ax; // passage runs east-west, slab stands vertical
    const w = vertical ? cell * 0.36 : cell * 0.94;
    const h = vertical ? cell * 0.94 : cell * 0.36;
    ctx.save();
    if (info.open) {
      // Retracted into the floor: two ash posts and a faint threshold.
      ctx.fillStyle = 'rgba(190,180,165,0.20)';
      roundRect(ctx, mx - w / 2, my - h / 2, w, h, 4);
      ctx.fill();
      ctx.fillStyle = '#8d8272';
      const post = cell * 0.16;
      if (vertical) {
        ctx.fillRect(mx - post / 2, my - h / 2 - post / 2, post, post);
        ctx.fillRect(mx - post / 2, my + h / 2 - post / 2, post, post);
      } else {
        ctx.fillRect(mx - w / 2 - post / 2, my - post / 2, post, post);
        ctx.fillRect(mx + w / 2 - post / 2, my - post / 2, post, post);
      }
    } else {
      const slab = ctx.createLinearGradient(mx - w / 2, my - h / 2, mx + w / 2, my + h / 2);
      slab.addColorStop(0, '#7a6f60');
      slab.addColorStop(0.5, '#5d5347');
      slab.addColorStop(1, '#453c33');
      ctx.fillStyle = slab;
      roundRect(ctx, mx - w / 2, my - h / 2, w, h, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,16,12,0.8)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // Glowing cracks: always lit when shut, flaring as the flip nears.
    const flare = info.telegraph ? 0.65 + 0.35 * Math.sin(state.time * 10) : 0.75;
    ctx.strokeStyle = info.open
      ? `rgba(255,150,70,${(info.telegraph ? flare : 0.28).toFixed(2)})`
      : `rgba(255,140,60,${flare.toFixed(2)})`;
    ctx.lineWidth = Math.max(1.6, cell * 0.045);
    ctx.lineCap = 'round';
    const cracks = vertical
      ? [[-0.08, -0.4, 0.06, -0.15], [0.06, -0.15, -0.05, 0.12], [-0.05, 0.12, 0.08, 0.4]]
      : [[-0.4, -0.08, -0.15, 0.06], [-0.15, 0.06, 0.12, -0.05], [0.12, -0.05, 0.4, 0.08]];
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of cracks) {
      ctx.moveTo(mx + x1 * cell, my + y1 * cell);
      ctx.lineTo(mx + x2 * cell, my + y2 * cell);
    }
    ctx.stroke();
    // The name pill is placed by drawEntityLabels, which keeps every
    // label on the board from ever sitting on another.
    ctx.restore();
  }
}

/** The ember streak pill over the board: multiplier and the window left
 * to chain the next pickup, impossible to miss while it burns. */
function drawStreakPill(ctx, state) {
  const streak = state.streak;
  if (!streak || streak.count === 0 || state.time > streak.until || state.screen !== 'play') return;
  const left = Math.max(0, streak.until - state.time);
  const share = Math.min(1, left / streakWindow(state));
  const hot = streak.multiplier >= 2;
  const x = BOARD.x + 14;
  const y = BOARD.y + 14;
  const width = 252;
  ctx.save();
  roundRect(ctx, x, y, width, 52, 14);
  ctx.fillStyle = hot ? 'rgba(96,40,6,0.94)' : 'rgba(40,30,20,0.88)';
  ctx.fill();
  ctx.strokeStyle = hot ? '#ffb84d' : 'rgba(232,179,75,0.55)';
  ctx.lineWidth = hot ? 2.4 : 1.4;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = hot ? '#ffe3b3' : '#e8dcc2';
  ctx.font = `900 24px ${SANS}`;
  ctx.fillText(`🔥 STREAK x${streak.multiplier}`, x + 16, y + 32);
  ctx.font = `700 14px ${SANS}`;
  ctx.fillStyle = '#ffcf9a';
  ctx.textAlign = 'right';
  ctx.fillText(`${left.toFixed(0)}s`, x + width - 14, y + 32);
  roundRect(ctx, x + 14, y + 40, width - 28, 7, 3);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  roundRect(ctx, x + 14, y + 40, (width - 28) * share, 7, 3);
  ctx.fillStyle = hot ? '#ffb84d' : '#c9a86a';
  ctx.fill();
  ctx.restore();
}

function drawShard(ctx, state, geo, shard) {
  const x = geo.ox + (shard.x + 0.5) * geo.cell;
  const bob = Math.sin(state.time * 2.6 + shard.x * 1.7 + shard.y) * geo.cell * 0.05;
  const y = geo.oy + (shard.y + 0.5) * geo.cell + bob;
  const r = geo.cell * 0.21;
  ctx.save();
  const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
  halo.addColorStop(0, 'rgba(127,231,220,0.55)');
  halo.addColorStop(1, 'rgba(127,231,220,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.35);
  ctx.lineTo(x + r * 0.72, y);
  ctx.lineTo(x, y + r * 1.35);
  ctx.lineTo(x - r * 0.72, y);
  ctx.closePath();
  const crystal = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  crystal.addColorStop(0, '#d9fff8');
  crystal.addColorStop(0.5, '#54d8c8');
  crystal.addColorStop(1, '#1d8f96');
  ctx.fillStyle = crystal;
  ctx.fill();
  ctx.strokeStyle = 'rgba(230,255,250,0.9)';
  ctx.lineWidth = Math.max(1.2, geo.cell * 0.035);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.35);
  ctx.lineTo(x, y + r * 1.35);
  ctx.strokeStyle = 'rgba(10,70,76,0.45)';
  ctx.stroke();
  ctx.restore();
}

function drawPortal(ctx, state, geo, portal) {
  const x = geo.ox + (portal.x + 0.5) * geo.cell;
  const y = geo.oy + (portal.y + 0.5) * geo.cell;
  const cell = geo.cell;
  const ready = state.time >= state.portalCooldownUntil;
  const standing = state.player.cellX === portal.x && state.player.cellY === portal.y;
  ctx.save();
  const halo = ctx.createRadialGradient(x, y, 0, x, y, cell * 1.15);
  halo.addColorStop(0, ready ? 'rgba(167,120,255,0.55)' : 'rgba(120,110,160,0.3)');
  halo.addColorStop(1, 'rgba(167,120,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, cell * 1.15, 0, Math.PI * 2);
  ctx.fill();
  // Stone brazier bowl.
  ctx.beginPath();
  ctx.moveTo(x - cell * 0.34, y + cell * 0.08);
  ctx.lineTo(x + cell * 0.34, y + cell * 0.08);
  ctx.lineTo(x + cell * 0.2, y + cell * 0.38);
  ctx.lineTo(x - cell * 0.2, y + cell * 0.38);
  ctx.closePath();
  ctx.fillStyle = '#4a3d63';
  ctx.fill();
  ctx.strokeStyle = '#b78cff';
  ctx.lineWidth = Math.max(1.5, cell * 0.045);
  ctx.stroke();
  // Swirling violet ring: two arcs chasing each other, faster when ready.
  const spin = state.time * (ready ? 2.4 : 0.7) + portal.x;
  for (const offset of [0, Math.PI]) {
    ctx.beginPath();
    ctx.arc(x, y - cell * 0.1, cell * 0.3, spin + offset, spin + offset + Math.PI * 1.15);
    ctx.strokeStyle = ready ? '#cdb2ff' : 'rgba(160,150,190,0.7)';
    ctx.lineWidth = Math.max(2.5, cell * 0.09);
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, y - cell * 0.1, cell * 0.11 + Math.sin(state.time * 4 + portal.y) * cell * 0.02, 0, Math.PI * 2);
  ctx.fillStyle = ready ? '#efe6ff' : '#9a92b8';
  ctx.fill();
  if (standing && ready && state.screen === 'play') {
    ctx.strokeStyle = `rgba(205,178,255,${0.65 + 0.35 * Math.sin(state.time * 6)})`;
    ctx.lineWidth = 3;
    roundRect(ctx, x - cell * 0.46, y - cell * 0.46, cell * 0.92, cell * 0.92, 8);
    ctx.stroke();
  }
  ctx.restore();
}

/** A small gold arrow orbiting the cartographer, pointing the way the
 * current objective lies — the goal is never a guess, only a route. */
function drawObjectiveArrow(ctx, state, geo) {
  const objective = currentObjective(state);
  const dx = objective.x + 0.5 - state.player.x;
  const dy = objective.y + 0.5 - state.player.y;
  if (Math.hypot(dx, dy) < 0.8) return;
  const angle = Math.atan2(dy, dx);
  const orbit = geo.cell * (0.88 + 0.07 * Math.sin(state.time * 3.2));
  const x = geo.ox + state.player.x * geo.cell + Math.cos(angle) * orbit;
  const y = geo.oy + state.player.y * geo.cell + Math.sin(angle) * orbit;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(geo.cell * 0.22, 0);
  ctx.lineTo(-geo.cell * 0.14, -geo.cell * 0.15);
  ctx.lineTo(-geo.cell * 0.05, 0);
  ctx.lineTo(-geo.cell * 0.14, geo.cell * 0.15);
  ctx.closePath();
  ctx.fillStyle = objective.kind === 'gate' ? '#fff3c4' : '#ffb84d';
  ctx.shadowColor = 'rgba(255,170,60,0.9)';
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.restore();
}

function drawStartMarker(ctx, state, geo) {
  const { maze } = state;
  const x = geo.ox + (maze.start.x + 0.5) * geo.cell;
  const y = geo.oy + (maze.start.y + 0.5) * geo.cell;
  ctx.save();
  ctx.strokeStyle = 'rgba(159,180,199,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, geo.cell * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#cfe0ee';
  ctx.font = `800 ${Math.max(10, geo.cell * 0.34)}px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('S', x, y + 1);
  ctx.restore();
}

function drawGate(ctx, state, geo) {
  const { maze } = state;
  const x = geo.ox + (maze.gate.x + 0.5) * geo.cell;
  const y = geo.oy + (maze.gate.y + 0.5) * geo.cell;
  const cell = geo.cell;
  ctx.save();
  // Beacon of dawn light, visible across the whole board.
  const beam = ctx.createLinearGradient(0, BOARD.y, 0, y);
  beam.addColorStop(0, state.gateOpen ? 'rgba(255,220,140,0.30)' : 'rgba(170,200,230,0.13)');
  beam.addColorStop(1, 'rgba(255,220,140,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(x - cell * 0.16, BOARD.y);
  ctx.lineTo(x + cell * 0.16, BOARD.y);
  ctx.lineTo(x + cell * 0.55, y);
  ctx.lineTo(x - cell * 0.55, y);
  ctx.closePath();
  ctx.fill();
  const halo = ctx.createRadialGradient(x, y, 0, x, y, cell * 1.5);
  halo.addColorStop(0, state.gateOpen ? 'rgba(255,214,110,0.75)' : 'rgba(150,180,215,0.4)');
  halo.addColorStop(1, 'rgba(255,214,110,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, cell * 1.5, 0, Math.PI * 2);
  ctx.fill();
  // Arch.
  const w = cell * 0.72;
  const h = cell * 0.92;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y + h / 2);
  ctx.lineTo(x - w / 2, y - h * 0.08);
  ctx.quadraticCurveTo(x, y - h * 0.72, x + w / 2, y - h * 0.08);
  ctx.lineTo(x + w / 2, y + h / 2);
  ctx.closePath();
  const door = ctx.createLinearGradient(0, y - h / 2, 0, y + h / 2);
  if (state.gateOpen) {
    door.addColorStop(0, '#fff6d8');
    door.addColorStop(1, '#ffb84d');
  } else {
    door.addColorStop(0, '#5d7186');
    door.addColorStop(1, '#33465c');
  }
  ctx.fillStyle = door;
  ctx.fill();
  ctx.strokeStyle = state.gateOpen ? '#ffe08a' : '#9fb4c7';
  ctx.lineWidth = Math.max(2, cell * 0.07);
  ctx.stroke();
  if (!state.gateOpen) {
    // Seal bars and the ember count still owed.
    ctx.strokeStyle = 'rgba(10,14,20,0.65)';
    ctx.lineWidth = Math.max(2, cell * 0.08);
    for (const offset of [-0.18, 0.18]) {
      ctx.beginPath();
      ctx.moveTo(x + cell * offset, y - h * 0.34);
      ctx.lineTo(x + cell * offset, y + h / 2);
      ctx.stroke();
    }
  }
  if (state.gateOpen) {
    ctx.strokeStyle = `rgba(255,224,138,${0.7 + 0.3 * Math.sin(state.time * 4.5)})`;
    ctx.lineWidth = Math.max(2.5, cell * 0.07);
    ctx.beginPath();
    ctx.arc(x, y, cell * (0.62 + 0.05 * Math.sin(state.time * 4.5)), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = state.gateOpen ? '#3a2405' : '#eaf2fa';
  ctx.font = `900 ${Math.max(11, cell * 0.36)}px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.gateOpen ? 'EXIT' : '🔒', x, y + cell * 0.08);
  // Ember pips over the arch: what the seal still owes, readable at a glance.
  const pipGap = cell * 0.24;
  const pipStartX = x - ((state.level.embers - 1) * pipGap) / 2;
  for (let i = 0; i < state.level.embers; i += 1) {
    const filled = i < state.embersTaken;
    ctx.beginPath();
    ctx.arc(pipStartX + i * pipGap, Math.max(BOARD.y + 9, y - h * 0.62), Math.max(3, cell * 0.085), 0, Math.PI * 2);
    ctx.fillStyle = filled ? '#ffb84d' : 'rgba(16,24,36,0.85)';
    ctx.fill();
    ctx.strokeStyle = filled ? '#ffe08a' : '#9fb4c7';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

/** The Cinder Wisp, the hunter: a red-orange flame with angry eyes, a fading
 * ember wake, and — while it hunts — its next few corridor turns telegraphed
 * in red dashes, so the chase is always readable and fair. The nearest
 * hunter wears its name. Smouldering (spent after a hunt burst) it dims. */
function drawWisp(ctx, state, geo, wisp) {
  const cell = geo.cell;
  const x = geo.ox + wisp.x * cell;
  const y = geo.oy + wisp.y * cell + Math.sin(state.time * 3.4 + wisp.phase) * cell * 0.07;
  const size = cell * 0.37;
  ctx.save();

  // Telegraph: the route it is about to take, dashed in red through the maze.
  if (wisp.hunting && wisp.path.length > 0 && state.screen === 'play') {
    ctx.strokeStyle = 'rgba(255,74,45,0.55)';
    ctx.lineWidth = Math.max(2.5, cell * 0.1);
    ctx.lineCap = 'round';
    ctx.setLineDash([cell * 0.16, cell * 0.22]);
    ctx.lineDashOffset = -state.time * cell * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, geo.oy + wisp.y * cell);
    for (const step of wisp.path.slice(0, 7)) {
      ctx.lineTo(geo.ox + (step.x + 0.5) * cell, geo.oy + (step.y + 0.5) * cell);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Ember wake.
  wisp.trail.forEach((point, i) => {
    const fade = (i + 1) / (wisp.trail.length + 1);
    ctx.globalAlpha = fade * (wisp.smouldering ? 0.18 : 0.4);
    ctx.fillStyle = '#ff6a3d';
    ctx.beginPath();
    ctx.arc(geo.ox + point.x * cell, geo.oy + point.y * cell, cell * 0.16 * fade, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;

  // Glow: hot red-orange, pulsing faster the closer it gets.
  const pulse = 1 + Math.sin(state.time * (wisp.hunting ? 9 : 4) + wisp.phase) * 0.12;
  const halo = ctx.createRadialGradient(x, y, 0, x, y, size * 2.5 * pulse);
  halo.addColorStop(0, wisp.smouldering ? 'rgba(150,80,60,0.35)' : 'rgba(255,84,40,0.62)');
  halo.addColorStop(0.55, 'rgba(255,60,30,0.25)');
  halo.addColorStop(1, 'rgba(255,60,30,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, size * 2.5 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Flame body, licking upward, tail split like a little ghost of fire.
  const sway = Math.sin(state.time * 7 + wisp.phase) * size * 0.1;
  ctx.beginPath();
  ctx.moveTo(x + sway, y - size * 1.35);
  ctx.quadraticCurveTo(x + size * 0.95, y - size * 0.25, x + size * 0.55, y + size * 0.55);
  ctx.quadraticCurveTo(x + size * 0.28, y + size * 0.25, x + size * 0.12, y + size * 0.95);
  ctx.quadraticCurveTo(x, y + size * 0.55, x - size * 0.12, y + size * 0.95);
  ctx.quadraticCurveTo(x - size * 0.28, y + size * 0.25, x - size * 0.55, y + size * 0.55);
  ctx.quadraticCurveTo(x - size * 0.95, y - size * 0.25, x + sway, y - size * 1.35);
  const body = ctx.createLinearGradient(0, y - size * 1.3, 0, y + size);
  if (wisp.smouldering) {
    body.addColorStop(0, '#8a5a4a');
    body.addColorStop(0.6, '#6e4438');
    body.addColorStop(1, '#4c2e26');
  } else {
    body.addColorStop(0, '#ffd166');
    body.addColorStop(0.35, '#ff8a3d');
    body.addColorStop(0.75, '#f04a24');
    body.addColorStop(1, '#b81f10');
  }
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = wisp.smouldering ? 'rgba(60,36,28,0.8)' : 'rgba(255,190,110,0.9)';
  ctx.lineWidth = Math.max(1.5, cell * 0.04);
  ctx.stroke();

  // Angry eyes: white-hot, pupils locked on the cartographer, brows slanted.
  const lookX = Math.max(-1, Math.min(1, (state.player.x - wisp.x) * 0.4));
  const lookY = Math.max(-1, Math.min(1, (state.player.y - wisp.y) * 0.4));
  for (const side of [-1, 1]) {
    const ex = x + side * size * 0.34;
    const ey = y - size * 0.18;
    ctx.beginPath();
    ctx.ellipse(ex, ey, size * 0.2, size * 0.26, 0, 0, Math.PI * 2);
    ctx.fillStyle = wisp.smouldering ? '#d8c8bc' : '#fff6e0';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + lookX * size * 0.08, ey + lookY * size * 0.1, size * 0.11, 0, Math.PI * 2);
    ctx.fillStyle = '#7a0d04';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(ex - side * size * 0.24, ey - size * 0.34);
    ctx.lineTo(ex + side * size * 0.2, ey - size * 0.52);
    ctx.strokeStyle = '#5c0a04';
    ctx.lineWidth = Math.max(2, size * 0.14);
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  // Jagged mouth.
  ctx.beginPath();
  const mouthY = y + size * 0.34;
  ctx.moveTo(x - size * 0.3, mouthY);
  for (let tooth = 0; tooth < 4; tooth += 1) {
    ctx.lineTo(x - size * 0.15 + tooth * size * 0.15, mouthY + (tooth % 2 === 0 ? size * 0.14 : 0));
  }
  ctx.lineTo(x + size * 0.3, mouthY);
  ctx.strokeStyle = '#5c0a04';
  ctx.lineWidth = Math.max(1.8, size * 0.1);
  ctx.stroke();

  ctx.restore();
}

/** Entity name pills, laid out as one system so no two ever collide.
 * Every label on the board — the nearest Cinder Wisp, the Dawn Gate, each
 * ash gate, each warp brazier — is collected with a priority and a preferred
 * spot beside its sprite, then placed highest priority first. A label whose
 * preferred spot is taken (by a label already placed, a sprite, a floating
 * note, or a HUD pill) moves to the nearest free spot instead, with a thin
 * leader line back to its sprite when it had to travel; a warp label with
 * nowhere free nearby yields rather than stack. Labels belong to play only:
 * the title, victory and draft panels sit on a clean board. */
const LABEL_OFFSETS = (() => {
  const offsets = [];
  for (let dy = -190; dy <= 190; dy += 7) {
    for (let dx = -240; dx <= 240; dx += 8) offsets.push([dx, dy]);
  }
  return offsets.sort((a, b) => (a[0] ** 2 + a[1] ** 2) - (b[0] ** 2 + b[1] ** 2));
})();

function rectsOverlap(a, b, pad = 0) {
  return a.x < b.x + b.width + pad && a.x + a.width + pad > b.x
    && a.y < b.y + b.height + pad && a.y + a.height + pad > b.y;
}

function floaterRect(ctx, state, geo, item) {
  const size = Math.min(21, Math.max(14, geo.cell * 0.46));
  ctx.font = `800 ${size}px ${SANS}`;
  const width = ctx.measureText(item.text).width + 8;
  const fx = Math.max(BOARD.x + 90, Math.min(BOARD.x + BOARD.width - 90, geo.ox + item.x * geo.cell));
  const baseline = geo.oy + item.y * geo.cell - item.age * geo.cell * 0.7;
  return { x: fx - width / 2, y: baseline - size, width, height: size + 6 };
}

/** The fixed furniture a label must never slide under: streak pill, wisp
 * warning banner, message bar, depth banner and the floating notes. */
function labelObstacles(ctx, state, geo) {
  const rects = state.floaters.map((item) => floaterRect(ctx, state, geo, item));
  const streak = state.streak;
  const streakLive = streak && streak.count > 0 && state.time <= streak.until;
  if (streakLive) rects.push({ x: BOARD.x + 14, y: BOARD.y + 14, width: 252, height: 52 });
  if (state.wispThreat > 0.02 && state.nearestWispCells <= 5) {
    ctx.font = `900 19px ${SANS}`;
    const text = `⚠ CINDER WISP NEAR — ${state.nearestWispCells} CELLS · ♥ ${state.hearts}/${state.maxHearts}`;
    const width = ctx.measureText(text).width + 40;
    const centre = BOARD.x + BOARD.width / 2 + (streakLive ? 118 : 0);
    rects.push({ x: centre - width / 2, y: BOARD.y + 12, width, height: 38 });
  }
  if (state.time <= state.messageUntil && state.message) {
    ctx.font = `700 19px ${SANS}`;
    const width = Math.min(BOARD.width - 30, ctx.measureText(state.message).width + 44);
    rects.push({ x: BOARD.x + (BOARD.width - width) / 2, y: BOARD.y + BOARD.height - 52, width, height: 40 });
  }
  if (state.time <= 2.4) rects.push({ x: 290, y: 116, width: 420, height: 86 });
  return rects;
}

export function layoutEntityLabels(ctx, state, geo) {
  if (state.screen !== 'play') return [];
  const { cell } = geo;
  const labels = [];
  const sprites = [];
  const sprite = (x, y, w, h) => sprites.push({ x: x - w / 2, y: y - h / 2, width: w, height: h });
  const add = (label) => {
    ctx.font = label.font;
    label.width = ctx.measureText(label.text).width + label.pad;
    label.prefX = label.anchorX - label.width / 2;
    labels.push(label);
  };

  sprite(geo.ox + state.player.x * cell, geo.oy + state.player.y * cell, cell * 0.82, cell * 1.02);
  for (const wisp of state.wisps) {
    sprite(geo.ox + wisp.x * cell, geo.oy + wisp.y * cell, cell * 0.82, cell * 1.08);
  }

  // 1 — the nearest hunter, the one name that must always be readable.
  const hunter = [...state.wisps].sort((a, b) => a.cellsAway - b.cellsAway)[0];
  if (hunter) {
    const x = geo.ox + hunter.x * cell;
    const y = geo.oy + hunter.y * cell + Math.sin(state.time * 3.4 + hunter.phase) * cell * 0.07;
    add({
      text: hunter.smouldering ? 'CINDER WISP · SMOULDERING' : 'CINDER WISP',
      font: `900 ${Math.max(13, cell * 0.34)}px ${SANS}`, pad: 14, height: 22, textDy: 15,
      fill: 'rgba(74,14,6,0.94)', stroke: 'rgba(255,138,92,0.95)', ink: '#ffd9c4',
      anchorX: x, anchorY: y, prefY: y - cell * 0.37 * 1.35 - 27, priority: 1,
    });
  }

  // 2 — the Dawn Gate, the way out.
  const gateX = geo.ox + (state.maze.gate.x + 0.5) * cell;
  const gateY = geo.oy + (state.maze.gate.y + 0.5) * cell;
  sprite(gateX, gateY, cell * 0.82, cell * 0.98);
  add({
    text: 'DAWN GATE',
    font: `800 ${Math.max(10, cell * 0.3)}px ${SANS}`, pad: 14, height: 19, textDy: 14,
    fill: state.gateOpen ? 'rgba(255,214,110,0.95)' : 'rgba(16,24,36,0.92)',
    stroke: state.gateOpen ? 'rgba(255,240,190,0.95)' : 'rgba(159,180,199,0.8)',
    ink: state.gateOpen ? '#3a2405' : '#cfe0ee',
    anchorX: gateX, anchorY: gateY, prefY: gateY + cell * 0.56, priority: 2,
  });

  // 3 — ash gates, the ones about to flip first; neighbours are separated
  // by the placement pass, never stacked into one unreadable pill.
  const ash = (state.maze.ashGates || []).map((gate, i) => ({ gate, i, info: ashGateState(gate, state.time) }))
    .sort((a, b) => (b.info.telegraph - a.info.telegraph) || (a.i - b.i));
  for (const { gate, info } of ash) {
    const mx = geo.ox + ((gate.ax + gate.bx) / 2 + 0.5) * cell;
    const my = geo.oy + ((gate.ay + gate.by) / 2 + 0.5) * cell;
    const vertical = gate.bx !== gate.ax;
    const h = vertical ? cell * 0.94 : cell * 0.36;
    sprite(mx, my, vertical ? cell * 0.4 : cell * 0.98, h);
    const secs = Math.ceil(info.secondsToToggle);
    add({
      text: info.open
        ? (info.telegraph ? `ASH GATE · SHUTS ${secs}` : 'ASH GATE OPEN')
        : (info.telegraph ? `ASH GATE · OPENS ${secs}` : 'ASH GATE SHUT'),
      font: `900 ${Math.max(11, cell * 0.27)}px ${SANS}`, pad: 14, height: 20, textDy: 14.5,
      fill: info.open ? 'rgba(24,44,30,0.94)' : 'rgba(52,34,24,0.95)',
      stroke: info.open ? 'rgba(168,230,176,0.9)' : 'rgba(255,150,80,0.92)',
      ink: info.open ? '#c9f2d2' : '#ffd9c4',
      anchorX: mx, anchorY: my, prefY: my - h / 2 - 26, priority: 3,
    });
  }

  // 4 — warp braziers: useful, but they yield to everything above.
  for (const portal of state.maze.portals) {
    const x = geo.ox + (portal.x + 0.5) * cell;
    const y = geo.oy + (portal.y + 0.5) * cell;
    sprite(x, y, cell * 0.76, cell * 0.84);
    add({
      text: 'WARP',
      font: `800 ${Math.max(9, cell * 0.26)}px ${SANS}`, pad: 12, height: 17, textDy: 13,
      fill: 'rgba(38,26,64,0.94)', stroke: 'rgba(183,140,255,0.75)', ink: '#cdb2ff',
      anchorX: x, anchorY: y, prefY: y + cell * 0.47, priority: 4, hideable: true,
    });
  }

  const obstacles = [...labelObstacles(ctx, state, geo), ...sprites];
  const placed = [];
  const clampX = (label, x) => Math.max(BOARD.x + 4, Math.min(BOARD.x + BOARD.width - label.width - 4, x));
  const clampY = (label, y) => Math.max(BOARD.y + 4, Math.min(BOARD.y + BOARD.height - label.height - 4, y));
  const free = (rect) => !placed.some((other) => rectsOverlap(rect, other, 3))
    && !obstacles.some((other) => rectsOverlap(rect, other, 2));

  for (const label of labels.sort((a, b) => a.priority - b.priority)) {
    const home = { x: clampX(label, label.prefX), y: clampY(label, label.prefY), width: label.width, height: label.height };
    let spot = free(home) ? home : null;
    if (!spot) {
      // Nearest free spot to home: grid offsets pre-sorted by distance,
      // so the first free one wins and a crowded frame stays cheap.
      // Staying close to the sprite matters more than staying centred.
      for (const [dx, dy] of LABEL_OFFSETS) {
        const rect = { x: clampX(label, home.x + dx), y: clampY(label, home.y + dy), width: label.width, height: label.height };
        if (free(rect)) { spot = rect; break; }
      }
    }
    if (!spot && label.hideable) continue; // nowhere honest to stand: yield
    if (!spot) spot = home; // a hunter/gate name is never dropped outright
    placed.push({ ...label, ...spot });
  }
  return placed;
}

function drawEntityLabels(ctx, state, geo) {
  for (const label of layoutEntityLabels(ctx, state, geo)) {
    ctx.save();
    // Leader line only when the pill had to travel from its sprite.
    const nearX = Math.max(label.x, Math.min(label.x + label.width, label.anchorX));
    const nearY = Math.max(label.y, Math.min(label.y + label.height, label.anchorY));
    if (Math.hypot(nearX - label.anchorX, nearY - label.anchorY) > 20) {
      ctx.strokeStyle = label.stroke;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(label.anchorX, label.anchorY);
      ctx.lineTo(nearX, nearY);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(label.anchorX, label.anchorY, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = label.stroke;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    roundRect(ctx, label.x, label.y, label.width, label.height, label.height / 2);
    ctx.fillStyle = label.fill;
    ctx.fill();
    ctx.strokeStyle = label.stroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.font = label.font;
    ctx.fillStyle = label.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(label.text, label.x + label.width / 2, label.y + label.textDy);
    ctx.restore();
  }
}

function drawPlayer(ctx, state, geo) {
  const player = state.player;
  const cell = geo.cell;
  const x = geo.ox + player.x * cell;
  const bob = player.moving ? Math.abs(Math.sin(player.walkCycle)) * cell * 0.07 : Math.sin(state.time * 2.2) * cell * 0.02;
  const y = geo.oy + player.y * cell - bob;
  const blink = state.time < player.invulnerableUntil && Math.floor(state.time * 10) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.45;
  // Lantern light pool.
  const light = ctx.createRadialGradient(x, y, 0, x, y, cell * 2.1);
  light.addColorStop(0, 'rgba(255,205,110,0.42)');
  light.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(x, y, cell * 2.1, 0, Math.PI * 2);
  ctx.fill();
  // Shadow, ringed in lantern gold so the cartographer is the first
  // thing the eye finds, even at thumbnail size.
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(x, geo.oy + player.y * cell + cell * 0.34, cell * 0.3, cell * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(255,217,122,${0.75 + 0.25 * Math.sin(state.time * 3.2)})`;
  ctx.lineWidth = Math.max(2, cell * 0.055);
  ctx.beginPath();
  ctx.ellipse(x, geo.oy + player.y * cell + cell * 0.34, cell * 0.36, cell * 0.14, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Cloak.
  const sway = player.moving ? Math.sin(player.walkCycle) * cell * 0.04 : 0;
  ctx.beginPath();
  ctx.moveTo(x, y - cell * 0.46);
  ctx.quadraticCurveTo(x + cell * 0.34, y - cell * 0.1, x + cell * 0.3 + sway, y + cell * 0.38);
  ctx.quadraticCurveTo(x, y + cell * 0.28, x - cell * 0.3 - sway, y + cell * 0.38);
  ctx.quadraticCurveTo(x - cell * 0.34, y - cell * 0.1, x, y - cell * 0.46);
  const cloak = ctx.createLinearGradient(0, y - cell * 0.5, 0, y + cell * 0.4);
  cloak.addColorStop(0, '#e4572e');
  cloak.addColorStop(1, '#9c3418');
  ctx.fillStyle = cloak;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.7)';
  ctx.lineWidth = Math.max(1.5, cell * 0.04);
  ctx.stroke();
  // Hood and face.
  ctx.beginPath();
  ctx.arc(x, y - cell * 0.3, cell * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = '#c94a24';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + player.facing * cell * 0.03, y - cell * 0.28, cell * 0.165, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd9b0';
  ctx.fill();
  ctx.fillStyle = '#33231a';
  for (const offset of [-0.07, 0.07]) {
    ctx.beginPath();
    ctx.arc(x + player.facing * cell * 0.05 + cell * offset, y - cell * 0.29, Math.max(1.4, cell * 0.032), 0, Math.PI * 2);
    ctx.fill();
  }
  // Scarf.
  ctx.fillStyle = '#ffd166';
  roundRect(ctx, x - cell * 0.17, y - cell * 0.13, cell * 0.34, cell * 0.11, cell * 0.05);
  ctx.fill();
  // Lantern in hand.
  const lx = x + player.facing * cell * 0.38;
  const ly = y + cell * 0.1 + Math.sin(state.time * 5) * cell * 0.02;
  flame(ctx, lx, ly, cell * 0.13, '#ffcf6e', state.time * 1.4);
  ctx.strokeStyle = '#5b4020';
  ctx.lineWidth = Math.max(1.5, cell * 0.035);
  roundRect(ctx, lx - cell * 0.1, ly - cell * 0.17, cell * 0.2, cell * 0.3, 3);
  ctx.stroke();
  ctx.restore();
}

function statBlock(ctx, x, y, label, value, colour = '#f7ecd2') {
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fa6ba';
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText(label, x, y);
  ctx.fillStyle = colour;
  ctx.font = `800 29px ${SANS}`;
  ctx.fillText(value, x, y + 34);
}

function drawSidebar(ctx, state) {
  const { x, y, width, height } = SIDEBAR;
  panel(ctx, x, y, width, height);
  const inner = x + 20;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f4e3bb';
  ctx.font = `700 24px ${SERIF}`;
  ctx.fillText('THE ATLAS', inner, y + 40);
  ctx.fillStyle = '#8fa6ba';
  ctx.font = `600 13px ${SANS}`;
  ctx.fillText('ink fills as you chart each corridor', inner, y + 60);
  // Hearts: three, top-right of the atlas, impossible to miss.
  ctx.textAlign = 'right';
  ctx.font = '700 13px ' + SANS;
  ctx.fillStyle = '#8fa6ba';
  ctx.fillText('HEARTS', x + width - 20, y + 22);
  ctx.font = '30px sans-serif';
  for (let i = 0; i < state.maxHearts; i += 1) {
    const hx = x + width - 34 - (state.maxHearts - 1 - i) * 34;
    ctx.fillStyle = i < state.hearts ? '#ff4d4d' : 'rgba(120,80,80,0.35)';
    ctx.fillText(i < state.hearts ? '♥' : '♡', hx, y + 54);
  }
  ctx.textAlign = 'left';

  drawMinimap(ctx, state, inner, y + 70, width - 40, 116);

  const share = chartedShare(state);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fa6ba';
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText(`CHARTED ${Math.round(share * 100)}%`, inner, y + 208);
  roundRect(ctx, inner, y + 216, width - 40, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fill();
  roundRect(ctx, inner, y + 216, (width - 40) * share, 12, 6);
  ctx.fillStyle = '#e8b34b';
  ctx.fill();

  const score = scoreBreakdown(state, share).total;
  statBlock(ctx, inner, y + 248, '⏱ TIME', formatTime(state.seconds));
  statBlock(ctx, inner + 108, y + 248, '👣 STEPS', String(state.steps));
  statBlock(ctx, inner + 198, y + 248, '✦ SCORE', score.toLocaleString('en-US'), '#ffd97a');

  ctx.fillStyle = '#8fa6ba';
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText(`EMBERS ${state.embersTaken}/${state.level.embers}${state.gateOpen ? ' · OPEN' : ''}`, inner, y + 316);
  ctx.fillStyle = '#7fe7dc';
  ctx.fillText(`◆ SHARDS ${state.shardsTaken} / ${state.level.shards}`, inner + 190, y + 316);
  for (let i = 0; i < state.level.embers; i += 1) {
    const taken = i < state.embersTaken;
    if (taken) flame(ctx, inner + 20 + i * 36, y + 338, 14, '#ff9a3d', state.time + i);
    else {
      ctx.strokeStyle = 'rgba(159,180,199,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(inner + 20 + i * 36, y + 338, 12, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  for (let i = 0; i < state.level.shards; i += 1) {
    const sx = inner + 202 + i * 15;
    const sy = y + 338;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 9);
    ctx.lineTo(sx + 6, sy);
    ctx.lineTo(sx, sy + 9);
    ctx.lineTo(sx - 6, sy);
    ctx.closePath();
    if (i < state.shardsTaken) {
      ctx.fillStyle = '#54d8c8';
      ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(127,231,220,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#8fa6ba';
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText(`✦ LANTERN ${state.lanternCharges}`, inner, y + 370);
  ctx.fillText('SPRINT', inner + 150, y + 370);
  roundRect(ctx, inner + 150, y + 378, 158, 10, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fill();
  roundRect(ctx, inner + 150, y + 378, 158 * state.player.stamina, 10, 5);
  ctx.fillStyle = '#7fd08c';
  ctx.fill();

  // The run's checklist, ticking itself off — the goal is never a guess.
  const distances = distancesFrom(state.maze, { x: state.player.cellX, y: state.player.cellY });
  const objective = currentObjective(state, distances, cellIndex);
  const objectiveCells = objective.kind === 'gate'
    ? distances[cellIndex(state.maze, state.maze.gate.x, state.maze.gate.y)]
    : objective.cells;
  roundRect(ctx, inner - 6, y + 396, width - 28, 64, 10);
  ctx.fillStyle = 'rgba(255,196,92,0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,179,75,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const checks = [
    {
      done: state.embersTaken >= state.level.embers,
      text: state.gateOpen
        ? `Gather embers  ${state.embersTaken}/${state.level.embers}`
        : `Gather embers  ${state.embersTaken}/${state.level.embers} · nearest ${objectiveCells}`,
    },
    { done: state.gateOpen, text: state.gateOpen ? 'Dawn Gate open!' : 'Open the Dawn Gate' },
    {
      done: state.screen === SCREEN_WIN || state.screen === SCREEN_CAMPAIGN,
      text: state.gateOpen ? `Escape through the gate · ${objectiveCells} cells` : 'Escape through the gate',
    },
  ];
  ctx.font = `700 16px ${SANS}`;
  checks.forEach((check, i) => {
    ctx.fillStyle = check.done ? '#7fd08c' : '#5f7488';
    ctx.fillText(check.done ? '✓' : '○', inner + 4, y + 418 + i * 20);
    ctx.fillStyle = check.done ? '#bfe8c8' : '#e8eef4';
    ctx.fillText(check.text, inner + 30, y + 418 + i * 20);
  });

  // Drafted relics, fitted for the rest of the run: icon and name, always
  // on show so the build you chose is never a guess.
  ctx.fillStyle = '#8fa6ba';
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText('RELICS — DRAFT 1 AFTER EACH DEPTH', inner, y + 478);
  const owned = (state.relics || [])
    .map((id) => RELICS.find((relic) => relic.id === id)).filter(Boolean);
  if (owned.length === 0) {
    ctx.fillStyle = '#5f7488';
    ctx.font = `600 14px ${SANS}`;
    ctx.fillText('none yet — clear this depth to draft', inner, y + 498);
  } else {
    owned.forEach((relic, i) => {
      const rx = inner + (i % 2) * 164;
      const ry = y + 498 + Math.floor(i / 2) * 19;
      ctx.fillStyle = relic.colour;
      ctx.font = `800 15px ${SANS}`;
      ctx.fillText(relic.icon, rx, ry);
      ctx.fillStyle = '#f2e7cf';
      ctx.font = `700 14px ${SANS}`;
      ctx.fillText(relic.short, rx + 22, ry);
    });
  }

  // Ember streak in the sidebar too: multiplier plus window bar.
  const streak = state.streak || { count: 0, multiplier: 1, until: 0 };
  const streakLive = streak.count > 0 && state.time <= streak.until;
  ctx.font = `900 16px ${SANS}`;
  ctx.fillStyle = streakLive && streak.multiplier >= 2 ? '#ffb84d' : '#c98a6a';
  ctx.fillText(streakLive ? `🔥 STREAK x${streak.multiplier}` : '🔥 STREAK x1 — chain pickups', inner, y + 562);
  roundRect(ctx, inner + 196, y + 550, 112, 10, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fill();
  if (streakLive) {
    roundRect(ctx, inner + 196, y + 550,
      112 * Math.min(1, (streak.until - state.time) / streakWindow(state)), 10, 5);
    ctx.fillStyle = '#ffb84d';
    ctx.fill();
  }

  // Hunter status: how many corridor cells away the nearest Cinder Wisp is.
  const wispNear = state.nearestWispCells <= 5 && state.screen === 'play';
  ctx.font = `800 15px ${SANS}`;
  ctx.fillStyle = wispNear ? '#ff8a5c' : '#c98a6a';
  ctx.fillText(
    state.screen === 'play'
      ? `Cinder Wisp: ${state.nearestWispCells >= 99 ? '—' : `${state.nearestWispCells} cells away`}${wispNear ? ' — RUN!' : ''}`
      : 'The Cinder Wisp hunts every depth',
    inner, y + 584,
  );
  // Controls, one quiet line under the buttons — the relics kept their
  // room and a first-time cartographer still never has to guess. The full
  // list lives on the help panel (H).
  const controls = 'WASD / click move · Shift sprint · Space lantern · H help';
  let controlSize = 13.5;
  ctx.font = `700 ${controlSize}px ${SANS}`;
  while (ctx.measureText(controls).width > width - 24 && controlSize > 10.5) {
    controlSize -= 0.5;
    ctx.font = `700 ${controlSize}px ${SANS}`;
  }
  ctx.fillStyle = '#9fb4c7';
  ctx.textAlign = 'center';
  ctx.fillText(controls, x + width / 2, y + height - 13);
  ctx.textAlign = 'left';
}

function drawMinimap(ctx, state, x, y, width, height) {
  const { maze } = state;
  const cell = Math.min(width / maze.cols, height / maze.rows);
  const ox = x + (width - cell * maze.cols) / 2;
  const oy = y + (height - cell * maze.rows) / 2;
  roundRect(ctx, x - 6, y - 6, width + 12, height + 12, 10);
  ctx.fillStyle = 'rgba(6,9,14,0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,179,75,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  for (let cy = 0; cy < maze.rows; cy += 1) {
    for (let cx = 0; cx < maze.cols; cx += 1) {
      const charted = state.charted[cellIndex(maze, cx, cy)];
      if (charted === 0) continue;
      ctx.fillStyle = charted === 2 ? 'rgba(232,179,75,0.92)' : 'rgba(232,179,75,0.30)';
      ctx.fillRect(ox + cx * cell + 0.5, oy + cy * cell + 0.5, cell - 1, cell - 1);
    }
  }
  for (const ember of maze.embers) {
    if (ember.taken || state.charted[cellIndex(maze, ember.x, ember.y)] === 0) continue;
    ctx.fillStyle = '#ff9a3d';
    ctx.beginPath();
    ctx.arc(ox + (ember.x + 0.5) * cell, oy + (ember.y + 0.5) * cell, Math.max(2.5, cell * 0.28), 0, Math.PI * 2);
    ctx.fill();
  }
  for (const shard of maze.shards) {
    if (shard.taken || state.charted[cellIndex(maze, shard.x, shard.y)] === 0) continue;
    ctx.fillStyle = '#54d8c8';
    ctx.beginPath();
    ctx.arc(ox + (shard.x + 0.5) * cell, oy + (shard.y + 0.5) * cell, Math.max(2, cell * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }
  for (const portal of maze.portals) {
    if (state.charted[cellIndex(maze, portal.x, portal.y)] === 0) continue;
    ctx.strokeStyle = '#b78cff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox + (portal.x + 0.5) * cell, oy + (portal.y + 0.5) * cell, Math.max(3, cell * 0.34), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(240,244,248,0.95)';
  ctx.lineWidth = 1.6;
  for (const idx of state.chalk) {
    const cx = ox + ((idx % maze.cols) + 0.5) * cell;
    const cy = oy + (Math.floor(idx / maze.cols) + 0.5) * cell;
    const r = Math.max(2.5, cell * 0.26);
    ctx.beginPath();
    ctx.moveTo(cx - r, cy - r);
    ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r);
    ctx.lineTo(cx - r, cy + r);
    ctx.stroke();
  }
  for (const gate of maze.ashGates || []) {
    const open = ashGateState(gate, state.time).open;
    ctx.fillStyle = open ? '#a8e6b0' : '#ff9a3d';
    const gx2 = ox + ((gate.ax + gate.bx) / 2 + 0.5) * cell;
    const gy2 = oy + ((gate.ay + gate.by) / 2 + 0.5) * cell;
    ctx.fillRect(gx2 - 3, gy2 - 3, 6, 6);
  }
  for (const wisp of state.wisps) {
    ctx.fillStyle = wisp.smouldering ? '#a06a55' : '#ff4a2d';
    ctx.beginPath();
    ctx.arc(ox + wisp.x * cell, oy + wisp.y * cell, Math.max(3, cell * 0.32), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd9c4';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  // Gate star and player dot are always charted — the goal is never hidden.
  const gx = ox + (maze.gate.x + 0.5) * cell;
  const gy = oy + (maze.gate.y + 0.5) * cell;
  ctx.fillStyle = state.gateOpen ? '#ffe08a' : '#9fd8ff';
  ctx.font = `900 ${Math.max(13, cell * 1.1)}px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★', gx, gy);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(ox + state.player.x * cell, oy + state.player.y * cell, Math.max(3, cell * 0.32), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e4572e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textBaseline = 'alphabetic';
}

function drawButtons(ctx, state, hover) {
  for (const button of buttonsFor(state)) {
    if (button.id === 'relic') continue;
    const hovered = hover && hover.x >= button.x && hover.x <= button.x + button.width &&
      hover.y >= button.y && hover.y <= button.y + button.height;
    roundRect(ctx, button.x, button.y, button.width, button.height, 12);
    if (button.locked) ctx.fillStyle = 'rgba(40,48,62,0.9)';
    else if (button.id === 'start' || button.id === 'next' || (button.id === 'restart' && state.screen === SCREEN_FAILED)) ctx.fillStyle = hovered ? '#ffb84d' : '#e8a33d';
    else ctx.fillStyle = hovered ? 'rgba(72,88,110,0.95)' : 'rgba(43,55,72,0.95)';
    ctx.fill();
    ctx.strokeStyle = button.locked ? 'rgba(120,135,155,0.4)' : 'rgba(255,224,138,0.75)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = 'center';
    if (button.id === 'level') {
      const selected = button.level === state.levelIndex;
      if (selected) {
        roundRect(ctx, button.x - 3, button.y - 3, button.width + 6, button.height + 6, 14);
        ctx.strokeStyle = '#ffd97a';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.fillStyle = button.locked ? '#71808f' : '#f7ecd2';
      ctx.font = `800 22px ${SANS}`;
      ctx.fillText(button.locked ? '🔒' : button.label, button.x + button.width / 2, button.y + 27);
      ctx.font = `600 11px ${SANS}`;
      ctx.fillText(button.sub, button.x + button.width / 2, button.y + 44);
    } else {
      ctx.fillStyle = button.id === 'start' || button.id === 'next' || (button.id === 'restart' && state.screen === SCREEN_FAILED) ? '#33200a' : '#f2e7cf';
      ctx.font = `800 ${button.height > 50 ? 22 : 18}px ${SANS}`;
      ctx.fillText(button.label, button.x + button.width / 2, button.y + button.height / 2 + 7);
    }
  }
}

function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(5,7,11,0.62)';
  ctx.fillRect(BOARD.x - 10, BOARD.y - 10, BOARD.width + 20, BOARD.height + 20);
  panel(ctx, 120, 128, 660, 500, 'rgba(12,16,24,0.96)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4e3bb';
  ctx.font = `700 64px ${SERIF}`;
  ctx.fillText('CINDER ATLAS', 450, 212);
  ctx.fillStyle = '#e8b34b';
  ctx.font = `italic 600 21px ${SERIF}`;
  ctx.fillText('Chart the ashen maze. Gather the embers. Open the Dawn Gate.', 450, 248);
  flame(ctx, 205, 196, 17, '#ff9a3d', state.time);
  flame(ctx, 695, 196, 17, '#ff9a3d', state.time + 2);
  ctx.fillStyle = '#d7e2ec';
  ctx.font = `600 19px ${SANS}`;
  const lines = [
    'You are the little cartographer with the lantern.',
    'Chain embers and shards into a streak up to x3, slip the',
    'cycling ash gates on the shortcuts, warp at violet braziers',
    '(press E) — and outrun the red Cinder Wisp: a touch costs',
    '1 of your 3 hearts and breaks the streak. Clear a depth to',
    'draft 1 of 3 relics that reshape the depths ahead.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 450, 282 + i * 25));
  // Feature chips: the whole game on one line, readable at a glance.
  const chips = ['6 depths', 'relic draft', 'streak x3', 'ash gates', 'Cinder Wisp', '3 hearts'];
  ctx.font = `700 12.5px ${SANS}`;
  const chipWidths = chips.map((chip) => ctx.measureText(chip).width + 18);
  let chipX = 450 - (chipWidths.reduce((a, b) => a + b, 0) + (chips.length - 1) * 6) / 2;
  chips.forEach((chip, i) => {
    roundRect(ctx, chipX, 418, chipWidths[i], 26, 13);
    ctx.fillStyle = 'rgba(255,196,92,0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,179,75,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#ffe9bd';
    ctx.fillText(chip, chipX + chipWidths[i] / 2, 435);
    chipX += chipWidths[i] + 6;
  });
  ctx.fillStyle = '#9fb4c7';
  ctx.font = `600 15px ${SANS}`;
  ctx.fillText('Pick a depth:', 450, 470 - 8);
  ctx.font = `600 13.5px ${SANS}`;
  ctx.fillText(
    `Atlas seed #${state.seedBase} · ★ ${totalStars(state)}/18 earned · N new atlas · H how to play`,
    450, 622,
  );
}

function drawWin(ctx, state) {
  ctx.fillStyle = 'rgba(5,7,11,0.45)';
  ctx.fillRect(BOARD.x - 10, BOARD.y - 10, BOARD.width + 20, BOARD.height + 20);
  panel(ctx, 198, 160, 584, 478, 'rgba(12,16,24,0.96)');
  ctx.textAlign = 'center';
  const campaignDone = state.screen === SCREEN_CAMPAIGN || state.levelIndex >= LEVELS.length - 1;
  ctx.fillStyle = '#f4e3bb';
  // The headline is fitted to the panel, never allowed to touch its edges.
  const headline = campaignDone ? 'THE ATLAS IS WHOLE' : 'THROUGH THE DAWN GATE!';
  let headlineSize = 40;
  ctx.font = `700 ${headlineSize}px ${SERIF}`;
  while (ctx.measureText(headline).width > 516 && headlineSize > 24) {
    headlineSize -= 1;
    ctx.font = `700 ${headlineSize}px ${SERIF}`;
  }
  ctx.fillText(headline, 490, 240);
  ctx.fillStyle = '#e8b34b';
  ctx.font = `italic 600 20px ${SERIF}`;
  ctx.fillText(campaignDone ? 'Every depth charted, every ember home.' : `${state.level.name} — charted and sealed in ink.`, 490, 276);
  for (let i = 0; i < 3; i += 1) {
    ctx.font = '50px sans-serif';
    ctx.fillStyle = i < state.stars ? '#ffd166' : 'rgba(140,155,175,0.4)';
    ctx.fillText('★', 420 + i * 70, 340);
  }
  // Grade medallion beside the stars.
  const share = chartedShare(state);
  const breakdown = scoreBreakdown(state, share);
  ctx.beginPath();
  ctx.arc(668, 316, 34, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,196,92,0.16)';
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.font = `900 40px ${SERIF}`;
  ctx.fillText(state.grade || 'C', 668, 331);
  ctx.font = `700 11px ${SANS}`;
  ctx.fillText('GRADE', 668, 362);
  ctx.fillStyle = '#f7ecd2';
  ctx.font = `800 29px ${SANS}`;
  ctx.fillText(`⏱ ${formatTime(state.seconds)}   👣 ${state.steps} steps   ✦ ${breakdown.total.toLocaleString('en-US')}`, 490, 392);
  ctx.fillStyle = '#c7d5e2';
  ctx.font = `600 17px ${SANS}`;
  ctx.fillText(
    `embers ${breakdown.embers} · shards ${breakdown.shards} · ink ${breakdown.ink} · speed ${breakdown.speed} · untouched ${breakdown.untouched}`,
    490, 422,
  );
  ctx.fillText(
    `Atlas inked ${Math.round(share * 100)}% · embers ${state.embersTaken}/${state.level.embers} · shards ${state.shardsTaken}/${state.level.shards} · warps ${state.warpsUsed} · best streak x${breakdown.streakBest || 1}`,
    490, 448,
  );
  const ownedRelics = (state.relics || [])
    .map((id) => RELICS.find((relic) => relic.id === id)).filter(Boolean);
  ctx.fillStyle = '#ffe9bd';
  ctx.font = `700 16px ${SANS}`;
  ctx.fillText(
    ownedRelics.length > 0
      ? `Relics: ${ownedRelics.map((relic) => `${relic.icon} ${relic.short}`).join('  ·  ')}`
      : 'Clear the depth, then draft 1 of 3 relics for what lies ahead.',
    490, 472,
  );
  const medals = medalsFor(state, share);
  if (medals.length > 0) {
    ctx.fillStyle = '#7fd08c';
    let medalSize = 16;
    ctx.font = `700 ${medalSize}px ${SANS}`;
    const medalText = `🏅 ${medals.join('  ·  ')}`;
    while (ctx.measureText(medalText).width > 536 && medalSize > 11) {
      medalSize -= 1;
      ctx.font = `700 ${medalSize}px ${SANS}`;
    }
    ctx.fillText(medalText, 490, 494);
  }
  const best = state.best[state.levelIndex];
  if (best && medals.length === 0) {
    ctx.fillStyle = '#8fa6ba';
    ctx.font = `600 15px ${SANS}`;
    ctx.fillText(`Best chart: ${formatTime(best.seconds)} · ${best.steps} steps · score ${(best.score || 0).toLocaleString('en-US')}`, 490, 494);
  }
}


/** The relic draft between depths: three cards on the table, one pick.
 * Click a card or press 1/2/3. Owned relics ride along the bottom. */
function drawDraft(ctx, state, hover) {
  ctx.fillStyle = 'rgba(5,7,11,0.78)';
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  panel(ctx, 110, 96, 1060, 528, 'rgba(12,16,24,0.97)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4e3bb';
  ctx.font = `700 46px ${SERIF}`;
  ctx.fillText('RELIC DRAFT', 640, 162);
  ctx.fillStyle = '#e8b34b';
  ctx.font = `italic 600 21px ${SERIF}`;
  ctx.fillText(
    `${state.level.name} cleared — choose 1 relic for the depths ahead (click, or press 1 / 2 / 3)`,
    640, 196,
  );
  ctx.fillStyle = '#9fb4c7';
  ctx.font = `600 16px ${SANS}`;
  ctx.fillText(`Next: depth ${state.levelIndex + 2} of ${LEVELS.length} · ${LEVELS[state.levelIndex + 1].name} · ${LEVELS[state.levelIndex + 1].ashGates} ash gates · ${LEVELS[state.levelIndex + 1].wisps} Cinder Wisp${LEVELS[state.levelIndex + 1].wisps === 1 ? '' : 's'}`, 640, 224);

  for (const button of buttonsFor(state)) {
    if (button.id !== 'relic') continue;
    const relic = RELICS.find((r) => r.id === button.relic);
    if (!relic) continue;
    const hovered = hover && hover.x >= button.x && hover.x <= button.x + button.width
      && hover.y >= button.y && hover.y <= button.y + button.height;
    ctx.save();
    if (hovered) { ctx.shadowColor = relic.colour; ctx.shadowBlur = 26; }
    roundRect(ctx, button.x, button.y, button.width, button.height, 18);
    ctx.fillStyle = hovered ? 'rgba(52,44,30,0.98)' : 'rgba(24,30,42,0.98)';
    ctx.fill();
    ctx.restore();
    roundRect(ctx, button.x, button.y, button.width, button.height, 18);
    ctx.strokeStyle = relic.colour;
    ctx.lineWidth = hovered ? 3.5 : 2;
    ctx.stroke();
    const cx = button.x + button.width / 2;
    // Icon medallion.
    ctx.beginPath();
    ctx.arc(cx, button.y + 78, 46, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,196,92,0.13)';
    ctx.fill();
    ctx.strokeStyle = relic.colour;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = relic.colour;
    ctx.font = '52px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(relic.icon, cx, button.y + 80);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f7ecd2';
    ctx.font = `700 29px ${SERIF}`;
    ctx.fillText(relic.name, cx, button.y + 168);
    // Description, wrapped to the card.
    ctx.fillStyle = '#d7e2ec';
    ctx.font = `600 18px ${SANS}`;
    const words = relic.desc.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      if (ctx.measureText(`${line} ${word}`).width > button.width - 44 && line) {
        lines.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    if (line) lines.push(line);
    lines.forEach((text, i) => ctx.fillText(text, cx, button.y + 202 + i * 25));
    // Key hint.
    roundRect(ctx, cx - 52, button.y + button.height - 52, 104, 36, 18);
    ctx.fillStyle = hovered ? '#ffb84d' : 'rgba(255,196,92,0.16)';
    ctx.fill();
    ctx.fillStyle = hovered ? '#33200a' : '#ffe9bd';
    ctx.font = `900 19px ${SANS}`;
    ctx.fillText(`Press ${button.index + 1}`, cx, button.y + button.height - 28);
  }

  const owned = (state.relics || [])
    .map((id) => RELICS.find((relic) => relic.id === id)).filter(Boolean);
  ctx.fillStyle = '#9fb4c7';
  ctx.font = `600 16px ${SANS}`;
  ctx.fillText(
    owned.length > 0
      ? `Already fitted: ${owned.map((relic) => `${relic.icon} ${relic.short}`).join('  ·  ')}`
      : 'Your first relic — it rides every remaining depth.',
    640, 600,
  );
}

function drawFailed(ctx, state) {
  ctx.fillStyle = 'rgba(20,5,4,0.55)';
  ctx.fillRect(BOARD.x - 10, BOARD.y - 10, BOARD.width + 20, BOARD.height + 20);
  panel(ctx, 205, 168, 570, 462, 'rgba(24,10,10,0.96)');
  ctx.textAlign = 'center';
  ctx.font = '54px sans-serif';
  ctx.fillText('🔥', 490, 248);
  ctx.fillStyle = '#ffb59d';
  ctx.font = `700 33px ${SERIF}`;
  ctx.fillText('THE CINDER WISP CAUGHT YOU', 490, 300);
  ctx.fillStyle = '#e8b34b';
  ctx.font = `italic 600 20px ${SERIF}`;
  ctx.fillText(`${state.level.name} — the chart goes dark, but the atlas remembers.`, 490, 334);
  ctx.font = '34px sans-serif';
  ctx.fillStyle = 'rgba(120,80,80,0.5)';
  ctx.fillText('♡ ♡ ♡', 490, 386);
  ctx.fillStyle = '#f7ecd2';
  ctx.font = `800 26px ${SANS}`;
  ctx.fillText(`⏱ ${formatTime(state.seconds)}   👣 ${state.steps} steps   embers ${state.embersTaken}/${state.level.embers}`, 490, 432);
  ctx.fillStyle = '#c7d5e2';
  ctx.font = `600 17px ${SANS}`;
  ctx.fillText('Tip: sprint the straights, warp to shake it, and strike', 490, 466);
  ctx.fillText('while it smoulders after a long hunt. Embers mend hearts.', 490, 490);
}

/** Red pulse at the edges plus a status pill while a hunter is close —
 * the warning you can see without looking away from the chase. */
function drawWispWarning(ctx, state) {
  if (state.screen !== 'play' || state.wispThreat <= 0.02) return;
  const pulse = 0.55 + 0.45 * Math.sin(state.time * 8);
  const alpha = state.wispThreat * (0.16 + 0.2 * pulse);
  const edge = ctx.createRadialGradient(640, 360, 330, 640, 360, 820);
  edge.addColorStop(0, 'rgba(255,40,20,0)');
  edge.addColorStop(1, `rgba(255,40,20,${alpha.toFixed(3)})`);
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  if (state.nearestWispCells <= 5) {
    const label = `⚠ CINDER WISP NEAR — ${state.nearestWispCells} CELLS · ♥ ${state.hearts}/${state.maxHearts}`;
    ctx.font = `900 19px ${SANS}`;
    const width = ctx.measureText(label).width + 40;
    const streakLive = state.streak && state.streak.count > 0 && state.time <= state.streak.until;
    const centre = BOARD.x + BOARD.width / 2 + (streakLive ? 118 : 0);
    const x = centre - width / 2;
    roundRect(ctx, x, BOARD.y + 12, width, 38, 19);
    ctx.fillStyle = `rgba(96,16,6,${0.82 + 0.18 * pulse})`;
    ctx.fill();
    ctx.strokeStyle = '#ff8a5c';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffe3d3';
    ctx.textAlign = 'center';
    ctx.fillText(label, centre, BOARD.y + 38);
  }
}

function drawMessage(ctx, state) {
  if (state.time > state.messageUntil || !state.message) return;
  ctx.font = `700 19px ${SANS}`;
  const width = Math.min(BOARD.width - 30, ctx.measureText(state.message).width + 44);
  const x = BOARD.x + (BOARD.width - width) / 2;
  const y = BOARD.y + BOARD.height - 52;
  roundRect(ctx, x, y, width, 40, 20);
  ctx.fillStyle = 'rgba(10,14,20,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,179,75,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#ffe9bd';
  ctx.textAlign = 'center';
  ctx.fillText(state.message, BOARD.x + BOARD.width / 2, y + 27);
}

function drawDepthBanner(ctx, state) {
  if (state.screen !== 'play' || state.time > 2.4) return;
  const alpha = state.time < 0.3 ? state.time / 0.3 : Math.max(0, (2.4 - state.time) / 0.7);
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  panel(ctx, 290, 116, 420, 86, 'rgba(12,16,24,0.88)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8b34b';
  ctx.font = `700 15px ${SANS}`;
  ctx.fillText(`DEPTH ${state.levelIndex + 1} OF ${LEVELS.length}`, 500, 146);
  ctx.fillStyle = '#f4e3bb';
  ctx.font = `700 32px ${SERIF}`;
  ctx.fillText(state.level.name, 500, 182);
  ctx.restore();
}

function drawHelp(ctx, state) {
  ctx.fillStyle = 'rgba(5,7,11,0.72)';
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  panel(ctx, 290, 78, 700, 564, 'rgba(12,16,24,0.97)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4e3bb';
  ctx.font = `700 36px ${SERIF}`;
  ctx.fillText('HOW TO CHART', 640, 138);
  ctx.textAlign = 'left';
  const rows = [
    ['Goal', 'Gather every ember, then escape through the Dawn Gate.'],
    ['Move', 'WASD / arrows, or click a corridor (dotted route preview).'],
    ['Sprint', 'Hold Shift — watch the green stamina bar.'],
    ['Lantern', 'Space: sparks show the way on. Embers refill charges.'],
    ['Warp', 'Stand on a violet brazier and press E to fold the maze.'],
    ['Shards', 'Cyan crystals are optional score — detours that pay.'],
    ['Chalk', 'Right-click marks a tried turning with an X.'],
    ['Hunter', 'The red Cinder Wisp pathfinds the maze to you.'],
    ['', 'Outrun it, warp away, or wait for it to smoulder.'],
    ['Hearts', 'A touch costs 1 of 3 hearts and knocks you back. Embers'],
    ['', 'mend a heart. Lose all three and the depth ends — retry.'],
    ['Streak', 'Chain ember/shard pickups within 12s: score x1, x2, then x3.'],
    ['', 'A Wisp touch breaks the streak. The pill shows time left.'],
    ['Ash gates', 'Stone slabs cycle on shortcuts, cracks glow before a flip.'],
    ['', 'Shut gates block you and the Wisp — the long way always exists.'],
    ['Relics', 'Clear a depth, draft 1 of 3 relics (click or keys 1/2/3).'],
    ['Score', 'Embers, shards, ink %, speed under par, untouched bonus.'],
    ['Keys', 'P pause · H help · R restart · M sound · N new atlas (title).'],
  ];
  rows.forEach(([name, text], i) => {
    const y = 184 + i * 27;
    ctx.fillStyle = '#e8b34b';
    ctx.font = `800 19px ${SANS}`;
    ctx.fillText(name, 348, y);
    ctx.fillStyle = '#e8eef4';
    ctx.font = `600 18px ${SANS}`;
    ctx.fillText(text, 452, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fb4c7';
  ctx.font = `600 16px ${SANS}`;
  ctx.fillText('Press H or Esc to return to the maze', 640, 628);
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(5,7,11,0.55)';
  ctx.fillRect(BOARD.x - 10, BOARD.y - 10, BOARD.width + 20, BOARD.height + 20);
  panel(ctx, 350, 300, 300, 120, 'rgba(12,16,24,0.96)');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4e3bb';
  ctx.font = `700 40px ${SERIF}`;
  ctx.fillText('PAUSED', 500, 356);
  ctx.fillStyle = '#9fb4c7';
  ctx.font = `600 16px ${SANS}`;
  ctx.fillText('P to resume · the clock is holding still', 500, 390);
}

/** Paint one frame of the whole stage. */
export function render(ctx, state, hover) {
  ctx.save();
  if (state.time < state.shakeUntil) {
    const strength = (state.shakeUntil - state.time) * 14;
    ctx.translate(
      Math.sin(state.time * 71) * strength,
      Math.cos(state.time * 83) * strength * 0.7,
    );
  }
  drawBackground(ctx, state);
  drawHeader(ctx, state);
  drawMaze(ctx, state);
  drawSidebar(ctx, state);
  drawDepthBanner(ctx, state);
  if (state.screen === SCREEN_TITLE) drawTitle(ctx, state);
  if (state.screen === SCREEN_WIN || state.screen === SCREEN_CAMPAIGN) drawWin(ctx, state);
  if (state.screen === SCREEN_FAILED) drawFailed(ctx, state);
  if (state.screen === SCREEN_DRAFT) drawDraft(ctx, state, hover);
  if (state.screen === 'play') drawMessage(ctx, state);
  drawButtons(ctx, state, hover);
  ctx.restore();
  // Warm vignette: the lantern's edge of the world.
  const vignette = ctx.createRadialGradient(640, 360, 420, 640, 360, 860);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  drawWispWarning(ctx, state);
  if (state.paused && !state.helpOpen) drawPaused(ctx);
  if (state.helpOpen) drawHelp(ctx, state);
}
