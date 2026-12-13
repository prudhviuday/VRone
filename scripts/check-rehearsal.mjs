import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnimationMixer, Bone, Group, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { createRehearsalClips } from '../src/rehearsal.js';

// Load the original GLB's node graph without decoding textures or rendering.
const file = readFileSync(new URL('../Jailer-Rigged.glb', import.meta.url));
const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
const jointIds = new Set(gltf.skins.flatMap(skin => skin.joints));
const nodes = gltf.nodes.map((entry, id) => {
  const node = jointIds.has(id) ? new Bone() : new Group();
  node.name = entry.name ?? '';
  if (entry.matrix) {
    new Matrix4().fromArray(entry.matrix).decompose(node.position, node.quaternion, node.scale);
  } else {
    if (entry.translation) node.position.fromArray(entry.translation);
    if (entry.rotation) node.quaternion.fromArray(entry.rotation);
    if (entry.scale) node.scale.fromArray(entry.scale);
  }
  return node;
});
gltf.nodes.forEach((entry, id) => {
  for (const child of entry.children ?? []) nodes[id].add(nodes[child]);
});
const root = new Group();
for (const id of gltf.scenes[gltf.scene ?? 0].nodes) root.add(nodes[id]);

const bones = [...jointIds].map(id => nodes[id]);
const originalPose = bones.map(bone => bone.quaternion.toArray());
const clips = createRehearsalClips(root);
assert.deepEqual(bones.map(bone => bone.quaternion.toArray()), originalPose);
assert.equal(clips.length, 4);
assert.equal(clips[0].duration, 30);
for (const clip of clips) {
  assert.equal(clip.tracks.length, 6);
  for (const track of clip.tracks) {
    assert(track.validate());
    assert(bones.some(bone => track.name === bone.uuid + '.quaternion'));
  }
}

const mixer = new AnimationMixer(root);
mixer.clipAction(clips[0]).play();
const hand = root.getObjectByName('mixamorig:RightHand');
const shoulder = root.getObjectByName('mixamorig:RightArm');
const point = new Vector3();
const shoulderPoint = new Vector3();
const relativeHandHeight = () => hand.getWorldPosition(point).y - shoulder.getWorldPosition(shoulderPoint).y;
mixer.setTime(0);
assert(relativeHandHeight() < -0.2, 'Right arm rests at the actor’s side');
mixer.setTime(7.3);
assert(relativeHandHeight() > 0.12, 'Right hand rises above the shoulder for the wave');
console.log('Verified four clips on the original Jailer rig, 30-second timing, and visible wave displacement.');

const {
  fightDuration, frameDesktop, heroFight, moveRowdy, skyCue, strikes,
} = await import('../scene/choreography.js');
const [fight] = createRehearsalClips(root, heroFight);
assert.equal(fight.duration, fightDuration);
for (const track of fight.tracks) assert(track.validate());

const fightMixer = new AnimationMixer(root);
fightMixer.clipAction(fight).play();
fightMixer.setTime(16.2);
const pickupHeight = relativeHandHeight();
fightMixer.setTime(skyCue);
assert(relativeHandHeight() > pickupHeight + 0.3, 'Hero raises the hand after the pickup');
fightMixer.stopAllAction();

const actor = new Group();
for (const [index, hit] of strikes.entries()) {
  moveRowdy(actor, index, 0);
  const start = actor.position.clone();
  moveRowdy(actor, index, hit - 0.1);
  assert(actor.position.distanceTo(start) > 2);
  const contact = actor.position.clone();
  moveRowdy(actor, index, hit + 0.42);
  assert(actor.position.distanceTo(contact) > 0.35);
  const reaction = actor.position.clone();
  moveRowdy(actor, index, skyCue + 2.4);
  assert(actor.position.distanceTo(reaction) > 2);
  moveRowdy(actor, index, fightDuration);
  assert.equal(actor.visible, false);
  moveRowdy(actor, index, 0);
  assert(actor.visible && actor.position.equals(start));
}
const camera = new PerspectiveCamera();
const look = new Vector3();
frameDesktop(camera, 0, look);
const establishing = camera.position.clone();
frameDesktop(camera, 9.5, look);
assert(camera.position.distanceTo(establishing) > 4);
console.log('Verified the hero poses, four rowdy reactions and exits, replay, and desktop camera motion.');

const { clipPlayer } = await import('../scene/clip-performer.js');
const { AnimationClip, NumberKeyframeTrack } = await import('three');
const rig = new Group();
const marker = new Group();
marker.name = 'Marker';
rig.add(marker);
const makeClips = (name, markerValue) => new AnimationClip(name, 1, [
  new NumberKeyframeTrack('Marker.position[x]', [0, 1], [markerValue, markerValue]),
]);
const embedded = [
  makeClips('Fighting Idle', 0), makeClips('Sword Attack', 9),
  makeClips('Punch Jab', 1), makeClips('Dodge right', 2),
  makeClips('Kick Breach', 3), makeClips('Attack Ground Pound', 4),
];
for (const fallback of [null, makeClips('Authored stance', 0)]) {
  const motion = clipPlayer({mixer: new AnimationMixer(rig)}, {scene: rig, animations: embedded}, fallback);
  motion.hero(5, 0, -1, 0);
  assert.equal(marker.position.x, 0, 'Between beats, use the stance instead of an attack');
  for (let beat = 0; beat < 4; beat++) {
    motion.hero(7 + 2 * beat, 1, beat, 0.5);
    assert.equal(marker.position.x, beat + 1, 'Each story beat must select its own embedded clip');
  }
  motion.hero(14, 0, -1, 0);
  assert.equal(marker.position.x, 0, 'Return to the stance after the last beat');
  motion.dispose();
}
console.log('Verified four distinct fight clips and a neutral stance between beats.');
