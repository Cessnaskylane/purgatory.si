import * as THREE from 'three';

const IMG_ASPECT = 1152 / 864; // 4/3
const PLANE_H = 2.0;
const PLANE_W = PLANE_H * IMG_ASPECT; // 2.66667
const FOV = 38;
const TAN_HALF_FOV = Math.tan(THREE.MathUtils.degToRad(FOV * 0.5));
const CAM_Z0 = (PLANE_W / 1.6) / (2 * TAN_HALF_FOV);

const stage = document.getElementById('stage');
const logoEl = document.getElementById('logo');
const hintEl = document.getElementById('hint');

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x05070b, 1);
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.05, 30);

function getBaseCamZ(aspect) {
  if (aspect >= IMG_ASPECT) {
    return (PLANE_W / aspect) / (2 * TAN_HALF_FOV);
  }
  return PLANE_H / (2 * TAN_HALF_FOV);
}

let baseCamZ = getBaseCamZ(window.innerWidth / window.innerHeight);
camera.position.set(0, 0, baseCamZ);
camera.lookAt(0, 0, 0);

const GLSL_NOISE = [
  'float hash21(vec2 p) {',
  '  p = fract(p * vec2(123.34, 456.21));',
  '  p += dot(p, p + 45.32);',
  '  return fract(p.x * p.y);',
  '}',
  'float vnoise(vec2 p) {',
  '  vec2 i = floor(p);',
  '  vec2 f = fract(p);',
  '  vec2 u = f * f * (3.0 - 2.0 * f);',
  '  float a = hash21(i);',
  '  float b = hash21(i + vec2(1.0, 0.0));',
  '  float c = hash21(i + vec2(0.0, 1.0));',
  '  float d = hash21(i + vec2(1.0, 1.0));',
  '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
  '}',
  'float fbm(vec2 p) {',
  '  float v = 0.0;',
  '  float a = 0.52;',
  '  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);',
  '  for (int i = 0; i < 5; i++) {',
  '    v += a * vnoise(p);',
  '    p = rot * p * 2.04 + vec2(13.7, 7.3);',
  '    a *= 0.5;',
  '  }',
  '  return v;',
  '}',
].join('\n');

const loader = new THREE.TextureLoader();
function loadTex(url) {
  return new Promise((resolve, reject) => {
    loader.load(url, (t) => {
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      resolve(t);
    }, undefined, reject);
  });
}

function loadImagePixels(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, img.width, img.height).data;
      resolve({ width: img.width, height: img.height, data });
    };
    img.onerror = reject;
    img.src = url;
  });
}

const state = {
  targetYaw: 0,
  targetPitch: 0,
  yaw: 0,
  pitch: 0,
  hoverX: 0,
  hoverY: 0,
  targetZoom: 1.0,
  zoom: 1.0,
  dragging: false,
  interacted: false,
  lastX: 0,
  lastY: 0,
  timeOffset: 0,
};

const MAX_YAW = 0.28;   // ~16 deg each way (32 deg total sweep, zero visible edge)
const MAX_PITCH = 0.13; // ~7.5 deg each way

function markInteracted() {
  if (!state.interacted) {
    state.interacted = true;
    hintEl.classList.add('gone');
  }
}

setTimeout(() => {
  hintEl.classList.add('gone');
}, 7500);

const dom = renderer.domElement;
dom.addEventListener('pointerdown', (e) => {
  state.dragging = true;
  state.lastX = e.clientX;
  state.lastY = e.clientY;
  dom.setPointerCapture(e.pointerId);
});

