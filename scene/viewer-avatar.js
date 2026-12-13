import {
  CapsuleGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3,
} from 'three';

import { keepInWarehouse } from './warehouse-survival.js';

const yawAxis = new Vector3(0, 1, 0);
const snapRadians = Math.PI / 6;

export function snapAroundHead(player, trackedHead, turn, pivot, rotation) {
  pivot.copy(trackedHead).multiply(player.scale).applyQuaternion(player.quaternion);
  player.position.add(pivot);
  rotation.setFromAxisAngle(yawAxis, turn);
  player.quaternion.premultiply(rotation);
  pivot.copy(trackedHead).multiply(player.scale).applyQuaternion(player.quaternion);
  player.position.sub(pivot);
}

export function createViewerAvatar(world) {
  const avatar = new Group();
  avatar.name = 'Local VR viewer avatar';
  world.getPersistentRoot().add(avatar);
  avatar.visible = false;
  const suit = new MeshStandardMaterial({color: 0x293d54, roughness: 0.88});
  const bootsMaterial = new MeshStandardMaterial({color: 0x151b26, roughness: 0.75});
  const handMaterial = new MeshStandardMaterial({color: 0xab784f, roughness: 0.82});
  const body = new Mesh(new CapsuleGeometry(0.18, 0.38, 4, 8), suit);
  const boots = [-1, 1].map(side => {
    const boot = new Mesh(new CapsuleGeometry(0.09, 0.15, 3, 7), bootsMaterial);
    boot.rotation.x = Math.PI / 2;
    boot.userData.side = side;
    avatar.add(boot);
    return boot;
  });
  const hands = Object.fromEntries(['left', 'right'].map(side => {
    const hand = new Mesh(new CapsuleGeometry(0.042, 0.10, 4, 8), handMaterial);
    hand.visible = false;
    avatar.add(hand);
    return [side, hand];
  }));
  avatar.add(body);

  const up = new Vector3(0, 1, 0);
  const front = new Vector3();
  const right = new Vector3();
  const head = new Vector3();
  const movement = new Vector3();
  const playerRotation = new Quaternion();
  const origin = new Vector3();
  const trackedHead = new Vector3();
  const turnPivot = new Vector3();
  const turnRotation = new Quaternion();
  const headRotation = new Quaternion();
  const boundary = new Vector3();
  const parentRotation = new Quaternion();
  let originalTransform = null;
  let turnLatched = false;

  function reset() {
    avatar.visible = false;
    if (originalTransform) {
      world.player.position.copy(originalTransform.position);
      world.player.quaternion.copy(originalTransform.quaternion);
    }
    originalTransform = null;
    turnLatched = false;
  }

  return function update(delta, active) {
    const xr = world.renderer.xr;
    const session = xr.getSession();
    if (!active || !xr.isPresenting || !session) {
      reset();
      return;
    }
    const frame = xr.getFrame();
    const space = xr.getReferenceSpace();
    const viewerPose = frame && space ? frame.getViewerPose(space) : null;
    if (!viewerPose) return;
    if (!originalTransform) {
      originalTransform = {position: world.player.position.clone(), quaternion: world.player.quaternion.clone()};
    }

    let walkAxes;
    let turnAxes;
    for (const input of session.inputSources) {
      if (!input.gamepad) continue;
      if (input.handedness === 'left') walkAxes = input.gamepad.axes;
      if (input.handedness === 'right') turnAxes = input.gamepad.axes;
    }
    const turnX = turnAxes?.[2] ?? turnAxes?.[0] ?? 0;
    const { position, orientation } = viewerPose.transform;
    trackedHead.set(position.x, position.y, position.z);
    if (Math.abs(turnX) < 0.32) turnLatched = false;
    if (!turnLatched && Math.abs(turnX) > 0.66) {
      snapAroundHead(world.player, trackedHead, -Math.sign(turnX) * snapRadians, turnPivot, turnRotation);
      turnLatched = true;
    }
    world.player.getWorldQuaternion(playerRotation);
    headRotation.set(orientation.x, orientation.y, orientation.z, orientation.w).premultiply(playerRotation);
    front.set(0, 0, -1).applyQuaternion(headRotation);
    front.y = 0;
    if (front.lengthSq() < 0.001) front.set(0, 0, -1);
    front.normalize();
    right.crossVectors(front, up).normalize();
    const x = walkAxes?.[2] ?? walkAxes?.[0] ?? 0;
    const y = walkAxes?.[3] ?? walkAxes?.[1] ?? 0;
    const magnitude = Math.hypot(x, y);
    const step = magnitude > 0.19 ? (Math.min(magnitude, 1) - 0.19) / 0.81 * 1.6 * delta : 0;
    if (step > 0) {
      movement.copy(right).multiplyScalar(x).addScaledVector(front, -y).normalize().multiplyScalar(step);
      if (world.player.parent) {
        world.player.parent.getWorldQuaternion(parentRotation).invert();
        movement.applyQuaternion(parentRotation);
      }
      world.player.position.add(movement);
    }

    world.player.updateWorldMatrix(true, false);
    head.copy(trackedHead).applyMatrix4(world.player.matrixWorld);
    boundary.copy(head);
    keepInWarehouse(boundary);
    if (head.x !== boundary.x || head.z !== boundary.z) {
      movement.set(boundary.x - head.x, 0, boundary.z - head.z);
      if (world.player.parent) {
        world.player.parent.getWorldQuaternion(parentRotation).invert();
        movement.applyQuaternion(parentRotation);
      }
      world.player.position.add(movement);
      world.player.updateWorldMatrix(true, false);
      head.copy(boundary);
    }
    avatar.visible = true;
    body.position.copy(head).addScaledVector(front, -0.07);
    body.position.y = Math.max(0.39, head.y - 0.77);
    body.rotation.y = Math.atan2(-front.x, -front.z);
    for (const boot of boots) {
      boot.position.copy(head).addScaledVector(right, 0.14 * boot.userData.side).addScaledVector(front, 0.08);
      boot.position.y = 0.09;
      boot.rotation.y = body.rotation.y;
    }

    hands.left.visible = hands.right.visible = false;

    for (const input of session.inputSources) {
      const hand = hands[input.handedness];
      if (!hand || !input.gripSpace) continue;
      const pose = frame.getPose(input.gripSpace, space);
      if (!pose) continue;
      const { position, orientation } = pose.transform;
      hand.position.copy(origin.set(position.x, position.y, position.z).applyMatrix4(world.player.matrixWorld));
      hand.quaternion.set(orientation.x, orientation.y, orientation.z, orientation.w).premultiply(playerRotation);
      hand.visible = true;
    }
  };
}
