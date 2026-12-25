/* ============================================================
 * ThreeFxLayer —— 游戏内沧浪诀 Three.js 特效叠层
 *
 * 在 Phaser canvas 之上叠一层透明 WebGL canvas，仅沧浪诀施法期间可见。
 * 视觉：施法者原地结印法阵 → 目标脚下自下而上结冰（冰锥+冰罩+裂纹）
 *       → 命中白闪 + GPU 粒子（水滴/碎冰）→ 消散。
 *
 * 由 Phaser 场景每帧调用 update(dt)/render()，不自建 rAF。
 * 所有坐标使用 Phaser 逻辑坐标 960×540，与游戏一致。
 * ============================================================ */
import * as THREE from "three";
import { currentDensity, overlayCameraTranslate, QUALITY_CHANGE_EVENT, syncCanvasLayer } from "./quality";

const W = 960;
const H = 540;
/** 场景逻辑坐标基准：特效层与游戏单位坐标 1:1 对齐 */

interface Pt { x: number; y: number }

const PAL = {
  waterMid: 0x1c7fb0,
  waterBright: 0x54c8ec,
  ice: 0xa9ecff,
  foam: 0xeafaff,
};
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const seg = (t: number, s: number, e: number) => clamp((t - s) / (e - s), 0, 1);
const rgb = (hex: number): [number, number, number] => [
  ((hex >> 16) & 255) / 255,
  ((hex >> 8) & 255) / 255,
  (hex & 255) / 255,
];

const MAX_PARTICLES = 1200;
const CFG = { charge: 720, grow: 620, freeze: 820, dissipate: 620 };
const T_CHARGE_END = CFG.charge;
const T_FROST_START = T_CHARGE_END;
const T_IMPACT = T_CHARGE_END + CFG.grow;
/** 命中时刻（毫秒），供战斗演出等待冰冻长出后开始结算伤害 */
export const THREE_FX_IMPACT_MS = T_IMPACT;
const T_FREEZE_END = T_IMPACT + CFG.freeze;
const TOTAL = T_FREEZE_END + CFG.dissipate;

type Q = {
  active: boolean; x: number; y: number; vx: number; vy: number; gravity: number;
  life: number; maxLife: number; size: number; color: [number, number, number];
  kind: number; drag: number;
};

