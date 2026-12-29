// Interactive 3D globe for choosing a site.
// Land is a dot matrix rasterised from Natural Earth (world-atlas 50m), the
// day/night terminator is the real one for this moment (subsolar point from
// the solar declination and equation of time), and dots near the cursor glow.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { feature } from 'topojson-client';
import landTopo from 'world-atlas/land-50m.json';

const DEG = Math.PI / 180;

export function latLonToVec(lat, lon, r = 1) {
  const la = lat * DEG, lo = lon * DEG;
  return new THREE.Vector3(Math.cos(la) * Math.cos(lo) * r, Math.sin(la) * r, -Math.cos(la) * Math.sin(lo) * r);
}
export function vecToLatLon(v) {
  const n = v.clone().normalize();
  return { lat: Math.asin(n.y) / DEG, lon: Math.atan2(-n.z, n.x) / DEG };
}

// subsolar point for a JS Date (Spencer 1971 declination + equation of time)
export function subsolar(date = new Date()) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const doy = (date.getTime() - start) / 864e5;
  const g = 2 * Math.PI / 365 * (doy - 1);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const utcMin = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const lon = -(utcMin + eot - 720) / 4;
  return { lat: decl / DEG, lon: ((lon + 540) % 360) - 180 };
}

function landMask(W = 2048, H = 1024) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const land = feature(landTopo, landTopo.objects.land);
  g.fillStyle = '#fff';
  g.beginPath();
  const ring = r => r.forEach(([lon, lat], i) => {
    const x = (lon + 180) / 360 * W, y = (90 - lat) / 180 * H;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  });
  for (const f of land.features) {
    const geom = f.geometry;
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    for (const p of polys) p.forEach(ring);
  }
  g.fill('evenodd');
  const data = g.getImageData(0, 0, W, H).data;
  return (lat, lon) => {
    const x = Math.min(W - 1, Math.floor((lon + 180) / 360 * W)), y = Math.min(H - 1, Math.floor((90 - lat) / 180 * H));
    return data[(y * W + x) * 4] > 127;
  };
}

