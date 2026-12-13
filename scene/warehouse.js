import {
  Box3, BoxGeometry, Color, DirectionalLight, DoubleSide, FogExp2, Group,
  HemisphereLight, LoadingManager, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PointLight, Vector3,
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
        // The wet floor’s tight highlights shimmer when viewed at shallow
        // angles in a headset. Keep the response broad without changing maps.
        if (material.isMeshPhongMaterial) material.shininess = Math.min(material.shininess, 24);
        if (material.isMeshStandardMaterial) material.roughness = Math.max(material.roughness, 0.47);
        if (material.emissive?.getHex() === 0) {
          material.emissive.setHex(0x67625b);
          material.emissiveIntensity = 0.25;
        }
      }
    });
    root.add(placement);
  });
}

export function warehouseSet() {
  const root = new Group();
  root.name = 'Warehouse interior';

  const fill = new DirectionalLight(0xfff5e7, 1.38);
  fill.position.set(-5.5, 8, 4.5);
  const ambient = new HemisphereLight(0xf2ede4, 0x807971, 1.32);
  root.add(fill, ambient);

  const housingGeometry = new BoxGeometry(2.23, 0.16, 0.44);
  const diffuserGeometry = new BoxGeometry(2.04, 0.045, 0.32);
  const housing = new MeshStandardMaterial({ color: 0x343533, roughness: 0.82 });
  const workLights = [
    { name: 'Main aisle strip', position: [-3.2, 5.1, -7.0], color: 0xfff5e5, power: 205 },
    { name: 'Loading bay strip', position: [4.4, 5.55, -11.4], color: 0xffd4a0, power: 230 },
    { name: 'Rear aisle strip', position: [-1.2, 5.65, -17.1], color: 0xffecd1 },
  ];
  for (const { name, position, color, power } of workLights) {
    const fixture = new Group();
    fixture.name = name;
    fixture.position.fromArray(position);

    const shell = new Mesh(housingGeometry, housing);
    const diffuser = new Mesh(diffuserGeometry, new MeshBasicMaterial({ color, toneMapped: false }));
    diffuser.position.y = -0.08;
    fixture.add(shell, diffuser);
    if (power) {
      const lamp = new PointLight(color, power, 23, 2);
      lamp.position.y = -0.19;
      fixture.add(lamp);
    }
    root.add(fixture);
  }

  return { root, fog: new FogExp2(0x25231f, 0.009), sky: new Color(0x25231f) };
}
