// Gli effetti 3D dei dispetti: fiamme, piccione, piume, fulmine e popò. Identici nel visore e in TV.
import * as THREE from "./three.min.js";
const luce = (c, e = 0.35) => new THREE.MeshLambertMaterial({ color: c, emissive: new THREE.Color(c).multiplyScalar(e) });
const v = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), SC = new THREE.Vector3();

function creaPiccione() {
  const g = new THREE.Group(), grigio = luce("#93a0bd"), scuro = luce("#66718f"), verde = luce("#2fb9a6"), arancio = luce("#ff8c42"), nero = new THREE.MeshBasicMaterial({ color: "#1f1733" });
  const palla = (r, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const p = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); p.position.set(x, y, z); p.scale.set(sx, sy, sz); g.add(p); return p; };
  palla(0.075, grigio, 0, 0, 0, 0.85, 0.85, 1.45); palla(0.042, verde, 0, 0.05, 0.085, 1, 1.25, 1); palla(0.04, grigio, 0, 0.1, 0.105);
  for (const s of [-1, 1]) { palla(0.009, new THREE.MeshBasicMaterial({ color: "#ffb03a" }), s * 0.032, 0.108, 0.122); palla(0.005, nero, s * 0.037, 0.109, 0.127); const z = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.05, 6), arancio); z.position.set(s * 0.025, -0.075, 0.01); g.add(z); }
  const becco = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.035, 8).rotateX(Math.PI / 2), arancio); becco.position.set(0, 0.096, 0.155); g.add(becco);
  const coda = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.01, 0.1), scuro); coda.position.set(0, 0.005, -0.14); coda.rotation.x = 0.15; g.add(coda);
  g.ali = [-1, 1].map((s) => { const a = new THREE.Group(), f = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 8), scuro); f.scale.set(1, 0.09, 0.55); f.position.x = s * 0.09; a.position.set(s * 0.045, 0.03, 0); a.add(f); g.add(a); return a; });
  g.scale.setScalar(1.25); g.visible = false; return g;
}

