import { AnimationClip, Euler, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three';

// Signed yaw/pitch in degrees, followed by upper- and lower-arm directions
// in studio coordinates (+Y up, +Z toward the viewer).
const idle = [0, 0, 0, [-0.24, -1, 0.11], [-0.19, -1, 0.2], [0.24, -1, 0.11], [0.19, -1, 0.2]];
const lookLeft = [-7, -28, -3, ...idle.slice(3)];
const lookRight = [8, 30, 2, ...idle.slice(3)];
const wave = [-3, 5, -5, [-0.9, -0.15, 0.28], [-0.12, 1, 0.24], ...idle.slice(5)];
const waveOut = [-3, 5, -3, wave[3], [-0.55, 1, 0.24], ...idle.slice(5)];
const present = [9, 18, -4, ...idle.slice(3, 5), [0.68, -0.56, 0.51], [0.85, 0.29, 0.46]];
const presentBoth = [0, 0, -4, [-0.72, -0.62, 0.42], [-0.78, 0.33, 0.57], present[5], present[6]];
const nod = [0, 0, 14, ...idle.slice(3)];
const bow = [0, 0, 18, [-0.22, -1, 0.26], [-0.13, -1, 0.3], [0.22, -1, 0.26], [0.13, -1, 0.3], 32];

const waveBeats = [[0, idle], [0.9, wave], [1.3, waveOut], [1.7, wave], [2.1, waveOut], [2.5, wave], [3.5, idle]];
const bowBeats = [[0, idle], [0.65, nod], [1.55, bow], [2.25, bow], [3.65, idle], [4.2, idle]];
const presentationBeats = [[0, idle], [1.25, present], [2.8, present], [4.2, presentBoth], [6, idle]];
const performance = [
  [0, idle], [1.5, lookLeft], [3, lookLeft], [4.5, lookRight], [5.7, idle],
  ...waveBeats.map(([time, pose]) => [time + 6, pose]),
  [10.3, nod], [11.4, idle],
  ...presentationBeats.map(([time, pose]) => [time + 12, pose]),
  [19.3, lookRight], [20.4, lookLeft], [21.6, idle],
  ...bowBeats.map(([time, pose]) => [time + 22, pose]),
  [27.2, nod], [28.4, idle], [30, idle],
];

export function createRehearsalClips(root, authoredClip) {
  const bones = new Map();
  root.traverse(node => {
    if (node.isBone) bones.set(node.name.replace(/^mixamorig[\s_:]*/i, ''), node);
  });
  const names = ['Spine', 'Head', 'RightArm', 'RightForeArm', 'LeftArm', 'LeftForeArm'];
  const animated = names.map(name => bones.get(name));
  if (animated.some(bone => !bone) || !bones.has('RightHand') || !bones.has('LeftHand')) {
    return [];
  }

  const rest = new Map(animated.map(bone => [bone, bone.quaternion.clone()]));
  const parentRotation = new Quaternion();
  const target = new Vector3();
  const originalDirection = new Vector3();
  const rotation = new Quaternion();
  const euler = new Euler(0, 0, 0, 'YXZ');
  const radians = Math.PI / 180;

  function aim(bone, child, direction) {
    // Each limb's bind axis comes from the actual GLB. Convert the desired
    // direction into the posed parent's coordinate system before rotating.
    bone.parent.getWorldQuaternion(parentRotation).invert();
    target.fromArray(direction).normalize().applyQuaternion(parentRotation);
    originalDirection.copy(child.position).normalize().applyQuaternion(rest.get(bone));
    rotation.setFromUnitVectors(originalDirection, target);
    bone.quaternion.copy(rest.get(bone)).premultiply(rotation);
  }

  function solve(pose) {
    const [yaw, headYaw, headPitch, rightArm, rightForearm, leftArm, leftForearm, spinePitch = 0] = pose;
    const [spine, head, rightUpper, rightLower, leftUpper, leftLower] = animated;
    rotation.setFromEuler(euler.set(spinePitch * radians, yaw * radians, 0));
    spine.quaternion.copy(rest.get(spine)).multiply(rotation);
    rotation.setFromEuler(euler.set(headPitch * radians, headYaw * radians, 0));
    head.quaternion.copy(rest.get(head)).multiply(rotation);
    aim(rightUpper, rightLower, rightArm);
    aim(rightLower, bones.get('RightHand'), rightForearm);
    aim(leftUpper, leftLower, leftArm);
    aim(leftLower, bones.get('LeftHand'), leftForearm);
    return animated.map(bone => bone.quaternion.clone());
  }

  function clip(name, beats) {
    const keys = beats.map(([time, pose]) => [time, solve(pose)]);
    const times = [0];
    const values = keys[0][1].map(quaternion => quaternion.toArray());
    const sample = new Quaternion();
    for (let index = 1; index < keys.length; index++) {
      const [from, start] = keys[index - 1];
      const [to, end] = keys[index];
      const count = Math.ceil((to - from) * 12);
      for (let step = 1; step <= count; step++) {
        const fraction = step / count;
        const smooth = fraction * fraction * (3 - 2 * fraction);
        times.push(from + (to - from) * fraction);
        animated.forEach((_, joint) => {
          sample.copy(start[joint]).slerp(end[joint], smooth);
          values[joint].push(...sample.toArray());
        });
      }
    }
    const tracks = animated.map((bone, index) =>
      new QuaternionKeyframeTrack(bone.uuid + '.quaternion', times, values[index]));
    return new AnimationClip(name, beats.at(-1)[0], tracks);
  }

  try {
    if (authoredClip) return [clip(...authoredClip)];
    return [
      clip('Stage rehearsal · 30 s', performance),
      clip('Wave', waveBeats),
      clip('Present the set', presentationBeats),
      clip('Take a bow', bowBeats),
    ];
  } finally {
    for (const [bone, quaternion] of rest) bone.quaternion.copy(quaternion);
    root.updateMatrixWorld(true);
  }
}
