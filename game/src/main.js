// main.js — Tumbleworks game controller: toolbar, tools, mouse/keyboard
// input, the fixed-timestep loop, HUD, and deterministic ?shot= staging
// for the entry screenshots. The physics lives in physics.js, the scenes
// in scenes.js, the drawing in render.js, the sounds in sound.js.

import { World, Body } from './physics.js';
import { SCENES, FLOOR_TOP, MAT } from './scenes.js';
import { Particles, drawWorld } from './render.js';
import { SoundFX } from './sound.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || null;
const SEED = Number(params.get('seed') || 7);

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const world = new World({ width: 1280, height: 720 });
const particles = new Particles();
const sfx = new SoundFX();

// The staging clock: scripted shot events fire on simulation time.
const view = {
  wind: 0,
  streaks: [],
  flash: 0,
  flashX: 0,
  flashY: 0,
  ghost: null,
  particles,
};
for (let i = 0; i < 14; i++) {
  view.streaks.push({
    x: Math.random() * 1280,
    y: 60 + Math.random() * 560,
    speed: 120 + Math.random() * 160,
  });
}

let tool = 'drag'; // drag | ball | bouncy | box | plank | crate | bomb | erase
let paused = false;
let sceneName = 'Tower';
let sceneHint = '';
let mouse = { x: 640, y: 360, down: false };
let shotFired = {}; // { ball, boom, done } per-shot one-off flags

// Spawn catalogue: what each toolbar tool drops into the world.
const SPAWNS = {
  ball: () => new Body({ shape: 'circle', x: mouse.x, y: mouse.y, r: 26, kind: 'ball', color: MAT.ball, density: 1.4, restitution: 0.35 }),
  bouncy: () => new Body({ shape: 'circle', x: mouse.x, y: mouse.y, r: 22, kind: 'bouncy', color: MAT.bouncy, density: 1, restitution: 0.88 }),
  box: () => new Body({ shape: 'box', x: mouse.x, y: mouse.y, w: 56, h: 56, kind: 'block', color: MAT.wood, friction: 0.6, restitution: 0.05 }),
  plank: () => new Body({ shape: 'box', x: mouse.x, y: mouse.y, w: 130, h: 16, kind: 'plank', color: MAT.plank, friction: 0.55, restitution: 0.05 }),
  crate: () => new Body({ shape: 'box', x: mouse.x, y: mouse.y, w: 54, h: 54, kind: 'crate', color: MAT.crate, density: 2.2, friction: 0.55 }),
};

function loadScene(key, seed = SEED) {
  const build = SCENES[key];
  if (!build) return;
  const info = build(world, seed);
  sceneName = info.name;
  sceneHint = info.hint;
  document.getElementById('scene-name').textContent = sceneName;
  document.getElementById('scene-hint').textContent = sceneHint;
  for (const b of document.querySelectorAll('[data-scene]')) {
    b.classList.toggle('active', b.dataset.scene === key);
  }
  particles.list = [];
  view.flash = 0;
  updateHud();
}

function detonate(x, y) {
  world.explode(x, y, 190, 620);
  particles.burst(x, y, 46, ['#ffb347', '#ff6b35', '#ffd166', '#8a8f98']);
  particles.dust(x, y, 18);
  view.flash = 1;
  view.flashX = x;
  view.flashY = y;
  sfx.boom();
}

function setTool(next) {
  tool = next;
  for (const btn of document.querySelectorAll('[data-tool]')) {
    btn.classList.toggle('active', btn.dataset.tool === next);
  }
  canvas.style.cursor = next === 'drag' ? 'grab' : next === 'bomb' ? 'crosshair' : 'copy';
  updateGhost();
}

function updateGhost() {
  if (tool === 'ball') view.ghost = { shape: 'circle', r: 26, x: mouse.x, y: mouse.y, color: MAT.ball };
  else if (tool === 'bouncy') view.ghost = { shape: 'circle', r: 22, x: mouse.x, y: mouse.y, color: MAT.bouncy };
  else if (tool === 'box') view.ghost = { shape: 'box', w: 56, h: 56, x: mouse.x, y: mouse.y, color: MAT.wood };
  else if (tool === 'plank') view.ghost = { shape: 'box', w: 130, h: 16, x: mouse.x, y: mouse.y, color: MAT.plank };
  else if (tool === 'crate') view.ghost = { shape: 'box', w: 54, h: 54, x: mouse.x, y: mouse.y, color: MAT.crate };
  else view.ghost = null;
}