const PIUME = 28;
export class Effetti {
  constructor(scena, gruppo) {
    this.scena = scena; this.t = 0;
    // fiamme, attaccate al disegno
    this.fuoco = new THREE.Group(); this.fuoco.visible = false; gruppo.add(this.fuoco); this.lingue = []; this.forza = 0;
    const goccia = new THREE.LatheGeometry(Array.from({ length: 15 }, (_, i) => { const k = i / 14; return new THREE.Vector2(0.95 * Math.sin(Math.PI * k ** 0.62) * (1 - k * 0.45), 1.9 * k); }), 14);
    const colori = ["#ff5a1f", "#ff8c1f", "#ffd23f"].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, fog: false, depthWrite: false }));
    for (let f = 0; f < 3; f++) for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(goccia, colori[i % 3]); m.userData = { f, a: i / 6 * 6.28 + f, r: i % 3 === 2 ? 0.15 : 0.6, g: i % 3 === 2 ? 0.6 : 1, o: Math.random() * 9 }; m.renderOrder = 2 + i % 3; m.visible = false; this.fuoco.add(m); this.lingue.push(m); }
    this.centri = [];
    // piccione e piume
    this.piccione = creaPiccione(); scena.add(this.piccione); this.battito = 1;
    this.mirino = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.008, 6, 40), new THREE.MeshBasicMaterial({ color: "#ffd23f", fog: false })); this.mirino.visible = false; scena.add(this.mirino);
    this.piume = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.022, 0.075), new THREE.MeshLambertMaterial({ color: "#c3cce0", emissive: "#5b657f", side: THREE.DoubleSide }), PIUME); this.piume.visible = false; this.piume.frustumCulled = false; this.volo = []; scena.add(this.piume);
    // fulmine
    this.saetta = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: "#fff6c8", fog: false })); this.saetta.visible = false; this.saetta.frustumCulled = false; scena.add(this.saetta); this.lampo = 0;
    // la popò: un telo davanti agli occhi che cola dall'alto
    this.sporco = { k: 0, a: 0 };
    this.telo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uK: { value: 0 }, uA: { value: 0 } },
      vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 vU; uniform float uK; uniform float uA;
        float h(float n){ return fract(sin(n * 127.1) * 43758.5453); }
        float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(i), h(i + 1.0), f); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = h(i.x + i.y * 57.0), b = h(i.x + 1.0 + i.y * 57.0), c = h(i.x + (i.y + 1.0) * 57.0), d = h(i.x + 1.0 + (i.y + 1.0) * 57.0); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
        void main(){
          float giu = 1.0 - vU.y, fino = uK * 1.75 - 0.55 * n1(vU.x * 9.0) - 0.2 * n1(vU.x * 23.0 + 4.0), b = fino - giu;
          if (b < 0.0) discard;
          float m = n2(vU * vec2(5.0, 2.2) + vec2(0.0, uK * 0.6)), z = n2(vU * vec2(16.0, 5.0));
          float resta = smoothstep(1.0 - uA, 1.0 - uA + 0.18, m * 0.82 + 0.18);
          vec3 c = mix(vec3(0.86, 0.85, 0.76), vec3(0.55, 0.59, 0.42), smoothstep(0.55, 0.75, m)); c = mix(c, vec3(0.30, 0.29, 0.22), smoothstep(0.80, 0.88, z) * 0.7);
          c += 0.16 * smoothstep(0.045, 0.0, b); c -= 0.12 * smoothstep(0.02, 0.0, b);
          gl_FragColor = vec4(c, resta * 0.97);
          #include <colorspace_fragment>
        }` }));
    // la cornice rossa degli ultimi secondi: solo ai bordi della vista
    this.ansia = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uF: { value: 0 } },
      vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 vP; uniform float uF; void main(){ float r = length(vP * vec2(1.0, 1.08)); gl_FragColor = vec4(0.86, 0.05, 0.10, smoothstep(0.80 - 0.08 * uF, 1.30, r) * uF * 0.9);
        #include <colorspace_fragment>
      }` })); this.ansia.renderOrder = 55; this.ansia.frustumCulled = false; this.ansia.visible = false; scena.add(this.ansia);
    this.telo.renderOrder = 60; this.telo.frustumCulled = false; this.telo.visible = false; scena.add(this.telo);
  }
  accendi(punti) { this.centri = punti; this.forza = 0; this.fuoco.visible = true; for (const l of this.lingue) l.visible = l.userData.f < punti.length; }
  spegni() { this.fuoco.visible = false; this.centri = []; }
  scoppia(p) { // il piccione diventa una nuvola di piume
    this.piccione.visible = this.mirino.visible = false; this.piume.visible = true;
    this.volo = Array.from({ length: PIUME }, () => ({ p: p.clone(), v: new THREE.Vector3().randomDirection().multiplyScalar(0.7 + Math.random() * 1.3), r: new THREE.Vector3().randomDirection(), a: Math.random() * 6, eta: 0 }));
  }
  colpisci(a) { // saetta a zigzag dal cielo fino al punto a
    const pt = [], n = 9; for (let i = 0; i <= n; i++) { const k = i / n, s = Math.sin(k * Math.PI) * 0.35; pt.push(new THREE.Vector3(a.x + (Math.random() - 0.5) * s, 4.5 + (a.y - 4.5) * k, a.z + (Math.random() - 0.5) * s)); }
    const c = new THREE.CurvePath(); for (let i = 0; i < n; i++) c.add(new THREE.LineCurve3(pt[i], pt[i + 1]));
    this.saetta.geometry.dispose(); this.saetta.geometry = new THREE.TubeGeometry(c, 60, 0.009, 5); this.saetta.visible = true; this.lampo = 0.55;
  }
  pulisci() { this.spegni(); this.piccione.visible = this.mirino.visible = false; this.sporco.k = this.sporco.a = 0; }
  aggiorna(dt) {
    this.t += dt; const t = this.t;
    if (this.fuoco.visible) for (const l of this.lingue) {
      const u = l.userData, c = this.centri[u.f]; if (!c) continue; const s = (0.022 + 0.045 * this.forza) * u.g, b = 1 + 0.28 * Math.sin(t * 11 + u.o) + 0.14 * Math.sin(t * 23 + u.o * 3);
      l.position.set(c.x + Math.cos(u.a + t * 0.8) * u.r * s, c.y - s * 0.5, c.z + Math.sin(u.a + t * 0.8) * u.r * s); l.scale.set(s, s * b * 1.25, s); l.rotation.z = 0.2 * Math.sin(t * 7 + u.o);
    }
    if (this.piccione.visible) { const a = this.battito ? Math.sin(t * 21) * 0.85 : -0.15; this.piccione.ali[0].rotation.z = -a; this.piccione.ali[1].rotation.z = a; }
    if (this.piume.visible) {
      let vive = 0; this.volo.forEach((f, i) => { f.eta += dt; f.v.multiplyScalar(Math.exp(-dt * 2.6)); f.v.y -= 0.55 * dt; f.p.addScaledVector(f.v, dt); f.p.x += Math.sin(t * 4 + f.a) * 0.15 * dt; const k = Math.max(0, 1 - f.eta / 2.6); if (k) vive++; this.piume.setMatrixAt(i, M.compose(f.p, Q.setFromAxisAngle(f.r, f.a + t * 3), SC.setScalar(Math.min(1, k * 3)))); });
      this.piume.instanceMatrix.needsUpdate = true; if (!vive) this.piume.visible = false;
    }
    if (this.saetta.visible) { this.lampo -= dt; this.saetta.visible = this.lampo > 0; this.saetta.scale.setScalar(1); }
    this.telo.visible = this.sporco.a > 0.01 && this.sporco.k > 0; this.telo.material.uniforms.uK.value = this.sporco.k; this.telo.material.uniforms.uA.value = this.sporco.a;
  }
  cornice(forza, pos, quat) { this.ansia.visible = forza > 0.01; if (!this.ansia.visible) return; this.ansia.material.uniforms.uF.value = forza; this.ansia.quaternion.copy(quat); this.ansia.position.copy(v.set(0, 0, -1).applyQuaternion(quat)).add(pos); }
  // il telo resta incollato allo sguardo
  davanti(pos, quat, largo, alto, lontano = 0.5) { this.telo.quaternion.copy(quat); this.telo.position.copy(v.set(0, 0, -lontano).applyQuaternion(quat)).add(pos); this.telo.scale.set(largo, alto, 1); }
}
