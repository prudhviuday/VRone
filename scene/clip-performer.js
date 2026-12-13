import { AnimationClip, LoopOnce, PropertyBinding } from 'three';

export function inPlace(clip, root) {
  const tracks = clip.tracks.map(track => {
    const path = PropertyBinding.parseTrackName(track.name);
    if (path.propertyName !== 'position' || track.getValueSize() !== 3 ||
        !/(hips|pelvis|root(?:motion)?)$/i.test(path.nodeName ?? '')) return track;
    const node = PropertyBinding.findNode(root, path.nodeName);
    if (!node) return track;
    const anchored = track.clone();
    for (let index = 0; index < anchored.values.length; index += 3) {
      anchored.values[index] = node.position.x;
      anchored.values[index + 2] = node.position.z;
    }
    return anchored;
  });
  return new AnimationClip(clip.name, clip.duration, tracks);
}

export function clipPlayer(actor, gltf, fallbackClip = null) {
  const actions = (gltf.animations ?? [])
    .filter(clip => clip.duration > 0 && clip.tracks.length)
    .map(clip => ({clip: inPlace(clip, gltf.scene)}));
  const select = pattern => actions.find(({clip}) => pattern.test(clip.name));
  const idle = select(/idle|stance|stand/i);
  const approach = select(/walk|jog|approach/i);
  const retreat = select(/run|sprint|flee|escape/i);
  const reaction = select(/react|hit|stagger|fall|dodge/i);
  const combat = select(/fight|attack|punch|kick|combat|block|strike/i) ??
    actions.find(action => ![idle, approach, retreat, reaction].includes(action)) ??
    actions[0];
  const fallback = fallbackClip ? {clip: fallbackClip} : null;
  const entries = fallback ? [...actions, fallback] : actions;

  for (const entry of entries) {
    entry.action = actor.mixer.clipAction(entry.clip).setLoop(LoopOnce, 1);
    entry.action.clampWhenFinished = true;
    entry.action.play();
    entry.action.paused = true;
  }
  function apply(entry, time, weight, loop) {
    if (!entry || weight <= 0) return;
    const {action, clip} = entry;
    action.setEffectiveWeight(weight);
    const end = Math.max(0, clip.duration - 0.0001);
    action.time = loop ? (Math.max(0, time) % clip.duration) : Math.max(0, Math.min(time, end));
  }
  return {
    count: actions.length,
    hero(time, weight, localTime) {
      for (const {action} of entries) action.setEffectiveWeight(0);
      if (fallback) apply(fallback, time, combat ? 1 - weight : 1, false);
      if (combat) apply(combat, localTime, fallback ? weight : 1, false);
      actor.mixer.update(0);
    },
    rowdy(time, hit, exit) {
      for (const {action} of entries) action.setEffectiveWeight(0);
      if (time >= exit) apply(retreat ?? approach ?? idle ?? combat, time - exit, 1, true);
      else if (time >= hit && reaction) apply(reaction, time - hit, 1, false);
      else if (time >= hit) apply(idle ?? combat, combat?.clip.duration ?? 0, 1, false);
      else if (time >= hit - 1.15) apply(combat ?? approach ?? idle, time - hit + 1.15, 1, false);
      else if (time >= 3.5) apply(approach ?? idle ?? combat, time - 3.5, 1, true);
      else apply(idle ?? combat, time, 1, idle !== undefined);
      actor.mixer.update(0);
    },
    dispose() {
      for (const {clip, action} of entries) {
        action.stop();
        actor.mixer.uncacheClip(clip);
      }
    },
  };
}
