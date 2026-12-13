import { AnimationMixer, Group, LoopOnce, Vector3 } from 'three';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';

export async function loadPickupProfile(base) {
  const bvh = await new BVHLoader().loadAsync(base + 'warehouse-pickup.bvh');
  const root = new Group();
  root.add(bvh.skeleton.bones[0]);
  const hand = root.getObjectByName('RightHand');
  const head = root.getObjectByName('Head');
  if (!hand || !head) throw new Error('Pickup BVH is missing hand or head tracks');
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(bvh.clip).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const point = new Vector3();
  const samples = [];
  for (let frame = 0; frame < 150; frame++) {
    mixer.setTime(bvh.clip.duration * frame / 150);
    samples.push({
      hand: hand.getWorldPosition(point).y,
      head: head.getWorldPosition(point).y,
    });
  }
  const peak = samples.reduce((best, sample, index) => sample.hand < samples[best].hand ? index : best, 0);
  const start = Math.max(0, peak - 25);
  const end = Math.min(samples.length - 1, peak + 30);
  const stand = Math.max(samples[start].head, samples[end].head);
  const dip = Math.max(1, stand - samples[peak].head);
  const clamp = value => Math.max(0, Math.min(1, value));
  return Array.from({length: 21}, (_, index) => {
    const source = index <= 10
      ? start + (peak - start) * index / 10
      : peak + (end - peak) * (index - 10) / 10;
    const crouch = clamp((stand - samples[Math.round(source)].head) / dip);
    const envelope = Math.min(1, index / 3, (20 - index) / 3);
    return crouch * envelope;
  });
}
