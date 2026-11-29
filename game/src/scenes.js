// scenes.js — deterministic one-click preset scenes for Tumbleworks.
// Every scene is built from the same seeded RNG, so a given seed always
// builds the same tower, domino run, bridge or pyramid.

import { Body, mulberry32 } from './physics.js';

export const WORLD_W = 1280;
export const WORLD_H = 720;
export const FLOOR_TOP = 668; // y of the ground surface

// Palette: materials read as wood, steel, rubber and stone at a glance.
export const MAT = {
  wood: '#b07a45',
  woodDark: '#8a5a2b',
  plank: '#c89b6a',
  steel: '#7a8a99',
  stone: '#9a9aa2',
  ball: '#3d9be9',
  bouncy: '#e74c3c',
  crate: '#a06a2e',
  domino: '#f2ede4',
};

function floorAndWalls(world) {
  // Ground, side walls and a ceiling so nothing escapes the sandbox.
  world.addBody(new Body({ shape: 'box', x: WORLD_W / 2, y: FLOOR_TOP + 26, w: WORLD_W + 400, h: 52, static: true, kind: 'ground', color: '#5d5347' }));
  world.addBody(new Body({ shape: 'box', x: -26, y: WORLD_H / 2, w: 52, h: WORLD_H + 400, static: true, kind: 'wall', color: '#5d5347' }));
  world.addBody(new Body({ shape: 'box', x: WORLD_W + 26, y: WORLD_H / 2, w: 52, h: WORLD_H + 400, static: true, kind: 'wall', color: '#5d5347' }));
  world.addBody(new Body({ shape: 'box', x: WORLD_W / 2, y: -26, w: WORLD_W + 400, h: 52, static: true, kind: 'wall', color: '#5d5347' }));
}

export function buildBase(world) {
  world.bodies = [];
  world.time = 0;
  world.drag = null;
  world.events = [];
  floorAndWalls(world);
}

// A tall brick tower — offset rows, like a real wall, so it stands on its
// own and only falls when the player knocks it down.
export function buildTower(world, seed = 7) {
  buildBase(world);
  const rng = mulberry32(seed);
  const cx = WORLD_W / 2;
  const bw = 80;
  const bh = 28;
  const rows = 10;
  for (let r = 0; r < rows; r++) {
    const y = FLOOR_TOP - bh / 2 - r * bh;
    // Even rows: 4 bricks side by side. Odd rows: 3 bricks centred on the
    // joints below, so every brick spans two bricks underneath and the
    // wall stands on its own.
    const count = r % 2 === 0 ? 4 : 3;
    const rowW = count * bw;
    for (let i = 0; i < count; i++) {
      const x = cx - rowW / 2 + bw / 2 + i * bw + (rng() - 0.5) * 2;
      world.addBody(new Body({
        shape: 'box', x, y, w: bw - 2, h: bh - 2,
        kind: 'block', color: (r + i) % 2 === 0 ? MAT.wood : MAT.woodDark,
        friction: 0.6, restitution: 0.05,
      }));
    }
  }
  // A heavy crate crowns the tower — the prize for knocking it down.
  world.addBody(new Body({
    shape: 'box', x: cx, y: FLOOR_TOP - rows * bh - 22, w: 44, h: 44,
    kind: 'crate', color: MAT.crate, density: 2.2, friction: 0.55,
  }));
  // A wrecking ball parked at the left, ready to roll.
  const ball = new Body({
    shape: 'circle', x: 150, y: FLOOR_TOP - 34, r: 34,
    kind: 'ball', color: MAT.ball, density: 1.6, restitution: 0.35,
  });
  ball.vx = 0;
  world.addBody(ball);
  return { name: 'Tower', hint: 'Roll the ball in, or drop a bomb at the base.' };
}