dom.addEventListener('pointermove', (e) => {
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = (e.clientY / window.innerHeight) * 2 - 1;
  state.hoverX = nx;
  state.hoverY = ny;

  if (!state.dragging) return;
  const dx = e.clientX - state.lastX;
  const dy = e.clientY - state.lastY;
  state.lastX = e.clientX;
  state.lastY = e.clientY;

  if (Math.abs(dx) + Math.abs(dy) > 1.5) markInteracted();

  state.targetYaw = THREE.MathUtils.clamp(state.targetYaw - dx * 0.0019, -MAX_YAW, MAX_YAW);
  state.targetPitch = THREE.MathUtils.clamp(state.targetPitch + dy * 0.0014, -MAX_PITCH, MAX_PITCH);
});

function endDrag(e) {
  state.dragging = false;
  if (e && dom.hasPointerCapture && dom.hasPointerCapture(e.pointerId)) {
    dom.releasePointerCapture(e.pointerId);
  }
}
dom.addEventListener('pointerup', endDrag);
dom.addEventListener('pointercancel', endDrag);

dom.addEventListener('dblclick', () => {
  state.targetYaw = 0;
  state.targetPitch = 0;
  state.targetZoom = 1.0;
});

dom.addEventListener('wheel', (e) => {
  e.preventDefault();
  markInteracted();
  state.targetZoom = THREE.MathUtils.clamp(state.targetZoom + e.deltaY * 0.00032, 0.80, 1.04);
}, { passive: false });

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  baseCamZ = getBaseCamZ(w / h);
});

