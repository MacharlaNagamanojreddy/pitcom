/** The 3D world: circuit, scenery and cars. Original low-poly artwork, coloured by team. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { at, HALF_WIDTH, mod, WALL, type Track } from "./track";

const SKY = 0x2a3550, FOG = 0x3a3f55;

/** Inside a hairpin there isn't room for the full verge: stop short of the corner's centre. */
function inside(t: Track, i: number, l: number) {
  let k = 0;
  for (let q = -4; q <= 4; q++) { const v = t.k[(i + q + t.n) % t.n]; if (v * l > 0) k = Math.max(k, Math.abs(v)); }
  return k > 0 ? Math.sign(l) * Math.min(Math.abs(l), Math.max(HALF_WIDTH + 1.4, 0.85 / k)) : l;
}

function strip(t: Track, a: (i: number) => number, b: (i: number) => number, y: number, colour: (i: number) => [number, number, number], from = 0, count = t.n, yB = y, hard = false) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  if (hard) {                    // crisp bands of colour
    for (let q = 0; q < count; q++) {
      const c = colour((from + q) % t.n);
      for (const r of [0, 1]) {
        const i = (from + q + r) % t.n, h = t.h[i], nx = -Math.sin(h), ny = Math.cos(h);
        for (const [l0, yy] of [[a(i), y], [b(i), yB]]) { const l = inside(t, i, l0); pos.push(t.x[i] + nx * l, yy, -(t.y[i] + ny * l)); col.push(...c); }
      }
      const k = q * 4;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  } else for (let q = 0; q <= count; q++) {
    const i = (from + q) % t.n, h = t.h[i], nx = -Math.sin(h), ny = Math.cos(h), c = colour(i);
    for (const [l0, yy] of [[a(i), y], [b(i), yB]]) { const l = inside(t, i, l0); pos.push(t.x[i] + nx * l, yy, -(t.y[i] + ny * l)); col.push(...c); }
    if (q < count) { const k = q * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
function taper(len: number, w0: number, h0: number, w1: number, h1: number, x: number, y: number) {
  // Four-sided wedge along x: (w0,h0) at the back, (w1,h1) at the front.
  const g = new THREE.BoxGeometry(len, 1, 1), p = g.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const f = p.getX(i) > 0; p.setY(i, p.getY(i) * (f ? h1 : h0)); p.setZ(i, p.getZ(i) * (f ? w1 : w0)); }
  g.computeVertexNormals();
  return g.translate(x, y, 0);
}

let body: THREE.BufferGeometry | null = null, dark: THREE.BufferGeometry | null = null;
function carShapes() {
  // Nose towards +x, about 5.4 m long.
  body ??= mergeGeometries([
    taper(2.3, 0.62, 0.5, 0.26, 0.24, 1.55, 0.42),            // nose
    taper(3.0, 0.2, 0.22, 0.64, 0.5, -1.0, 0.46),             // tub, narrowing to the gearbox
    taper(2.2, 0.05, 0.1, 0.34, 0.62, -1.15, 0.84),           // engine cover
    taper(2.1, 0.1, 0.12, 0.52, 0.48, -0.65, 0.42).translate(0, 0, 0.5), taper(2.1, 0.1, 0.12, 0.52, 0.48, -0.65, 0.42).translate(0, 0, -0.5),   // sidepods
    box(0.42, 0.07, 1.8, 2.55, 0.2, 0), box(0.3, 0.06, 1.7, 2.35, 0.32, 0),                // front wing
    box(0.42, 0.09, 1.14, -2.35, 1.02, 0), box(0.2, 0.08, 1.14, -2.5, 1.14, 0),                                                    // rear wing
    box(0.62, 0.62, 0.05, -2.35, 0.86, 0.59), box(0.62, 0.62, 0.05, -2.35, 0.86, -0.59), box(0.4, 0.26, 0.05, 2.5, 0.3, 0.9), box(0.4, 0.26, 0.05, 2.5, 0.3, -0.9),
  ])!;
  const wheel = (x: number, z: number, r: number, w: number) => new THREE.CylinderGeometry(r, r, w, 18).rotateX(Math.PI / 2).translate(x, r, z);
  dark ??= mergeGeometries([
    wheel(1.65, 0.78, 0.36, 0.34), wheel(1.65, -0.78, 0.36, 0.34), wheel(-1.75, 0.76, 0.37, 0.42), wheel(-1.75, -0.76, 0.37, 0.42),
    box(3.6, 0.05, 1.25, -0.3, 0.12, 0), taper(0.7, 0.95, 0.42, 1.1, 0.06, -2.1, 0.26), // floor
    box(0.5, 0.1, 0.5, 0.15, 0.78, 0), box(0.06, 0.28, 0.06, 0.62, 0.78, 0),               // cockpit and halo
    new THREE.TorusGeometry(0.34, 0.045, 6, 16, Math.PI).rotateX(Math.PI / 2).rotateY(-Math.PI / 2).translate(0.2, 0.92, 0),
    box(0.1, 0.5, 0.08, -2.2, 0.72, 0),
  ].map((g) => (g.index ? g : g)))!;
  return { body, dark };
}

export interface CarModel { group: THREE.Group; mats: THREE.MeshStandardMaterial[]; label: THREE.Sprite | null; lamp: THREE.Mesh }

function labelSprite(code: string, color: string) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 80;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(8,8,11,.85)"; g.beginPath(); g.roundRect(8, 8, 240, 64, 16); g.fill();
  g.fillStyle = color; g.beginPath(); g.roundRect(8, 8, 18, 64, [16, 0, 0, 16]); g.fill();
  g.fillStyle = "#fff"; g.font = '700 50px "Titillium Web"'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(code, 138, 43);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false }));
  s.position.y = 2.6;
  return s;
}

