// physics.js — Tumbleworks 2D rigid-body engine, written from scratch.
// DOM-free on purpose: the same file is unit-tested in Node and loaded by
// the browser game. Circles and rotated boxes, SAT collision, sequential
// impulses with friction, fixed-timestep substeps, gravity flip, wind and
// a mouse spring for dragging. No external library, no network.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let NEXT_ID = 1;

export class Body {
  constructor(opts) {
    this.id = NEXT_ID++;
    this.shape = opts.shape; // 'circle' | 'box'
    this.x = opts.x;
    this.y = opts.y;
    this.vx = 0;
    this.vy = 0;
    this.angle = opts.angle || 0;
    this.angVel = 0;
    this.restitution = opts.restitution ?? 0.25;
    this.friction = opts.friction ?? 0.5;
    this.static = !!opts.static;
    this.kind = opts.kind || 'block'; // ball | bouncy | crate | plank | block | domino
    this.color = opts.color || '#8a8f98';
    this.density = opts.density ?? 1;
    // Mass scales with area so a heavy crate really does crush a tower.
    // Divided by 1000 to keep impulse numbers in a friendly range.
    if (this.shape === 'circle') {
      this.r = opts.r;
      const m = this.density * Math.PI * this.r * this.r / 1000;
      this.mass = this.static ? 0 : m;
      this.inertia = this.static ? 0 : 0.5 * m * this.r * this.r;
    } else {
      this.w = opts.w;
      this.h = opts.h;
      const m = this.density * this.w * this.h / 1000;
      this.mass = this.static ? 0 : m;
      this.inertia = this.static ? 0 : (m * (this.w * this.w + this.h * this.h)) / 12;
    }
    this.invMass = this.mass > 0 ? 1 / this.mass : 0;
    this.invInertia = this.inertia > 0 ? 1 / this.inertia : 0;
    // Remember where the body started, for the "toppled" score.
    this.startX = this.x;
    this.startY = this.y;
    this.startAngle = this.angle;
  }

  // World-space corners of a box, in winding order.
  vertices() {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    const hw = this.w / 2;
    const hh = this.h / 2;
    const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    return corners.map(([lx, ly]) => ({
      x: this.x + lx * c - ly * s,
      y: this.y + lx * s + ly * c,
    }));
  }

  // Cache the vertices and AABB for this substep. The solver reads them
  // for every pair the body is in, so computing them once per substep
  // instead of once per pair is the difference between 60 fps and 6 fps.
  prepare() {
    if (this.shape === 'circle') {
      this._verts = null;
      this._aabb = { minX: this.x - this.r, maxX: this.x + this.r, minY: this.y - this.r, maxY: this.y + this.r };
    } else {
      const v = this.vertices();
      this._verts = v;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of v) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      this._aabb = { minX, maxX, minY, maxY };
    }
  }

  // The two local axes of a box, as unit vectors.
  axes() {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return [{ x: c, y: s }, { x: -s, y: c }];
  }

  toppled() {
    if (this.static) return false;
    let da = this.angle - this.startAngle;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    return Math.abs(da) > 0.6 || Math.abs(this.y - this.startY) > 70;
  }
}

function project(vertices, axis) {
  let min = Infinity;
  let max = -Infinity;
  for (const v of vertices) {
    const d = v.x * axis.x + v.y * axis.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

// Contact normal always points from body a toward body b.
function circleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr || d2 === 0) return null;
  const d = Math.sqrt(d2);
  return {
    a, b,
    px: a.x + (dx / d) * a.r,
    py: a.y + (dy / d) * a.r,
    nx: dx / d,
    ny: dy / d,
    pen: rr - d,
  };
}

