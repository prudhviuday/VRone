import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AnimationMixer, Bone, Group, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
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
  const poseMixer = new AnimationMixer(rig);
  const motion = clipPlayer({mixer: poseMixer}, {scene: rig, animations: embedded}, fallback);
  motion.hero(5, 0, -1, 0);
  assert.equal(marker.position.x, 0, 'Between beats, use the stance instead of an attack');
  for (let beat = 0; beat < 4; beat++) {
    motion.hero(7 + 2 * beat, 1, beat, 0.5);
    assert.equal(marker.position.x, beat + 1, 'Each story beat must select its own embedded clip');
    assert.equal(poseMixer.stats.actions.inUse, 1, 'Only the selected clip is active at full weight');
  }
  motion.hero(14, 0, -1, 0);
  assert.equal(marker.position.x, 0, 'Return to the stance after the last beat');
  assert(poseMixer.stats.actions.inUse <= 1, 'Unselected actions are inactive in the neutral pose');
  motion.dispose();
  assert.equal(poseMixer.stats.actions.inUse, 0);
}
console.log('Verified four distinct fight clips and a neutral stance between beats.');

const { createViewerAvatar } = await import('../scene/viewer-avatar.js');
const xrPlayer = new Group();
const xrRoot = new Group();
xrRoot.add(xrPlayer);
const leftAxes = [0, 0, 0, -1];
const rightAxes = [0, 0, 0, 0];
const trackedHead = new Vector3(0.37, 1.62, -0.19);
const fakeSession = {inputSources: [
  {handedness: 'left', gamepad: {axes: leftAxes}},
  {handedness: 'right', gamepad: {axes: rightAxes}},
]};
const fakeSpace = {};
const fakeFrame = {getViewerPose: () => ({
  transform: {position: trackedHead, orientation: {x: 0, y: 0, z: 0, w: 1}},
})};
const xr = {
  isPresenting: true,
  getSession: () => fakeSession,
  getFrame: () => fakeFrame,
  getReferenceSpace: () => fakeSpace,
};
const moveViewer = createViewerAvatar({
  player: xrPlayer, renderer: {xr}, getPersistentRoot: () => xrRoot,
});
for (let frame = 0; frame < 60; frame++) moveViewer(0.1, true);
assert(xrPlayer.position.z < -9, 'Left stick can reach the fight beyond the former boundary');
leftAxes[3] = 0;
const headAtTurn = xrPlayer.localToWorld(trackedHead.clone());
rightAxes[2] = 0.9;
moveViewer(0.1, true);
const facing = new Vector3(0, 0, -1).applyQuaternion(xrPlayer.quaternion);
assert(Math.abs(facing.x - 0.5) < 1e-6, 'Right stick turns the viewpoint 30 degrees to the right');
assert(xrPlayer.localToWorld(trackedHead.clone()).distanceTo(headAtTurn) < 1e-6, 'Snap turn keeps headset position stationary');
const firstTurn = xrPlayer.quaternion.clone();
moveViewer(0.1, true);
assert(xrPlayer.quaternion.equals(firstTurn), 'Holding the stick does not repeat the snap turn');
rightAxes[2] = 0;
moveViewer(0.1, true);
rightAxes[2] = -0.9;
moveViewer(0.1, true);
assert(Math.abs(xrPlayer.quaternion.w - 1) < 1e-6, 'Releasing the stick allows an opposite turn');
xr.isPresenting = false;
moveViewer(0, false);
assert(xrPlayer.position.lengthSq() === 0, 'Leaving XR restores the original origin');
console.log('Verified open XR movement, right-stick snap turn, headset pivot and reset.');

