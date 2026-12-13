export const rowdySpeed = 2.1;
export const heroSpeed = rowdySpeed * 1.2;
export const livesPerRowdy = 5;
export const respawnDelay = 15;

const bounds = { left: -29, right: 29, back: -22, front: 7 };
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

const arenaRoute = [
  [-20, -10], [-13, -5], [-5, -3], [5, -4],
  [18, -7], [23, -14], [14, -19], [2, -19],
  [-12, -18], [-23, -15],
];

export function createWarehouseSurvival(actors, interaction, sound, storage) {
  const rowdies = new Map();
  let best = 0;
  try {
    best = Math.max(0, Number(storage?.getItem(bestKey)) || 0);
  } catch { /* storage is optional */ }

  let time, health, kills, wave, heroAttack, nextAttack, nextDamage;
  let waypoint, waveAt, lastSaved, attackIndex, holdUntil, gameOver;
  const score = () => Math.floor(time) + kills * 100;

  function saveBest() {
    const current = score();
    if (current > best) best = current;
    if (best === lastSaved) return;
    lastSaved = best;
    try { storage?.setItem(bestKey, String(best)); } catch { /* storage is optional */ }
  }

  function spawn(actor, index) {
    const angle = (index / Math.max(1, actors.size)) * Math.PI * 2;
    actor.object.position.set(
      Math.max(bounds.left + 3, Math.min(bounds.right - 3, Math.cos(angle) * 13)),
      0,
      Math.max(bounds.back + 3, Math.min(bounds.front - 3, -10 + Math.sin(angle) * 7)),
    );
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
    heroAttack = waveAt = Infinity;
    gameOver = false;
    rowdies.clear();
    interaction.reset();
    hero.object.position.set(-2, 0, -8);
    keepInWarehouse(hero.object.position);
    hero.object.rotation.set(0, 0, 0);
    hero.object.visible = true;
    let index = 0;
    for (const actor of actors.values()) {
      rowdies.set(actor, {
        index, lives: livesPerRowdy, respawnAt: Infinity,
        attackAt: Infinity, nextAttack: 2 + index * 0.32, damagedThisAttack: false,
      });
      spawn(actor, index++);
    }
  }

  function update(delta, hero) {
    if (time === undefined) reset(hero);
    if (gameOver) return;

    time += delta;
    const heroPosition = keepInWarehouse(hero.object.position);
    let nearest;
    let nearestDistance = Infinity;

    for (const [actor, state] of rowdies) {
      const isDown = interaction.isDown(actor);
      if (isDown) {
        if (state.respawnAt === Infinity && state.lives > 0) {
          state.lives--;
          kills++;
          state.respawnAt = state.lives > 0 ? time + respawnDelay : Infinity;
          saveBest();
        }
        if (time < state.respawnAt || state.lives === 0) {
          interaction.down(actor, time);
          continue;
        }
        spawn(actor, state.index);
        state.respawnAt = state.attackAt = Infinity;
        state.nextAttack = time + 0.8;
        state.damagedThisAttack = false;
      }

      const position = keepInWarehouse(actor.object.position);
      const gap = Math.hypot(heroPosition.x - position.x, heroPosition.z - position.z);
      if (gap < nearestDistance) {
        nearest = actor;
        nearestDistance = gap;
      }

      if (gap < 1.55 && time >= state.nextAttack) {
        state.attackAt = time;
        state.nextAttack = time + 2.05;
        state.damagedThisAttack = false;
      }

      position.y = 0;
      actor.object.rotation.x = 0;
      const attackAge = time - state.attackAt;
      if (attackAge >= 0 && attackAge < 0.72) {
        face(actor.object, heroPosition);
        actor.motion.game('attack', attackAge, state.index);
        if (attackAge >= 0.25 && gap < 1.62 && !state.damagedThisAttack && time >= nextDamage) {
          nextDamage = time + 0.72;
          state.damagedThisAttack = true;
          health = Math.max(0, health - 9);
          sound.meleeHit();
        }
      } else if (gap > 1.18) {
        const side = (state.index - (actors.size - 1) / 2) * 0.34;
        move(actor.object, heroPosition.x + side, heroPosition.z - side, rowdySpeed, delta);
        actor.motion.game('run', time, state.index);
      } else {
        face(actor.object, heroPosition);
        actor.motion.game('idle', time, state.index);
      }
      interaction.react(actor, time);
    }

    if (health <= 0) {
      gameOver = true;
      saveBest();
      if (!hero.motion.defeat(0.9)) hero.object.rotation.x = -Math.PI * 0.5;
      return;
    }

    // The hero actively hunts the nearest standing rowdy. When all rowdies are
    // temporarily down, he patrols the warehouse instead of freezing in place.
    const attackAge = time - heroAttack;
    if (nearest && nearestDistance <= 1.62 && attackAge >= 0 && attackAge < 0.68) {
      face(hero.object, nearest.object.position);
      hero.motion.game('attack', attackAge, attackIndex);
    } else if (nearest && nearestDistance <= 1.62) {
      face(hero.object, nearest.object.position);
      hero.motion.game('idle', time, 0);
      if (time >= nextAttack) {
        heroAttack = time;
        nextAttack = time + 1.28;
        attackIndex++;
        interaction.hitActor(nearest, time, 3);
        sound.meleeHit();
      }
    } else if (nearest) {
      move(hero.object, nearest.object.position.x, nearest.object.position.z, heroSpeed, delta);
      hero.motion.game('run', time, attackIndex);
    } else {
      const [x, z] = arenaRoute[waypoint];
      if (Math.hypot(x - heroPosition.x, z - heroPosition.z) < 0.55) {
        waypoint = (waypoint + 1) % arenaRoute.length;
        holdUntil = time + 0.35;
      }
      if (time < holdUntil) {
        hero.motion.game('idle', time, 0);
      } else {
        move(hero.object, x, z, heroSpeed, delta);
        hero.motion.game('run', time, 0);
      }
    }
    keepInWarehouse(hero.object.position);

    // Once every rowdy has exhausted all five lives, start another wave.
    if (rowdies.size && [...rowdies.values()].every(state => state.lives === 0)) {
      if (waveAt === Infinity) waveAt = time + 4;
      if (time >= waveAt) {
        wave++;
        waveAt = Infinity;
        for (const [actor, state] of rowdies) {
          state.lives = livesPerRowdy;
          state.respawnAt = state.attackAt = Infinity;
          state.nextAttack = time + 1;
          state.damagedThisAttack = false;
          spawn(actor, state.index);
        }
      }
    }
    if (Math.floor(time) % 5 === 0) saveBest();
  }

  return {
    reset,
    update,
    get playing() { return !gameOver; },
    get time() { return time ?? 0; },
    get summary() {
      return {
        health: health ?? 100,
        seconds: Math.floor(time ?? 0),
        kills: kills ?? 0,
        score: time === undefined ? 0 : score(),
        best: Math.max(best, time === undefined ? 0 : score()),
        wave: wave ?? 1,
        lives: [...rowdies.values()].reduce((sum, state) => sum + state.lives, 0),
        gameOver: Boolean(gameOver),
      };
    },
  };
}
