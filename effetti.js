// Gli effetti 3D dei dispetti: fiamme, piccione, piume, fulmine e popò. Identici nel visore e in TV.
import * as THREE from "./three.min.js";
const luce = (c, e = 0.35) => new THREE.MeshLambertMaterial({ color: c, emissive: new THREE.Color(c).multiplyScalar(e) });
const ALTO = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), SC = new THREE.Vector3();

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

const PIUME = 24, STORMO = 3, RAMI = 150;
// "pew!" fatto con la bocca: una vocale che scivola da "i" a "u" con una "p" davanti
export function pew(audio, uscita, vol = 0.5) {
  if (audio?.state !== "running") return; const t = audio.currentTime, alto = 0.9 + Math.random() * 0.25, o = audio.createOscillator(), g = audio.createGain(), somma = audio.createGain();
  o.type = "sawtooth"; o.frequency.setValueAtTime(640 * alto, t); o.frequency.exponentialRampToValueAtTime(820 * alto, t + 0.035); o.frequency.exponentialRampToValueAtTime(210 * alto, t + 0.3);
  for (const [f0, f1, q, v] of [[420, 330, 5, 1], [2700, 750, 7, 0.9], [3400, 2300, 9, 0.35]]) { const f = audio.createBiquadFilter(), k = audio.createGain(); f.type = "bandpass"; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + 0.2); k.gain.value = v; o.connect(f).connect(k).connect(somma); }
  g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol * 2.2, t + 0.018); g.gain.setValueAtTime(vol * 2.2, t + 0.1); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34); somma.connect(g).connect(uscita); o.start(t); o.stop(t + 0.36);
  soffio(audio, uscita, 0.03, vol * 0.8, 1400, 700);
}
export function soffio(audio, uscita, dura, vol, f0, f1, quando = 0, tipo = "bandpass") {
  if (audio?.state !== "running") return; const t = audio.currentTime + quando, b = audio.createBuffer(1, Math.ceil(audio.sampleRate * dura), audio.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(); n.buffer = b; f.type = tipo; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dura); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dura); n.connect(f).connect(g).connect(uscita); n.start(t);
}
// la saetta: scricchiolio secco, schianto e brontolio che rotola via
export function tuono(audio, uscita, vol = 0.8) {
  for (let i = 0; i < 10; i++) soffio(audio, uscita, 0.02 + Math.random() * 0.03, vol * 0.7, 5000, 2500, i * 0.013 + Math.random() * 0.02, "highpass");
  soffio(audio, uscita, 0.45, vol * 1.3, 2600, 160, 0.13); soffio(audio, uscita, 0.7, vol * 1.6, 420, 60, 0.15, "lowpass");
  for (const [q, d, v] of [[0.5, 0.9, 1], [1, 0.8, 0.75], [1.5, 1.1, 0.6], [2.2, 1.3, 0.35]]) soffio(audio, uscita, d, vol * v, 190, 45, q, "lowpass");
}
export const thwip = (audio, uscita, vol = 0.6) => { soffio(audio, uscita, 0.09, vol, 900, 5200); soffio(audio, uscita, 0.2, vol * 0.6, 5200, 1800, 0.08); };
export const passetti = (audio, uscita, vol = 0.4) => { for (let i = 0; i < 12; i++) soffio(audio, uscita, 0.035, vol * (1 - i / 14), i % 2 ? 900 : 650, 300, 0.75 + i * 0.09); };

