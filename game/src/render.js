// All drawing: the inked maze board, the atlas sidebar that fills as you
// chart, and the title / victory panels. Canvas 2D only, no image assets —
// every wall, flame and sprite is painted from the state each frame.

import { STAGE, BOARD, SIDEBAR, LEVELS } from './config.js';
import { cellIndex } from './maze.js';
import { cellHash } from './random.js';
import { chartedShare, formatTime, SCREEN_TITLE, SCREEN_WIN, SCREEN_CAMPAIGN } from './world.js';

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
    buttons.push({ id: 'start', x: 250, y: 548, width: 300, height: 56, label: 'Begin charting' });
    LEVELS.forEach((level, i) => {
      buttons.push({
        id: 'level', level: i,
        x: 150 + i * 86, y: 472, width: 76, height: 52,
        label: `${i + 1}`, sub: ['Ember', 'Soot', 'Verdigris', 'Cinder', 'Ashen', 'Heart'][i],
        locked: i >= state.unlocked,
      });
    });
  } else if (state.screen === SCREEN_WIN || state.screen === SCREEN_CAMPAIGN) {
    const last = state.levelIndex >= LEVELS.length - 1;
    buttons.push({ id: last ? 'menu' : 'next', x: 300, y: 512, width: 240, height: 54, label: last ? 'Back to the atlas' : 'Next depth →' });
    buttons.push({ id: 'restart', x: 556, y: 512, width: 170, height: 54, label: 'Replay' });
    if (!last) buttons.push({ id: 'menu', x: 300, y: 578, width: 240, height: 44, label: 'Atlas menu' });
  } else {
    buttons.push({ id: 'lantern', x: SIDEBAR.x + 18, y: 618, width: 148, height: 44, label: '✦ Lantern' });
    buttons.push({ id: 'restart', x: SIDEBAR.x + 178, y: 618, width: 152, height: 44, label: '↺ Restart' });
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
    ? 'The Dawn Gate stands open — run for the light!'
    : `Gather ${state.level.embers} embers to open the Dawn Gate · chart the maze as you go`;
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

  // Lantern hint sparks.
  if (state.time < state.hintUntil && state.hintPath.length > 0) {
    state.hintPath.forEach((step, i) => {
      const pulse = 0.55 + 0.45 * Math.sin(state.time * 6 - i * 0.7);
      ctx.globalAlpha = Math.max(0.15, pulse) * (1 - i / (state.hintPath.length + 2));
      flame(ctx, px(step.x + 0.5), py(step.y + 0.5), cell * 0.16, '#ffd166', state.time + i);
    });
    ctx.globalAlpha = 1;
  }

  drawGate(ctx, state, geo);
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

  drawStartMarker(ctx, state, geo);
  for (const wisp of state.wisps) drawWisp(ctx, state, geo, wisp);
  drawPlayer(ctx, state, geo);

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
    ctx.globalAlpha = 1 - item.age / item.life;
    ctx.font = `800 ${Math.max(15, cell * 0.52)}px ${SANS}`;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 4;
    const fx = Math.max(BOARD.x + 90, Math.min(BOARD.x + BOARD.width - 90, px(item.x)));
    ctx.strokeText(item.text, fx, py(item.y) - rise);
    ctx.fillStyle = item.colour;
    ctx.fillText(item.text, fx, py(item.y) - rise);
  }
  ctx.globalAlpha = 1;

  // Hover cell highlight.
  if (state.hoverCell && state.screen === 'play') {
    ctx.strokeStyle = 'rgba(255,217,122,0.85)';
    ctx.lineWidth = 2;
    roundRect(ctx, px(state.hoverCell.x) + 2, py(state.hoverCell.y) + 2, cell - 4, cell - 4, 6);
    ctx.stroke();
  }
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
  ctx.fillStyle = state.gateOpen ? '#3a2405' : '#eaf2fa';
  ctx.font = `900 ${Math.max(11, cell * 0.36)}px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.gateOpen ? 'EXIT' : '🔒', x, y + cell * 0.08);
  ctx.font = `800 ${Math.max(10, cell * 0.3)}px ${SANS}`;
  const label = 'DAWN GATE';
  const labelWidth = ctx.measureText(label).width + 14;
  const labelX = Math.max(BOARD.x + 4, Math.min(BOARD.x + BOARD.width - labelWidth - 4, x - labelWidth / 2));
  const labelY = Math.min(BOARD.y + BOARD.height - 22, y + cell * 0.56);
  roundRect(ctx, labelX, labelY, labelWidth, 19, 9);
  ctx.fillStyle = state.gateOpen ? 'rgba(255,214,110,0.92)' : 'rgba(16,24,36,0.88)';
  ctx.fill();
  ctx.fillStyle = state.gateOpen ? '#3a2405' : '#cfe0ee';
  ctx.fillText(label, labelX + labelWidth / 2, labelY + 14);
  ctx.restore();
}

function drawWisp(ctx, state, geo, wisp) {
  const x = geo.ox + wisp.x * geo.cell;
  const y = geo.oy + wisp.y * geo.cell + Math.sin(state.time * 3.4 + wisp.phase) * geo.cell * 0.07;
  const size = geo.cell * 0.3;
  ctx.save();
  const halo = ctx.createRadialGradient(x, y, 0, x, y, size * 2.2);
  halo.addColorStop(0, 'rgba(120,200,255,0.5)');
  halo.addColorStop(1, 'rgba(120,200,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, size * 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x, y - size * 1.15);
  ctx.quadraticCurveTo(x + size * 0.8, y - size * 0.1, x + size * 0.45, y + size * 0.6);
  ctx.quadraticCurveTo(x + size * 0.2, y + size * 0.35, x, y + size * 0.85);
  ctx.quadraticCurveTo(x - size * 0.2, y + size * 0.35, x - size * 0.45, y + size * 0.6);
  ctx.quadraticCurveTo(x - size * 0.8, y - size * 0.1, x, y - size * 1.15);
  ctx.fillStyle = 'rgba(140,210,255,0.88)';
  ctx.fill();
  ctx.fillStyle = '#0b2233';
  for (const offset of [-0.22, 0.22]) {
    ctx.beginPath();
    ctx.arc(x + size * offset, y - size * 0.12, size * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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
  light.addColorStop(0, 'rgba(255,205,110,0.34)');
  light.addColorStop(1, 'rgba(255,205,110,0)');
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(x, y, cell * 2.1, 0, Math.PI * 2);
  ctx.fill();
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(x, geo.oy + player.y * cell + cell * 0.34, cell * 0.3, cell * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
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
  ctx.font = `800 34px ${SANS}`;
  ctx.fillText(value, x, y + 36);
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

  drawMinimap(ctx, state, inner, y + 74, width - 40, 196);

  const share = chartedShare(state);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fa6ba';
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText(`CHARTED ${Math.round(share * 100)}%`, inner, y + 296);
  roundRect(ctx, inner, y + 304, width - 40, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fill();
  roundRect(ctx, inner, y + 304, (width - 40) * share, 12, 6);
  ctx.fillStyle = '#e8b34b';
  ctx.fill();

  statBlock(ctx, inner, y + 352, '⏱ TIME', formatTime(state.seconds));
  statBlock(ctx, inner + 168, y + 352, '👣 STEPS', String(state.steps));

  ctx.fillStyle = '#8fa6ba';
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText(`EMBERS ${state.embersTaken} / ${state.level.embers}${state.gateOpen ? ' — GATE OPEN' : ''}`, inner, y + 428);
  for (let i = 0; i < state.level.embers; i += 1) {
    const taken = i < state.embersTaken;
    if (taken) flame(ctx, inner + 22 + i * 42, y + 456, 15, '#ff9a3d', state.time + i);
    else {
      ctx.strokeStyle = 'rgba(159,180,199,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(inner + 22 + i * 42, y + 456, 13, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  ctx.fillStyle = '#8fa6ba';
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText(`✦ LANTERN PULSES ${state.lanternCharges}`, inner, y + 500);
  ctx.fillText('SPRINT', inner + 190, y + 500);
  roundRect(ctx, inner + 190, y + 508, 118, 10, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fill();
  roundRect(ctx, inner + 190, y + 508, 118 * state.player.stamina, 10, 5);
  ctx.fillStyle = '#7fd08c';
  ctx.fill();

  ctx.fillStyle = '#c7d5e2';
  ctx.font = `600 14.5px ${SANS}`;
  const lines = [
    'WASD / arrows — move · Shift — sprint',
    'Click a corridor — walk there',
    'Right-click — chalk an X mark',
    'Space — lantern pulse (shows the way)',
    'R — restart · M — sound on/off',
  ];
  lines.forEach((line, i) => ctx.fillText(line, inner, y + 528 + i * 16));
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
    const hovered = hover && hover.x >= button.x && hover.x <= button.x + button.width &&
      hover.y >= button.y && hover.y <= button.y + button.height;
    roundRect(ctx, button.x, button.y, button.width, button.height, 12);
    if (button.locked) ctx.fillStyle = 'rgba(40,48,62,0.9)';
    else if (button.id === 'start' || button.id === 'next') ctx.fillStyle = hovered ? '#ffb84d' : '#e8a33d';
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
      ctx.fillStyle = button.id === 'start' || button.id === 'next' ? '#33200a' : '#f2e7cf';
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
    'Every corridor you walk inks itself onto your atlas —',
    'but the embers hide in dead ends, ash wisps drift the dark',
    '(a touch scatters you back along your trail, +5s), and the gate',
    'stays sealed until every ember is gathered.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 450, 292 + i * 27));
  ctx.fillStyle = '#9fb4c7';
  ctx.font = `600 16px ${SANS}`;
  ctx.fillText('WASD / arrows or click to walk · right-click chalks a mark · Space pulses the lantern', 450, 448);
  ctx.fillText('Pick a depth:', 450, 470 - 8);
}

function drawWin(ctx, state) {
  ctx.fillStyle = 'rgba(5,7,11,0.45)';
  ctx.fillRect(BOARD.x - 10, BOARD.y - 10, BOARD.width + 20, BOARD.height + 20);
  panel(ctx, 205, 168, 570, 462, 'rgba(12,16,24,0.96)');
  ctx.textAlign = 'center';
  const campaignDone = state.screen === SCREEN_CAMPAIGN || state.levelIndex >= LEVELS.length - 1;
  ctx.fillStyle = '#f4e3bb';
  ctx.font = `700 40px ${SERIF}`;
  ctx.fillText(campaignDone ? 'THE ATLAS IS WHOLE' : 'THROUGH THE DAWN GATE!', 490, 240);
  ctx.fillStyle = '#e8b34b';
  ctx.font = `italic 600 20px ${SERIF}`;
  ctx.fillText(campaignDone ? 'Every depth charted, every ember home.' : `${state.level.name} — charted and sealed in ink.`, 490, 276);
  for (let i = 0; i < 3; i += 1) {
    ctx.font = '54px sans-serif';
    ctx.fillStyle = i < state.stars ? '#ffd166' : 'rgba(140,155,175,0.4)';
    ctx.fillText('★', 420 + i * 70, 348);
  }
  ctx.fillStyle = '#f7ecd2';
  ctx.font = `800 30px ${SANS}`;
  ctx.fillText(`⏱ ${formatTime(state.seconds)}    👣 ${state.steps} steps`, 490, 402);
  ctx.fillStyle = '#c7d5e2';
  ctx.font = `600 20px ${SANS}`;
  ctx.fillText(`Atlas inked ${Math.round(chartedShare(state) * 100)}% · embers ${state.embersTaken}/${state.level.embers}`, 490, 440);
  const best = state.best[state.levelIndex];
  if (best) {
    ctx.fillStyle = '#8fa6ba';
    ctx.font = `600 16px ${SANS}`;
    ctx.fillText(`Best chart of this depth: ${formatTime(best.seconds)} in ${best.steps} steps`, 490, 472);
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

/** Paint one frame of the whole stage. */
export function render(ctx, state, hover) {
  drawBackground(ctx, state);
  drawHeader(ctx, state);
  drawMaze(ctx, state);
  drawSidebar(ctx, state);
  if (state.screen === SCREEN_TITLE) drawTitle(ctx, state);
  if (state.screen === SCREEN_WIN || state.screen === SCREEN_CAMPAIGN) drawWin(ctx, state);
  if (state.screen === 'play') drawMessage(ctx, state);
  drawButtons(ctx, state, hover);
}
