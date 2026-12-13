import { createSystem } from '@iwsdk/core';
import {
  CatmullRomCurve3, Group, Mesh, MeshBasicMaterial, PlaneGeometry,
  PointLight, Raycaster, SphereGeometry, SpotLight, Vector2, Vector3,
} from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { createRehearsalClips } from '../src/rehearsal.js';
import { loadWarehouseModel, warehouseSet } from './warehouse.js';
import { castMember, placeModel, readSceneAsset } from './models.js';

import {
  ease, fightDuration, frameDesktop, heroFight, heroMark, moveRowdy, pickupMark, skyCue, strikes, withPickupProfile,
} from './choreography.js';
import { createViewerAvatar } from './viewer-avatar.js';
import { createExitPanelDock } from './exit-panel-dock.js';
import { loadPickupProfile } from './pickup-motion.js';
import { fetchNightAssets } from './night-assets.js';
import { createSceneAudio } from './scene-audio.js';
import { clipPlayer } from './clip-performer.js';
import { borrowWalk } from './shared-walk.js';
import { createViewerInteraction, propKick } from './viewer-interaction.js';
import { createWarehouseSurvival } from './warehouse-survival.js';
import { createStorySubtitles, frameDialogue, openingDuration } from './warehouse-story.js';

export function installNightScene(world, heroModel, studioObjects, heroRoot, spatialPanel) {
  const { root, fog, sky } = warehouseSet();
  world.scene.add(root);
  root.visible = false;
  const car = new Group();
  const prop = new Group();
  root.add(car, prop);
  let heroSource = { scene: clone(heroModel), animations: [] };
  let hero = castMember(heroSource, 1.72);
  let heroHand;
  let supportHand;
  let heroMotion;
  let pickupProfile;
  const updateViewerAvatar = createViewerAvatar(world);

  function prepareHero() {
    hero.mixer.stopAllAction();
    heroHand = supportHand = undefined;
    hero.object.traverse(object => {
      if (object.isBone && /RightHand$/i.test(object.name)) heroHand = object;
      if (object.isBone && /LeftHand$/i.test(object.name)) supportHand = object;
    });
    const performance = pickupProfile ? withPickupProfile(pickupProfile) : heroFight;
    const fallback = createRehearsalClips(hero.object, performance)[0];
    heroMotion?.dispose();
    heroMotion = clipPlayer(hero, heroSource, fallback);
    hero.motion = heroMotion;
  }

  prepareHero();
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
  const trail = new Mesh(sparkGeometry, new MeshBasicMaterial({
    color: 0xffdfaa, transparent: true, opacity: 0, depthWrite: false,
  }));
  root.add(trail);
  const pickupPosition = new Vector3(pickupMark[0], 0.045, pickupMark[1]);
  const handPosition = new Vector3();
  const cuePosition = new Vector3();
  const skyPoint = new Vector3();
  const supportPosition = new Vector3();
  const carryDirection = new Vector3();
  const raisedDirection = new Vector3(0.10, 0.97, 0.22);
  const actors = new Map();
  const assets = new Map();
  const button = document.getElementById('night-toggle');
  const replayButton = document.getElementById('night-replay');
  const soundButton = document.getElementById('night-sound');
  const assetBase = import.meta.env.BASE_URL + 'stage/';
  const audio = createSceneAudio(soundButton, assetBase);
  const picker = document.getElementById('night-assets');
  const status = document.getElementById('night-status');
  const library = document.getElementById('cast-animation');
  const subtitles = createStorySubtitles(world, root, document.getElementById('story-subtitles'));
  const selections = new Map();
  const hud = document.getElementById('survival-hud');
  const healthBar = document.getElementById('survival-health');
  const gameStatus = document.getElementById('survival-status');
  let previousHud = '';
  let storyMode = false;
  let audition;
  let auditionTime = 0;
  const cameraPosition = new Vector3();
  const routeTangent = new Vector3();
  const stagedObjects = [...studioObjects, heroRoot];
  let studioVisibility = [];
  let studioSky;
  let studioFog;
  let active = false;
  let requestedAssets = false;
  let loadingScene = false;
  let elapsed = 0;
  const storyEnd = fightDuration + openingDuration;
  const viewerInteraction = createViewerInteraction(world, root, actors, () => active && !audition && !loadingScene && (storyMode ? elapsed < storyEnd : survival.playing),
    (hit, down) => audio.playerShot(hit, down));
  let storage;
  try { storage = window.localStorage; } catch { /* play remains available without storage */ }
  const survival = createWarehouseSurvival(actors, viewerInteraction, audio, storage);
  const panelStats = spatialPanel?.getElementById?.('warehouse-stats');
  const panelHealth = spatialPanel?.getElementById?.('warehouse-health');
  const panelHealthFill = spatialPanel?.getElementById?.('warehouse-health-fill');
  const desktopRay = new Raycaster();
  const desktopPointer = new Vector2();
  const chasePoint = new Vector3();
  const healthTag = new Group();
  const meterPlane = new PlaneGeometry(0.78, 0.075);
  const meterTrack = new Mesh(meterPlane, new MeshBasicMaterial({color: 0x2b2430}));
  const meterFill = new Mesh(meterPlane, new MeshBasicMaterial({color: 0x65d894}));
  meterFill.position.z = 0.003;
  healthTag.add(meterTrack, meterFill);
  healthTag.visible = false;
  root.add(healthTag);
  const canvas = world.renderer.domElement;

  canvas.addEventListener('click', event => {
    if (!active || storyMode || audition || loadingScene || world.renderer.xr.isPresenting) return;
    audio.enableForVR();
    const box = canvas.getBoundingClientRect();
    desktopPointer.set(2 * (event.clientX - box.left) / box.width - 1,
      1 - 2 * (event.clientY - box.top) / box.height);
    desktopRay.setFromCamera(desktopPointer, world.camera);
    viewerInteraction.shootDesktop(desktopRay.ray);
  });
  world.renderer.xr.addEventListener('sessionstart', () => {
    if (active) audio.enableForVR();
    world.renderer.xr.getSession()?.addEventListener('visibilitychange', event => {
      if (active && event.target.visibilityState === 'visible') audio.enableForVR();
    });
  });

  function renderSurvival(delta) {
    car.visible = assets.has('car');
    car.position.set(-23, 0, -16);
    car.rotation.y = 0;
    prop.visible = trail.visible = false;
    flash.intensity = 0;
    subtitles(-1);
    survival.update(delta, hero);
    viewerInteraction.update(survival.time);
    if (!world.renderer.xr.isPresenting) {
      chasePoint.copy(hero.object.position).add(cameraPosition.set(0, 4.5, 7.4));
      world.camera.position.lerp(chasePoint, 1 - Math.exp(-3 * delta));
      world.camera.lookAt(cameraPosition.copy(hero.object.position).add(chasePoint.set(0, 0.95, 0)));
    }
    const {health, score, best, seconds, kills, wave, lives, gameOver} = survival.summary;
    healthTag.visible = true;
    healthTag.position.copy(hero.object.position);
    healthTag.position.y += health ? 2.0 : 0.45;
    const viewCamera = world.renderer.xr.isPresenting ? world.renderer.xr.getCamera() : world.camera;
    viewCamera.getWorldQuaternion(healthTag.quaternion);
    meterFill.visible = health > 0;
    meterFill.scale.x = health / 100;
    meterFill.position.x = -0.39 * (1 - health / 100);
    const line = gameOver
      ? 'GAME OVER · Press Restart game on the VR panel.'
      : 'Wave ' + wave + ' · ' + lives + ' enemy lives · ' + seconds + 's survived · ' + kills + ' knockdowns';
    const scoreLine = 'Score ' + score + ' / Best ' + best;
    const key = [line, scoreLine, health].join('|');
    if (key !== previousHud) {
      previousHud = key;
      healthBar.value = health;
      gameStatus.textContent = line + ' · ' + scoreLine;
      panelStats?.setProperties({text: scoreLine + ' | ' + seconds + 's survived | ' + kills + ' KOs | Wave ' + wave + ' | ' + lives + ' enemy lives'});
      panelHealth?.setProperties({text: gameOver ? 'Jailer defeated · 0% health' : 'Jailer health ' + health + '%'});
      panelHealthFill?.setProperties({width: health + '%'});
    }
  }

  const updateExitPanel = createExitPanelDock(world, spatialPanel);
  const savedCamera = { position: world.camera.position.clone(), quaternion: world.camera.quaternion.clone() };

  function animate(storyTime) {
    healthTag.visible = false;
    const insideOpening = storyTime < openingDuration;
    const time = Math.max(0, storyTime - openingDuration);
    const speaker = subtitles(storyTime);
    const park = 0.60;
    const progress = time < 19.8 ? park * ease((storyTime - 0.5) / 4.8)
      : park + (1 - park) * ease((time - 19.8) / 4.0);
    route.getPointAt(progress, car.position);
    route.getTangentAt(progress, routeTangent);
    car.rotation.y = Math.atan2(routeTangent.x, routeTangent.z);
    car.visible = assets.has('car');

    const turnAngles = [1.32, 2.45, -1.87, -0.75];
    let turn = 0.35;
    for (let index = 0; index < strikes.length; index++) {
      const weight = ease((time - strikes[index] + 0.63) / 0.48);
      const difference = turnAngles[index] - turn;
      turn += Math.atan2(Math.sin(difference), Math.cos(difference)) * weight;
    }
    const towardPickup = ease((time - 14) / 1.7);
    hero.object.position.set(
      heroMark[0] + (pickupMark[0] - heroMark[0] + 0.3) * towardPickup,
      0, heroMark[1] + (pickupMark[1] - heroMark[1] - 0.25) * towardPickup,
    );
    hero.object.visible = true;
    const facing = 1.94 + (turn - 1.94) * ease(time / 2.0);
    hero.object.rotation.y = facing * (1 - towardPickup) - 0.24 * towardPickup;
    hero.object.rotation.x = insideOpening && speaker === 'Jailer' ? Math.sin(storyTime * 4.5) * 0.028 : 0;
    hero.object.rotation.z = 0;
    const strike = strikes.find(at => time >= at - 0.91 && time <= at + 0.65);
    const combatWeight = strike === undefined ? 0
      : ease((time - strike + 0.91) / 0.26) * (1 - ease((time - strike - 0.30) / 0.35));
    const strikeIndex = strike === undefined ? -1 : strikes.indexOf(strike);
    if (insideOpening) heroMotion.dialogue(storyTime, speaker === 'Jailer');
    else heroMotion.hero(time, combatWeight, strikeIndex, strike === undefined ? 0 :
      Math.max(0, Math.min(1, (time - strike + 0.91) / 1.56)));
    for (const [role, actor] of actors) {
      const index = Number(role.at(-1)) - 1;
      if (viewerInteraction.isDown(actor)) {
        viewerInteraction.down(actor, storyTime);
        continue;
      }
      moveRowdy(actor.object, index, time, actor.motion.hasWalk);
      if (!actor.object.visible) continue;
      if (insideOpening) {
        const talking = speaker === 'Rowdy ' + (index + 1);
        actor.motion.dialogue(storyTime, talking);
        if (talking) actor.object.rotation.x = Math.sin(storyTime * 4.8) * 0.043;
      } else {
        actor.motion.rowdy(time, strikes[index], skyCue + 0.2 + index * 0.16, index);
      }
      viewerInteraction.react(actor, storyTime);
    }

    prop.visible = assets.has('prop');
    const pickup = ease((time - 16.18) / 0.43);
    prop.position.copy(pickupPosition);
    const lift = ease((time - 17.62) / 0.41) * (1 - ease((time - 18.52) / 0.66));
    carryDirection.set(0.05, 0, 1);
    if (heroHand && pickup > 0) {
      heroHand.getWorldPosition(handPosition);
      prop.position.lerp(handPosition, pickup);
      if (supportHand) {
        supportHand.getWorldPosition(supportPosition);
        supportPosition.sub(handPosition);
        if (supportPosition.lengthSq() > 0.013) {
          supportPosition.normalize();
          if (supportPosition.z < 0) supportPosition.negate();
          carryDirection.lerp(supportPosition, pickup * 0.80);
        }
      }
    }
    carryDirection.lerp(raisedDirection, lift).normalize();
    skyPoint.copy(prop.position).add(carryDirection);
    prop.lookAt(skyPoint);
    prop.translateZ(pickup * 0.13);
    const age = time - skyCue;
    const kick = propKick(age);
    prop.translateZ(-kick * 0.021);
    prop.rotateX(-kick * 0.061);
    const cueActive = prop.visible && age >= 0;
    flare.visible = cueActive && age < 0.075;
    flare.position.set(0, 0.03, 0.37);
    flare.scale.set(0.12, 0.12, 0.22);
    flash.position.copy(flare.position);
    flash.intensity = flare.visible ? 24 : 0;
    trail.visible = cueActive && age < 0.25;
    if (trail.visible) {
      trail.position.copy(cuePosition.copy(prop.position)).add(new Vector3(0, 0.5 + age * 11, 0.19));
      trail.scale.set(0.035, 0.33, 0.035);
      trail.material.opacity = 0.8 * (1 - age / 0.25);
    }

    viewerInteraction.update(storyTime);
    audio.update(time);
    if (!world.renderer.xr.isPresenting) {
      if (insideOpening) frameDialogue(world.camera, storyTime, cameraPosition);
      else frameDesktop(world.camera, time, cameraPosition);
    }
  }

  function refreshLibrary() {
    selections.clear();
    library.replaceChildren(new Option('Warehouse survival', ''), new Option('Watch story', 'story'));
    for (const [name, actor, motion] of [['Jailer', hero, heroMotion],
      ...[...actors].map(([role, item]) => ['Rowdy ' + role.at(-1), item, item.motion])]) {
      const category = document.createElement('optgroup');
      category.label = name;
      motion.clips.forEach(({index, name: clip}) => {
        const key = name + ':' + index;
        selections.set(key, {actor, motion, index});
        category.append(new Option(clip, key));
      });
      if (category.children.length) library.append(category);
    }
    library.disabled = !selections.size;
  }

  function previewClip() {
    if (!audition) return;
    healthTag.visible = false;
    const selected = audition.actor.object;
    hero.object.visible = hero.object === selected;
    for (const actor of actors.values()) actor.object.visible = actor.object === selected;
    car.visible = prop.visible = trail.visible = false;
    subtitles(-1);
    viewerInteraction.update(elapsed);
    selected.position.set(0, 0, -7.25);
    selected.rotation.set(0, 0.15, 0);
    audition.motion.preview(audition.index, auditionTime);
    if (!world.renderer.xr.isPresenting) {
      world.camera.position.set(0.25, 1.55, -3.15);
      world.camera.lookAt(cameraPosition.set(0, 0.9, -7.25));
    }
  }

  function replay(watchStory = false) {
    storyMode = watchStory;
    library.value = watchStory ? 'story' : '';
    hud.hidden = !active || watchStory;
    audition = undefined;
    elapsed = 0;
    audio.setActive(true);
    audio.reset();
    survival.reset(hero);
    if (storyMode) animate(0);
    else if (!loadingScene) renderSurvival(0);
  }

  function mode(enabled) {
    active = enabled;
    audio.setActive(enabled);
    root.visible = enabled;
    hud.hidden = !enabled;
    if (!enabled) { subtitles(-1); viewerInteraction.update(elapsed); }
    updateExitPanel(active);
    document.body.classList.toggle('night-scene', enabled);
    status.hidden = picker.parentElement.hidden = replayButton.hidden = soundButton.hidden = !enabled;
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
      if (!requestedAssets) {
        requestedAssets = loadingScene = true;
        replayButton.disabled = true;
        const shell = loadWarehouseModel(root).catch(error => {
          console.warn('Warehouse model unavailable:', error);
          document.getElementById('warehouse-status').hidden = false;
        });
        const motion = loadPickupProfile(assetBase).then(profile => {
          pickupProfile = profile;
          prepareHero();
          refreshLibrary();
        }).catch(error => console.warn('Using authored pickup timing:', error));
        void Promise.allSettled([shell, loadBundledAssets(), motion]).then(() => {
          loadingScene = false;
          replayButton.disabled = false;
          if (active) replay();
        });
      }
      replay();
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
  button.onclick = () => {
    if (!active) audio.enableForVR();
    mode(!active);
  };
  function restartGame() {
    if (!active || loadingScene) return;
    audio.enableForVR();
    replay();
  }
  replayButton.onclick = restartGame;
  spatialPanel?.getElementById?.('warehouse-restart')?.addEventListener('click', restartGame);
  spatialPanel?.getElementById?.('warehouse-sound')?.addEventListener('click', () => audio.testSound());
  library.onchange = () => {
    if (library.value === 'story') return replay(true);
    audition = selections.get(library.value);
    if (!audition) return replay();
    auditionTime = 0;
    hud.hidden = true;
    previewClip();
  };

  function prepareRowdy(actor, source) {
    actor.motion?.dispose();
    actor.mixer.stopAllAction();
    actor.motion = clipPlayer(actor, source, null, borrowWalk(heroSource, source.scene));
  }
  function installAsset(role, gltf) {
    let object;
    if (role === 'hero') {
      const replacement = castMember(gltf, 1.72);
      hero.object.removeFromParent();
      heroSource = gltf;
      hero = replacement;
      prepareHero();
      for (const actor of actors.values()) prepareRowdy(actor, actor.source);
      root.add(replacement.object);
      assets.set(role, replacement.object);
      return;
    }
    if (role === 'car') {
      object = placeModel(gltf.scene, 'length', 4.65).pivot;
      car.add(object);
    } else if (role === 'prop') {
      object = placeModel(gltf.scene, 'length', 0.72).pivot;
      prop.add(object);
      viewerInteraction.setProp(object);
    } else {
      const actor = castMember(gltf, 1.72);
      const index = Number(role.at(-1)) - 1;
      actor.object.position.set(4.1 + index * 0.86, 0, -12.15 - (index % 2) * 0.75);
      actor.object.rotation.y = -0.65;
      actor.source = gltf;
      prepareRowdy(actor, gltf);
      actors.get(role)?.motion.dispose();
      actors.set(role, actor);
      object = actor.object;
      root.add(object);
    }
    assets.get(role)?.removeFromParent();
    assets.set(role, object);
  }

  async function importFiles(files, errors = []) {
    picker.disabled = true;
    try {
      for (const file of files) {
        try {
          const [role, gltf] = await readSceneAsset(file);
          installAsset(role, gltf);
        } catch (error) {
          errors.push(file.name + ': ' + error.message);
        }
      }
      const animatedCast = Number(heroMotion.count > 0) +
        [...actors.values()].filter(actor => actor.motion.count > 0).length;
      status.textContent = assets.size + ' / 7 scene GLBs loaded · ' + animatedCast +
        ' cast models with embedded motion.' +
        (assets.size < 7 ? ' You can select any missing originals.' : '') +
        (errors.length ? ' ' + errors.join(' · ') : '');
      refreshLibrary();
      if (active && files.length && !loadingScene) replay();
    } finally {
      picker.value = '';
      picker.disabled = false;
    }
  }

  async function loadBundledAssets() {
    picker.disabled = true;
    status.textContent = 'Checking the bundled scene assets…';
    let bundle;
    try {
      bundle = await fetchNightAssets(assetBase);
    } catch (error) {
      bundle = {files: [], errors: [error.message]};
    }
    await importFiles(bundle.files, bundle.errors);
  }

  picker.onchange = () => importFiles(Array.from(picker.files ?? []));

  class NightTimeline extends createSystem({}) {
    update(delta) {
      const frameDelta = Math.max(0, Math.min(delta, 0.1));
      updateViewerAvatar(frameDelta, active);
      updateExitPanel(active);
      if (!active) return;
      if (loadingScene) return;
      if (audition) {
        auditionTime += frameDelta;
        previewClip();
        return;
      }
      if (!storyMode) {
        renderSurvival(frameDelta);
        return;
      }
      if (elapsed >= storyEnd) {
        viewerInteraction.update(elapsed);
        return;
      }
      elapsed = Math.min(storyEnd, elapsed + frameDelta);
      animate(elapsed);

    }
  }
  world.registerSystem(NightTimeline);
  if (new URLSearchParams(location.search).get('scene') === 'studio') {
    button.textContent = 'Night scene';
  } else {
    mode(true);
  }
  return {enableSoundForVR: () => { if (active) audio.enableForVR(); }};
}