// Circle a against box b. Normal points from the circle toward the box.
function circleBox(a, b) {
  const c = Math.cos(-b.angle);
  const s = Math.sin(-b.angle);
  const lx = (a.x - b.x) * c - (a.y - b.y) * s;
  const ly = (a.x - b.x) * s + (a.y - b.y) * c;
  const hw = b.w / 2;
  const hh = b.h / 2;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cy = Math.max(-hh, Math.min(hh, ly));
  // Vector from the circle centre to the closest point on the box.
  const dx = cx - lx;
  const dy = cy - ly;
  const d2 = dx * dx + dy * dy;
  if (d2 > a.r * a.r) return null;
  // Circle centre inside the box: push out along the shallowest axis.
  if (d2 === 0) {
    const px = hw - Math.abs(lx);
    const py = hh - Math.abs(ly);
    let nx;
    let ny;
    let pen;
    if (px < py) {
      nx = lx >= 0 ? 1 : -1;
      ny = 0;
      pen = px + a.r;
    } else {
      nx = 0;
      ny = ly >= 0 ? 1 : -1;
      pen = py + a.r;
    }
    const wc = Math.cos(b.angle);
    const ws = Math.sin(b.angle);
    // Local normal -> world normal (points from circle toward box, i.e.
    // opposite to the push-out direction).
    return {
      a, b,
      px: a.x, py: a.y,
      nx: -(nx * wc - ny * ws),
      ny: -(nx * ws + ny * wc),
      pen,
    };
  }
  const d = Math.sqrt(d2);
  const wc = Math.cos(b.angle);
  const ws = Math.sin(b.angle);
  // Local direction from circle centre to closest point, rotated to world.
  const lnx = dx / d;
  const lny = dy / d;
  const wnx = lnx * wc - lny * ws;
  const wny = lnx * ws + lny * wc;
  const ccx = b.x + cx * wc - cy * ws;
  const ccy = b.y + cx * ws + cy * wc;
  return { a, b, px: ccx, py: ccy, nx: wnx, ny: wny, pen: a.r - d };
}

function boxBox(a, b) {
  const va = a._verts ?? a.vertices();
  const vb = b._verts ?? b.vertices();
  const axes = [...a.axes(), ...b.axes()];
  let bestOverlap = Infinity;
  let bestAxis = null;
  for (const axis of axes) {
    const pa = project(va, axis);
    const pb = project(vb, axis);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return null;
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = axis;
    }
  }
  // Face the axis from a toward b.
  let nx = bestAxis.x;
  let ny = bestAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  // One contact point at the centre of the penetrating vertices (the face
  // centre for a flat stack). Two corner points look more correct, but a
  // sequential solver without accumulated impulses fights itself across
  // the pair and pumps energy into the stack until it explodes.
  const inside = [];
  for (const v of va) if (vertexDepth(v, b) > 0) inside.push(v);
  for (const v of vb) if (vertexDepth(v, a) > 0) inside.push(v);
  let px;
  let py;
  if (inside.length > 0) {
    px = inside.reduce((s, v) => s + v.x, 0) / inside.length;
    py = inside.reduce((s, v) => s + v.y, 0) / inside.length;
  } else {
    // Edge-edge crossing: no vertex inside either body; fall back to the
    // midpoint of the deepest support vertices.
    let sa = va[0];
    let best = -Infinity;
    for (const v of va) {
      const d = -(v.x * nx + v.y * ny);
      if (d > best) { best = d; sa = v; }
    }
    let sb = vb[0];
    best = -Infinity;
    for (const v of vb) {
      const d = v.x * nx + v.y * ny;
      if (d > best) { best = d; sb = v; }
    }
    px = (sa.x + sb.x) / 2;
    py = (sa.y + sb.y) / 2;
  }
  return [{ a, b, px, py, nx, ny, pen: bestOverlap }];
}

// How far a world point lies inside a box (<= 0 when outside), measured
// to the nearest face in the box's local frame.
function vertexDepth(p, box) {
  const c = Math.cos(-box.angle);
  const s = Math.sin(-box.angle);
  const lx = (p.x - box.x) * c - (p.y - box.y) * s;
  const ly = (p.x - box.x) * s + (p.y - box.y) * c;
  return Math.min(box.w / 2 - Math.abs(lx), box.h / 2 - Math.abs(ly));
}

