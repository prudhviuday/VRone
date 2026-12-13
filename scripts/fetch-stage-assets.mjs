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
