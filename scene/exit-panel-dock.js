export function createExitPanelDock(world, panel) {
  if (!panel?.isObject3D) return () => {};
  const original = {
    position: panel.position.clone(),
    rotation: panel.quaternion.clone(),
    scale: panel.scale.clone(),
  };
  const controls = ['studio-panel-copy', 'play-button', 'next-button', 'reset-button'];
  let compact = false;

  return function update(inWarehouse) {
    const docked = inWarehouse && world.renderer.xr.isPresenting;
    const visible = !inWarehouse || docked;
    if (panel.visible !== visible) panel.visible = visible;
    if (compact === docked) return;

    compact = docked;
    for (const id of controls) panel.requireElementById?.(id)?.setProperties({display: compact ? 'none' : 'flex'});
    panel.requireElementById?.('warehouse-panel-copy')?.setProperties({display: compact ? 'flex' : 'none'});
    for (const id of ['warehouse-restart', 'warehouse-sound']) {
      panel.requireElementById?.(id)?.setProperties({display: compact ? 'flex' : 'none'});
    }
    if (compact) {
      // Use a fixed point on the right of the warehouse entrance.
      panel.position.set(1.65, 1.34, -2.20);
      panel.rotation.set(0, -0.48, 0);
      panel.scale.copy(original.scale).multiplyScalar(0.82);
    } else {
      panel.position.copy(original.position);
      panel.quaternion.copy(original.rotation);
      panel.scale.copy(original.scale);
    }
  };
}
