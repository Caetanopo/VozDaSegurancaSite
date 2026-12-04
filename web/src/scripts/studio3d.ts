/**
 * VS Studio — gêmeo digital 3D do estúdio, com tour guiado pela rolagem.
 *
 * Tudo é gerado por código (sem modelos externos), então carrega rápido no celular.
 * O tour tem 6 paradas; a posição de rolagem define um parâmetro contínuo `tour`
 * (0..5) que interpola câmera e "estado" da cena (luzes, hologramas, rótulos...).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { detectTier } from './perf';

/** Orçamento de qualidade por perfil de aparelho */
const QUALITY = {
  low: { maxDpr: 1, pixelBudget: 0.9e6, antialias: false, bloom: false, fps: 30, particles: 140 },
  mid: { maxDpr: 1.25, pixelBudget: 1.35e6, antialias: true, bloom: false, fps: 60, particles: 260 },
  high: { maxDpr: 1.5, pixelBudget: 2.6e6, antialias: true, bloom: true, fps: 60, particles: 420 },
} as const;

/**
 * Junta todas as malhas estáticas que usam o mesmo material numa única malha.
 * Reduz centenas de "draw calls" para poucas dezenas — o maior ganho de desempenho da cena.
 * Objetos marcados com userData.keep (animados ou com visibilidade dinâmica) ficam de fora.
 */
function mergeStatic(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const toRemove: THREE.Mesh[] = [];
  const isKept = (o: THREE.Object3D | null) => {
    for (let p = o; p; p = p.parent) if (p.userData.keep) return true;
    return false;
  };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || isKept(mesh)) return;
    let g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    g.morphAttributes = {};
    g.clearGroups();
    const mat = mesh.material as THREE.Material;
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat)!.push(g);
    toRemove.push(mesh);
  });
  toRemove.forEach((m) => m.removeFromParent());
  buckets.forEach((geos, mat) => {
    const merged = mergeGeometries(geos, false);
    if (!merged) return;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
  });
}

type Lenis = { stop(): void; start(): void; scrollTo(target: number | HTMLElement, opts?: object): void };

// ---------------------------------------------------------------- constantes
const GOLD = new THREE.Color('#f9b80e');
const BLUE = new THREE.Color('#3d9bff');
const W = 2.9; // largura da sala (m)
const L = 6.2; // comprimento
const H = 2.6; // pé-direito
const BACK = -L / 2;
const FRONT = L / 2;

interface SceneState {
  grid: number;
  edges: number;
  labels: number;
  people: number;
  cams: number;
  audio: number;
  light: number;
  live: number;
}
const S = (grid: number, edges: number, labels: number, people: number, cams: number, audio: number, light: number, live: number): SceneState => ({
  grid, edges, labels, people, cams, audio, light, live,
});

interface Stop {
  pos: [number, number, number];
  target: [number, number, number];
  /** multiplicador de distância em telas verticais (celular) */
  far: number;
  state: SceneState;
}

const STOPS: Stop[] = [
  { pos: [5.4, 7.4, 7.6], target: [0, 0.4, -0.3], far: 1.68, state: S(1, 1, 1, 0, 0.25, 0, 0.7, 0) },
  { pos: [1.85, 2.5, 1.55], target: [-0.2, 0.78, -1.05], far: 1.22, state: S(0.35, 0.35, 0, 0, 0, 0, 0.8, 0) },
  { pos: [0.95, 1.95, 4.4], target: [0, 1.0, -1.1], far: 1.25, state: S(0.3, 0.35, 0, 1, 1, 0, 0.75, 0) },
  { pos: [-0.4, 1.42, 0.45], target: [0.66, 1.08, -0.55], far: 1.15, state: S(0.3, 0.3, 0, 1, 0.2, 1, 0.65, 0) },
  { pos: [0.95, 1.35, 1.75], target: [-0.2, 2.0, -1.5], far: 1.25, state: S(0.4, 0.45, 0, 0.55, 0, 0, 1.12, 0) },
  { pos: [2.6, 3.9, 6.6], target: [0, 1.55, -2.0], far: 1.4, state: S(0.7, 0.8, 0, 1, 0.45, 0.25, 0.85, 1) },
];

// ------------------------------------------------------------------ helpers
function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const tex = new THREE.CanvasTexture(cv);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function woodTexture() {
  const tex = canvasTexture(512, 1024, (c) => {
    const g = c.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, '#c68a4d');
    g.addColorStop(0.5, '#dcab6f');
    g.addColorStop(1, '#c28648');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 1024);
    for (let i = 0; i < 150; i++) {
      const x = Math.random() * 512;
      c.strokeStyle = `rgba(${105 + Math.random() * 40},${55 + Math.random() * 30},25,${0.07 + Math.random() * 0.17})`;
      c.lineWidth = 0.6 + Math.random() * 2.4;
      c.beginPath();
      c.moveTo(x, 0);
      for (let y = 0; y <= 1024; y += 24) c.lineTo(x + Math.sin(y * 0.01 + i) * 7 + Math.sin(y * 0.033 + i * 2) * 3, y);
      c.stroke();
    }
    for (let k = 0; k < 7; k++) {
      const x = Math.random() * 512;
      const y = Math.random() * 1024;
      const r = 6 + Math.random() * 12;
      const rg = c.createRadialGradient(x, y, 0, x, y, r * 2.4);
      rg.addColorStop(0, 'rgba(90,38,14,.9)');
      rg.addColorStop(0.45, 'rgba(140,70,30,.45)');
      rg.addColorStop(1, 'rgba(140,70,30,0)');
      c.fillStyle = rg;
      c.beginPath();
      c.ellipse(x, y, r * 1.5, r * 2.7, 0, 0, Math.PI * 2);
      c.fill();
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.3);
  return tex;
}

function foamTexture() {
  const tex = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#23262c';
    c.fillRect(0, 0, 256, 256);
    const n = 8;
    const s = 256 / n;
    for (let j = 0; j <= n; j++)
      for (let i = -1; i <= n; i++) {
        const x = i * s + s / 2 + (j % 2 ? s / 2 : 0);
        const y = j * s;
        const g = c.createRadialGradient(x - s * 0.15, y - s * 0.15, 1, x, y, s * 0.62);
        g.addColorStop(0, '#5b5f68');
        g.addColorStop(0.6, '#33363d');
        g.addColorStop(1, '#1b1d22');
        c.fillStyle = g;
        c.beginPath();
        c.arc(x, y, s * 0.55, 0, Math.PI * 2);
        c.fill();
      }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function carpetTexture() {
  const tex = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#13224a';
    c.fillRect(0, 0, 256, 256);
    const id = c.getImageData(0, 0, 256, 256);
    for (let i = 0; i < id.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 26;
      id.data[i] += n;
      id.data[i + 1] += n;
      id.data[i + 2] += n * 1.3;
    }
    c.putImageData(id, 0, 0);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 6);
  return tex;
}

function dotTexture() {
  return canvasTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
}

