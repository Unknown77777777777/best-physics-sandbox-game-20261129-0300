// World: cliffs, anchors, beams, joints, vehicles and win/lose checks.
import { WORLD, MATERIALS, LIMITS } from './config.js';
import { makeParticle, makeConstraint } from './physics.js';
import { mulberry32 } from './random.js';

export function createWorld() {
  const world = {
    width: WORLD.width,
    height: WORLD.height,
    particles: [],
    constraints: [],
    segments: [], // static ground: {x1,y1,x2,y2}
    anchors: [], // fixed joint points: {x, y, particle}
    trucks: [],
    balls: [],
    boxes: [],
    bombs: [],
    time: 0,
    playTime: 0,
    playing: true,
    status: 'building', // building | crossed | collapsed
    statusMessage: '',
    collapseAt: -1,
    heldSeconds: 0,
    rng: mulberry32(20261129),
  };
  buildGround(world);
  return world;
}

function buildGround(world) {
  const g = WORLD.groundY;
  const L = WORLD.gapLeft;
  const R = WORLD.gapRight;
  // Ground tops (left + right cliffs) and cliff faces + outer walls.
  world.segments.push(
    { x1: -40, y1: g, x2: L, y2: g },
    { x1: R, y1: g, x2: WORLD.width + 40, y2: g },
    { x1: L, y1: g, x2: L, y2: WORLD.height },
    { x1: R, y1: g, x2: R, y2: WORLD.height },
    { x1: -40, y1: WORLD.height, x2: WORLD.width + 40, y2: WORLD.height },
  );
  // Anchor bolts: cliff edges, under the cliffs, and two high posts.
  const anchorPts = [
    [L, g], [R, g],
    [L - 70, g], [R + 70, g],
    [L, g + 90], [R, g + 90],
    [L - 130, g - 70], [R + 130, g - 70],
  ];
  for (const [x, y] of anchorPts) {
    const p = makeParticle(x, y, 1, true);
    p.radius = 6;
    world.particles.push(p);
    world.anchors.push({ x, y, particle: world.particles.length - 1 });
  }
}

export function findAnchorNear(world, x, y, radius = WORLD.snapRadius) {
  let best = null;
  let bestD = radius;
  for (const a of world.anchors) {
    const d = Math.hypot(a.x - x, a.y - y);
    if (d < bestD) { bestD = d; best = a; }
  }
  return best;
}

export function findJointNear(world, x, y, radius = WORLD.snapRadius) {
  let best = null;
  let bestD = radius;
  for (let i = 0; i < world.particles.length; i++) {
    const p = world.particles[i];
    if (p.dead || p.fixed) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = { index: i, x: p.x, y: p.y }; }
  }
  return best;
}

export function addJoint(world, x, y) {
  const p = makeParticle(x, y, 1);
  world.particles.push(p);
  return world.particles.length - 1;
}

// Add a beam (or cable) between two points. Endpoints snap to an existing
// joint/anchor when close, otherwise a fresh joint is created.
export function addBeam(world, x1, y1, x2, y2, material = 'wood') {
  if (world.constraints.length >= LIMITS.maxConstraints) return null;
  if (world.particles.length + 2 > LIMITS.maxParticles) return null;
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 8 || len > WORLD.maxBeamLength + 60) return null;
  const snapA = findAnchorNear(world, x1, y1) || findJointNear(world, x1, y1);
  const snapB = findAnchorNear(world, x2, y2) || findJointNear(world, x2, y2);
  const ia = snapA ? snapA.particle ?? snapA.index : addJoint(world, x1, y1);
  const ib = snapB ? snapB.particle ?? snapB.index : addJoint(world, x2, y2);
  if (ia === ib) return null;
  const rest = Math.hypot(
    world.particles[ib].x - world.particles[ia].x,
    world.particles[ib].y - world.particles[ia].y,
  );
  const kind = material === 'cable' ? 'cable' : 'beam';
  const c = makeConstraint(ia, ib, rest, material, kind);
  world.constraints.push(c);
  return c;
}

export function removeBeamAt(world, x, y, radius = 14) {
  let best = -1;
  let bestD = radius;
  for (let i = 0; i < world.constraints.length; i++) {
    const c = world.constraints[i];
    if (!c.alive) continue;
    const a = world.particles[c.a];
    const b = world.particles[c.b];
    const d = pointSegDist(x, y, a.x, a.y, b.x, b.y);
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best >= 0) {
    world.constraints[best].alive = false;
    return true;
  }
  return false;
}

function pointSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
}

// ---- Vehicles & spawns ----

export function spawnTruck(world, x = 300, y = WORLD.groundY - 30) {
  // Two wheels + chassis: 4 particles, rigid frame + axle links.
  const wheelR = 17;
  const wx1 = x - 34;
  const wx2 = x + 34;
  const wy = y;
  const p = (px, py, m, r) => {
    const pt = makeParticle(px, py, m);
    pt.radius = r;
    world.particles.push(pt);
    return world.particles.length - 1;
  };
  const w1 = p(wx1, wy, 2.2, wheelR);
  const w2 = p(wx2, wy, 2.2, wheelR);
  const c1 = p(wx1, wy - 34, 1.4, 5);
  const c2 = p(wx2, wy - 34, 1.4, 5);
  const c3 = p(x, wy - 52, 1.0, 5);
  const links = [
    [w1, c1], [w2, c2], [c1, c2], [c1, c3], [c2, c3],
    [w1, c2], [w2, c1], // cross-brace so the frame holds its shape
    [w1, w2],
  ];
  for (const [a, b] of links) {
    const pa = world.particles[a];
    const pb = world.particles[b];
    const rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    const c = makeConstraint(a, b, rest, 'steel', 'frame');
    c.breakStrain = 0.5;
    world.constraints.push(c);
  }
  const truck = { wheels: [w1, w2], body: [c1, c2, c3], x, dead: false, crossed: false };
  world.trucks.push(truck);
  return truck;
}

export function spawnBall(world, x, y, r = 16) {
  const p = makeParticle(x, y, 1.6);
  p.radius = r;
  world.particles.push(p);
  const ball = { particle: world.particles.length - 1, radius: r };
  world.balls.push(ball);
  return ball;
}

export function spawnBox(world, x, y, size = 34) {
  const h = size / 2;
  const idx = [];
  for (const [dx, dy] of [[-h, -h], [h, -h], [h, h], [-h, h]]) {
    const p = makeParticle(x + dx, y + dy, 1.2);
    p.radius = 5;
    world.particles.push(p);
    idx.push(world.particles.length - 1);
  }
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
  for (const [a, b] of edges) {
    const pa = world.particles[idx[a]];
    const pb = world.particles[idx[b]];
    const rest = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    world.constraints.push(makeConstraint(idx[a], idx[b], rest, 'concrete', 'frame'));
  }
  const box = { corners: idx, size };
  world.boxes.push(box);
  return box;
}

export function spawnBomb(world, x, y) {
  const p = makeParticle(x, y, 1.4);
  p.radius = 12;
  world.particles.push(p);
  const bomb = { particle: world.particles.length - 1, armed: true, exploded: false };
  world.bombs.push(bomb);
  return bomb;
}

// ---- Example bridge (pre-loaded on frame one) ----

export function preloadExampleBridge(world) {
  const g = WORLD.groundY;
  const L = WORLD.gapLeft;
  const R = WORLD.gapRight;
  const deckY = g;
  const lowY = g + 64;
  const step = 65;
  const deck = [];
  const low = [];
  // Deck joints + lower chord joints.
  for (let x = L; x <= R; x += step) {
    deck.push(addJoint(world, x, deckY));
    low.push(addJoint(world, x, lowY));
  }
  // Deck beams: steel across the whole span (the deck carries the truck).
  for (let i = 0; i < deck.length - 1; i++) {
    addBeamBetween(world, deck[i], deck[i + 1], 'steel');
  }
  // Lower chord + verticals + diagonals (wood truss).
  for (let i = 0; i < low.length - 1; i++) {
    addBeamBetween(world, low[i], low[i + 1], 'wood');
    addBeamBetween(world, deck[i], low[i], 'wood');
    if (i < deck.length - 1) addBeamBetween(world, deck[i + 1], low[i], 'steel');
  }
  addBeamBetween(world, deck[deck.length - 1], low[low.length - 1], 'wood');
  // Cables from the high post anchors down to the deck.
  const postL = world.anchors.find((a) => a.x === L - 130);
  const postR = world.anchors.find((a) => a.x === R + 130);
  if (postL) {
    for (const j of [deck[1], deck[2], deck[3]]) addBeamBetween(world, postL.particle, j, 'cable');
  }
  if (postR) {
    for (const j of [deck[deck.length - 2], deck[deck.length - 3], deck[deck.length - 4]]) {
      addBeamBetween(world, postR.particle, j, 'cable');
    }
  }
  // Tie the deck ends to the cliff-edge anchors.
  const edgeL = world.anchors.find((a) => a.x === L && a.y === g);
  const edgeR = world.anchors.find((a) => a.x === R && a.y === g);
  if (edgeL) addBeamBetween(world, edgeL.particle, deck[0], 'steel');
  if (edgeR) addBeamBetween(world, edgeR.particle, deck[deck.length - 1], 'steel');
  // A truck already rolling across it.
  spawnTruck(world, 330, g - 30);
}

