// Every sound is synthesised with WebAudio — no audio files, no network.
// The context wakes on the first key press or click, as browsers require.

let context = null;
let master = null;
let ambientNodes = null;

export function wakeAudio() {
  if (context) {
    if (context.state === 'suspended') context.resume();
    return;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  context = new AudioCtor();
  master = context.createGain();
  master.gain.value = 0.5;
  master.connect(context.destination);
  startAmbient();
}

function startAmbient() {
  // A low two-note drone, quiet enough to sit under everything.
  const gain = context.createGain();
  gain.gain.value = 0.028;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  gain.connect(filter).connect(master);
  const oscillators = [110, 164.81].map((frequency) => {
    const osc = context.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    osc.connect(gain);
    osc.start();
    return osc;
  });
  const lfo = context.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = context.createGain();
  lfoGain.gain.value = 0.012;
  lfo.connect(lfoGain).connect(gain.gain);
  lfo.start();
  ambientNodes = { gain, oscillators, lfo };
}

export function setSoundOn(on) {
  if (master) master.gain.value = on ? 0.5 : 0;
}

// A slow pentatonic pluck line under the drone. Intensity 0 (title) picks
// sparse low notes; 1 (charting) adds the middle register; 2 (gate open)
// runs brighter and a step faster — the run's own tension, in music.
const SCALE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33];
const PATTERN = [0, 2, 4, 3, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 3, 2];
let musicStep = 0;
let nextNoteAt = 0;

export function updateAudio(intensity) {
  if (!context || !master || context.state !== 'running') return;
  const now = context.currentTime;
  if (now < nextNoteAt) return;
  const gap = intensity >= 3 ? 0.25 : intensity >= 2 ? 0.34 : intensity >= 1 ? 0.46 : 0.72;
  nextNoteAt = now + gap;
  if (intensity === 0 && musicStep % 2 === 1) {
    musicStep += 1;
    return; // title screen breathes: half the notes, twice the air
  }
  const index = PATTERN[musicStep % PATTERN.length] + (intensity >= 2 ? 2 : 0);
  musicStep += 1;
  tone({
    frequency: SCALE[Math.min(SCALE.length - 1, index)],
    seconds: 0.9,
    volume: intensity >= 3 ? 0.055 : intensity >= 2 ? 0.045 : 0.032,
    type: 'triangle',
  });
  if (intensity >= 1 && musicStep % 8 === 0) {
    tone({ frequency: 110, seconds: 1.6, volume: 0.035, type: 'sine' });
  }
}

function tone({ frequency, endFrequency, type = 'sine', seconds = 0.18, volume = 0.2, delay = 0 }) {
  if (!context || !master) return;
  const start = context.currentTime + delay;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  if (endFrequency) osc.frequency.exponentialRampToValueAtTime(endFrequency, start + seconds);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain).connect(master);
  osc.start(start);
  osc.stop(start + seconds + 0.05);
}

