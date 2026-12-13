import { Quaternion, Vector3 } from 'three';

export function createExitPanelDock(world, panel) {
  if (!panel?.isObject3D) return () => {};
  const original = {
    position: panel.position.clone(),
    rotation: panel.quaternion.clone(),
    scale: panel.scale.clone(),
  };
  const tracked = new Vector3();
  const eye = new Vector3();
  const placement = new Vector3();
  const offset = new Vector3(0.98, -0.27, -1.57);
  const heading = new Quaternion();
  const controls = ['studio-panel-copy', 'play-button', 'next-button', 'reset-button'];
  let compact = false;

  return function update(inWarehouse) {
    const xr = world.renderer.xr;
    const docked = inWarehouse && xr.isPresenting;
    panel.visible = !inWarehouse || docked;
    if (compact !== docked) {
      compact = docked;
      for (const id of controls) panel.requireElementById?.(id)?.setProperties({display: compact ? 'none' : 'flex'});
      panel.requireElementById?.('warehouse-panel-copy')?.setProperties({display: compact ? 'flex' : 'none'});
      if (compact) panel.scale.copy(original.scale).multiplyScalar(0.82);
      else {
        panel.position.copy(original.position);
        panel.quaternion.copy(original.rotation);
        panel.scale.copy(original.scale);
      }
    }
    if (!docked) return;

    const frame = xr.getFrame();
    const space = xr.getReferenceSpace();
    const pose = frame && space ? frame.getViewerPose(space) : null;
    if (pose) {
      const {x, y, z} = pose.transform.position;
      eye.copy(world.player.localToWorld(tracked.set(x, y, z)));
    } else {
      xr.getCamera().getWorldPosition(eye);
    }
    world.player.getWorldQuaternion(heading);
    placement.copy(offset).applyQuaternion(heading).add(eye);
    if (panel.parent) panel.parent.worldToLocal(placement);
    panel.position.copy(placement);
    panel.lookAt(eye);
  };
}