let soft: THREE.CanvasTexture | null = null;
function blob() {
  if (soft) return soft;
  const c = document.createElement("canvas");
  c.width = 128; c.height = 64;
  const g = c.getContext("2d")!;
  g.scale(1, 0.5);
  const r = g.createRadialGradient(64, 64, 18, 64, 64, 64);
  r.addColorStop(0, "rgba(0,0,0,.6)"); r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return (soft = new THREE.CanvasTexture(c));
}

function makeCar(color: string, code: string | null): CarModel {
  const { body: b, dark: d } = carShapes();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25, transparent: !!code });
  const black = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.7, transparent: !!code });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(b, paint), new THREE.Mesh(d, black));
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blob(), transparent: true, depthWrite: false }));
  shadow.position.y = 0.06;
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.16).translate(-2.62, 0.45, 0), new THREE.MeshBasicMaterial({ color: 0xff2418 }));
  group.add(shadow, lamp);
  const label = code ? labelSprite(code, color) : null;
  if (label) group.add(label);
  else {                                  // the player's own colours
    const red = new THREE.MeshStandardMaterial({ color: 0xe10600, roughness: 0.35 });
    group.add(new THREE.Mesh(mergeGeometries([box(0.44, 0.1, 1.16, -2.35, 1.025, 0), box(0.22, 0.09, 1.16, -2.5, 1.145, 0), box(0.43, 0.08, 1.82, 2.55, 0.2, 0), new THREE.SphereGeometry(0.2, 14, 10).translate(0.1, 0.9, 0)])!, red));
  }
  return { group, mats: [paint, black], label, lamp };
}

