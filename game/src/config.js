// Cinder Atlas tuning: the six charted depths, their palettes, and the fixed
// 1280x720 stage the renderer lays out (maze board left, atlas sidebar right).

export const STAGE = { width: 1280, height: 720 };
export const BOARD = { x: 34, y: 92, width: 842, height: 594 };
export const SIDEBAR = { x: 898, y: 24, width: 348, height: 672 };

// Each depth is a fresh seeded maze, larger and darker than the last, with one
// more ember to gather. From the very first depth a Cinder Wisp hunts the
// cartographer through the real corridors; deeper depths add more of them,
// and every one of them is faster than the last depth's.
// `par` is the seconds a clean first chart should take; stars grade against it.
export const LEVELS = [
  { name: 'Ember Steps', cols: 15, rows: 10, embers: 3, shards: 4, wisps: 1, ashGates: 1, braid: 0.16, par: 55,
    palette: { floorA: '#22303a', floorB: '#1d2a33', wallTop: '#4d6a72', wallSide: '#2c4249', ink: '#e8b34b', glow: '#ffb84d' } },
  { name: 'Soot Galleries', cols: 17, rows: 11, embers: 4, shards: 5, wisps: 1, ashGates: 2, braid: 0.13, par: 80,
    palette: { floorA: '#2a2b3d', floorB: '#232434', wallTop: '#5d5f86', wallSide: '#383a56', ink: '#f0c05a', glow: '#ffc46b' } },
  { name: 'The Verdigris Deep', cols: 19, rows: 12, embers: 4, shards: 5, wisps: 2, ashGates: 2, braid: 0.11, par: 105,
    palette: { floorA: '#17302c', floorB: '#132824', wallTop: '#3f7d6b', wallSide: '#254c40', ink: '#ffd166', glow: '#ffcf5c' } },
  { name: 'Cinder Vaults', cols: 21, rows: 13, embers: 5, shards: 6, wisps: 2, ashGates: 3, braid: 0.10, par: 135,
    palette: { floorA: '#33231f', floorB: '#2b1d1a', wallTop: '#8a5a44', wallSide: '#57382b', ink: '#ffcf6e', glow: '#ffab4a' } },
  { name: 'Ashen Observatory', cols: 23, rows: 14, embers: 5, shards: 7, wisps: 3, ashGates: 3, braid: 0.09, par: 165,
    palette: { floorA: '#1d2440', floorB: '#181e36', wallTop: '#55639c', wallSide: '#333d66', ink: '#ffd97a', glow: '#ffc95e' } },
  { name: 'Heart of the Atlas', cols: 25, rows: 15, embers: 6, shards: 8, wisps: 3, ashGates: 4, braid: 0.08, par: 200,
    palette: { floorA: '#2e1a33', floorB: '#26162b', wallTop: '#7a4d8f', wallSide: '#4c2f5c', ink: '#ffe08a', glow: '#ffb84d' } },
];

export const PLAYER = { speed: 4.6, sprintSpeed: 7.0, radius: 0.30 }; // cells per second, radius in cells
export const HEARTS = 3; // a Cinder Wisp touch costs one; embers mend one back
// The hunter: it pathfinds the real maze to the player (BFS, re-plotted a few
// times a second) once it smells the lantern within huntRange cells, and
// patrols slowly until then. Its speed climbs every depth — 1.45 cells/s on
// depth one up to 2.75 on depth six — always slower than a walk (4.6) and far
// slower than a sprint (7.0), so a chased cartographer can always break away;
// the danger is the head-on meeting and the dead end, not raw speed.
export const WISP = {
  baseSpeed: 1.45,
  speedPerDepth: 0.26,
  huntRange: 16, // BFS cells; +2 per depth
  repathSeconds: 0.35,
  retreatSeconds: 3.0, // after a touch it flees home, giving you air
  warnCells: 5, // BFS cells at which the warning vignette and alarm fire
  graceSeconds: 2.0, // head start at each depth before the hunt begins
  huntBurstSeconds: 6.5, // a hunter burns bright this long, then must smoulder…
  smoulderSeconds: 3.0, // …slow and dim, the window to break away
};
export const LANTERN = { startCharges: 3, hintSeconds: 4.5, hintCells: 14 };
export const MAX_CHALK = 24;

// Optional cinder shards reward a detour with score; a pair of warp braziers
// in every depth lets a charted route fold back on itself (press E standing
// on one). Neither is required to open the gate — both change the route you
// choose, which is where the depth lives.
export const SCORE = {
  ember: 300,
  shard: 150,
  chartedPoint: 600, // scaled by the share of the atlas inked
  parSecondBonus: 10, // per second under par at the gate
  untouchedBonus: 250, // no Cinder Wisp ever touched you
};
export const WARP = { cooldownSeconds: 2.5 };

// Ash gates sit only on braid shortcuts, so the spanning-tree corridors always
// stay open: with every ash gate shut the maze is still fully chartable, and
// the gate is a timed gamble on a shortcut, never a lock on the only route.
export const ASH_GATE = { periodSeconds: 9, openSeconds: 5.5, telegraphSeconds: 2 };

// Ember streak: chain ember/shard pickups inside the window to raise the
// score multiplier x1 -> x2 -> x3. A Cinder Wisp touch breaks the chain.
export const STREAK = { windowSeconds: 12, maxMultiplier: 3 };

// Relic draft: clearing a depth offers 1 of 3 relics from this pool of eight.
// Each one changes how the remaining depths play and shows in the sidebar.
export const RELICS = [
  { id: 'heart', icon: '♥', name: 'Ember Heart', short: 'Ember Heart', colour: '#ff6b6b',
    desc: '+1 maximum heart, mended at once. The Wisp must burn you four times.' },
  { id: 'lantern', icon: '✦', name: 'Deep Lantern', short: 'Deep Lantern', colour: '#ffd166',
    desc: '+1 lantern charge every depth, and each pulse sparks farther, longer.' },
  { id: 'chalk', icon: '✎', name: 'Endless Chalk', short: 'Endless Chalk', colour: '#e8eef4',
    desc: 'Chalk never runs out. Mark every tried turning in the atlas.' },
  { id: 'boots', icon: '»', name: 'Swift Boots', short: 'Swift Boots', colour: '#7fd08c',
    desc: 'Sprint 18% faster and drain stamina slower. Outrun the hunt.' },
  { id: 'veil', icon: '☾', name: 'Ashen Veil', short: 'Ashen Veil', colour: '#b78cff',
    desc: 'Cinder Wisps smoulder 2.5s longer after each hunt burst.' },
  { id: 'lens', icon: '◆', name: 'Crystal Lens', short: 'Crystal Lens', colour: '#54d8c8',
    desc: 'Cinder shards pay double score. Detours become the route.' },
  { id: 'fuse', icon: '🔥', name: 'Long Fuse', short: 'Long Fuse', colour: '#ff9a3d',
    desc: 'Ember streak window grows from 12s to 18s. Chain pickups at x3.' },
  { id: 'brazier', icon: '◎', name: 'Open Brazier', short: 'Open Brazier', colour: '#cdb2ff',
    desc: 'Warp braziers never cool down. Fold the maze back and forth.' },
];
