// Maze carving and route-finding. A maze is a grid of cells joined by open
// passages; walls are what is left between them. The carver is a randomised
// depth-first walk, then a "braid" pass knocks through a few extra walls so
// the chart has loops to gamble on instead of one forced corridor.

import { makeRandom, shuffleWith } from './random.js';

export const DIRS = [
  { dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

/** Carve one seeded maze for a level definition. Start is the south-west
 * corner cell; the Dawn Gate sits in whichever cell is farthest to walk to. */
export function carveMaze(level, seed) {
  const random = makeRandom(seed);
  const { cols, rows } = level;
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, seen: false });
    }
  }
  const maze = { cols, rows, cells, seed };
  const at = (x, y) => cells[cellIndex(maze, x, y)];

  const stack = [at(0, rows - 1)];
  stack[0].seen = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = DIRS.filter((d) => {
      const nx = current.x + d.dx;
      const ny = current.y + d.dy;
      return inBounds(maze, nx, ny) && !at(nx, ny).seen;
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[Math.floor(random() * options.length)];
    const next = at(current.x + dir.dx, current.y + dir.dy);
    current.walls[dir.wall] = false;
    next.walls[dir.opposite] = false;
    next.seen = true;
    stack.push(next);
  }

  // Braid: open a share of the remaining inner walls to make loops.
  const innerWalls = [];
  for (const cell of cells) {
    if (cell.x + 1 < cols && cell.walls.e) innerWalls.push([cell, DIRS[1]]);
    if (cell.y + 1 < rows && cell.walls.s) innerWalls.push([cell, DIRS[2]]);
  }
  shuffleWith(random, innerWalls);
  const openings = Math.floor(innerWalls.length * level.braid);
  for (let i = 0; i < openings; i += 1) {
    const [cell, dir] = innerWalls[i];
    cell.walls[dir.wall] = false;
    at(cell.x + dir.dx, cell.y + dir.dy).walls[dir.opposite] = false;
  }

  maze.start = { x: 0, y: rows - 1 };
  const distances = distancesFrom(maze, maze.start);
  let gate = maze.start;
  for (const cell of cells) {
    if (distances[cellIndex(maze, cell.x, cell.y)] > distances[cellIndex(maze, gate.x, gate.y)]) gate = cell;
  }
  maze.gate = { x: gate.x, y: gate.y };
  maze.embers = placeEmbers(maze, level.embers, distances, random);
  maze.portals = placePortals(maze, distances, random);
  maze.shards = placeShards(maze, level.shards || 0, distances, random);
  maze.wispHomes = placeWispHomes(maze, level.wisps, distances, random);
  return maze;
}

/** Embers hide in dead ends worth the detour, spread far apart; if a maze has
 * too few dead ends the farthest open cells take the rest. */
function placeEmbers(maze, count, distances, random) {
  const deadEnds = maze.cells.filter((cell) => {
    const open = DIRS.filter((d) => !cell.walls[d.wall]).length;
    const isStart = cell.x === maze.start.x && cell.y === maze.start.y;
    const isGate = cell.x === maze.gate.x && cell.y === maze.gate.y;
    return open === 1 && !isStart && !isGate;
  });
  shuffleWith(random, deadEnds);
  deadEnds.sort((a, b) => distances[cellIndex(maze, b.x, b.y)] - distances[cellIndex(maze, a.x, a.y)]);
  const picked = [];
  for (const cell of deadEnds) {
    if (picked.length >= count) break;
    if (picked.every((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) >= 4)) {
      picked.push({ x: cell.x, y: cell.y, taken: false });
    }
  }
  if (picked.length < count) {
    const rest = [...maze.cells]
      .filter((c) => !(c.x === maze.start.x && c.y === maze.start.y) && !(c.x === maze.gate.x && c.y === maze.gate.y))
      .sort((a, b) => distances[cellIndex(maze, b.x, b.y)] - distances[cellIndex(maze, a.x, a.y)]);
    for (const cell of rest) {
      if (picked.length >= count) break;
      if (!picked.some((p) => p.x === cell.x && p.y === cell.y)) picked.push({ x: cell.x, y: cell.y, taken: false });
    }
  }
  return picked;
}

function occupiedCells(maze) {
  const taken = new Set();
  const add = (cell) => taken.add(cellIndex(maze, cell.x, cell.y));
  add(maze.start);
  add(maze.gate);
  for (const ember of maze.embers) add(ember);
  for (const portal of maze.portals || []) add(portal);
  for (const shard of maze.shards || []) add(shard);
  return taken;
}

/** A pair of warp braziers: one in the maze's nearer half, one deep in the
 * far half, far apart to walk between — so warping folds a long backtrack
 * into a step, but only once you have charted your way to both ends. */
function placePortals(maze, distances, random) {
  const taken = occupiedCells(maze);
  const gateDistance = distances[cellIndex(maze, maze.gate.x, maze.gate.y)];
  const free = maze.cells.filter((cell) => !taken.has(cellIndex(maze, cell.x, cell.y)));
  const nearPool = free.filter((cell) => {
    const d = distances[cellIndex(maze, cell.x, cell.y)];
    return d >= 4 && d <= gateDistance * 0.45;
  });
  const farPool = free.filter((cell) => distances[cellIndex(maze, cell.x, cell.y)] >= gateDistance * 0.62);
  if (nearPool.length === 0 || farPool.length === 0) return [];
  const near = nearPool[Math.floor(random() * nearPool.length)];
  // The far brazier is the far-pool cell whose walk back to the near one is
  // longest: the warp must save real steps or it is decoration.
  const fromNear = distancesFrom(maze, near);
  let far = farPool[0];
  for (const cell of farPool) {
    if (fromNear[cellIndex(maze, cell.x, cell.y)] > fromNear[cellIndex(maze, far.x, far.y)]) far = cell;
  }
  return [
    { x: near.x, y: near.y, pair: 1 },
    { x: far.x, y: far.y, pair: 0 },
  ];
}

