import {
  Box3, Group, Mesh, MeshBasicMaterial, RingGeometry, SphereGeometry, Vector3,
} from 'three';
import { createControllerTracking, createTriggerGate, isRightTouch, rightTouch } from './controller-input.js';
import { createArcadeShotEffect } from './arcade-shot-effect.js';

export const hitsToDefeat = 12;

export function registerArcadeHit(state, time, amount = 1) {
  if (state.hits >= hitsToDefeat) return false;
  state.hits = Math.min(hitsToDefeat, state.hits + amount);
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
  const tracking = createControllerTracking(world.player);
  const trigger = createTriggerGate();
  const shotEffect = createArcadeShotEffect(root);
  const pulseStart = new Vector3();
  const muzzle = new Vector3(0.015, -0.015, -0.57);
  const pulseEnd = new Vector3();
  const selectionRay = tracking.ray;
  const view = new Vector3();
  const center = new Vector3();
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

  function pick(ray = selectionRay) {
    let selection;
    let nearest = 22;
    for (const actor of actors.values()) {
      if (!actor.object.visible || stateFor(actor).hits >= hitsToDefeat) continue;
      center.copy(actor.object.position);
      center.y += 0.88;
      const distance = cursor.subVectors(center, ray.origin).dot(ray.direction);
      if (distance < 0 || distance >= nearest || ray.distanceSqToPoint(center) > 0.48) continue;
      nearest = distance;
      selection = actor;
    }
    return selection;
  }

  function hitActor(actor, time, amount = 1) {
    const state = stateFor(actor);
    if (!registerArcadeHit(state, time, amount)) return false;
    state.yaw = actor.object.rotation.y;
    return state.hits === hitsToDefeat;
  }

  function fire(ray = selectionRay, desktop = false) {
    lastShotTime = currentTime;
    const actor = pick(ray);
    if (desktop) pulseStart.copy(ray.origin).addScaledVector(ray.direction, 0.55);
    else {
      tracking.placeProp(gunAnchor, 0);
      pulseStart.copy(muzzle).applyQuaternion(gunAnchor.quaternion).add(gunAnchor.position);
    }
    if (!actor) {
      pulseEnd.copy(ray.origin).addScaledVector(ray.direction, 14);
      shotEffect.fire(pulseStart, pulseEnd, currentTime);
      onShot(false, false);
      return;
    }
    const down = hitActor(actor, currentTime);
    hitPoint.copy(actor.object.position);
    hitPoint.y += 0.93;
    shotEffect.fire(pulseStart, hitPoint, currentTime);
    onShot(true, down);
    lastHitTime = currentTime;
  }

  function select(event) {
    const source = event.inputSource;
    const space = xr.getReferenceSpace();
    if (source.gamepad?.buttons?.[0]) return;
    if (!model || !isPlaying() || !xr.isPresenting || !space || !isRightTouch(source) ||
        !tracking.read(event.frame, source, space)) return;
    if (trigger.event(event.timeStamp / 1000)) fire();
  }

  function detach() {
    currentSession?.removeEventListener('select', select);
    currentSession?.removeEventListener('selectstart', select);
    trigger.reset();
    shotEffect.reset();
    currentSession = undefined;
    gunAnchor.visible = targetMarker.visible = hitGroup.visible = false;
  }
  function attach() {
    detach();
    currentSession = xr.getSession();
    currentSession?.addEventListener('select', select);
    currentSession?.addEventListener('selectstart', select);
  }
  xr.addEventListener('sessionstart', attach);
  xr.addEventListener('sessionend', detach);
  if (xr.isPresenting) attach();

  return {
    hitActor,
    revive(actor) { states.delete(actor); },
    shootDesktop(ray) {
      if (!xr.isPresenting && isPlaying() && trigger.event(performance.now() / 1000)) fire(ray, true);
    },
    setProp(object) {
      model?.removeFromParent();
      model = object.clone(true);
      model.visible = true;
      model.rotation.y += Math.PI;
      model.position.set(0.015, -0.015, -0.21);
      model.traverse(mesh => {
        if (mesh.isMesh) mesh.frustumCulled = false;
      });
      const bounds = new Box3().setFromObject(model);
      if (!bounds.isEmpty()) muzzle.set(
        (bounds.min.x + bounds.max.x) * 0.5,
        (bounds.min.y + bounds.max.y) * 0.5,
        bounds.min.z - 0.04,
      );
      gunAnchor.add(model);
    },
    reset() {
      states.clear();
      currentTime = 0;
      lastHitTime = lastShotTime = -Infinity;
      targetMarker.visible = hitGroup.visible = false;
      shotEffect.reset();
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
      shotEffect.update(time, root.visible);
      if (!root.visible) return;
      if (xr.isPresenting && model) updateController(time);
      updateHitParticles(time);
    },
  };

  function updateController(time) {
      if (xr.getSession() !== currentSession) attach();
      const frame = xr.getFrame();
      const space = xr.getReferenceSpace();
      if (!frame || !space || !currentSession) return;
      const source = rightTouch(currentSession);
      if (source && tracking.read(frame, source, space)) {
        tracking.placeProp(gunAnchor, propKick(time - lastShotTime));
        gunAnchor.visible = true;
        if (isPlaying()) {
          if (trigger.poll(source.gamepad?.buttons?.[0], performance.now() / 1000)) fire();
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
      shotEffect.update(time, true);
  }

  function updateHitParticles(time) {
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
  }
}
