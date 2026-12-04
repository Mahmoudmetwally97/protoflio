// Thinking desk: a light WebGL layer of floating brief sheets for the hero.
// OGL (Unlicense). No build step: the browser loads only the modules imported here.
import { Renderer } from './vendor/ogl/src/core/Renderer.js';
import { Camera } from './vendor/ogl/src/core/Camera.js';
import { Transform } from './vendor/ogl/src/core/Transform.js';
import { Program } from './vendor/ogl/src/core/Program.js';
import { Mesh } from './vendor/ogl/src/core/Mesh.js';
import { Plane } from './vendor/ogl/src/extras/Plane.js';

const canvas = document.querySelector('.desk3d');
const hero = document.querySelector('.hero');
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const demo = new URLSearchParams(location.search).has('demo');

const vertex = /* glsl */ `
attribute vec3 position;
attribute vec2 uv;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform float uBend;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  p.z += sin(uv.y * 3.14159265) * uBend;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const fragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec3 uPaper;
uniform vec3 uAccent;
uniform vec3 uInk;
uniform vec3 uFog;
uniform float uSeed;
uniform float uAlpha;
uniform float uFogAmount;
uniform float uLightX;
uniform float uShadow;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float roundedBox(vec2 uv, float r) {
  vec2 d = abs(uv - 0.5) - vec2(0.5 - r);
  return length(max(d, 0.0)) - r;
}

void main() {
  vec2 uv = vUv;
  float edge = roundedBox(uv, 0.03);

  if (uShadow > 0.5) {
    float a = smoothstep(0.09, -0.01, edge) * 0.5;
    if (a <= 0.002) discard;
    gl_FragColor = vec4(0.02, 0.025, 0.02, a);
    return;
  }

  float mask = smoothstep(0.004, -0.004, edge);
  if (mask <= 0.001) discard;

  float fiber = hash(floor(uv * vec2(70.0, 95.0)) + uSeed * 7.0);
  float grain = hash(uv * vec2(430.0, 520.0) + uSeed);

  vec3 col = uPaper * (0.955 + 0.055 * fiber);
  col -= (grain - 0.5) * 0.035;

  col *= 0.84 + 0.24 * (uv.x * 0.55 + (1.0 - uv.y) * 0.45);

  float band = step(0.915, uv.y) * step(0.07, uv.x) * step(uv.x, 0.93);
  col = mix(col, uAccent, band * 0.85);

  float lines = step(0.955, fract(uv.y * 15.0)) * step(0.07, uv.x) * step(uv.x, 0.93) * step(uv.y, 0.88);
  col = mix(col, uInk, lines * 0.10);

  float block = step(0.12, uv.x) * step(uv.x, 0.78) * step(0.18, uv.y) * step(uv.y, 0.62);
  col = mix(col, uInk, block * 0.03);

  float rim = smoothstep(0.018, 0.0, abs(edge));
  col = mix(col, uAccent, rim * 0.5);

  // soft specular sweep that follows the pointer, like light moving over the desk
  float spec = smoothstep(0.55, 1.0, 1.0 - abs(uv.x - uLightX) * 1.8) * (0.35 + 0.65 * uv.y);
  col += spec * 0.10;

  // depth: sheets further back sink into the hero colour
  col = mix(col, uFog, uFogAmount);

  gl_FragColor = vec4(col, mask * uAlpha);
}`;

