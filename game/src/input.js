// Keyboard and mouse, translated into plain intents and named actions.
// Held keys feed movement every frame; clicks and key taps fire actions the
// main loop routes (walk-to, chalk, lantern, restart, level picks).

const MOVE_KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export function createInput(canvas, stage, onAction) {
  const held = new Set();
  let hover = null; // stage-space mouse position, for highlights

  function toStage(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * stage.width,
      y: ((event.clientY - rect.top) / rect.height) * stage.height,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (MOVE_KEYS[event.code] || event.code === 'Space') event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    if (event.code === 'Space') onAction('lantern');
    else if (event.code === 'KeyE') onAction('warp');
    else if (event.code === 'KeyP') onAction('pause');
    else if (event.code === 'KeyH') onAction('help');
    else if (event.code === 'KeyN') onAction('new-seed');
    else if (event.code === 'KeyR') onAction('restart');
    else if (event.code === 'KeyM') onAction('sound');
    else if (event.code === 'Enter') onAction('confirm');
    else if (event.code === 'Escape') onAction('menu');
    else if (/^Digit[1-6]$/.test(event.code)) onAction('level', Number(event.code.slice(5)) - 1);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('mousemove', (event) => {
    hover = toStage(event);
  });
  canvas.addEventListener('mouseleave', () => {
    hover = null;
  });
  canvas.addEventListener('mousedown', (event) => {
    event.preventDefault();
    const point = toStage(event);
    if (event.button === 2) onAction('chalk', point);
    else if (event.button === 0) onAction('click', point);
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    get hover() {
      return hover;
    },
    /** Movement intent from the keys held right now. */
    intent() {
      let dx = 0;
      let dy = 0;
      for (const code of held) {
        const dir = MOVE_KEYS[code];
        if (dir) {
          dx += dir[0];
          dy += dir[1];
        }
      }
      return { dx, dy, sprint: held.has('ShiftLeft') || held.has('ShiftRight') };
    },
  };
}
