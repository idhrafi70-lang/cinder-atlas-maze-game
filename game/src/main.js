// Boot and the frame loop: wire input actions to the world, play the sounds
// the world emits, persist unlocks and best charts, and paint each frame.

import { STAGE, LEVELS } from './config.js';
import { createInput } from './input.js';
import { render, buttonsFor, cellAtPoint } from './render.js';
import { buildShot } from './shots.js';
import {
  newGame, startLevel, update, walkTo, toggleChalk, useLantern, useWarp,
  openDraft, chooseRelic, grantRelic, resetRun, ashBlocked,
  SCREEN_TITLE, SCREEN_PLAY, SCREEN_WIN, SCREEN_FAILED, SCREEN_DRAFT,
} from './world.js';
import { findPath } from './maze.js';
import { wakeAudio, playEvent, setSoundOn, updateAudio } from './audio.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
canvas.width = STAGE.width;
canvas.height = STAGE.height;
const ctx = canvas.getContext('2d');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / STAGE.width, window.innerHeight / STAGE.height);
  canvas.style.width = `${Math.floor(STAGE.width * scale)}px`;
  canvas.style.height = `${Math.floor(STAGE.height * scale)}px`;
  canvas.style.left = `${Math.floor((window.innerWidth - STAGE.width * scale) / 2)}px`;
  canvas.style.top = `${Math.floor((window.innerHeight - STAGE.height * scale) / 2)}px`;
  canvas.style.position = 'fixed';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed')) || 20261212;
const state = newGame(seed);

const SAVE_KEY = 'cinder-atlas-save-v1';
try {
  const saved = JSON.parse(window.localStorage.getItem(SAVE_KEY) || 'null');
  if (saved) {
    state.unlocked = Math.min(LEVELS.length, Math.max(1, saved.unlocked || 1));
    state.best = saved.best || {};
    state.soundOn = saved.soundOn !== false;
  }
} catch {
  // A fresh atlas is fine when storage is unavailable.
}
function save() {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({
      unlocked: state.unlocked, best: state.best, soundOn: state.soundOn,
    }));
  } catch {
    // Storage is a nicety, never a requirement to play.
  }
}

function beginLevel(index) {
  startLevel(state, index);
  status.textContent = `Depth ${index + 1}, ${state.level.name}. Gather ${state.level.embers} embers to open the Dawn Gate, chain pickups into a streak, mind the cycling ash gates. The Cinder Wisp hunts you — guard your hearts.`;
}

/** A fresh atlas: every depth re-carves from a new seed. Unlocks and best
 * charts stay — replaying the same six names in a maze no one has charted
 * is the long game. */
function newAtlas() {
  state.seedBase = 100000 + Math.floor(Math.random() * 899999999);
  startLevel(state, state.levelIndex);
  state.screen = SCREEN_TITLE;
  status.textContent = `New atlas, seed ${state.seedBase}. Every depth re-carved.`;
}

function handleButton(button) {
  if (!button || button.locked) return false;
  if (button.id === 'relic') {
    if (chooseRelic(state, button.index)) {
      status.textContent = state.message;
      save();
    }
  } else if (button.id === 'start') { resetRun(state); beginLevel(state.levelIndex); }
  else if (button.id === 'level') {
    resetRun(state);
    state.levelIndex = button.level;
    startLevel(state, button.level);
    state.screen = SCREEN_TITLE;
  } else if (button.id === 'next') {
    // Clearing a depth drafts a relic before the next one begins.
    if (!openDraft(state)) beginLevel(Math.min(LEVELS.length - 1, state.levelIndex + 1));
    else status.textContent = 'Relic draft: choose 1 of 3 relics, click a card or press 1, 2 or 3.';
  }
  else if (button.id === 'restart') beginLevel(state.levelIndex);
  else if (button.id === 'menu') {
    startLevel(state, state.levelIndex);
    state.screen = SCREEN_TITLE;
  } else if (button.id === 'lantern') useLantern(state);
  else if (button.id === 'warp') useWarp(state);
  else if (button.id === 'new-seed') newAtlas();
  else return false;
  return true;
}

