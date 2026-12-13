import { Vector3 } from 'three';

export const fightDuration = 24;
export const skyCue = 18.25;
export const clamp = value => Math.max(0, Math.min(1, value));
export function ease(value) {
  const x = clamp(value);
  return x * x * (3 - 2 * x);
}

const leftDown = [0.24, -1, 0.1];
const rightDown = [-0.24, -1, 0.1];
const ready = [0, 0, 0, [-0.55, -0.75, 0.25], [-0.26, 0.55, 0.9],
  [0.55, -0.75, 0.25], [0.26, 0.55, 0.9]];
const idle = [0, 0, 0, rightDown, rightDown, leftDown, leftDown];
const sweepRight = [22, -9, 0, [-0.25, 0.06, 1], [0.05, 0.06, 1], ...ready.slice(5)];
const sweepLeft = [-22, 9, 0, ...ready.slice(3, 5), [0.25, 0.06, 1], [-0.05, 0.06, 1]];
const duck = [0, -15, 8, ...ready.slice(3), 34];
const reach = [-8, -8, 24, [-0.16, -1, 0.18], [-0.12, -1, 0.1], leftDown, leftDown, 54];
const raise = [-12, 14, -24, [-0.32, 1, 0.25], [-0.13, 1, 0.14], leftDown, leftDown];
export const strikes = [6.8, 8.8, 10.8, 12.8];
const hitPoses = [sweepRight, sweepLeft, sweepRight, sweepLeft];

export const heroFight = ['Warehouse confrontation', [
  [0, idle], [3.7, idle], [5.1, ready],
  ...strikes.flatMap((time, index) => [
    [time - 0.52, index === 2 ? duck : ready],
    [time - 0.12, hitPoses[index]], [time + 0.10, hitPoses[index]], [time + 0.58, ready],
  ]),
  [14, ready], [15.15, duck], [16.05, reach], [16.5, reach],
  [17.2, idle], [18, raise], [18.5, raise], [19.25, idle], [24, idle],
]];

const startMarks = [[3.5,-11.2],[4.6,-12.1],[5.3,-10.9],[6.4,-12.6]];
const fightMarks = [[0.38,-8.4],[0.2,-9.6],[-1.84,-9.15],[-1.47,-7.95]];
const exitMarks = [[14,-11],[13,-16],[-16,-12],[-15,-4.5]];
export const heroMark = [-0.78, -8.78];
export const pickupMark = [-1.46, -8.1];

export function moveRowdy(object, index, time) {
  const [startX, startZ] = startMarks[index];
  const [fightX, fightZ] = fightMarks[index];
  const [exitX, exitZ] = exitMarks[index];
  const hit = strikes[index];
  const approach = ease((time - 3.5 - index * 0.4) / (hit - 4.2 - index * 0.4));
  const stumble = ease((time - hit) / 0.6);
  const flee = clamp((time - (skyCue + 0.2 + index * 0.16)) / 3.9);
  const run = flee * flee * (2 - flee);
  const backX = fightX + Math.sign(fightX - heroMark[0]) * stumble * 0.8;
  const backZ = fightZ + Math.sign(fightZ - heroMark[1]) * stumble * 0.6;
  const x = startX + (backX - startX) * approach;
  const z = startZ + (backZ - startZ) * approach;
  const moving = approach > 0 && approach < 1;
  const running = flee > 0 && flee < 1;
  const phase = time * (running ? 17 : 10) + index;
  const gait = moving || running ? Math.abs(Math.sin(phase)) * (running ? 0.17 : 0.09) : 0;
  object.position.set(x + (exitX - x) * run, gait + Math.sin(stumble * Math.PI) * 0.23,
    z + (exitZ - z) * run);
  object.rotation.set(
    (running ? 0.16 : 0) - Math.sin(stumble * Math.PI) * 0.38,
    running ? Math.atan2(exitX - x, exitZ - z) : Math.atan2(heroMark[0] - x, heroMark[1] - z),
    (moving || running ? Math.sin(phase) * 0.09 : 0) + Math.sin(stumble * Math.PI) * 0.18,
  );
  object.visible = flee < 1;
}

const shots = [
  [0, [0.75,2.1,3.8], [0.6,1.22,-9]],
  [4.5, [3.1,1.65,-0.6], [0.15,1.13,-9]],
  [7.6, [1.1,1.6,-3.15], [-0.5,1.03,-8.9]],
  [10.5, [-2.9,1.48,-3.65], [-0.8,1.02,-8.75]],
  [13.7, [-3.6,1.82,-2], [-0.55,1.11,-8.8]],
  [16.3, [-1.4,1.4,-3.65], [-1.24,0.82,-8.46]],
  [18.25, [0.1,1.42,-3.9], [-1.1,1.67,-8.6]],
  [23.9, [0.75,2.1,3.8], [0.6,1.22,-9]],
];
const nextPosition = new Vector3();
const nextLook = new Vector3();
export function frameDesktop(camera, time, look) {
  const next = shots.findIndex(shot => shot[0] > time);
  const last = next < 0 ? shots.length - 1 : Math.max(0, next - 1);
  const [start, position, target] = shots[last];
  const [end, destination, nextTarget] = shots[next < 0 ? last : next];
  const weight = end === start ? 0 : ease((time - start) / (end - start));
  camera.position.fromArray(position).lerp(nextPosition.fromArray(destination), weight);
  look.fromArray(target).lerp(nextLook.fromArray(nextTarget), weight);
  camera.lookAt(look);
}
