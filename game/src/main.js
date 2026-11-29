// Bridge Breaker — bootstrap: build the world, wire input + UI, run the
// fixed-timestep loop. With ?shot=<name> it renders one deterministic
// frame instead of starting the live loop (used for screenshots).
import { PHYSICS, WORLD } from './config.js';
import { createWorld, preloadExampleBridge, checkWinLose, resetWorld, addJoint, spawnTruck, spawnBall, spawnBox, spawnBomb, worldStats } from './world.js';
import { stepPhysics, applyEarthquake, applyExplosion } from './physics.js';
import { ParticlePool } from './particles.js';
import { drawScene, makeCamera } from './render.js';
import { createInputState, attachInput } from './input.js';
import { buildUI } from './ui.js';
import { runShot } from './shots.js';
import { mulberry32 } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(canvas.clientWidth * dpr);
  canvas.height = Math.floor(canvas.clientHeight * dpr);
}

resizeCanvas();
window.addEventListener('resize', resizeCanvas);

// --- Screenshot mode: one deterministic frame, then stop. ---
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
if (shotName) {
  resizeCanvas();
  const shotWorld = runShot(shotName, ctx, canvas);
  document.title = shotWorld ? `Bridge Breaker — ${shotName}` : 'Bridge Breaker — bad shot';
  window.__shotReady = !!shotWorld;
  // Fill the DOM chrome (toolbar / panel / HUD) statically so screenshots
  // show the same UI as the live game.
  fillShotChrome(shotWorld, shotName);
  // No animation loop in shot mode: the frame is already on the canvas.
} else {
  startGame();
}

// Static (non-interactive) copy of the toolbar + side panel + HUD, used only
// for deterministic screenshots.
function fillShotChrome(world, shotName) {
  const toolbar = document.getElementById('toolbar');
  const panel = document.getElementById('side-panel');
  const hud = document.getElementById('hud');
  const bridgePanel = document.getElementById('bridge-panel');
  const mkBtn = (label, active) => {
    const b = document.createElement('button');
    b.textContent = label;
    if (active) b.classList.add('active');
    return b;
  };
  toolbar.append(
    mkBtn('▬ Beam', shotName === 'toolbar'),
    mkBtn('～ Rope/Cable'),
    mkBtn('● Joint'),
    mkBtn('✕ Erase'),
    mkBtn('✥ Drag'),
  );
  const matRow = document.createElement('div');
  matRow.className = 'mat-row';
  for (const m of ['Kayu', 'Baja', 'Beton', 'Kabel', 'Karet']) matRow.appendChild(mkBtn(m, m === 'Kayu'));
  toolbar.appendChild(matRow);
  toolbar.append(mkBtn('▶ Play'), mkBtn('↺ Reset'));
  const spawnRow = document.createElement('div');
  spawnRow.className = 'spawn-row';
  for (const s of ['Truk', 'Bola', 'Kotak', 'Bom']) spawnRow.appendChild(mkBtn(s));
  toolbar.appendChild(spawnRow);
  toolbar.append(mkBtn('💾 Simpan'), mkBtn('📂 Muat'));
  const gravLabel = document.createElement('label');
  gravLabel.textContent = 'Gravitasi 100%';
  const grav = document.createElement('input');
  grav.type = 'range'; grav.value = '100';
  const windLabel = document.createElement('label');
  windLabel.textContent = 'Angin 0';
  const wind = document.createElement('input');
  wind.type = 'range'; wind.value = '0';
  panel.append(gravLabel, grav, windLabel, wind, mkBtn('🌋 Gempa'), mkBtn('🐌 Slow-Mo'), mkBtn('🎥 Follow truk'));
  if (world) {
    const s = worldStats(world);
    hud.textContent = `BRIDGE BREAKER  •  FPS 60  •  Joints ${s.joints}  •  Beams ${s.beams}  •  Particles ${s.particles}  •  ⏱ ${world.playTime.toFixed(1)}s`;
    const mats = {};
    for (const c of world.constraints) {
      if (!c.alive || (c.kind !== 'beam' && c.kind !== 'cable')) continue;
      mats[c.material] = (mats[c.material] || 0) + 1;
    }
    const matText = Object.entries(mats).map(([k, v]) => `${k} ${v}`).join(', ');
    bridgePanel.textContent = world.status === 'crossed'
      ? `Your bridge — ${s.beams} balok (${matText}) • Bridge held ${world.heldSeconds.toFixed(1)}s — truck crossed!`
      : world.status === 'collapsed'
        ? `Your bridge — ${s.beams} balok (${matText}) • Bridge collapsed — coba lagi!`
        : `Your bridge — ${s.beams} balok (${matText}) • Belum diuji`;
  }
}