const { createViewerInteraction, propKick } = await import('../scene/viewer-interaction.js');
const interactiveRoot = new Group();
const interactivePlayer = new Group();
const rightSource = {handedness: 'right', gamepad: {}, targetRaySpace: {}};
const leftSource = {handedness: 'left', gamepad: {}, targetRaySpace: {}};
const closeActor = {object: new Group(), motion: {defeat: () => false}};
const farActor = {object: new Group(), motion: {defeat: () => false}};
closeActor.object.position.z = -4;
farActor.object.position.z = -7;
const activeActors = new Map([['near', closeActor], ['far', farActor]]);
const listeners = new Map();
const testSession = {
  inputSources: [rightSource, leftSource],
  addEventListener: (name, callback) => listeners.set(name, callback),
  removeEventListener: name => listeners.delete(name),
};
const testFrame = {getPose: () => ({
  transform: {
    matrix: new Matrix4().makeTranslation(0, 0.88, 0).toArray(),
    position: {x: 0, y: 0.88, z: 0},
    orientation: {x: 0, y: 0, z: 0, w: 1},
  },
})};
const testXR = {
  isPresenting: true,
  getSession: () => testSession,
  getReferenceSpace: () => ({}),
  getFrame: () => testFrame,
  getCamera: () => interactivePlayer,
  addEventListener() {},
};
const shotCues = [];
const interactive = createViewerInteraction({
  renderer: {xr: testXR}, player: interactivePlayer,
}, interactiveRoot, activeActors, () => true, (...cue) => shotCues.push(cue));
interactive.setProp(new Group());
let eventTime = 0;
const select = inputSource => {
  eventTime += 210;
  listeners.get('select')({type: 'select', timeStamp: eventTime, inputSource, frame: testFrame});
};
for (let hit = 0; hit < 4; hit++) select(leftSource);
assert(!interactive.isDown(closeActor), 'Left trigger leaves arcade state unchanged');
assert.equal(shotCues.length, 0);
for (let hit = 0; hit < 11; hit++) select(rightSource);
assert(!interactive.isDown(closeActor), 'Eleven hits leave the actor standing');
select(rightSource);
assert(interactive.isDown(closeActor), 'The twelfth hit knocks down the nearest actor');
assert(!interactive.isDown(farActor), 'The actor behind the hit stays active');
assert.deepEqual(shotCues, [...Array.from({length: 11}, () => [true, false]), [true, true]]);
interactive.down(closeActor, 2);
assert.equal(closeActor.object.rotation.x, -Math.PI / 2);
interactive.down(closeActor, 12);
assert.equal(closeActor.object.rotation.x, -Math.PI / 2, 'The down pose persists through the scene');
interactive.reset();
assert(!interactive.isDown(closeActor), 'Replay resets the arcade hit count');
activeActors.clear();
select(rightSource);
assert.deepEqual(shotCues.at(-1), [false, false], 'A missed shot still produces a report');
assert.equal(propKick(-0.01), 0);
assert(Math.abs(propKick(0.022) - 1) < 1e-9);
assert(propKick(0.08) < propKick(0.04));
assert.equal(propKick(0.16), 0);
console.log('Verified shot audio events, a quick returning prop kick, knockdowns and replay reset.');

const sourceGrip = {};
rightSource.gripSpace = sourceGrip;
const normalPose = testFrame.getPose;
const gunAnchor = interactiveRoot.getObjectByName('Viewer controller prop');
testFrame.getPose = space => space === sourceGrip ? normalPose() : null;
interactive.update(2);
assert(gunAnchor.visible, 'M416 renders when the right grip is tracked and the ray is not');
testFrame.getPose = space => space === rightSource.targetRaySpace ? normalPose() : null;
interactive.update(3);
assert(gunAnchor.visible, 'M416 falls back to the right controller ray when grip tracking is absent');
testSession.inputSources = [leftSource];
interactive.update(4);
assert(!gunAnchor.visible, 'The prop is not attached to the left controller');

const { createExitPanelDock } = await import('../scene/exit-panel-dock.js');
const exitPanel = new Group();
exitPanel.position.set(1.05, 1.55, -2.6);
exitPanel.scale.setScalar(0.42);
const panelControls = new Map();
exitPanel.requireElementById = id => ({setProperties: props => panelControls.set(id, props.display)});
const originalPanelPosition = exitPanel.position.clone();
interactiveRoot.add(exitPanel, interactivePlayer);
const dock = createExitPanelDock({renderer: {xr: testXR}, player: interactivePlayer}, exitPanel);
testFrame.getViewerPose = () => ({transform: {position: {x: 0.2, y: 1.6, z: -0.15}}});
dock(true);
assert(exitPanel.visible && exitPanel.position.x > 1.1 && exitPanel.position.z < -1.6);
assert.equal(panelControls.get('play-button'), 'none');
assert(!panelControls.has('exit-button'), 'The existing Exit VR control remains managed by IWSDK');
const anchoredPosition = exitPanel.getWorldPosition(new Vector3());
const anchoredRotation = exitPanel.quaternion.clone();
interactivePlayer.position.set(2, 0, -4);
interactivePlayer.rotation.y = Math.PI / 2;
dock(true);
assert(exitPanel.getWorldPosition(new Vector3()).equals(anchoredPosition), 'Moving or turning in VR leaves the board anchored');
assert(exitPanel.quaternion.equals(anchoredRotation), 'The board does not turn to face the viewer');
testXR.isPresenting = false;
dock(true);
assert(!exitPanel.visible && exitPanel.position.equals(originalPanelPosition));
dock(false);
assert(exitPanel.visible && panelControls.get('play-button') === 'flex');
console.log('Verified right-hand M416 visibility and the restored right-side Exit VR panel.');

