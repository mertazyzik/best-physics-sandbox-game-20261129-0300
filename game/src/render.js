// render.js — canvas drawing for Tumbleworks: materials with texture and
// weight, explosion particles, wind streaks and the spawn ghost preview.
// Pure drawing: it reads the world, it never changes it.

export class Particles {
  constructor() {
    this.list = [];
  }

  burst(x, y, count, colors, speed = 420) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.list.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 120,
        life: 0.5 + Math.random() * 0.5,
        age: 0,
        size: 2 + Math.random() * 5,
        color: colors[(Math.random() * colors.length) | 0],
      });
    }
  }

  dust(x, y, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 30 + Math.random() * 90;
      this.list.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 40,
        life: 0.4 + Math.random() * 0.4,
        age: 0,
        size: 2 + Math.random() * 4,
        color: '#cbb98f',
      });
    }
  }

  update(dt) {
    for (const p of this.list) {
      p.age += dt;
      p.vy += 500 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.list = this.list.filter((p) => p.age < p.life);
  }

  draw(ctx) {
    for (const p of this.list) {
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The sky, grid and hills never change: paint them once to an offscreen
// canvas and blit it each frame instead of re-filling gradients.
let bgCache = null;
let bgKey = '';

function backgroundCanvas(W, H) {
  const key = `${W}x${H}`;
  if (bgCache && bgKey === key) return bgCache;
  const bg = document.createElement('canvas');
  bg.width = W;
  bg.height = H;
  const b = bg.getContext('2d');
  const sky = b.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1d2733');
  sky.addColorStop(0.62, '#2c3a4a');
  sky.addColorStop(1, '#4a4238');
  b.fillStyle = sky;
  b.fillRect(0, 0, W, H);
  b.strokeStyle = 'rgba(255,255,255,0.045)';
  b.lineWidth = 1;
  b.beginPath();
  for (let x = 0; x <= W; x += 80) { b.moveTo(x, 0); b.lineTo(x, H); }
  for (let y = 0; y <= H; y += 80) { b.moveTo(0, y); b.lineTo(W, y); }
  b.stroke();
  b.fillStyle = 'rgba(20,28,38,0.55)';
  b.beginPath();
  b.moveTo(0, 668);
  b.quadraticCurveTo(320, 560, 640, 640);
  b.quadraticCurveTo(960, 700, 1280, 600);
  b.lineTo(1280, 720);
  b.lineTo(0, 720);
  b.closePath();
  b.fill();
  bgCache = bg;
  bgKey = key;
  return bg;
}

export function drawWorld(ctx, world, view) {
  const W = world.width;
  const H = world.height;
  ctx.drawImage(backgroundCanvas(W, H), 0, 0);

  // Wind streaks.
  if (view.wind !== 0) {
    ctx.strokeStyle = 'rgba(180,220,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const s of view.streaks) {
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + (view.wind > 0 ? 46 : -46), s.y);
    }
    ctx.stroke();
  }

  for (const b of world.bodies) drawBody(ctx, b);

  // Bomb blast flash, fading.
  if (view.flash > 0) {
    ctx.globalAlpha = Math.min(0.55, view.flash);
    const g = ctx.createRadialGradient(view.flashX, view.flashY, 4, view.flashX, view.flashY, 170);
    g.addColorStop(0, '#fff3c4');
    g.addColorStop(0.4, '#ffb347');
    g.addColorStop(1, 'rgba(255,80,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(view.flashX, view.flashY, 170, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Drag spring line from pointer to grabbed body.
  if (world.drag) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(world.drag.body.x, world.drag.body.y);
    ctx.lineTo(world.drag.x, world.drag.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(world.drag.x, world.drag.y, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ghost preview of the part about to be spawned.
  if (view.ghost) {
    const g = view.ghost;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle || 0);
    ctx.fillStyle = g.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    if (g.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, g.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      roundRect(ctx, -g.w / 2, -g.h / 2, g.w, g.h, 4);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  view.particles.draw(ctx);
}

function drawBody(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  if (b.shape === 'circle') {
    // Shaded ball with a highlight and a spin marker.
    const g = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.35, b.r * 0.1, 0, 0, b.r);
    g.addColorStop(0, lighten(b.color, 70));
    g.addColorStop(0.55, b.color);
    g.addColorStop(1, darken(b.color, 45));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(b.r * 0.8, 0);
    ctx.stroke();
  } else {
    const hw = b.w / 2;
    const hh = b.h / 2;
    ctx.fillStyle = b.color;
    roundRect(ctx, -hw, -hh, b.w, b.h, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (b.kind === 'ground' || b.kind === 'wall') {
      // Ground: grassy top edge.
      if (b.kind === 'ground') {
        ctx.fillStyle = '#6f9e4f';
        ctx.fillRect(-hw, -hh, b.w, 10);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(-hw, -hh + 10, b.w, 3);
      }
    } else if (b.kind === 'plank' || b.kind === 'block' || b.kind === 'domino') {
      // Wood grain: two lines along the length plus end bolts.
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-hw + 6, -hh / 3);
      ctx.lineTo(hw - 6, -hh / 3);
      ctx.moveTo(-hw + 6, hh / 3);
      ctx.lineTo(hw - 6, hh / 3);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(-hw + 8, 0, 2.5, 0, Math.PI * 2);
      ctx.arc(hw - 8, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (b.kind === 'crate') {
      // Crate: cross planks.
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(hw, hh);
      ctx.moveTo(hw, -hh);
      ctx.lineTo(-hw, hh);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-hw + 4, -hh + 4, b.w - 8, b.h - 8);
    } else if (b.kind === 'block' && b.color === '#9a9aa2') {
      // Stone pillar: block joints.
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-hw, 0);
      ctx.lineTo(hw, 0);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lighten(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.min(255, v + amt);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function darken(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (v) => Math.max(0, v - amt);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