// x, y, z, rotation, size, seed, depth factor (pointer parallax), bend, fog
const sheets = [
  { x: -3.35, y: 0.95, z: -2.6, rx: 0.16, ry: -0.5, rz: -0.2, w: 1.05, h: 1.35, seed: 1.3, depth: 0.2, bend: 0.12, fog: 0.30 },
  { x: -2.15, y: 1.30, z: -2.2, rx: 0.2, ry: -0.3, rz: 0.14, w: 0.95, h: 1.2, seed: 7.7, depth: 0.25, bend: -0.1, fog: 0.26 },
  { x: -3.05, y: 0.0, z: -1.2, rx: 0.12, ry: -0.46, rz: -0.16, w: 1.2, h: 1.52, seed: 4.1, depth: 0.55, bend: 0.14, fog: 0.16 },
  { x: -2.45, y: 0.06, z: -0.4, rx: -0.06, ry: -0.26, rz: 0.07, w: 1.3, h: 1.68, seed: 4.7, depth: 1.0, bend: -0.15, fog: 0.06 },
  { x: -3.35, y: -0.85, z: 0.2, rx: 0.17, ry: -0.5, rz: 0.22, w: 1.05, h: 1.34, seed: 9.1, depth: 1.4, bend: 0.1, fog: 0 },
  { x: -2.25, y: -1.3, z: -1.7, rx: -0.24, ry: 0.22, rz: 0.12, w: 0.9, h: 1.16, seed: 6.4, depth: 0.35, bend: -0.12, fog: 0.22 },
  { x: -1.75, y: -0.75, z: -2.9, rx: 0.1, ry: 0.12, rz: -0.08, w: 0.8, h: 1.02, seed: 3.3, depth: 0.15, bend: 0.08, fog: 0.36 },
];

const FOG = [0.125, 0.137, 0.121];
const INTRO = 1.5;
const INTRO_STAGGER = 0.085;

let renderer, camera, scene, groups = [];
let running = false;
let rafId = 0;
let start = 0;
let built = false;
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
let scrollTilt = 0;

const easeOut = (p) => 1 - Math.pow(1 - p, 3);

function size() {
  const w = hero.clientWidth;
  const h = hero.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h);
  camera.perspective({ aspect: w / h });
}

function makeProgram(gl, uniforms) {
  return new Program(gl, {
    vertex,
    fragment,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    cullFace: false,
    uniforms,
  });
}