export function addBeamBetween(world, ia, ib, material) {
  if (ia === ib) return null;
  const a = world.particles[ia];
  const b = world.particles[ib];
  const rest = Math.hypot(b.x - a.x, b.y - a.y);
  const kind = material === 'cable' ? 'cable' : 'beam';
  const c = makeConstraint(ia, ib, rest, material, kind);
  world.constraints.push(c);
  return c;
}

// ---- Win / lose ----

export function checkWinLose(world) {
  if (world.status !== 'building') return world.status;
  const g = WORLD.groundY;
  for (const truck of world.trucks) {
    if (truck.dead || truck.crossed) continue;
    const w = world.particles[truck.wheels[0]];
    const w2 = world.particles[truck.wheels[1]];
    if (!w || !w2) continue;
    const cx = (w.x + w2.x) / 2;
    const cy = (w.y + w2.y) / 2;
    if (cx > WORLD.finishX && cy < g + 40) {
      truck.crossed = true;
      world.status = 'crossed';
      world.statusMessage = `CROSSED! Bridge held ${world.playTime.toFixed(1)}s — truck crossed!`;
      world.heldSeconds = world.playTime;
      return world.status;
    }
    if (cy > g + 120 || cy > WORLD.killY) {
      truck.dead = true;
      world.status = 'collapsed';
      world.statusMessage = 'COLLAPSED! The truck fell into the gorge.';
      return world.status;
    }
  }
  // Collapse: a large share of bridge constraints broken while a truck is out.
  const bridge = world.constraints.filter((c) => c.kind === 'beam' || c.kind === 'cable');
  const broken = bridge.filter((c) => !c.alive).length;
  if (bridge.length > 10 && broken > bridge.length * 0.55 && world.trucks.length > 0) {
    const anyAlive = world.trucks.some((t) => !t.dead);
    if (anyAlive) {
      world.status = 'collapsed';
      world.statusMessage = 'COLLAPSED! The bridge gave way.';
      return world.status;
    }
  }
  return world.status;
}

export function resetWorld(world, fx) {
  const keep = world.rng;
  const fresh = createWorld();
  fresh.rng = keep;
  // Swap contents in place so references held by UI/input stay valid.
  for (const k of Object.keys(world)) delete world[k];
  Object.assign(world, fresh);
  if (fx) fx.clear();
  preloadExampleBridge(world);
}

export function worldStats(world) {
  const joints = world.particles.filter((p) => !p.fixed && !p.dead).length;
  const beams = world.constraints.filter((c) => c.alive).length;
  return {
    joints,
    beams,
    particles: world.particles.filter((p) => !p.dead).length,
    broken: world.constraints.filter((c) => !c.alive).length,
  };
}

export function serializeBridge(world) {
  const beams = world.constraints
    .filter((c) => c.alive && (c.kind === 'beam' || c.kind === 'cable'))
    .map((c) => {
      const a = world.particles[c.a];
      const b = world.particles[c.b];
      return {
        x1: Math.round(a.x), y1: Math.round(a.y),
        x2: Math.round(b.x), y2: Math.round(b.y),
        material: c.material,
      };
    });
  return JSON.stringify({ beams });
}

export function deserializeBridge(world, json) {
  try {
    const data = JSON.parse(json);
    if (!data || !Array.isArray(data.beams)) return false;
    for (const b of data.beams) {
      addBeam(world, b.x1, b.y1, b.x2, b.y2, MATERIALS[b.material] ? b.material : 'wood');
    }
    return true;
  } catch {
    return false;
  }
}
