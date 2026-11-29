// Verlet physics for Bridge Breaker.
// Particles carry current + previous position; constraints are distance links
// with a material break strain. Fixed timestep dt = 1/120, solver 10 passes.
import { PHYSICS, MATERIALS } from './config.js';

export function makeParticle(x, y, mass, fixed = false) {
  return {
    x, y, px: x, py: y,
    mass, invMass: fixed ? 0 : 1 / Math.max(mass, 0.001),
    fixed, radius: 4,
    sleep: 0, sleeping: false,
    dead: false,
  };
}

export function makeConstraint(a, b, rest, material, kind = 'beam') {
  const mat = MATERIALS[material] || MATERIALS.wood;
  return {
    a, b, rest, material, kind,
    stiffness: mat.stiffness,
    breakStrain: mat.breakStrain,
    tensionOnly: !!mat.tensionOnly,
    spring: !!mat.spring,
    alive: true,
    strain: 0,
  };
}

function particleSpeed(p, dt) {
  const vx = (p.x - p.px) / dt;
  const vy = (p.y - p.py) / dt;
  return Math.hypot(vx, vy);
}

export function verletStep(world, dt, opts) {
  const g = PHYSICS.gravity * (opts.gravityScale ?? 1);
  const wind = opts.wind ?? 0;
  const windGust = opts.windGust ?? 0;
  const accelX = wind + windGust;
  const maxV = PHYSICS.maxSpeed * dt;
  for (const p of world.particles) {
    if (p.fixed || p.dead || p.sleeping) continue;
    let vx = (p.x - p.px) * PHYSICS.damping;
    let vy = (p.y - p.py) * PHYSICS.damping;
    // Clamp velocity to the speed cap.
    const sp = Math.hypot(vx, vy);
    if (sp > maxV) {
      vx = (vx / sp) * maxV;
      vy = (vy / sp) * maxV;
    }
    p.px = p.x;
    p.py = p.y;
    p.x += vx + accelX * dt * dt;
    p.y += vy + g * dt * dt;
    // Clamp position to the world box.
    if (p.x < 0) { p.x = 0; p.px = p.x; }
    if (p.x > world.width) { p.x = world.width; p.px = p.x; }
    if (p.y < 0) { p.y = 0; p.py = p.y; }
    // Sleeping: near-zero kinetic energy for a while freezes the particle.
    const energy = (vx * vx + vy * vy) / (dt * dt);
    if (energy < PHYSICS.sleepEnergy) {
      p.sleep += 1;
      if (p.sleep > PHYSICS.sleepFrames) p.sleeping = true;
    } else {
      p.sleep = 0;
      p.sleeping = false;
    }
  }
  // Wake neighbours of anything that just moved fast (handled by solver use).
}

export function solveConstraints(world, iterations = PHYSICS.solverIterations) {
  const ps = world.particles;
  for (let it = 0; it < iterations; it++) {
    for (const c of world.constraints) {
      if (!c.alive) continue;
      const a = ps[c.a];
      const b = ps[c.b];
      if (!a || !b || a.dead || b.dead) continue;
      if (a.sleeping && b.sleeping) continue;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let dist = Math.hypot(dx, dy);
      if (dist < 0.0001) continue;
      const diff = dist - c.rest;
      // Cables only resist stretching, never compression.
      if (c.tensionOnly && diff < 0) continue;
      // Rubber behaves like a soft spring: partial correction only.
      const k = c.spring ? c.stiffness * 0.5 : c.stiffness;
      const wSum = a.invMass + b.invMass;
      if (wSum === 0) continue;
      const corr = (diff / dist) * k;
      const ax = (dx * corr * a.invMass) / wSum;
      const ay = (dy * corr * a.invMass) / wSum;
      const bx = (dx * corr * b.invMass) / wSum;
      const by = (dy * corr * b.invMass) / wSum;
      if (!a.fixed) { a.x += ax; a.y += ay; a.sleeping = false; a.sleep = 0; }
      if (!b.fixed) { b.x -= bx; b.y -= by; b.sleeping = false; b.sleep = 0; }
      c.strain = diff / c.rest;
    }
  }
  // Refresh strain values after the final pass for the renderer.
  for (const c of world.constraints) {
    if (!c.alive) continue;
    const a = ps[c.a];
    const b = ps[c.b];
    if (!a || !b) continue;
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    c.strain = (d - c.rest) / c.rest;
  }
}

// Snap every constraint whose strain passed its material limit.
// Returns the list of break events {x, y, material} for dust + debris.
export function breakStressedBeams(world, fx) {
  const events = [];
  for (const c of world.constraints) {
    if (!c.alive) continue;
    const over = c.kind === 'cable'
      ? c.strain > c.breakStrain
      : Math.abs(c.strain) > c.breakStrain;
    if (!over) continue;
    c.alive = false;
    const a = world.particles[c.a];
    const b = world.particles[c.b];
    if (a && b) {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      events.push({ x: mx, y: my, material: c.material, angle: Math.atan2(b.y - a.y, b.x - a.x), len: c.rest });
      if (fx) fx.burstDust(mx, my, 3 + Math.floor(Math.random() * 4));
    }
  }
  if (events.length > 0) world.collapseAt = world.time;
  return events;
}