Promise.all([
  loadTex('./assets/bg_clean.jpg'),
  loadTex('./assets/cloud_mask.jpg'),
  loadTex('./assets/stairs_rgba.webp'),
  loadTex('./assets/stairs_normal.jpg'),
  loadImagePixels('./assets/stairs_depth.png'),
]).then(([bgTex, cloudMaskTex, stairsTex, normalTex, depthImg]) => {

  const uniformsTime = { value: 0 };

  // =========================================================================
  // 1. BACKDROP: Oversized concave cyclorama (seamless at every drag angle)
  // =========================================================================
  const BG_Z = -1.35;
  const BG_SCALE = (CAM_Z0 - BG_Z) / CAM_Z0;
  const BG_OVERSIZE = 2.20;
  const bgGeo = new THREE.PlaneGeometry(PLANE_W * BG_SCALE * BG_OVERSIZE, PLANE_H * BG_SCALE * BG_OVERSIZE, 72, 54);
  const bgPos = bgGeo.attributes.position;
  const bgUv = bgGeo.attributes.uv;
  for (let i = 0; i < bgPos.count; i++) {
    const x = bgPos.getX(i);
    const y = bgPos.getY(i);
    const r2 = (x * x) / (PLANE_W * PLANE_W) + (y * y) / (PLANE_H * PLANE_H);
    bgPos.setZ(i, BG_Z - Math.min(r2 * 0.14, 0.65));
    const u = (bgUv.getX(i) - 0.5) * BG_OVERSIZE + 0.5;
    const v = (bgUv.getY(i) - 0.5) * BG_OVERSIZE + 0.5;
    bgUv.setXY(i, u, v);
  }
  bgGeo.computeVertexNormals();

  const bgMat = new THREE.ShaderMaterial({
    uniforms: {
      uBg: { value: bgTex },
      uMask: { value: cloudMaskTex },
      uTime: uniformsTime,
    },
    vertexShader: [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D uBg;',
      'uniform sampler2D uMask;',
      'uniform float uTime;',
      'varying vec2 vUv;',
      GLSL_NOISE,
      'vec2 mirrorClamp(vec2 uv) {',
      '  vec2 m = abs(uv);',
      '  m = 1.0 - abs(1.0 - m);',
      '  return clamp(m, vec2(0.002), vec2(0.998));',
      '}',
      'void main() {',
      '  // Smooth fade into #05070b well before outer plane boundary',
      '  float edgeX = smoothstep(-0.17, 0.03, vUv.x) * (1.0 - smoothstep(0.97, 1.18, vUv.x));',
      '  float edgeY = smoothstep(-0.30, 0.04, vUv.y) * (1.0 - smoothstep(0.96, 1.30, vUv.y));',
      '  float edgeFade = clamp(edgeX * edgeY, 0.0, 1.0);',
      '  vec2 baseUv = mirrorClamp(vUv);',
      '  float mask = texture2D(uMask, baseUv).r;',
      '  // Slow billowing cloud advection on painted Version 2 clouds',
      '  float n1 = fbm(baseUv * vec2(3.4, 2.6) + vec2(uTime * 0.032, -uTime * 0.012));',
      '  vec2 flow = vec2(-0.062, 0.018) + vec2(n1 - 0.5, (0.5 - n1) * 0.7) * 0.032;',
      '  float cycle = uTime * 0.078;',
      '  float p0 = fract(cycle);',
      '  float p1 = fract(cycle + 0.5);',
      '  float blend = abs(2.0 * p0 - 1.0);',
      '  vec2 uv0 = mirrorClamp(baseUv + flow * p0 * mask);',
      '  vec2 uv1 = mirrorClamp(baseUv + flow * p1 * mask);',
      '  vec3 col0 = texture2D(uBg, uv0).rgb;',
      '  vec3 col1 = texture2D(uBg, uv1).rgb;',
      '  vec3 col = mix(col0, col1, blend);',
      '  // Subtle moon halo pulse',
      '  vec2 moonD = (baseUv - vec2(0.234, 0.768)) * vec2(1.333, 1.0);',
      '  float moonDist = length(moonD);',
      '  float halo = exp(-moonDist * 4.8) * (0.035 + 0.028 * sin(uTime * 0.55 + n1 * 3.0));',
      '  col += vec3(0.68, 0.76, 0.88) * halo * smoothstep(0.055, 0.14, moonDist);',
      '  // Seamlessly dissolve outer margin into night void #05070b',
      '  col = mix(vec3(0.020, 0.027, 0.043), col, edgeFade);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
    depthWrite: true,
  });
  scene.add(new THREE.Mesh(bgGeo, bgMat));

  // =========================================================================
  // 2. VOLUMETRIC DRIFTING CLOUD & MIST PLANES (multiple Z depths)
  // =========================================================================
  function makeMistLayer({ z, tiltY = 0, scaleMul = 1.95, speed, scale, opacity, moonLit, yBandMin, yBandMax, seed }) {
    const sc = ((CAM_Z0 - z) / CAM_Z0) * scaleMul;
    const geo = new THREE.PlaneGeometry(PLANE_W * sc, PLANE_H * sc, 1, 1);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: uniformsTime,
        uSpeed: { value: speed },
        uScale: { value: scale },
        uOpacity: { value: opacity },
        uMoonLit: { value: moonLit },
        uYMin: { value: yBandMin },
        uYMax: { value: yBandMax },
        uSeed: { value: seed },
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform float uTime;',
        'uniform vec2 uSpeed;',
        'uniform vec2 uScale;',
        'uniform float uOpacity;',
        'uniform float uMoonLit;',
        'uniform float uYMin;',
        'uniform float uYMax;',
        'uniform vec2 uSeed;',
        'varying vec2 vUv;',
        GLSL_NOISE,
        'void main() {',
        '  vec2 p = vUv * uScale + uSeed + uTime * uSpeed;',
        '  vec2 q = vec2(fbm(p), fbm(p + vec2(5.2, 1.3) - uTime * uSpeed * 0.45));',
        '  float f = fbm(p + 1.65 * q);',
        '  float density = smoothstep(0.42, 0.84, f);',
        '  float vy = smoothstep(uYMin, uYMin + 0.22, vUv.y) * (1.0 - smoothstep(uYMax - 0.22, uYMax, vUv.y));',
        '  float vx = smoothstep(0.0, 0.16, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));',
        '  float dMoon = length((vUv - vec2(0.32, 0.68)) * vec2(1.33, 1.0));',
        '  float light = exp(-dMoon * 2.2) * uMoonLit + 0.14;',
        '  vec3 darkCloud = vec3(0.025, 0.036, 0.056);',
        '  vec3 litCloud  = vec3(0.44, 0.51, 0.61);',
        '  vec3 col = mix(darkCloud, litCloud, clamp(light * (0.50 + 0.70 * f), 0.0, 1.0));',
        '  float alpha = density * vy * vx * uOpacity;',
        '  gl_FragColor = vec4(col, alpha);',
        '}',
      ].join('\n'),
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = z;
    mesh.rotation.y = tiltY;
    scene.add(mesh);
    return mesh;
  }

  // Deep rolling moonlit clouds behind the stairway
  makeMistLayer({
    z: -1.12,
    scaleMul: 2.0,
    speed: new THREE.Vector2(-0.095, 0.015),
    scale: new THREE.Vector2(4.2, 3.0),
    opacity: 0.34,
    moonLit: 1.05,
    yBandMin: 0.04,
    yBandMax: 0.88,
    seed: new THREE.Vector2(2.1, 4.7),
  });

  // Mid-depth mist weaving behind foreground steps & around distant upper steps
  makeMistLayer({
    z: -0.25,
    tiltY: 0.24,
    scaleMul: 1.9,
    speed: new THREE.Vector2(-0.125, 0.024),
    scale: new THREE.Vector2(4.8, 3.4),
    opacity: 0.26,
    moonLit: 1.18,
    yBandMin: 0.14,
    yBandMax: 0.88,
    seed: new THREE.Vector2(9.3, 1.8),
  });

  // =========================================================================
  // 3. 3D DEPTH-DISPLACED STONE STAIRWAY (anchored in moon clouds at top)
  // =========================================================================
  function sampleDepth(u, v) {
    const px = Math.min(depthImg.width - 1, Math.max(0, Math.round(u * (depthImg.width - 1))));
    const py = Math.min(depthImg.height - 1, Math.max(0, Math.round((1 - v) * (depthImg.height - 1))));
    return depthImg.data[(py * depthImg.width + px) * 4] / 255.0;
  }

  function buildStairsGeometry(zOffset = 0) {
    const segX = 200;
    const segY = 150;
    const geo = new THREE.PlaneGeometry(PLANE_W, PLANE_H, segX, segY);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const depths = new Float32Array(pos.count);

    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      const d = sampleDepth(u, v);
      depths[i] = d;

      const x0 = pos.getX(i);
      const y0 = pos.getY(i);
      // Top near moon anchored at z = -1.02; foreground bottom-right slab at z = +0.68
      const z = -1.02 + d * 1.70 + zOffset;
      const perspScale = (CAM_Z0 - z) / CAM_Z0;
      pos.setXYZ(i, x0 * perspScale, y0 * perspScale, z);
    }
    geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));
    geo.computeVertexNormals();
    return geo;
  }

  // Subtle dark stone underside/thickness backing
  const stairsBackGeo = buildStairsGeometry(-0.055);
  const stairsBackMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: { uColor: { value: stairsTex } },
    vertexShader: [
      'varying vec2 vUv;',
      'void main() {',
      '  vUv = uv;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D uColor;',
      'varying vec2 vUv;',
      'void main() {',
      '  vec4 c = texture2D(uColor, vUv);',
      '  if (c.a < 0.18) discard;',
      '  gl_FragColor = vec4(c.rgb * 0.25, c.a);',
      '}',
    ].join('\n'),
  });
  scene.add(new THREE.Mesh(stairsBackGeo, stairsBackMat));

  // Main sharp 3D stone stairway with dynamic moonlit specular/rim highlights
  const stairsGeo = buildStairsGeometry(0);
  const stairsMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    uniforms: {
      uColor: { value: stairsTex },
      uNormal: { value: normalTex },
      uTime: uniformsTime,
      uMoonPos: { value: new THREE.Vector3(-0.92, 0.72, -1.25) },
    },
    vertexShader: [
      'attribute float aDepth;',
      'varying vec2 vUv;',
      'varying vec3 vWorldPos;',
      'varying float vDepth;',
      'void main() {',
      '  vUv = uv;',
      '  vDepth = aDepth;',
      '  vec4 wp = modelMatrix * vec4(position, 1.0);',
      '  vWorldPos = wp.xyz;',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'precision highp float;',
      'uniform sampler2D uColor;',
      'uniform sampler2D uNormal;',
      'uniform float uTime;',
      'uniform vec3 uMoonPos;',
      'varying vec2 vUv;',
      'varying vec3 vWorldPos;',
      'varying float vDepth;',
      GLSL_NOISE,
      'void main() {',
      '  vec4 tex = texture2D(uColor, vUv);',
      '  if (tex.a < 0.015) discard;',
      '  vec3 nMap = texture2D(uNormal, vUv).rgb * 2.0 - 1.0;',
      '  vec3 N = normalize(vec3(nMap.x * 1.15, nMap.y * 1.15, max(0.25, nMap.z)));',
      '  vec3 V = normalize(cameraPosition - vWorldPos);',
      '  vec3 L = normalize(uMoonPos - vWorldPos);',
      '  vec3 H = normalize(L + V);',
      '  float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));',
      '  float spec = pow(max(dot(N, H), 0.0), 26.0) * smoothstep(0.08, 0.45, lum);',
      '  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.8) * max(dot(N, L), 0.0);',
      '  vec3 col = tex.rgb;',
      '  col += vec3(0.62, 0.70, 0.82) * (spec * 0.22 + rim * 0.10);',
      '  float upperMask = 1.0 - smoothstep(0.06, 0.45, vDepth);',
      '  float mistWisp = fbm(vUv * vec2(5.5, 4.0) + vec2(-uTime * 0.12, uTime * 0.025));',
      '  float mistAmt = upperMask * smoothstep(0.36, 0.80, mistWisp) * 0.30;',
      '  col = mix(col, vec3(0.46, 0.53, 0.63), mistAmt);',
      '  gl_FragColor = vec4(col, tex.a);',
      '}',
    ].join('\n'),
  });
  scene.add(new THREE.Mesh(stairsGeo, stairsMat));

  // =========================================================================
  // 4. FOREGROUND DRIFTING MIST (z = +0.86)
  // =========================================================================
  makeMistLayer({
    z: 0.86,
    scaleMul: 1.85,
    speed: new THREE.Vector2(-0.155, 0.020),
    scale: new THREE.Vector2(3.5, 2.5),
    opacity: 0.20,
    moonLit: 0.88,
    yBandMin: 0.0,
    yBandMax: 0.60,
    seed: new THREE.Vector2(17.4, 6.2),
  });

  // =========================================================================
  // 5. 3D FLOATING MOONLIT MIST MOTES
  // =========================================================================
  const MOTE_COUNT = 160;
  const motePos = new Float32Array(MOTE_COUNT * 3);
  const moteSeed = new Float32Array(MOTE_COUNT * 3);
  for (let i = 0; i < MOTE_COUNT; i++) {
    motePos[i * 3 + 0] = (Math.random() - 0.5) * 4.4;
    motePos[i * 3 + 1] = (Math.random() - 0.5) * 2.8;
    motePos[i * 3 + 2] = -1.1 + Math.random() * 2.15;
    moteSeed[i * 3 + 0] = Math.random() * 6.283;
    moteSeed[i * 3 + 1] = 0.4 + Math.random() * 1.1;
    moteSeed[i * 3 + 2] = 0.45 + Math.random() * 0.95;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 3));

  const moteMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: uniformsTime,
      uPixelRatio: { value: renderer.getPixelRatio() },
    },
    vertexShader: [
      'attribute vec3 aSeed;',
      'uniform float uTime;',
      'uniform float uPixelRatio;',
      'varying float vAlpha;',
      'void main() {',
      '  vec3 p = position;',
      '  float t = uTime * aSeed.y * 0.18 + aSeed.x;',
      '  p.x += sin(t * 0.9) * 0.18 + mod(uTime * 0.048 * aSeed.y, 4.4) - 2.2;',
      '  p.x = mod(p.x + 2.2, 4.4) - 2.2;',
      '  p.y += cos(t * 0.7) * 0.12 + uTime * 0.015 * aSeed.y;',
      '  p.y = mod(p.y + 1.4, 2.8) - 1.4;',
      '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
      '  gl_Position = projectionMatrix * mv;',
      '  gl_PointSize = (6.5 * aSeed.z * uPixelRatio) / max(0.8, -mv.z);',
      '  vAlpha = 0.14 + 0.14 * sin(uTime * 0.8 + aSeed.x * 2.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'precision highp float;',
      'varying float vAlpha;',
      'void main() {',
      '  float d = length(gl_PointCoord - vec2(0.5));',
      '  float a = smoothstep(0.5, 0.08, d) * vAlpha;',
      '  gl_FragColor = vec4(0.72, 0.79, 0.90, a);',
      '}',
    ].join('\n'),
  });
  scene.add(new THREE.Points(moteGeo, moteMat));

  // =========================================================================
  // ANIMATION LOOP
  // =========================================================================
  const clock = new THREE.Clock();
  let manualTime = null;

  function renderFrame() {
    const dt = Math.min(clock.getDelta(), 0.1);
    const elapsed = manualTime !== null ? manualTime : (clock.elapsedTime + state.timeOffset);
    uniformsTime.value = elapsed;

    const idleScale = state.dragging ? 0.0 : 1.0;
    const idleYaw = Math.sin(elapsed * 0.34) * 0.015 * idleScale;
    const idlePitch = Math.cos(elapsed * 0.25) * 0.008 * idleScale;

    const hoverYaw = -state.hoverX * 0.028 * idleScale;
    const hoverPitch = state.hoverY * 0.016 * idleScale;

    const goalYaw = THREE.MathUtils.clamp(state.targetYaw + idleYaw + hoverYaw, -MAX_YAW, MAX_YAW);
    const goalPitch = THREE.MathUtils.clamp(state.targetPitch + idlePitch + hoverPitch, -MAX_PITCH, MAX_PITCH);

    const damp = 1 - Math.exp(-dt * 5.2);
    state.yaw += (goalYaw - state.yaw) * damp;
    state.pitch += (goalPitch - state.pitch) * damp;
    state.zoom += (state.targetZoom - state.zoom) * damp;

    const r = baseCamZ * state.zoom;
    const camX = Math.sin(state.yaw) * Math.cos(state.pitch) * r;
    const camY = Math.sin(state.pitch) * r;
    const camZ = Math.cos(state.yaw) * Math.cos(state.pitch) * r;

    camera.position.set(camX, camY, camZ);
    camera.lookAt(0, 0, -0.05);

    const lx = (-state.yaw * 26).toFixed(2);
    const ly = (state.pitch * 18).toFixed(2);
    logoEl.style.transform = 'translate3d(' + lx + 'px, ' + ly + 'px, 0)';

    renderer.render(scene, camera);
  }

  function animate() {
    requestAnimationFrame(animate);
    renderFrame();
  }
  animate();

  window.__purgatory = {
    ready: true,
    setOrbit(yaw, pitch, zoom = 1.0) {
      state.targetYaw = yaw;
      state.yaw = yaw;
      state.targetPitch = pitch;
      state.pitch = pitch;
      state.targetZoom = zoom;
      state.zoom = zoom;
      renderFrame();
    },
    setTime(t) {
      manualTime = t;
      renderFrame();
    },
  };
}).catch((err) => {
  console.error('Failed to load purgatory.si scene:', err);
});
