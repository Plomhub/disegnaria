// I tratti disegnati nell'aria: tubi 3D ricostruiti dai punti. Usato sia dal visore sia dalla TV.
import * as THREE from "./three.min.js";

const LATI = 8, CAL = 4;
export const MAX_PUNTI = 300;
const MAX_ANELLI = MAX_PUNTI + CAL * 2;
const indici = new Uint16Array((MAX_ANELLI - 1) * LATI * 6);
for (let a = 0, k = 0; a < MAX_ANELLI - 1; a++) for (let l = 0; l < LATI; l++) {
  const p = a * LATI + l, s = a * LATI + (l + 1) % LATI;
  indici[k++] = p; indici[k++] = s; indici[k++] = p + LATI; indici[k++] = s; indici[k++] = s + LATI; indici[k++] = p + LATI;
}
const INDICE = new THREE.BufferAttribute(indici, 1);
const materiali = new Map();
const materiale = (c) => {
  if (!materiali.has(c)) materiali.set(c, new THREE.MeshLambertMaterial({ color: c, emissive: new THREE.Color(c).multiplyScalar(0.3) }));
  return materiali.get(c);
};
const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3(), D = new THREE.Vector3();

export class Tratto {
  constructor({ id, g, c, w }) {
    Object.assign(this, { id, g, c, w, punti: [], sporco: false });
    this.geo = new THREE.BufferGeometry(); this.geo.setIndex(INDICE);
    this.pos = new Float32Array(MAX_ANELLI * LATI * 3); this.nor = new Float32Array(MAX_ANELLI * LATI * 3);
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute("normal", new THREE.BufferAttribute(this.nor, 3));
    this.mesh = new THREE.Mesh(this.geo, materiale(c)); this.mesh.frustumCulled = false;
  }
  aggiungi(x, y, z) { if (this.punti.length < MAX_PUNTI) { this.punti.push(new THREE.Vector3(x, y, z)); this.sporco = true; } }
  anello(k, centro, raggio, avanti, spinta) {
    // spinta: quanto la normale guarda lungo il tratto (serve per le punte tonde)
    P.copy(centro).addScaledVector(T, avanti);
    const largo = Math.sqrt(Math.max(0, 1 - spinta * spinta));
    for (let l = 0; l < LATI; l++) {
      const a = l / LATI * Math.PI * 2, i = (k * LATI + l) * 3;
      D.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      this.pos[i] = P.x + D.x * raggio; this.pos[i + 1] = P.y + D.y * raggio; this.pos[i + 2] = P.z + D.z * raggio;
      this.nor[i] = D.x * largo + T.x * spinta; this.nor[i + 1] = D.y * largo + T.y * spinta; this.nor[i + 2] = D.z * largo + T.z * spinta;
    }
  }
  aggiorna() {
    if (!this.sporco) return; this.sporco = false;
    const p = this.punti, n = p.length, r = this.w; if (!n) return;
    let k = 0; N.set(0, 0, 0);
    for (let i = 0; i < n; i++) {
      if (n > 1) { Q.copy(p[Math.min(n - 1, i + 1)]).sub(p[Math.max(0, i - 1)]); if (Q.lengthSq() > 1e-10) T.copy(Q).normalize(); else if (!i) T.set(0, 0, 1); }
      else T.set(0, 0, 1);
      N.addScaledVector(T, -N.dot(T));
      if (N.lengthSq() < 1e-4) { N.set(Math.abs(T.y) < 0.9 ? 0 : 1, Math.abs(T.y) < 0.9 ? 1 : 0, 0); N.addScaledVector(T, -N.dot(T)); }
      N.normalize(); B.crossVectors(T, N);
      if (i === 0) for (let c = 0; c < CAL; c++) { const a = c / (CAL - 1) * Math.PI / 2; this.anello(k++, p[0], r * Math.sin(a), -r * Math.cos(a), -Math.cos(a)); }
      if (i > 0 && i < n - 1) this.anello(k++, p[i], r, 0, 0);
      if (i === n - 1) for (let c = CAL - 1; c >= 0; c--) { const a = c / (CAL - 1) * Math.PI / 2; this.anello(k++, p[i], r * Math.sin(a), r * Math.cos(a), Math.cos(a)); }
    }
    this.geo.setDrawRange(0, (k - 1) * LATI * 6);
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true;
  }
  vicino(v, dist) { const d = (dist + this.w) ** 2; return this.punti.some((p) => p.distanceToSquared(v) < d); }
  dati() { return { t: "s", id: this.id, g: this.g, c: this.c, w: this.w, p: this.punti.flatMap((p) => mm(p)) }; }
}
export const mm = (p) => [Math.round(p.x * 1000), Math.round(p.y * 1000), Math.round(p.z * 1000)];

export class Disegno {
  constructor(scena) { this.gruppo = new THREE.Group(); scena.add(this.gruppo); this.tratti = new Map(); }
  metti(t) { this.togli(t.id); this.tratti.set(t.id, t); this.gruppo.add(t.mesh); return t; }
  togli(id) { const t = this.tratti.get(id); if (!t) return; this.gruppo.remove(t.mesh); t.geo.dispose(); this.tratti.delete(id); return t; }
  vuota() { for (const id of [...this.tratti.keys()]) this.togli(id); }
  aggiorna() { for (const t of this.tratti.values()) t.aggiorna(); }
  ricevi(m) {
    if (m.t === "clr") this.vuota();
    else if (m.t === "u") this.togli(m.id);
    else {
      const t = m.t === "s" ? this.metti(new Tratto(m)) : this.tratti.get(m.id);
      if (t) for (let i = 0; i + 2 < m.p.length; i += 3) t.aggiungi(m.p[i] / 1000, m.p[i + 1] / 1000, m.p[i + 2] / 1000);
    }
  }
  scatola(box) { box.makeEmpty(); for (const t of this.tratti.values()) for (const p of t.punti) box.expandByPoint(p); return box; }
}

export function stanza(scena) {
  scena.background = new THREE.Color("#1f1733"); scena.fog = new THREE.Fog("#1f1733", 4, 11);
  scena.add(new THREE.HemisphereLight("#fff6e6", "#6a5a94", 2.2));
  const s = new THREE.DirectionalLight("#ffffff", 1.6); s.position.set(1.5, 4, 2.5); scena.add(s);
  const pav = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshBasicMaterial({ color: "#2a2044" })); pav.rotation.x = -Math.PI / 2; scena.add(pav);
  for (let r = 1; r <= 6; r++) {
    const a = new THREE.Mesh(new THREE.RingGeometry(r - 0.012, r + 0.012, 72), new THREE.MeshBasicMaterial({ color: "#4b3d73" })); a.rotation.x = -Math.PI / 2; a.position.y = 0.004; scena.add(a);
  }
}