const dotVert = `
  attribute float aRand;
  uniform vec3 uSun; uniform vec3 uHover; uniform float uTime; uniform float uPix;
  varying float vDay; varying float vHover; varying float vRand; varying float vFacing;
  void main() {
    vec3 n = normalize(position);
    vDay = smoothstep(-0.12, 0.22, dot(n, uSun));
    vHover = uHover.x > -5.0 ? 1.0 - smoothstep(0.0, 0.16, distance(n, uHover)) : 0.0;
    vRand = aRand;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vFacing = dot(normalize(normalMatrix * n), normalize(-mv.xyz));
    gl_PointSize = uPix * (1.0 + 1.3 * vHover) * (2.6 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const dotFrag = `
  uniform float uTime;
  varying float vDay; varying float vHover; varying float vRand; varying float vFacing;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float d = length(q);
    if (d > 0.5 || vFacing < 0.0) discard;
    vec3 day = mix(vec3(0.55, 0.78, 0.36), vec3(0.78, 0.92, 0.45), vRand);
    vec3 night = vec3(0.2, 0.32, 0.3);
    // scattered warm 'settlement' twinkles on the night side
    float town = step(0.978, vRand) * (0.6 + 0.4 * sin(uTime * 2.0 + vRand * 80.0));
    vec3 c = mix(night + vec3(1.0, 0.75, 0.4) * town * 0.8, day, vDay);
    c = mix(c, vec3(0.86, 1.0, 0.55), vHover * 0.85);
    float a = smoothstep(0.5, 0.3, d) * smoothstep(0.0, 0.25, vFacing);
    gl_FragColor = vec4(c, a);
  }`;

export class Globe {
  constructor(container, { pins = [], onPick } = {}) {
    this.el = container;
    this.onPick = onPick;
    this.running = false;
    this.off = 0; this.offTarget = 0;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    container.appendChild(r.domElement);
    const scene = this.scene = new THREE.Scene();
    const cam = this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    // open looking at the afternoon side, so the day/night terminator is in view
    const ss = subsolar();
    cam.position.copy(latLonToVec(Math.max(-35, Math.min(35, ss.lat + 18)), ss.lon - 40, 4.1));
    const ctl = this.controls = new OrbitControls(cam, r.domElement);
    ctl.enablePan = false; ctl.enableDamping = true; ctl.dampingFactor = 0.08;
    ctl.minDistance = 1.55; ctl.maxDistance = 6; ctl.rotateSpeed = 0.45; ctl.zoomSpeed = 0.6;
    ctl.autoRotate = true; ctl.autoRotateSpeed = 0.35;
    ctl.addEventListener('start', () => { ctl.autoRotate = false; this.tween = null; });

    this.sun = latLonToVec(subsolar().lat, subsolar().lon).normalize();
    this.uniforms = { uSun: { value: this.sun }, uHover: { value: new THREE.Vector3(-9, -9, -9) }, uTime: { value: 0 }, uPix: { value: 3.2 * r.getPixelRatio() } };

    // ocean: deep blue-green with a lit side, specular glint and fresnel rim
    const ocean = this.ocean = new THREE.Mesh(new THREE.SphereGeometry(0.995, 96, 64), new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vW;
        void main(){ vN = normalize(normalMatrix * normal); vW = normalize(position); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uSun; varying vec3 vN; varying vec3 vV; varying vec3 vW;
        void main(){
          float day = smoothstep(-0.15, 0.25, dot(vW, uSun));
          vec3 c = mix(vec3(0.012, 0.03, 0.045), vec3(0.03, 0.12, 0.17), day);
          float fr = pow(1.0 - max(dot(vN, vV), 0.0), 3.0);
          c += vec3(0.25, 0.6, 0.55) * fr * (0.25 + 0.75 * day);
          gl_FragColor = vec4(c, 1.0);
        }`
    }));
    scene.add(ocean);

    // atmosphere halo
    const atm = new THREE.Mesh(new THREE.SphereGeometry(1.085, 64, 48), new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(normalMatrix * normal); vW = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 uSun; varying vec3 vN; varying vec3 vW;
        void main(){ float i = pow(max(0.0, 0.62 - dot(vN, vec3(0,0,1.0))), 2.6) * 1.15;
          float day = 0.35 + 0.65 * smoothstep(-0.3, 0.4, dot(vW, uSun));
          gl_FragColor = vec4(vec3(0.38, 0.78, 0.66) * i * day, 1.0); }`
    }));
    scene.add(atm);

    // land dot matrix
    const isLand = this.isLand = landMask();
    const pos = [], rnd = [];
    const step = 0.55;
    for (let lat = -84; lat <= 84; lat += step) {
      const n = Math.max(1, Math.round(360 * Math.cos(lat * DEG) / step));
      for (let i = 0; i < n; i++) {
        const lon = -180 + (i + 0.5) * 360 / n;
        if (!isLand(lat, lon)) continue;
        const v = latLonToVec(lat, lon, 1.002);
        pos.push(v.x, v.y, v.z); rnd.push(Math.random());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aRand', new THREE.Float32BufferAttribute(rnd, 1));
    this.dots = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: dotVert, fragmentShader: dotFrag, transparent: true, depthWrite: false }));
    scene.add(this.dots);
    this.dotCount = pos.length / 3;

    // city pins
    this.pins = pins.map(p => {
      const grp = new THREE.Group();
      const base = latLonToVec(p.lat, p.lon, 1.0);
      const tip = latLonToVec(p.lat, p.lon, 1.06);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([base, tip]), new THREE.LineBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.85 }));
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffe3a3' }));
      head.position.copy(tip);
      grp.add(line, head);
      grp.userData = { ...p, tip };
      scene.add(grp);
      return grp;
    });

    // selection marker: pulsing ring
    const ringG = new THREE.RingGeometry(0.018, 0.024, 48);
    this.marker = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: '#c4ec6c', transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    this.marker.visible = false;
    scene.add(this.marker);

    // stars
    const sp = [];
    for (let i = 0; i < 1800; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(30 + Math.random() * 20); sp.push(v.x, v.y, v.z); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#cfe0d8', size: 0.06, transparent: true, opacity: 0.6, depthWrite: false })));

    // interaction
    this.ray = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();
    let down = null;
    r.domElement.addEventListener('pointermove', e => {
      this.setMouse(e);
      const hit = this.pick();
      this.uniforms.uHover.value.set(...(hit ? hit.point.clone().normalize().toArray() : [-9, -9, -9]));
      const pin = this.pinAt(e);
      r.domElement.style.cursor = pin || hit ? 'pointer' : 'grab';
      this.onHover?.(pin ? { ...pin.userData, pin: true } : hit ? vecToLatLon(hit.point) : null, e);
    });
    r.domElement.addEventListener('pointerleave', () => { this.uniforms.uHover.value.set(-9, -9, -9); this.onHover?.(null); });
    r.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    r.domElement.addEventListener('pointerup', e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
      this.setMouse(e);
      const pin = this.pinAt(e);
      if (pin) return this.select(pin.userData.lat, pin.userData.lon, pin.userData);
      const hit = this.pick();
      if (hit) { const ll = vecToLatLon(hit.point); this.select(ll.lat, ll.lon); }
    });
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.clock = new THREE.Clock();
    this.loop = this.loop.bind(this);
  }

  setMouse(e) {
    const b = this.renderer.domElement.getBoundingClientRect();
    this.mouse.set(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
  }
  pick() {
    this.ray.setFromCamera(this.mouse, this.camera);
    return this.ray.intersectObject(this.ocean)[0] || null;
  }
  pinAt(e) {
    const b = this.renderer.domElement.getBoundingClientRect();
    const camDir = this.camera.position.clone().normalize();
    let best = null, bd = 14;
    for (const p of this.pins) {
      if (p.userData.tip.clone().normalize().dot(camDir) < 0.15) continue;
      const s = p.userData.tip.clone().project(this.camera);
      const x = (s.x + 1) / 2 * b.width + b.left, y = (1 - s.y) / 2 * b.height + b.top;
      const d = Math.hypot(x - e.clientX, y - e.clientY);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  nearLand(lat, lon) {
    for (let a = -0.4; a <= 0.4; a += 0.2) for (let b = -0.4; b <= 0.4; b += 0.2)
      if (this.isLand(Math.max(-89.9, Math.min(89.9, lat + a)), ((lon + b + 540) % 360) - 180)) return true;
    return false;
  }

  select(lat, lon, meta = null) {
    if (!meta && !this.nearLand(lat, lon)) { this.onOcean?.({ lat, lon }); return; }
    const n = latLonToVec(lat, lon).normalize();
    this.marker.position.copy(n.clone().multiplyScalar(1.004));
    this.marker.lookAt(n.clone().multiplyScalar(2));
    this.marker.visible = true;
    this.controls.autoRotate = false;
    // fly so the point faces the camera, closer in
    const dist = Math.max(2.6, Math.min(3.0, this.camera.position.length()));
    this.tween = { from: this.camera.position.clone(), to: n.clone().multiplyScalar(dist), t: 0, t0: performance.now() };
    this.onPick?.({ lat, lon, ...(meta || {}) });
  }

  resize() {
    const w = this.el.clientWidth || innerWidth, h = this.el.clientHeight || innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  setOffset(px) { // shift the globe sideways in the frame (map panel open)
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (Math.abs(px) < 1) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, px, 0, w, h);
  }

  start() { if (this.running) return; this.running = true; this.clock.getDelta(); requestAnimationFrame(this.loop); }
  stop() { this.running = false; }
  loop() {
    if (!this.running) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.uniforms.uTime.value += dt;
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, (performance.now() - tw.t0) / 1400);
      const k = tw.t * tw.t * (3 - 2 * tw.t);
      // slerp around the globe rather than cutting through it
      const a = tw.from.clone().normalize(), b = tw.to.clone().normalize();
      const len = THREE.MathUtils.lerp(tw.from.length(), tw.to.length(), k);
      const q = new THREE.Quaternion().setFromUnitVectors(a, b);
      const qk = new THREE.Quaternion().slerp(q, k);
      this.camera.position.copy(a.applyQuaternion(qk).multiplyScalar(len));
      if (tw.t >= 1) this.tween = null;
    }
    if (this.marker.visible) {
      const s = 1 + 0.35 * Math.sin(this.uniforms.uTime.value * 4);
      this.marker.scale.setScalar(s);
      this.marker.material.opacity = 0.65 + 0.35 * Math.sin(this.uniforms.uTime.value * 4 + 1);
    }
    if (Math.abs(this.offTarget - this.off) > 0.5 || Math.abs(this.off) > 0.5) {
      this.off += (this.offTarget - this.off) * Math.min(1, dt * 3.5);
      this.setOffset(this.off);
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.loop);
  }
}
