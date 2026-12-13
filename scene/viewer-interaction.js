import {
  Group, Mesh, MeshBasicMaterial, Quaternion, Ray, RingGeometry, SphereGeometry, Vector3,
} from 'three';

export const hitsToDefeat = 4;

export function registerArcadeHit(state, time) {
  if (state.hits >= hitsToDefeat) return false;
  state.hits += 1;
  state.lastHit = time;
  if (state.hits === hitsToDefeat) state.downAt = time;
  return true;
}

export function propKick(age) {
  if (age < 0 || age >= 0.16) return 0;
  if (age < 0.022) return age / 0.022;
  return (1 - (age - 0.022) / 0.138) ** 2;
}

export function createViewerInteraction(world, root, actors, isPlaying, onShot = () => {}) {
  const xr = world.renderer.xr;
  const gunAnchor = new Group();
  gunAnchor.name = 'Viewer controller prop';
  gunAnchor.visible = false;
  root.add(gunAnchor);

  const targetMarker = new Mesh(new RingGeometry(0.10, 0.127, 20),
    new MeshBasicMaterial({color: 0xffcb83, transparent: true, opacity: 0.9, depthTest: false}));
  targetMarker.visible = false;
  root.add(targetMarker);

  const dot = new SphereGeometry(0.022, 5, 4);
  const red = new MeshBasicMaterial({color: 0xb52232, transparent: true, opacity: 0.95});
  const hitGroup = new Group();
  hitGroup.visible = false;
  root.add(hitGroup);
  const particles = Array.from({length: 9}, (_, index) => {
    const mesh = new Mesh(dot, red);
    hitGroup.add(mesh);
    const angle = index * 2.39996;
    return {mesh, velocity: new Vector3(Math.cos(angle) * 0.65, 0.22 + index * 0.05, Math.sin(angle) * 0.65)};
  });
  const poseRotation = new Quaternion();
  const worldRotation = new Quaternion();
  const view = new Vector3();
  const center = new Vector3();
  const selectionRay = new Ray();
  const hitPoint = new Vector3();
  const cursor = new Vector3();
  let lastHitTime = -Infinity;
  let lastShotTime = -Infinity;
  let currentTime = 0;
  let currentSession;
  let model;
  const states = new Map();

  function stateFor(actor) {
    if (!states.has(actor)) states.set(actor, {hits: 0, lastHit: -Infinity, downAt: Infinity, yaw: 0});
    return states.get(actor);
  }

  function setRay(frame, source, space) {
    const pose = frame.getPose(source.targetRaySpace, space);
    if (!pose) return false;
    world.player.updateWorldMatrix(true, false);
    const matrix = pose.transform.matrix;
    selectionRay.origin.set(matrix[12], matrix[13], matrix[14]).applyMatrix4(world.player.matrixWorld);
    selectionRay.direction.set(-matrix[8], -matrix[9], -matrix[10]).transformDirection(world.player.matrixWorld);
    return true;
  }

  function pick() {
    let selection;
    let nearest = 22;
    for (const actor of actors.values()) {
      if (!actor.object.visible || stateFor(actor).hits >= hitsToDefeat) continue;
      center.copy(actor.object.position);
      center.y += 0.88;
      const distance = cursor.subVectors(center, selectionRay.origin).dot(selectionRay.direction);
      if (distance < 0 || distance >= nearest || selectionRay.distanceSqToPoint(center) > 0.48) continue;
      nearest = distance;
      selection = actor;
    }
    return selection;
  }

  function select(event) {
    const source = event.inputSource;
    const space = xr.getReferenceSpace();
    if (!model || !isPlaying() || !xr.isPresenting || !space || source.handedness !== 'right' ||
        !source.gamepad || !setRay(event.frame, source, space)) return;
    lastShotTime = currentTime;
    const actor = pick();
    if (!actor) {
      onShot(false, false);
      return;
    }
    const state = stateFor(actor);
    if (!registerArcadeHit(state, currentTime)) return;
    onShot(true, state.hits === hitsToDefeat);
    state.yaw = actor.object.rotation.y;
    hitPoint.copy(actor.object.position);
    hitPoint.y += 0.93;
    lastHitTime = currentTime;
  }

  function detach() {
    currentSession?.removeEventListener('select', select);
    currentSession = undefined;
    gunAnchor.visible = targetMarker.visible = hitGroup.visible = false;
  }
  function attach() {
    detach();
    currentSession = xr.getSession();
    currentSession?.addEventListener('select', select);
  }
  xr.addEventListener('sessionstart', attach);
  xr.addEventListener('sessionend', detach);
  if (xr.isPresenting) attach();

  return {
    setProp(object) {
      model?.removeFromParent();
      model = object.clone(true);
      model.visible = true;
      model.rotation.y += Math.PI;
      model.position.set(0.015, -0.015, -0.21);
      model.traverse(mesh => {
        if (mesh.isMesh) mesh.frustumCulled = false;
      });
      gunAnchor.add(model);
    },
    reset() {
      states.clear();
      currentTime = 0;
      lastHitTime = lastShotTime = -Infinity;
      targetMarker.visible = hitGroup.visible = false;
    },
    isDown(actor) { return states.get(actor)?.hits >= hitsToDefeat; },
    down(actor, time) {
      const state = states.get(actor);
      const animated = actor.motion.defeat(time - state.downAt);
      actor.object.rotation.y = state.yaw;
      if (!animated) {
        const t = Math.min(1, Math.max(0, (time - state.downAt) / 0.65));
        actor.object.rotation.x = -Math.PI / 2 * t * t * (3 - 2 * t);
        actor.object.position.y = 0.12 * t;
      }
    },
    react(actor, time) {
      const age = time - (states.get(actor)?.lastHit ?? -Infinity);
      if (age >= 0 && age < 0.25) actor.object.rotation.x -= Math.sin(Math.PI * age / 0.25) * 0.14;
    },
    update(time) {
      currentTime = time;
      gunAnchor.visible = targetMarker.visible = hitGroup.visible = false;
      if (!xr.isPresenting || !model || !root.visible) return;
      if (xr.getSession() !== currentSession) attach();
      const frame = xr.getFrame();
      const space = xr.getReferenceSpace();
      if (!frame || !space || !currentSession) return;
      const source = Array.from(currentSession.inputSources).find(input =>
        input.handedness === 'right' && !input.hand &&
        (input.gripSpace || input.gamepad || input.targetRayMode === 'tracked-pointer'));
      // Tracking the display prop and selecting targets are independent.
      // Some devices report a grip pose before a target-ray pose, or the reverse.
      if (source) {
        const grip = (source.gripSpace && frame.getPose(source.gripSpace, space)) ??
          frame.getPose(source.targetRaySpace, space);
        if (grip) {
          const {position, orientation} = grip.transform;
          world.player.updateWorldMatrix(true, false);
          gunAnchor.position.set(position.x, position.y, position.z).applyMatrix4(world.player.matrixWorld);
          world.player.getWorldQuaternion(worldRotation);
          poseRotation.set(orientation.x, orientation.y, orientation.z, orientation.w);
          gunAnchor.quaternion.copy(worldRotation).multiply(poseRotation);
          const kick = propKick(time - lastShotTime);
          gunAnchor.translateZ(kick * 0.026);
          gunAnchor.rotateX(kick * 0.081);
          gunAnchor.visible = true;
        }
        if (isPlaying() && setRay(frame, source, space)) {
          const hovered = pick();
          if (hovered) {
            targetMarker.position.copy(hovered.object.position);
            targetMarker.position.y += 1.98;
            xr.getCamera().getWorldPosition(view);
            targetMarker.lookAt(view);
            targetMarker.visible = true;
          }
        }
      }
      const age = time - lastHitTime;
      if (age >= 0 && age < 0.42) {
        hitGroup.visible = true;
        hitGroup.position.copy(hitPoint);
        red.opacity = 0.95 * (1 - age / 0.42);
        for (const {mesh, velocity} of particles) {
          mesh.position.copy(velocity).multiplyScalar(age);
          mesh.position.y -= age * age * 2.0;
        }
      }
    },
  };
}