function shadowTexture() {
  return canvasTexture(128, 256, (c) => {
    const g = c.createRadialGradient(64, 128, 10, 64, 128, 128);
    g.addColorStop(0, 'rgba(0,0,0,.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.save();
    c.scale(1, 2);
    c.fillRect(0, 0, 128, 128);
    c.restore();
  }, false);
}

function screenTexture(logo: HTMLImageElement | null) {
  return canvasTexture(1024, 576, (c) => {
    const g = c.createLinearGradient(0, 0, 1024, 576);
    g.addColorStop(0, '#03060c');
    g.addColorStop(1, '#0a1730');
    c.fillStyle = g;
    c.fillRect(0, 0, 1024, 576);
    if (logo) c.drawImage(logo, 70, 108, 330, 330);
    c.fillStyle = '#ffffff';
    c.font = '700 64px "Inter Variable", Inter, Arial, sans-serif';
    c.fillText('Voz da', 440, 250);
    c.font = '800 96px "Inter Variable", Inter, Arial, sans-serif';
    c.fillStyle = '#4aa6ff';
    c.fillText('Segurança', 432, 345);
    c.fillStyle = '#f9b80e';
    c.font = '600 34px "Inter Variable", Inter, Arial, sans-serif';
    c.fillText('www.vozdaseguranca.com.br', 440, 420);
  });
}

function panelTexture(logo: HTMLImageElement | null) {
  return canvasTexture(256, 1024, (c) => {
    const g = c.createLinearGradient(0, 0, 256, 0);
    // chapa grafite com o logo, como os painéis do estúdio
    g.addColorStop(0, '#2b2e33');
    g.addColorStop(0.5, '#41454c');
    g.addColorStop(1, '#2a2d32');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 1024);
    if (logo) for (let i = 0; i < 4; i++) c.drawImage(logo, 48, 60 + i * 240, 160, 160);
  });
}

function badgeTexture(text: string) {
  return canvasTexture(512, 144, (c) => {
    c.fillStyle = '#e0242b';
    c.beginPath();
    c.roundRect(4, 4, 504, 136, 30);
    c.fill();
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(70, 72, 20, 0, Math.PI * 2);
    c.fill();
    c.font = '800 70px "Inter Variable", Inter, Arial, sans-serif';
    c.textBaseline = 'middle';
    c.fillText(text.toUpperCase(), 112, 76);
  });
}