/** GPU 粒子池（水滴 / 碎冰），一次 draw call */
class ParticleField {
  readonly points: THREE.Points;
  private pool: Q[] = [];
  private pos = new Float32Array(MAX_PARTICLES * 3);
  private col = new Float32Array(MAX_PARTICLES * 3);
  private siz = new Float32Array(MAX_PARTICLES);
  private alp = new Float32Array(MAX_PARTICLES);
  private kind = new Float32Array(MAX_PARTICLES);
  private geo = new THREE.BufferGeometry();

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, gravity: 0,
        life: 0, maxLife: 1, size: 1, color: [1, 1, 1], kind: 0, drag: 0.985 });
    }
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.siz, 1));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alp, 1));
    this.geo.setAttribute("aKind", new THREE.BufferAttribute(this.kind, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha; attribute float aKind;
        varying vec3 vColor; varying float vAlpha; varying float vKind;
        void main(){ vColor=aColor; vAlpha=aAlpha; vKind=aKind;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = aSize; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha; varying float vKind;
        void main(){
          vec2 c = gl_PointCoord - vec2(0.5);
          float d = length(c);
          if(d>0.5) discard;
          if(vKind < 0.5){
            float glow = pow(1.0 - d*2.0, 1.5);
            gl_FragColor = vec4(vColor, glow*vAlpha);
          } else {
            float diamond = abs(c.x)+abs(c.y);
            if(diamond>0.5) discard;
            float edge = smoothstep(0.5,0.34,diamond);
            float facet = step(c.y,c.x)*0.25;
            gl_FragColor = vec4(vColor*(0.7+facet), (0.35+0.55*edge)*vAlpha);
          }
        }`,
    });
    this.points = new THREE.Points(this.geo, mat);
  }

  spawn(o: Partial<Q> & { x: number; y: number }): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const q = this.pool[i];
      if (!q.active) {
        q.active = true; q.life = 0;
        q.x = o.x; q.y = o.y; q.vx = o.vx ?? 0; q.vy = o.vy ?? 0;
        q.gravity = o.gravity ?? 0; q.maxLife = o.maxLife ?? 800;
        q.size = o.size ?? 4; q.color = o.color ?? [0.4, 0.8, 1];
        q.kind = o.kind ?? 0; q.drag = o.drag ?? 0.985;
        return;
      }
    }
  }
  update(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const q = this.pool[i];
      if (!q.active) { this.alp[i] = 0; this.siz[i] = 0; continue; }
      const s = dt / 1000;
      q.vy += q.gravity * s;
      q.vx *= Math.pow(q.drag, dt / 16);
      q.vy *= Math.pow(q.drag, dt / 16);
      q.x += q.vx * s; q.y += q.vy * s;
      q.life += dt;
      const p = q.life / q.maxLife;
      if (p >= 1) { q.active = false; this.alp[i] = 0; this.siz[i] = 0; continue; }
      this.pos[i * 3] = q.x;
      this.pos[i * 3 + 1] = H - q.y; // y 翻转
      this.pos[i * 3 + 2] = 0;
      this.col[i * 3] = q.color[0]; this.col[i * 3 + 1] = q.color[1]; this.col[i * 3 + 2] = q.color[2];
      this.siz[i] = q.size * currentDensity() * (1 - 0.4 * p);
      this.alp[i] = 1 - p;
      this.kind[i] = q.kind;
    }
    for (const name of ["position", "aColor", "aSize", "aAlpha", "aKind"]) {
      this.geo.attributes[name].needsUpdate = true;
    }
  }
  clear(): void { for (const q of this.pool) q.active = false; }
}

export class ThreeFxLayer {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(0, W, H, 0, -1000, 1000);
  private field = new ParticleField();
  private glowTex: THREE.CanvasTexture;
  private halos: Array<{ sprite: THREE.Sprite; life: number; maxLife: number; base: number; baseOp: number; grow: number }> = [];
  private freezeGroup = new THREE.Group();
  private iceMeshes: Array<{ shell: THREE.Mesh; spikes: THREE.Mesh[] }> = [];

  private canvas: HTMLCanvasElement;
  private phaserCanvas: HTMLCanvasElement;
  private readonly handleResize = (): void => this.resizeOutput();
  /** 手绘特效层（透明 2D canvas）：施法结印法阵 / 地面结冰圈 / 霜线 / 冲击波 */
  private drawCanvas: HTMLCanvasElement;
  private drawCtx: CanvasRenderingContext2D;
  private playing = false;
  private elapsed = 0;
  private caster: Pt = { x: 0, y: 0 };
  private targets: Pt[] = [];
  private flashDone = false;

  constructor(container: HTMLElement) {
    this.phaserCanvas = container.querySelector("canvas")!;
    // 手绘层在 WebGL 之下（z-index 4），避免遮住粒子/冰封；两层均叠在 Phaser canvas 之上
    this.drawCanvas = document.createElement("canvas");
    this.drawCanvas.width = W * currentDensity();
    this.drawCanvas.height = H * currentDensity();
    this.drawCanvas.style.cssText =
      "position:absolute;pointer-events:none;z-index:4;display:none;";
    container.appendChild(this.drawCanvas);
    this.drawCtx = this.drawCanvas.getContext("2d")!;

    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText =
      "position:absolute;pointer-events:none;z-index:5;display:none;";
    container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(currentDensity());
    this.renderer.setSize(W, H, false);
    this.renderer.setClearColor(0x000000, 0);
    this.camera.position.z = 10;
    this.scene.add(this.field.points);
    this.scene.add(this.freezeGroup);
    this.glowTex = this.makeGlowTexture();
    this.resizeOutput();
    window.addEventListener("resize", this.handleResize);
    window.addEventListener(QUALITY_CHANGE_EVENT, this.handleResize);
  }

  private resizeOutput(): void {
    const density = currentDensity();
    this.drawCanvas.width = W * density;
    this.drawCanvas.height = H * density;
    this.drawCtx.setTransform(density, 0, 0, density, 0, 0);
    this.renderer.setPixelRatio(density);
    this.renderer.setSize(W, H, false);
    syncCanvasLayer(this.canvas, this.phaserCanvas);
    syncCanvasLayer(this.drawCanvas, this.phaserCanvas);
  }

  syncCamera(camera: Phaser.Cameras.Scene2D.Camera): void {
    const transform = overlayCameraTranslate(camera, this.canvas);
    this.canvas.style.transform = transform;
    this.drawCanvas.style.transform = transform;
  }

  private makeGlowTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.75)");
    g.addColorStop(0.6, "rgba(255,255,255,0.18)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  /** 开始一次沧浪诀特效 */
  play(caster: Pt, targets: Pt[]): void {
    this.caster = { ...caster };
    this.targets = targets.map((t) => ({ ...t }));
    this.elapsed = 0;
    this.playing = true;
    this.flashDone = false;
    this.field.clear();
    for (const h of this.halos) { this.scene.remove(h.sprite); h.sprite.material.dispose(); }
    this.halos.length = 0;
    this.buildFreezeMeshes();
    this.canvas.style.display = "block";
    this.drawCanvas.style.display = "block";
  }

  /** 立刻中断并隐藏（切场景 / 退出战斗时调用） */
  stop(): void {
    this.playing = false;
    this.field.clear();
    this.canvas.style.display = "none";
    this.drawCanvas.style.display = "none";
  }
  destroy(): void {
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener(QUALITY_CHANGE_EVENT, this.handleResize);
    this.stop();
    this.field.points.geometry.dispose();
    const fieldMaterial = this.field.points.material;
    if (Array.isArray(fieldMaterial)) fieldMaterial.forEach((material) => material.dispose());
    else fieldMaterial.dispose();
    for (const object of this.freezeGroup.children) {
      const mesh = object as THREE.Mesh;
      if (Array.isArray(mesh.material)) mesh.material.forEach((material) => material.dispose());
      else mesh.material.dispose();
      mesh.geometry.dispose();
    }
    for (const halo of this.halos) halo.sprite.material.dispose();
    this.glowTex.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
    this.drawCanvas.remove();
  }
  get active(): boolean { return this.playing; }

  private buildFreezeMeshes(): void {
    for (const m of [...this.freezeGroup.children]) {
      this.freezeGroup.remove(m);
      const mm = m as THREE.Mesh;
      const mat = mm.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
      mm.geometry?.dispose();
    }
    this.iceMeshes = [];
    for (const tg of this.targets) {
      // 冰罩：自下而上（uRise）+ 棱面高光 + 裂纹
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uAlpha: { value: 0 }, uCrack: { value: 0 }, uRise: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
        fragmentShader: `
          varying vec2 vUv; uniform float uAlpha; uniform float uCrack; uniform float uRise;
          float hash(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453); }
          void main(){
            if(vUv.y > uRise) discard;
            vec2 p = vUv*2.0-1.0;
            float body = 1.0 - (abs(p.x)*0.95 + abs(p.y)*0.72);
            if(body<0.0) discard;
            float f1 = step(0.0, p.x*0.7+p.y);
            float f2 = step(0.0, -p.x*0.6+p.y*0.9);
            float facet = 0.55 + 0.25*f1 + 0.15*f2;
            float ridge = 1.0 - smoothstep(0.0,0.06,abs(p.y - p.x*0.3));
            float ridge2 = 1.0 - smoothstep(0.0,0.05,abs(p.y + p.x*0.55));
            float glint = max(ridge, ridge2)*0.7;
            float crack = 0.0;
            float n = hash(floor(p*7.0));
            if(n < uCrack*0.3) crack = 1.0 - smoothstep(0.0,0.03,abs(fract(p.y*6.0+n)-0.5));
            float a = uAlpha*(0.14 + 0.10*facet + 0.35*glint + crack*0.25);
            vec3 col = mix(vec3(0.16,0.48,0.72), vec3(0.78,0.94,1.0), facet*0.45+glint*0.6);
            gl_FragColor = vec4(col, clamp(a,0.0,0.5));
          }`,
      });
      const shell = new THREE.Mesh(new THREE.PlaneGeometry(84, 124), mat);
      // 目标单位中心约在 root.y - 44，冰罩盖住其身体
      shell.position.set(tg.x, H - (tg.y - 44) - 6, 2);
      this.freezeGroup.add(shell);

      // 地面冰锥：从脚下向上穿刺
      const spikes: THREE.Mesh[] = [];
      for (let i = 0; i < 5; i++) {
        const smat = new THREE.ShaderMaterial({
          transparent: true, depthWrite: false, side: THREE.DoubleSide,
          uniforms: { uAlpha: { value: 0 }, uGrow: { value: 0 } },
          vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
          fragmentShader: `
            varying vec2 vUv; uniform float uAlpha; uniform float uGrow;
            void main(){
              float w = 0.5*(1.0-vUv.y);
              if(abs(vUv.x-0.5)>w) discard;
              if(vUv.y>uGrow) discard;
              float edge = 1.0-smoothstep(w-0.12,w,abs(vUv.x-0.5));
              float shine = 1.0-smoothstep(0.0,0.08,abs(vUv.x-0.42));
              vec3 col = mix(vec3(0.2,0.6,0.85),vec3(0.9,0.98,1.0),shine*0.8+edge*0.2);
              gl_FragColor=vec4(col, uAlpha*(0.45+0.35*edge+0.2*shine));
            }`,
        });
        const h = rand(58, 96);
        const spike = new THREE.Mesh(new THREE.PlaneGeometry(rand(14, 24), h), smat);
        const groundY = tg.y + 2; // 脚底
        spike.position.set(tg.x + (i - 2) * 17 + rand(-5, 5), H - groundY + h / 2, 1);
        this.freezeGroup.add(spike);
        spikes.push(spike);
      }
      this.iceMeshes.push({ shell, spikes });
    }
  }

  private halo(x: number, y: number, r: number, color: number, opacity: number, grow: number): void {
    const mat = new THREE.SpriteMaterial({ map: this.glowTex, color, transparent: true,
      opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    const s = new THREE.Sprite(mat);
    s.position.set(x, H - y, 0);
    s.scale.set(r * 2.6, r * 2.6, 1);
    this.scene.add(s);
    this.halos.push({ sprite: s, life: 0, maxLife: 520, base: r, baseOp: opacity, grow });
  }

  /** 由 Phaser 场景每帧调用；dt 已按游戏速度缩放 */
  update(dt: number): void {
    this.updateHalos(dt);
    if (!this.playing) return;
    const prev = this.elapsed;
    this.elapsed += dt;
    const t = Math.min(this.elapsed, TOTAL);

    // 蓄力：施法者身前汇聚水滴
    if (t < T_CHARGE_END && Math.random() < 0.6) {
      const a = rand(0, Math.PI * 2), r = rand(8, 40);
      this.field.spawn({ x: this.caster.x + Math.cos(a) * r, y: this.caster.y - 30 + Math.sin(a) * r,
        vx: rand(-26, 26), vy: rand(-100, -34), gravity: -28,
        maxLife: rand(420, 760), size: rand(2.5, 6), color: rgb(PAL.waterBright), kind: 0 });
    }
    if (prev < T_CHARGE_END && t >= T_CHARGE_END) {
      this.halo(this.caster.x, this.caster.y - 30, 38, PAL.waterBright, 0.4, 1.3);
    }

    // 命中瞬间：白闪 + 粒子喷发
    if (prev < T_IMPACT && t >= T_IMPACT) this.emitBurst();

    // 施法发动→长满：目标脚下聚集寒气（自下而上，无飞行弹道）
    if (t >= T_FROST_START && t < T_IMPACT && Math.random() < 0.9) {
      const tg = this.targets[Math.floor(rand(0, this.targets.length))];
      const groundY = tg.y + 4;
      this.field.spawn({ x: tg.x + rand(-34, 34), y: groundY - rand(0, 16),
        vx: rand(-16, 16), vy: rand(-64, -20), gravity: -10,
        maxLife: rand(340, 640), size: rand(2.5, 6), color: rgb(PAL.ice), kind: 0 });
    }
    // 冻结期寒气上浮
    if (t >= T_IMPACT && t < T_FREEZE_END && Math.random() < 0.6) {
      const tg = this.targets[Math.floor(rand(0, this.targets.length))];
      this.field.spawn({ x: tg.x + rand(-32, 32), y: tg.y - 44 + rand(-28, 28),
        vx: rand(-12, 12), vy: rand(-38, -12), gravity: -6,
        maxLife: rand(600, 1000), size: rand(2, 5), color: rgb(PAL.foam), kind: 0 });
    }

    this.field.update(dt);
    this.updateFreeze(t);

    if (t >= TOTAL) {
      this.playing = false;
      this.canvas.style.display = "none";
      this.drawCanvas.style.display = "none";
    }
  }

  private emitBurst(): void {
    for (const tg of this.targets) {
      const cy = tg.y - 44;
      this.halo(tg.x, cy, 34, PAL.foam, 0.55, 2.0);
      for (let i = 0; i < 76; i++) {
        const a = rand(0, Math.PI * 2), sp = rand(110, 420);
        this.field.spawn({ x: tg.x, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - rand(30, 150),
          gravity: rand(110, 250), maxLife: rand(440, 900), size: rand(3.5, 9),
          color: Math.random() < 0.5 ? rgb(PAL.waterBright) : rgb(PAL.foam), kind: 0 });
      }
      for (let i = 0; i < 34; i++) {
        const a = rand(0, Math.PI * 2), sp = rand(80, 300);
        this.field.spawn({ x: tg.x, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - rand(20, 110),
          gravity: rand(50, 160), maxLife: rand(620, 1100), size: rand(7, 16),
          color: Math.random() < 0.4 ? rgb(PAL.foam) : rgb(PAL.ice), kind: 1 });
      }
    }
  }

  private updateHalos(dt: number): void {
    for (let i = this.halos.length - 1; i >= 0; i--) {
      const h = this.halos[i];
      h.life += dt;
      const p = h.life / h.maxLife;
      if (p >= 1) { this.scene.remove(h.sprite); h.sprite.material.dispose(); this.halos.splice(i, 1); continue; }
      const scale = h.base * (1 + (h.grow - 1) * easeOut(p));
      h.sprite.scale.set(scale * 2.6, scale * 2.6, 1);
      h.sprite.material.opacity = h.baseOp * (1 - p);
    }
  }

  private updateFreeze(t: number): void {
    // 冰冻从施法发动起从脚下向上生长，到 T_IMPACT 长满
    const rise = easeOut(seg(t, T_FROST_START, T_IMPACT));
    const fade = t > T_FREEZE_END ? 1 - seg(t, T_FREEZE_END, TOTAL) : 1;
    const alpha = clamp(seg(t, T_FROST_START, T_FROST_START + 140), 0, 1) * fade;
    const crack = seg(t, T_IMPACT + 120, T_IMPACT + 620);
    for (const im of this.iceMeshes) {
      const u = im.shell.material as THREE.ShaderMaterial;
      u.uniforms.uAlpha.value = alpha;
      u.uniforms.uRise.value = rise;
      u.uniforms.uCrack.value = crack;
      for (const sp of im.spikes) {
        const su = sp.material as THREE.ShaderMaterial;
        su.uniforms.uGrow.value = easeOut(seg(t, T_FROST_START + 100, T_IMPACT));
        su.uniforms.uAlpha.value = alpha;
      }
    }
    // 白闪：命中后加一层，且只在命中后（seg 会 clamp，必须显式判断）
    if (t >= T_IMPACT && !this.flashDone) {
      this.flashDone = true;
      for (const tg of this.targets) this.halo(tg.x, tg.y - 44, 30, 0xffffff, 0.4, 1.7);
    }
  }

  /** 每帧渲染（在 Phaser 场景 update 之后调用） */
  render(): void {
    if (!this.playing) return;
    // 1) 手绘特效层（透明）：施法结印法阵 / 地面结冰圈 / 霜线 / 冲击波
    this.renderHandDrawn();
    // 2) WebGL 层：GPU 粒子 + 冰封罩 + 冰锥
    this.renderer.render(this.scene, this.camera);
  }

  /* ---------- 手绘特效层（原样移植自 prototypes/canglang-three） ---------- */

  private renderHandDrawn(): void {
    const ctx = this.drawCtx;
    ctx.clearRect(0, 0, W, H);
    const t = Math.min(this.elapsed, TOTAL);
    // 施法者原地结印 + 双圈反向旋转法阵（人物本体由 Phaser 立绘承担，这里只画法阵/手势）
    const power = t < T_IMPACT ? seg(t, 0, T_CHARGE_END) : 0;
    if (power > 0) this.drawCastPose(ctx, this.caster.x, this.caster.y, power, t);
    // 目标脚下地面结冰圈 + 上涌霜线 + 命中冲击波
    this.drawWaves(ctx, t);
  }

  /** 施法者结印手势 + 旋转法阵（不画人物本体，避免遮住 Phaser 立绘） */
  private drawCastPose(ctx: CanvasRenderingContext2D, x: number, y: number, power: number, t: number): void {
    ctx.save();
    // 结印双手光点（相对立绘中轴 x，胸口高度 y-30）
    ctx.strokeStyle = `rgba(169,236,255,${0.7 * power})`;
    ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 18); ctx.lineTo(x - 16, y - 30);
    ctx.moveTo(x + 9, y - 18); ctx.lineTo(x + 16, y - 30);
    ctx.stroke();
    for (const hx of [x - 16, x + 16]) {
      const gg = ctx.createRadialGradient(hx, y - 30, 0, hx, y - 30, 7);
      gg.addColorStop(0, `rgba(234,250,255,${0.9 * power})`);
      gg.addColorStop(1, "rgba(84,200,236,0)");
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(hx, y - 30, 7, 0, Math.PI * 2); ctx.fill();
    }
    // 身前两圈反向旋转的冰蓝弧
    const cx = x, cy = y - 30;
    ctx.globalCompositeOperation = "lighter";
    for (let ring = 0; ring < 2; ring++) {
      const r = 22 + ring * 12;
      const spin = t * (ring ? -0.004 : 0.005);
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a0 = spin + (i / 3) * Math.PI * 2;
        ctx.arc(cx, cy, r, a0, a0 + 0.75);
        ctx.moveTo(cx + Math.cos(a0 + 0.85) * r, cy + Math.sin(a0 + 0.85) * r);
      }
      ctx.strokeStyle = `rgba(${ring ? "84,200,236" : "169,236,255"},${(0.55 - ring * 0.15) * power})`;
      ctx.lineWidth = 2 - ring * 0.5; ctx.stroke();
    }
    ctx.restore();
  }

  /** 地面结冰圈（由外向内收拢）+ 上涌霜线 + 命中冲击波 */
  private drawWaves(ctx: CanvasRenderingContext2D, t: number): void {
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (const tg of this.targets) {
      const gy = tg.y + 2; // 脚底
      if (t < T_IMPACT) {
        const p = seg(t, T_FROST_START, T_IMPACT);
        const gr = 70 - 44 * easeOut(p);
        const ga = 0.25 + 0.5 * p;
        ctx.beginPath();
        for (let j = 0; j <= 36; j++) {
          const ang = (j / 36) * Math.PI * 2;
          const jitter = Math.sin(ang * 8 + t * 0.01) * 2.5;
          const px = tg.x + Math.cos(ang) * (gr + jitter);
          const py = gy + Math.sin(ang) * (gr + jitter) * 0.32;
          if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.strokeStyle = `rgba(169,236,255,${ga})`; ctx.lineWidth = 2; ctx.stroke();
        // 向上涌的霜线
        ctx.strokeStyle = `rgba(234,250,255,${0.35 * p})`; ctx.lineWidth = 1.4;
        for (let k = 0; k < 6; k++) {
          const sx = tg.x + (k - 2.5) * 12;
          ctx.beginPath();
          ctx.moveTo(sx, gy);
          ctx.lineTo(sx + Math.sin(t * 0.01 + k) * 3, gy - p * 26);
          ctx.stroke();
        }
      }
      // 命中后三道冲击波
      for (let i = 0; i < 3; i++) {
        const st = T_IMPACT + i * 130;
        if (t < st || t > st + 620) continue;
        const p = seg(t, st, st + 620);
        const r = easeOut(p) * 86, a = (1 - p) * 0.7;
        ctx.beginPath();
        for (let j = 0; j <= 40; j++) {
          const ang = (j / 40) * Math.PI * 2;
          const jitter = Math.sin(ang * 7) * 2;
          const px = tg.x + Math.cos(ang) * (r + jitter);
          const py = tg.y - 44 + 20 + Math.sin(ang) * (r + jitter) * 0.42;
          if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.strokeStyle = `rgba(169,236,255,${a})`; ctx.lineWidth = 2.2; ctx.stroke();
      }
    }
    ctx.restore();
  }
}
