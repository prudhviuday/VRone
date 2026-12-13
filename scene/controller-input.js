import { Matrix4, Quaternion, Ray, Vector3 } from 'three';

export function isRightTouch(source) {
  return source?.handedness === 'right' && !source.hand &&
    Boolean(source.gamepad || source.gripSpace || source.targetRayMode === 'tracked-pointer');
}

export function rightTouch(session) {
  return Array.from(session?.inputSources ?? []).find(isRightTouch);
}

export function createControllerTracking(player) {
  const ray = new Ray();
  const posePoint = new Vector3();
  const propPoint = new Vector3();
  const levelDirection = new Vector3();
  const playerRotation = new Quaternion();
  const poseRotation = new Quaternion();
  const facing = new Matrix4();
  const worldUp = new Vector3(0, 1, 0);
  const localRight = new Vector3();
  let hasRay = false;

  function read(frame, source, space) {
    const target = source.targetRaySpace && frame.getPose(source.targetRaySpace, space);
    const grip = source.gripSpace && frame.getPose(source.gripSpace, space);
    const pose = target ?? grip;
    hasRay = Boolean(pose);
    if (!pose) return false;
    player.updateWorldMatrix(true, false);
    player.getWorldQuaternion(playerRotation);
    const {position, orientation} = pose.transform;
    ray.origin.copy(posePoint.set(position.x, position.y, position.z).applyMatrix4(player.matrixWorld));
    poseRotation.set(orientation.x, orientation.y, orientation.z, orientation.w).premultiply(playerRotation);
    ray.direction.set(0, 0, -1).applyQuaternion(poseRotation).normalize();
    const anchor = (grip ?? pose).transform.position;
    propPoint.set(anchor.x, anchor.y, anchor.z).applyMatrix4(player.matrixWorld);
    return true;
  }

  return {
    ray,
    read,
    placeProp(anchor, kick) {
      if (!hasRay) return;
      // Asset presentation follows the horizontal arcade pointer, with a small
      // range of vertical motion. It does not inherit grip pitch or wrist roll.
      levelDirection.copy(ray.direction);
      levelDirection.y = Math.max(-0.28, Math.min(0.16, levelDirection.y));
      if (Math.hypot(levelDirection.x, levelDirection.z) < 0.15) {
        levelDirection.set(0, 0, -1).applyQuaternion(playerRotation);
      }
      levelDirection.normalize();
      localRight.crossVectors(levelDirection, worldUp).normalize();
      anchor.position.copy(propPoint).addScaledVector(levelDirection, -kick * 0.026);
      facing.lookAt(anchor.position, posePoint.copy(anchor.position).add(levelDirection), worldUp);
      anchor.quaternion.setFromRotationMatrix(facing);
      anchor.rotateX(kick * 0.08);
    },
  };
}

export function createTriggerGate() {
  let wasPressed = false;
  let last = -Infinity;
  function take(time) {
    if (time - last < 0.12) return false;
    last = time;
    return true;
  }
  return {
    poll(button, time) {
      const isPressed = Boolean(button?.pressed || (button?.value ?? 0) > 0.55);
      const fire = isPressed && !wasPressed && take(time);
      wasPressed = isPressed;
      return fire;
    },
    event(time) { return take(time); },
    reset() { wasPressed = false; last = -Infinity; },
  };
}
