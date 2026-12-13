import {
  AssetManager,
  DistanceGrabbable,
  RayInteractable,
  VisibilityState,
  World,
} from '@iwsdk/core';
import {
  Box3,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  GridHelper,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import projectOptions from 'virtual:iwsdk-project';
import { installNightScene } from '../scene/night-sequence.js';
import { CharacterTarget } from './character-component.js';
import { CharacterSystem } from './character-system.js';
import { createRehearsalClips } from './rehearsal.js';
import { addRehearsalSet } from './rehearsal-set.js';
import {
  addAnimationClips,
  initialiseCharacterAnimations,
  nextClip,
  playClip,
  setCharacterStateListener,
  setPlaybackSpeed,
  togglePlayback,
} from './character-runtime.js';

const $ = (id) => document.getElementById(id);
const sceneContainer = $('scene-container');
const toast = $('toast');

let world;
let characterRoot;
const defaultCharacterPosition = [0, 0.084, -2.55];
let toastTimer;

function notify(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 3200);
}

function setLoadingStatus(title, detail = '') {
  $('load-status').textContent = title;
  $('model-details').textContent = detail;
}

function updateAnimationControls(state) {
  const select = $('animation-select');
  const playButton = $('play-button');
  const nextButton = $('next-button');
  const hasClips = state.clips.length > 0;

  select.innerHTML = '';
  if (!hasClips) {
    const option = document.createElement('option');
    option.textContent = 'No animation clips detected';
    option.value = '';
    select.append(option);
  } else {
    for (const clip of state.clips) {
      const option = document.createElement('option');
      option.value = String(clip.index);
      option.textContent = clip.name;
      option.selected = clip.index === state.activeIndex;
      select.append(option);
    }
  }

  select.disabled = !hasClips;
  playButton.disabled = !hasClips;
  nextButton.disabled = !hasClips;
  playButton.textContent = state.playing ? 'Pause' : 'Play';
  $('speed-value').textContent = `${state.speed.toFixed(2)}×`;
}

function createStudioEnvironment() {
  const floor = new Mesh(
    new PlaneGeometry(24, 24),
    new MeshStandardMaterial({ color: 0x101720, roughness: 0.94, metalness: 0.04 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.015;
  floor.name = 'Studio floor';
  world.createTransformEntity(floor);

  addRehearsalSet(world.scene, floor);

  const grid = new GridHelper(16, 32, 0x46566b, 0x263342);
  grid.position.y = 0.001;
  const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
  for (const material of gridMaterials) {
    material.transparent = true;
    material.opacity = 0.12;
  }
  world.scene.add(grid);

  const platform = new Mesh(
    new CylinderGeometry(0.72, 0.78, 0.08, 48),
    new MeshStandardMaterial({ color: 0x202d3a, roughness: 0.56, metalness: 0.34 }),
  );
  platform.position.set(0, 0.04, defaultCharacterPosition[2]);
  world.createTransformEntity(platform);

  const platformTop = new Mesh(
    new CircleGeometry(0.68, 48),
    new MeshStandardMaterial({ color: 0x29394a, roughness: 0.62, side: DoubleSide }),
  );
  platformTop.rotation.x = -Math.PI / 2;
  platformTop.position.set(0, 0.082, defaultCharacterPosition[2]);
  world.createTransformEntity(platformTop);

  world.scene.add(new HemisphereLight(0xc6d8ee, 0x29303a, 1.45));

  const keyLight = new DirectionalLight(0xffe7ce, 2.0);
  keyLight.position.set(-3.5, 6, 4);
  world.scene.add(keyLight);

  const fillLight = new DirectionalLight(0x9fc7ff, 0.8);
  fillLight.position.set(3, 3.5, -3);
  world.scene.add(fillLight);
}

function fitCharacterToHumanScale(model) {
  model.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(model);
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());

  if (!Number.isFinite(size.y) || size.y < 0.05) {
    throw new Error('The GLB has no usable vertical model bounds.');
  }

  // Put scale and alignment on a wrapper so animation tracks on the GLB root
  // cannot overwrite the placement transform.
  const scale = 1.72 / size.y;
  const placement = new Group();
  placement.name = 'Character scale and alignment';
  placement.scale.setScalar(scale);
  placement.position.set(
    -center.x * scale,
    -bounds.min.y * scale,
    -center.z * scale,
  );
  placement.add(model);
  return placement;
}

function bindCharacterControls(panel, enterVR) {
  const byId = (id) => panel.requireElementById(id);

  byId('xr-button').addEventListener('click', enterVR);
  byId('exit-button').addEventListener('click', () => world.exitXR());
  byId('play-button').addEventListener('click', () => {
    if (!togglePlayback()) notify('This GLB has no animation clips yet.');
  });
  byId('next-button').addEventListener('click', () => {
    if (!nextClip()) notify('Import an animation GLB to animate this character.');
  });
  byId('reset-button').addEventListener('click', resetCharacterPosition);

  world.visibilityState.subscribe((state) => {
    const isDesktop = state === VisibilityState.NonImmersive;
    byId('xr-button').setProperties({ display: isDesktop ? 'flex' : 'none' });
    byId('exit-button').setProperties({ display: isDesktop ? 'none' : 'flex' });
    document.body.classList.toggle('immersive', !isDesktop);
    $('device-status').textContent = isDesktop
      ? 'DESKTOP PREVIEW · QUEST 2 READY'
      : 'IMMERSIVE VR SESSION';
  });
}

function resetCharacterPosition() {
  if (!characterRoot) return;
  characterRoot.position.set(...defaultCharacterPosition);
  characterRoot.rotation.set(0, 0, 0);
}

function setupDesktopOrbit() {
  const canvas = world.renderer.domElement;
  const target = new Vector3(0, 0.92, defaultCharacterPosition[2]);
  let yaw = 0;
  let pitch = 0.14;
  let distance = 3.15;
  let pointerId = null;
  let lastX = 0;
  let lastY = 0;

  const updateCamera = () => {
    const horizontal = Math.cos(pitch) * distance;
    world.camera.position.set(
      target.x + Math.sin(yaw) * horizontal,
      target.y + Math.sin(pitch) * distance,
      target.z + Math.cos(yaw) * horizontal,
    );
    world.camera.lookAt(target);
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (document.body.classList.contains('immersive') || document.body.classList.contains('night-scene')) return;
    if (event.button !== 0) return;
    pointerId = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(pointerId);
  });

  canvas.addEventListener('pointermove', (event) => {
    if (pointerId !== event.pointerId) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    yaw -= dx * 0.006;
    pitch = Math.max(-0.12, Math.min(0.78, pitch + dy * 0.004));
    updateCamera();
  });

  const endDrag = (event) => {
    if (pointerId !== event.pointerId) return;
    pointerId = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (event) => {
    if (document.body.classList.contains('immersive') || document.body.classList.contains('night-scene')) return;
    distance = Math.max(2.0, Math.min(7.0, distance + event.deltaY * 0.003));
    updateCamera();
  }, { passive: true });

  updateCamera();
}

function bindDesktopControls() {
  $('play-button').addEventListener('click', () => {
    if (!togglePlayback()) notify('No animation clips found. Import an animation GLB.');
  });

  $('next-button').addEventListener('click', () => {
    if (!nextClip()) notify('No animation clips found. Import an animation GLB.');
  });

  $('animation-select').addEventListener('change', (event) => {
    playClip(Number(event.target.value));
  });

  $('speed-control').addEventListener('input', (event) => {
    setPlaybackSpeed(Number(event.target.value));
  });

  $('reset-button').addEventListener('click', resetCharacterPosition);

  $('animation-file').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const loader = new GLTFLoader();
      loader.parse(
        buffer,
        '',
        (gltf) => {
          const added = addAnimationClips(gltf.animations, file.name);
          if (added > 0) {
            notify(`Imported ${added} animation clip(s). The source rig must match this character's bone names.`);
          } else {
            notify('This GLB contains no animation clips.');
          }
        },
        (error) => {
          console.error(error);
          notify('Could not read that GLB animation file.');
        },
      );
    } catch (error) {
      console.error(error);
      notify('Animation import failed.');
    } finally {
      event.target.value = '';
    }
  });
}

