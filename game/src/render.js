// Renderer: one 2D canvas, palette from config, stress-coloured beams,
// dust/debris, truck with spinning wheels, finish flag, result banner.
import { PALETTE, WORLD, MATERIALS } from './config.js';

export function makeCamera(canvas) {
  return {
    x: 0, y: 0, zoom: 1,
    fit(canvasW, canvasH) {
      this.zoom = Math.min(canvasW / WORLD.width, canvasH / WORLD.height);
      this.x = (WORLD.width - canvasW / this.zoom) / 2;
      this.y = (WORLD.height - canvasH / this.zoom) / 2;
    },
  };
}

export function worldToScreen(camera, x, y) {
  return { x: (x - camera.x) * camera.zoom, y: (y - camera.y) * camera.zoom };
}

export function screenToWorld(camera, x, y) {
  return { x: x / camera.zoom + camera.x, y: y / camera.zoom + camera.y };
}

function stressColor(strain, kind) {
  const s = kind === 'cable' ? Math.max(0, strain) : Math.abs(strain);
  if (s < 0.04) return PALETTE.stressLow;
  if (s < 0.10) return PALETTE.stressMid;
  return PALETTE.stressHigh;
}

export function drawScene(ctx, world, fx, camera, view) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  // Background gradient + grid.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, PALETTE.bgTop);
  grad.addColorStop(1, PALETTE.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = PALETTE.grid;
  ctx.lineWidth = 1;
  const gs = WORLD.grid * camera.zoom;
  const ox = -camera.x * camera.zoom % gs;
  const oy = -camera.y * camera.zoom % gs;
  ctx.beginPath();
  for (let x = ox; x < W; x += gs) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = oy; y < H; y += gs) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();

  ctx.save();
  ctx.translate(-camera.x * camera.zoom, -camera.y * camera.zoom);
  ctx.scale(camera.zoom, camera.zoom);
  drawCliffs(ctx, world);
  drawFlag(ctx, world);
  drawBeams(ctx, world);
  drawJoints(ctx, world);
  drawBalls(ctx, world);
  drawBoxes(ctx, world);
  drawBombs(ctx, world);
  drawTrucks(ctx, world);
  drawFx(ctx, fx);
  if (view && view.ghost) drawGhostPreview(ctx, view.ghost);
  if (view && view.explosions) {
    for (const e of view.explosions) drawExplosionRing(ctx, e);
  }
  ctx.restore();

  // Result banner (screen space, always readable; below the bridge panel).
  if (world.status === 'crossed' || world.status === 'collapsed') {
    const ok = world.status === 'crossed';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = ok ? PALETTE.stressLow : PALETTE.stressHigh;
    ctx.fillText(ok ? 'CROSSED!' : 'COLLAPSED!', W / 2, 150);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(world.statusMessage, W / 2, 180);
  }
}

function drawCliffs(ctx, world) {
  const g = WORLD.groundY;
  const L = WORLD.gapLeft;
  const R = WORLD.gapRight;
  ctx.fillStyle = PALETTE.cliff;
  ctx.fillRect(-60, g, L + 60, WORLD.height - g + 60);
  ctx.fillRect(R, g, WORLD.width - R + 60, WORLD.height - g + 60);
  // Textured cliff faces: horizontal strata lines.
  ctx.strokeStyle = PALETTE.cliffEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let y = g + 26; y < WORLD.height; y += 34) {
    ctx.moveTo(-40, y); ctx.lineTo(L - 8, y);
    ctx.moveTo(R + 8, y); ctx.lineTo(WORLD.width + 40, y);
  }
  ctx.stroke();
  // Grassy top edge.
  ctx.strokeStyle = '#3D7A4A';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-40, g); ctx.lineTo(L, g);
  ctx.moveTo(R, g); ctx.lineTo(WORLD.width + 40, g);
  ctx.stroke();
  // Anchors: bolt circles.
  for (const a of world.anchors) {
    ctx.fillStyle = PALETTE.anchor;
    ctx.beginPath(); ctx.arc(a.x, a.y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7A5B1E';
    ctx.beginPath(); ctx.arc(a.x, a.y, 3, 0, Math.PI * 2); ctx.fill();
  }
  // Gorge warning chevrons on the cliff faces.
  ctx.fillStyle = '#5A3A2A';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('GAP 520px', (L + R) / 2, g + 90);
}

function drawFlag(ctx, world) {
  const fx = WORLD.finishX;
  const g = WORLD.groundY;
  ctx.strokeStyle = '#E6EDF3';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(fx, g); ctx.lineTo(fx, g - 64); ctx.stroke();
  ctx.fillStyle = PALETTE.flag;
  ctx.beginPath();
  ctx.moveTo(fx, g - 64); ctx.lineTo(fx + 34, g - 52); ctx.lineTo(fx, g - 40);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FINISH', fx + 4, g + 20);
}