function canvasPos(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((evt.clientX - rect.left) / rect.width) * 1280,
    y: ((evt.clientY - rect.top) / rect.height) * 720,
  };
}

canvas.addEventListener('pointerdown', (evt) => {
  sfx.unlock();
  hideTitle();
  const p = canvasPos(evt);
  mouse.x = p.x;
  mouse.y = p.y;
  mouse.down = true;
  canvas.setPointerCapture(evt.pointerId);
  if (tool === 'drag') {
    const b = world.bodyAt(p.x, p.y);
    if (b) {
      world.drag = { body: b, x: p.x, y: p.y };
      canvas.style.cursor = 'grabbing';
    }
  } else if (tool === 'bomb') {
    detonate(p.x, p.y);
  } else if (tool === 'erase') {
    const b = world.bodyAt(p.x, p.y);
    if (b) {
      particles.dust(b.x, b.y, 10);
      world.removeBody(b);
      updateHud();
    }
  } else if (SPAWNS[tool]) {
    const b = SPAWNS[tool]();
    world.addBody(b);
    sfx.click();
    updateHud();
  }
});

canvas.addEventListener('pointermove', (evt) => {
  const p = canvasPos(evt);
  mouse.x = p.x;
  mouse.y = p.y;
  if (world.drag) {
    world.drag.x = p.x;
    world.drag.y = p.y;
  }
  if (mouse.down && tool === 'erase') {
    const b = world.bodyAt(p.x, p.y);
    if (b) {
      particles.dust(b.x, b.y, 10);
      world.removeBody(b);
      updateHud();
    }
  }
  updateGhost();
});

