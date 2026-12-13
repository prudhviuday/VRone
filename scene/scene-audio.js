import { skyCue, strikes } from './choreography.js';

const cues = [
  ...[4.04, 4.52, 4.98, 5.41, 5.86, 6.24, 7.65, 9.79, 11.6, 14.4, 14.83, 18.85, 19.22, 19.52, 19.81, 20.14]
    .map(time => [time, 'step', 0.21]),
  ...strikes.flatMap((time, index) => [
    [time - 0.16, 'whoosh', 0.30, 0.9 + index * 0.07, index % 2 ? -0.35 : 0.35],
    [time, 'contact', index === 1 ? 0.24 : 0.47, 1.06 - index * 0.10],
    [time + 0.07, 'rowdy-grunt', 0.41, 0.84 + index * 0.11],
  ]),
  [strikes.at(-1) + 0.30, 'rowdy-fall', 0.35, 0.94, 0.24],
  [16.3, 'pickup', 0.4],
  [skyCue, 'shot', 0.57, 0.94],
  [skyCue + 0.115, 'finale', 0.20],
  [skyCue + 0.31, 'shot', 0.09, 0.82, -0.40],
  [skyCue + 0.78, 'rowdy-fall', 0.22, 1.18, -0.36],
].sort((a, b) => a[0] - b[0]);

function generate(context, kind) {
  const duration = { shot: 0.32, whoosh: 0.22, 'rowdy-grunt': 0.28, 'rowdy-fall': 0.47, step: 0.18, contact: 0.13, pickup: 0.22, finale: 0.35 }[kind];
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.round(rate * duration), rate);
  const data = buffer.getChannelData(0);
  let seed = 69427;
  let lowNoise = 0;
  let phase = 0;
  for (let index = 0; index < data.length; index++) {
    const time = index / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    lowNoise += (noise - lowNoise) * 0.16;
    if (kind === 'shot') {
      const crack = 0.66 * noise * Math.exp(-105 * time);
      const body = 0.38 * Math.sin(2 * Math.PI * (110 * time - 95 * time * time)) * Math.exp(-18 * time);
      data[index] = (crack + body + 0.25 * lowNoise * Math.exp(-12 * time)) * Math.min(1, time * 3600);
    } else if (kind === 'whoosh') {
      data[index] = (0.21 * noise + 0.64 * lowNoise) * Math.sin(Math.PI * time / duration) ** 2;
    } else if (kind === 'step' || kind === 'contact' || kind === 'pickup' || kind === 'finale') {
      const envelope = Math.min(1, time * 900) * Math.exp(-5 * time / duration);
      const body = Math.sin(2 * Math.PI * (kind === 'contact' ? 104 : 68) * time);
      data[index] = envelope * (0.46 * lowNoise + 0.18 * noise + 0.32 * body);
    } else {
      phase += 2 * Math.PI * ((kind === 'rowdy-fall' ? 78 : 107) - 19 * time / duration) / rate;
      const voice = Math.sin(phase) + 0.43 * Math.sin(phase * 2) + 0.31 * Math.sin(phase * 5);
      data[index] = (0.20 * voice + 0.28 * lowNoise) * Math.sin(Math.PI * time / duration) * Math.exp(-3 * time);
    }
  }
  return buffer;
}

export function createSceneAudio(button, base) {
  let context;
  let output;
  let loading;
  let enabled = false;
  let explicitlyMuted = false;
  let previous = 0;
  const clips = new Map();

  async function setSound(next) {
    enabled = next;
    button.textContent = enabled ? 'Mute sound' : 'Enable sound';
    button.setAttribute('aria-pressed', String(enabled));
    if (output) output.gain.value = +enabled;
    if (!enabled) return;
    try {
      if (!context) {
        context = new (globalThis.AudioContext ?? globalThis.webkitAudioContext)();
        output = context.createGain();
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -12;
        limiter.ratio.value = 7;
        output.connect(limiter).connect(context.destination);
        for (const name of ['shot', 'whoosh', 'rowdy-grunt', 'rowdy-fall', 'step', 'contact', 'pickup', 'finale']) clips.set(name, generate(context, name));
      }
      await context.resume();
      if (context.state !== 'running') return;
      const load = async (name, extension) => {
        const response = await fetch(base + name + extension);
        if (!response.ok) throw new Error('Audio unavailable: ' + name);
        clips.set(name, await context.decodeAudioData(await response.arrayBuffer()));
      };
      loading ??= Promise.allSettled([
        ...['step', 'contact', 'pickup', 'finale'].map(name => load(name, '.ogg')),
        ...['rowdy-grunt', 'rowdy-fall'].map(name => load(name, '.mp3')),
      ]);
      await loading;
    } catch (error) {
      enabled = false;
      button.textContent = 'Sound unavailable';
      button.setAttribute('aria-pressed', 'false');
      console.warn('Warehouse sound:', error);
    }
  }

  function play(name, volume, rate = 1, pan = 0, delay = 0) {
    if (!enabled || context?.state !== 'running' || !clips.has(name)) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const stereo = context.createStereoPanner?.();
    source.buffer = clips.get(name);
    source.playbackRate.value = rate;
    gain.gain.value = volume;
    source.connect(gain);
    if (stereo) {
      stereo.pan.value = pan;
      gain.connect(stereo).connect(output);
    } else {
      gain.connect(output);
    }
    source.onended = () => { source.disconnect(); gain.disconnect(); stereo?.disconnect(); };
    source.start(context.currentTime + delay);
  }

  button.addEventListener('click', () => {
    explicitlyMuted = enabled;
    void setSound(!enabled);
  });
  return {
    enableForVR() { if (!explicitlyMuted) void setSound(true); },
    reset() { previous = 0; },
    playerShot(hit, down) {
      if (enabled && context && context.state !== 'running' && context.state !== 'closed') {
        void context.resume().catch(() => {});
      }
      play('shot', 0.62, 1.04, 0.16);
      play('shot', 0.12, 0.78, -0.42, 0.14);
      if (hit) {
        play('contact', down ? 0.46 : 0.31, down ? 0.73 : 1.06, -0.10, 0.055);
        play(down ? 'rowdy-fall' : 'rowdy-grunt', down ? 0.49 : 0.33, 0.95, -0.12, 0.08);
      }
    },
    update(time) {
      for (const [at, name, volume, rate, pan] of cues) {
        if (at > previous && at <= time) play(name, volume, rate, pan);
      }
      previous = time;
    },
  };
}