// gambe da omino stilizzato
function creaGambe() {
  const g = new THREE.Group(), m = luce("#0b0810", 0), orlo = new THREE.MeshBasicMaterial({ color: "#cfc3ea", side: THREE.BackSide }), osso = new THREE.CapsuleGeometry(0.017, 1, 4, 12).translate(0, -0.5, 0), ossoO = new THREE.CapsuleGeometry(0.0205, 1, 4, 12).translate(0, -0.5, 0), piedeO = new THREE.CapsuleGeometry(0.0255, 0.1, 4, 12).rotateX(Math.PI / 2).translate(0, 0, 0.045); g.zampe = [-1, 1].map((s) => {
    const anca = new THREE.Group(), coscia = new THREE.Mesh(osso, m), ginocchio = new THREE.Group(), stinco = new THREE.Mesh(osso, m), piede = new THREE.Mesh(new THREE.CapsuleGeometry(0.021, 0.1, 3, 8).rotateX(Math.PI / 2).translate(0, 0, 0.045), m);
    for (const [x, o] of [[coscia, ossoO], [stinco, ossoO], [piede, piedeO]]) x.add(new THREE.Mesh(o, orlo)); // nere, con un filo chiaro attorno: sullo sfondo scuro altrimenti non si vedrebbero
    anca.add(coscia, ginocchio); ginocchio.add(stinco, piede); g.add(anca); return { s, anca, coscia, ginocchio, stinco, piede }; });
  g.visible = false; return g;
}
// ragnatela: raggi e anelli, disegnata nel piano XY con raggio 1
function creaTela() {
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.92, fog: false }), R = 10, asta = (a, b, r) => { const d = b.clone().sub(a), x = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 5), m); x.position.copy(a).addScaledVector(d, 0.5); x.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); g.add(x); }, pt = (i, k) => new THREE.Vector3(Math.cos(i / R * 6.2832) * k, Math.sin(i / R * 6.2832) * k, 0);
  for (let i = 0; i < R; i++) { asta(pt(i, 0.001), pt(i, 1), 0.011); for (const k of [0.3, 0.56, 0.84]) asta(pt(i, k), pt(i + 1, k), 0.008); } g.visible = false; return g;
}
export class Effetti {
  constructor(scena, gruppo) {
    this.scena = scena; this.t = 0;
    // fiamme, attaccate al disegno
    this.fuoco = new THREE.Group(); this.fuoco.visible = false; gruppo.add(this.fuoco); this.lingue = []; this.forza = 0; this.dritto = new THREE.Quaternion();
    const goccia = new THREE.LatheGeometry(Array.from({ length: 15 }, (_, i) => { const k = i / 14; return new THREE.Vector2(0.95 * Math.sin(Math.PI * k ** 0.62) * (1 - k * 0.45), 1.9 * k); }), 14);
    const colori = ["#ff5a1f", "#ff8c1f", "#ffd23f"].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, fog: false, depthWrite: false }));
    for (let f = 0; f < 3; f++) for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(goccia, colori[i % 3]); m.userData = { f, a: i / 6 * 6.28 + f, r: i % 3 === 2 ? 0.15 : 0.6, g: i % 3 === 2 ? 0.6 : 1, o: Math.random() * 9 }; m.renderOrder = 2 + i % 3; m.visible = false; this.fuoco.add(m); this.lingue.push(m); }
    this.centri = [];
    // piccioni e piume
    this.piccioni = Array.from({ length: STORMO }, () => { const p = creaPiccione(); p.battito = 1; p.sfasa = Math.random() * 6; scena.add(p); return p; });
    this.traccia = new THREE.Group(); for (let i = 0; i < 14; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 5), new THREE.MeshBasicMaterial({ color: "#fff1dc", fog: false, transparent: true, opacity: 0.9 })); this.traccia.add(b); } this.traccia.visible = false; scena.add(this.traccia);
    // gambe e ragnatela
    this.gambe = creaGambe(); scena.add(this.gambe); this.tela = creaTela(); scena.add(this.tela); this.filo = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 1, 6).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: "#ffffff", fog: false })); this.filo.visible = false; scena.add(this.filo);
    this.mirino = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.008, 6, 40), new THREE.MeshBasicMaterial({ color: "#ffd23f", fog: false })); this.mirino.visible = false; scena.add(this.mirino);
    this.piume = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.022, 0.075), new THREE.MeshLambertMaterial({ color: "#c3cce0", emissive: "#5b657f", side: THREE.DoubleSide }), PIUME * STORMO); this.piume.visible = false; this.piume.frustumCulled = false; this.volo = Array(PIUME * STORMO).fill(null); this.giroPiume = 0; scena.add(this.piume);
    // fulmine
    // un cuore bianco, un alone azzurro, rami laterali e scintille dove cade
    this.saetta = [[0.0065, "#ffffff", 1], [0.024, "#8fb8ff", 0.3]].map(([r, c, o]) => { const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(r, r, 1, 6).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, fog: false, depthWrite: o === 1 }), RAMI); m.visible = false; m.frustumCulled = false; scena.add(m); return m; });
    this.scintille = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0055, 5, 4), new THREE.MeshBasicMaterial({ color: "#fff3b0", fog: false }), 36); this.scintille.visible = false; this.scintille.frustumCulled = false; scena.add(this.scintille); this.faville = []; this.lampo = 0;
    // la popò: un telo davanti agli occhi che cola dall'alto
    this.sporco = { k: 0, a: 0 };
    this.telo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uK: { value: 0 }, uA: { value: 0 } },
      vertexShader: "varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 vU; uniform float uK; uniform float uA;
        float h(float n){ return fract(sin(n * 127.1) * 43758.5453); }
        float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h(i), h(i + 1.0), f); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = h(i.x + i.y * 57.0), b = h(i.x + 1.0 + i.y * 57.0), c = h(i.x + (i.y + 1.0) * 57.0), d = h(i.x + 1.0 + (i.y + 1.0) * 57.0); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
        void main(){
          // liquame: un velo acquoso che scende in fretta, con rivoli stretti che corrono avanti e grumi trascinati
          float giu = 1.0 - vU.y, x = vU.x + 0.005 * sin(vU.y * 9.0 + vU.x * 31.0) + 0.0015 * sin(vU.y * 37.0 + vU.x * 60.0);
          float col = x * 26.0, id = floor(col), cx = fract(col) - 0.5 + 0.3 * (h(id + 3.0) - 0.5), corsa = h(id + 11.0), largo = 0.18 + 0.2 * h(id + 29.0);
          float testa = uK * (0.75 + 0.75 * corsa) * 1.15, d = testa - giu; // rivolo: più grosso nella goccia in fondo
          float goccia = 0.75 + 0.75 * smoothstep(0.09, 0.0, d), riv = 1.0 - smoothstep(0.45, 1.0, length(vec2(cx, min(d, 0.0) * 13.0)) / (largo * goccia));
          float velo = uK * 0.98 - 0.30 * n1(vU.x * 7.0) - 0.10 * n1(vU.x * 23.0 + 4.0) - giu;
          float scia = vU.y * 3.0 + uK * 2.4, flusso = n2(vec2(x * 34.0, scia)), grumi = n2(vec2(x * 60.0 + 7.0, scia * 7.0)), m = n2(vU * vec2(5.0, 2.2) + vec2(0.0, uK * 0.6));
          float sp = max(smoothstep(0.0, 0.022, velo) * (0.5 + 0.5 * flusso * flusso + 0.25 * smoothstep(0.05, 0.0, velo)), riv * (0.72 + 0.28 * flusso)); // spessore del liquido
          if (sp < 0.02) discard;
          float q = 0.5 - uA, bordo = 0.5 + 0.30 * q + 2.9 * q * q * q, resta = smoothstep(bordo - 0.03, bordo + 0.03, 0.35 * m + 0.65 * n2(vU * vec2(11.0, 7.0) + 13.0)); // macchie sparse: restano anche al centro della vista
          vec3 c = mix(vec3(0.50, 0.47, 0.24), vec3(0.80, 0.79, 0.62), smoothstep(0.35, 0.8, flusso)); c = mix(c, vec3(0.25, 0.25, 0.11), smoothstep(0.72, 0.86, grumi) * 0.85); c = mix(c, vec3(0.90, 0.89, 0.80), smoothstep(0.62, 0.8, n2(vec2(x * 11.0 + 20.0, scia * 1.3))) * 0.6);
          // riflessi da bagnato: dove lo spessore cambia pendenza
          vec2 pend = vec2(dFdx(sp), dFdy(sp)) / max(length(fwidth(vU)), 1e-5) * 0.02; vec3 nn = normalize(vec3(-pend, 1.0));
          c *= 0.72 + 0.4 * nn.y + 0.28 * nn.z; c += vec3(1.0, 1.0, 0.92) * pow(max(0.0, dot(nn, normalize(vec3(-0.35, 0.6, 0.72)))), 26.0) * 0.55;
          gl_FragColor = vec4(c, resta * clamp(0.72 + 0.5 * sp, 0.0, 0.985) * smoothstep(0.02, 0.14, sp));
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
    this.piume.visible = true; const da = this.giroPiume * PIUME; this.giroPiume = (this.giroPiume + 1) % STORMO;
    for (let i = 0; i < PIUME; i++) this.volo[da + i] = { p: p.clone(), v: new THREE.Vector3().randomDirection().multiplyScalar(0.7 + Math.random() * 1.3), r: new THREE.Vector3().randomDirection(), a: Math.random() * 6, eta: 0 };
  }
  // puntini dall'indice in avanti: fanno vedere dove si sta mirando
  mira(da, dir, lunga, preso) { this.traccia.visible = !!da; if (da) this.traccia.children.forEach((b, i) => { b.position.copy(da).addScaledVector(dir, 0.12 + (lunga - 0.12) * i / 13); b.scale.setScalar(0.8 + i * 0.22); b.material.color.set(preso ? "#ffd23f" : "#fff1dc"); }); }
  forgia() { // forma della saetta: spezzata che si divide sempre più fine, con qualche ramo
    const pezzi = [], spezza = (a, b, amp, n, ramo) => {
      if (!n) { pezzi.push([a, b, ramo]); return; } const m = a.clone().lerp(b, 0.42 + Math.random() * 0.16), l = a.distanceTo(b); m.x += (Math.random() - 0.5) * amp * l; m.z += (Math.random() - 0.5) * amp * l; m.y += (Math.random() - 0.5) * amp * l * 0.3;
      spezza(a, m, amp, n - 1, ramo); spezza(m, b, amp, n - 1, ramo); if (!ramo && n > 1 && n < 5 && Math.random() < 0.5) { const e = m.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, -0.25 - Math.random() * 0.8, (Math.random() - 0.5) * 1.5).multiplyScalar(0.35 + n * 0.16)); spezza(m, e, 0.5, 3, 1); }
    };
    spezza(new THREE.Vector3(this.cade.x + (Math.random() - 0.5) * 0.9, 5, this.cade.z + (Math.random() - 0.5) * 0.9), this.cade.clone(), 0.42, 5, 0);
    for (const s of this.saetta) { s.count = Math.min(RAMI, pezzi.length); for (let i = 0; i < s.count; i++) { const [a, b, ramo] = pezzi[i], d = b.clone().sub(a), l = d.length(); s.setMatrixAt(i, M.compose(a, Q.setFromUnitVectors(ALTO, d.normalize()), SC.set(ramo ? 0.5 : 1, l * 1.03, ramo ? 0.5 : 1))); } s.instanceMatrix.needsUpdate = true; }
  }
  colpisci(a) { // tre scariche in poco più di mezzo secondo, ogni volta con una forma diversa
    this.cade = a.clone(); this.lampo = 0.75; this.scarica = 3; this.forgia(); this.faville = Array.from({ length: 36 }, () => ({ p: a.clone(), v: new THREE.Vector3().randomDirection().multiplyScalar(0.6 + Math.random() * 1.8) })); for (const f of this.faville) f.v.y = Math.abs(f.v.y); this.scintille.visible = true;
  }
  // il disegno corre: (x, z) dove sta, h altezza delle anche, l larghezza, y direzione, f fase della corsa, k quanto sono uscite le gambe
  corri(d) {
    const g = this.gambe; g.visible = !!d; if (!d) return; g.position.set(d.x, d.h, d.z); g.rotation.y = d.y; const L = Math.max(0.12, d.h / 2) * d.k;
    for (const z of g.zampe) { const a = d.f + (z.s > 0 ? Math.PI : 0), su = Math.sin(a) * 0.75 * d.k, gin = Math.max(0, Math.cos(a)) * 1.25 * d.k + 0.12; z.anca.position.x = z.s * d.l; z.anca.rotation.set(-su, 0, z.s * (0.16 + 0.12 * Math.max(0, Math.cos(a))) * d.k); z.ginocchio.rotation.z = -z.s * 0.3 * d.k; z.coscia.scale.set(1, L, 1); z.ginocchio.position.y = -L; z.ginocchio.rotation.x = gin; z.stinco.scale.set(1, L, 1); z.piede.position.y = -L; z.piede.scale.setScalar(Math.min(1, d.k * 1.2)); }
  }
  // ragnatela da "da" verso "a"; k: quanto è arrivata, r: raggio della rete
  tessi(da, a, k, r) {
    this.filo.visible = this.tela.visible = !!da; if (!da) return; v.copy(a).sub(da); const l = v.length(); this.filo.position.copy(da); this.filo.quaternion.setFromUnitVectors(ALTO, v.normalize()); this.filo.scale.set(1, Math.max(0.01, l * k), 1);
    this.tela.position.copy(da).addScaledVector(v, l * k); this.tela.lookAt(da); this.tela.scale.setScalar(Math.max(0.03, r * (0.12 + 0.88 * Math.max(0, (k - 0.55) / 0.45))));
  }
  pulisci() { this.spegni(); for (const p of this.piccioni) p.visible = false; this.mirino.visible = this.traccia.visible = false; this.corri(null); this.tessi(null); this.sporco.k = this.sporco.a = 0; }
  aggiorna(dt) {
    this.t += dt; const t = this.t;
    if (this.fuoco.visible) for (const l of this.lingue) {
      const u = l.userData, c = this.centri[u.f]; if (!c) continue; const s = (0.022 + 0.045 * this.forza) * u.g, b = 1 + 0.28 * Math.sin(t * 11 + u.o) + 0.14 * Math.sin(t * 23 + u.o * 3);
      const dritto = this.dritto.copy(this.fuoco.parent.quaternion).invert(); l.position.set(Math.cos(u.a + t * 0.8) * u.r * s, -s * 0.5, Math.sin(u.a + t * 0.8) * u.r * s).applyQuaternion(dritto).add(c); l.scale.set(s, s * b * 1.25, s); l.rotation.set(0, 0, 0.2 * Math.sin(t * 7 + u.o)); l.quaternion.premultiply(dritto); // verso l'alto anche se il disegno è inclinato
    }
    for (const p of this.piccioni) if (p.visible) { const a = p.battito ? Math.sin(t * 21 + p.sfasa) * 0.85 : -0.15; p.ali[0].rotation.z = -a; p.ali[1].rotation.z = a; }
    if (this.piume.visible) {
      let vive = 0; this.volo.forEach((f, i) => { if (!f) { this.piume.setMatrixAt(i, M.makeScale(0, 0, 0)); return; } f.eta += dt; f.v.multiplyScalar(Math.exp(-dt * 2.6)); f.v.y -= 0.55 * dt; f.p.addScaledVector(f.v, dt); f.p.x += Math.sin(t * 4 + f.a) * 0.15 * dt; const k = Math.max(0, 1 - f.eta / 2.6); if (k) vive++; else this.volo[i] = null; this.piume.setMatrixAt(i, M.compose(f.p, Q.setFromAxisAngle(f.r, f.a + t * 3), SC.setScalar(Math.min(1, k * 3)))); });
      this.piume.instanceMatrix.needsUpdate = true; if (!vive) this.piume.visible = false;
    }
    if (this.lampo > 0) { this.lampo -= dt; const f = Math.floor(this.lampo / 0.25); if (f < this.scarica - 1 && this.lampo > 0) { this.scarica = f + 1; this.forgia(); } const q = (this.lampo % 0.25) / 0.25; for (const s of this.saetta) s.visible = this.lampo > 0 && q > 0.3; } else for (const s of this.saetta) s.visible = false;
    if (this.scintille.visible) { let vive = 0; this.faville.forEach((f, i) => { f.v.y -= 5 * dt; f.p.addScaledVector(f.v, dt); f.eta = (f.eta || 0) + dt; const k = Math.max(0, 1 - f.eta / 0.9); if (k) vive++; this.scintille.setMatrixAt(i, M.compose(f.p, Q.identity(), SC.setScalar(k))); }); this.scintille.instanceMatrix.needsUpdate = true; if (!vive) this.scintille.visible = false; }
    this.telo.visible = this.sporco.a > 0.01 && this.sporco.k > 0; this.telo.material.uniforms.uK.value = this.sporco.k; this.telo.material.uniforms.uA.value = this.sporco.a;
  }
  cornice(forza, pos, quat) { this.ansia.visible = forza > 0.01; if (!this.ansia.visible) return; this.ansia.material.uniforms.uF.value = forza; this.ansia.quaternion.copy(quat); this.ansia.position.copy(v.set(0, 0, -1).applyQuaternion(quat)).add(pos); }
  // il telo resta incollato allo sguardo
  davanti(pos, quat, largo, alto, lontano = 0.5) { this.telo.quaternion.copy(quat); this.telo.position.copy(v.set(0, 0, -lontano).applyQuaternion(quat)).add(pos); this.telo.scale.set(largo, alto, 1); }
}