async function detectXRSupport() {
  if (!window.isSecureContext) {
    $('device-status').textContent = 'HTTPS REQUIRED FOR VR';
    return;
  }
  if (!navigator.xr?.isSessionSupported) {
    $('device-status').textContent = 'WEBXR NOT AVAILABLE IN THIS BROWSER';
    $('enter-vr-button').disabled = true;
    return;
  }
  try {
    const supported = await navigator.xr.isSessionSupported('immersive-vr');
    $('device-status').textContent = supported
      ? 'WEBXR AVAILABLE · QUEST 2 READY'
      : 'IMMERSIVE VR NOT AVAILABLE HERE';
    $('enter-vr-button').disabled = !supported;
  } catch {
    $('device-status').textContent = 'WEBXR SUPPORT COULD NOT BE CHECKED';
  }
}

async function start() {
  try {
    setLoadingStatus('Loading Jailer…', 'Loading the original 11.6 MB GLB');
    world = await World.create(sceneContainer, projectOptions);
    // Leave GPU headroom in immersive mode while maintaining the desktop view.
    world.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    world.renderer.xr.setFramebufferScaleFactor(0.78);
    world.renderer.xr.setFoveation(0.7);
    const initialObjects = new Set();
    world.scene.traverse(object => initialObjects.add(object));
    createStudioEnvironment();
    const studioObjects = [];
    world.scene.traverse(object => {
      if (!initialObjects.has(object) && initialObjects.has(object.parent)) studioObjects.push(object);
    });

    const gltf = AssetManager.getGLTF('jailer');
    if (!gltf?.scene) throw new Error('Jailer-Rigged.glb did not load.');

    const modelPlacement = fitCharacterToHumanScale(gltf.scene);
    characterRoot = new Group();
    characterRoot.name = 'Jailer character root';
    characterRoot.add(modelPlacement);
    characterRoot.position.set(...defaultCharacterPosition);

    world
      .createTransformEntity(characterRoot)
      .addComponent(CharacterTarget)
      .addComponent(RayInteractable)
      .addComponent(DistanceGrabbable);

    const rehearsalClips = createRehearsalClips(gltf.scene);
    const embeddedClips = gltf.animations ?? [];
    initialiseCharacterAnimations(gltf.scene, [...rehearsalClips, ...embeddedClips]);
    setCharacterStateListener(updateAnimationControls);
    world.registerSystem(CharacterSystem);

    const panel = world.requireSceneObject('studio-panel');

    bindDesktopControls();
    setupDesktopOrbit();
    const nightScene = installNightScene(world, gltf.scene, studioObjects, characterRoot, panel);
    function enterVR() {
      nightScene.enableSoundForVR();
      world.launchXR();
    }
    $('enter-vr-button').addEventListener('click', enterVR);
    if (panel) bindCharacterControls(panel, enterVR);
    await detectXRSupport();

    setLoadingStatus(
      rehearsalClips.length ? 'Character loaded · rehearsal playing' : 'Character loaded',
      `1.72 m display scale · ${rehearsalClips.length} studio clips · ${embeddedClips.length} embedded clips`,
    );
  } catch (error) {
    console.error(error);
    setLoadingStatus('Could not load character', error?.message || 'Unknown startup error');
    notify(error?.message || 'The character studio failed to start.');
  }
}

start();