function endPointer() {
  mouse.down = false;
  world.drag = null;
  canvas.style.cursor = tool === 'drag' ? 'grab' : 'copy';
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

function hideTitle() {
  const t = document.getElementById('title');
  if (t) t.classList.add('hidden');
}

document.getElementById('title').addEventListener('click', () => {
  sfx.unlock();
  hideTitle();
});

for (const btn of document.querySelectorAll('[data-tool]')) {
  btn.addEventListener('click', () => { sfx.unlock(); sfx.click(); setTool(btn.dataset.tool); });
}
for (const btn of document.querySelectorAll('[data-scene]')) {
  btn.addEventListener('click', () => {
    sfx.unlock();
    sfx.click();
    loadScene(btn.dataset.scene);
    for (const b of document.querySelectorAll('[data-scene]')) {
      b.classList.toggle('active', b === btn);
    }
  });
}

document.getElementById('btn-gravity').addEventListener('click', () => {
  sfx.unlock();
  world.gravitySign *= -1;
  document.getElementById('btn-gravity').textContent =
    world.gravitySign > 0 ? '🡇 Gravity: Down' : '🡅 Gravity: Up';
  sfx.click();
});
document.getElementById('btn-wind').addEventListener('click', () => {
  sfx.unlock();
  world.wind = world.wind === 0 ? 260 : world.wind > 0 ? -260 : 0;
  document.getElementById('btn-wind').textContent =
    world.wind === 0 ? '🍃 Wind: Off' : world.wind > 0 ? '🍃 Wind: →' : '🍃 Wind: ←';
  view.wind = world.wind;
  sfx.click();
});
document.getElementById('btn-pause').addEventListener('click', () => {
  paused = !paused;
  document.getElementById('btn-pause').textContent = paused ? '▶ Resume' : '⏸ Pause';
  sfx.click();
});
document.getElementById('btn-clear').addEventListener('click', () => {
  sfx.click();
  world.clearDynamic();
  particles.list = [];
  updateHud();
});
document.getElementById('btn-reset').addEventListener('click', () => {
  sfx.click();
  loadScene(currentSceneKey());
});
document.getElementById('btn-sound').addEventListener('click', () => {
  sfx.enabled = !sfx.enabled;
  document.getElementById('btn-sound').textContent = sfx.enabled ? '🔊 Sound: On' : '🔇 Sound: Off';
});

function currentSceneKey() {
  const active = document.querySelector('[data-scene].active');
  return active ? active.dataset.scene : 'tower';
}

window.addEventListener('keydown', (evt) => {
  if (evt.repeat) return;
  const k = evt.key.toLowerCase();
  if (k === '1') setTool('drag');
  else if (k === '2') setTool('ball');
  else if (k === '3') setTool('bouncy');
  else if (k === '4') setTool('box');
  else if (k === '5') setTool('plank');
  else if (k === '6') setTool('crate');
  else if (k === 'b') setTool('bomb');
  else if (k === 'e') setTool('erase');
  else if (k === 'g') document.getElementById('btn-gravity').click();
  else if (k === 'w') document.getElementById('btn-wind').click();
  else if (k === ' ') { evt.preventDefault(); document.getElementById('btn-pause').click(); }
  else if (k === 'r') document.getElementById('btn-reset').click();
  else if (k === 'c') document.getElementById('btn-clear').click();
});

function updateHud() {
  document.getElementById('hud-objects').textContent = String(world.dynamicCount());
  document.getElementById('hud-toppled').textContent = String(world.toppledCount());
}

// ---- Deterministic shot staging: each ?shot= builds a scene, then plays
// a scripted moment so the screenshot shows the game mid-action. ----
function stageShot() {
  if (SHOT === 'cover') {
    loadScene('tower');
    setTool('bomb');
  } else if (SHOT === 'build') {
    loadScene('bridge');
    setTool('plank');
  } else if (SHOT === 'blast') {
    loadScene('pyramid');
    setTool('bomb');
  } else if (SHOT === 'stable') {
    loadScene('pyramid');
    setTool('drag');
  } else {
    loadScene('tower');
  }
  hideTitle();
}

function shotScript(t) {
  if (SHOT === 'cover') {
    if (!shotFired.ball && t > 0.5) {
      // Roll the wrecking ball into the tower, then bomb the base.
      const ball = world.bodies.find((b) => b.kind === 'ball');
      if (ball) ball.vx = 520;
      shotFired.ball = true;
    }
    if (shotFired.ball && !shotFired.boom && t > 1.2) {
      detonate(640, FLOOR_TOP - 60);
      shotFired.boom = true;
    }
    return;
  }
  if (shotFired.done) return;
  if (SHOT === 'build' && t > 0.5) {
    // Drop a ball and a crate onto the bridge deck.
    world.addBody(new Body({ shape: 'circle', x: 560, y: 300, r: 24, kind: 'ball', color: MAT.ball, density: 1.4, restitution: 0.3 }));
    world.addBody(new Body({ shape: 'box', x: 700, y: 280, w: 48, h: 48, kind: 'crate', color: MAT.crate, density: 2.2 }));
    shotFired.done = true;
  }
  if (SHOT === 'blast') {
    // Two bombs: one in the heart of the pyramid, one at its left base,
    // so the screenshot shows a real break-up, not a shrug.
    if (!shotFired.boom1 && t > 0.8) {
      detonate(640, FLOOR_TOP - 150);
      shotFired.boom1 = true;
    }
    if (shotFired.boom1 && !shotFired.boom2 && t > 1.8) {
      detonate(470, FLOOR_TOP - 60);
      shotFired.boom2 = true;
      shotFired.done = true;
    }
  }
}

// ---- Main loop: fixed 1/60 s steps, render every frame. ----
let last = performance.now();
let acc = 0;
let hudTick = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (++hudTick >= 5) {
    hudTick = 0;
    updateHud();
  }
  if (!paused) {
    acc += dt;
    while (acc >= 1 / 60) {
      world.step(1 / 60);
      acc -= 1 / 60;
    }
    shotScript(world.time);
    // Drain impact sounds (throttled inside pop).
    for (const e of world.events) {
      if (e.kind === 'hit') sfx.pop(e.power);
    }
    world.events = [];
    particles.update(dt);
    if (view.flash > 0) view.flash = Math.max(0, view.flash - dt * 2.2);
    if (view.wind !== 0) {
      for (const s of view.streaks) {
        s.x += (view.wind > 0 ? s.speed : -s.speed) * dt;
        if (s.x > 1300) s.x = -20;
        if (s.x < -20) s.x = 1300;
      }
    }
  }
  drawWorld(ctx, world, view);
  requestAnimationFrame(frame);
}

try {
  if (SHOT) stageShot();
  else loadScene('tower');
  setTool('drag');
  updateHud();
  window.__game = {
    world,
    get tool() { return tool; },
    get scene() { return sceneName; },
    get paused() { return paused; },
    loadScene,
    setTool,
    detonate,
  };
  window.__ready = true;
  requestAnimationFrame(frame);
} catch (err) {
  window.__error = String(err && err.message || err);
  throw err;
}
