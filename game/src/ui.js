// UI: toolbar, sliders, buttons, status bar, HUD counters, localStorage.
import { MATERIALS, MATERIAL_KEYS, LIMITS } from './config.js';
import { worldStats, serializeBridge, deserializeBridge } from './world.js';

const SAVE_KEY = 'bridge-breaker-save-v1';

export function buildUI(refs, state, world, hooks) {
  const { toolbar, statusBar, hud, panel } = refs;

  // --- Toolbar (left, always visible) ---
  const tools = [
    ['beam', '▬ Beam'],
    ['cable', '～ Rope/Cable'],
    ['joint', '● Joint'],
    ['erase', '✕ Erase'],
    ['drag', '✥ Drag'],
  ];
  const toolBtns = {};
  for (const [id, label] of tools) {
    const b = document.createElement('button');
    b.textContent = label;
    b.dataset.tool = id;
    b.addEventListener('click', () => {
      state.tool = id;
      if (id === 'beam' && state.material === 'cable') state.material = 'wood';
      if (id === 'cable') state.material = 'cable';
      refreshTools();
      hooks.onStatus(`Alat: ${label}`);
    });
    toolbar.appendChild(b);
    toolBtns[id] = b;
  }
  // Material picker (1–5).
  const matRow = document.createElement('div');
  matRow.className = 'mat-row';
  const matBtns = {};
  for (const key of MATERIAL_KEYS) {
    const b = document.createElement('button');
    b.textContent = MATERIALS[key].label;
    b.title = `Material ${MATERIALS[key].label}`;
    b.addEventListener('click', () => {
      state.material = key;
      state.tool = key === 'cable' ? 'cable' : 'beam';
      refreshTools();
      refreshMats();
      hooks.onMaterial(key);
    });
    matRow.appendChild(b);
    matBtns[key] = b;
  }
  toolbar.appendChild(matRow);

  const playBtn = document.createElement('button');
  playBtn.textContent = '▶ Play';
  playBtn.addEventListener('click', () => hooks.togglePlay());
  toolbar.appendChild(playBtn);

  const resetBtn = document.createElement('button');
  resetBtn.textContent = '↺ Reset';
  resetBtn.addEventListener('click', () => hooks.reset());
  toolbar.appendChild(resetBtn);

  // Spawn row.
  const spawnRow = document.createElement('div');
  spawnRow.className = 'spawn-row';
  const spawns = [
    ['Truk', () => hooks.spawn('truck')],
    ['Bola', () => hooks.spawn('ball')],
    ['Kotak', () => hooks.spawn('box')],
    ['Bom', () => hooks.spawn('bomb')],
  ];
  for (const [label, fn] of spawns) {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', fn);
    spawnRow.appendChild(b);
  }
  toolbar.appendChild(spawnRow);

  const saveBtn = document.createElement('button');
  saveBtn.textContent = '💾 Simpan';
  saveBtn.addEventListener('click', () => {
    try {
      localStorage.setItem(SAVE_KEY, serializeBridge(world));
      hooks.onStatus('Konstruksi tersimpan di browser ini.');
    } catch { hooks.onStatus('Gagal menyimpan (localStorage penuh?).'); }
  });
  toolbar.appendChild(saveBtn);

  const loadBtn = document.createElement('button');
  loadBtn.textContent = '📂 Muat';
  loadBtn.addEventListener('click', () => {
    const saved = localStorage.getItem(SAVE_KEY);
    if (!saved) { hooks.onStatus('Belum ada simpanan.'); return; }
    hooks.reset();
    if (deserializeBridge(world, saved)) hooks.onStatus('Konstruksi dimuat.');
    else hooks.onStatus('Simpanan rusak, tidak bisa dimuat.');
  });
  toolbar.appendChild(loadBtn);

  function refreshTools() {
    for (const [id, b] of Object.entries(toolBtns)) b.classList.toggle('active', state.tool === id);
    playBtn.textContent = state.playing ? '⏸ Pause' : '▶ Play';
  }
  function refreshMats() {
    for (const [key, b] of Object.entries(matBtns)) b.classList.toggle('active', state.material === key);
  }
  refreshTools();
  refreshMats();

  // --- Right panel: gravity + wind sliders, quake + slow-mo ---
  const grav = document.createElement('input');
  grav.type = 'range'; grav.min = '0'; grav.max = '200'; grav.value = '100';
  const gravLabel = document.createElement('label');
  gravLabel.textContent = 'Gravitasi 100%';
  grav.addEventListener('input', () => {
    state.gravityScale = Number(grav.value) / 100;
    gravLabel.textContent = `Gravitasi ${grav.value}%`;
  });
  const wind = document.createElement('input');
  wind.type = 'range'; wind.min = '-100'; wind.max = '100'; wind.value = '0';
  const windLabel = document.createElement('label');
  windLabel.textContent = 'Angin 0';
  wind.addEventListener('input', () => {
    state.wind = Number(wind.value) * 2;
    windLabel.textContent = `Angin ${wind.value}`;
  });
  const quakeBtn = document.createElement('button');
  quakeBtn.textContent = '🌋 Gempa';
  quakeBtn.addEventListener('click', () => hooks.earthquake());
  const slowBtn = document.createElement('button');
  slowBtn.textContent = '🐌 Slow-Mo';
  slowBtn.addEventListener('click', () => hooks.toggleSlowMo());
  const followBtn = document.createElement('button');
  followBtn.textContent = '🎥 Follow truk';
  followBtn.addEventListener('click', () => {
    state.follow = !state.follow;
    followBtn.classList.toggle('active', state.follow);
  });
  panel.append(gravLabel, grav, windLabel, wind, quakeBtn, slowBtn, followBtn);

  // --- HUD + status bar ---
  function updateHUD(fps) {
    const s = worldStats(world);
    const warn = s.beams > LIMITS.warnConstraints || s.particles > LIMITS.warnParticles;
    hud.innerHTML = '';
    const parts = [
      `BRIDGE BREAKER`,
      `FPS ${fps}`,
      `Joints ${s.joints}`,
      `Beams ${s.beams}`,
      `Particles ${s.particles}`,
      `⏱ ${world.playTime.toFixed(1)}s`,
    ];
    if (state.slowMo) parts.push('SLOW-MO');
    if (warn) parts.push('⚠ mendekati batas!');
    hud.textContent = parts.join('  •  ');
    const mats = {};
    for (const c of world.constraints) {
      if (!c.alive || (c.kind !== 'beam' && c.kind !== 'cable')) continue;
      mats[c.material] = (mats[c.material] || 0) + 1;
    }
    const matText = Object.entries(mats).map(([k, v]) => `${MATERIALS[k].label} ${v}`).join(', ');
    const last = world.status === 'crossed'
      ? `Bridge held ${world.heldSeconds.toFixed(1)}s — truck crossed!`
      : world.status === 'collapsed'
        ? 'Bridge collapsed — coba lagi!'
        : 'Belum diuji';
    hooks.onBridgePanel(`Your bridge — ${s.beams} balok (${matText || '—'}) • ${last}`);
  }

  function setStatus(msg) {
    statusBar.textContent = msg;
  }

  return { refreshTools, refreshMats, updateHUD, setStatus };
}
