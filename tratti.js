// I tratti disegnati nell'aria: pennellate 3D ricostruite dai punti. Usato sia dal visore sia dalla TV.
import * as THREE from "./three.min.js";

const CAL = 5, PASSO = 0.005, MAX_TAGLI = 5;
export const MAX_PUNTI = 300;
const materiali = new Map();
// le setole: striature lungo il tratto, calcolate dalla scheda grafica. Nel "colore" dei vertici viaggiano la posizione attorno al tratto e la distanza dall'inizio
const setoloso = (s) => {
  s.fragmentShader = `float hS(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float setola(float a, float x, float n){ a *= n; float i = floor(a), f = fract(a), j = floor(x), g = fract(x); f = f * f * (3.0 - 2.0 * f); g = g * g * (3.0 - 2.0 * g); float i1 = mod(i + 1.0, n); i = mod(i, n);
      return mix(mix(hS(vec2(i, j)), hS(vec2(i1, j)), f), mix(hS(vec2(i, j + 1.0)), hS(vec2(i1, j + 1.0)), f), g); }
    ` + s.fragmentShader.replace("#include <color_fragment>", `float giroS = atan(vColor.y, vColor.x) / 6.2831853 + 0.5, finezza = length(vec2(length(dFdx(vColor.xy)), length(dFdy(vColor.xy)))) / 6.2831853;
      float grosse = setola(giroS, vColor.z * 9.0, 15.0) - 0.5, fini = setola(giroS, vColor.z * 16.0 + 7.0, 37.0) - 0.5;
      float tonoS = 0.95 + 0.62 * grosse * (1.0 - smoothstep(0.25, 0.7, finezza * 15.0)) + 0.5 * fini * (1.0 - smoothstep(0.25, 0.7, finezza * 37.0)); diffuseColor.rgb *= tonoS;`)
    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= tonoS;")
    // solo i colori quasi neri prendono un bordo chiaro, altrimenti sparirebbero sullo sfondo scuro
    .replace("#include <opaque_fragment>", "float buioS = 1.0 - smoothstep(0.004, 0.03, max(diffuse.r, max(diffuse.g, diffuse.b))); outgoingLight += buioS * vec3(0.50, 0.42, 0.72) * pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.2);\n#include <opaque_fragment>");
};
const materiale = (c) => {
  if (!materiali.has(c)) { const m = new THREE.MeshLambertMaterial({ color: c, emissive: new THREE.Color(c).multiplyScalar(0.36), vertexColors: true }); m.onBeforeCompile = setoloso; m.customProgramCacheKey = () => "setole"; materiali.set(c, m); }
  return materiali.get(c);
};
const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3(), D = new THREE.Vector3(), V = new THREE.Vector3();
const X = new THREE.Vector3();
// valori casuali ma sempre uguali, così visore e TV disegnano le stesse setole
const caso = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const onda = (n, x) => { const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f); return caso(n * 31 + i) * (1 - k) + caso(n * 31 + i + 1) * k; };
const dolce = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

