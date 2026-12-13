import { AssetType, defineAssets } from '@iwsdk/core';

// Vite copies this GLB into the production bundle. The original file stays
// at the repository root and is never modified by the application.
const jailerUrl = new URL('../Jailer-Rigged.glb', import.meta.url).href;
const publicAssetUrl = (path) =>
  `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;

export default defineAssets({
  jailer: {
    name: 'Jailer — rigged character',
    url: jailerUrl,
    type: AssetType.GLTF,
    priority: 'critical',
  },
  'studio-panel': {
    name: 'Character Studio Panel',
    url: publicAssetUrl('ui/studio-panel.uikitml'),
    type: AssetType.UIKitML,
    priority: 'critical',
  },
});