const { createControllerTracking, createTriggerGate } = await import('../scene/controller-input.js');
const gate = createTriggerGate();
assert(gate.poll({value: 0.9}, 1), 'The right primary trigger fires on the first press');
assert(!gate.event(1.02), 'The native event and button press count as one shot');
assert(!gate.poll({pressed: true}, 1.08), 'Holding the trigger respects the shot interval');
assert(gate.poll({pressed: true}, 1.4), 'Holding the trigger repeats after the shot interval');
assert(!gate.poll({value: 0}, 1.5));
assert(gate.poll({value: 0.85}, 1.67), 'Releasing and pressing fires again');

const aiming = createControllerTracking(new Group());
const pitched = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 3);
const tiltedFrame = {getPose: () => ({transform: {
  position: {x: 0.1, y: 1.3, z: 0}, orientation: pitched,
}})};
assert(aiming.read(tiltedFrame, rightSource, {}));
const visual = new Group();
aiming.placeProp(visual, 0);
const forward = new Vector3(0, 0, -1).applyQuaternion(visual.quaternion);
assert(forward.y < 0.32 && forward.z < -0.85, 'A high grip angle does not point the displayed prop at the ceiling');
assert(panelControls.get('warehouse-panel-copy') === 'none', 'The warehouse card is hidden again after VR');
console.log('Verified right-trigger automatic repeat, native-event deduplication and level prop presentation.');

const { textureDimensions } = await import('../scene/texture-budget.js');
assert.equal(textureDimensions(1024, 512, 1536), null);
assert.deepEqual(textureDimensions(4096, 2048, 1536), [1536, 768]);
assert.deepEqual(textureDimensions(1024, 4096, 2048), [512, 2048]);
console.log('Verified aspect-preserving texture caps and inactive animation clips.');

const {
  createWarehouseSurvival, heroSpeed, rowdySpeed, livesPerRowdy, respawnDelay, keepInWarehouse,
} = await import('../scene/warehouse-survival.js');
assert.equal(heroSpeed / rowdySpeed, 1.2);
assert.equal(keepInWarehouse({x: 900, z: -900}).z, -22);
const fighter = () => ({object: new Group(), motion: {game() {}, defeat() { return true; }}});
const gameHero = fighter();
const gameEnemy = fighter();
const defeated = new Set();
const gameInteraction = {
  reset() { defeated.clear(); },
  revive(actor) { defeated.delete(actor); },
  isDown(actor) { return defeated.has(actor); },
  react() {}, down() {}, hitActor() {},
};
const standings = new Map();
const game = createWarehouseSurvival(new Map([['rowdy1', gameEnemy]]), gameInteraction, {meleeHit() {}}, {
  getItem: key => standings.get(key),
  setItem: (key, value) => standings.set(key, value),
});
game.reset(gameHero);
assert.equal(game.summary.lives, livesPerRowdy);
defeated.add(gameEnemy);
game.update(0.1, gameHero);
assert.equal(game.summary.lives, livesPerRowdy - 1);
assert.equal(game.summary.kills, 1);
assert.equal(game.summary.score, 100);
game.update(respawnDelay - 0.1, gameHero);
assert(defeated.has(gameEnemy));
game.update(0.2, gameHero);
assert(!defeated.has(gameEnemy));
for (let hit = 0; hit < livesPerRowdy - 1; hit++) {
  defeated.add(gameEnemy);
  game.update(0.1, gameHero);
  if (game.summary.lives > 0) game.update(respawnDelay + 0.1, gameHero);
}
assert.equal(game.summary.lives, 0);
assert.equal(game.summary.kills, livesPerRowdy);
game.update(4.1, gameHero);
assert.equal(game.summary.wave, 2);
assert.equal(game.summary.lives, livesPerRowdy);
gameEnemy.object.position.copy(gameHero.object.position);
game.update(1.1, gameHero);
gameEnemy.object.position.copy(gameHero.object.position);
game.update(0.3, gameHero);
assert(game.summary.health < 100, 'A nearby rowdy attack damages the hero');
const bestScore = game.summary.best;
game.reset(gameHero);
assert.equal(game.summary.health, 100);
assert.equal(game.summary.score, 0);
assert.equal(game.summary.best, bestScore);
console.log('Verified five lives, respawn cooldown, waves, health, score and restart.');