// Returns an array of contacts (a box-box face contact has up to 2 points),
// or null when the bodies do not overlap.
function collide(a, b) {
  if (a.static && b.static) return null;
  // Broad phase: the AABBs (cached per substep) reject far-apart pairs
  // before any SAT work. Without this the O(n^2) narrow phase dominates
  // the frame at a few dozen bodies.
  const aa = a._aabb;
  const ab = b._aabb;
  if (aa && ab && (aa.maxX < ab.minX || ab.maxX < aa.minX || aa.maxY < ab.minY || ab.maxY < aa.minY)) {
    return null;
  }
  if (a.shape === 'circle' && b.shape === 'circle') {
    const c = circleCircle(a, b);
    return c ? [c] : null;
  }
  if (a.shape === 'circle' && b.shape === 'box') {
    const c = circleBox(a, b);
    return c ? [c] : null;
  }
  if (a.shape === 'box' && b.shape === 'circle') {
    const c = circleBox(b, a);
    if (!c) return null;
    return [{ a, b, px: c.px, py: c.py, nx: -c.nx, ny: -c.ny, pen: c.pen }];
  }
  return boxBox(a, b);
}

function cross2(ax, ay, bx, by) {
  return ax * by - ay * bx;
}

export class World {
  constructor(opts = {}) {
    this.width = opts.width ?? 1280;
    this.height = opts.height ?? 720;
    this.gravity = opts.gravity ?? 900; // px/s^2, +y is down
    this.gravitySign = 1;
    this.wind = 0; // px/s^2, +x blows right
    this.bodies = [];
    this.time = 0;
    this.drag = null; // { body, x, y }
    this.events = []; // { power, x, y } impact events for sound/effects
    this.substeps = 2; // per 1/60 s step -> 120 Hz solver
    this.iterations = 8; // impulse solver passes per substep
    this.lastH = 1 / 120;
  }

  addBody(body) {
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    const i = this.bodies.indexOf(body);
    if (i >= 0) this.bodies.splice(i, 1);
  }

  clearDynamic() {
    this.bodies = this.bodies.filter((b) => b.static);
  }

