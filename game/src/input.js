// Input: mouse draw/erase/drag, right-click explosion, wheel zoom,
// middle-drag / space-drag pan, keyboard shortcuts.
import { WORLD } from './config.js';
import { screenToWorld } from './render.js';
import { addBeam, removeBeamAt, findAnchorNear, findJointNear, spawnTruck, spawnBall, spawnBox, spawnBomb } from './world.js';
import { applyExplosion } from './physics.js';

export function createInputState() {
  return {
    tool: 'beam', // beam | cable | joint | erase | drag
    material: 'wood',
    playing: true,
    slowMo: false,
    follow: false,
    gravityScale: 1,
    wind: 0,
    dragStart: null,
    dragCurrent: null,
    ghost: null,
    selected: null,
    panning: false,
    spaceHeld: false,
    explosions: [], // {x, y, age} for the render ring
  };
}

function snapPoint(world, wx, wy) {
  const anchor = findAnchorNear(world, wx, wy);
  if (anchor) return { x: anchor.x, y: anchor.y, snapped: true };
  const joint = findJointNear(world, wx, wy);
  if (joint) return { x: joint.x, y: joint.y, snapped: true };
  return {
    x: Math.round(wx / WORLD.grid) * WORLD.grid,
    y: Math.round(wy / WORLD.grid) * WORLD.grid,
    snapped: false,
  };
}

export function attachInput(canvas, world, fx, camera, state, hooks) {
  const toWorld = (e) => {
    const r = canvas.getBoundingClientRect();
    return screenToWorld(camera, e.clientX - r.left, e.clientY - r.top);
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('mousedown', (e) => {
    const w = toWorld(e);
    if (e.button === 2) {
      // Right-click: explosion at the point.
      applyExplosion(world, w.x, w.y);
      fx.burstExplosion(w.x, w.y);
      state.explosions.push({ x: w.x, y: w.y, age: 0 });
      hooks.onStatus('Boom! Ledakan di (' + Math.round(w.x) + ', ' + Math.round(w.y) + ')');
      return;
    }
    if (e.button === 1 || state.spaceHeld) {
      state.panning = true;
      state.panStart = { x: e.clientX, y: e.clientY, camX: camera.x, camY: camera.y };
      return;
    }
    if (e.button !== 0) return;
    if (state.tool === 'erase') {
      if (removeBeamAt(world, w.x, w.y)) hooks.onStatus('Balok dihapus.');
      return;
    }
    if (state.tool === 'drag') {
      const joint = findJointNear(world, w.x, w.y, 20);
      if (joint) state.dragJoint = joint.index;
      return;
    }
    if (state.tool === 'joint') {
      const s = snapPoint(world, w.x, w.y);
      hooks.addJointAt(s.x, s.y);
      return;
    }
    // Beam / cable draw: record the start point.
    const s = snapPoint(world, w.x, w.y);
    state.dragStart = s;
    state.dragCurrent = s;
    state.ghost = { x1: s.x, y1: s.y, x2: s.x, y2: s.y, valid: false };
  });

  canvas.addEventListener('mousemove', (e) => {
    const w = toWorld(e);
    if (state.panning && state.panStart) {
      camera.x = state.panStart.camX - (e.clientX - state.panStart.x) / camera.zoom;
      camera.y = state.panStart.camY - (e.clientY - state.panStart.y) / camera.zoom;
      return;
    }
    if (state.dragJoint !== undefined && state.dragJoint !== null) {
      const p = world.particles[state.dragJoint];
      if (p && !p.fixed) {
        p.x = w.x; p.y = w.y;
        p.px = w.x; p.py = w.y;
      }
      return;
    }
    if (state.dragStart) {
      const s = snapPoint(world, w.x, w.y);
      state.dragCurrent = s;
      const len = Math.hypot(s.x - state.dragStart.x, s.y - state.dragStart.y);
      const valid = len >= 8 && len <= WORLD.maxBeamLength;
      state.ghost = {
        x1: state.dragStart.x, y1: state.dragStart.y,
        x2: s.x, y2: s.y, valid,
      };
    }
  });

  canvas.addEventListener('mouseup', (e) => {
    if (state.panning) { state.panning = false; state.panStart = null; return; }
    if (state.dragJoint !== undefined && state.dragJoint !== null) {
      state.dragJoint = null;
      return;
    }
    if (state.dragStart && e.button === 0) {
      const w = toWorld(e);
      const s = snapPoint(world, w.x, w.y);
      const len = Math.hypot(s.x - state.dragStart.x, s.y - state.dragStart.y);
      if (len >= 8 && len <= WORLD.maxBeamLength) {
        const mat = state.tool === 'cable' ? 'cable' : state.material;
        const c = addBeam(world, state.dragStart.x, state.dragStart.y, s.x, s.y, mat);
        if (c) hooks.onStatus(`Balok ${mat} ditambah (${Math.round(len)}px).`);
        else hooks.onStatus('Batas struktur tercapai — tidak bisa tambah balok.');
      } else {
        hooks.onStatus('Balok terlalu panjang (>220px) atau terlalu pendek.');
      }
      state.dragStart = null;
      state.dragCurrent = null;
      state.ghost = null;
    }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    const before = toWorld(e);
    camera.zoom = Math.max(0.5, Math.min(2, camera.zoom * factor));
    const after = screenToWorld(camera, e.clientX - canvas.getBoundingClientRect().left, e.clientY - canvas.getBoundingClientRect().top);
    camera.x += before.x - after.x;
    camera.y += before.y - after.y;
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); hooks.togglePlay(); }
    else if (k === 'r') hooks.reset();
    else if (k === 'e') {
      const cx = camera.x + (canvas.width / camera.zoom) / 2;
      const cy = camera.y + (canvas.height / camera.zoom) / 2;
      applyExplosion(world, cx, cy);
      fx.burstExplosion(cx, cy);
      state.explosions.push({ x: cx, y: cy, age: 0 });
    }
    else if (k === 's') hooks.toggleSlowMo();
    else if (k === 't') { spawnTruck(world, 300, WORLD.groundY - 30); hooks.onStatus('Truk baru di-spawn.'); }
    else if (k === 'b') { spawnBall(world, 300, 300); hooks.onStatus('Bola di-spawn.'); }
    else if (k === 'x') { spawnBox(world, 300, 300); hooks.onStatus('Kotak di-spawn.'); }
    else if (k === 'g') hooks.earthquake();
    else if (k === 'delete' || k === 'backspace') {
      if (state.selected) { /* reserved: selection delete */ }
    }
    else if (['1', '2', '3', '4', '5'].includes(k)) {
      const mats = ['wood', 'steel', 'concrete', 'cable', 'rubber'];
      state.material = mats[Number(k) - 1];
      state.tool = state.material === 'cable' ? 'cable' : 'beam';
      hooks.onMaterial(state.material);
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === ' ') state.spaceHeld = false;
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === ' ') state.spaceHeld = true;
  });
  window.addEventListener('blur', () => hooks.autoPause());
}