// A chain of standing dominoes with a ball to set them off.
export function buildDomino(world, seed = 7) {
  buildBase(world);
  const rng = mulberry32(seed);
  const startX = 180;
  const gap = 62;
  const count = 14;
  for (let i = 0; i < count; i++) {
    const x = startX + i * gap;
    const y = FLOOR_TOP - 38;
    const lean = (rng() - 0.5) * 0.03;
    world.addBody(new Body({
      shape: 'box', x, y, w: 14, h: 76, angle: lean,
      kind: 'domino', color: i % 2 === 0 ? MAT.domino : '#2e3440',
      friction: 0.35, restitution: 0.05, density: 0.9,
    }));
  }
  // The finale: a bouncy ball parked after the last domino, and a small
  // stack of crates for it to crash into once the chain reaches it.
  const ball = new Body({
    shape: 'circle', x: startX + count * gap + 60, y: FLOOR_TOP - 22, r: 22,
    kind: 'bouncy', color: MAT.bouncy, restitution: 0.85, density: 1,
  });
  world.addBody(ball);
  for (let i = 0; i < 3; i++) {
    world.addBody(new Body({
      shape: 'box', x: startX + count * gap + 150 + i * 4, y: FLOOR_TOP - 24 - i * 48, w: 48, h: 48,
      kind: 'crate', color: MAT.crate, density: 2, friction: 0.55,
    }));
  }
  return { name: 'Domino Run', hint: 'Flick the first domino — or the ball — and watch the chain.' };
}

// A plank bridge between two stone pillars, loaded with a heavy crate.
export function buildBridge(world, seed = 7) {
  buildBase(world);
  const rng = mulberry32(seed);
  const leftX = 380;
  const rightX = 900;
  const deckY = FLOOR_TOP - 190;
  // Stone pillars.
  for (const px of [leftX, rightX]) {
    world.addBody(new Body({
      shape: 'box', x: px, y: FLOOR_TOP - 95, w: 64, h: 190,
      kind: 'block', color: MAT.stone, friction: 0.7, density: 3,
    }));
  }
  // The deck is one long beam resting on both pillars, with short cross
  // planks laid on top of it. (Planks side by side at the same height do
  // NOT hold each other up — their side faces only touch edge to edge —
  // so the beam is what carries the load.)
  const beam = new Body({
    shape: 'box', x: (leftX + rightX) / 2, y: deckY, w: rightX - leftX + 40, h: 16,
    kind: 'plank', color: MAT.plank, friction: 0.55, restitution: 0.05,
  });
  world.addBody(beam);
  for (let i = 0; i < 5; i++) {
    const x = leftX + 60 + i * 110;
    world.addBody(new Body({
      shape: 'box', x, y: deckY - 15, w: 92, h: 14,
      kind: 'plank', color: i % 2 === 0 ? MAT.wood : MAT.plank,
      friction: 0.55, restitution: 0.05,
    }));
  }
  // The load: a heavy crate in the middle, a bouncy ball on top of it.
  const crate = new Body({
    shape: 'box', x: (leftX + rightX) / 2, y: deckY - 48, w: 52, h: 52,
    kind: 'crate', color: MAT.crate, density: 2.4, friction: 0.55,
  });
  world.addBody(crate);
  world.addBody(new Body({
    shape: 'circle', x: (leftX + rightX) / 2, y: deckY - 94, r: 20,
    kind: 'bouncy', color: MAT.bouncy, restitution: 0.85,
  }));
  // A ball rolls in from the left pillar and across the deck to test it.
  const ball = new Body({
    shape: 'circle', x: leftX, y: deckY - 26, r: 26,
    kind: 'ball', color: MAT.ball, density: 1.4, restitution: 0.3,
  });
  ball.vx = 200;
  world.addBody(ball);
  return { name: 'Bridge', hint: 'How much weight can the bridge take before it gives way?' };
}

// A neat pyramid of blocks — stable until you disturb it.
export function buildPyramid(world, seed = 7) {
  buildBase(world);
  const rng = mulberry32(seed);
  const cx = WORLD_W / 2;
  const bw = 84;
  const bh = 30;
  const rows = 7;
  for (let r = 0; r < rows; r++) {
    const count = rows - r;
    const y = FLOOR_TOP - bh / 2 - r * bh;
    const rowW = count * bw;
    for (let i = 0; i < count; i++) {
      const x = cx - rowW / 2 + bw / 2 + i * bw + (rng() - 0.5) * 2;
      world.addBody(new Body({
        shape: 'box', x, y, w: bw - 2, h: bh - 2,
        kind: 'block',
        color: r % 2 === 0 ? MAT.wood : MAT.woodDark,
        friction: 0.6, restitution: 0.05,
      }));
    }
  }
  return { name: 'Pyramid', hint: 'Perfectly stable — until the first bomb.' };
}

export const SCENES = {
  tower: buildTower,
  domino: buildDomino,
  bridge: buildBridge,
  pyramid: buildPyramid,
};
