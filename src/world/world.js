// The rendered world: physically-based sky driven by the real solar ephemeris,
// sun-tracking shadows, image-based lighting regenerated from the sky, bloom
// and depth-of-field post-processing, seasons, weather and camera direction.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Filmic grade applied after tone mapping: gentle S-curve, split-toning
// (cool shadows, warm highlights), vibrance and a soft vignette.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.32 }, uWarm: { value: 0 }, uNight: { value: 0 }, uUnder: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uVig, uWarm, uNight, uUnder; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // vibrance: boost low-saturation colours more than saturated ones
      float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
      float sat = mx - mn;
      c = mix(vec3(l), c, 1.0 + 0.2 * (1.0 - sat) * (1.0 - uUnder * 0.5));
      // S-curve contrast around mid-grey
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
      // split toning
      vec3 shadowT = mix(vec3(0.94, 0.99, 1.06), vec3(0.9, 0.95, 1.12), uNight);
      vec3 highT = mix(vec3(1.04, 1.01, 0.95), vec3(1.1, 0.98, 0.86), uWarm);
      c *= mix(shadowT, highT, smoothstep(0.15, 0.85, l));
      // vignette
      vec2 q = vUv - 0.5;
      c *= 1.0 - uVig * smoothstep(0.25, 0.85, dot(q, q) * 2.2);
      gl_FragColor = vec4(c, 1.0);
    }`
};
import { U } from './materials.js';
import { ForestView } from './forestView.js';
import { createGround, createGrass, groundUniforms } from './ground.js';
import { Underground } from './underground.js';
import { FallingLeaves, createSnow, createFireflies } from './particles.js';
import { leafAtlas, soilNoiseTexture } from './textures.js';
import { sunPosition, sunVector, clockToSolar } from '../data/sun.js';
import { tempAt } from '../data/site.js';
import { GRID } from '../sim/forest.js';

const tmpC = new THREE.Color();
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// Distant woodland ring: low-poly crowns that give the meadow a horizon and depth.
function createTreeline() {
  const g = new THREE.Group();
  const crown = new THREE.IcosahedronGeometry(1, 2), trunk = new THREE.CylinderGeometry(0.15, 0.25, 1, 5).translate(0, 0.5, 0);
  // displace crown vertices so silhouettes read as foliage, not spheres
  const pa = crown.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pa, i);
    const k = 1 + 0.22 * Math.sin(v.x * 7.1 + v.y * 3.3) * Math.cos(v.z * 5.7 - v.y * 4.1);
    pa.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  crown.computeVertexNormals();
  const trees = 700, puffs = 3;
  const cm = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), trees * puffs);
  const tm = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: '#3a2e24', roughness: 1 }), trees);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
  let k = 0;
  for (let i = 0; i < trees; i++) {
    const a = Math.random() * Math.PI * 2, r = 175 + Math.pow(Math.random(), 1.3) * 320;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = 10 + Math.random() * 12, w = h * (0.26 + Math.random() * 0.1);
    const base = new THREE.Color(Math.random() < 0.3 ? '#3b5240' : '#55703f').offsetHSL((Math.random() - 0.5) * 0.04, -0.15, (Math.random() - 0.5) * 0.05);
    for (let p = 0; p < puffs; p++) {
      q.setFromEuler(new THREE.Euler(Math.random(), Math.random() * 6, Math.random()));
      const s = w * (0.65 + Math.random() * 0.4);
      m.compose(new THREE.Vector3(x + (Math.random() - 0.5) * w, h * 0.6 + (Math.random() - 0.3) * w * 0.8, z + (Math.random() - 0.5) * w), q, new THREE.Vector3(s, s * 0.9, s));
      cm.setMatrixAt(k, m);
      c.copy(base).offsetHSL(0, 0, (Math.random() - 0.5) * 0.04);
      cm.setColorAt(k++, c);
    }
    m.compose(new THREE.Vector3(x, 0, z), q.identity(), new THREE.Vector3(w * 0.5, h * 0.55, w * 0.5));
    tm.setMatrixAt(i, m);
  }
  g.add(cm, tm);
  return g;
}

export class World {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    r.setSize(window.innerWidth, window.innerHeight);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.62;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#b9cbe0', 0.003);
    const cam = this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.08, 4000);
    cam.position.set(34, 16, 38);
    const ctl = this.controls = new OrbitControls(cam, canvas);
    ctl.target.set(0, 3.5, 0);
    ctl.enableDamping = true; ctl.dampingFactor = 0.06;
    ctl.minDistance = 3; ctl.maxDistance = 140;
    ctl.maxPolarAngle = Math.PI * 0.485;

    U.uNoise.value = soilNoiseTexture();
    this.lightTex = new THREE.DataTexture(new Uint8Array(GRID.NX * GRID.NZ).fill(255), GRID.NX, GRID.NZ, THREE.RedFormat);
    this.lightTex.magFilter = this.lightTex.minFilter = THREE.LinearFilter;
    this.lightTex.needsUpdate = true;
    U.uLightMap.value = this.lightTex;

    // sky + environment
    this.sky = new Sky();
    this.sky.scale.setScalar(3000);
    scene.add(this.sky);
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1000);
    this.envSky.material.uniforms.showSunDisc.value = 0;
    this.envScene = new THREE.Scene();
    this.envScene.add(this.envSky);
    for (const s of [this.sky, this.envSky]) {
      const u = s.material.uniforms;
      u.rayleigh.value = 1.15; u.mieCoefficient.value = 0.0038; u.mieDirectionalG.value = 0.86;
      u.cloudCoverage.value = 0.38; u.cloudDensity.value = 0.55; u.cloudElevation.value = 0.6;
    }
    this.pmrem = new THREE.PMREMGenerator(r);
    this.envRT = null;
    this.lastEnvSun = new THREE.Vector3(0, -1, 0);

    this.sun = new THREE.DirectionalLight('#fff2dc', 3);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 160;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.00025;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 3;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight('#bcd4ff', '#4a3b2a', 0.35);
    scene.add(this.hemi);

    this.ground = createGround();
    scene.add(this.ground);
    this.grass = createGrass(170000, 130);
    scene.add(this.grass);

    this.treeline = createTreeline();
    scene.add(this.treeline);
    this.forest = new ForestView(scene);
    this.under = new Underground(scene);
    this.leaves = new FallingLeaves(scene, leafAtlas());
    this.snow = createSnow(scene);
    this.fireflies = createFireflies(scene);
    this.sunPaths = new THREE.Group();
    this.sunPaths.visible = false;
    scene.add(this.sunPaths);

    // post-processing
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(scene, cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.18, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.bokeh = new BokehPass(scene, cam, { focus: 40, aperture: 0.00012, maxblur: 0.006 });
    this.bokeh.enabled = false;
    this.composer.addPass(this.bokeh);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);

    this.darkBg = new THREE.Color('#05080a');
    this.state = { under: 0, overlay: 0, snow: 0, grassH: 1, firefly: 0 };
    this.tween = null;
    this.cinematic = false;
    this.frameShift = 0; this.frameShiftTarget = 0;
    this.cineAngle = 0;
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
  }

  setSite(site) {
    this.site = site;
    U.uLeafOut.value = site.phen.leafOut;
    U.uLeafFall.value = site.phen.leafFall;
    this.under.setSoil(site.soil);
    // meadow colour leans drier/warmer for arid sites
    const arid = Math.max(0, Math.min(1, 1 - site.norm.precip / 800));
    groundUniforms.uGrassA.value.set('#4f6a2c').lerp(new THREE.Color('#7a7340'), arid * 0.7);
    groundUniforms.uGrassB.value.set('#86913f').lerp(new THREE.Color('#a39556'), arid * 0.7);
    const top = site.soil.layers[0];
    groundUniforms.uSoil.value.setRGB(0.3 + (top.clay || 20) / 300, 0.22 + (top.sand || 40) / 500, 0.15).multiplyScalar(1 - Math.min(0.5, (top.soc || 10) / 120));
    this.buildSunPaths(site);
  }

  buildSunPaths(site) {
    this.sunPaths.clear();
    const days = [[172, '#ffd166'], [80, '#f4f1de'], [355, '#7fb7ff']];
    for (const [d, c] of days) {
      const pts = [];
      for (let h = 0; h <= 24; h += 0.1) {
        const p = sunPosition(site.lat, d, h);
        if (p.elevation < -1) continue;
        const v = sunVector(p.elevation, p.azimuth);
        pts.push(new THREE.Vector3(v[0] * 34, v[1] * 34, v[2] * 34));
      }
      if (pts.length < 2) continue;
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color: c, dashSize: 0.7, gapSize: 0.5, transparent: true, opacity: 0.85, fog: false }));
      line.computeLineDistances();
      this.sunPaths.add(line);
    }
    // compass letters
    const mk = (txt, x, z) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const g = cv.getContext('2d'); g.fillStyle = 'rgba(255,255,255,0.9)'; g.font = '600 72px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 64, 64);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), fog: false, depthWrite: false }));
      s.position.set(x, 0.8, z); s.scale.setScalar(2.2);
      this.sunPaths.add(s);
    };
    mk('N', 0, -27); mk('S', 0, 27); mk('E', 27, 0); mk('W', -27, 0);
  }

  setSnapshot(snap) {
    this.forest.apply(snap);
    const d = this.lightTex.image.data;
    for (let i = 0; i < d.length; i++) d[i] = Math.round(snap.light[i] * 255);
    this.lightTex.needsUpdate = true;
    this.under.setNetwork(snap.network, snap.trees);
    const pl = groundUniforms.uPlants.value;
    const live = snap.trees.filter(t => !t.dead);
    for (let i = 0; i < pl.length; i++) {
      const t = live[i];
      if (t) pl[i].set(t.x, t.z, Math.min(1.6, 0.55 + t.canopyR * 0.15)); else pl[i].set(0, 0, -1);
    }
  }

  groundPoint(cx, cy) {
    const ndc = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, p) ? p : null;
  }

  flyTo(pos, target, dur = 2.2) {
    this.tween = { t: 0, dur, p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: new THREE.Vector3(...pos), t1: new THREE.Vector3(...target) };
  }

  setView(view) {
    this.view = view;
    if (view === 'under') {
      this.controls.maxPolarAngle = Math.PI * 0.75;
      this.flyTo([21, 5.5, 26], [0, -1.4, 0]);
    } else {
      this.controls.maxPolarAngle = Math.PI * 0.485;
      if (this.camera.position.y < 1.5 || view === 'canopy') this.flyTo([34, 16, 38], [0, 3.5, 0]);
    }
  }

  update(dt, s) {
    const site = this.site;
    U.uClock.value += dt;
    U.uTime.value = s.t;
    const frac = ((s.t % 1) + 1) % 1;
    const doy = Math.floor(frac * 365) + 1;

    // ---- sun from the real ephemeris
    const solar = clockToSolar(site.lon, site.climate.utcOffset || 0, doy, s.hour);
    const sp = sunPosition(site.lat, doy, solar);
    this.sunInfo = sp;
    const sv = sunVector(sp.elevation, sp.azimuth);
    const sunDir = new THREE.Vector3(...sv);
    this.sunDirNow = sunDir;
    const day = smooth(-4, 6, sp.elevation);
    U.uDaylight.value = day;
    for (const sk of [this.sky, this.envSky]) {
      sk.material.uniforms.sunPosition.value.copy(sunDir);
      sk.material.uniforms.time.value = U.uClock.value;
    }
    const night = 1 - day;
    // directional light: sun by day, cool moonlight at night
    const lightDir = day > 0.02 ? sunDir.clone() : new THREE.Vector3(-0.3, 0.8, 0.5).normalize();
    this.sun.position.copy(lightDir).multiplyScalar(80);
    const warm = smooth(25, 2, sp.elevation);
    tmpC.set('#fff4e3').lerp(new THREE.Color('#ff9a4a'), warm * 0.85);
    if (day < 0.5) tmpC.lerp(new THREE.Color('#8fa8ff'), 1 - day * 2);
    this.sun.color.copy(tmpC);
    this.sun.intensity = lerp(0.22, 4.6, day) * (1 - 0.25 * warm);
    this.hemi.intensity = lerp(0.1, 0.22, day);
    this.renderer.toneMappingExposure = lerp(0.95, 0.5, day);
    // fog takes the horizon colour
    const fogC = new THREE.Color('#a8c0da').lerp(new THREE.Color('#e7b58c'), warm * 0.8).lerp(new THREE.Color('#0d1424'), night)
      .lerp(new THREE.Color('#05080a'), this.state.under);
    this.scene.fog.color.copy(fogC);
    this.scene.fog.density = lerp(lerp(0.0045, 0.0033, day), 0.006, s.under);
    this.grade.uniforms.uWarm.value = warm * day;
    this.grade.uniforms.uNight.value = night;
    this.grade.uniforms.uUnder.value = this.state.under;

    if (sunDir.distanceTo(this.lastEnvSun) > 0.025) {
      this.lastEnvSun.copy(sunDir);
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = lerp(0.08, 0.55, day);
    }

    // ---- seasons & weather
    const rec = s.wx || site.norm;
    const T = tempAt(rec.monthT, frac);
    const mi = Math.floor(frac * 12);
    const P = rec.monthP[mi];
    this.tempNow = T;
    const snowTarget = T < -0.5 ? 1 : T < 1.5 ? 0.35 : 0;
    this.state.snow = lerp(this.state.snow, snowTarget, Math.min(1, dt * 0.8));
    U.uSnow.value = this.state.snow;
    const dormant = smooth(7, 1, T), dry = smooth(30, 8, P) * smooth(14, 22, T);
    groundUniforms.uGrassTint.value.setRGB(1, 1, 1)
      .lerp(new THREE.Color('#c4a86e'), dormant * 0.65)
      .lerp(new THREE.Color('#d6bd73'), dry * 0.6);
    this.state.firefly = lerp(this.state.firefly, (T > 16 && sp.elevation < 3 ? 1 : 0), Math.min(1, dt));
    this.fireflies.material.uniforms.uAmt.value = this.state.firefly * (1 - s.under);
    this.state.under = lerp(this.state.under, s.under, Math.min(1, dt * 2.5));
    U.uUnder.value = this.state.under;
    this.state.overlay = lerp(this.state.overlay, s.overlay, Math.min(1, dt * 3));
    U.uOverlay.value = this.state.overlay;
    this.sunPaths.visible = this.state.overlay > 0.05;
    this.grass.visible = this.state.under < 0.98;
    U.uWind.value = s.wind;
    const hv = this.forestHover;
    if (hv) U.uHover.value.set(hv.x, hv.r, hv.z);

    const gm = this.ground.material;
    gm.depthWrite = this.state.under < 0.5;
    this.under.update(this.state.under, this.renderer.getPixelRatio());
    this.forest.rootGroup.visible = this.state.under > 0.02;
    this.snow.material.uniforms.uPR.value = this.renderer.getPixelRatio() * 8;
    this.fireflies.material.uniforms.uPR.value = this.renderer.getPixelRatio();

    // ---- falling leaves around leaf-fall
    const since = ((frac - U.uLeafOut.value) % 1 + 1) % 1;
    const season = ((U.uLeafFall.value - U.uLeafOut.value) % 1 + 1) % 1;
    if (s.playing && since > season - 0.05 && since < season + 0.035 && this.state.under < 0.5) {
      const rate = 260 * Math.min(3, s.speed);
      this.leaves.spawn(this.forest.sampleLeaves(Math.ceil(rate * dt)));
    }
    this.leaves.update(dt, s.wind * 0.6);

    // ---- camera
    if (this.tween) {
      const tw = this.tween;
      tw.t += dt / tw.dur;
      const k = smooth(0, 1, Math.min(1, tw.t));
      this.camera.position.lerpVectors(tw.p0, tw.p1, k);
      this.controls.target.lerpVectors(tw.t0, tw.t1, k);
      if (tw.t >= 1) this.tween = null;
    } else if (this.landingCam && this.sunDirNow) {
      // hero shot: sun over the camera's shoulder so the crowns are front-lit,
      // with a slow sway instead of a full orbit
      this.cineAngle += dt * 0.07;
      const c = this.controls.target.set(0, 4.2, 0);
      const sa = Math.atan2(this.sunDirNow.z, this.sunDirNow.x) + 0.5 + Math.sin(this.cineAngle) * 0.22;
      const want = new THREE.Vector3(Math.cos(sa) * 50, 11 + Math.sin(this.cineAngle * 0.7) * 1.5, Math.sin(sa) * 50);
      this.camera.position.lerp(want, Math.min(1, dt * 0.9));
    } else if (this.cinematic) {
      this.cineAngle += dt * 0.06;
      const c = this.controls.target;
      const off = this.camera.position.clone().sub(c);
      const rad = Math.hypot(off.x, off.z);
      const a = Math.atan2(off.z, off.x) + dt * 0.06;
      this.camera.position.set(c.x + Math.cos(a) * rad, this.camera.position.y, c.z + Math.sin(a) * rad);
    }
    this.controls.update();
    // landing page: shift the frame so the forest sits to the right of the copy
    this.frameShift += (this.frameShiftTarget - this.frameShift) * Math.min(1, dt * 2.2);
    if (Math.abs(this.frameShift) > 0.002) {
      const W = window.innerWidth, H = window.innerHeight;
      this.camera.setViewOffset(W, H, -W * 0.2 * this.frameShift, 0, W, H);
    } else if (this.camera.view && this.camera.view.enabled) this.camera.clearViewOffset();
    this.bokeh.enabled = this.cinematic && this.state.under < 0.1;
    if (this.bokeh.enabled) this.bokeh.uniforms.focus.value = this.camera.position.distanceTo(this.controls.target);
    // bloom only for genuinely emissive things (the fungal network, fireflies); the HDR sky would wash out
    this.bloom.enabled = this.state.under > 0.25 || (this.state.firefly > 0.02 && day < 0.3);
    this.bloom.threshold = this.state.under > 0.02 ? 0.7 : 0.9;
    this.bloom.strength = lerp(0.3, 0.62, this.state.under) + this.state.firefly * 0.4;
    this.sky.visible = this.state.under < 0.25;
    this.scene.background = this.sky.visible ? null : this.darkBg;
    this.hemi.intensity *= 1 - 0.6 * this.state.under;
    this.sun.intensity *= 1 - 0.7 * this.state.under;
    this.scene.environmentIntensity = lerp(0.08, 0.38, day) * (1 - 0.7 * this.state.under);
    this.composer.render(dt);
  }
}
