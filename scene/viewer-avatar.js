import {
  CapsuleGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3,
} from 'three';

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
  let originalPosition = null;

  function reset() {
    avatar.visible = false;
    if (originalPosition) world.player.position.copy(originalPosition);
    originalPosition = null;
  }

  return function update(delta, active) {
    const xr = world.renderer.xr;
    const session = xr.getSession();
    if (!active || !xr.isPresenting || !session) {
      reset();
      return;
    }
    if (!originalPosition) originalPosition = world.player.position.clone();
    const camera = xr.getCamera();
    camera.getWorldDirection(front);
    front.y = 0;
    if (front.lengthSq() < 0.001) front.set(0, 0, -1);
    front.normalize();
    right.crossVectors(front, up).normalize();
    const left = Array.from(session.inputSources).find(source => source.handedness === 'left' && source.gamepad);
    const axes = left?.gamepad?.axes;
    const x = axes?.[2] ?? axes?.[0] ?? 0;
    const y = axes?.[3] ?? axes?.[1] ?? 0;
    const magnitude = Math.hypot(x, y);
    const step = magnitude > 0.19 ? (Math.min(magnitude, 1) - 0.19) / 0.81 * 1.6 * delta : 0;
    if (step > 0) {
      movement.copy(right).multiplyScalar(x).addScaledVector(front, -y).normalize().multiplyScalar(step);
      world.player.position.x = Math.max(-13, Math.min(13, world.player.position.x + movement.x));
      world.player.position.z = Math.max(-5, Math.min(5, world.player.position.z + movement.z));
    }

    world.player.updateWorldMatrix(true, false);
    camera.getWorldPosition(head);
    if (step > 0) head.add(movement);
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
    const frame = xr.getFrame();
    const space = xr.getReferenceSpace();
    if (!frame || !space) return;
    world.player.getWorldQuaternion(playerRotation);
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
