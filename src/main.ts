import { createSystem, SessionMode, World } from '@iwsdk/core';
import {
  AnimationAction, AnimationClip, AnimationMixer, Box3, CanvasTexture, Color,
  DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PCFShadowMap, PlaneGeometry, PropertyBinding, Raycaster,
  SRGBColorSpace, Vector3,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

function element<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const viewport = element<HTMLDivElement>('scene');
const assetStatus = element<HTMLParagraphElement>('asset');
const importStatus = element<HTMLParagraphElement>('import-status');
const xrStatus = element<HTMLParagraphElement>('xr-status');
const clipsMenu = element<HTMLSelectElement>('clips');
const playButton = element<HTMLButtonElement>('play');
const resetButton = element<HTMLButtonElement>('reset');
const vrButton = element<HTMLButtonElement>('vr');
const speed = element<HTMLInputElement>('speed');
const imports = element<HTMLInputElement>('imports');
const loader = new GLTFLoader();

async function start() {
  const world = await World.create(viewport, {
    xr: { sessionMode: SessionMode.ImmersiveVR, offer: 'none', features: { handTracking: true } },
    render: { fov: 45, near: 0.05, far: 45 },
  });
  const { camera, renderer, scene, player } = world;
  scene.background = new Color('#172321');
  scene.fog = new Fog('#172321', 13, 28);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.xr.setFramebufferScaleFactor(0.9);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const root = world.getPersistentRoot();

  const ground = new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({
    color: '#53645c', roughness: 0.94,
  }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground, new HemisphereLight('#deebff', '#686258', 1.65));

  const key = new DirectionalLight('#fff0d9', 3);
  key.position.set(3.5, 5, 1);
  key.target.position.set(0, 0.8, -2);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.1, far: 13 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.02;
  key.shadow.bias = -0.0002;
  const rim = new DirectionalLight('#cee2ff', 1.35);
  rim.position.set(-3, 3, -5);
  root.add(key, key.target, rim);

  const stage = new Group();
  stage.position.z = -2.5;
  root.add(stage);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enablePan = false;
  orbit.enableDamping = true;
  orbit.minDistance = 0.55;
  orbit.maxDistance = 12;
  orbit.maxPolarAngle = Math.PI * 0.49;

  const target = new Vector3(0, 0.875, -2.5);
  let radius = 1;
  function resetCamera() {
    player.position.set(0, 0, 0);
    orbit.target.copy(target);
    const vertical = camera.fov * Math.PI / 360;
    const horizontal = Math.atan(Math.tan(vertical) * camera.aspect);
    const distance = 1.14 * radius / Math.sin(Math.min(horizontal, vertical));
    orbit.maxDistance = Math.max(12, distance * 1.5);
    camera.position.copy(target).addScaledVector(new Vector3(0.47, 0.22, 1).normalize(), distance);
    orbit.update();
  }
  resetCamera();
  resetButton.disabled = false;
  resetButton.onclick = resetCamera;

  const board = document.createElement('canvas');
  board.width = 640;
  board.height = 320;
  const ink = board.getContext('2d')!;
  const texture = new CanvasTexture(board);
  texture.colorSpace = SRGBColorSpace;
  const panel = new Mesh(new PlaneGeometry(0.86, 0.43), new MeshBasicMaterial({
    map: texture, toneMapped: false,
  }));
  panel.position.set(1.16, 1.34, -2.03);
  panel.rotation.y = -0.35;
  panel.visible = false;
  root.add(panel);

  const clips: AnimationClip[] = [];
  let mixer: AnimationMixer | undefined;
  let action: AnimationAction | undefined;
  let selected = -1;
  let asset: Awaited<ReturnType<GLTFLoader['loadAsync']>> | undefined;
  let speedValue = 1;

  function label(clip: AnimationClip, index: number) {
    return clip.name || 'Clip ' + (index + 1);
  }

  function drawControls() {
    const playing = Boolean(action && !action.paused);
    playButton.textContent = playing ? 'Pause' : 'Play';
    playButton.disabled = !action;
    clipsMenu.value = String(selected);
    ink.fillStyle = '#142522';
    ink.fillRect(0, 0, 640, 320);
    ink.fillStyle = '#b9e69b';
    ink.font = '24px system-ui';
    ink.fillText('Animation  ' + (selected + 1) + ' / ' + clips.length, 28, 48);
    ink.fillStyle = '#f6f3ec';
    ink.font = '34px system-ui';
    ink.fillText(selected < 0 ? 'No clips available' : label(clips[selected], selected), 28, 114, 584);
    ink.font = '23px system-ui';
    ink.fillText('Point and trigger or pinch', 28, 170);
    ['Previous', playing ? 'Pause' : 'Play', 'Next'].forEach((text, index) => {
      const x = index * (640 / 3);
      ink.fillStyle = index === 1 ? '#b9e69b' : '#304b42';
      ink.fillRect(x + 5, 198, 640 / 3 - 10, 117);
      ink.fillStyle = index === 1 ? '#182619' : '#fff';
      ink.font = '27px system-ui';
      ink.textAlign = 'center';
      ink.fillText(text, x + 640 / 6, 268);
      ink.textAlign = 'start';
    });
    texture.needsUpdate = true;
  }

  function selectClip(index: number) {
    if (!mixer || !clips[index]) return;
    action?.stop();
    selected = index;
    action = mixer.clipAction(clips[index]).reset().play();
    mixer.update(0);
    renderer.shadowMap.needsUpdate = true;
    drawControls();
  }

  function togglePlayback() {
    if (!action) return;
    action.paused = !action.paused;
    drawControls();
  }

  function addClip(clip: AnimationClip) {
    const index = clips.push(clip) - 1;
    clipsMenu.add(new Option(label(clip, index) + ' · ' + clip.duration.toFixed(2) + ' s', String(index)));
  }

  playButton.onclick = togglePlayback;
  clipsMenu.onchange = () => selectClip(Number(clipsMenu.value));
  speed.oninput = () => {
    speedValue = Number(speed.value);
    if (mixer) mixer.timeScale = speedValue;
    element('rate').textContent = speedValue + '×';
  };

  class StudioSystem extends createSystem({}) {
    update(delta: number) {
      if (!renderer.xr.isPresenting) orbit.update();
      if (action && !action.paused) {
        mixer?.update(Math.min(delta, 0.05));
        renderer.shadowMap.needsUpdate = true;
      }
    }
  }
  world.registerSystem(StudioSystem);
  drawControls();

  const ray = new Raycaster();
  const aim = new Vector3();
  const origin = new Vector3();
  function selectInXR(event: XRInputSourceEvent) {
    const reference = renderer.xr.getReferenceSpace();
    if (!reference) return;
    const pose = event.frame.getPose(event.inputSource.targetRaySpace, reference);
    if (!pose) return;
    const { matrix } = pose.transform;
    player.updateWorldMatrix(true, false);
    origin.set(matrix[12], matrix[13], matrix[14]).applyMatrix4(player.matrixWorld);
    aim.set(-matrix[8], -matrix[9], -matrix[10]).transformDirection(player.matrixWorld);
    ray.set(origin, aim);
    panel.updateWorldMatrix(true, false);
    const hit = ray.intersectObject(panel, false)[0]?.uv;
    if (!hit || hit.y > 122 / 320 || !clips.length) return;
    if (hit.x < 1 / 3) selectClip((selected + clips.length - 1) % clips.length);
    else if (hit.x > 2 / 3) selectClip((selected + 1) % clips.length);
    else togglePlayback();
  }

  function describeInputs() {
    const session = renderer.xr.getSession();
    if (!session) return;
    xrStatus.textContent = [...session.inputSources].some(source => source.hand)
      ? 'VR active · hand tracking detected'
      : 'VR active · point your controller and press its trigger';
  }

  renderer.xr.addEventListener('sessionstart', () => {
    orbit.enabled = false;
    panel.visible = true;
    vrButton.textContent = 'Exit VR';
    const session = renderer.xr.getSession();
    session?.addEventListener('select', selectInXR);
    session?.addEventListener('inputsourceschange', describeInputs);
    describeInputs();
  });
  renderer.xr.addEventListener('sessionend', () => {
    orbit.enabled = true;
    panel.visible = false;
    vrButton.textContent = 'Enter VR';
    xrStatus.textContent = 'Immersive VR ready.';
    requestAnimationFrame(resetCamera);
  });

  async function checkXR() {
    if (!window.isSecureContext) {
      xrStatus.textContent = 'VR requires HTTPS or localhost. Desktop controls are available.';
      return;
    }
    const supported = await navigator.xr?.isSessionSupported('immersive-vr').catch(() => false);
    vrButton.disabled = !supported;
    xrStatus.textContent = supported
      ? 'Immersive VR ready.'
      : 'Immersive VR unavailable here. Desktop controls are available.';
  }

  vrButton.onclick = () => {
    if (renderer.xr.isPresenting) {
      world.exitXR();
      return;
    }
    world.launchXR();
    xrStatus.textContent = 'Opening VR… If no session opens, check your browser permissions and retry.';
  };
  void checkXR();

  try {
    const assetUrl = import.meta.env.DEV ? '/Jailer-Rigged.glb' :
      import.meta.env.BASE_URL + 'Jailer-Rigged.glb';
    asset = await loader.loadAsync(assetUrl);
    const model = asset.scene;
    const bounds = new Box3().setFromObject(model, true);
    const size = bounds.getSize(new Vector3());
    if (!Number.isFinite(size.y) || size.y <= 0) throw new Error('The character has no measurable height.');
    const scale = 1.75 / size.y;
    const placement = new Group();
    placement.scale.setScalar(scale);
    const center = bounds.getCenter(new Vector3());
    placement.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
    placement.add(model);
    stage.add(placement);
    model.traverse(object => {
      if (object instanceof Mesh) object.castShadow = true;
    });
    radius = Math.max(0.875, size.length() * scale * 0.5);
    renderer.shadowMap.needsUpdate = true;
    if (!renderer.xr.isPresenting) resetCamera();
    mixer = new AnimationMixer(model);
    mixer.timeScale = speedValue;
    if (asset.animations.length) {
      clipsMenu.replaceChildren();
      asset.animations.forEach(addClip);
      clipsMenu.disabled = false;
      selectClip(0);
    }
    imports.disabled = false;
    assetStatus.textContent = 'Jailer · ' + asset.animations.length + ' embedded clips · 1.75 m display height';
  } catch (error) {
    assetStatus.textContent = 'Could not load Jailer-Rigged.glb. ' + String(error);
  }

  imports.onchange = async () => {
    const files = Array.from(imports.files ?? []);
    if (!files.length || !asset) return;
    imports.disabled = true;
    importStatus.textContent = 'Checking animation targets…';
    const character = asset.scene;
    let added = 0;
    const rejected: string[] = [];
    for (const file of files) {
      try {
        const source = await loader.parseAsync(await file.arrayBuffer(), '');
        for (const clip of source.animations) {
          const compatible = clip.tracks.length > 0 && clip.tracks.every(track => {
            const path = PropertyBinding.parseTrackName(track.name);
            const node = path.nodeName && PropertyBinding.findNode(character, path.nodeName);
            return Boolean(node && path.propertyName in node);
          });
          if (!compatible) {
            rejected.push(clip.name || file.name);
            continue;
          }
          if (!clips.length) clipsMenu.replaceChildren();
          addClip(clip);
          added++;
        }
        if (!source.animations.length) rejected.push(file.name + ' has no clips');
      } catch {
        rejected.push(file.name);
      }
    }
    if (added) {
      clipsMenu.disabled = false;
      if (!action) selectClip(0);
      drawControls();
    }
    importStatus.textContent = 'Added ' + added + (rejected.length ? '. Skipped: ' + rejected.join(', ') : '.');
    imports.value = '';
    imports.disabled = false;
  };
}

start().catch(error => {
  assetStatus.textContent = 'Studio could not start. ' + String(error);
  xrStatus.textContent = 'A browser with WebGL 2 is required.';
});
