import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BOTTLE, HEADER, NEST, PLINTH, RADIUS, SHELF, STEP, WALL, layoutRack, lineUp, placeAt, usage, type Layout, type Place } from './cabinet';
import { occupied, slotKey, title, windowFor } from './logic';
import type { Cellar, Color, Rack, Wine } from './types';

export const CAPSULE: Record<Color | 'inconnue', string> = { rouge: '#8c1f3b', blanc: '#d9c25a', 'rosé': '#e8917f', moelleux: '#d98a1f', effervescent: '#7fa8a0', inconnue: '#8a8f94' };
const GLASS: Record<Color | 'inconnue', string> = { rouge: '#17261b', blanc: '#737d3a', 'rosé': '#bd7268', moelleux: '#935c18', effervescent: '#1b4034', inconnue: '#39464a' };
const RING = { boire: '#4fd0ab', vite: '#ff7a3d', choisi: '#ffd98a' };
/** `highlight` : vins à mettre en valeur, les autres s'assombrissent. `focus` : casier à cadrer, ou tous. */
export interface SceneOptions { placing: boolean; layer: number; highlight: ReadonlySet<string> | null; focus: string | null; open: boolean }

interface Unit { rack: Rack; layout: Layout; group: THREE.Group; x: number; leaves: { pivot: THREE.Group; dir: 1 | -1 }[]; owned: Disposable3[] }
interface Disposable3 { dispose(): void }
interface Item { matrix: THREE.Matrix4; color: string; slot: string }

const DEG = Math.PI / 180, FOV = 15, VIEW = -0.19, FRONT = -0.16;
/** Porte ouverte vue presque par la tranche : elle se voit sans cacher de bouteille ni prendre la largeur de l'écran. */
const OPEN: Record<-1 | 1, number> = { [-1]: 84 * DEG, 1: 122 * DEG };
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Texture dessinée sur place : rien n'est téléchargé, l'app reste utilisable hors connexion. */
function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** Solide de révolution. La 3e valeur d'un point l'assombrit : épaisseur du verre au talon et à l'épaule. */
function lathe(pts: number[][], seg = 28) {
  const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x!, y!)), seg), c = new Float32Array((seg + 1) * pts.length * 3);
  for (let i = 0; i < c.length; i++) c[i] = pts[Math.floor(i / 3) % pts.length]![2] ?? 1;
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