export class Tratto {
  constructor({ id, g, c, w, k = 0, v = 0, o = 0 }) {
    Object.assign(this, { id, g, c, w, punti: [], sporco: false, lati: w > 0.012 ? 18 : w > 0.006 ? 14 : 8, posti: 0 });
    this.morbidi = []; this.arco = [0]; this.ritmo = [v]; this.inizio = o; // punti ammorbiditi, distanza dall'inizio, velocità della mano
    this.segue = !!(k & 1); this.prosegue = !!(k & 2); // continua un tratto precedente, è continuato da uno successivo: lì niente punta
    // i pezzi di curva già definitivi non vengono più ricalcolati
    this.fermo = { i: 0, k: 0, n: new THREE.Vector3() }; this.rilievo = new Float32Array(this.lati);
    this.geo = new THREE.BufferGeometry(); this.allarga(160);
    this.mesh = new THREE.Mesh(this.geo, materiale(c)); this.mesh.frustumCulled = false;
  }
  allarga(anelli) {
    const L = this.lati, pos = new Float32Array(anelli * L * 3), nor = new Float32Array(anelli * L * 3), col = new Float32Array(anelli * L * 3), ind = new Uint16Array((anelli - 1) * L * 6);
    if (this.posti) { pos.set(this.pos); nor.set(this.nor); col.set(this.col); this.geo.dispose(); }
    for (let a = 0, k = 0; a < anelli - 1; a++) for (let l = 0; l < L; l++) {
      const p = a * L + l, s = a * L + (l + 1) % L;
      ind[k++] = p; ind[k++] = s; ind[k++] = p + L; ind[k++] = s; ind[k++] = s + L; ind[k++] = p + L;
    }
    this.pos = pos; this.nor = nor; this.col = col; this.posti = anelli;
    this.geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); this.geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); this.geo.setAttribute("color", new THREE.BufferAttribute(col, 3)); this.geo.setIndex(new THREE.BufferAttribute(ind, 1));
  }
  aggiungi(x, y, z) { if (this.punti.length < MAX_PUNTI) { this.punti.push(new THREE.Vector3(x, y, z)); this.sporco = true; } }
  // grossezza del pennello a distanza s dall'inizio: parte e finisce sottile, si assottiglia quando la mano corre
  grossezza(s, ritmo) {
    const w = this.w, tot = this.lungo, corto = Math.min(1, tot / (w * 5)), da = this.segue ? 1 : dolce(s / Math.min(w * 4, tot * 0.5 + 1e-6)), a = this.prosegue ? 1 : Math.min(1, (tot - s) / Math.min(this.coda, tot * 0.5 + 1e-6));
    return w * (1 - corto * 0.5 * (1 - da)) * (1 - corto * 0.8 * (1 - Math.sqrt(Math.max(0, a)))) * (1.14 - 0.42 * dolce((ritmo - 0.006) / 0.028));
  }
  anello(k, centro, raggio, avanti, spinta, s) {
    // spinta: quanto la normale guarda lungo il tratto (serve per le punte tonde)
    const L = this.lati, R = this.rilievo, largo = Math.sqrt(Math.max(0, 1 - spinta * spinta)); P.copy(centro).addScaledVector(T, avanti);
    const fine = this.prosegue ? 0 : dolce(1 - (this.lungo - s) / this.coda) * Math.min(1, this.lungo / (this.w * 8)), forza = L < 10 ? 0.12 : 0.2;
    for (let l = 0; l < L; l++) R[l] = 1 - forza * (0.65 * caso(l + 3) + 0.35 * onda(l, (s + this.inizio) * 14)) - fine * 0.22 * caso(l + 40);
    for (let l = 0; l < L; l++) {
      const a = l / L * Math.PI * 2, i = (k * L + l) * 3, ca = Math.cos(a), sa = Math.sin(a), r = raggio * R[l], piega = -(R[(l + 1) % L] - R[(l + L - 1) % L]) * L / (4 * Math.PI) * 0.8;
      const sfrangia = fine * this.w * 1.6 * (caso(l + 80) - 0.35); // in fondo le setole non finiscono tutte insieme
      D.copy(N).multiplyScalar(ca).addScaledVector(B, sa);
      this.pos[i] = P.x + D.x * r + T.x * sfrangia; this.pos[i + 1] = P.y + D.y * r + T.y * sfrangia; this.pos[i + 2] = P.z + D.z * r + T.z * sfrangia;
      D.addScaledVector(N, -sa * piega).addScaledVector(B, ca * piega).normalize();
      this.nor[i] = D.x * largo + T.x * spinta; this.nor[i + 1] = D.y * largo + T.y * spinta; this.nor[i + 2] = D.z * largo + T.z * spinta;
      this.col[i] = ca; this.col[i + 1] = sa; this.col[i + 2] = s + this.inizio;
    }
  }
  // gira la sezione del tubo quel tanto che basta per seguire la direzione T
  orienta() {
    N.addScaledVector(T, -N.dot(T));
    if (N.lengthSq() < 1e-4) { N.set(Math.abs(T.y) < 0.9 ? 0 : 1, Math.abs(T.y) < 0.9 ? 1 : 0, 0); N.addScaledVector(T, -N.dot(T)); }
    N.normalize(); B.crossVectors(T, N);
  }
  // direzione della curva nel punto i; tiene conto delle distanze irregolari tra i punti, altrimenti si formano gradini
  tangente(i, v) {
    const p = this.morbidi, n = this.punti.length; if (n < 2) return v.set(0, 0, 1);
    if (!i || i === n - 1) return v.copy(p[i ? i : 1]).sub(p[i ? i - 1 : 0]).normalize();
    const h1 = p[i].distanceTo(p[i - 1]) || 1e-6, h2 = p[i + 1].distanceTo(p[i]) || 1e-6, a = h2 / h1 / (h1 + h2), b = h1 / h2 / (h1 + h2);
    return v.copy(p[i]).multiplyScalar(a - b).addScaledVector(p[i - 1], -a).addScaledVector(p[i + 1], b);
  }
  // media pesata con i vicini: toglie il tremolio della mano. Le due estremità restano dove sono
  ammorbidisci(da) {
    const p = this.punti, q = this.morbidi, n = p.length;
    for (let i = da; i < n; i++) {
      const v = q[i] ??= new THREE.Vector3(), m = Math.min(i, n - 1 - i, 2);
      if (!m) v.copy(p[i]); else if (m === 1) v.copy(p[i]).multiplyScalar(0.5).addScaledVector(p[i - 1], 0.25).addScaledVector(p[i + 1], 0.25);
      else v.copy(p[i]).multiplyScalar(0.375).addScaledVector(p[i - 1], 0.25).addScaledVector(p[i + 1], 0.25).addScaledVector(p[i - 2], 0.0625).addScaledVector(p[i + 2], 0.0625);
      if (i) { const h = v.distanceTo(q[i - 1]); this.arco[i] = this.arco[i - 1] + h; this.ritmo[i] = i === 1 && !this.segue ? h : this.ritmo[i - 1] * 0.82 + h * 0.18; }
    }
    this.lungo = this.arco[n - 1];
  }
  aggiorna() {
    if (!this.sporco) return; this.sporco = false;
    const n = this.punti.length, F = this.fermo; if (!n) return; this.coda = this.w * 8;
    this.ammorbidisci(F.i ? F.i + 1 : 0); const p = this.morbidi, A = this.arco, H = this.ritmo;
    let k = F.k; const daAnello = k; N.copy(F.n);
    const serve = k + (n - F.i) * MAX_TAGLI + CAL * 2; if (serve > this.posti) this.allarga(Math.max(serve, Math.min(this.posti * 2, MAX_PUNTI * MAX_TAGLI + CAL * 2)));
    const direzione = (i) => { this.tangente(i, T); if (T.lengthSq() < 1e-12) T.set(0, 0, 1); T.normalize(); this.orienta(); };
    if (!k) { direzione(0); const r = this.grossezza(0, H[0]); for (let c = 0; c < CAL; c++) { const a = c / (CAL - 1) * Math.PI / 2; this.anello(k++, p[0], r * Math.sin(a), -r * Math.cos(a), -Math.cos(a), 0); } }
    else direzione(F.i);
    for (let i = F.i; i < n - 1; i++) {
      // curva di Hermite tra due punti, senza spigoli
      const da = p[i], a = p[i + 1], h = da.distanceTo(a), tagli = Math.min(MAX_TAGLI, Math.max(1, Math.ceil(h / PASSO))), m0 = this.tangente(i, Q).multiplyScalar(h), m1 = this.tangente(i + 1, V).multiplyScalar(h);
      for (let s = 1; s <= tagli; s++) {
        const t = s / tagli, t2 = t * t, t3 = t2 * t;
        X.copy(da).multiplyScalar(2 * t3 - 3 * t2 + 1).addScaledVector(m0, t3 - 2 * t2 + t).addScaledVector(a, 3 * t2 - 2 * t3).addScaledVector(m1, t3 - t2);
        const vx = T.x, vy = T.y, vz = T.z;
        T.copy(da).multiplyScalar(6 * t2 - 6 * t).addScaledVector(m0, 3 * t2 - 4 * t + 1).addScaledVector(a, 6 * t - 6 * t2).addScaledVector(m1, 3 * t2 - 2 * t);
        if (T.lengthSq() < 1e-12) T.set(vx, vy, vz); T.normalize(); this.orienta(); const q = A[i] + h * t; this.anello(k++, X, this.grossezza(q, H[i] + (H[i + 1] - H[i]) * t), 0, 0, q);
      }
      // definitivo solo se né i punti vicini né la punta finale possono più cambiarlo
      if (F.i === i && i + 4 < n && this.lungo - A[i + 1] > this.w * 9) { F.i = i + 1; F.k = k; F.n.copy(N); }
    }
    const r = this.grossezza(this.lungo, H[n - 1]); for (let c = CAL - 1; c >= 0; c--) { const a = c / (CAL - 1) * Math.PI / 2; this.anello(k++, p[n - 1], r * Math.sin(a), r * Math.cos(a), Math.cos(a), this.lungo); }
    this.geo.setDrawRange(0, (k - 1) * this.lati * 6);
    for (const x of [this.geo.attributes.position, this.geo.attributes.normal, this.geo.attributes.color]) { x.addUpdateRange(daAnello * this.lati * 3, (k - daAnello) * this.lati * 3); x.needsUpdate = true; }
  }
  // t prosegue questo tratto (cambio di colore o tratto molto lungo): nel punto di unione niente punte sottili
  unisci(t) { if (!this.punti.length || !t.punti.length || this.punti.at(-1).distanceToSquared(t.punti[0]) > 1e-7) return; this.aggiorna(); this.prosegue = t.segue = true; t.ritmo[0] = this.ritmo[this.punti.length - 1]; this.sporco = t.sporco = true; }
  vicino(v, dist) { const d = (dist + this.w) ** 2; return this.punti.some((p) => p.distanceToSquared(v) < d); }
  dati() { return { t: "s", id: this.id, g: this.g, c: this.c, w: this.w, k: (this.segue ? 1 : 0) | (this.prosegue ? 2 : 0), v: Math.round(this.ritmo[0] * 1e4) / 1e4, o: Math.round(this.inizio * 1e3) / 1e3, p: this.punti.flatMap((p) => mm(p)) }; }
}
// coordinate in decimi di millimetro, per spedirle leggere
export const mm = (p) => [Math.round(p.x * 1e4), Math.round(p.y * 1e4), Math.round(p.z * 1e4)];