function startGame() {
  const world = createWorld();
  const fx = new ParticlePool();
  const camera = makeCamera(canvas);
  const state = createInputState();
  const rng = mulberry32(20261129);

  preloadExampleBridge(world);
  camera.fit(canvas.width, canvas.height);

  const statusBar = document.getElementById('statusbar');
  const hud = document.getElementById('hud');
  const bridgePanel = document.getElementById('bridge-panel');
  const toolbar = document.getElementById('toolbar');
  const panel = document.getElementById('side-panel');

  let slowMoTimer = 0;
  let lastBreakCount = 0;

  const hooks = {
    onStatus(msg) {
      const hint = 'Klik-drag untuk membangun • Spasi untuk uji • Klik kanan = ledakan';
      statusBar.textContent = msg.includes('Klik-drag') ? msg : `${msg} • ${hint}`;
    },
    onMaterial(mat) {
      statusBar.textContent = `Material: ${mat}`;
    },
    onBridgePanel(text) {
      bridgePanel.textContent = text;
    },
    togglePlay() {
      state.playing = !state.playing;
      world.playing = state.playing;
      ui.refreshTools();
      hooks.onStatus(state.playing ? 'Play — truk jalan!' : 'Pause.');
    },
    toggleSlowMo() {
      state.slowMo = !state.slowMo;
      hooks.onStatus(state.slowMo ? 'Slow-Mo aktif (0.25x).' : 'Slow-Mo mati.');
    },
    reset() {
      resetWorld(world, fx);
      world.playTime = 0;
      state.slowMo = false;
      slowMoTimer = 0;
      camera.fit(canvas.width, canvas.height);
      hooks.onStatus('Reset — jembatan contoh dimuat ulang.');
    },
    earthquake() {
      applyEarthquake(world, rng);
      fx.burstDust(800, WORLD.groundY, 12);
      hooks.onStatus('Gempa! Tanah berguncang.');
    },
    spawn(kind) {
      if (kind === 'truck') { spawnTruck(world, 300, WORLD.groundY - 30); hooks.onStatus('Truk baru di-spawn.'); }
      if (kind === 'ball') { spawnBall(world, 300, 300); hooks.onStatus('Bola di-spawn.'); }
      if (kind === 'box') { spawnBox(world, 300, 300); hooks.onStatus('Kotak di-spawn.'); }
      if (kind === 'bomb') { spawnBomb(world, 500, 300); hooks.onStatus('Bom di-spawn — hati-hati, meledak saat benturan keras!'); }
    },
    addJointAt(x, y) {
      addJoint(world, x, y);
      hooks.onStatus(`Joint di (${Math.round(x)}, ${Math.round(y)}).`);
    },
    autoPause() {
      if (state.playing) {
        state.playing = false;
        world.playing = false;
        ui.refreshTools();
      }
    },
  };

  const ui = buildUI({ toolbar, statusBar, hud, panel }, state, world, hooks);
  attachInput(canvas, world, fx, camera, state, hooks);

  hooks.onStatus('Klik-drag untuk membangun • Spasi untuk uji • Klik kanan = ledakan');

  // --- Fixed-timestep loop ---
  let last = performance.now();
  let accumulator = 0;
  let fps = 60;
  let frameCount = 0;
  let fpsTime = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > 0.25) elapsed = 0.25;
    const timeScale = state.slowMo ? 0.25 : 1;
    accumulator += elapsed * timeScale;

    const windGust = Math.sin(world.time * 1.7) * 12 * (Math.abs(state.wind) / 100);
    const opts = {
      playing: state.playing,
      gravityScale: state.gravityScale,
      wind: state.wind,
      windGust: state.wind > 0 ? windGust : -windGust,
    };

    let steps = 0;
    while (accumulator >= PHYSICS.dt && steps < 12) {
      accumulator -= PHYSICS.dt;
      steps++;
      if (state.playing) {
        world.time += PHYSICS.dt;
        world.playTime += PHYSICS.dt;
        const events = stepPhysics(world, PHYSICS.dt, opts, fx);
        // Auto slow-mo for 2s after the first break of a collapse.
        const broken = world.constraints.filter((c) => !c.alive).length;
        if (broken > lastBreakCount && !state.slowMo) {
          state.slowMo = true;
          slowMoTimer = 2;
        }
        lastBreakCount = broken;
        // Debris fragments for broken beams.
        for (const ev of events) {
          fx.burstDebris(ev.x, ev.y, ev.angle || 0, ev.len || 50, '#C98B4B');
        }
        checkBombs(world, fx);
        checkWinLose(world);
        if (slowMoTimer > 0) {
          slowMoTimer -= PHYSICS.dt;
          if (slowMoTimer <= 0) state.slowMo = false;
        }
      }
      fx.update(PHYSICS.dt);
    }
    if (steps >= 12) accumulator = 0;

    // Explosion rings age out.
    for (let i = state.explosions.length - 1; i >= 0; i--) {
      state.explosions[i].age += elapsed;
      if (state.explosions[i].age > 0.5) state.explosions.splice(i, 1);
    }

    // Follow camera: track the first live truck.
    if (state.follow && world.trucks.length > 0) {
      const t = world.trucks.find((tr) => !tr.dead);
      if (t) {
        const w = world.particles[t.wheels[0]];
        if (w) {
          camera.x = w.x - (canvas.width / camera.zoom) / 2;
          camera.y = w.y - (canvas.height / camera.zoom) / 2;
        }
      }
    }

    drawScene(ctx, world, fx, camera, { ghost: state.ghost, explosions: state.explosions });

    // FPS (smoothed over 500ms windows).
    frameCount++;
    fpsTime += elapsed;
    if (fpsTime >= 0.5) {
      fps = Math.round(frameCount / fpsTime);
      frameCount = 0;
      fpsTime = 0;
      ui.updateHUD(fps);
    }
  }

  function checkBombs(world, fx) {
    for (const bomb of world.bombs) {
      if (bomb.exploded || !bomb.armed) continue;
      const p = world.particles[bomb.particle];
      if (!p || p.dead) continue;
      const speed = Math.hypot(p.x - p.px, p.y - p.py) / PHYSICS.dt;
      const hitGround = p.y + p.radius >= WORLD.groundY - 2 && (p.x < WORLD.gapLeft || p.x > WORLD.gapRight);
      if (speed > 900 || hitGround) {
        bomb.exploded = true;
        p.dead = true;
        fx.burstExplosion(p.x, p.y);
        applyExplosion(world, p.x, p.y);
      }
    }
  }

  requestAnimationFrame(frame);
}
