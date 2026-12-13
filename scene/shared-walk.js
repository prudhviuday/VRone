import { AnimationClip, PropertyBinding, Quaternion, QuaternionKeyframeTrack } from 'three';

const jointKey = name => name.toLowerCase().split(/[:|]/).at(-1)
  .replace(/^mixamorig\d*[_-]?/, '').replace(/[^a-z0-9]/g, '');

export function borrowWalk(source, target) {
  const walk = source.animations?.find(clip => /^walk$/i.test(clip.name)) ??
    source.animations?.find(clip => /^walk/i.test(clip.name));
  if (!walk) return undefined;
  const joints = new Map();
  target.traverse(node => {
    if (node.isBone) joints.set(jointKey(node.name), node);
  });
  if (!joints.size) return undefined;
  const sample = new Quaternion();
  const offset = new Quaternion();
  const tracks = [];
  let legTracks = 0;
  for (const track of walk.tracks) {
    const path = PropertyBinding.parseTrackName(track.name);
    const key = jointKey(path.nodeName ?? '');
    if (path.propertyName !== 'quaternion' || track.getValueSize() !== 4) continue;
    const to = joints.get(key);
    const from = PropertyBinding.findNode(source.scene, path.nodeName);
    if (!to || !from?.isBone) continue;
    offset.copy(from.quaternion).invert().premultiply(to.quaternion);
    const values = new Float32Array(track.values.length);
    for (let index = 0; index < values.length; index += 4) {
      sample.fromArray(track.values, index).premultiply(offset).normalize().toArray(values, index);
    }
    tracks.push(new QuaternionKeyframeTrack(to.uuid + '.quaternion', track.times, values));
    if (/leg|thigh|shin|foot/.test(key)) legTracks++;
  }
  return tracks.length >= 8 && legTracks >= 4
    ? new AnimationClip('Shared walk', walk.duration, tracks) : undefined;
}
