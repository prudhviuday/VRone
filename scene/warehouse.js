import {
  Box3, Vector3, LoadingManager, Color, DirectionalLight, DoubleSide, FogExp2, Group, HemisphereLight,
  PointLight,
} from 'three';

import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const assetRoot = 'https://raw.githubusercontent.com/prudhviuday/VRone/14d118133760d774886e1b80ba5efc3665c05ee4/warehouse-fbx-model-free/';

export function loadWarehouseModel(root) {
  const manager = new LoadingManager();
  manager.setURLModifier(url => {
    if (url.startsWith('blob:') || url.startsWith('data:') || url.endsWith('.fbx')) return url;
    const filename = url.split(/[/\\]/).at(-1);
    try {
      return assetRoot + 'textures/' + encodeURIComponent(decodeURIComponent(filename));
    } catch {
      return assetRoot + 'textures/' + encodeURIComponent(filename);
    }
  });
  const loader = new FBXLoader(manager);
  loader.setResourcePath(assetRoot + 'textures/');
  return loader.loadAsync(assetRoot + 'source/Warehouse.fbx').then(model => {
    const bounds = new Box3().setFromObject(model);
    const size = bounds.getSize(new Vector3());
    if (!Number.isFinite(size.x) || Math.max(size.x, size.z) < 0.001) {
      throw new Error('Warehouse model has no usable bounds');
    }
    const center = bounds.getCenter(new Vector3());
    const offset = new Group();
    offset.position.set(-center.x, -bounds.min.y, -center.z);
    offset.add(model);
    const oriented = new Group();
    oriented.add(offset);
    if (size.z > size.x) oriented.rotation.y = Math.PI / 2;
    const placement = new Group();
    const fitted = new Box3().setFromObject(oriented);
    const fittedSize = fitted.getSize(new Vector3());
    if (fittedSize.y < 0.001 || fittedSize.z < 0.001) throw new Error('Warehouse has no usable interior volume');
    const scale = Math.max(64 / fittedSize.x, 34 / fittedSize.z, 7.5 / fittedSize.y);
    placement.scale.setScalar(scale);
    placement.position.set(0, -0.11, -7.5);
    placement.add(oriented);
    // The supplied shell was authored for an exterior view. Show its inner
    // faces without changing the source FBX or its textures.
    model.traverse(object => {
      if (!object.isMesh || !object.material) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        material.side = DoubleSide;
        if (material.emissive?.getHex() === 0) {
          material.emissive.setHex(0x46576f);
          material.emissiveIntensity = 0.55;
        }
      }
    });
    root.add(placement);
  });
}

export function warehouseSet() {
  const root = new Group();
  root.name = 'Warehouse interior';
  const fill = new DirectionalLight(0xe0ebff, 2.0);
  fill.position.set(-9, 12, 4);
  const warm = new PointLight(0xffd7a8, 185, 25, 2);
  warm.position.set(4, 5.4, -10);
  const overhead = new PointLight(0xd0e7ff, 265, 26, 2);
  overhead.position.set(-2, 5.2, -7.8);
  const ceiling = new PointLight(0xe3efff, 180, 27, 2);
  ceiling.position.set(0, 5.7, -18);
  const backdrop = new HemisphereLight(0xd7e6ff, 0x9491a1, 1.5);
  root.add(fill, warm, overhead, ceiling, backdrop);
  return { root, fog: new FogExp2(0x101524, 0.015), sky: new Color(0x101524) };
}
