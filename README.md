# VRone — Quest 2 Character Studio

A static WebXR character viewer built with Meta's Immersive Web SDK (IWSDK). It loads the existing `Jailer-Rigged.glb`, previews any animation clips embedded in it, and provides an immersive browser experience for Meta Quest 2.

## Requirements

- Node.js 20.19+ (Node 24/26 is fine)
- npm
- Meta Quest Browser for headset testing
- Quest 2 and development PC on the same Wi-Fi for local headset testing

## Run locally

```bash
npm install
npm run dev
```

The IWSDK development command starts its managed HTTPS development session. Open the **Network** URL shown in the terminal on your Meta Quest 2 browser. Accept the development certificate warning if the headset displays one. The PC and headset must be on the same local network.

You can also use the desktop preview and the IWSDK IWER Quest 2 emulator before putting on the headset.

## Controls

### Desktop
- Drag: orbit around the character
- Scroll: zoom
- Animation selector: select an embedded or imported clip
- Play / Next clip: control playback
- Reset position: restore the character to its starting position
- Enter VR: launch an immersive session

### Meta Quest 2
- Use the world-space Character Studio panel to enter/exit VR and control animation.
- Point a controller at the character and press the trigger to cycle to the next clip.
- Use the available ray/grab interaction to reposition the character.
- Optional hand tracking is requested where supported; Touch controllers remain the primary input.

## Animation files

The app detects clips embedded in the rigged GLB. If it has no animation clips, use **Add Animation GLB** to load a separate GLB containing animation clips. For the first version, imported clips must target a compatible skeleton with matching node/bone names. Automatic Mixamo/other-rig retargeting is not implemented yet.

A skeleton/rig alone does not make a model move; it needs animation clips or motion-capture data.

## Build

```bash
npm run build
npm run preview
```

The build output is in `dist/`. Deploy it to any static HTTPS host (Cloudflare Pages, GitHub Pages with HTTPS, Netlify, etc.). WebXR requires a secure context; localhost is permitted for local development.

## Codex / IWSDK tools

After installing dependencies, register the IWSDK tools for Codex:

```bash
npx @iwsdk/cli adapter sync --tools codex
```

This adds the project-local IWSDK MCP configuration and agent guidance. Restart Codex after the adapter is synced.

## Architecture

- IWSDK: WebXR lifecycle, input, interactions and Quest 2 emulation
- Three.js: GLB bounding-box fitting, animation mixer and studio lighting
- Vite: static build and local development server
- No backend, database or external paid service