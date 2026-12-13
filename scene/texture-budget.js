export function textureDimensions(width, height, maxEdge) {
  const edge = Math.max(width, height);
  if (!Number.isFinite(edge) || edge <= maxEdge || width < 1 || height < 1) return null;
  const scale = maxEdge / edge;
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

export function limitModelTextures(root, maxEdge) {
  const sources = new Map();
  root.traverse(object => {
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (!material) continue;
      for (const texture of Object.values(material)) {
        if (!texture?.isTexture || texture.isDataTexture || texture.isCompressedTexture ||
            texture.isCubeTexture || texture.isVideoTexture || !texture.source) continue;
        const image = texture.source.data;
        if (!image || image.data) continue;
        const dimensions = textureDimensions(image.width, image.height, maxEdge);
        if (!dimensions) continue;
        if (!sources.has(texture.source)) sources.set(texture.source, {image, dimensions, textures: new Set()});
        sources.get(texture.source).textures.add(texture);
      }
    }
  });

  let resized = 0;
  for (const [source, {image, dimensions, textures}] of sources) {
    try {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = dimensions;
      const context = canvas.getContext('2d');
      if (!context) continue;
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      source.data = canvas;
      for (const texture of textures) texture.needsUpdate = true;
      resized++;
    } catch (error) {
      console.warn('Keeping a scene texture at its authored size:', error);
    }
  }
  return resized;
}