export class View {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2600);
  me: CarModel;
  cars = new Map<string, CarModel>();
  private guide: THREE.Mesh;
  private guideN = 70;
  private cam = new THREE.Vector3();
  private look = new THREE.Vector3();
  private fresh = true;

  constructor(canvas: HTMLCanvasElement, private t: Track, entries: { code: string; color: string }[], mine: string) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    const S = this.scene;
    S.fog = new THREE.Fog(FOG, 180, 1150);
    S.background = this.sky();
    S.add(new THREE.HemisphereLight(0xc6d0ee, 0x2a2c26, 1.7));
    const sun = new THREE.DirectionalLight(0xffd2a0, 1.9);
    sun.position.set(-300, 260, 180);
    S.add(sun);
    this.circuit();
    this.scenery();
    this.me = makeCar(mine, null);
    S.add(this.me.group);
    for (const e of entries) { const c = makeCar(e.color, e.code); this.cars.set(e.code, c); S.add(c.group); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.guideN * 6), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.guideN * 6), 3));
    const idx: number[] = [];
    for (let i = 0; i < this.guideN - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    g.setIndex(idx);
    this.guide = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
    this.guide.frustumCulled = false;
    S.add(this.guide);
  }

  private sky() {
    const c = document.createElement("canvas");
    c.width = 8; c.height = 512;
    const g = c.getContext("2d")!, r = g.createLinearGradient(0, 0, 0, 512);
    r.addColorStop(0, "#0d1428"); r.addColorStop(0.32, "#2a3658"); r.addColorStop(0.47, "#a86a58"); r.addColorStop(0.5, "#d99a6c"); r.addColorStop(0.53, "#3a3f55"); r.addColorStop(1, "#22242c");
    g.fillStyle = r; g.fillRect(0, 0, 8, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    void SKY;
    return tex;
  }

  private add(g: THREE.BufferGeometry, o: THREE.MeshStandardMaterialParameters = {}) {
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, ...o }));
    this.scene.add(m);
    return m;
  }

  private circuit() {
    const t = this.t, W = HALF_WIDTH;
    let cx = 0, cy = 0, far = 0;
    for (let i = 0; i < t.n; i++) { cx += t.x[i] / t.n; cy += t.y[i] / t.n; }
    for (let i = 0; i < t.n; i++) far = Math.max(far, Math.hypot(t.x[i] - cx, t.y[i] - cy));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(far + 1500, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4a5138, roughness: 1 }));
    ground.position.set(cx, -0.06, -cy);
    this.scene.add(ground);
    const run = (i: number) => (Math.floor(i / 5) % 2 ? [0.2, 0.25, 0.15] : [0.23, 0.28, 0.17]) as [number, number, number];
    this.add(strip(t, () => -WALL - 1, () => WALL + 1, 0, run));
    this.add(strip(t, () => -W - 0.6, () => W + 0.6, 0.02, (i) => { const v = 0.1 + 0.012 * Math.sin(i * 1.7); return [v, v, v * 1.08]; }));
    this.add(strip(t, () => -W + 0.15, () => -W - 0.1, 0.035, () => [0.85, 0.85, 0.85]));
    this.add(strip(t, () => W + 0.1, () => W - 0.15, 0.035, () => [0.85, 0.85, 0.85]));
    // Kerbs where it bends.
    const bend = (i: number) => Math.abs(t.k[i]) > 0.0045;
    for (const side of [-1, 1]) {
      let i = 0;
      while (i < t.n) {
        if (!bend(i)) { i++; continue; }
        let n = 0;
        while (i + n < t.n && bend(i + n)) n++;
        if (n > 3) this.add(strip(t, () => side * (W + 1.3), () => side * W, 0.05, (q) => (Math.floor(q / 1) % 2 ? [0.75, 0.06, 0.05] : [0.85, 0.85, 0.85]), i, n, 0.04, true));
        i += n;
      }
    }
    // Barriers.
    for (const side of [-1, 1]) {
      this.add(strip(t, () => side * (WALL + 0.9), () => side * (WALL + 0.9), 0, (i) => (Math.floor(i / 10) % 4 === 0 ? [0.5, 0.06, 0.05] : [0.42, 0.44, 0.48]), 0, t.n, 1.15, true));
    }
    // Start line and gantry.
    const p = at(t, 0);
    const line = document.createElement("canvas");
    line.width = 128; line.height = 16;
    const g = line.getContext("2d")!;
    for (let a = 0; a < 16; a++) for (let b = 0; b < 2; b++) { g.fillStyle = (a + b) % 2 ? "#111" : "#eee"; g.fillRect(a * 8, b * 8, 8, 8); }
    const chk = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(line) }));
    chk.position.set(p.x, 0.045, -p.y); chk.rotation.y = p.h + Math.PI / 2;
    const gantry = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0x1a1a20 });
    for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 8, 0.6), mat); post.position.set(0, 4, s * (W + 3)); gantry.add(post); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.7, W * 2 + 6.6), [mat, this.banner(), mat, mat, mat, mat].map((m) => m)); beam.position.y = 7.4; gantry.add(beam);
    gantry.position.set(p.x, 0, -p.y); gantry.rotation.y = p.h;
    this.scene.add(chk, gantry);
  }

  private banner() {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 80;
    const g = c.getContext("2d")!;
    g.fillStyle = "#e10600"; g.fillRect(0, 0, 1024, 80);
    g.fillStyle = "#fff"; g.font = '700 62px "Titillium Web"'; g.textAlign = "center"; g.textBaseline = "middle";
    for (const x of [200, 512, 824]) g.fillText("Pitcom", x, 43);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: tex });
  }

  private clear(x: number, y: number, r: number) {
    for (let i = 0; i < this.t.n; i += 2) if ((this.t.x[i] - x) ** 2 + (this.t.y[i] - y) ** 2 < r * r) return false;
    return true;
  }

  private scenery() {
    const t = this.t, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const trees: [number, number, number][] = [], poles: [number, number, number][] = [], stands: [number, number, number][] = [];
    for (let i = 0; i < t.n; i += 6) for (const side of [-1, 1]) {
      const l = side * (WALL + 14 + rnd() * 110), p = at(t, i * t.ds, l);
      if (rnd() < 0.62 && this.clear(p.x, p.y, WALL + 9)) trees.push([p.x, p.y, 0.7 + rnd() * 0.9]);
    }
    for (let i = 0; i < t.n; i += 22) { const side = (i / 22) % 2 ? 1 : -1, p = at(t, i * t.ds, side * (WALL + 3.5)); if (this.clear(p.x, p.y, WALL + 1.5)) poles.push([p.x, p.y, p.h + (side > 0 ? -Math.PI / 2 : Math.PI / 2)]); }
    for (let i = 0; i < t.n; i += 14) for (const side of [-1, 1]) {
      const near = Math.min(i * t.ds, t.length - i * t.ds) < 340, p = at(t, i * t.ds, side * (WALL + 14));
      if ((near || (Math.abs(t.k[i]) > 0.012 && Math.sign(t.k[i]) !== side && rnd() < 0.5)) && this.clear(p.x, p.y, WALL + 10)) stands.push([p.x, p.y, p.h + (side > 0 ? Math.PI : 0)]);
    }
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const q = new THREE.InstancedMesh(g, m, Math.max(1, n)); q.count = n; this.scene.add(q); return q; };
    const leaf = inst(new THREE.ConeGeometry(2.6, 7.5, 6).translate(0, 5.4, 0), new THREE.MeshStandardMaterial({ color: 0x2f4630, roughness: 1, flatShading: true }), trees.length);
    const trunk = inst(new THREE.CylinderGeometry(0.3, 0.4, 2, 5).translate(0, 1, 0), new THREE.MeshStandardMaterial({ color: 0x3b2f26 }), trees.length);
    trees.forEach(([x, y, s], i) => { M.compose(V.set(x, 0, -y), Q.identity(), S.setScalar(s)); leaf.setMatrixAt(i, M); trunk.setMatrixAt(i, M); });
    const post = inst(mergeGeometries([new THREE.CylinderGeometry(0.16, 0.22, 15, 6).translate(0, 7.5, 0), new THREE.BoxGeometry(0.3, 0.3, 4).translate(0, 15, 1.6)])!, new THREE.MeshStandardMaterial({ color: 0x3a3c44 }), poles.length);
    const lampM = inst(new THREE.BoxGeometry(1.2, 0.2, 2.6).translate(0, 14.8, 2.6), new THREE.MeshBasicMaterial({ color: 0xfff1d6 }), poles.length);
    poles.forEach(([x, y, r], i) => { M.compose(V.set(x, 0, -y), Q.setFromAxisAngle(up, r - Math.PI / 2 + Math.PI), S.setScalar(1)); post.setMatrixAt(i, M); lampM.setMatrixAt(i, M); });
    // Grandstands full of people.
    const crowd = document.createElement("canvas");
    crowd.width = 256; crowd.height = 64;
    const g = crowd.getContext("2d")!;
    g.fillStyle = "#24242b"; g.fillRect(0, 0, 256, 64);
    const cols = ["#d8c9b8", "#e10600", "#f2f2f2", "#ff8000", "#27b6a0", "#3671c6", "#c9a44c", "#8a8a96"];
    for (let a = 0; a < 1500; a++) { g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.fillRect(rnd() * 256, Math.floor(rnd() * 16) * 4 + 1, 2, 2.4); }
    const ct = new THREE.CanvasTexture(crowd);
    ct.colorSpace = THREE.SRGBColorSpace;
    const slope = inst(new THREE.BoxGeometry(38, 0.5, 13).rotateX(0.55).translate(0, 4.6, 0), new THREE.MeshStandardMaterial({ map: ct, roughness: 1 }), stands.length);
    const roof = inst(new THREE.BoxGeometry(39, 0.4, 9).translate(0, 12, 2.5), new THREE.MeshStandardMaterial({ color: 0x2a2c34 }), stands.length);
    stands.forEach(([x, y, r], i) => { M.compose(V.set(x, 0, -y), Q.setFromAxisAngle(up, r), S.setScalar(1)); slope.setMatrixAt(i, M); roof.setMatrixAt(i, M); });
  }

  size(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  put(c: CarModel, x: number, y: number, h: number, roll = 0) {
    c.group.position.set(x, 0, -y);
    c.group.rotation.set(0, h, roll);
  }

  /** The line to follow: green to go, amber to lift, red to brake. */
  drawGuide(s: number, v: number, ideal: Float64Array, show: boolean) {
    this.guide.visible = show;
    if (!show) return;
    const P = this.guide.geometry.getAttribute("position") as THREE.BufferAttribute, C = this.guide.geometry.getAttribute("color") as THREE.BufferAttribute, t = this.t;
    const i0 = Math.ceil((s + 6) / t.ds);
    for (let q = 0; q < this.guideN; q++) {
      const i = mod(i0 + q, t.n), h = t.h[i], nx = -Math.sin(h), ny = Math.cos(h), dist = q * t.ds + 6;
      P.setXYZ(q * 2, t.x[i] + nx * 0.45, 0.07, -(t.y[i] + ny * 0.45));
      P.setXYZ(q * 2 + 1, t.x[i] - nx * 0.45, 0.07, -(t.y[i] - ny * 0.45));
      const must = Math.sqrt(Math.max(0, v * v - ideal[i] * ideal[i])) , need = (must * must) / (2 * Math.max(1, dist)), f = Math.max(0, Math.min(1, (need - 8) / 22));
      const r = f > 0.5 ? 1 : f * 2, gg = f > 0.5 ? 1 - (f - 0.5) * 1.8 : 0.85;
      for (const k of [0, 1]) C.setXYZ(q * 2 + k, r, gg, 0.15);
    }
    P.needsUpdate = C.needsUpdate = true;
  }

  chase(x: number, y: number, h: number, v: number, dt: number, mode: number) {
    const back = mode === 1 ? 0.1 : mode === 2 ? 15 : 7.6 + v * 0.018, up = mode === 1 ? 1.18 : mode === 2 ? 8.5 : 2.75;
    const want = new THREE.Vector3(x - Math.cos(h) * back, up, -(y - Math.sin(h) * back));
    const aim = new THREE.Vector3(x + Math.cos(h) * 16, mode === 2 ? 0 : 0.9, -(y + Math.sin(h) * 16));
    if (this.fresh || mode === 1) { this.cam.copy(want); this.look.copy(aim); this.fresh = false; }
    else { this.cam.lerp(want, 1 - Math.exp(-dt * 14)); this.look.lerp(aim, 1 - Math.exp(-dt * 11)); }
    // Chasing a moving target leaves the camera trailing: keep it at its distance.
    const dx = this.cam.x - x, dz = this.cam.z + y, d = Math.hypot(dx, dz);
    if (mode !== 1 && d > back * 1.12) { this.cam.x = x + (dx / d) * back * 1.12; this.cam.z = -y + (dz / d) * back * 1.12; }
    this.camera.position.copy(this.cam);
    this.camera.lookAt(this.look);
    const fov = 58 + Math.min(18, v * 0.2);
    if (Math.abs(fov - this.camera.fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
    this.me.group.visible = mode !== 1;
  }

  render() { this.renderer.render(this.scene, this.camera); }

  dispose() {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && m.geometry !== body && m.geometry !== dark) m.geometry.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const q of mats) { const map = (q as THREE.MeshBasicMaterial).map; if (map !== soft) map?.dispose(); q.dispose(); }
    });
    this.renderer.dispose();
  }
}
