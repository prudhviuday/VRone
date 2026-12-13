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

const album = [
  ['Gun M416.glb', 'nv6xhpz6'], ['car2-2.glb', 'bbvg7syh'],
  ['rowdy1.glb', 'cqr989bq'], ['rowdy2.glb', '2yk7r5m6'],
  ['rowdy3.glb', '6jwq5ezm'], ['rowdy4.glb', 'nm5xyumh'],
];
const origin = 'https://savedly.net';
const available = [];
for (const [name, id] of album) {
  try {
    const page = await fetch(origin + '/f/' + id, { signal: AbortSignal.timeout(8_000) });
    if (!page.ok) throw new Error('share page HTTP ' + page.status);
    const html = await page.text();
    const prefix = '/api/download/' + id;
    const candidate = html.match(new RegExp(prefix + '[?]t=[0-9]+[.][A-Za-z0-9_-]+'))?.[0];
    if (!candidate) throw new Error('share page did not expose a direct download URL');
    const response = await fetch(origin + candidate, { signal: AbortSignal.timeout(25_000) });
    if (!response.ok) throw new Error('download HTTP ' + response.status);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length < 20 || bytes.toString('ascii', 0, 4) !== 'glTF' ||
        bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) {
      throw new Error('download did not return a valid GLB 2.0 file');
    }
    if (bytes.length >= 25 * 1024 * 1024) throw new Error('asset exceeds the static host file limit');
    await writeFile(new URL(encodeURIComponent(name), directory), bytes);
    available.push(name);
    console.log('Bundled ' + name + ' (' + bytes.length + ' bytes)');
  } catch (error) {
    console.warn('Savedly ' + name + ': ' + error.message);
  }
}
await writeFile(new URL('scene-assets.json', directory), JSON.stringify(available) + '\n');
