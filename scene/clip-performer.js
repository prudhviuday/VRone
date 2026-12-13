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

export function clipPlayer(actor, gltf, fallbackClip = null, sharedWalk = null) {
  const actions = (gltf.animations ?? [])
    .filter(clip => clip.duration > 0 && clip.tracks.length)
    .map(clip => ({clip: inPlace(clip, gltf.scene)}));
  const select = pattern => actions.find(({clip}) => pattern.test(clip.name));
  const idle = select(/fighting idle/i) ?? select(/idle|stance|stand/i);
  const approach = select(/walk|jog|approach/i);
  const retreat = select(/run|sprint|flee|escape/i);
  const borrowed = sharedWalk ? {clip: sharedWalk} : null;
  const reaction = select(/react|hit|stagger|dizzy|fall|dodge|tumble/i);
  const combat = select(/fighting .*jab|punch|melee hook/i) ?? select(/kick/i) ??
    select(/attack|combat|block|strike|push/i) ??
    actions.find(action => ![idle, approach, retreat, reaction].includes(action)) ??
    actions[0];
  const heroAttacks = [
    select(/^Punch Cross$/i), select(/^Melee Hook$/i),
    select(/^Fighting Left Jab$/i), select(/^Fighting Right Jab$/i),
  ];
  const fallback = fallbackClip ? {clip: fallbackClip} : null;
  const entries = [...actions, ...[fallback, borrowed].filter(Boolean)];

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
    clips: actions.map(({clip}, index) => ({index, name: clip.name || 'Clip ' + (index + 1)})),
    hasWalk: Boolean(approach || borrowed),
    preview(index, time) {
      for (const {action} of entries) action.setEffectiveWeight(0);
      apply(actions[index], time, 1, true);
      actor.mixer.update(0);
    },
    dialogue(time, speaking) {
      for (const {action} of entries) action.setEffectiveWeight(0);
      const pose = idle ?? fallback ?? combat;
      apply(pose, pose === fallback ? 0 : time * (speaking ? 1 : 0.65), 1, pose !== fallback && !!idle);
      actor.mixer.update(0);
    },
    hero(time, weight, strikeIndex, progress) {
      for (const {action} of entries) action.setEffectiveWeight(0);
      const attack = heroAttacks[strikeIndex] ?? combat;
      if (fallback) apply(fallback, time, attack ? 1 - weight : 1, false);
      if (attack) {
        const localTime = fallback ? progress * attack.clip.duration : time;
        apply(attack, localTime, fallback ? weight : 1, !fallback);
      }
      actor.mixer.update(0);
    },
    rowdy(time, hit, exit, index = 0) {
      for (const {action} of entries) action.setEffectiveWeight(0);
      if (time >= exit) apply(retreat ?? approach ?? borrowed ?? idle ?? reaction ?? combat,
        (time - exit) * (retreat ? 1 : 1.72), 1, Boolean(retreat || approach || borrowed || idle));
      else if (time >= hit && reaction) apply(reaction, time - hit, 1, false);
      else if (time >= hit) apply(idle ?? combat, combat?.clip.duration ?? 0, 1, false);
      else if (time >= hit - 1.15) apply(combat ?? approach ?? idle, time - hit + 1.15, 1, false);
      else if (time >= 3.5 + index * 0.4) apply(approach ?? borrowed ?? idle ?? combat,
        time - 3.5 - index * 0.4, 1, Boolean(approach || borrowed || idle));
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
