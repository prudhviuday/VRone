import {
  Box3, Vector3, LoadingManager, BoxGeometry, Color, DirectionalLight, DoubleSide, FogExp2, Group, HemisphereLight,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight,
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
      for (const material of materials) material.side = DoubleSide;
    });
    root.add(placement);
    const fallback = new Set(['Warehouse', 'Roof cap', 'Steel column', 'Clerestory',
      'Loading shutter', 'Shutter seam', 'Dock lamp', 'Fallback side wall', 'Fallback ceiling']);
    root.children.forEach(object => {
      if (fallback.has(object.name)) object.visible = false;
    });
  });
}

export function warehouseSet() {
  const root = new Group();
  root.name = 'Warehouse interior';
  const asphalt = new MeshStandardMaterial({ color: 0x252932, roughness: 0.95 });
  const siding = new MeshStandardMaterial({ color: 0x424955, roughness: 0.8 });
  const steel = new MeshStandardMaterial({ color: 0x273545, roughness: 0.7, metalness: 0.25 });
  const concrete = new MeshStandardMaterial({ color: 0x555962, roughness: 0.95 });
  const gold = new MeshBasicMaterial({ color: 0xffcf8d });
  const paint = new MeshBasicMaterial({ color: 0xbba06c });
  const blue = new MeshBasicMaterial({ color: 0x518696 });
  function box(label, material, size, x, y, z) {
    const mesh = new Mesh(new BoxGeometry(...size), material);
    mesh.name = label;
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  }

  box('Asphalt', asphalt, [102, 0.12, 42], 0, -0.07, -13);
  box('Loading apron', concrete, [40, 0.12, 6], 4, -0.015, -12);
  box('Warehouse', siding, [36, 7.2, 7], 3, 3.6, -19);
  box('Roof cap', steel, [37, 0.32, 7.5], 3, 7.13, -19);
  for (const x of [-32, 32]) box('Fallback side wall', siding, [0.2, 8, 34], x, 4, -7.5);
  box('Fallback ceiling', steel, [64, 0.14, 34], 0, 7.9, -7.5);
  for (const x of [-10, -3, 4, 11, 18]) {
    box('Steel column', steel, [0.22, 7, 0.32], x, 3.5, -15.36);
    box('Clerestory', blue, [3.2, 0.55, 0.05], x + 2, 5.7, -15.43);
  }
  for (const x of [-6, 2, 10]) {
    box('Loading shutter', steel, [3.5, 3.6, 0.11], x, 1.82, -15.42);
    for (let i = 1; i < 8; i++) box('Shutter seam', siding, [3.45, 0.014, 0.023], x, i * 0.45, -15.35);
    box('Dock lamp', gold, [0.68, 0.15, 0.16], x, 4, -15.29);
  }
  for (let x = -36; x < 40; x += 4) box('Centre marking', paint, [1.8, 0.014, 0.074], x, 0.008, -5.4);
  for (const x of [-9, -4, 3, 7]) box('Concrete barrier', concrete, [1.55, 0.65, 0.46], x, 0.34, -11.5);
  for (const x of [-8, 4, 16]) {
    box('Light pole', steel, [0.15, 5.6, 0.15], x, 2.8, -10.7);
    box('Lamp arm', steel, [0.14, 0.13, 1.2], x, 5.56, -10.18);
    box('Lamp', gold, [0.49, 0.12, 0.52], x, 5.48, -9.62);
  }

  const moon = new DirectionalLight(0x92b7ff, 1.75);
  moon.position.set(-12, 17, -5);
  const practical = new PointLight(0xffbb76, 125, 25, 2);
  practical.position.set(4, 5.25, -9.62);
  const overhead = new PointLight(0xbedaff, 170, 23, 2);
  overhead.position.set(-2, 5.2, -7.8);
  const spill = new DirectionalLight(0xffd0a2, 0.52);
  spill.position.set(4, 3, 8);
  root.add(moon, practical, overhead, spill, new HemisphereLight(0x9aadcf, 0x4b4150, 1.05));
  for (const x of [-6, 0, 6]) box('Suspended strip lamp', gold, [2.4, 0.07, 0.32], x, 5.5, -8.5);

  return { root, fog: new FogExp2(0x10182b, 0.02), sky: new Color(0x10182b) };
}
