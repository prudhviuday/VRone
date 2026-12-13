import { AnimationMixer, Box3, Group, LoadingManager, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { limitModelTextures } from './texture-budget.js';

import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import dracoWrapper from 'three/addons/libs/draco/gltf/draco_wasm_wrapper.js?url';
import dracoWasm from 'three/addons/libs/draco/gltf/draco_decoder.wasm?url';

const decoderFiles = new Map([
  ['draco_wasm_wrapper.js', dracoWrapper],
  ['draco_decoder.wasm', dracoWasm],
]);
const decoderManager = new LoadingManager();
decoderManager.setURLModifier(url => decoderFiles.get(url) ?? url);
const decoder = new DRACOLoader(decoderManager).setWorkerLimit(2);
const loader = new GLTFLoader().setDRACOLoader(decoder);

const filenames = new Map([
  ['car2-2.glb', 'car'],
  ['gun m416.glb', 'prop'],
  ['rowdy1.glb', 'rowdy1'], ['rowdy2.glb', 'rowdy2'],
  ['rowdy3.glb', 'rowdy3'], ['rowdy4.glb', 'rowdy4'],
  ['rowdy1-animated.glb', 'rowdy1'], ['rowdy3-animated.glb', 'rowdy3'],
  ['hero-animated.glb', 'hero'],
]);

export async function readSceneAsset(file) {
  const role = filenames.get(file.name.toLowerCase());
  if (!role) throw new Error('Unrecognized scene file: ' + file.name);
  const buffer = await file.arrayBuffer();
  const gltf = await loader.parseAsync(buffer, '');
  const limit = role.startsWith('rowdy') ? 1536 : 2048;
  const resized = limitModelTextures(gltf.scene, limit);
  if (resized) console.info('VRone texture budget:', role, resized, 'images resized to at most', limit, 'px');
  return [role, gltf];
}

export function placeModel(model, measure, meters, frontAxis = 'z') {
  const pivot = new Group();
  const offset = new Group();
  const bounds = new Box3().setFromObject(model);
  const size = bounds.getSize(new Vector3());
  const extent = measure === 'length' ? Math.max(size.x, size.z) : size[measure];
  if (!Number.isFinite(extent) || extent <= 0) throw new Error('Model has empty bounds');
  model.updateMatrixWorld(true);
  const scale = meters / extent;
  const center = bounds.getCenter(new Vector3());
  model.position.x -= center.x;
  model.position.y -= bounds.min.y;
  model.position.z -= center.z;
  offset.add(model);
  if (measure === 'length' && (size.x > size.z) === (frontAxis === 'z')) {
    offset.rotation.y = Math.PI / 2;
  }
  pivot.add(offset);
  pivot.scale.setScalar(scale);
  return { pivot, bounds, scale };
}

export function castMember(gltf, height) {
  const placed = placeModel(gltf.scene, 'y', height);
  const mixer = new AnimationMixer(gltf.scene);
  if (gltf.animations[0]) mixer.clipAction(gltf.animations[0]).play();
  return { object: placed.pivot, mixer };
}