function build() {
  renderer = new Renderer({ canvas, alpha: true, antialias: true, dpr: Math.min(window.devicePixelRatio || 1, 2) });
  const gl = renderer.gl;
  gl.clearColor(0, 0, 0, 0);
  camera = new Camera(gl, { fov: 40, near: 0.1, far: 50 });
  camera.position.set(0, 0, 6);
  scene = new Transform();

  const geometry = new Plane(gl, { width: 1, height: 1, widthSegments: 20, heightSegments: 20 });

  sheets.forEach((s) => {
    const group = new Transform();
    group.position.set(s.x, s.y, s.z - 7);
    group.rotation.set(s.rx, s.ry, s.rz);
    group.userData = s;

    const paperProgram = makeProgram(gl, {
      uPaper: { value: [0.968, 0.951, 0.905] },
      uAccent: { value: [0.910, 0.631, 0.427] },
      uInk: { value: [0.10, 0.11, 0.10] },
      uFog: { value: FOG },
      uSeed: { value: s.seed },
      uAlpha: { value: 0 },
      uFogAmount: { value: s.fog },
      uLightX: { value: 0.5 },
      uBend: { value: s.bend },
      uShadow: { value: 0 },
    });

    const paper = new Mesh(gl, { geometry, program: paperProgram });
    paper.scale.set(s.w, s.h, 1);
    group.addChild(paper);

    const shadowProgram = makeProgram(gl, {
      uPaper: { value: [0, 0, 0] },
      uAccent: { value: [0, 0, 0] },
      uInk: { value: [0, 0, 0] },
      uFog: { value: FOG },
      uSeed: { value: 0 },
      uAlpha: { value: 0.34 * (1 - s.fog * 0.7) },
      uFogAmount: { value: 0 },
      uLightX: { value: 0.5 },
      uBend: { value: 0 },
      uShadow: { value: 1 },
    });
    const shadow = new Mesh(gl, { geometry, program: shadowProgram });
    shadow.scale.set(s.w * 1.035, s.h * 1.025, 1);
    shadow.position.set(0.06, -0.08, -0.05);
    group.addChild(shadow);

    group.paper = paper;
    group.shadow = shadow;
    scene.addChild(group);
    groups.push(group);
  });

  built = true;
  size();
  window.addEventListener('resize', size, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(size).observe(hero);
  canvas.dataset.ready = '1';
}

function place(g, i, t, scrollTilt) {
  const s = g.userData;
  const intro = Math.min(1, Math.max(0, (t - i * INTRO_STAGGER) / INTRO));
  const e = easeOut(intro);

  g.rotation.x = s.rx + Math.sin(t * 0.33 + i) * 0.05 + scrollTilt * 0.45;
  g.rotation.y = s.ry + Math.cos(t * 0.27 + i * 1.7) * 0.07 + pointer.x * 0.10 * s.depth;
  g.rotation.z = s.rz + Math.sin(t * 0.21 + i * 2.1) * 0.035;
  g.position.x = s.x + pointer.x * 0.16 * s.depth + (1 - e) * (s.x > -2.4 ? 1.4 : -1.2);
  g.position.y = s.y + pointer.y * 0.10 * s.depth + Math.sin(t * 0.38 + i) * 0.03 - scrollTilt * 0.3 * s.depth;
  g.position.z = s.z - (1 - e) * 7;
  g.paper.program.uniforms.uAlpha.value = e * (1 - s.fog * 0.28);
  g.paper.program.uniforms.uLightX.value = 0.5 + pointer.x * 0.4 + (1 - e) * 0.3;
  g.shadow.program.uniforms.uAlpha.value = e * 0.34 * (1 - s.fog * 0.7);
}

function frame(now) {
  if (!start) start = now;
  const t = (now - start) / 1000;

  if (demo) {
    pointer.tx = Math.sin(t * 0.75) * 0.95;
    pointer.ty = Math.cos(t * 0.5) * 0.45;
  }

  pointer.x += (pointer.tx - pointer.x) * 0.06;
  pointer.y += (pointer.ty - pointer.y) * 0.06;

  const scrollProgress = Math.min(1, Math.max(0, window.scrollY / Math.max(1, hero.clientHeight)));
  scrollTilt += (scrollProgress - scrollTilt) * 0.08;

  camera.position.z = 6 - scrollTilt * 0.9;
  camera.position.y = scrollTilt * 0.22;
  camera.rotation.x = -scrollTilt * 0.05;

  groups.forEach((g, i) => place(g, i, t, scrollTilt));

  renderer.render({ scene, camera });
  rafId = requestAnimationFrame(frame);
}

function startLoop() {
  if (!built || running) return;
  running = true;
  rafId = requestAnimationFrame(frame);
}

function stopLoop() {
  running = false;
  cancelAnimationFrame(rafId);
}

function staticFrame() {
  groups.forEach((g, i) => {
    const s = g.userData;
    g.position.set(s.x, s.y, s.z);
    g.rotation.set(s.rx, s.ry, s.rz);
    g.paper.program.uniforms.uAlpha.value = 1 - s.fog * 0.28;
    g.shadow.program.uniforms.uAlpha.value = 0.34 * (1 - s.fog * 0.7);
  });
  camera.position.set(0, 0, 6);
  camera.rotation.set(0, 0, 0);
  renderer.render({ scene, camera });
}

function init() {
  if (!canvas || !hero) return;
  if (window.innerWidth < 900) return;
  if (!built) build();
  canvas.classList.add('on');

  if (reduce.matches) {
    staticFrame();
    reduce.addEventListener('change', () => (reduce.matches ? (stopLoop(), staticFrame()) : startLoop()));
    return;
  }

  startLoop();

  if (demo) return;

  hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
    pointer.ty = ((e.clientY - r.top) / r.height - 0.5) * -2;
  }, { passive: true });
  hero.addEventListener('pointerleave', () => { pointer.tx = 0; pointer.ty = 0; });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      entries.forEach((en) => (en.isIntersecting ? startLoop() : stopLoop()));
    }, { threshold: 0 }).observe(hero);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (!reduce.matches) startLoop();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