export class Cellar3D {
  readonly host = document.createElement('div');
  /** Prévient l'écran quand la vue a été déplacée à la main, pour proposer de la recentrer. */
  onMove: (moved: boolean) => void = () => {};
  /** Le téléphone a repris puis rendu la mémoire graphique, souvent après un passage en arrière-plan : la scène est à refaire. */
  onRestore: () => void = () => {};
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 400);
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private room = new THREE.Group();
  private bottles = new THREE.Group();
  private key = new THREE.DirectionalLight('#fff4e4', 2);
  private glow = new THREE.PointLight('#dfeaff', 0, 0, 1.6);
  private ro: ResizeObserver;
  private units: Unit[] = [];
  private keep: Disposable3[] = [];
  private shape = ''; private focus: string | null | undefined; private open = 0; private opening = false; private drawn = false; moved = false;
  private layer = 0; private occ = new Map<string, Wine>();
  private queued = false; private dead = false;
  private tweens = new Map<string, { start: number; ms: number; step: (t: number) => void }>();
  private geo: Record<'still' | 'stillCap' | 'fizz' | 'fizzCap' | 'stillLow' | 'stillCapLow' | 'fizzLow' | 'fizzCapLow' | 'label' | 'ring' | 'spot' | 'bar', THREE.BufferGeometry>;
  private mat: Record<'glass' | 'capsule' | 'label' | 'glassDim' | 'capsuleDim' | 'labelDim' | 'ring' | 'free' | 'ghost' | 'shell' | 'inner' | 'wood' | 'slat' | 'metal' | 'pane' | 'led' | 'halo' | 'floor' | 'back', THREE.Material>;

  constructor(private onPick: (slot: string, wine: Wine | null) => void) {
    this.host.className = 'cabinet';
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    Object.assign(this.renderer, { toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.15 });
    Object.assign(this.renderer.shadowMap, { enabled: true, type: THREE.PCFShadowMap, autoUpdate: false });
    this.host.append(this.renderer.domElement);
    this.geo = this.geometries(); this.mat = this.materials(); this.studio();
    this.key.castShadow = true; this.key.shadow.mapSize.set(2048, 2048); Object.assign(this.key.shadow, { bias: -0.0006, normalBias: 0.03, radius: 3 });
    this.scene.add(new THREE.HemisphereLight('#f3f6ff', '#3b3430', 0.75), this.key, this.key.target, this.glow, this.room, this.bottles);

    const el = this.renderer.domElement;
    this.controls = new OrbitControls(this.camera, el);
    Object.assign(this.controls, { enableDamping: false, minAzimuthAngle: -0.85, maxAzimuthAngle: 0.85, minPolarAngle: 1.05, maxPolarAngle: 1.68, zoomToCursor: true, screenSpacePanning: true });
    this.controls.addEventListener('change', () => { this.clamp(); this.draw(); });
    this.controls.addEventListener('start', () => { this.tweens.delete('camera'); });
    let start: [number, number] | null = null, many = false, tap = false;
    el.addEventListener('pointerdown', e => { many = !e.isPrimary; start = [e.clientX, e.clientY]; });
    el.addEventListener('pointermove', e => {
      if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) >= 8) this.setMoved(true);
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const hit = this.at(e); el.title = hit?.wine ? [title(hit.wine), hit.wine.vintage].filter(Boolean).join(' ') : ''; el.style.cursor = hit && (hit.wine || this.placing) ? 'pointer' : 'grab';
    });
    el.addEventListener('webglcontextrestored', () => { if (!this.dead) this.onRestore(); });
    el.addEventListener('wheel', () => this.setMoved(true), { passive: true });
    el.addEventListener('pointerup', e => { tap = !!start && !many && e.isPrimary && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 8; start = null; });
    el.addEventListener('pointercancel', () => { start = null; tap = false; });
    // On attend le clic : une fiche ouverte dès le lever du doigt serait refermée par le clic qui suit.
    el.addEventListener('click', e => { if (!tap) return; tap = false; const hit = this.at(e); if (hit) this.onPick(hit.slot, hit.wine); });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.host);
  }
  private placing = false;

  // --- Matières et formes partagées par toutes les armoires ---
  private geometries() {
    const still = [[0, 0.3, 1.5], [0.1, 0.28, 1.35], [0.22, 0.14, 0.8], [0.31, 0.02, 0.4], [0.36, 0, 0.5], [0.42, 0.025, 0.75], [RADIUS, 0.09, 0.9], [RADIUS, 0.3], [RADIUS, 2.02], [0.43, 2.16, 0.9], [0.36, 2.32, 0.7], [0.24, 2.46, 0.6], [0.17, 2.58, 0.6], [0.155, 2.72], [0.155, BOTTLE - 0.02], [0, BOTTLE - 0.02]];
    const fizz = [[0, 0.42, 1.5], [0.09, 0.4, 1.3], [0.2, 0.2, 0.75], [0.3, 0.03, 0.4], [0.37, 0, 0.5], [0.43, 0.03, 0.75], [RADIUS, 0.12], [RADIUS, 1.72], [0.42, 1.96], [0.34, 2.24], [0.24, 2.5], [0.19, 2.7], [0.175, BOTTLE - 0.02], [0, BOTTLE - 0.02]];
    const cap = [[0.17, 2.42], [0.168, 2.62], [0.172, BOTTLE - 0.24], [0.195, BOTTLE - 0.22], [0.195, BOTTLE - 0.1], [0.178, BOTTLE - 0.08], [0.17, BOTTLE - 0.015], [0.14, BOTTLE], [0, BOTTLE]];
    const foil = [[0.315, 2.32], [0.25, 2.5], [0.205, 2.72], [0.225, 2.76], [0.225, 2.9], [0.24, 2.96], [0.225, BOTTLE - 0.02], [0.15, BOTTLE + 0.03], [0, BOTTLE + 0.035]];
    const label = new THREE.CylinderGeometry(RADIUS + 0.006, RADIUS + 0.006, 0.95, 20, 1, true, -1.25, 2.5); label.translate(0, 1.12, 0); label.rotateY(Math.PI);
    return { still: lathe(still, 32), stillCap: lathe(cap, 20), fizz: lathe(fizz, 32), fizzCap: lathe(foil, 20), stillLow: lathe(still, 14), stillCapLow: lathe(cap, 14), fizzLow: lathe(fizz, 14), fizzCapLow: lathe(foil, 14), label, ring: new THREE.TorusGeometry(RADIUS - 0.005, 0.028, 6, 36), spot: new THREE.PlaneGeometry(0.96, 0.96), bar: new THREE.BoxGeometry(1, 1, 1) };
  }
  private materials() {
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o), tex = <T extends THREE.Texture>(t: T) => { this.keep.push(t); return t; };
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const wood = tex(paint(1024, 64, g => {
      g.fillStyle = '#d8b183'; g.fillRect(0, 0, 1024, 64);
      for (let i = 0; i < 260; i++) { const y = rnd() * 64, a = 0.03 + rnd() * 0.1; g.strokeStyle = rnd() > 0.45 ? `rgba(132,88,46,${a})` : `rgba(255,232,196,${a})`; g.lineWidth = 0.5 + rnd() * 1.6; const x = rnd() * 900 - 100, l = 150 + rnd() * 700; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + l / 3, y + rnd() * 5 - 2.5, x + l / 1.5, y + rnd() * 5 - 2.5, x + l, y + rnd() * 3 - 1.5); g.stroke(); }
    }));
    const spot = (plus: boolean) => tex(paint(128, 128, g => {
      const c = plus ? '#4fd0ab' : '#ffffff'; g.lineWidth = plus ? 7 : 4; g.strokeStyle = c;
      if (plus) { g.fillStyle = 'rgba(47,160,128,.38)'; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.fill(); }
      g.beginPath(); g.arc(64, 64, 52, 0, 7); g.stroke();
      if (plus) { g.lineCap = 'round'; g.lineWidth = 9; g.strokeStyle = '#eafff7'; g.beginPath(); g.moveTo(64, 44); g.lineTo(64, 84); g.moveTo(44, 64); g.lineTo(84, 64); g.stroke(); }
    }));
    const pane = tex(paint(256, 256, g => {
      const a = g.createLinearGradient(0, 0, 256, 190); [[0, 0.1], [0.28, 0.05], [0.3, 0.2], [0.42, 0.12], [0.44, 0.03], [0.5, 0.03], [0.51, 0.1], [0.56, 0.07], [0.57, 0.02], [1, 0.04]].forEach(([p, o]) => a.addColorStop(p!, `rgba(214,228,244,${o})`)); g.fillStyle = a; g.fillRect(0, 0, 256, 256);
    }));
    const halo = tex(paint(64, 256, g => { const a = g.createLinearGradient(0, 0, 0, 256); a.addColorStop(0, 'rgba(176,204,255,.5)'); a.addColorStop(0.2, 'rgba(140,176,236,.3)'); a.addColorStop(0.5, 'rgba(110,140,200,.1)'); a.addColorStop(1, 'rgba(80,100,160,0)'); g.fillStyle = a; g.fillRect(0, 0, 64, 256); }));
    const floor = tex(paint(256, 256, g => { const a = g.createRadialGradient(128, 128, 10, 128, 128, 126); a.addColorStop(0, 'rgba(30,24,32,.6)'); a.addColorStop(0.55, 'rgba(30,24,32,.32)'); a.addColorStop(1, 'rgba(30,24,32,0)'); g.fillStyle = a; g.fillRect(0, 0, 256, 256); }));
    const flat = (o: THREE.MeshBasicMaterialParameters) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, ...o });
    return {
      glass: std({ vertexColors: true, roughness: 0.09, envMapIntensity: 1.25 }), capsule: std({ roughness: 0.36, metalness: 0.35 }), label: std({ color: '#efe6d2', roughness: 0.8 }),
      glassDim: std({ vertexColors: true, color: '#3a3c40', roughness: 0.5, envMapIntensity: 0.14 }), capsuleDim: std({ color: '#3a3c40', roughness: 0.7, envMapIntensity: 0.14 }), labelDim: std({ color: '#3a3833', roughness: 1, envMapIntensity: 0.14 }),
      ring: new THREE.MeshBasicMaterial({ toneMapped: false }), free: flat({ map: spot(true) }), ghost: flat({ map: spot(false), opacity: 0.17 }),
      shell: std({ color: '#101113', roughness: 0.34, metalness: 0.25, envMapIntensity: 0.9 }), inner: std({ color: '#17191d', roughness: 0.75, envMapIntensity: 0.5 }), back: std({ color: '#1b1e24', roughness: 0.9, envMapIntensity: 0.35 }),
      wood: std({ map: wood, roughness: 0.58, envMapIntensity: 0.55 }), slat: std({ color: '#b98f60', roughness: 0.8, envMapIntensity: 0.4 }), metal: std({ color: '#5a5f66', roughness: 0.35, metalness: 0.85 }),
      pane: flat({ map: pane, side: THREE.DoubleSide }), led: new THREE.MeshBasicMaterial({ color: '#eaf2ff', toneMapped: false }), halo: flat({ map: halo, blending: THREE.AdditiveBlending }), floor: flat({ map: floor }),
    };
  }
  /** Petit studio photo : des panneaux lumineux que le verre et la laque reflètent. */
  private studio() {
    const s = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), used: THREE.Material[] = [];
    const add = (c: string, k: number, p: number[], z: number[], back = false) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: back ? THREE.BackSide : THREE.FrontSide }); used.push(m); const o = new THREE.Mesh(box, m); o.position.set(p[0]!, p[1]!, p[2]!); o.scale.set(z[0]!, z[1]!, z[2]!); s.add(o); };
    add('#2a2d33', 1, [0, 0, 0], [30, 30, 30], true);
    add('#fff6ea', 9, [-7, 5, 11], [4, 8, 0.2]); add('#e6eeff', 5, [8, 2, 10], [1.4, 13, 0.2]); add('#ffffff', 5, [0, 13, 3], [14, 0.2, 5]); add('#ffe2bd', 1.6, [0, -13, 6], [20, 0.2, 14]); add('#dfe9ff', 4, [-14, 1, 0], [0.2, 14, 3]);
    const p = new THREE.PMREMGenerator(this.renderer), rt = p.fromScene(s, 0.02);
    this.scene.environment = rt.texture; this.scene.environmentIntensity = 0.75; this.keep.push(rt); p.dispose(); box.dispose(); used.forEach(m => m.dispose());
  }

  // --- Construction d'une armoire ---
  private build(rack: Rack, x: number, l: Layout): Unit {
    const group = new THREE.Group(), owned: Disposable3[] = [], { mat } = this; group.position.x = x;
    const put = (g: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz: number, to: THREE.Object3D = group) => { const o = new THREE.Mesh(g, m); o.position.set(px, py, pz); to.add(o); return o; };
    const block = (m: THREE.Material, w: number, h: number, d: number, px: number, py: number, pz: number, r = 0, to: THREE.Object3D = group) => {
      if (!r) { const o = put(this.geo.bar, m, px, py, pz, to); o.scale.set(w, h, d); o.receiveShadow = true; return o; }
      const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)); owned.push(g); const o = put(g, m, px, py, pz, to); o.receiveShadow = true; return o;
    };
    const { width: W, height: H, depth: D, innerWidth: iw, innerHeight: ih } = l, body = H - PLINTH, mid = PLINTH + body / 2, z = -D / 2, floor = PLINTH + WALL;
    for (const s of [-1, 1]) block(mat.shell, WALL, body, D, s * (W - WALL) / 2, mid, z, 0.06);
    block(mat.shell, W - 0.04, WALL, D, 0, H - WALL / 2, z, 0.06); block(mat.shell, W - 0.04, WALL, D, 0, PLINTH + WALL / 2, z, 0.06);
    block(mat.back, iw, ih, 0.06, 0, floor + ih / 2, -D + 0.1);
    for (const s of [-1, 1]) { block(mat.inner, 0.02, ih, D - 0.2, s * (iw / 2 - 0.01), floor + ih / 2, z); for (const pz of [-0.5, -D + 0.5]) { const o = block(mat.shell, 0.34, PLINTH, 0.34, s * (W / 2 - 0.4), PLINTH / 2, pz); o.castShadow = false; } }
    block(mat.shell, W - 1.1 > 0 ? W - 1.1 : W * 0.5, PLINTH * 0.6, D - 0.9, 0, PLINTH * 0.7, z);

    // Bandeau du haut : afficheur et éclairage.
    const top = floor + ih; block(mat.back, iw, HEADER - 0.16, 0.5, 0, top - (HEADER - 0.16) / 2, FRONT - 0.32);
    const led = put(this.geo.bar, mat.led, 0, top - HEADER + 0.13, FRONT - 0.34); led.scale.set(iw * 0.94, 0.045, 0.16);
    const halo = put(this.geo.spot, mat.halo, 0, top - Math.min(ih, 6) / 2, -D + 0.16); halo.scale.set(iw / 0.96, Math.min(ih, 6) / 0.96, 1);

    // Clayettes : façade en bois, lattes, et fil ondulé qui porte la rangée du dessus.
    const slats = new THREE.InstancedMesh(this.geo.bar, mat.slat, l.bays.length * Math.ceil((D - 0.7) / 0.55)), m4 = new THREE.Matrix4(); owned.push(slats); let n = 0;
    const face = new RoundedBoxGeometry(iw - 0.04, SHELF, 0.16, 3, 0.045); owned.push(face);
    for (const b of l.bays) {
      const f = put(face, mat.wood, 0, b.y - SHELF / 2, -0.02); f.castShadow = f.receiveShadow = true;
      for (let sz = 0.4; sz < D - 0.3; sz += 0.55) slats.setMatrixAt(n++, m4.makeScale(iw - 0.04, 0.09, 0.34).setPosition(0, b.y - 0.05, -sz));
      if (b.display || l.places.length < 2) continue;
      const pts: THREE.Vector3[] = [], x0 = -iw / 2 + 0.02, first = l.places.find(p => p.row === b.rows[0])!.x, N = Math.ceil(iw * 8);
      for (let i = 0; i <= N; i++) { const px = x0 + ((iw - 0.04) * i) / N; pts.push(new THREE.Vector3(px, b.y + RADIUS + NEST - 0.41 - 0.075 * Math.cos(2 * Math.PI * (px - first)), 0)); }
      const wire = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N * 2, 0.024, 6); owned.push(wire);
      for (let d = 0; d < rack.depth; d++) for (const wz of [0.75, 2.1]) put(wire, mat.metal, 0, 0, FRONT - d * STEP - wz).receiveShadow = true;
    }
    slats.count = n; slats.receiveShadow = true; group.add(slats);

    // Porte vitrée, à un ou deux battants. Elle ne reçoit jamais le toucher.
    const leaves: Unit['leaves'] = [], lw = W / l.doors, bh = body - 0.02, side = 0.32, thick = 0.2;
    for (let i = 0; i < l.doors; i++) {
      const dir = (l.doors === 2 && i === 0 ? 1 : -1) as 1 | -1, pivot = new THREE.Group(); pivot.position.set(dir === 1 ? -W / 2 : W / 2, mid, 0.09);
      const at = (px: number) => dir * px, zc = thick / 2;
      for (const px of [side / 2, lw - side / 2]) block(mat.shell, side, bh, thick, at(px), 0, zc, 0.05, pivot);
      block(mat.shell, lw - side * 1.7, 0.34, thick, at(lw / 2), bh / 2 - 0.17, zc, 0.05, pivot); block(mat.shell, lw - side * 1.7, 0.44, thick, at(lw / 2), -bh / 2 + 0.22, zc, 0.05, pivot);
      const pane = put(this.geo.spot, mat.pane, at(lw / 2), 0.05, zc, pivot); pane.scale.set((lw - side * 1.9) / 0.96, (bh - 0.74) / 0.96, 1);
      const hl = Math.min(bh * 0.34, 5.5), hx = at(lw - side * 0.52), hy = bh * 0.06;
      const bar = new THREE.CapsuleGeometry(0.055, hl, 4, 12); owned.push(bar); put(bar, mat.metal, hx, hy, thick + 0.17, pivot);
      for (const s of [-1, 1]) block(mat.metal, 0.06, 0.06, 0.18, hx, hy + s * hl * 0.44, thick + 0.08, 0, pivot);
      group.add(pivot); leaves.push({ pivot, dir });
    }
    const shade = put(this.geo.spot, mat.floor, 0, 0.012, z + 0.25); shade.rotation.x = -Math.PI / 2; shade.scale.set(W * 1.55, D * 1.75, 1);
    return { rack, layout: l, group, x, leaves, owned };
  }
  /** Afficheur : le nom du casier et ses places prises. Seulement des informations réelles. */
  private screen(u: Unit, used: number, total: number) {
    const two = u.layout.doors === 2, iw = u.layout.innerWidth / (two ? 2 : 1), w = Math.min(iw - 0.6, 5.6), hgt = 0.42, px = 150, count = `${used}/${total}`;
    const t = paint(Math.round(w * px), Math.round(hgt * px), g => {
      const { width, height } = g.canvas, font = (s: number, k: string) => `${k} ${s}px ui-rounded,system-ui,"Segoe UI",sans-serif`;
      g.textBaseline = 'middle'; g.shadowColor = '#4aa8ff'; g.fillStyle = '#8fd0ff';
      let size = height * 0.7; g.font = font(size, '600'); while (g.measureText(count).width > width * 0.96 && size > 8) g.font = font(--size, '600');
      const cw = g.measureText(count).width, room = width - cw - height; let name = u.rack.name;
      g.shadowBlur = 12; g.textAlign = room > height * 2 ? 'right' : 'center'; g.fillText(count, room > height * 2 ? width - 6 : width / 2, height / 2);
      if (room > height * 2) { g.shadowBlur = 0; g.fillStyle = '#c9d3df'; g.textAlign = 'left'; g.font = font(height * 0.56, '500'); while (name.length > 1 && g.measureText(name).width > room) name = name.slice(0, -2) + '…'; g.fillText(name, 4, height / 2); }
    });
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false }), g = new THREE.PlaneGeometry(w, hgt), o = new THREE.Mesh(g, m);
    o.position.set(u.x - (two ? iw / 2 : 0), PLINTH + WALL + u.layout.innerHeight - HEADER / 2 + 0.03, FRONT - 0.06); this.bottles.add(o); return [t, m, g];
  }

  // --- Contenu : bouteilles, places libres, repères ---
  private filled: Disposable3[] = [];
  private pose(u: Unit, p: Place, d: number, out: number): { m: THREE.Matrix4; ringZ: number; tilt: boolean } {
    const front = FRONT - d * STEP + out, flip = p.upper, m = new THREE.Matrix4();
    if (p.display) { m.makeRotationX(Math.PI / 2 + 10 * DEG); const s = Math.sin(10 * DEG) * BOTTLE, c = Math.cos(10 * DEG) * BOTTLE; m.setPosition(u.x + p.x, p.y - 0.23 + s, front - c); return { m, ringZ: front - 0.95, tilt: true }; }
    m.makeRotationX(flip ? -Math.PI / 2 : Math.PI / 2); if (flip) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    m.setPosition(u.x + p.x, p.y, flip ? front : front - BOTTLE);
    return { m, ringZ: flip ? front + 0.01 : front - 0.8, tilt: false };
  }
  private fill(c: Cellar, o: SceneOptions) {
    this.bottles.traverse(x => { if (x instanceof THREE.InstancedMesh) x.dispose(); }); this.filled.forEach(x => x.dispose()); this.filled = []; this.bottles.clear();
    const before = this.occ, first = !this.drawn; this.drawn = true; this.occ = occupied(c); this.layer = o.layer; this.placing = o.placing;
    const year = new Date().getFullYear(), sets = new Map<string, Item[]>(), fresh = new Set<string>();
    const add = (k: string, it: Item) => { const s = sets.get(k); if (s) s.push(it); else sets.set(k, [it]); };
    // Formes allégées pour les rangs du fond et les très grandes caves : l'œil ne voit pas la différence, le téléphone si.
    const huge = this.units.reduce((a, u) => a + u.layout.places.length, 0) > 260;
    for (const u of this.units) if (this.seen(u)) {
      const { rack: r, layout: l } = u, shown = Math.min(o.layer, r.depth - 1); let used = 0;
      for (const p of l.places) for (let d = 0; d < r.depth; d++) {
        const slot = slotKey(r.id, p.col, p.row, d), w = this.occ.get(slot); if (w) used++;
        if (d < shown) continue;
        if (!w) { if (d === shown) add(o.placing ? 'free' : 'ghost', { slot, color: '#ffffff', matrix: new THREE.Matrix4().makeTranslation(u.x + p.x, p.y, FRONT - (o.placing ? 0.05 : 0.5)) }); continue; }
        const lit = !o.highlight || o.highlight.has(w.id), chosen = !!o.highlight && lit, dim = lit ? '' : 'Dim', kind = w.color ?? 'inconnue', shape = kind === 'effervescent' ? 'fizz' : 'still', low = huge || d > shown ? 'Low' : '';
        const { m, ringZ, tilt } = this.pose(u, p, d - shown, chosen ? 0.28 : 0);
        if (!first && !before.has(slot)) fresh.add(slot);
        add(`${shape}${low}|glass${dim}`, { slot, matrix: m, color: GLASS[kind] }); add(`${shape}Cap${low}|capsule${dim}`, { slot, matrix: m, color: CAPSULE[kind] }); add(`label|label${dim}`, { slot, matrix: m, color: '#ffffff' });
        const st = windowFor(w, year).status, mark = st === 'boire' || st === 'vite' ? RING[st] : chosen ? RING.choisi : null;
        if (mark && lit && !o.placing && d === shown) add('ring|ring', { slot, color: mark, matrix: new THREE.Matrix4().makeTranslation(u.x + p.x, p.y + (tilt ? 0.02 : 0), ringZ) });
      }
      this.filled.push(...this.screen(u, used, r.cols * r.rows * r.depth));
    }
    const slide: { mesh: THREE.InstancedMesh; i: number; m: THREE.Matrix4 }[] = [], color = new THREE.Color();
    for (const [k, items] of sets) {
      const [g, m] = k === 'free' || k === 'ghost' ? ['spot', k] : k.split('|'), mesh = new THREE.InstancedMesh(this.geo[g as 'still'], this.mat[m as 'glass'], items.length);
      items.forEach((it, i) => { mesh.setMatrixAt(i, it.matrix); mesh.setColorAt(i, color.set(it.color)); if (fresh.has(it.slot)) slide.push({ mesh, i, m: it.matrix }); });
      mesh.castShadow = /still|fizz/.test(k); mesh.receiveShadow = !/free|ghost|ring/.test(k); mesh.frustumCulled = false; this.bottles.add(mesh);
    }
    if (slide.length) {
      const move = new THREE.Matrix4(), z = new THREE.Matrix4();
      this.tween('bouteille', 420, t => { z.makeTranslation(0, 0, 2.6 * (1 - t) ** 3); for (const s of slide) { s.mesh.setMatrixAt(s.i, move.multiplyMatrices(z, s.m)); s.mesh.instanceMatrix.needsUpdate = true; } this.renderer.shadowMap.needsUpdate = true; });
    } else this.tweens.delete('bouteille');
  }

  update(c: Cellar, o: SceneOptions) {
    const shape = JSON.stringify(c.racks), changed = shape !== this.shape;
    if (changed) {
      this.shape = shape; this.clearUnits();
      const layouts = c.racks.map(layoutRack), xs = lineUp(layouts.map(l => l.width));
      this.units = c.racks.map((r, i) => this.build(r, xs[i]!, layouts[i]!)); this.units.forEach(u => this.room.add(u.group)); this.swing(this.open);
      const box = this.bounds(null), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), R = Math.max(size.x, size.y) / 2 + 1.5;
      this.key.target.position.copy(mid); this.key.position.copy(mid).add(new THREE.Vector3(-0.42, 0.62, 1).multiplyScalar(R + size.z + 6));
      Object.assign(this.key.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 0.5, far: (R + size.z + 6) * 3 }); this.key.shadow.camera.updateProjectionMatrix();
    }
    const focus = this.units.some(u => u.rack.id === o.focus) ? o.focus : null, refocus = focus !== this.focus; this.focus = focus;
    this.fill(c, o); for (const u of this.units) u.group.visible = this.seen(u);
    const lead = this.units.find(u => u.rack.id === focus) ?? this.units[0];
    if (lead) { const l = lead.layout; this.glow.position.set(lead.x, PLINTH + WALL + l.innerHeight - HEADER - 0.1, FRONT - 0.75); this.glow.intensity = 5 + l.innerWidth * 0.7; }
    const swing = o.open !== this.opening; this.opening = o.open;
    if (swing) { const a = this.open, b = o.open ? 1 : 0; this.tween('porte', 750, t => { const e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2; this.swing(a + (b - a) * e); }); }
    else if (refocus) this.swing(this.open);
    if (changed || refocus) this.setMoved(false);
    if (changed || refocus || (swing && !this.moved)) this.frame(this.ready && !changed);
    this.renderer.shadowMap.needsUpdate = true; this.draw();
  }
  /** Un casier choisi se montre seul : son voisin ne dépasse pas sur les réglages. */
  private seen(u: Unit) { return !this.focus || u.rack.id === this.focus; }
  /** Une seule porte s'ouvre, celle du casier choisi : ouverte, elle cacherait l'armoire d'à côté. */
  private active() { return this.units.length === 1 ? this.units[0]! : this.units.find(u => u.rack.id === this.focus) ?? null; }
  private swing(a: number) { this.open = a; const on = this.active(); for (const u of this.units) for (const { pivot, dir } of u.leaves) pivot.rotation.y = u === on ? -dir * a * OPEN[dir] : 0; }

  // --- Cadrage ---
  private ready = false;
  /** Coins à garder à l'écran : le caisson et, porte ouverte, le bord de chaque battant. */
  private corners(focus: string | null, open: boolean) {
    const out: THREE.Vector3[] = [], add = (x: number, z: number, lo: number, hi: number) => out.push(new THREE.Vector3(x, lo, z), new THREE.Vector3(x, hi, z));
    for (const u of this.units) if (!focus || u.rack.id === focus) {
      const { width: W, height: H, depth: D, doors } = u.layout;
      for (const s of [-1, 1]) for (const z of [-D, 0.3]) add(u.x + (s * W) / 2, z, 0, H);
      if (open && u === this.active()) for (const { dir } of u.leaves) { const a = OPEN[dir], lw = W / doors; add(u.x - (dir * W) / 2 + dir * (Math.cos(a) * lw - 0.4), Math.sin(a) * lw, PLINTH, H); }
    }
    return out;
  }
  private bounds(focus: string | null) { return new THREE.Box3().setFromPoints(this.corners(focus, false)); }
  /** Cadre l'armoire choisie, ou toutes, dans l'espace disponible. Elle reste posée en bas, sur le sol de la pièce. */
  frame(smooth = false) {
    const w = this.host.clientWidth, h = this.host.clientHeight, box = this.bounds(this.focus ?? null); if (!w || !h || box.isEmpty()) return this.draw();
    const cam = this.camera.clone(), target = box.getCenter(new THREE.Vector3()).setZ(0), dir = new THREE.Vector3().setFromSphericalCoords(1, 1.5, this.active() ? VIEW : VIEW / 2);
    const pts = this.corners(this.focus ?? null, this.opening);
    let d = 60; const right = new THREE.Vector3(), up = new THREE.Vector3(), tan = Math.tan((FOV / 2) * DEG);
    for (let i = 0; i < 14; i++) {
      cam.position.copy(target).addScaledVector(dir, d); cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      const q = pts.map(p => p.clone().project(cam)), xs = q.map(p => p.x), ys = q.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      right.setFromMatrixColumn(cam.matrixWorld, 0); up.setFromMatrixColumn(cam.matrixWorld, 1);
      target.addScaledVector(right, ((x0 + x1) / 2) * d * tan * cam.aspect).addScaledVector(up, (y0 + 0.96) * d * tan); d *= Math.max((x1 - x0) / 1.9, (y1 - y0) / 1.92);
    }
    const to = target.clone().addScaledVector(dir, d), p0 = this.camera.position.clone(), t0 = this.controls.target.clone();
    this.controls.minDistance = Math.min(5, d * 0.5); this.controls.maxDistance = d * 1.6; this.camera.far = d * 4 + 80; this.camera.updateProjectionMatrix();
    const go = (t: number) => { const e = 1 - (1 - t) ** 3; this.camera.position.lerpVectors(p0, to, e); this.controls.target.lerpVectors(t0, target, e); this.controls.update(); };
    this.setMoved(false); if (smooth) this.tween('camera', 650, go); else { this.tweens.delete('camera'); go(1); this.draw(); }
    this.ready = true;
  }
  private setMoved(v: boolean) { if (v !== this.moved) { this.moved = v; this.onMove(v); } }
  private clamp() { const b = this.bounds(this.focus ?? null), t = this.controls.target; t.x = Math.min(b.max.x, Math.max(b.min.x, t.x)); t.y = Math.min(b.max.y, Math.max(b.min.y, t.y)); }
  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.moved) this.draw(); else this.frame();
    this.render();
  }

  // --- Toucher ---
  private at(e: MouseEvent) {
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster(), hit = new THREE.Vector3();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -FRONT), hit)) return null;
    for (const u of this.units) {
      if (!this.seen(u) || Math.abs(hit.x - u.x) > u.layout.width / 2) continue;
      const p = placeAt(u.layout, hit.x - u.x, hit.y); if (!p) return null;
      const slot = slotKey(u.rack.id, p.col, p.row, Math.min(this.layer, u.rack.depth - 1)); return { slot, wine: this.occ.get(slot) ?? null };
    }
    return null;
  }

  // --- Dessin à la demande : rien ne tourne quand rien ne bouge ---
  private tween(name: string, ms: number, step: (t: number) => void) { if (calm()) { this.tweens.delete(name); step(1); this.draw(); return; } step(0); this.tweens.set(name, { start: performance.now(), ms, step }); this.draw(); }
  private render() { this.renderer.render(this.scene, this.camera); }
  private draw() {
    if (this.queued || this.dead) return; this.queued = true;
    requestAnimationFrame(now => {
      this.queued = false; if (this.dead) return;
      for (const [k, a] of [...this.tweens]) { const t = Math.min(1, Math.max(0, (now - a.start) / a.ms)); if (t === 1) this.tweens.delete(k); a.step(t); }
      this.render(); if (this.tweens.size) this.draw();
    });
  }
  private clearUnits() { for (const u of this.units) { this.room.remove(u.group); u.owned.forEach(o => o.dispose()); } this.units = []; }
  dispose() {
    this.dead = true; this.tweens.clear(); this.ro.disconnect(); this.controls.dispose(); this.clearUnits();
    this.bottles.traverse(x => { if (x instanceof THREE.InstancedMesh) x.dispose(); }); this.filled.forEach(x => x.dispose()); this.keep.forEach(x => x.dispose());
    Object.values(this.geo).forEach(g => g.dispose()); Object.values(this.mat).forEach(m => m.dispose()); this.key.dispose(); this.glow.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.host.remove();
  }
}
