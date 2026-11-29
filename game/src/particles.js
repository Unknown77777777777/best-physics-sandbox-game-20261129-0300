// Dust, debris and explosion effects. One pooled array, fixed lifetimes,
// no allocations during the hot loop beyond small numbers.
export class ParticlePool {
  constructor(max = 420) {
    this.max = max;
    this.items = [];
  }

  get count() {
    return this.items.length;
  }

  burstDust(x, y, n = 5) {
    for (let i = 0; i < n; i++) {
      if (this.items.length >= this.max) return;
      const a = Math.random() * Math.PI * 2;
      const sp = 20 + Math.random() * 90;
      this.items.push({
        kind: 'dust',
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        life: 1.5,
        maxLife: 1.5,
        size: 2 + Math.random() * 3,
        color: '#8A7B66',
      });
    }
  }

  burstDebris(x, y, angle, len, color) {
    if (this.items.length >= this.max) return;
    this.items.push({
      kind: 'debris',
      x, y,
      vx: (Math.random() - 0.5) * 160,
      vy: -40 - Math.random() * 80,
      va: (Math.random() - 0.5) * 6,
      angle,
      len: Math.min(len, 90),
      life: 2.2,
      maxLife: 2.2,
      size: 5,
      color,
    });
  }

  burstExplosion(x, y) {
    for (let i = 0; i < 26; i++) {
      if (this.items.length >= this.max) return;
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 320;
      this.items.push({
        kind: 'spark',
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.7,
        maxLife: 0.7,
        size: 2 + Math.random() * 3,
        color: i % 3 === 0 ? '#FFC93C' : '#FF4D4D',
      });
    }
    this.items.push({
      kind: 'ring', x, y, vx: 0, vy: 0,
      life: 0.5, maxLife: 0.5, size: 8, color: '#FFC93C',
    });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.items.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
      p.vx *= 0.99;
      if (p.kind === 'debris') p.angle += p.va * dt;
      if (p.kind === 'ring') p.size += 420 * dt;
    }
  }

  clear() {
    this.items.length = 0;
  }
}
