import { CanvasTexture, Sprite, SpriteMaterial, Vector3 } from 'three';

export const openingDuration = 7.2;
const dialogue = [
  [0.6, 2.54, 'Rowdy 1', 'You came alone?'],
  [2.64, 4.67, 'Jailer', 'I came to talk. Let the driver go.'],
  [4.75, 6.38, 'Rowdy 3', 'You don’t give orders here.'],
  [6.45, 8.34, 'Jailer', 'Then walk away while you still can.'],
  [25.8, 27.85, 'Rowdy 1', 'Enough. Everybody out.'],
  [28.1, 31.12, 'Jailer', 'It’s over. Get the driver out of here.'],
];

const shots = [
  [0, [1.05, 2.15, 2.9], [1.2, 1.3, -9.8]],
  [2.54, [2.3, 1.75, -2.35], [2, 1.45, -10.3]],
  [4.65, [-1.55, 1.58, -3.5], [-0.25, 1.48, -8.95]],
  [6.25, [1.65, 1.75, -1.6], [1.55, 1.31, -9.8]],
  [7.2, [1.05, 2.15, 2.9], [0.6, 1.22, -9]],
];

export function frameDialogue(camera, time, look) {
  const index = Math.max(0, shots.findIndex(shot => shot[0] >= time) - 1);
  const [start, position, target] = shots[index];
  const [end, nextPosition, nextTarget] = shots[index + 1];
  const linear = Math.max(0, Math.min(1, (time - start) / (end - start)));
  const amount = linear * linear * (3 - 2 * linear);
  const mix = (point, next, axis) => point[axis] + (next[axis] - point[axis]) * amount;
  camera.position.set(mix(position, nextPosition, 0), mix(position, nextPosition, 1), mix(position, nextPosition, 2));
  look.set(mix(target, nextTarget, 0), mix(target, nextTarget, 1), mix(target, nextTarget, 2));
  camera.lookAt(look);
}

export function createStorySubtitles(world, root, label) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 176;
  const ink = canvas.getContext('2d');
  const texture = new CanvasTexture(canvas);
  const sprite = new Sprite(new SpriteMaterial({map: texture, depthTest: false, depthWrite: false}));
  sprite.scale.set(1.7, 0.292, 1);
  sprite.renderOrder = 200;
  sprite.visible = false;
  root.add(sprite);
  const direction = new Vector3();
  const eye = new Vector3();
  let previous;
  return function update(time) {
    const cue = dialogue.find(([start, end]) => time >= start && time < end);
    const immersive = world.renderer.xr.isPresenting;
    label.hidden = !cue || immersive;
    sprite.visible = Boolean(cue && immersive);
    if (cue && cue !== previous) {
      const [, , speaker, line] = cue;
      label.textContent = speaker + ' — ' + line;
      if (ink) {
        ink.fillStyle = '#111827';
        ink.fillRect(0, 0, 1024, 176);
        ink.fillStyle = '#f3d194';
        ink.font = 'bold 34px system-ui';
        ink.fillText(speaker, 42, 60);
        ink.fillStyle = '#fafafa';
        ink.font = '43px system-ui';
        ink.fillText(line, 42, 123, 935);
        texture.needsUpdate = true;
      }
    }
    previous = cue;
    if (sprite.visible) {
      const camera = world.renderer.xr.getCamera();
      camera.getWorldPosition(eye);
      camera.getWorldDirection(direction);
      sprite.position.copy(eye).addScaledVector(direction, 2.6);
      sprite.position.y -= 0.39;
    }
    return cue?.[2];
  };
}
