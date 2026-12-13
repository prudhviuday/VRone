export const rowdySpeed = 2.1;
export const heroSpeed = rowdySpeed * 1.2;
export const livesPerRowdy = 5;
export const respawnDelay = 15;

const bounds = {left: -29, right: 29, back: -22, front: 7};
const bestKey = 'vrone-warehouse-best';

export function keepInWarehouse(position) {
  position.x = Math.max(bounds.left, Math.min(bounds.right, position.x));
  position.z = Math.max(bounds.back, Math.min(bounds.front, position.z));
  return position;
}

function move(object, x, z, speed, delta) {
  const dx = x - object.position.x;
  const dz = z - object.position.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.01) return;
  const step = Math.min(distance, speed * delta);
  object.position.x += dx / distance * step;
  object.position.z += dz / distance * step;
  keepInWarehouse(object.position);
  object.rotation.y = Math.atan2(dx, dz);
}

function face(object, target) {
  object.rotation.y = Math.atan2(target.x - object.position.x, target.z - object.position.z);
}

const arenaRoute = [[2, -10], [-6, -6], [-10, -14], [0, -19], [12, -14], [11, -4], [0, 0]];

export function createWarehouseSurvival(actors, interaction, sound, storage) {
  const rowdies = new Map();
  let best = 0;
  try { best = Math.max(0, Number(storage?.getItem(bestKey)) || 0); } catch { /* storage is optional */ }

  let time, health, kills, wave, heroAttack, nextAttack, nextDamage, waypoint, waveAt, restartAt, lastSaved;
  let attackIndex, holdUntil;
  const score = () => Math.floor(time) + kills * 100;

  function saveBest() {
    best = Math.max(best, score());
    if (best === lastSaved) return;
    lastSaved = best;
    try { storage?.setItem(bestKey, String(best)); } catch { /* storage is optional */ }
  }

  function spawn(actor, index) {
    actor.object.position.set(3.8 + index * 1.5, 0, -11.2 - index * 0.9);
    actor.object.rotation.set(0, 0, 0);
    actor.object.visible = true;
    interaction.revive(actor);
  }

  function reset(hero) {
    if (time !== undefined) saveBest();
    time = kills = attackIndex = 0;
    health = 100;
    wave = 1;
    nextAttack = 1;
    nextDamage = 0;
    waypoint = 0;
    holdUntil = 0;
    heroAttack = waveAt = restartAt = Infinity;
    rowdies.clear();
    interaction.reset();
    hero.object.position.set(-2, 0, -8);
    hero.object.rotation.set(0, 0, 0);
    hero.object.visible = true;
    let index = 0;
    for (const actor of actors.values()) {
      rowdies.set(actor, {index, lives: livesPerRowdy, respawnAt: Infinity, attackAt: Infinity, nextAttack: 2 + index * 0.32});
      spawn(actor, index++);
    }
  }

  function update(delta, hero) {
    if (time === undefined) reset(hero);
    if (health <= 0) {
      restartAt -= delta;
      if (restartAt <= 0) reset(hero);
      return;
    }
    time += delta;
    const heroPosition = hero.object.position;
    let nearest;
    let distance = Infinity;
    for (const [actor, state] of rowdies) {
      if (interaction.isDown(actor)) {
        if (state.respawnAt === Infinity && state.lives > 0) {
          state.lives--;
          kills++;
          saveBest();
          if (state.lives > 0) state.respawnAt = time + respawnDelay;
        }
        if (time < state.respawnAt) {
          interaction.down(actor, time);
          continue;
        }
        spawn(actor, state.index);
        state.respawnAt = state.attackAt = Infinity;
        state.nextAttack = time + 0.8;
      }

      const position = actor.object.position;
      const gap = Math.hypot(heroPosition.x - position.x, heroPosition.z - position.z);
      if (gap < distance) { nearest = actor; distance = gap; }
      if (gap < 1.38 && time >= state.nextAttack) {
        state.attackAt = time;
        state.nextAttack = time + 2.05;
      }

      position.y = 0;
      actor.object.rotation.x = 0;
      const attackAge = time - state.attackAt;
      if (attackAge >= 0 && attackAge < 0.72) {
        face(actor.object, heroPosition);
        actor.motion.game('attack', attackAge, state.index);
        if (attackAge >= 0.25 && gap < 1.45 && time >= nextDamage) {
          nextDamage = time + 1.2;
          health = Math.max(0, health - 9);
          sound.meleeHit();
        }
      } else if (gap > 1.15) {
        const side = (state.index - 1.5) * 0.28;
        move(actor.object, heroPosition.x + side, heroPosition.z - side, rowdySpeed, delta);
        actor.motion.game('run', time, state.index);
      } else {
        face(actor.object, heroPosition);
        actor.motion.game('idle', time, state.index);
      }
      interaction.react(actor, time);
    }

    if (!health) {
      restartAt = 6;
      saveBest();
      if (!hero.motion.defeat(0.9)) hero.object.rotation.x = -Math.PI * 0.5;
      return;
    }

    if (nearest && distance < 1.5 && time >= nextAttack) {
      heroAttack = time;
      nextAttack = time + 1.75;
      attackIndex++;
      interaction.hitActor(nearest, time, 3);
      sound.meleeHit();
    }
    const attackAge = time - heroAttack;
    if (nearest && attackAge >= 0 && attackAge < 0.68) {
      face(hero.object, nearest.object.position);
      hero.motion.game('attack', attackAge, attackIndex);
    } else {
      const [x, z] = arenaRoute[waypoint];
      if (Math.hypot(x - heroPosition.x, z - heroPosition.z) < 0.4) {
        waypoint = (waypoint + 1) % arenaRoute.length;
        holdUntil = time + 0.8;
      }
      if (time < holdUntil) {
        if (nearest) face(hero.object, nearest.object.position);
        hero.motion.game('idle', time, 0);
      } else {
        move(hero.object, x, z, heroSpeed, delta);
        hero.motion.game('run', time, 0);
      }
    }

    if (rowdies.size && [...rowdies.values()].every(state => !state.lives)) {
      if (waveAt === Infinity) waveAt = time + 4;
      if (time >= waveAt) {
        wave++;
        waveAt = Infinity;
        for (const [actor, state] of rowdies) {
          state.lives = livesPerRowdy;
          state.respawnAt = state.attackAt = Infinity;
          state.nextAttack = time + 1;
          spawn(actor, state.index);
        }
      }
    }
    if (Math.floor(time) % 5 === 0) saveBest();
  }

  return {
    reset, update,
    get playing() { return health > 0; },
    get time() { return time ?? 0; },
    get summary() {
      return {health: health ?? 100, seconds: Math.floor(time ?? 0), kills: kills ?? 0,
        score: time === undefined ? 0 : score(), best: Math.max(best, time === undefined ? 0 : score()),
        wave: wave ?? 1, lives: [...rowdies.values()].reduce((sum, state) => sum + state.lives, 0),
        restart: health === 0 ? Math.ceil(restartAt) : 0};
    },
  };
}