function onAction(action, point) {
  wakeAudio();
  setSoundOn(state.soundOn);
  if (action === 'lantern') useLantern(state);
  else if (action === 'warp') useWarp(state);
  else if (action === 'pause' && state.screen === SCREEN_PLAY) {
    state.paused = !state.paused;
    if (state.soundOn) playEvent('pause');
  } else if (action === 'help') {
    state.helpOpen = !state.helpOpen;
    if (state.soundOn) playEvent('ui');
  } else if (action === 'new-seed' && state.screen === SCREEN_TITLE) newAtlas();
  else if (action === 'restart' && state.screen !== SCREEN_TITLE && state.screen !== SCREEN_DRAFT) beginLevel(state.levelIndex);
  else if (action === 'sound') {
    state.soundOn = !state.soundOn;
    setSoundOn(state.soundOn);
    save();
  } else if (action === 'confirm') {
    if (state.screen === SCREEN_TITLE) { resetRun(state); beginLevel(state.levelIndex); }
    else if (state.screen === SCREEN_FAILED) beginLevel(state.levelIndex);
    else if (state.screen === SCREEN_WIN && state.levelIndex < LEVELS.length - 1) {
      if (!openDraft(state)) beginLevel(state.levelIndex + 1);
    }
  } else if (action === 'menu' && state.helpOpen) {
    state.helpOpen = false;
  } else if (action === 'menu' && state.paused) {
    state.paused = false;
  } else if (action === 'menu' && state.screen === SCREEN_PLAY) {
    startLevel(state, state.levelIndex);
    state.screen = SCREEN_TITLE;
  } else if (action === 'level' && state.screen === SCREEN_DRAFT && point < 3) {
    if (chooseRelic(state, point)) { status.textContent = state.message; save(); }
  } else if (action === 'level' && state.screen === SCREEN_TITLE && point < state.unlocked) {
    resetRun(state);
    state.levelIndex = point;
    startLevel(state, point);
    state.screen = SCREEN_TITLE;
  } else if (action === 'click' && point) {
    const button = buttonsFor(state).find(
      (b) => point.x >= b.x && point.x <= b.x + b.width && point.y >= b.y && point.y <= b.y + b.height,
    );
    if (handleButton(button)) return;
    if (state.screen === SCREEN_PLAY) {
      const cell = cellAtPoint(state, point.x, point.y);
      if (cell) walkTo(state, cell);
    }
  } else if (action === 'chalk' && point && state.screen === SCREEN_PLAY) {
    const cell = cellAtPoint(state, point.x, point.y);
    if (cell) toggleChalk(state, cell);
  }
}

const input = createInput(canvas, STAGE, onAction);

const shot = params.get('shot');
if (shot) {
  buildShot(state, shot);
  render(ctx, state, null);
} else {
  let previous = performance.now();
  let announced = '';
  function frame(now) {
    const dt = Math.min(0.05, (now - previous) / 1000);
    previous = now;
    update(state, input.intent(), dt);
    for (const event of state.events.splice(0)) {
      if (state.soundOn) playEvent(event);
      if (event === 'win') save();
    }
    state.hoverCell = input.hover && state.screen === SCREEN_PLAY
      ? cellAtPoint(state, input.hover.x, input.hover.y)
      : null;
    state.previewPath = state.hoverCell && !state.paused && !state.helpOpen
      ? findPath(state.maze, { x: state.player.cellX, y: state.player.cellY }, state.hoverCell, ashBlocked(state))
      : [];
    if (state.soundOn) {
      updateAudio(state.screen === SCREEN_PLAY
        ? (state.wispThreat > 0.45 ? 3 : state.gateOpen ? 2 : 1) : 0);
    }
    if (state.message && state.message !== announced) {
      announced = state.message;
      status.textContent = state.message;
    }
    render(ctx, state, input.hover);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// A small handle for automated playtests; the game itself never reads it.
window.__cinder = { state, startLevel: beginLevel, walkTo, useLantern, useWarp, toggleChalk, update, openDraft, chooseRelic, grantRelic, resetRun };