function noiseBurst({ seconds = 0.08, volume = 0.05, frequency = 900, delay = 0 }) {
  if (!context || !master) return;
  const start = context.currentTime + delay;
  const frames = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(1, frames, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  const gain = context.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(master);
  source.start(start);
}

/** Play the sound for one world event. */
export function playEvent(event) {
  if (!context) return;
  switch (event) {
    case 'step':
      noiseBurst({ seconds: 0.05, volume: 0.018, frequency: 620 + Math.random() * 240 });
      break;
    case 'walk-order':
      tone({ frequency: 740, seconds: 0.07, volume: 0.05, type: 'triangle' });
      break;
    case 'chalk':
      noiseBurst({ seconds: 0.09, volume: 0.06, frequency: 2400 });
      break;
    case 'hint':
      tone({ frequency: 523.25, seconds: 0.35, volume: 0.08 });
      tone({ frequency: 783.99, seconds: 0.4, volume: 0.07, delay: 0.09 });
      tone({ frequency: 1046.5, seconds: 0.45, volume: 0.05, delay: 0.18 });
      break;
    case 'ember':
      [659.25, 880, 1318.5].forEach((frequency, i) =>
        tone({ frequency, seconds: 0.32, volume: 0.13, delay: i * 0.07, type: 'triangle' }));
      break;
    case 'gate-open':
      [392, 523.25, 659.25, 783.99].forEach((frequency, i) =>
        tone({ frequency, seconds: 0.7, volume: 0.12, delay: i * 0.11, type: 'triangle' }));
      noiseBurst({ seconds: 0.6, volume: 0.03, frequency: 3200 });
      break;
    case 'wisp': // a heart burned away: harsh fall plus a low thud
      tone({ frequency: 880, endFrequency: 180, seconds: 0.42, volume: 0.18, type: 'sawtooth' });
      tone({ frequency: 110, endFrequency: 55, seconds: 0.5, volume: 0.2, type: 'sine' });
      noiseBurst({ seconds: 0.32, volume: 0.09, frequency: 460 });
      break;
    case 'failed':
      [392, 311.13, 261.63, 196].forEach((frequency, i) =>
        tone({ frequency, seconds: 0.8, volume: 0.14, delay: i * 0.22, type: 'triangle' }));
      noiseBurst({ seconds: 0.9, volume: 0.05, frequency: 700 });
      break;
    case 'shard':
      tone({ frequency: 1567.98, seconds: 0.28, volume: 0.09, type: 'triangle' });
      tone({ frequency: 2093, seconds: 0.34, volume: 0.06, delay: 0.06, type: 'triangle' });
      break;
    case 'brazier':
      tone({ frequency: 587.33, seconds: 0.3, volume: 0.05 });
      tone({ frequency: 880, seconds: 0.36, volume: 0.04, delay: 0.08 });
      break;
    case 'portal':
      tone({ frequency: 392, endFrequency: 1568, seconds: 0.42, volume: 0.11, type: 'triangle' });
      tone({ frequency: 1568, endFrequency: 523.25, seconds: 0.4, volume: 0.08, delay: 0.16, type: 'triangle' });
      noiseBurst({ seconds: 0.4, volume: 0.035, frequency: 2800 });
      break;
    case 'dead-end':
      tone({ frequency: 146.83, seconds: 0.22, volume: 0.09, type: 'triangle' });
      noiseBurst({ seconds: 0.07, volume: 0.03, frequency: 420 });
      break;
    case 'wisp-near': // two-note alarm, unmistakable under the music
      tone({ frequency: 1318.5, seconds: 0.13, volume: 0.09, type: 'square' });
      tone({ frequency: 987.77, seconds: 0.16, volume: 0.09, delay: 0.14, type: 'square' });
      tone({ frequency: 1318.5, seconds: 0.13, volume: 0.07, delay: 0.32, type: 'square' });
      break;
    case 'pause':
    case 'ui':
      tone({ frequency: 659.25, seconds: 0.1, volume: 0.05, type: 'triangle' });
      break;
    case 'denied':
      tone({ frequency: 196, seconds: 0.16, volume: 0.1, type: 'square' });
      tone({ frequency: 185, seconds: 0.2, volume: 0.09, type: 'square', delay: 0.1 });
      break;
    case 'streak': // a rising sparkle, brighter at the cap
      [1046.5, 1318.5, 1567.98].forEach((frequency, i) =>
        tone({ frequency, seconds: 0.22, volume: 0.09, delay: i * 0.05, type: 'triangle' }));
      break;
    case 'relic': // the draft pick: a small fanfare of fitted brass
      [523.25, 659.25, 880, 1046.5].forEach((frequency, i) =>
        tone({ frequency, seconds: 0.5, volume: 0.11, delay: i * 0.09, type: 'triangle' }));
      noiseBurst({ seconds: 0.3, volume: 0.025, frequency: 3600 });
      break;
    case 'ash-gate': // stone grinding on stone
      noiseBurst({ seconds: 0.28, volume: 0.07, frequency: 320 });
      tone({ frequency: 98, endFrequency: 65, seconds: 0.3, volume: 0.08, type: 'sine' });
      break;
    case 'win':
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((frequency, i) =>
        tone({ frequency, seconds: 0.85, volume: 0.14, delay: i * 0.13, type: 'triangle' }));
      tone({ frequency: 261.63, seconds: 1.2, volume: 0.08, delay: 0.1 });
      break;
    default:
      break;
  }
}