const SU = new THREE.Vector3(0, 1, 0), GIU = { value: new THREE.Vector3(0, -1, 0) }, Q1 = new THREE.Quaternion(); // GIU: dov'è il basso della stanza visto dal disegno, che può essere inclinato
// il colore che si scioglie: lo fa la scheda grafica, spostando in basso i punti dei tratti
const TEMPO = { value: 0 }, sciolti = new Map();
function sciolto(c, w) {
  const k = c + w; if (sciolti.has(k)) return sciolti.get(k);
  const m = new THREE.MeshLambertMaterial({ color: c, emissive: new THREE.Color(c).multiplyScalar(0.3), transparent: true }), W = { value: w };
  m.onBeforeCompile = (s) => {
    s.uniforms.uT = TEMPO; s.uniforms.uW = W; s.uniforms.uG = GIU;
    s.vertexShader = "uniform float uT; uniform float uW; uniform vec3 uG;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      float onda = 0.5 + 0.25 * sin(position.x * 41.0 + position.z * 17.0) + 0.25 * sin(position.x * 93.0 - position.z * 57.0);
      transformed -= normal * uW * smoothstep(0.35, 1.0, uT) * 0.9;
      transformed += uG * uT * uT * (0.12 + 0.55 * onda * onda);
      transformed.x += sin(position.y * 30.0 + uT * 6.0) * 0.012 * uT;`);
    s.fragmentShader = "uniform float uT;\n" + s.fragmentShader.replace("#include <opaque_fragment>", "diffuseColor.a *= 1.0 - smoothstep(0.55, 1.0, uT);\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "sciolto"; sciolti.set(k, m); return m;
}
const GOCCE = 90;
const tondo = () => { const c = document.createElement("canvas"); c.width = c.height = 32; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.beginPath(); x.arc(16, 16, 14, 0, 7); x.fill(); return new THREE.CanvasTexture(c); };

export class Disegno {
  constructor(scena) { this.gruppo = new THREE.Group(); scena.add(this.gruppo); this.tratti = new Map(); this.schegge = []; this.colate = []; this.eta = 0;
    // un granello invisibile tiene pronto l'effetto, così la prima volta non scatta
    const seme = new THREE.Mesh(new THREE.TetrahedronGeometry(0.0005), sciolto("#ffffff", 0)); seme.position.y = -0.5; seme.frustumCulled = false; scena.add(seme);
    this.acqua = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(GOCCE * 3), 3)), new THREE.PointsMaterial({ color: "#8fdcff", map: tondo(), depthWrite: false, size: 0.045, transparent: true, opacity: 0.85 }));
    this.acqua.frustumCulled = false; this.acqua.visible = false; this.gocce = []; scena.add(this.acqua);
  }
  // acqua gettata da un punto della stanza: gli schizzi volano sul disegno, che si scioglie in circa un secondo
  sciogli(da) {
    this.finisciColata(); const box = this.ingombro(new THREE.Box3()), c = box.getCenter(new THREE.Vector3()), g = box.getSize(new THREE.Vector3());
    for (const t of this.tratti.values()) { t.aggiorna(); t.mesh.material = sciolto(t.c, t.w); this.colate.push(t); } this.tratti.clear(); this.eta = -0.22; TEMPO.value = 0;
    this.lancia(da, c, g);
  }
  // solo gli schizzi: serve anche per spegnere un incendio senza cancellare
  lancia(da, c, g) {
    if (!this.colate.length) this.eta = -0.22;
    this.gocce = Array.from({ length: GOCCE }, () => { const p = da.clone(), T = 0.22 + Math.random() * 0.2, a = c.clone().add(new THREE.Vector3((Math.random() - 0.5) * g.x, (Math.random() - 0.3) * g.y, (Math.random() - 0.5) * g.x)); return { p, v: a.sub(da).divideScalar(T).add(new THREE.Vector3(0, 2 * T, 0)) }; });
    this.acqua.visible = true;
  }
  spruzza(da) { const box = this.ingombro(new THREE.Box3()); if (box.isEmpty()) return; this.lancia(da, box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3())); }
  finisciColata() { for (const t of this.colate) { this.gruppo.remove(t.mesh); t.geo.dispose(); } this.colate = []; this.acqua.visible = false; }
  // ogni tratto schizza via dal centro, rotola e cade
  esplodi() {
    const c = this.scatola(new THREE.Box3()).getCenter(new THREE.Vector3());
    for (const t of this.tratti.values()) {
      const m = t.punti[t.punti.length >> 1].clone(), v = m.clone().sub(c).add(new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).multiplyScalar(0.3)).normalize().multiplyScalar(1 + Math.random()); v.addScaledVector(GIU.value, -1.2);
      this.schegge.push({ mesh: t.mesh, geo: t.geo, m, v, via: new THREE.Vector3(), asse: new THREE.Vector3().randomDirection(), giri: 4 + Math.random() * 8, eta: 0 });
    }
    this.tratti.clear();
  }
  metti(t) { this.togli(t.id); this.tratti.set(t.id, t); this.gruppo.add(t.mesh); return t; }
  lega(t) { let u = null; for (const x of this.tratti.values()) if (x !== t && x.g === t.g) u = x; u?.unisci(t); } // se è la continuazione di un altro tratto, li salda
  togli(id) { const t = this.tratti.get(id); if (!t) return; this.gruppo.remove(t.mesh); t.geo.dispose(); this.tratti.delete(id); return t; }
  vuota() { for (const id of [...this.tratti.keys()]) this.togli(id); this.poni(0, 0, 0, Q1.identity()); }
  // i tratti restano nelle loro coordinate: per girare il disegno si gira il gruppo che li contiene
  poni(x, y, z, q) { this.gruppo.position.set(x, y, z); if (q) this.gruppo.quaternion.copy(q); this.livella(); }
  livella() { this.gruppo.updateMatrixWorld(true); GIU.value.set(0, -1, 0).applyQuaternion(Q1.copy(this.gruppo.quaternion).invert()); }
  sposta(v) { const p = this.gruppo.position; this.poni(p.x + v.x, p.y + v.y, p.z + v.z); }
  ruota(centro, dq) { const g = this.gruppo; g.position.sub(centro).applyQuaternion(dq).add(centro); g.quaternion.premultiply(dq).normalize(); this.livella(); }
  gira(centro, a) { this.ruota(centro, new THREE.Quaternion().setFromAxisAngle(SU, a)); }
  aggiorna(dt = 0) {
    for (const t of this.tratti.values()) t.aggiorna();
    if (this.acqua.visible) {
      this.eta += dt; TEMPO.value = Math.min(1, Math.max(0, this.eta)); const a = this.acqua.geometry.attributes.position;
      this.gocce.forEach((d, i) => { d.v.y -= 4 * dt; d.p.addScaledVector(d.v, dt); if (d.p.y < 0.01) { d.p.y = 0.01; d.v.set(0, 0, 0); } a.setXYZ(i, d.p.x, d.p.y, d.p.z); }); a.needsUpdate = true;
      this.acqua.material.opacity = 0.85 * (1 - Math.min(1, Math.max(0, this.eta))); if (this.eta >= 1.05) this.finisciColata();
    }
    for (const s of this.schegge) {
      s.eta += dt; s.v.addScaledVector(GIU.value, 4 * dt); s.via.addScaledVector(s.v, dt); const k = Math.max(0.001, 1 - (s.eta / 1.4) ** 3);
      s.mesh.scale.setScalar(k); s.mesh.quaternion.setFromAxisAngle(s.asse, s.giri * s.eta); s.mesh.position.copy(s.m).multiplyScalar(-k).applyQuaternion(s.mesh.quaternion).add(s.m).add(s.via);
      if (s.eta > 1.4) { this.gruppo.remove(s.mesh); s.geo.dispose(); }
    }
    this.schegge = this.schegge.filter((s) => s.eta <= 1.4);
  }
  ricevi(m) {
    if (m.t === "clr") this.vuota();
    else if (m.t === "u") this.togli(m.id);
    else {
      const t = m.t === "s" ? this.metti(new Tratto(m)) : this.tratti.get(m.id);
      if (t) for (let i = 0; i + 2 < m.p.length; i += 3) t.aggiungi(m.p[i] / 1e4, m.p[i + 1] / 1e4, m.p[i + 2] / 1e4); if (t && m.t === "s") this.lega(t);
    }
  }
  // quanto spazio occupa nella stanza, inclinazione compresa
  ingombro(box) { box.makeEmpty(); const v = new THREE.Vector3(), M = this.gruppo.matrixWorld; for (const t of this.tratti.values()) for (const p of t.punti) box.expandByPoint(v.copy(p).applyMatrix4(M)); return box; }
  scatola(box) { box.makeEmpty(); for (const t of this.tratti.values()) for (const p of t.punti) box.expandByPoint(p); return box; }
}

export function stanza(scena) {
  scena.background = new THREE.Color("#1f1733"); scena.fog = new THREE.Fog("#1f1733", 4, 11);
  scena.add(new THREE.HemisphereLight("#fff6e6", "#6a5a94", 2.2));
  const s = new THREE.DirectionalLight("#ffffff", 1.6); s.position.set(1.5, 4, 2.5); scena.add(s);
  const pav = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshBasicMaterial({ color: "#2a2044" })); pav.rotation.x = -Math.PI / 2; scena.add(pav);
  const cerchi = new THREE.MeshBasicMaterial({ color: "#4b3d73" }), base = new THREE.Color("#4b3d73");
  for (let r = 1; r <= 6; r++) {
    const a = new THREE.Mesh(new THREE.RingGeometry(r - 0.012, r + 0.012, 72), cerchi); a.rotation.x = -Math.PI / 2; a.position.y = 0.004; scena.add(a);
  }
  // i cerchi a terra prendono il colore della squadra di turno
  return (c) => cerchi.color.copy(base).lerp(new THREE.Color(c ?? base), 0.45);
}
