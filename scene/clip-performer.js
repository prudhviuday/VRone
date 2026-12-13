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
  const defeat = select(/^Death|knockout|knock.?down|collapse/i);
  const reaction = select(/react|hit|stagger|dizzy|fall|dodge|tumble/i);
  const combat = select(/fighting .*jab|punch|melee hook/i) ?? select(/kick/i) ??
    select(/attack|combat|block|strike|push/i) ??
    actions.find(action => ![idle, approach, retreat, reaction].includes(action)) ??
    actions[0];
  const heroBeats = [
    select(/^Punch Jab$/i),
    select(/^Dodge right$/i),
    select(/^Kick Breach$/i),
    select(/^Attack Ground Pound$/i),
  ];
  const gameAttacks = actions.filter(({clip}) =>
    /jab|punch|melee hook|kick|ground pound|elbow|uppercut/i.test(clip.name));
  const heroRest = idle ?? select(/defend|guard|stance/i);
  const rowdyGuard = select(/^Defend$/i) ?? idle;
  const fallback = fallbackClip ? {clip: fallbackClip} : null;
  const entries = [...actions, ...[fallback, borrowed].filter(Boolean)];

  let playing = [];
  let next = [];

  function beginPose() {
    next.length = 0;
  }

  function apply(entry, time, weight, loop) {
    if (!entry || weight <= 0) return;
    const {clip} = entry;
    if (!entry.action) {
      entry.action = actor.mixer.clipAction(clip).setLoop(LoopOnce, 1);
      entry.action.clampWhenFinished = true;
    }
    const action = entry.action;
    if (!action.isScheduled()) action.play();
    action.paused = true;
    action.setEffectiveWeight(weight);
    const end = Math.max(0, clip.duration - 0.0001);
    action.time = loop ? (Math.max(0, time) % clip.duration) : Math.max(0, Math.min(time, end));
    next.push(action);
  }

  function finishPose() {
    for (const action of playing) {
      if (!next.includes(action)) action.stop();
    }
    actor.mixer.update(0);
    const previous = playing;
    playing = next;
    next = previous;
  }
  return {
    count: actions.length,
    clips: actions.map(({clip}, index) => ({index, name: clip.name || 'Clip ' + (index + 1)})),
    hasWalk: Boolean(approach || borrowed),
    preview(index, time) {
      beginPose();
      apply(actions[index], time, 1, true);
      finishPose();
    },
    dialogue(time, speaking) {
      beginPose();
      const pose = idle ?? fallback ?? combat;
      apply(pose, pose === fallback ? 0 : time * (speaking ? 1 : 0.65), 1, pose !== fallback && !!idle);
      finishPose();
    },
    hero(time, weight, strikeIndex, progress) {
      beginPose();
      const beat = heroBeats[strikeIndex];
      const base = fallback ?? heroRest;
      if (base) apply(base, time, beat ? 1 - weight : 1, !fallback);
      if (beat) apply(beat, progress * beat.clip.duration, base ? weight : 1, false);
      finishPose();
    },
    rowdy(time, hit, exit, index = 0) {
      beginPose();
      if (time >= exit) apply(retreat ?? approach ?? borrowed ?? idle ?? reaction ?? combat,
        (time - exit) * (retreat ? 1 : 1.72), 1, Boolean(retreat || approach || borrowed || idle));
      else if (time >= hit && reaction) apply(reaction, time - hit, 1, false);
      else if (time >= hit) apply(rowdyGuard ?? combat, time - hit, 1, Boolean(rowdyGuard));
      else if (time >= hit - 1.05) apply(index === 0 ? (rowdyGuard ?? combat) : (combat ?? rowdyGuard),
        time - hit + 1.05, 1, false);
      else if (time >= 3.5 + index * 0.4) apply(approach ?? borrowed ?? idle ?? combat,
        time - 3.5 - index * 0.4, 1, Boolean(approach || borrowed || idle));
      else apply(idle ?? combat, time, 1, idle !== undefined);
      finishPose();
    },
    game(kind, time, index) {
      beginPose();
      const run = retreat ?? approach ?? borrowed;
      const rest = idle ?? fallback ?? combat;
      const attack = gameAttacks.length ? gameAttacks[index % gameAttacks.length] : combat;
      if (kind === 'attack') {
        const entry = attack ?? rest;
        apply(entry, Math.min(1, time / 0.68) * (entry?.clip.duration ?? 0), 1, false);
      } else {
        const entry = kind === 'run' ? run ?? rest : rest;
        apply(entry, entry === fallback ? 0 : time + index * 0.15, 1, entry !== fallback);
      }
      finishPose();
    },
    defeat(time) {
      if (!defeat) return false;
      beginPose();
      apply(defeat, time, 1, false);
      finishPose();
      return true;
    },
    dispose() {
      for (const {clip, action} of entries) {
        if (!action) continue;
        action.stop();
        actor.mixer.uncacheClip(clip);
      }
    },
  };
}