// Material holográfico (efeito fresnel + linhas de varredura)
function hologramMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: BLUE.clone() },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){
        vec4 wp = modelMatrix * vec4(position,1.0);
        vY = wp.y;
        vec4 mv = viewMatrix * wp;
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying float vY;
      void main(){
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        float scan = 0.75 + 0.25 * sin(vY * 120.0 - uTime * 8.0);
        vec3 col = uColor * (0.7 + 3.2 * f) * scan;
        gl_FragColor = vec4(col, (0.28 + 0.9 * f) * uOpacity);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// Grade "planta baixa" no chão, que desvanece com a distância
function gridMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: GOLD.clone() }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vPos = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity; varying vec3 vPos;
      float grid(vec2 p, float s){ vec2 c = p / s; vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c); return 1.0 - min(min(g.x, g.y), 1.0); }
      void main(){
        float d = length(vPos.xz) / 16.0;
        float fade = 1.0 - smoothstep(0.08, 1.0, d);
        float g = grid(vPos.xz, 0.5) * 0.35 + grid(vPos.xz, 2.0) * 0.65;
        gl_FragColor = vec4(uColor, g * 0.22 * fade * uOpacity);
      }`,
    transparent: true,
    depthWrite: false,
  });
}

// ===================================================================== init
export function initStudio(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('[data-studio-canvas]')!;
  const stage = canvas.parentElement as HTMLElement;
  const labelEls = Array.from(root.querySelectorAll<HTMLElement>('[data-label]'));
  const steps = Array.from(root.querySelectorAll<HTMLElement>('[data-step]'));
  const railItems = Array.from(root.querySelectorAll<HTMLElement>('[data-studio-rail] li'));
  const exploreBtn = root.querySelector<HTMLButtonElement>('[data-explore]');
  const exploreLabel = root.querySelector<HTMLElement>('[data-explore-label]');
  const lenis = (window as unknown as { __lenis?: Lenis }).__lenis;

  const tier = detectTier();
  const Q = QUALITY[tier];
  const isMobile = matchMedia('(max-width: 820px)').matches;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------------------------------------------------------- renderer
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: Q.antialias,
    powerPreference: tier === 'low' ? 'default' : 'high-performance',
    stencil: false,
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = false; // sombra fake (textura) no lugar de sombras em tempo real

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05070b');
  scene.fog = new THREE.FogExp2('#05070b', 0.04);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.32;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 80);

  // Pós-processamento (bloom) só em placas de vídeo dedicadas, e em meia resolução
  let useBloom: boolean = Q.bloom && !reduced;
  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  if (useBloom) {
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 0.85);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }
  let dprScale = 1; // reduzido pelo governador se os quadros ficarem lentos

  // ---------------------------------------------------------------- materiais
  const M = {
    black: new THREE.MeshStandardMaterial({ color: '#121418', roughness: 0.55, metalness: 0.35 }),
    fabric: new THREE.MeshStandardMaterial({ color: '#1b1e24', roughness: 0.9 }),
    metal: new THREE.MeshStandardMaterial({ color: '#2a2e35', roughness: 0.35, metalness: 0.8 }),
    wall: new THREE.MeshStandardMaterial({ color: '#86acd0', roughness: 0.92 }),
    foam: new THREE.MeshStandardMaterial({ map: foamTexture(), roughness: 1 }),
    curtain: new THREE.MeshStandardMaterial({ color: '#b49b7e', roughness: 0.95 }),
    carpet: new THREE.MeshStandardMaterial({ map: carpetTexture(), roughness: 1 }),
    woodTop: new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.42, metalness: 0.02 }),
    woodSide: new THREE.MeshStandardMaterial({ color: '#9a6434', roughness: 0.6 }),
    glow: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
  };
  (M.foam.map as THREE.Texture).repeat.set(L * 1.6, H * 1.6);

  const box = (w: number, h: number, d: number, m: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt: number, rb: number, h: number, m: THREE.Material, seg = 16) =>
    new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  /** cilindro ligando dois pontos */
  const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const mesh = cyl(r, r, dir.length(), m, 8);
    mesh.position.copy(a).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return mesh;
  };

  const room = new THREE.Group();
  scene.add(room);

  // ---------------------------------------------------------------- chão e planta
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), gridMaterial());
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.002;
  scene.add(ground);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, L), M.carpet);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  room.add(floor);

  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 3.2),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.7 }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0, 0.004, -1.0);
  room.add(contact);

  // contorno dourado (gêmeo digital)
  const edgePts: number[] = [];
  const seg = (a: number[], b: number[]) => edgePts.push(...a, ...b);
  const x0 = -W / 2;
  const x1 = W / 2;
  seg([x0, 0.01, BACK], [x1, 0.01, BACK]);
  seg([x1, 0.01, BACK], [x1, 0.01, FRONT]);
  seg([x1, 0.01, FRONT], [x0, 0.01, FRONT]);
  seg([x0, 0.01, FRONT], [x0, 0.01, BACK]);
  for (const [x, z] of [[x0, BACK], [x1, BACK], [x0, FRONT], [x1, FRONT]]) seg([x, 0, z], [x, H, z]);
  seg([x0, H, BACK], [x1, H, BACK]);
  seg([x0, H, BACK], [x0, H, FRONT]);
  seg([x1, H, BACK], [x1, H, FRONT]);
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePts, 3));
  const edgeMat = new THREE.LineBasicMaterial({ color: GOLD.clone().multiplyScalar(2.2), transparent: true, toneMapped: false });
  room.add(new THREE.LineSegments(edgeGeo, edgeMat));

  // cotas da planta (linhas tracejadas)
  const dimPts: number[] = [];
  const dx = x1 + 0.5;
  const dz = FRONT + 0.5;
  dimPts.push(dx, 0.01, BACK, dx, 0.01, FRONT, dx - 0.12, 0.01, BACK, dx + 0.12, 0.01, BACK, dx - 0.12, 0.01, FRONT, dx + 0.12, 0.01, FRONT);
  dimPts.push(x0, 0.01, dz, x1, 0.01, dz, x0, 0.01, dz - 0.12, x0, 0.01, dz + 0.12, x1, 0.01, dz - 0.12, x1, 0.01, dz + 0.12);
  const dimGeo = new THREE.BufferGeometry();
  dimGeo.setAttribute('position', new THREE.Float32BufferAttribute(dimPts, 3));
  const dimMat = new THREE.LineDashedMaterial({ color: GOLD, dashSize: 0.12, gapSize: 0.08, transparent: true, toneMapped: false });
  const dims = new THREE.LineSegments(dimGeo, dimMat);
  dims.computeLineDistances();
  scene.add(dims);

  // ---------------------------------------------------------------- paredes (visíveis só por dentro)
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), M.wall);
  backWall.position.set(0, H / 2, BACK);
  backWall.receiveShadow = true;
  room.add(backWall);

  // Teto claro (só visível por baixo: nas vistas de cima a sala continua aberta)
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, L), new THREE.MeshStandardMaterial({ color: '#e4e0d8', emissive: '#6d6a64', roughness: 0.92 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  room.add(ceiling);

  // Prateleiras iluminadas (fundo vermelho aceso, miniaturas de viaturas e brasões), como no estúdio real
  const shelfRedMat = new THREE.MeshStandardMaterial({ color: '#3a0603', emissive: new THREE.Color('#ff3214'), emissiveIntensity: 1.25, roughness: 0.85 });
  const plankMat = new THREE.MeshStandardMaterial({ color: '#c99a62', roughness: 0.6 });
  const toyMats = ['#f3f3f1', '#f2c318', '#16181d', '#d8282a', '#2f6fd6', '#2f8a3c'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.38, metalness: 0.25 }));
  const toy = (i: number) => toyMats[i % toyMats.length];
  type Frame = [z: number, y: number, w: number, h: number, kind: 'cars' | 'badges'];
  const SHELVES: Frame[] = [
    [-2.05, 2.0, 0.26, 0.3, 'badges'],
    [-1.68, 2.0, 0.3, 0.3, 'badges'],
    [-1.2, 2.0, 0.42, 0.32, 'badges'],
    [-2.0, 1.55, 0.4, 0.3, 'cars'],
    [-1.47, 1.55, 0.44, 0.3, 'badges'],
    [-0.93, 1.55, 0.42, 0.3, 'cars'],
    [-1.47, 1.08, 1.5, 0.3, 'cars'],
  ];
  function makeShelf(side: number, [z, y, w, h, kind]: Frame, seed: number) {
    const g = new THREE.Group();
    g.position.set(side * (W / 2 - 0.004), y, z);
    g.rotation.y = -side * (Math.PI / 2); // +z local = para dentro da sala
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, h - 0.02), shelfRedMat);
    back.position.z = 0.012;
    g.add(back);
    for (const sy of [-1, 1]) {
      const bar = box(w, 0.018, 0.12, M.black);
      bar.position.set(0, (sy * (h - 0.018)) / 2, 0.06);
      g.add(bar);
    }
    for (const sx of [-1, 1]) {
      const bar = box(0.018, h, 0.12, M.black);
      bar.position.set((sx * (w - 0.018)) / 2, 0, 0.06);
      g.add(bar);
    }
    const plank = box(w + 0.04, 0.024, 0.14, plankMat);
    plank.position.set(0, -h / 2 + 0.03, 0.07);
    g.add(plank);
    const floorY = -h / 2 + 0.042;
    if (kind === 'cars') {
      const count = Math.max(1, Math.floor((w - 0.06) / 0.17));
      for (let i = 0; i < count; i++) {
        const x = -w / 2 + 0.03 + (i + 0.5) * ((w - 0.06) / count);
        const m = toy(seed + i * 2);
        const body = box(0.13, 0.04, 0.06, m);
        body.position.set(x, floorY + 0.022, 0.07);
        g.add(body);
        const cab = box(0.06, 0.03, 0.054, m);
        cab.position.set(x - 0.015, floorY + 0.055, 0.07);
        g.add(cab);
      }
    } else {
      const count = w > 0.35 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const x = count === 1 ? 0 : (i - 0.5) * (w * 0.45);
        const shield = box(0.1, 0.15, 0.02, toy(seed + i + 1));
        shield.position.set(x, floorY + 0.09, 0.07);
        g.add(shield);
        const base = box(0.07, 0.025, 0.05, M.black);
        base.position.set(x, floorY + 0.012, 0.07);
        g.add(base);
      }
    }
    room.add(g);
  }

  const curtains: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(L, H), M.foam);
    wall.position.set((side * W) / 2, H / 2, 0);
    wall.rotation.y = -side * (Math.PI / 2);
    room.add(wall);

    const stub = new THREE.Mesh(new THREE.PlaneGeometry(0.55, H), M.foam);
    stub.position.set(side * (W / 2 - 0.275), H / 2, FRONT);
    stub.rotation.y = Math.PI;
    room.add(stub);

    SHELVES.forEach((f, i) => makeShelf(side, side < 0 ? [f[0] + 0.12, f[1], f[2], f[3], f[4]] : f, i * 3 + (side < 0 ? 1 : 0)));

    // cortina recolhida separando o estúdio da área técnica
    const cg = new THREE.PlaneGeometry(0.62, 2.36, 48, 1);
    const p = cg.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i);
      p.setZ(i, 0.05 * Math.sin(u * 46) + 0.015 * Math.sin(u * 97 + 1.3));
    }
    cg.computeVertexNormals();
    const curtain = new THREE.Mesh(cg, M.curtain);
    curtain.position.set(side * (W / 2 - 0.12), 1.3, 0.55);
    curtain.rotation.y = -side * (Math.PI / 2);
    curtain.userData.side = side;
    curtain.userData.keep = true;
    curtains.push(curtain);
    room.add(curtain);

    const bar = cyl(0.012, 0.012, 5.5, M.metal, 8);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(side * (W / 2 - 0.1), 2.5, 0.42);
    room.add(bar);
    for (let z = -2.0; z < 3.1; z += 1.1) {
      const can = cyl(0.028, 0.034, 0.08, M.black, 12);
      can.position.set(side * (W / 2 - 0.1), 2.44, z);
      room.add(can);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.024, 12), M.glow);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(side * (W / 2 - 0.1), 2.399, z);
      room.add(lens);
    }

    // painéis com o logo, perto da parede do fundo
    const panelMats = Array.from({ length: 6 }, () => new THREE.MeshStandardMaterial({ color: '#3a3e45', roughness: 0.5, metalness: 0.4 }));
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.25, 0.56), panelMats);
    panel.position.set(side * (W / 2 - 0.05), 1.14, BACK + 0.55);
    panel.userData.faceIndex = side < 0 ? 0 : 1;
    panel.userData.mats = panelMats;
    panel.name = 'vs-panel';
    room.add(panel);
  }

  // ar-condicionado na área técnica
  const acMat = new THREE.MeshStandardMaterial({ color: '#eceff1', roughness: 0.45 });
  const ac = box(0.2, 0.28, 0.86, acMat);
  ac.position.set(-W / 2 + 0.105, 2.28, 2.35);
  room.add(ac);
  const acVent = box(0.012, 0.03, 0.78, M.black);
  acVent.position.set(-W / 2 + 0.21, 2.18, 2.35);
  room.add(acVent);

  // ---------------------------------------------------------------- TV
  const tvGroup = new THREE.Group();
  tvGroup.position.set(0, 1.55, BACK + 0.03);
  room.add(tvGroup);
  tvGroup.add(box(1.56, 0.91, 0.05, M.black));
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTexture(null), toneMapped: false });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.845), screenMat);
  screen.position.z = 0.027;
  tvGroup.add(screen);
  const badgeMat = new THREE.MeshBasicMaterial({ map: badgeTexture(root.dataset.live || 'No ar'), transparent: true, opacity: 0, toneMapped: false });
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.096), badgeMat);
  badge.position.set(-0.52, 0.32, 0.03);
  tvGroup.add(badge);
  tvGroup.userData.keep = true;

  // ---------------------------------------------------------------- mesa
  const TABLE_LEN = 2.5; // mesa para 4
  const TABLE_Z = 0.25; // ponta da frente (a frente da sala é a área técnica)
  const TOP_Y = 0.72;
  const shape = new THREE.Shape();
  const half = 0.5;
  const edgeW = (y: number, ph: number) => half + 0.035 * Math.sin(y * 7 + ph) + 0.02 * Math.sin(y * 17 + ph * 2) + 0.012 * Math.sin(y * 31 + ph);
  const N = 60;
  shape.moveTo(-edgeW(0, 1), 0);
  for (let i = 1; i <= N; i++) {
    const y = (i / N) * TABLE_LEN;
    shape.lineTo(-edgeW(y, 1), y);
  }
  for (let i = N; i >= 0; i--) {
    const y = (i / N) * TABLE_LEN;
    shape.lineTo(edgeW(y, 2.3), y);
  }
  const tableGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.055, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 4 });
  tableGeo.rotateX(-Math.PI / 2);
  const table = new THREE.Mesh(tableGeo, [M.woodTop, M.woodSide]);
  table.position.set(0, TOP_Y, TABLE_Z);
  table.castShadow = true;
  table.receiveShadow = true;
  room.add(table);
  const TOP = TOP_Y + 0.063;

  for (const z of [TABLE_Z - 0.35, TABLE_Z - TABLE_LEN + 0.35]) {
    const leg = new THREE.Group();
    leg.position.set(0, 0, z);
    for (const s of [-1, 1]) {
      const b = box(0.035, 0.98, 0.035, M.black);
      b.position.y = TOP_Y / 2;
      b.rotation.z = s * 0.62;
      leg.add(b);
    }
    const top = box(0.88, 0.03, 0.05, M.black);
    top.position.y = TOP_Y - 0.03;
    leg.add(top);
    const foot = box(0.88, 0.03, 0.05, M.black);
    foot.position.y = 0.015;
    leg.add(foot);
    room.add(leg);
  }

  // ---------------------------------------------------------------- cadeiras
  function makeChair() {
    const g = new THREE.Group();
    const seat = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.08, 0.47, 2, 0.03), M.fabric);
    seat.position.y = 0.47;
    g.add(seat);
    const back = new THREE.Mesh(new RoundedBoxGeometry(0.47, 0.56, 0.05, 2, 0.022), M.fabric);
    back.position.set(0, 0.85, -0.25);
    back.rotation.x = -0.12;
    g.add(back);
    const support = box(0.05, 0.3, 0.03, M.black);
    support.position.set(0, 0.6, -0.24);
    g.add(support);
    const post = cyl(0.022, 0.022, 0.32, M.metal, 10);
    post.position.y = 0.27;
    g.add(post);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = box(0.3, 0.03, 0.04, M.black);
      spoke.position.set(Math.cos(a) * 0.15, 0.08, Math.sin(a) * 0.15);
      spoke.rotation.y = -a;
      g.add(spoke);
      const wheel = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), M.black);
      wheel.position.set(Math.cos(a) * 0.29, 0.03, Math.sin(a) * 0.29);
      g.add(wheel);
    }
    g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    return g;
  }
  const chairTemplate = makeChair();
  const SEAT_Z = [-1.48, -0.52]; // mesa para 4: duas cadeiras de cada lado
  const seats: { x: number; z: number; side: number }[] = [];
  for (const side of [-1, 1])
    for (const z of SEAT_Z) {
      const c = chairTemplate.clone();
      c.position.set(side * 0.9, 0, z);
      c.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      room.add(c);
      seats.push({ x: side * 0.9, z, side });
    }

  // ---------------------------------------------------------------- microfones
  const micRingMat = new THREE.MeshBasicMaterial({ color: GOLD.clone().multiplyScalar(0.4), toneMapped: false });
  const micTips: THREE.Object3D[] = [];
  const mugMat = new THREE.MeshStandardMaterial({ color: '#f4f4f2', roughness: 0.3 });
  // Microfone em braço articulado preso na borda da mesa (como no estúdio real) + caneca
  function makeMic(side: number, z: number) {
    const g = new THREE.Group();
    g.position.set(side * 0.4, TOP, z);
    if (side < 0) g.rotation.y = Math.PI; // +x local = na direção de quem senta
    const clamp = box(0.05, 0.07, 0.05, M.black);
    clamp.position.set(0.02, -0.02, 0.2);
    g.add(clamp);
    const V = (x: number, y: number, zz: number) => new THREE.Vector3(x, y, zz);
    g.add(rod(V(0.02, 0, 0.2), V(0.02, 0.1, 0.2), 0.011, M.black));
    g.add(rod(V(0.02, 0.1, 0.2), V(-0.06, 0.47, 0.11), 0.008, M.black));
    g.add(rod(V(-0.06, 0.47, 0.11), V(0.22, 0.4, 0.01), 0.008, M.black));
    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), M.black);
    joint.position.set(-0.06, 0.47, 0.11);
    g.add(joint);
    const body = cyl(0.024, 0.021, 0.13, M.black, 14);
    body.rotation.z = -Math.PI / 2 + 0.15;
    body.position.set(0.26, 0.39, 0);
    g.add(body);
    const grille = new THREE.Mesh(new THREE.SphereGeometry(0.027, 16, 12), M.metal);
    grille.scale.set(1.25, 1, 1);
    grille.position.set(0.335, 0.382, 0);
    g.add(grille);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.004, 6, 20), micRingMat);
    ring.rotation.y = Math.PI / 2;
    ring.position.set(0.305, 0.386, 0);
    g.add(ring);
    const mug = cyl(0.036, 0.034, 0.095, mugMat, 16);
    mug.position.set(-0.08, 0.048, -0.17);
    g.add(mug);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 12), mugMat);
    handle.position.set(-0.08, 0.05, -0.13);
    handle.rotation.y = Math.PI / 2;
    g.add(handle);
    const tip = new THREE.Object3D();
    tip.position.copy(grille.position);
    g.add(tip);
    micTips.push(tip);
    g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    room.add(g);
  }
  for (const s of seats) makeMic(s.side, s.z);

  // ---------------------------------------------------------------- iluminação
  const panelLights: THREE.PointLight[] = [];
  const panelGlowMat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  const frameShape = new THREE.Shape();
  frameShape.moveTo(-0.38, -0.38).lineTo(0.38, -0.38).lineTo(0.38, 0.38).lineTo(-0.38, 0.38).lineTo(-0.38, -0.38);
  const hole = new THREE.Path();
  hole.moveTo(-0.3, -0.3).lineTo(-0.3, 0.3).lineTo(0.3, 0.3).lineTo(0.3, -0.3).lineTo(-0.3, -0.3);
  frameShape.holes.push(hole);
  // painéis de LED quadrados no teto (sobre a mesa e sobre a área técnica)
  const beamMat = new THREE.MeshBasicMaterial({ color: '#fff1d6', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const LEDS: [number, number][] = [
    [-0.62, -1.72], [0.62, -1.72],
    [-0.62, -0.42], [0.62, -0.42],
    [-0.62, 1.15], [0.62, 1.15],
  ];
  for (const [x, z] of LEDS) {
    const led = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), panelGlowMat);
    led.rotation.x = Math.PI / 2;
    led.position.set(x, H - 0.012, z);
    room.add(led);
    const frame = new THREE.Mesh(new THREE.ShapeGeometry(frameShape), M.black);
    frame.rotation.x = Math.PI / 2;
    frame.position.set(x, H - 0.01, z);
    room.add(frame);
    if (z < 0) {
      // facho de luz (só aparece na etapa de iluminação)
      const beam = new THREE.CylinderGeometry(0.33, 0.62, 1.75, 4, 1, true);
      beam.rotateY(Math.PI / 4);
      const beamMesh = new THREE.Mesh(beam, beamMat);
      beamMesh.position.set(x, H - 0.02 - 0.875, z);
      beamMesh.userData.keep = true;
      room.add(beamMesh);
    }
  }

  // spots do trilho do teto apontados para a mesa
  const spots: THREE.SpotLight[] = [];
  const lookTarget = new THREE.Vector3(0, 0.95, -1.0);
  for (const side of [-1, 1]) {
    const spot = new THREE.SpotLight('#fff1dc', 20, 9, 0.8, 0.9, 2);
    spot.position.set(side * 0.9, H - 0.1, 1.0);
    spot.target.position.copy(lookTarget);
    room.add(spot, spot.target);
    spots.push(spot);
  }

  const hemi = new THREE.HemisphereLight('#c4dcff', '#0a1020', 0.8);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#ffffff', 0.35);
  key.position.set(3, 6, 4);
  scene.add(key);

  // ---------------------------------------------------------------- pessoas (hologramas)
  const PEOPLE_SEATS = [0, 1, 2, 3]; // índices em `seats` (mesa cheia: 4 pessoas)
  const FOCUS_SPEAKER = 3; // pessoa da cadeira da frente do lado direito, enquadrada na etapa de áudio
  const people = PEOPLE_SEATS.map((idx) => {
    const s = seats[idx];
    const mat = hologramMaterial();
    const g = new THREE.Group();
    g.userData.keep = true;
    g.position.set(s.x - s.side * 0.04, 0, s.z);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 6, 16), mat);
    torso.position.y = 0.86;
    torso.scale.set(1.15, 1, 0.75);
    g.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 16), mat);
    head.position.y = 1.24;
    g.add(head);
    room.add(g);
    return { group: g, mat, head, mic: micTips[idx], speak: 0 };
  });

  // ondas sonoras
  const ringGeo = new THREE.RingGeometry(0.085, 0.095, 48);
  const soundRings = Array.from({ length: 3 }, () => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: GOLD.clone().multiplyScalar(2), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    scene.add(m);
    return m;
  });

  // ---------------------------------------------------------------- câmeras PTZ
  const frustumMat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const frustumLineMat = new THREE.LineBasicMaterial({ color: GOLD.clone().multiplyScalar(1.6), transparent: true, opacity: 0, toneMapped: false });
  const tallyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a2a').multiplyScalar(0.3), toneMapped: false });
  const lensMat = new THREE.MeshPhysicalMaterial({ color: '#0b1a33', roughness: 0.05, metalness: 0.2, clearcoat: 1, emissive: new THREE.Color('#1d5fb8'), emissiveIntensity: 0.6 });
  const ptzCams: { yaw: THREE.Group; head: THREE.Group; world: THREE.Vector3; yawA: number; pitchA: number }[] = [];
  function makePTZ(pos: THREE.Vector3, tripod: boolean) {
    const rootG = new THREE.Group();
    rootG.position.copy(pos);
    room.add(rootG);
    if (tripod) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        room.add(rod(new THREE.Vector3(pos.x, pos.y - 0.02, pos.z), new THREE.Vector3(pos.x + Math.cos(a) * 0.42, 0, pos.z + Math.sin(a) * 0.42), 0.012, M.metal));
      }
    } else {
      const shelf = box(0.24, 0.025, 0.22, M.black);
      shelf.position.y = -0.015;
      rootG.add(shelf);
    }
    const base = cyl(0.075, 0.085, 0.05, M.black, 24);
    base.position.y = 0.025;
    rootG.add(base);
    const yaw = new THREE.Group();
    yaw.userData.keep = true;
    yaw.position.y = 0.05;
    rootG.add(yaw);
    for (const s of [-1, 1]) {
      const arm = box(0.018, 0.15, 0.07, M.black);
      arm.position.set(s * 0.082, 0.07, 0);
      yaw.add(arm);
    }
    const head = new THREE.Group();
    head.position.y = 0.11;
    yaw.add(head);
    head.add(new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.11, 0.18, 2, 0.025), new THREE.MeshStandardMaterial({ color: '#e9ebee', roughness: 0.35, metalness: 0.1 })));
    const lensBarrel = cyl(0.043, 0.043, 0.05, M.black, 24);
    lensBarrel.rotation.x = Math.PI / 2;
    lensBarrel.position.z = 0.11;
    head.add(lensBarrel);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.035, 24), lensMat);
    glass.position.z = 0.1355;
    head.add(glass);
    const tally = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), tallyMat);
    tally.position.set(0.045, 0.06, 0.07);
    head.add(tally);
    // cone de enquadramento
    const fg = new THREE.ConeGeometry(0.62, 2.4, 4, 1, true);
    fg.rotateX(-Math.PI / 2);
    fg.rotateZ(Math.PI / 4);
    fg.translate(0, 0, 1.2 + 0.14);
    head.add(new THREE.Mesh(fg, frustumMat));
    head.add(new THREE.LineSegments(new THREE.EdgesGeometry(fg), frustumLineMat));
    rootG.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    const world = new THREE.Vector3();
    ptzCams.push({ yaw, head, world, yawA: 0, pitchA: 0 });
  }
  // três PTZ em tripé, na frente da mesa (como no estúdio real)
  makePTZ(new THREE.Vector3(-1.02, 1.38, 0.72), true);
  makePTZ(new THREE.Vector3(1.02, 1.38, 0.72), true);
  makePTZ(new THREE.Vector3(0.38, 1.6, 1.68), true);

  // ---------------------------------------------------------------- mesa de controle (área técnica)
  {
    const deskMat = new THREE.MeshStandardMaterial({ color: '#d2a56c', roughness: 0.55 });
    const screenOn = new THREE.MeshBasicMaterial({ color: '#2d74d6', toneMapped: false });
    const DX = -0.62;
    const DZ = 2.4;
    const top = box(1.5, 0.035, 0.66, deskMat);
    top.position.set(DX, 0.76, DZ);
    room.add(top);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const leg = box(0.035, 0.74, 0.035, M.black);
        leg.position.set(DX + sx * 0.7, 0.37, DZ + sz * 0.29);
        room.add(leg);
      }
    const shelf = box(1.42, 0.025, 0.12, deskMat);
    shelf.position.set(DX, 0.16, DZ - 0.25);
    room.add(shelf);
    // três monitores virados para o operador (+z)
    [-0.5, 0, 0.5].forEach((ox, i) => {
      const mx = DX + ox;
      const mz = DZ - 0.12 + (i === 1 ? -0.04 : 0);
      const yaw = -ox * 0.5;
      const mon = new THREE.Group();
      mon.position.set(mx, 0.78, mz);
      mon.rotation.y = yaw;
      const base = box(0.2, 0.015, 0.14, M.black);
      mon.add(base);
      const neck = box(0.04, 0.16, 0.03, M.black);
      neck.position.set(0, 0.08, -0.03);
      mon.add(neck);
      const bezel = box(0.5, 0.31, 0.03, M.black);
      bezel.position.set(0, 0.29, -0.02);
      mon.add(bezel);
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.47, 0.28), screenOn);
      scr.position.set(0, 0.29, -0.004);
      mon.add(scr);
      room.add(mon);
    });
    // mesa de som com botões
    const mixer = box(0.42, 0.045, 0.24, M.black);
    mixer.position.set(DX, 0.8, DZ + 0.16);
    room.add(mixer);
    const knobMat = new THREE.MeshStandardMaterial({ color: '#c9ced6', roughness: 0.35, metalness: 0.6 });
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 3; j++) {
        const k = cyl(0.008, 0.008, 0.014, knobMat, 8);
        k.position.set(DX - 0.17 + i * 0.048, 0.83, DZ + 0.08 + j * 0.05);
        room.add(k);
      }
    // gabinete e microfone do operador
    const tower = box(0.2, 0.4, 0.42, M.black);
    tower.position.set(DX - 0.52, 0.2, DZ + 0.08);
    room.add(tower);
    room.add(rod(new THREE.Vector3(DX + 0.4, 0.78, DZ + 0.12), new THREE.Vector3(DX + 0.4, 0.98, DZ + 0.12), 0.007, M.black));
    const opMic = cyl(0.022, 0.016, 0.12, M.black, 12);
    opMic.rotation.x = Math.PI / 2 - 0.4;
    opMic.position.set(DX + 0.4, 1.0, DZ + 0.17);
    room.add(opMic);
    const opChair = chairTemplate.clone();
    opChair.position.set(DX, 0, DZ + 0.62);
    opChair.rotation.y = Math.PI;
    room.add(opChair);
  }

  // junta a geometria estática: ~350 draw calls → ~30
  mergeStatic(room);

  // Efeitos transparentes (feixes, anéis, cones das câmeras, partículas...) passam a maior parte
  // do tour com opacidade 0 — mas a placa de vídeo desenharia todos mesmo assim. Esconde os apagados.
  let fadeables: THREE.Object3D[] | null = null; // montada no 1º quadro, com a cena completa
  const cullFaded = () => {
    if (!fadeables) {
      const list: THREE.Object3D[] = [];
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (m && !Array.isArray(m) && m.transparent && !(m as THREE.ShaderMaterial).isShaderMaterial) list.push(o);
      });
      fadeables = list;
    }
    for (const o of fadeables) {
      const off = ((o as THREE.Mesh).material as THREE.Material).opacity < 0.004;
      if (off && o.visible) {
        o.visible = false;
        o.userData.fadeHidden = true;
      } else if (!off && o.userData.fadeHidden) {
        o.visible = true;
        o.userData.fadeHidden = false;
      }
    }
  };

  // ---------------------------------------------------------------- transmissão (partículas + anéis)
  const PCOUNT = isMobile ? Math.min(Q.particles, 160) : Q.particles;
  const pPos = new Float32Array(PCOUNT * 3);
  const pSpeed = new Float32Array(PCOUNT);
  for (let i = 0; i < PCOUNT; i++) {
    pPos[i * 3] = rand(-1.3, 1.3);
    pPos[i * 3 + 1] = rand(1.6, 12);
    pPos[i * 3 + 2] = rand(-3, 1.2);
    pSpeed[i] = rand(0.6, 1.8);
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.07, map: dotTexture(), color: GOLD.clone().multiplyScalar(2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  scene.add(new THREE.Points(pGeo, pMat));

  const castRings = Array.from({ length: 3 }, () => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 96),
      new THREE.MeshBasicMaterial({ color: BLUE.clone().multiplyScalar(2), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, H + 0.3, -1);
    scene.add(m);
    return m;
  });

  // ---------------------------------------------------------------- texturas com o logo
  const logoUrl = root.dataset.logo;
  if (logoUrl) {
    const img = new Image();
    img.decoding = 'async';
    img.src = logoUrl;
    Promise.all([img.decode(), document.fonts?.ready]).then(() => {
      screenMat.map = screenTexture(img);
      screenMat.needsUpdate = true;
      const ptex = panelTexture(img);
      room.traverse((o) => {
        if (o.name === 'vs-panel') {
          const mats = o.userData.mats as THREE.MeshStandardMaterial[];
          const m = mats[o.userData.faceIndex as number];
          m.map = ptex;
          m.color.set('#ffffff');
          m.needsUpdate = true;
        }
      });
    }).catch(() => {});
  }

  // ---------------------------------------------------------------- rótulos
  const labelAnchors: Record<string, THREE.Vector3> = {
    table: new THREE.Vector3(0, 1.0, -1.0),
    cams: new THREE.Vector3(1.02, 1.7, 0.72),
    light: new THREE.Vector3(0.62, H - 0.02, -0.42),
    screen: new THREE.Vector3(0, 2.15, BACK),
    audio: new THREE.Vector3(-W / 2, 2.2, -1.1),
    control: new THREE.Vector3(-0.62, 1.25, 2.3),
  };

  // ---------------------------------------------------------------- tour (curvas de câmera)
  let posCurve!: THREE.CatmullRomCurve3;
  let tgtCurve!: THREE.CatmullRomCurve3;
  let portrait = false;
  function buildCurves() {
    const pos: THREE.Vector3[] = [];
    const tgt: THREE.Vector3[] = [];
    for (const s of STOPS) {
      const t = new THREE.Vector3(...s.target);
      const p = new THREE.Vector3(...s.pos);
      if (portrait) p.sub(t).multiplyScalar(s.far).add(t);
      pos.push(p);
      tgt.push(t);
    }
    posCurve = new THREE.CatmullRomCurve3(pos, false, 'centripetal', 0.5);
    tgtCurve = new THREE.CatmullRomCurve3(tgt, false, 'centripetal', 0.5);
  }

  const state: SceneState = { ...STOPS[0].state };
  const camPos = new THREE.Vector3();
  const camTgt = new THREE.Vector3();
  const n = STOPS.length;
  function tourPose(t: number) {
    const tt = Math.min(Math.max(t, 0), n - 1);
    const seg = Math.min(Math.floor(tt), n - 2);
    const f = easeInOut(tt - seg);
    const u = (seg + f) / (n - 1);
    posCurve.getPoint(u, camPos);
    tgtCurve.getPoint(u, camTgt);
    const a = STOPS[seg].state;
    const b = STOPS[seg + 1].state;
    (Object.keys(state) as (keyof SceneState)[]).forEach((k) => (state[k] = a[k] + (b[k] - a[k]) * f));
  }

  // ---------------------------------------------------------------- controles livres
  const controls = new OrbitControls(camera, canvas);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 1.2;
  controls.maxDistance = 14;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.rotateSpeed = 0.7;
  let exploring = false;
  let exitBlend = 0;
  const exitFrom = new THREE.Vector3();
  const exitFromTgt = new THREE.Vector3();

  function setExplore(on: boolean) {
    exploring = on;
    root.classList.toggle('is-exploring', on);
    if (exploreLabel && exploreBtn) exploreLabel.textContent = on ? exploreBtn.dataset.labelOn! : exploreBtn.dataset.labelOff!;
    controls.enabled = on;
    if (on) {
      controls.target.copy(camTgt);
      lenis?.stop();
    } else {
      exitFrom.copy(camera.position);
      exitFromTgt.copy(controls.target);
      exitBlend = 1;
      lenis?.start();
    }
  }
  exploreBtn?.addEventListener('click', () => setExplore(!exploring));

  // ---------------------------------------------------------------- rolagem → tour
  let tour = 0;
  let tourTarget = 0;
  let activeIdx = -1;
  function readScroll() {
    const rect = root.getBoundingClientRect();
    const h = stage.clientHeight || window.innerHeight;
    tourTarget = Math.min(Math.max(-rect.top / h, 0), n - 1);
    const idx = Math.round(tourTarget);
    if (idx !== activeIdx) {
      activeIdx = idx;
      steps.forEach((s, i) => s.classList.toggle('is-active', i === idx));
      railItems.forEach((li, i) => li.classList.toggle('is-active', i === idx));
    }
    railItems.forEach((li, i) => li.style.setProperty('--fill', String(clamp01(tourTarget - i + 1))));
  }
  // lê a rolagem uma vez por quadro (no loop), nunca dentro do evento de scroll
  let scrollDirty = true;
  window.addEventListener('scroll', () => (scrollDirty = true), { passive: true });

  root.querySelectorAll<HTMLButtonElement>('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (exploring) setExplore(false);
      const i = Number(btn.dataset.goto);
      const y = window.scrollY + root.getBoundingClientRect().top + i * (stage.clientHeight || window.innerHeight) + 2;
      if (lenis) lenis.scrollTo(y, { duration: 1.6 });
      else window.scrollTo({ top: y, behavior: 'smooth' });
    });
  });

  // paralaxe do mouse (desktop)
  const pointer = new THREE.Vector2();
  const pointerSmooth = new THREE.Vector2();
  if (matchMedia('(hover: hover)').matches && !reduced) {
    window.addEventListener('pointermove', (e) => {
      pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    }, { passive: true });
  }

  // ---------------------------------------------------------------- resize
  let labelMinY = 0;
  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    const aspect = w / h;
    const wasPortrait = portrait;
    portrait = aspect < 0.85;
    camera.aspect = aspect;
    camera.fov = portrait ? 54 : aspect > 1.9 ? 46 : 40;
    // No celular o cartão de texto ocupa a parte de baixo: sobe o enquadramento
    // No desktop o cartão fica à esquerda: empurra a cena para a direita
    if (portrait) camera.setViewOffset(w, h, 0, h * 0.09, w, h);
    else if (w >= 900 || h <= 560) camera.setViewOffset(w, h, -w * 0.13, 0, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    // rótulos não sobem por cima do título/trilha
    const rail = root.querySelector('[data-studio-rail]');
    labelMinY = rail ? rail.getBoundingClientRect().bottom - stage.getBoundingClientRect().top + 8 : 0;
    applySize();
    if (wasPortrait !== portrait || !posCurve) buildCurves();
  }

  /** DPR limitado por perfil e por orçamento de pixels (telas grandes não explodem o custo) */
  function applySize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    const budgetDpr = Math.sqrt(Q.pixelBudget / (w * h));
    const dpr = Math.max(0.6, Math.min(window.devicePixelRatio, Q.maxDpr, budgetDpr) * dprScale);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    if (composer && bloom) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      bloom.setSize((w * dpr) / 2, (h * dpr) / 2); // bloom em meia resolução
    }
  }
  if (new URLSearchParams(location.search).has('debug')) {
    (window as unknown as Record<string, unknown>).__vs3d = { renderer, scene, camera, THREE, setScale: (v: number) => { dprScale = v; applySize(); }, setFps: (v: number) => { fpsCap = v; }, gov: () => ({ level, best, levels: levels.length, q: root.dataset.quality }) };
  }
  new ResizeObserver(resize).observe(stage);
  resize();
  buildCurves();
  readScroll();
  tour = tourTarget;

  // ---------------------------------------------------------------- loop
  const clock = new THREE.Clock();
  let time = 0;
  let speaker = 0;
  let speakerTimer = 0;
  const tmpV = new THREE.Vector3();
  const tmpV2 = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  let firstFrame = true;

  // ---------------------------------------------------------------- governador de desempenho
  let fpsCap: number = reduced ? 30 : Q.fps;
  let lastT = 0;
  let samples = 0;
  let sampleSum = 0;
  let slow = 0;
  let settle = 12; // ignora os primeiros quadros (os shaders já foram aquecidos no carregamento)

  // Degraus de qualidade, do melhor para o mais leve: primeiro sai o brilho; depois 30 fps
  // constantes (a página continua rolando a 60 — só a câmera 3D atualiza a 30); por último a resolução.
  type Level = { bloom: boolean; fps: number; scale: number };
  const levels: Level[] = [{ bloom: useBloom, fps: fpsCap, scale: 1 }];
  {
    let { bloom: b, fps: f } = levels[0];
    if (b) levels.push({ bloom: (b = false), fps: f, scale: 1 });
    if (f > 30) levels.push({ bloom: b, fps: (f = 30), scale: 1 });
    for (const s of [0.85, 0.7, 0.6]) levels.push({ bloom: b, fps: f, scale: s });
  }
  let level = 0;
  let best = 0; // melhor degrau que esta máquina já provou aguentar
  let badRun = 0;
  let goodRun = 0;
  let probation = 0; // janelas logo após subir um degrau: se engasgar ali, não tenta de novo
  function setLevel(i: number) {
    level = i;
    const L = levels[i];
    useBloom = L.bloom && !!composer;
    fpsCap = L.fps;
    if (dprScale !== L.scale) {
      dprScale = L.scale;
      applySize();
    }
    settle = 30;
    badRun = goodRun = 0;
    root.dataset.quality = `${useBloom ? 'bloom' : 'flat'}-${dprScale.toFixed(2)}-${fpsCap}`;
  }

  function govern(interval: number) {
    if (interval > 250) return; // aba voltou do segundo plano, rolagem pausada etc.
    if (settle > 0) {
      settle--;
      return;
    }
    // meta = o que o navegador consegue sem o 3D (monitor 30/60/120 Hz, economia de bateria...)
    const target = Math.max(1000 / fpsCap, baseline);
    sampleSum += interval;
    if (interval > target * 1.5) slow++; // quadro perdido = engasgo visível
    if (++samples < 30) return;
    const avg = sampleSum / samples;
    const slowRatio = slow / samples;
    samples = 0;
    sampleSum = 0;
    slow = 0;
    if (probation > 0) probation--;

    if (avg <= target * 1.15 && slowRatio < 0.06) {
      badRun = 0;
      // Folga de sobra por ~4 s seguidos: tenta voltar um degrau (um soluço passageiro —
      // carregar uma imagem, a rádio, outra aba — não deixa o estúdio feio para sempre).
      if (slowRatio === 0 && avg <= target * 1.05 && ++goodRun >= 6 && level > best) {
        setLevel(level - 1);
        probation = 3;
      }
      return;
    }
    goodRun = 0;
    // Só rebaixa com engasgo que se repete (ou muito forte); um pico isolado não conta.
    if (++badRun < 2 && slowRatio < 0.2) return;
    if (level >= levels.length - 1) return;
    if (probation > 0) best = level + 1; // acabou de subir e não aguentou: fica no degrau de baixo
    probation = 0;
    setLevel(level + 1);
  }

  function loop(t: number) {
    const interval = t - lastT;
    if (interval < 1000 / fpsCap - 3) return; // limita a taxa de quadros
    lastT = t;
    govern(interval);
    frame();
  }

  function frame() {
    if (scrollDirty) {
      scrollDirty = false;
      readScroll();
    }
    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    time += dt;

    // câmera (suavização baseada no tempo real, para aparelhos lentos não ficarem para trás)
    tour += (tourTarget - tour) * (1 - Math.exp(-Math.min(rawDt, 0.5) * (reduced ? 20 : 4.5)));
    tourPose(tour);
    if (exploring) {
      controls.update();
    } else {
      if (exitBlend > 0) {
        exitBlend = Math.max(0, exitBlend - dt * 1.4);
        const k = easeInOut(exitBlend);
        camPos.lerp(exitFrom, k);
        camTgt.lerp(exitFromTgt, k);
      }
      camera.position.copy(camPos);
      pointerSmooth.lerp(pointer, 1 - Math.exp(-dt * 3));
      camera.lookAt(camTgt);
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      camera.position.addScaledVector(right, pointerSmooth.x * 0.18).addScaledVector(up, -pointerSmooth.y * 0.1);
      camera.lookAt(camTgt);
    }

    // cortinas só aparecem quando a câmera está dentro da sala (evita riscos nas dobras)
    curtains.forEach((c) => (c.visible = camera.position.x * (c.userData.side as number) < W / 2 - 0.2));

    // cena
    (ground.material as THREE.ShaderMaterial).uniforms.uOpacity.value = state.grid;
    edgeMat.opacity = 0.25 + state.edges * 0.75;
    dimMat.opacity = state.grid * 0.6;

    const light = state.light;
    spots.forEach((s) => (s.intensity = 22 * light * light));
    panelLights.forEach((p) => (p.intensity = 4.5 * light));
    panelGlowMat.color.setScalar(0.5 + light * 0.9);
    beamMat.opacity = Math.max(0, light - 0.8) * 0.12;
    hemi.intensity = 0.35 + light * 0.3;

    // quem está falando
    speakerTimer += dt;
    if (state.audio > 0.5) {
      speaker = FOCUS_SPEAKER; // na etapa de áudio, fala quem está em primeiro plano
    } else if (speakerTimer > 2.6) {
      speakerTimer = 0;
      speaker = (speaker + 1 + Math.floor(Math.random() * (people.length - 1))) % people.length;
    }
    people.forEach((p, i) => {
      p.speak += ((i === speaker ? 1 : 0) - p.speak) * (1 - Math.exp(-dt * 6));
      p.mat.uniforms.uTime.value = time;
      p.mat.uniforms.uOpacity.value = state.people * (0.75 + p.speak * 0.5);
      (p.mat.uniforms.uColor.value as THREE.Color).copy(BLUE).lerp(GOLD, p.speak);
      p.group.visible = state.people > 0.01;
      p.head.position.y = 1.24 + Math.sin(time * 1.3 + i) * 0.008 + p.speak * Math.sin(time * 9) * 0.006;
    });

    // PTZ seguem quem fala
    const active = people[speaker];
    active.head.getWorldPosition(tmpV);
    ptzCams.forEach((c) => {
      c.head.getWorldPosition(c.world);
      tmpV2.subVectors(tmpV, c.world);
      const yawT = Math.atan2(tmpV2.x, tmpV2.z);
      const pitchT = -Math.atan2(tmpV2.y, Math.hypot(tmpV2.x, tmpV2.z));
      let dy = yawT - c.yawA;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      c.yawA += dy * (1 - Math.exp(-dt * 3));
      c.pitchA += (pitchT - c.pitchA) * (1 - Math.exp(-dt * 3));
      c.yaw.rotation.y = c.yawA;
      c.head.rotation.x = c.pitchA;
    });
    frustumMat.opacity = state.cams * 0.07;
    frustumLineMat.opacity = state.cams * 0.55;
    const onAir = Math.max(state.cams, state.live);
    tallyMat.color.setRGB(0.3 + onAir * 2.5 * (0.7 + 0.3 * Math.sin(time * 6)), 0.04, 0.04);

    // áudio
    micRingMat.color.copy(GOLD).multiplyScalar(0.35 + state.audio * 2.2);
    active.mic.getWorldPosition(tmpV);
    soundRings.forEach((r, i) => {
      const ph = (time * 0.9 + i / soundRings.length) % 1;
      r.position.copy(tmpV);
      r.scale.setScalar(1 + ph * 3);
      r.lookAt(camera.position);
      (r.material as THREE.MeshBasicMaterial).opacity = (1 - ph) * state.audio * 0.9;
      r.visible = state.audio > 0.01;
    });

    // ao vivo
    const live = state.live;
    badgeMat.opacity = live * (0.75 + 0.25 * Math.sin(time * 5));
    pMat.opacity = live * 0.9;
    if (live > 0.01) {
      const arr = pGeo.attributes.position.array as Float32Array;
      for (let i = 0; i < PCOUNT; i++) {
        arr[i * 3 + 1] += pSpeed[i] * dt * 1.6;
        if (arr[i * 3 + 1] > 12) arr[i * 3 + 1] = H - 0.2;
      }
      pGeo.attributes.position.needsUpdate = true;
    }
    castRings.forEach((r, i) => {
      const ph = (time * 0.35 + i / castRings.length) % 1;
      r.scale.setScalar(1 + ph * 3.2);
      r.position.y = H + 0.3 + ph * 1.6;
      (r.material as THREE.MeshBasicMaterial).opacity = (1 - ph) * (1 - ph) * live * 0.8;
    });

    // rótulos HTML presos aos objetos
    if (state.labels > 0.01) {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      const placed = labelEls.flatMap((el) => {
        const a = labelAnchors[el.dataset.label!];
        if (!a) return [];
        tmpV.copy(a).project(camera);
        const lw = el.offsetWidth;
        const lh = el.offsetHeight;
        // mantém o rótulo inteiro dentro da tela
        const x = Math.min(Math.max((tmpV.x * 0.5 + 0.5) * w, lw / 2 + 8), w - lw / 2 - 8);
        const y = Math.max((-tmpV.y * 0.5 + 0.5) * h, labelMinY + lh / 2);
        return [{ el, x, y, lw, lh, z: tmpV.z }];
      });
      // de cima para baixo, empurra quem se sobrepõe
      placed.sort((p, q) => p.y - q.y);
      placed.forEach((p, i) => {
        for (let j = 0; j < i; j++) {
          const q = placed[j];
          if (Math.abs(p.x - q.x) < (p.lw + q.lw) / 2 + 4 && Math.abs(p.y - q.y) < (p.lh + q.lh) / 2 + 4) {
            p.y = q.y + (p.lh + q.lh) / 2 + 4;
            j = -1; // reconfere contra os anteriores
          }
        }
        p.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
        p.el.style.opacity = String(p.z < 1 ? state.labels : 0);
      });
    } else if (labelEls[0]?.style.opacity !== '0') {
      labelEls.forEach((el) => (el.style.opacity = '0'));
    }

    cullFaded();
    if (useBloom && composer) composer.render();
    else renderer.render(scene, camera);
    if (firstFrame) {
      firstFrame = false;
      root.classList.add('is-ready');
      root.dataset.tier = tier;
      root.dataset.calls = String(renderer.info.render.calls);
      root.dataset.dpr = renderer.getPixelRatio().toFixed(2);
    }
  }

  // só renderiza quando a seção está visível
  let visible = false;
  let compiled = false;
  const setLoop = () => {
    const on = compiled && visible && !document.hidden;
    renderer.setAnimationLoop(on ? loop : null);
    if (on) {
      clock.getDelta();
      settle = 20;
    }
  };
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    setLoop();
  });
  io.observe(root);
  document.addEventListener('visibilitychange', setLoop);

  // Mede o intervalo natural de quadros do navegador (sem o 3D) para o governador não
  // confundir um limite de 30/60 Hz com lentidão da cena.
  let baseline = 1000 / 60;
  const measureBaseline = () =>
    new Promise<void>((resolve) => {
      const ts: number[] = [];
      const tick = (t: number) => {
        ts.push(t);
        if (ts.length < 24) requestAnimationFrame(tick);
        else {
          const d = ts.slice(1).map((v, i) => v - ts[i]).sort((a, b) => a - b);
          baseline = d[Math.floor(d.length / 2)] || baseline;
          resolve();
        }
      };
      requestAnimationFrame(tick);
      setTimeout(resolve, 1500);
    });

  // compila os shaders em paralelo (sem travar a rolagem) antes do primeiro quadro;
  // se demorar, começa mesmo assim
  tourPose(tour);
  camera.position.copy(camPos);
  camera.lookAt(camTgt);
  // Aquecimento: com TUDO visível (efeitos que só aparecem mais adiante no tour inclusive),
  // compila todos os shaders e envia todas as texturas enquanto o "carregando" está na tela.
  // Sem isso, cada efeito novo compilava na hora em que surgia — e a rolagem engasgava.
  const hiddenNow: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!o.visible) {
      hiddenNow.push(o);
      o.visible = true;
    }
  });
  const compile = renderer.compileAsync(scene, camera).catch(() => {});
  const timeout = new Promise((r) => setTimeout(r, 2500));
  Promise.all([Promise.race([compile, timeout]), measureBaseline()]).finally(() => {
    if (composer) composer.render();
    else renderer.render(scene, camera); // 1º quadro completo (texturas, buffers) ainda por baixo do loader
    hiddenNow.forEach((o) => (o.visible = false));
    compiled = true;
    setLoop();
  });
}
