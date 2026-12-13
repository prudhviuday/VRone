import { AnimationMixer } from 'three';

let mixer = null;
let clips = [];
let activeAction = null;
let activeIndex = -1;
let playing = false;
let speed = 1;
let stateListener = () => {};

function publish() {
  stateListener({
    clips: clips.map((clip, index) => ({ name: clip.name || `Animation ${index + 1}`, index })),
    activeIndex,
    playing,
    speed,
  });
}

export function setCharacterStateListener(listener) {
  stateListener = typeof listener === 'function' ? listener : () => {};
  publish();
}

export function initialiseCharacterAnimations(root, initialClips = []) {
  mixer?.stopAllAction();
  mixer = new AnimationMixer(root);
  clips = [...initialClips];
  activeAction = null;
  activeIndex = -1;
  playing = false;
  speed = 1;
  mixer.timeScale = speed;
  publish();

  // Start an embedded clip automatically only when one exists.
  if (clips.length > 0) {
    playClip(0);
  }
}

export function getAnimationState() {
  return {
    clips: clips.map((clip, index) => ({ name: clip.name || `Animation ${index + 1}`, index })),
    activeIndex,
    playing,
    speed,
  };
}

export function playClip(index) {
  if (!mixer || !clips.length) {
    publish();
    return false;
  }

  const safeIndex = ((index % clips.length) + clips.length) % clips.length;
  const clip = clips[safeIndex];
  if (!clip) return false;

  const nextAction = mixer.clipAction(clip);
  if (activeAction && activeAction !== nextAction) {
    activeAction.crossFadeTo(nextAction, 0.18, false);
  }
  nextAction.reset();
  nextAction.enabled = true;
  nextAction.paused = false;
  nextAction.setEffectiveTimeScale(speed);
  nextAction.setEffectiveWeight(1);
  nextAction.play();

  activeAction = nextAction;
  activeIndex = safeIndex;
  playing = true;
  publish();
  return true;
}

export function togglePlayback() {
  if (!clips.length) return false;
  if (activeIndex < 0) return playClip(0);

  playing = !playing;
  if (activeAction) activeAction.paused = !playing;
  publish();
  return true;
}

export function nextClip() {
  if (!clips.length) return false;
  return playClip(activeIndex < 0 ? 0 : activeIndex + 1);
}

export function previousClip() {
  if (!clips.length) return false;
  return playClip(activeIndex < 0 ? 0 : activeIndex - 1);
}

export function setPlaybackSpeed(value) {
  speed = Math.min(1.5, Math.max(0.25, Number(value) || 1));
  if (mixer) mixer.timeScale = speed;
  if (activeAction) activeAction.setEffectiveTimeScale(speed);
  publish();
}

export function addAnimationClips(newClips, sourceName = 'Imported animation') {
  if (!Array.isArray(newClips) || newClips.length === 0) return 0;

  const existing = new Set(clips.map((clip) => clip.name));
  let added = 0;
  for (const clip of newClips) {
    const baseName = clip.name?.trim() || `${sourceName} ${added + 1}`;
    let name = baseName;
    let suffix = 2;
    while (existing.has(name)) name = `${baseName} (${suffix++})`;
    clip.name = name;
    existing.add(name);
    clips.push(clip);
    added += 1;
  }
  publish();
  return added;
}

export function updateAnimationMixer(deltaSeconds) {
  if (mixer && Number.isFinite(deltaSeconds) && deltaSeconds > 0) {
    mixer.update(Math.min(deltaSeconds, 0.1));
  }
}