export function applyExplosion(world, cx, cy, power = PHYSICS.explosionPower) {
  const r = PHYSICS.explosionRadius;
  for (const p of world.particles) {
    if (p.fixed || p.dead) continue;
    const dx = p.x - cx;
    const dy = p.y - cy;
    const d = Math.hypot(dx, dy);
    if (d > r || d < 1) continue;
    const fall = 1 - d / r;
    const push = (power * fall * fall) / p.mass;
    const nx = dx / d;
    const ny = dy / d;
    // Radial impulse: shift previous position opposite the push direction.
    const dt = PHYSICS.dt;
    p.px -= nx * push * dt * dt * 60;
    p.py -= ny * push * dt * dt * 60;
    p.sleeping = false;
    p.sleep = 0;
  }
}

export function applyWind(world, windAccel, dt) {
  // Wind is folded into verletStep via accelX; this helper exists for gusts.
  return windAccel;
}

export function applyEarthquake(world, rng) {
  const strength = 900 + rng() * 500;
  for (const p of world.particles) {
    if (p.fixed || p.dead) continue;
    const dir = rng() > 0.5 ? 1 : -1;
    const dt = PHYSICS.dt;
    p.px -= dir * strength * dt * dt * 8;
    p.sleeping = false;
    p.sleep = 0;
  }
  return strength;
}

// Collide particles against static ground segments (capsule/line collision)
// with a little friction and restitution. Segments: {x1,y1,x2,y2}.
export function collideWithGround(world) {
  const friction = 0.92;
  const restitution = 0.15;
  for (const p of world.particles) {
    if (p.fixed || p.dead) continue;
    for (const s of world.segments) {
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      const len2 = dx * dx + dy * dy || 1;
      let t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = s.x1 + dx * t;
      const cy = s.y1 + dy * t;
      let ox = p.x - cx;
      let oy = p.y - cy;
      const d = Math.hypot(ox, oy);
      const r = p.radius + 2;
      if (d >= r || d < 0.0001) continue;
      ox /= d; oy /= d;
      p.x = cx + ox * r;
      p.y = cy + oy * r;
      // Bounce a little, damp the tangential slide.
      const vx = p.x - p.px;
      const vy = p.y - p.py;
      const vn = vx * ox + vy * oy;
      if (vn < 0) {
        p.px = p.x - (vx - vn * ox * (1 + restitution)) * friction;
        p.py = p.y - (vy - vn * oy * (1 + restitution)) * friction;
      }
    }
  }
}

export function stepPhysics(world, dt, opts, fx) {
  verletStep(world, dt, opts);
  solveConstraints(world, PHYSICS.solverIterations);
  collideWithGround(world);
  collideWithBeams(world);
  const events = breakStressedBeams(world, fx);
  // Truck wheels: motor drive while playing.
  if (opts.playing) driveTrucks(world, dt);
  return events;
}

// Wheels (and balls) rest on live beams: treat each beam as a capsule
// segment so the truck can actually drive across the bridge instead of
// falling through the deck.
function collideWithBeams(world) {
  const friction = 0.94;
  const restitution = 0.05;
  const rollers = [];
  for (const truck of world.trucks) {
    if (truck.dead) continue;
    for (const wi of truck.wheels) rollers.push(world.particles[wi]);
  }
  for (const ball of world.balls) rollers.push(world.particles[ball.particle]);
  for (const p of rollers) {
    if (!p || p.dead || p.fixed) continue;
    for (const c of world.constraints) {
      if (!c.alive || c.kind !== 'beam') continue;
      const a = world.particles[c.a];
      const b = world.particles[c.b];
      if (!a || !b || a.dead || b.dead) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy || 1;
      let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = a.x + dx * t;
      const cy = a.y + dy * t;
      let ox = p.x - cx;
      let oy = p.y - cy;
      const d = Math.hypot(ox, oy);
      const r = p.radius + 3;
      if (d >= r || d < 0.0001) continue;
      ox /= d; oy /= d;
      p.x = cx + ox * r;
      p.y = cy + oy * r;
      const vx = p.x - p.px;
      const vy = p.y - p.py;
      const vn = vx * ox + vy * oy;
      if (vn < 0) {
        p.px = p.x - (vx - vn * ox * (1 + restitution)) * friction;
        p.py = p.y - (vy - vn * oy * (1 + restitution)) * friction;
      }
    }
  }
}

function driveTrucks(world, dt) {
  for (const truck of world.trucks) {
    if (truck.dead) continue;
    for (const wi of truck.wheels) {
      const w = world.particles[wi];
      if (!w || w.dead) continue;
      // Forward push on the wheel's previous position = torque.
      w.px -= 26 * dt * dt * 60 * 0.55;
      w.rotation = (w.rotation || 0) + 0.35;
    }
  }
}

export function speedOf(p, dt) {
  return particleSpeed(p, dt);
}
