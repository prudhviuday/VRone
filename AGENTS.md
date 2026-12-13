# VRone Character Studio — Codex instructions

## Product target
Build a static browser-based character studio for Meta Quest 2 using Meta's Immersive Web SDK (IWSDK), Three.js and Vite.

## Constraints
- Preserve `Jailer-Rigged.glb`; never overwrite, remesh, decimate or re-export it unless explicitly asked.
- Keep the project backend-free: no database, server API or account system.
- Keep Quest 2 performance as the primary VR constraint. Avoid expensive shadows, post-processing and unnecessary physics.
- Use runtime feature detection for WebXR capabilities. Do not rely on user-agent sniffing.
- Keep the desktop preview and immersive VR experience working from the same codebase.
- Prefer free/open-source dependencies.
- Use the IWSDK Vite plugin and its Quest 2 emulator for development.
- Check that animation clips exist before promising playback. A rigged GLB may contain a skeleton but no animation clips.
- When importing extra animation GLBs, explain that clips need compatible bone/node names until a retargeting system is implemented.

## Commands
- `npm install`
- `npm run dev`
- `npm run dev:status`
- `npm run build`
- `npm run preview`

## Test expectations
- Run a production build after code changes.
- Keep the startup/loading/error states visible.
- Test the desktop viewer and IWSDK Quest 2 emulator before declaring a feature complete.
- Do not claim physical Quest 2 testing unless it was actually performed.