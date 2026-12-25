import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { occupied, slotKey, windowFor } from './logic';
import type { Cellar, Color, Wine } from './types';

export const CAPSULE: Record<Color | 'inconnue', string> = { rouge: '#8c1f3b', blanc: '#d9c25a', 'rosé': '#e8917f', moelleux: '#d98a1f', effervescent: '#7fa8a0', inconnue: '#8a8f94' };
const GLASS: Record<Color | 'inconnue', string> = { rouge: '#1d3326', blanc: '#8a9a55', 'rosé': '#d9a196', moelleux: '#b98b3a', effervescent: '#23423a', inconnue: '#3c4a44' };
export interface SceneOptions { placing: boolean; layer: number; highlight: string | null }

export class Cellar3D {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private group = new THREE.Group();
  private targets: THREE.Object3D[] = [];
  private queued = false;
  private shape = '';
  private ro: ResizeObserver;
  private body: THREE.LatheGeometry;
  private capsule = new THREE.CylinderGeometry(0.125, 0.13, 0.42, 20);
  private halo = new THREE.TorusGeometry(0.39, 0.035, 8, 36);
  private hole = new THREE.PlaneGeometry(0.93, 0.93);
  private plank = new THREE.BoxGeometry(1, 1, 1);
  private wood = new THREE.MeshStandardMaterial({ color: '#b98d5e', roughness: 0.85 });
  private mats = new Map<string, THREE.MeshStandardMaterial>();

  constructor(private host: HTMLElement, private onPick: (slot: string, wine: Wine | null) => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.append(this.renderer.domElement);
    const pts = [[0, 0], [0.33, 0], [0.36, 0.05], [0.36, 1.25], [0.31, 1.45], [0.15, 1.68], [0.115, 1.8], [0.115, 2.2], [0, 2.2]].map(([x, y]) => new THREE.Vector2(x, y));
    this.body = new THREE.LatheGeometry(pts, 24);
    this.scene.add(new THREE.HemisphereLight('#fff6e6', '#6d6a72', 2.2), this.group);
    const sun = new THREE.DirectionalLight('#ffffff', 2.4); sun.position.set(-4, 8, 10); this.scene.add(sun);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: false, minAzimuthAngle: -1.2, maxAzimuthAngle: 1.2, minPolarAngle: 0.7, maxPolarAngle: 1.75, minDistance: 3, maxDistance: 60 });
    this.controls.addEventListener('change', () => this.draw());
    let start: [number, number] | null = null, many = false;
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', e => { many = !e.isPrimary; start = [e.clientX, e.clientY]; });
    el.addEventListener('pointerup', e => { if (start && !many && e.isPrimary && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 8) this.pick(e); start = null; });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize();
  }
  private mat(color: string, o: THREE.MeshStandardMaterialParameters = {}) {
    const k = color + JSON.stringify(o); let m = this.mats.get(k);
    if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.35, ...o }); this.mats.set(k, m); }
    return m;
  }
  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.frame();
  }
  private draw() { if (this.queued) return; this.queued = true; requestAnimationFrame(() => { this.queued = false; this.renderer.render(this.scene, this.camera); }); }
  /** Cadre tous les casiers dans la largeur de l'écran. */
  frame() {
    const box = new THREE.Box3().setFromObject(this.group); if (box.isEmpty()) return this.draw();
    const s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), t = Math.tan(THREE.MathUtils.degToRad(19));
    const d = Math.max(s.y / 2 / t, s.x / 2 / t / this.camera.aspect) * 1.12 + s.z / 2;
    this.controls.target.copy(c); this.camera.position.set(c.x + d * 0.22, c.y + d * 0.12, c.z + d); this.controls.update(); this.draw();
  }
  private pick(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
    const o = ray.intersectObjects(this.targets, true)[0]?.object;
    const data = (o?.userData.slot ? o : o?.parent)?.userData;
    if (data?.slot) this.onPick(data.slot as string, (data.wine as Wine | undefined) ?? null);
  }
  update(c: Cellar, o: SceneOptions) {
    this.group.clear(); this.targets = [];
    const occ = occupied(c), year = new Date().getFullYear(), L = 2.35; let y = 0;
    const board = (x: number, py: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(this.plank, this.wood); m.position.set(x, py, z); m.scale.set(w, h, d); this.group.add(m); };
    for (const r of c.racks) {
      const W = r.cols, H = r.rows, D = r.depth * L;
      for (let i = 0; i <= W; i++) board(i - W / 2, y - H / 2, -D / 2, 0.07, H + 0.07, D);
      for (let j = 0; j <= H; j++) board(0, y - j, -D / 2, W + 0.07, 0.07, D);
      board(0, y - H / 2, -D, W + 0.07, H + 0.07, 0.05);
      const layer = Math.min(o.layer, r.depth - 1);
      for (let d = layer; d < r.depth; d++) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const slot = slotKey(r.id, i, j, d), w = occ.get(slot), x = i - W / 2 + 0.5, py = y - j - 0.5, z = -d * L;
        if (!w) {
          if (d !== layer) continue;
          const m = new THREE.Mesh(this.hole, this.mat(o.placing ? '#2f7d6b' : '#4b3a30', { transparent: true, opacity: o.placing ? 0.75 : 0.35, roughness: 1 }));
          m.position.set(x, py, z - 0.05); m.userData = { slot }; this.group.add(m); this.targets.push(m); continue;
        }
        const g = new THREE.Group(), k = w.color ?? 'inconnue', dim = o.highlight !== null && o.highlight !== w.id;
        const fade = dim ? { transparent: true, opacity: 0.22 } : {};
        g.add(new THREE.Mesh(this.body, this.mat(GLASS[k], fade)));
        const cap = new THREE.Mesh(this.capsule, this.mat(CAPSULE[k], { roughness: 0.5, ...fade })); cap.position.y = 2.02; g.add(cap);
        g.rotation.x = Math.PI / 2; g.position.set(x, py - 0.08, z - L + 0.12); g.userData = { slot, wine: w };
        const st = windowFor(w, year).status;
        if ((st === 'boire' || st === 'vite') && !dim) { const h = new THREE.Mesh(this.halo, this.mat(st === 'vite' ? '#e2572b' : '#3fa58a', { emissive: st === 'vite' ? '#7a2410' : '#14513f' })); h.position.set(x, py, z + 0.04); this.group.add(h); }
        this.group.add(g); if (d === layer) this.targets.push(g);
      }
      y -= H + 0.8;
    }
    const shape = JSON.stringify(c.racks.map(r => [r.cols, r.rows, r.depth]));
    if (shape !== this.shape) { this.shape = shape; this.frame(); } else this.draw();
  }
  dispose() {
    this.ro.disconnect(); this.controls.dispose(); this.mats.forEach(m => m.dispose()); this.wood.dispose();
    [this.body, this.capsule, this.halo, this.hole, this.plank].forEach(g => g.dispose()); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