/** Cinder shards: optional score crystals tucked into dead ends and far
 * corners the embers did not claim, so a wrong turn can still pay. */
function placeShards(maze, count, distances, random) {
  const taken = occupiedCells(maze);
  const candidates = maze.cells.filter((cell) => !taken.has(cellIndex(maze, cell.x, cell.y)));
  shuffleWith(random, candidates);
  candidates.sort((a, b) => {
    const deadA = DIRS.filter((d) => !a.walls[d.wall]).length === 1 ? 1 : 0;
    const deadB = DIRS.filter((d) => !b.walls[d.wall]).length === 1 ? 1 : 0;
    if (deadA !== deadB) return deadB - deadA;
    return distances[cellIndex(maze, b.x, b.y)] - distances[cellIndex(maze, a.x, a.y)];
  });
  const picked = [];
  for (const cell of candidates) {
    if (picked.length >= count) break;
    if (picked.every((p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) >= 3)) {
      picked.push({ x: cell.x, y: cell.y, taken: false });
    }
  }
  return picked;
}

/** True when a cell is a dead end: one way in, the same way out. */
export function isDeadEnd(maze, x, y) {
  const cell = maze.cells[cellIndex(maze, x, y)];
  return DIRS.filter((d) => !cell.walls[d.wall]).length === 1;
}

function placeWispHomes(maze, count, distances, random) {
  const candidates = maze.cells.filter((cell) => {
    const d = distances[cellIndex(maze, cell.x, cell.y)];
    return d > maze.cols * 0.7 && !(cell.x === maze.gate.x && cell.y === maze.gate.y);
  });
  shuffleWith(random, candidates);
  const homes = [];
  for (const cell of candidates) {
    if (homes.length >= count) break;
    if (homes.every((h) => Math.abs(h.x - cell.x) + Math.abs(h.y - cell.y) >= 6)) {
      homes.push({ x: cell.x, y: cell.y });
    }
  }
  return homes;
}

/** Open neighbours of a cell, as {x, y} list. */
export function openNeighbours(maze, x, y) {
  const cell = maze.cells[cellIndex(maze, x, y)];
  const out = [];
  for (const dir of DIRS) {
    if (!cell.walls[dir.wall]) out.push({ x: x + dir.dx, y: y + dir.dy });
  }
  return out;
}

/** Breadth-first walking distances from one cell to every cell. */
export function distancesFrom(maze, from) {
  const distances = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [from];
  distances[cellIndex(maze, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const idx = cellIndex(maze, next.x, next.y);
      if (distances[idx] === -1) {
        distances[idx] = distances[cellIndex(maze, current.x, current.y)] + 1;
        queue.push(next);
      }
    }
  }
  return distances;
}

/** Shortest walking route between two cells, start excluded, goal included.
 * Returns [] when already there or unreachable. Powers click-to-walk, the
 * lantern hint, wisp patrols and the screenshot autopilot. */
export function findPath(maze, from, to) {
  if (from.x === to.x && from.y === to.y) return [];
  const parent = new Map();
  const queue = [from];
  parent.set(cellIndex(maze, from.x, from.y), null);
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    if (current.x === to.x && current.y === to.y) break;
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const idx = cellIndex(maze, next.x, next.y);
      if (!parent.has(idx)) {
        parent.set(idx, current);
        queue.push(next);
      }
    }
  }
  if (!parent.has(cellIndex(maze, to.x, to.y))) return [];
  const path = [];
  let cursor = { x: to.x, y: to.y };
  while (cursor && !(cursor.x === from.x && cursor.y === from.y)) {
    path.unshift(cursor);
    cursor = parent.get(cellIndex(maze, cursor.x, cursor.y));
  }
  return path;
}

/** Is the continuous point (in cell units) inside a wall? Walls are the
 * half-cell bands between cells, so a point is solid when it sits in a band
 * whose wall stands. Used for smooth movement collision. */
export function pointInWall(maze, px, py) {
  const cx = Math.floor(px);
  const cy = Math.floor(py);
  if (cx < 0 || cy < 0 || cx >= maze.cols || cy >= maze.rows) return true;
  const fx = px - cx;
  const fy = py - cy;
  const cell = maze.cells[cellIndex(maze, cx, cy)];
  const band = 0.14; // half-thickness of a drawn wall, in cells
  if (fx < band && cell.walls.w) return true;
  if (fx > 1 - band && cell.walls.e) return true;
  if (fy < band && cell.walls.n) return true;
  if (fy > 1 - band && cell.walls.s) return true;
  // Corner posts: where a vertical and horizontal wall meet, the corner
  // square is solid so the player cannot clip through the join diagonally.
  const nearX = fx < band ? 'w' : fx > 1 - band ? 'e' : null;
  const nearY = fy < band ? 'n' : fy > 1 - band ? 's' : null;
  if (nearX && nearY && (cell.walls[nearX] || cell.walls[nearY])) return true;
  return false;
}
