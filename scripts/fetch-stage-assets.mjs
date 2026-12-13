import { mkdir, writeFile } from 'node:fs/promises';
import { unzipSync } from 'three/addons/libs/fflate.module.js';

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

const models = [
  ['Gun M416.glb', 'e3yyvc2ognc3s2icpuvq'],
  ['car2-2.glb', '4nafltmdd4k4rq6lxsvq'],
  ['rowdy1.glb', 'r735iifpzsfgwc6ap6kq'],
  ['rowdy2.glb', 'hzsdkwjdqbipiivhjefq'],
  ['rowdy3.glb', 'av2mxtsgsnh3jbfepwka'],
  ['rowdy4.glb', 'irkpxk6lvmf2mn4dvdpa'],
];

const downloaded = await Promise.all(models.map(async ([name, id]) => {
  const candidates = name === 'rowdy3.glb' ? [name, 'rodwy3.glb'] : [name];
  for (const filename of candidates) {
    try {
      const url = 'https://anondrop.net/' + id + '/' + encodeURIComponent(filename) + '?download=true';
      const response = await fetch(url, { signal: AbortSignal.timeout(40_000) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF' ||
          bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length ||
          bytes.readUInt32LE(16) !== 0x4e4f534a) {
        throw new Error('download did not return a valid GLB 2.0 file');
      }
      if (bytes.length > 25 * 1024 * 1024) throw new Error('asset exceeds the static host file limit');
      const metadata = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
      await writeFile(new URL(encodeURIComponent(name), directory), bytes);
      console.log('Bundled ' + name + ' (' + bytes.length + ' bytes, ' +
        (metadata.meshes?.length ?? 0) + ' meshes, ' + (metadata.animations?.length ?? 0) + ' clips, ' +
        (metadata.extensionsUsed ?? []).join(', ') + ')');
      return name;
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

// Kenney Impact Sounds, CC0. Extract only the cues used in this scene.
const zip = await download('https://kenney.nl/media/pages/assets/impact-sounds/87b4ddecda-1677589768/kenney_impact-sounds.zip');
const soundNames = new Map([
  ['impactSoft_light_000.ogg', 'step.ogg'],
  ['impactSoft_heavy_000.ogg', 'contact.ogg'],
  ['impactMetal_medium_000.ogg', 'pickup.ogg'],
  ['impactMetal_heavy_000.ogg', 'finale.ogg'],
]);
const soundFiles = unzipSync(zip, {
  filter: file => soundNames.has(file.name.split('/').at(-1)),
});
for (const [source, destination] of soundNames) {
  const entry = Object.keys(soundFiles).find(name => name.split('/').at(-1) === source);
  if (!entry || Buffer.from(soundFiles[entry]).toString('ascii', 0, 4) !== 'OggS') {
    throw new Error('Missing Kenney Ogg cue: ' + source);
  }
  await writeFile(new URL(destination, directory), soundFiles[entry]);
}
console.log('Bundled ' + soundNames.size + ' Kenney CC0 sound cues');
