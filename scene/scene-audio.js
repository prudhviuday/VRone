import { skyCue, strikes } from './choreography.js';

const cues = [
  ...[4.04, 4.52, 4.98, 5.41, 5.86, 6.24, 7.65, 9.79, 11.6, 14.4, 14.83, 18.85, 19.22, 19.52, 19.81, 20.14]
    .map(time => [time, 'step', 0.21]),
  ...strikes.map(time => [time, 'contact', 0.43]),
  [16.3, 'pickup', 0.4],
  [skyCue, 'finale', 0.58],
  [skyCue + 0.115, 'finale', 0.20],
  [skyCue + 0.31, 'finale', 0.083],
].sort((a, b) => a[0] - b[0]);

export function createSceneAudio(button, base) {
  let context;
  let output;
  let loading;
  let enabled = false;
  let previous = 0;
  const clips = new Map();

  async function toggle() {
    enabled = !enabled;
    button.textContent = enabled ? 'Mute sound' : 'Enable sound';
    button.setAttribute('aria-pressed', String(enabled));
    if (output) output.gain.value = +enabled;
    if (!enabled) return;
    try {
      if (!context) {
        context = new AudioContext();
        output = context.createGain();
        output.connect(context.destination);
      }
      await context.resume();
      loading ??= Promise.all(['step', 'contact', 'pickup', 'finale'].map(async name => {
        const response = await fetch(base + name + '.ogg');
        if (!response.ok) throw new Error('Audio unavailable: ' + name);
        clips.set(name, await context.decodeAudioData(await response.arrayBuffer()));
      }));
      await loading;
    } catch (error) {
      enabled = false;
      button.textContent = 'Sound unavailable';
      button.setAttribute('aria-pressed', 'false');
      console.warn('Warehouse sound:', error);
    }
  }

  button.addEventListener('click', () => void toggle());
  return {
    reset() { previous = 0; },
    update(time) {
      if (enabled && context?.state === 'running') {
        for (const [at, name, volume] of cues) {
          if (at <= previous || at > time || !clips.has(name)) continue;
          const source = context.createBufferSource();
          const gain = context.createGain();
          source.buffer = clips.get(name);
          gain.gain.value = volume;
          source.connect(gain).connect(output);
          source.onended = () => { source.disconnect(); gain.disconnect(); };
          source.start();
        }
      }
      previous = time;
    },
  };
}
