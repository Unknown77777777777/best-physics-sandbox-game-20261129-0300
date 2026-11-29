// Deterministic screenshot scenes (?shot=cover|collapse|toolbar|result).
// Each scene builds a fresh world from a fixed seed, advances it with fixed
// 1/120s steps (no wall-clock, no Math.random in the sim path), then draws
// exactly one frame. The headless screenshot captures that frame.
import { WORLD, PHYSICS } from './config.js';
import { createWorld, preloadExampleBridge, spawnTruck, spawnBall, addBeamBetween, addBeam } from './world.js';
import { stepPhysics, applyExplosion } from './physics.js';
import { ParticlePool } from './particles.js';
import { drawScene, makeCamera } from './render.js';
import { mulberry32 } from './random.js';

const SEED = 20261129;

function stepN(world, fx, opts, n, gustPhase = 0) {
  for (let i = 0; i < n; i++) {
    world.time += PHYSICS.dt;
    if (opts.playing) world.playTime += PHYSICS.dt;
    const gust = Math.sin((world.time + gustPhase) * 1.7) * 12 * (opts.wind / 100 || 0);
    stepPhysics(world, PHYSICS.dt, { ...opts, windGust: gust }, fx);
    fx.update(PHYSICS.dt);
  }
}

function baseWorld() {
  const world = createWorld();
  world.rng = mulberry32(SEED);
  preloadExampleBridge(world);
  return world;
}

function finish(world, fx, camera, ctx, view) {
  drawScene(ctx, world, fx, camera, view || {});
  document.title = 'Bridge Breaker — shot';
  return world;
}

export function runShot(name, ctx, canvas) {
  const camera = makeCamera(canvas);
  camera.fit(canvas.width, canvas.height);
  const fx = new ParticlePool();
  const opts = { playing: true, gravityScale: 1, wind: 0 };

  if (name === 'cover') {
    const world = baseWorld();
    // Truck mid-bridge after ~1.25s of driving; one diagonal cracked for dust.
    stepN(world, fx, opts, 150);
    const wood = world.constraints.filter((c) => c.alive && c.material === 'wood' && c.kind === 'beam');
    const cracked = wood[2];
    if (cracked) {
      cracked.alive = false;
      const a = world.particles[cracked.a];
      const b = world.particles[cracked.b];
      fx.burstDust((a.x + b.x) / 2, (a.y + b.y) / 2, 6);
      fx.burstDebris((a.x + b.x) / 2, (a.y + b.y) / 2, 0.4, 60, '#C98B4B');
    }
    stepN(world, fx, opts, 20);
    return finish(world, fx, camera, ctx, {});
  }

  if (name === 'collapse') {
    const world = baseWorld();
    stepN(world, fx, opts, 120);
    // Blow the middle of the bridge and cut the span apart, then let it fall.
    applyExplosion(world, 800, 560, 30000);
    fx.burstExplosion(800, 560);
    const span = world.constraints.filter((c) => c.alive && c.kind === 'beam');
    for (const c of span.slice(6, 26)) c.alive = false;
    const cables = world.constraints.filter((c) => c.alive && c.kind === 'cable');
    for (const c of cables.slice(0, 3)) c.alive = false;
    stepN(world, fx, opts, 240);
    stepN(world, fx, opts, 80);
    world.status = 'collapsed';
    world.statusMessage = 'COLLAPSED! The bridge gave way.';
    return finish(world, fx, camera, ctx, {});
  }

  if (name === 'toolbar') {
    const world = baseWorld();
    // Park the truck on the left cliff, clear the deck, build-mode ghost.
    world.trucks = [];
    world.constraints = world.constraints.filter((c) => c.kind === 'frame');
    spawnTruck(world, 300, WORLD.groundY - 30);
    // A half-built bridge: first three deck beams only.
    addBeam(world, 540, 560, 605, 560, 'wood');
    addBeam(world, 605, 560, 670, 560, 'wood');
    addBeam(world, 670, 560, 735, 560, 'steel');
    stepN(world, fx, { ...opts, playing: false }, 10);
    const ghost = { x1: 735, y1: 560, x2: 800, y2: 560, valid: true };
    return finish(world, fx, camera, ctx, { ghost });
  }

  if (name === 'result') {
    const world = baseWorld();
    // Truck already past the finish flag, bridge intact, banner up.
    const truck = world.trucks[0];
    if (truck) {
      const dx = 1240 - (world.particles[truck.wheels[0]].x + world.particles[truck.wheels[1]].x) / 2;
      for (const idx of [...truck.wheels, ...truck.body]) {
        const p = world.particles[idx];
        p.x += dx; p.px += dx;
        const isWheel = idx === truck.wheels[0] || idx === truck.wheels[1];
        const isBed = idx === truck.body[2];
        p.y = WORLD.groundY - (isWheel ? 17 : isBed ? 69 : 51);
        p.py = p.y;
      }
    }
    stepN(world, fx, { ...opts, playing: false }, 10);
    world.status = 'crossed';
    world.statusMessage = 'CROSSED! Bridge held 12.4s — truck crossed!';
    world.heldSeconds = 12.4;
    world.playTime = 12.4;
    return finish(world, fx, camera, ctx, {});
  }

  return null;
}
