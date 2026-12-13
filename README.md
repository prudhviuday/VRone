# VRone Character Studio

A static character and animation viewer built with TypeScript, Three.js and Meta IWSDK. The original `Jailer-Rigged.glb` lives at the repository root and is copied verbatim into the Pages build. The viewer positions and scales the character using a parent transform to give it a display height of 1.75 metres.

## Desktop

Use Node.js 22. From the repository run `npm install` and `npm run dev`, then open the localhost URL in Chrome or Edge. Drag to orbit, scroll or pinch to zoom, and use Reset camera to return to the full-body framing. The animation menu lists every embedded clip with its duration. Selecting a clip starts it in a loop.

Use **Add animation GLBs** to load clips from files with matching animation target names and the same rig and rest pose. These files are read in the browser and last for the page session. The viewer checks whether named targets can be bound. It does not retarget animation between skeletons.

## Immersive VR

The development server enables IWER with the Quest 2 profile. Enter VR, use IWER's controller controls to point at the panel and trigger Previous, Play/Pause or Next, then move the emulated headset to inspect the character from different angles.

On Quest 2, open the HTTPS deployment in Meta Quest Browser and choose **Enter VR**. Walk within your guardian boundary. Point a Touch controller at the panel and pull the trigger. With hands enabled and supported by the browser, point and pinch. Desktop controls stay available when immersive WebXR is unavailable.

## Static deployment

The GitHub Actions workflow builds and checks the application, prints embedded clip metadata, verifies the deployed asset matches the original bytes, and deploys the static build to GitHub Pages. In **Settings → Pages**, set **Source** to **GitHub Actions** if Pages is not configured yet. Open the deployment from the workflow's environment link.
