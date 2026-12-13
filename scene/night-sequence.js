import { createSystem } from '@iwsdk/core';
import {
  AnimationMixer, CatmullRomCurve3, Group, Mesh, MeshBasicMaterial,
  PointLight, SphereGeometry, SpotLight, Vector3,
} from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { createRehearsalClips } from '../src/rehearsal.js';
import { loadWarehouseModel, warehouseSet } from './warehouse.js';
import { castMember, placeModel, readSceneAsset } from './models.js';

const duration = 20;
const cues = [9.7, 10.43, 11.16];
const clamp = n => Math.max(0, Math.min(1, n));
const ease = n => { const x = clamp(n); return x * x * (3 - 2 * x); };

export function installNightScene(world, heroModel, studioObjects, heroRoot, spatialPanel) {
  const { root, target, fog, sky } = warehouseSet();
  world.scene.add(root);
  root.visible = false;
  const car = new Group();
  const prop = new Group();
  root.add(car, prop);
  const hero = castMember({ scene: clone(heroModel), animations: [] }, 1.72);
  hero.object.position.set(-1.55, 0, -8.9);
  hero.object.rotation.y = 0.34;
  const heroClip = createRehearsalClips(hero.object)[2];
  if (heroClip) hero.mixer.clipAction(heroClip).play();
  root.add(hero.object);

  const route = new CatmullRomCurve3([
    new Vector3(-24, 0, -10.5), new Vector3(-12, 0, -8.3),
    new Vector3(-2, 0, -6.6), new Vector3(5, 0, -7.1),
    new Vector3(11, 0, -8.2), new Vector3(27, 0, -10.2),
  ]);
  route.arcLengthDivisions = 120;
  const lamp = new SpotLight(0xe2efff, 85, 16, 0.42, 0.8, 2);
  lamp.position.set(0, 0.59, 2.15);
  lamp.target.position.set(0, 0.18, 13);
  car.add(lamp, lamp.target);

  const sparkGeometry = new SphereGeometry(1, 5, 4);
  const flare = new Mesh(sparkGeometry, new MeshBasicMaterial({color: 0xffc883}));
  prop.add(flare);
  const flash = new PointLight(0xffbe78, 0, 5, 2);
  prop.add(flash);
  const sparkMaterial = new MeshBasicMaterial({color: 0xffb14d});
  const sparks = Array.from({length: 12}, (_, index) => {
    const mesh = new Mesh(sparkGeometry, sparkMaterial);
    root.add(mesh);
    const angle = index * 2.39996;
    return {mesh, velocity: new Vector3(Math.cos(angle) * 2.6, Math.sin(angle) * 2.2, 1.1)};
  });
  const smoke = new Mesh(sparkGeometry, new MeshBasicMaterial({
    color: 0x7c8292, transparent: true, opacity: 0, depthWrite: false,
  }));
  root.add(smoke);
  const actors = new Map();
  const assets = new Map();
  const button = document.getElementById('night-toggle');
  const replayButton = document.getElementById('night-replay');
  const picker = document.getElementById('night-assets');
  const status = document.getElementById('night-status');
  const cameraPosition = new Vector3();
  const viewer = new Vector3();
  const impact = target.position.clone().add(new Vector3(0, 0, 0.06));
  const routeTangent = new Vector3();
  const stagedObjects = [...studioObjects, heroRoot];
  let studioVisibility = [];
  let studioSky;
  let studioFog;
  let active = false;
  let requestedAssets = false;
  let elapsed = 0;
  const updatePanelVisibility = () => {
    if (spatialPanel?.isObject3D) {
      spatialPanel.visible = !active || world.renderer.xr.isPresenting;
    }
  };
  world.renderer.xr.addEventListener('sessionstart', updatePanelVisibility);
  world.renderer.xr.addEventListener('sessionend', () => requestAnimationFrame(updatePanelVisibility));
  const savedCamera = { position: world.camera.position.clone(), quaternion: world.camera.quaternion.clone() };

  function animate(time) {
    const park = 0.64;
    const progress = time < 8.2 ? park * ease((time - 2.8) / 5.4)
      : park + (1 - park) * ease((time - 12.7) / 6.15);
    route.getPointAt(progress, car.position);
    route.getTangentAt(progress, routeTangent);
    car.rotation.y = Math.atan2(routeTangent.x, routeTangent.z);
    car.visible = assets.has('car');

    const aim = ease((time - 7.1) / 1.5) * (1 - ease((time - 11.9) / 1.1));
    const since = time - (cues.findLast(cue => cue <= time) ?? -100);
    const recoil = since < 0.28 ? Math.sin(Math.PI * since / 0.28) * (1 - since / 0.28) : 0;
    const camera = world.renderer.xr.isPresenting ? world.renderer.xr.getCamera() : world.camera;
    camera.getWorldPosition(viewer);
    prop.position.copy(viewer).add(new Vector3(0.36 - aim * 0.12, -0.37 + aim * 0.16, -0.75 + recoil * 0.15));
    prop.lookAt(impact);
    prop.rotateX(-0.14 * recoil);
    const flashActive = since < 0.055 && assets.has('prop');
    flare.visible = flashActive;
    flare.position.set(0, 0.05, 0.37);
    flare.scale.set(0.095, 0.095, 0.25);
    flash.position.copy(flare.position);
    flash.intensity = flashActive ? 13 : 0;

    const burst = since >= 0.08 && since < 0.42;
    const age = since - 0.08;
    for (const {mesh, velocity} of sparks) {
      mesh.visible = burst;
      if (!burst) continue;
      mesh.position.copy(impact).addScaledVector(velocity, age);
      mesh.position.y -= 3.5 * age * age;
      mesh.scale.setScalar(0.034 * (1 - age / 0.36));
    }
    smoke.visible = since > 0.12 && since < 0.7 && assets.has('prop');
    if (smoke.visible) {
      smoke.position.copy(prop.position).add(new Vector3(-since * 0.18, since * 0.21, -0.33));
      smoke.scale.setScalar(since * 0.33);
      smoke.material.opacity = 0.15 * (1 - since / 0.7);
    }
  }

  function replay() {
    elapsed = 0;
    hero.mixer.setTime(0);
    for (const actor of actors.values()) actor.mixer.setTime(0);
    animate(0);
  }

  function mode(enabled) {
    active = enabled;
    root.visible = enabled;
    updatePanelVisibility();
    document.body.classList.toggle('night-scene', enabled);
    status.hidden = picker.parentElement.hidden = replayButton.hidden = !enabled;
    button.textContent = enabled ? 'Back to studio' : 'Night scene';
    if (enabled) {
      studioSky = world.scene.background;
      studioFog = world.scene.fog;
      studioVisibility = stagedObjects.map(object => object.visible);
      stagedObjects.forEach(object => { object.visible = false; });
      world.scene.background = sky;
      world.scene.fog = fog;
      if (!world.renderer.xr.isPresenting) {
        savedCamera.position.copy(world.camera.position);
        savedCamera.quaternion.copy(world.camera.quaternion);
        world.camera.position.set(0.75, 2, 3.7);
        world.camera.lookAt(cameraPosition.set(0.8, 1.3, -9));
      }
      replay();
      if (!requestedAssets) {
        requestedAssets = true;
        loadWarehouseModel(root).catch(error => console.warn('Using procedural warehouse:', error));
        void loadBundledAssets();
      }
    } else {
      stagedObjects.forEach((object, index) => { object.visible = studioVisibility[index]; });
      world.scene.background = studioSky;
      world.scene.fog = studioFog;
      if (!world.renderer.xr.isPresenting) {
        world.camera.position.copy(savedCamera.position);
        world.camera.quaternion.copy(savedCamera.quaternion);
      }
    }
  }

  button.disabled = false;
  button.onclick = () => mode(!active);
  replayButton.onclick = replay;
  function installAsset(role, gltf) {
    let object;
    if (role === 'car') {
      object = placeModel(gltf.scene, 'length', 4.65).pivot;
      car.add(object);
    } else if (role === 'prop') {
      object = placeModel(gltf.scene, 'length', 0.72).pivot;
      prop.add(object);
    } else {
      const actor = castMember(gltf, 1.72);
      const index = Number(role.at(-1)) - 1;
      actor.object.position.set(4.1 + index * 0.86, 0, -12.15 - (index % 2) * 0.75);
      actor.object.rotation.y = -0.65;
      actors.set(role, actor);
      object = actor.object;
      root.add(object);
    }
    assets.get(role)?.removeFromParent();
    assets.set(role, object);
  }

  async function importFiles(files) {
    picker.disabled = true;
    const errors = [];
    try {
      for (const file of files) {
        try {
          const [role, gltf] = await readSceneAsset(file);
          installAsset(role, gltf);
        } catch (error) {
          errors.push(file.name + ': ' + error.message);
        }
      }
      status.textContent = assets.size + ' / 6 scene GLBs loaded.' +
        (assets.size < 6 ? ' You can select any missing originals.' : '') +
        (errors.length ? ' ' + errors.join(' · ') : '');
      if (active && files.length) replay();
    } finally {
      picker.value = '';
      picker.disabled = false;
    }
  }

  async function loadBundledAssets() {
    picker.disabled = true;
    status.textContent = 'Checking the bundled scene assets…';
    let files = [];
    try {
      const base = import.meta.env.BASE_URL + 'stage/';
      const manifest = await fetch(base + 'scene-assets.json');
      if (!manifest.ok) throw new Error('Scene asset manifest unavailable');
      const available = await manifest.json();
      const downloads = await Promise.allSettled(available.map(async name => {
        const response = await fetch(base + encodeURIComponent(name));
        if (!response.ok) throw new Error(name + ' unavailable');
        return new File([await response.blob()], name);
      }));
      files = downloads.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
    } catch (error) {
      console.warn('Bundled scene assets unavailable:', error);
    }
    await importFiles(files);
  }

  picker.onchange = () => importFiles(Array.from(picker.files ?? []));

  class NightTimeline extends createSystem({}) {
    update(delta) {
      if (!active) return;
      elapsed += Math.min(delta, 0.1);
      if (elapsed >= duration) replay();
      hero.mixer.update(delta);
      for (const actor of actors.values()) actor.mixer.update(delta);
      animate(elapsed);
    }
  }
  world.registerSystem(NightTimeline);
  if (new URLSearchParams(location.search).get('scene') === 'studio') {
    button.textContent = 'Night scene';
  } else {
    mode(true);
  }
}
