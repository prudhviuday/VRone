import { AnimationMixer, Box3, Group, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const filenames = new Map([
  ['car2-2.glb', 'car'],
  ['gun m416.glb', 'prop'],
  ['rowdy1.glb', 'rowdy1'], ['rowdy2.glb', 'rowdy2'],
  ['rowdy3.glb', 'rowdy3'], ['rowdy4.glb', 'rowdy4'],
]);

export async function readSceneAsset(file) {
  const role = filenames.get(file.name.toLowerCase());
  if (!role) throw new Error('Unrecognized scene file: ' + file.name);
  const buffer = await file.arrayBuffer();
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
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