  bodyAt(x, y) {
    // Topmost dynamic body under a point (drag / erase picking).
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.static) continue;
      if (b.shape === 'circle') {
        const dx = x - b.x;
        const dy = y - b.y;
        if (dx * dx + dy * dy <= b.r * b.r) return b;
      } else {
        const c = Math.cos(-b.angle);
        const s = Math.sin(-b.angle);
        const lx = (x - b.x) * c - (y - b.y) * s;
        const ly = (x - b.x) * s + (y - b.y) * c;
        if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return b;
      }
    }
    return null;
  }

  explode(x, y, radius, power) {
    for (const b of this.bodies) {
      if (b.static) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d > radius) continue;
      const fall = 1 - d / radius;
      const k = power * fall;
      b.vx += (dx / d) * k;
      b.vy += (dy / d) * k - k * 0.35; // a little lift so things fly
      b.angVel += (Math.random() - 0.5) * 6 * fall;
    }
    this.events.push({ power, x, y, kind: 'boom' });
  }

  step(dt) {
    const h = dt / this.substeps;
    for (let i = 0; i < this.substeps; i++) this.substep(h);
    this.time += dt;
  }

  substep(h) {
    this.lastH = h;
    for (const b of this.bodies) {
      if (b.static) continue;
      b.vy += this.gravity * this.gravitySign * h;
      b.vx += this.wind * h;
      // Gentle air drag keeps stacks calm and chaotic piles readable.
      b.vx *= 0.9995;
      b.vy *= 0.9995;
      b.angVel *= 0.995;
    }
    // Mouse spring: pull the grabbed body toward the pointer.
    if (this.drag) {
      const b = this.drag.body;
      if (!b.static && this.bodies.includes(b)) {
        const dx = this.drag.x - b.x;
        const dy = this.drag.y - b.y;
        b.vx += (dx * 28 - b.vx * 9) * h;
        b.vy += (dy * 28 - b.vy * 9) * h;
        b.angVel *= 0.9;
      }
    }
    // Broad phase: naive O(n^2), fine for a sandbox of a few hundred bodies.
    const contacts = [];
    const list = this.bodies;
    for (const b of list) b.prepare();
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const found = collide(list[i], list[j]);
        if (found) contacts.push(...found);
      }
    }
    // Sequential impulses, several passes so stacks settle instead of jitter.
    for (let it = 0; it < this.iterations; it++) {
      for (const c of contacts) this.solveImpulse(c);
    }
    // Positional correction: push overlapping bodies apart along the normal.
    for (const c of contacts) {
      const { a, b, nx, ny, pen } = c;
      const total = a.invMass + b.invMass;
      if (total === 0) continue;
      const slop = 0.5;
      const corr = Math.max(pen - slop, 0) * 0.2 / total;
      a.x -= nx * corr * a.invMass;
      a.y -= ny * corr * a.invMass;
      b.x += nx * corr * b.invMass;
      b.y += ny * corr * b.invMass;
    }
    // Integrate.
    for (const b of this.bodies) {
      if (b.static) continue;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.angle += b.angVel * h;
    }
  }

  solveImpulse(c) {
    const { a, b, px, py, nx, ny } = c;
    const rax = px - a.x;
    const ray = py - a.y;
    const rbx = px - b.x;
    const rby = py - b.y;
    const rvx = (b.vx + -b.angVel * rby) - (a.vx + -a.angVel * ray);
    const rvy = (b.vy + b.angVel * rbx) - (a.vy + a.angVel * rax);
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return; // separating already
    // Restitution only for real impacts: below this speed a resting body
    // would micro-bounce forever instead of settling.
    const e = vn < -60 ? Math.min(a.restitution, b.restitution) : 0;
    // Baumgarte bias: give the contact a target separating velocity that
    // removes the penetration over time. Without it a tall stack sinks a
    // little every substep (gravity re-adds velocity faster than the
    // sequential solver propagates the floor's constraint up the stack)
    // and the jitter eventually tips it over.
    const bias = 0.2 * Math.max(c.pen - 0.5, 0) / this.lastH;
    const raCn = cross2(rax, ray, nx, ny);
    const rbCn = cross2(rbx, rby, nx, ny);
    const massSum =
      a.invMass + b.invMass +
      raCn * raCn * a.invInertia + rbCn * rbCn * b.invInertia;
    if (massSum === 0) return;
    const j = (-(1 + e) * vn + bias) / massSum;
    const jx = j * nx;
    const jy = j * ny;
    a.vx -= jx * a.invMass;
    a.vy -= jy * a.invMass;
    a.angVel -= a.invInertia * cross2(rax, ray, jx, jy);
    b.vx += jx * b.invMass;
    b.vy += jy * b.invMass;
    b.angVel += b.invInertia * cross2(rbx, rby, jx, jy);
    if (vn < -160) {
      this.events.push({ power: -vn, x: px, y: py, kind: 'hit' });
    }
    // Friction: tangent impulse clamped by the normal impulse.
    const tx = -ny;
    const ty = nx;
    const rvx2 = (b.vx + -b.angVel * rby) - (a.vx + -a.angVel * ray);
    const rvy2 = (b.vy + b.angVel * rbx) - (a.vy + a.angVel * rax);
    const vt = rvx2 * tx + rvy2 * ty;
    const raCt = cross2(rax, ray, tx, ty);
    const rbCt = cross2(rbx, rby, tx, ty);
    const massT =
      a.invMass + b.invMass +
      raCt * raCt * a.invInertia + rbCt * rbCt * b.invInertia;
    if (massT === 0) return;
    const mu = Math.sqrt(a.friction * b.friction);
    let jt = -vt / massT;
    const maxF = j * mu;
    jt = Math.max(-maxF, Math.min(maxF, jt));
    const fx = jt * tx;
    const fy = jt * ty;
    a.vx -= fx * a.invMass;
    a.vy -= fy * a.invMass;
    a.angVel -= a.invInertia * cross2(rax, ray, fx, fy);
    b.vx += fx * b.invMass;
    b.vy += fy * b.invMass;
    b.angVel += b.invInertia * cross2(rbx, rby, fx, fy);
  }

  toppledCount() {
    let n = 0;
    for (const b of this.bodies) if (b.toppled()) n++;
    return n;
  }

  dynamicCount() {
    let n = 0;
    for (const b of this.bodies) if (!b.static) n++;
    return n;
  }
}
