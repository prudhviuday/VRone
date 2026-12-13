import { mkdir, writeFile } from 'node:fs/promises';

// Poly Haven "Concrete" by Rob Tuytel, CC0:
// https://polyhaven.com/a/concrete
const directory = new URL('../public/stage/', import.meta.url);
const source = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/concrete/';
const maps = ['concrete_diff_1k.jpg', 'concrete_rough_1k.jpg'];

await mkdir(directory, { recursive: true });
await Promise.all(maps.map(async name => {
  const response = await fetch(source + name, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error('Could not download ' + name + ': HTTP ' + response.status);
  const data = new Uint8Array(await response.arrayBuffer());
  if (data[0] !== 0xff || data[1] !== 0xd8 || data.length < 1024) {
    throw new Error('Invalid JPEG asset: ' + name);
  }
  await writeFile(new URL(name, directory), data);
  console.log('Downloaded CC0 ' + name + ' (' + data.length + ' bytes)');
}));

const animatedDrops = new Map([
  ['rowdy1.glb', ['7nckz3ydrqicrcab32pq', ['rowdy1-animated.glb', 'rowdy1.glb']]],
  ['rowdy3.glb', ['mihrd3u4a5zhjlcdiupa', ['rowdy3-animated.glb', 'rowdy3.glb', 'rodwy3.glb']]],
  ['hero-animated.glb', ['eulkfku6ziky65oxhplq', ['hero-animated.glb', 'hero.glb', 'Jailer-Rigged.glb']]],
]);
const models = [
  ['Gun M416.glb', 'e3yyvc2ognc3s2icpuvq'],
  ['car2-2.glb', '4nafltmdd4k4rq6lxsvq'],
  ['rowdy1.glb', 'r735iifpzsfgwc6ap6kq'],
  ['rowdy2.glb', 'hzsdkwjdqbipiivhjefq'],
  ['rowdy3.glb', 'av2mxtsgsnh3jbfepwka'],
  ['rowdy4.glb', 'irkpxk6lvmf2mn4dvdpa'],
  ['hero-animated.glb', null],
];

const downloaded = await Promise.all(models.map(async ([name, id]) => {
  const originalNames = name === 'rowdy3.glb' ? [name, 'rodwy3.glb'] : [name];
  const animated = animatedDrops.get(name);
  const sources = animated ? [animated] : [];
  if (id) sources.push([id, originalNames]);

  for (const [sourceId, filenames] of sources) for (const filename of filenames) {
    try {
      const url = 'https://anondrop.net/' + sourceId + '/' + encodeURIComponent(filename) + '?download=true';
      const response = await fetch(url, { signal: AbortSignal.timeout(40_000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF' ||
          bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length ||
          bytes.readUInt32LE(16) !== 0x4e4f534a) {
        throw new Error('download did not return a valid GLB 2.0 file');
      }
      const metadata = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      if (sourceId === animated?.[0] && !metadata.animations?.length) {
        throw new Error('the animated upload contains no animation clips');
      }
      const sliceSize = 12 * 1024 * 1024;
      let manifestItem = name;
      if (bytes.length > 25 * 1024 * 1024) {
        const parts = [];
        for (let start = 0; start < bytes.length; start += sliceSize) {
          const part = name + '.part-' + parts.length;
          await writeFile(new URL(encodeURIComponent(part), directory), bytes.subarray(start, start + sliceSize));
          parts.push(part);
        }
        manifestItem = { name, parts };
      } else {
        await writeFile(new URL(encodeURIComponent(name), directory), bytes);
      }
      if (sourceId === animated?.[0]) {
        console.log('Animated asset ' + name + ' clips: ' + JSON.stringify(
          metadata.animations.map((clip, index) => clip.name || 'Clip ' + (index + 1))));
      }
      console.log('Bundled ' + name + ' (' + bytes.length + ' bytes, ' +
        (metadata.meshes?.length ?? 0) + ' meshes, ' + (metadata.animations?.length ?? 0) + ' clips, ' +
        (metadata.extensionsUsed ?? []).join(', ') + ')');
      return manifestItem;
    } catch (error) {
      console.warn('AnonDrop ' + filename + ': ' + error.message);
    }
  }
  return null;
}));
const available = downloaded.filter(Boolean);
await writeFile(new URL('scene-assets.json', directory), JSON.stringify(available) + '\n');
console.log('Bundled ' + available.length + ' / ' + models.length + ' scene GLBs');

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
  return new Uint8Array(await response.arrayBuffer());
}

// CMU Graphics Lab, subject 143, trial 10: Walk And Pick up Tool Box.
// BVH conversion by Bruce Hahne, mirrored by una-dinosauria.
const motion = await download('https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/143/143_10.bvh');
const motionText = new TextDecoder().decode(motion);
if (!motionText.startsWith('HIERARCHY') || !motionText.includes('MOTION')) throw new Error('Invalid CMU BVH');
await writeFile(new URL('warehouse-pickup.bvh', directory), motion);
console.log('Bundled CMU warehouse pickup BVH (' + motion.length + ' bytes)');

// Kenney Impact Sounds, CC0, mirrored by the CC0 Sounds Library.
const soundBase = 'https://cc0-sounds.exi.software/sounds/kenney_impactsounds/Audio/';
const soundNames = [
  ['impactSoft_medium_000.ogg', 'step.ogg'],
  ['impactPunch_medium_004.ogg', 'contact.ogg'],
  ['impactMetal_medium_000.ogg', 'pickup.ogg'],
  ['impactMetal_heavy_000.ogg', 'finale.ogg'],
];
await Promise.all(soundNames.map(async ([source, destination]) => {
  const cue = await download(soundBase + source);
  if (Buffer.from(cue).toString('ascii', 0, 4) !== 'OggS') {
    throw new Error('Invalid Kenney Ogg cue: ' + source);
  }
  await writeFile(new URL(destination, directory), cue);
}));
console.log('Bundled ' + soundNames.length + ' Kenney CC0 sound cues');

// EZduzziteh's CC0 vocal recordings. The game retains a short generated
// reaction if the mirror is temporarily unavailable.
for (const [source, destination] of [['hurt_01.mp3', 'rowdy-grunt.mp3'], ['hurt_05.mp3', 'rowdy-fall.mp3']]) {
  try {
    const bytes = await download('https://opengameart.org/sites/default/files/' + source);
    const signature = new TextDecoder().decode(bytes.subarray(0, 3));
    if (signature !== 'ID3' && !(bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) {
      throw new Error('response is not MP3 audio');
    }
    await writeFile(new URL(destination, directory), bytes);
    console.log('Bundled CC0 rowdy voice: ' + destination);
  } catch (error) {
    console.warn('Using generated rowdy voice for ' + destination + ': ' + error.message);
  }
}
