export async function fetchNightAssets(base) {
  const response = await fetch(base + 'scene-assets.json');
  if (!response.ok) throw new Error('Scene asset manifest unavailable');
  const available = await response.json();
  const results = await Promise.allSettled(available.map(async entry => {
    const name = typeof entry === 'string' ? entry : entry.name;
    const paths = typeof entry === 'string' ? [entry] : entry.parts;
    const pieces = await Promise.all(paths.map(async path => {
      const file = await fetch(base + encodeURIComponent(path));
      if (!file.ok) throw new Error(path + ' unavailable');
      return file.blob();
    }));
    return new File(pieces, name, {type: 'model/gltf-binary'});
  }));
  return {
    files: results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []),
    errors: results.flatMap(result => result.status === 'rejected' ? [result.reason.message] : []),
  };
}