function drawBeams(ctx, world) {
  for (const c of world.constraints) {
    if (!c.alive) continue;
    if (c.kind === 'frame') continue;
    const a = world.particles[c.a];
    const b = world.particles[c.b];
    if (!a || !b || a.dead || b.dead) continue;
    const mat = MATERIALS[c.material] || MATERIALS.wood;
    if (c.kind === 'cable') {
      ctx.strokeStyle = mat.color;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      continue;
    }
    // Beam: material colour body + stress-coloured core line.
    ctx.strokeStyle = mat.color;
    ctx.lineWidth = mat.width;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.strokeStyle = stressColor(c.strain, c.kind);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
}

function drawJoints(ctx, world) {
  ctx.fillStyle = '#E6EDF3';
  for (const p of world.particles) {
    if (p.dead || p.fixed) continue;
    // Only draw joints that belong to a live beam.
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill();
  }
}

function drawTrucks(ctx, world) {
  for (const truck of world.trucks) {
    if (truck.dead) continue;
    const ps = world.particles;
    const w1 = ps[truck.wheels[0]];
    const w2 = ps[truck.wheels[1]];
    const c1 = ps[truck.body[0]];
    const c2 = ps[truck.body[1]];
    const c3 = ps[truck.body[2]];
    if (!w1 || !w2 || !c1 || !c2) continue;
    // Wheel trails: short fading dashes behind each wheel.
    ctx.strokeStyle = 'rgba(230,237,243,0.35)';
    ctx.lineWidth = 2;
    for (const w of [w1, w2]) {
      ctx.beginPath();
      ctx.moveTo(w.x - 26, w.y + 4);
      ctx.lineTo(w.x - 6, w.y + 2);
      ctx.stroke();
    }
    // Chassis + cargo bed.
    ctx.fillStyle = PALETTE.truckBody;
    ctx.beginPath();
    ctx.moveTo(c1.x - 8, c1.y + 14);
    ctx.lineTo(c2.x + 8, c2.y + 14);
    ctx.lineTo(c2.x + 8, c2.y - 16);
    ctx.lineTo(c1.x - 8, c1.y - 16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = PALETTE.truckBed;
    if (c3) {
      ctx.beginPath();
      ctx.moveTo(c1.x, c1.y - 16);
      ctx.lineTo(c2.x, c2.y - 16);
      ctx.lineTo(c2.x, c3.y - 6);
      ctx.lineTo(c1.x, c3.y - 6);
      ctx.closePath(); ctx.fill();
    }
    // Wheels: dark tyre + spokes that spin with rotation.
    for (const w of [w1, w2]) {
      ctx.fillStyle = '#16181D';
      ctx.beginPath(); ctx.arc(w.x, w.y, 17, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8FA3B8';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(w.x, w.y, 17, 0, Math.PI * 2); ctx.stroke();
      const rot = w.rotation || 0;
      ctx.strokeStyle = '#E6EDF3';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w.x - Math.cos(rot) * 12, w.y - Math.sin(rot) * 12);
      ctx.lineTo(w.x + Math.cos(rot) * 12, w.y + Math.sin(rot) * 12);
      ctx.moveTo(w.x - Math.cos(rot + 1.57) * 12, w.y - Math.sin(rot + 1.57) * 12);
      ctx.lineTo(w.x + Math.cos(rot + 1.57) * 12, w.y + Math.sin(rot + 1.57) * 12);
      ctx.stroke();
      ctx.fillStyle = '#4DA3FF';
      ctx.beginPath(); ctx.arc(w.x, w.y, 4, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawBalls(ctx, world) {
  for (const ball of world.balls) {
    const p = world.particles[ball.particle];
    if (!p || p.dead) continue;
    ctx.fillStyle = '#4DA3FF';
    ctx.beginPath(); ctx.arc(p.x, p.y, ball.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#E6EDF3';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, ball.radius, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawBoxes(ctx, world) {
  for (const box of world.boxes) {
    const pts = box.corners.map((i) => world.particles[i]).filter(Boolean);
    if (pts.length < 4 || pts.some((p) => p.dead)) continue;
    ctx.fillStyle = 'rgba(154,160,166,0.85)';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath(); ctx.fill();
  }
}

function drawBombs(ctx, world) {
  for (const bomb of world.bombs) {
    const p = world.particles[bomb.particle];
    if (!p || p.dead || bomb.exploded) continue;
    ctx.fillStyle = '#1B1E24';
    ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#FF4D4D';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#FFC93C';
    ctx.beginPath(); ctx.arc(p.x, p.y - 14, 3, 0, Math.PI * 2); ctx.fill();
  }
}

function drawFx(ctx, fx) {
  if (!fx) return;
  for (const p of fx.items) {
    const alpha = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'ring') {
      ctx.strokeStyle = `rgba(255,201,60,${alpha})`;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.stroke();
      continue;
    }
    if (p.kind === 'debris') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.len / 2, -2.5, p.len, 5);
      ctx.restore();
      ctx.globalAlpha = 1;
      continue;
    }
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

export function drawGhostPreview(ctx, ghost) {
  if (!ghost) return;
  const { x1, y1, x2, y2, valid } = ghost;
  ctx.strokeStyle = valid ? 'rgba(77,163,255,0.85)' : 'rgba(255,77,77,0.9)';
  ctx.lineWidth = 6;
  ctx.setLineDash([8, 6]);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.setLineDash([]);
  // Snap ring at the snapped endpoint.
  ctx.strokeStyle = '#3DDC84';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x2, y2, 12, 0, Math.PI * 2); ctx.stroke();
}

function drawExplosionRing(ctx, e) {
  const alpha = Math.max(0, 1 - e.age / 0.5);
  ctx.strokeStyle = `rgba(255,201,60,${alpha})`;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(e.x, e.y, 10 + e.age * 300, 0, Math.PI * 2); ctx.stroke();
}
