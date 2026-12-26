// La pagina del visore: qui si disegna.
import * as THREE from "./three.min.js";
import { Filo, leggi, salva } from "./rete.js";
import { Disegno, Tratto, MAX_PUNTI, mm, stanza } from "./tratti.js";
import { COLORI } from "./squadre.js";
import { chiediCodice } from "./gioco.js";
import { VERSIONE, batticuore } from "./opzioni.js";
import { Effetti, pew, soffio, tuono, thwip, passetti } from "./effetti.js";

const TINTE = ["#ffffff", "#ffd23f", "#ff8c42", "#f0413e", "#ff7ec8", "#a66bff", "#3f7cff", "#4fd8ff", "#3fce6a", "#9a6238", "#ffc9a0", "#0d0a14"];
const NERO = 11; // ha un filo chiaro attorno, altrimenti sullo sfondo scuro non si vede
const GOMMA = 0.016, PIENO = 0.8;
const SPESSORI = [0.004, 0.009, 0.02];
const LIVELLI = ["facili", "medie", "difficili"];

// le parole stanno in parole.txt: una per riga, sotto [FACILI], [MEDIE], [DIFFICILI]
const PAROLE = { facili: [], medie: [], difficili: [] };
async function caricaParole() {
  try {
    const r = await fetch("parole.txt", { cache: "no-store" }); if (!r.ok) throw 0; let l = "facili";
    for (let riga of (await r.text()).replace(/^\uFEFF/, "").split(/\r?\n/)) {
      riga = riga.trim(); if (!riga || riga[0] === "#") continue;
      const t = /^\[\s*(facili|medie|difficili)\s*\]$/i.exec(riga); if (t) l = t[1].toLowerCase(); else if (!PAROLE[l].includes(riga)) PAROLE[l].push(riga);
    }
  } catch {}
  const scorta = { facili: ["sole", "casa", "albero"], medie: ["robot", "castello", "polpo"], difficili: ["eclissi", "sogno", "labirinto"] };
  for (const l of LIVELLI) if (!PAROLE[l].length) PAROLE[l] = scorta[l];
}

// mazzo di parole: quelle già uscite non tornano finché non finiscono
function pesca() {
  const usate = new Set(leggi("usate") || []);
  return LIVELLI.map((l) => {
    let m = PAROLE[l].filter((p) => !usate.has(p));
    if (!m.length) { PAROLE[l].forEach((p) => usate.delete(p)); salva("usate", [...usate]); m = PAROLE[l]; }
    return m[Math.floor(Math.random() * m.length)];
  });
}

// un pannello 2D dentro la scena 3D, con pulsanti puntabili
class Pannello {
  constructor(largo, alto, px, py) {
    this.tela = Object.assign(document.createElement("canvas"), { width: px, height: py }); this.x = this.tela.getContext("2d");
    this.tex = new THREE.CanvasTexture(this.tela); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(largo, alto), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, fog: false }));
    this.tasti = []; this.chiave = ""; this.sopra = null;
  }
  disegna(chiave, f) {
    chiave += "|" + (this.sopra ?? ""); if (chiave === this.chiave) return; this.chiave = chiave; this.tasti = [];
    this.x.clearRect(0, 0, this.tela.width, this.tela.height); f(this.x, this); this.tex.needsUpdate = true;
  }
  riquadro(x, y, w, h, r, colore) { this.x.fillStyle = colore; this.x.beginPath(); this.x.roundRect(x, y, w, h, r); this.x.fill(); }
  scritta(s, x, y, px, colore = "#fff1dc", peso = 600, max = 9999, a = "center") {
    const c = this.x; c.textAlign = a; c.textBaseline = "middle"; c.fillStyle = colore;
    do c.font = `${peso} ${px}px Fredoka, sans-serif`; while (c.measureText(s).width > max && (px -= 2) > 12);
    c.fillText(s, x, y);
  }
  tasto(id, x, y, w, h, azione) { this.tasti.push({ id, x, y, w, h, azione }); return this.sopra === id; }
  trova(uv) { const x = uv.x * this.tela.width, y = (1 - uv.y) * this.tela.height; return this.tasti.find((t) => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h); }
}

export async function avvia(app, codice) {
  app.className = "centro"; let rete = "cerco", diversa = () => false;
  const pagina = () => {
    const vr = !!navigator.xr;
    app.innerHTML = `<section class="vuoto"><h1>${rete === "collegato" ? "Visore collegato" : rete === "nontrovato" ? "Non trovo la TV" : "Mi collego alla TV…"}</h1>
      <p>${!vr ? "Questo browser non supporta la VR: apri la pagina nel browser del Quest." : rete === "nontrovato" ? `Codice ${codice}: controlla che sia quello mostrato sulla TV.` : diversa() ? "La TV e il visore hanno versioni diverse del gioco: ricaricate la pagina su tutti e due." : "Liberate un po' di spazio attorno a chi disegna."}</p>
      <button class="grande" data-c="vr" ${vr ? "" : "disabled"}>Entra in VR</button><button class="secondo" data-c="codice">Cambia codice</button></section>`;
  };

  // --- scena ---
  await caricaParole();
  await document.fonts.load("600 40px Fredoka").catch(() => {});
  const render = new THREE.WebGLRenderer({ antialias: true }); render.xr.enabled = true; render.xr.setReferenceSpaceType("local-floor");
  const scena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, 1, 0.02, 40), tingi = stanza(scena);
  const disegno = new Disegno(scena);

  const testa = new THREE.Vector3(), testaQ = new THREE.Quaternion();

  // --- partita ---
  let S = null, vecchia = false, ricevuto = 0, battito = -1, parola = null, offerta = null, chiuse = [], posa = true;
  const filo = new Filo(codice, "visore", {
    stato: (s) => { rete = s; pagina(); if (s === "collegato") { filo.invia({ t: "clr" }); for (const t of disegno.tratti.values()) filo.invia(t.dati()); inviaRotazione(); } },
    messaggio: (m) => {
      if (m.t === "ricentra") posa = true;
      else if (m.t === "dispetto") subisci(m);
      else if (m.t === "chiusa") {
        filo.invia({ t: "rivela", n: m.n, parola: parola?.p ?? "?" }); parola = null; offerta = null; pulisci();
      } else if (m.t === "stato") {
        const prima = S; S = m.S; if (vecchia !== (m.ver !== VERSIONE)) { vecchia = !vecchia; pagina(); } ricevuto = performance.now(); tingi(["pronto", "gioco", "esito"].includes(S.fase) ? COLORI[S.turno % S.O.n] : null);
        if (S.fase !== "gioco") { offerta = null; if (S.fase !== "esito") parola = null; fineTratto(); if (S.fase === "pronto" || S.fase === "attesa") if (disegno.tratti.size) pulisci(); }
        else if (S.punti != null && !parola) filo.invia({ t: "persa" });
        else if (S.punti == null && !parola && !offerta) offerta = pesca();
        else if (S.punti == null && parola && prima?.punti != null) { parola = null; offerta = pesca(); }
        if (prima?.fase !== S.fase || (prima?.punti == null) !== (S.punti == null)) posa = true;
        if (S.fulmine && !fulmine) { fulmine = performance.now(); gomma = false; spessore = 1; } else if (!S.fulmine) fulmine = 0;
        if (!libero(tinta)) cambiaTinta(TINTE.findIndex((_, i) => libero(i)));
        if (S.fase === "gioco" && Math.ceil(S.resta / 1000) === 10 && S.iniziato) mani.forEach((x) => vibra(x, 0.8, 200));
      }
    }
  });
  diversa = () => vecchia;
  function scegli(i) {
    if (!offerta || S?.punti != null || !filo.aperto) return; parola = { p: offerta[i], punti: S.O["p" + i] }; offerta = null; posa = true; colore = 1; ruota = false;
    salva("usate", [...new Set([...(leggi("usate") || []), parola.p])]);
    filo.invia({ t: "scelta", i });
  }

  // --- strumenti ---
  let ruota = false, manico = null, dritta = null, tieni = null; // modalità rotazione, presa in corso, raddrizzamento in corso, dito che tiene premuto il tasto
  let sicuro = 0, tinta = 0, spessore = 1, gomma = false, destra = leggi("mancino") ? "left" : "right", attivo = null, colore = 1, coloreVisto = 1, conta = 0, coda = [];
  const seme = Math.random().toString(36).slice(2, 6), liscia = new THREE.Vector3();
  const puoDisegnare = () => S?.fase === "gioco" && !!parola && !S.pausa;
  function nuovoTratto(g) { const t = new Tratto({ id: seme + ++conta, g: g ?? seme + conta, c: TINTE[tinta], w: SPESSORI[spessore] }); disegno.metti(t); return t; }
  let audio;
  function suono(da, a, dura, vol = 0.2) {
    if (audio?.state !== "running") return; const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.frequency.setValueAtTime(da, t); o.frequency.exponentialRampToValueAtTime(a, t + dura); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dura); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dura);
  }
  const finito = () => suono(220, 110, 0.25);
  function iniziaTratto(p) { if (colore <= 0) return finito(); liscia.copy(p); attivo = nuovoTratto(); attivo.aggiungi(p.x, p.y, p.z); filo.invia(attivo.dati()); }
  function continua(p, dt) {
    const corsa = liscia.distanceTo(p) / Math.max(dt, 0.001); liscia.lerp(p, 1 - Math.exp(-dt * Math.min(36, 11 + corsa * 34))); const u = attivo.punti.at(-1);
    if (liscia.distanceTo(u) < 0.005) return;
    if (attivo.punti.length >= MAX_PUNTI) { const g = attivo.g; spedisci(); attivo = nuovoTratto(g); attivo.aggiungi(u.x, u.y, u.z); disegno.lega(attivo); filo.invia(attivo.dati()); }
    colore = Math.max(0, colore - liscia.distanceTo(u) / (S?.O.pieno || 6.7));
    attivo.aggiungi(liscia.x, liscia.y, liscia.z); coda.push(...mm(liscia)); if (!colore) { fineTratto(); finito(); }
  }
  function spedisci() { if (attivo && coda.length) filo.invia({ t: "p", id: attivo.id, p: coda }); coda = []; }
  function fineTratto() { spedisci(); attivo = null; }
  function togli(t) { disegno.togli(t.id); filo.invia({ t: "u", id: t.id }); }
  const inviaRotazione = () => { const g = disegno.gruppo; filo.invia({ t: "rot", p: g.position.toArray().map((n) => Math.round(n * 1e4) / 1e4), q: g.quaternion.toArray().map((n) => Math.round(n * 1e4) / 1e4) }); };
  function cambiaTinta(i) { // anche a metà di un tratto: si continua con il colore nuovo
    if (i < 0 || i === tinta) return; tinta = i;
    if (attivo) { const u = attivo.punti.at(-1), g = attivo.g; spedisci(); attivo = nuovoTratto(g); attivo.aggiungi(u.x, u.y, u.z); disegno.lega(attivo); filo.invia(attivo.dati()); }
  }
  // --- dispetti ---
  const effetti = new Effetti(scena, disegno.gruppo), libero = (i) => !(S?.rubati || []).includes(i), finitoDispetto = (id) => filo.invia({ t: "finito", id });
  let fulmine = 0, bucato = false, fuochi = null, grazia = 0, stormo = [], fuga = null, cacca = null, gesto = null, giro = null, mosso = false, colpoPistola = { max: 0, pronto: false, mira: 0 }, avvisoT = "", avvisoFino = 0;
  const annuncia = (t, ms = 3500, breve = t) => { avvisoT = S?.O.aiuti === 0 ? breve : t; avvisoFino = performance.now() + ms; };
  function azzeraDispetti() { if (fuga) { fuga = null; filo.invia({ t: "gambe", d: null }); filo.invia({ t: "tela", da: null }); } bucato = false; fuochi = cacca = null; stormo = []; grazia = 0; effetti.pulisci(); }
  function subisci({ id }) {
    if (!parola) return finitoDispetto(id);
    if (id === "buco") { bucato = true; annuncia("Buco nel barattolo! Tappalo con l'indice", 3500, "Buco nel barattolo!"); suono(600, 250, 0.4); }
    if (id === "colore") { annuncia("Colore impazzito!"); suono(400, 900, 0.3); }
    if (id === "furto" || id === "furtotutto") { annuncia(id === "furto" ? "Rubata metà dei colori!" : "Ti resta solo il bianco!"); suono(350, 200, 0.4); }
    if (id === "fulmine") { annuncia("Fulmine! Addio tavolozza"); effetti.colpisci(orologio.visible ? orologio.position.clone() : testa.clone().add(new THREE.Vector3(0, -0.4, -0.3))); if (audio) tuono(audio, audio.destination, 0.8); }
    if (id === "incendio") accendi();
    if (id === "fuga") scappa();
    if (id === "piccione") { // tre piccioni da tre direzioni, con velocità un po' diverse
      const ord = [0, 1, 2].sort(() => Math.random() - 0.5);
      stormo = [-0.85, 0, 0.85].map((lato, i) => { const d = new THREE.Vector3(0, 0, -1).applyQuaternion(testaQ).setY(0).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), lato + (Math.random() - 0.5) * 0.35); return { i, fase: "arriva", t: 0, d, p: testa.clone().addScaledVector(d, 7).setY(testa.y + 0.9 + Math.random() * 0.8), y: 0, inviato: i * 0.017, v: [1.15, 1, 0.87][ord[i]] * [1, 1.6, 2.2, 2.9, 3.6][(S.O.svelti || 3) - 1], o: Math.random() * 6 }; });
      for (const p of effetti.piccioni) p.visible = true; annuncia("Tre piccioni in arrivo! Sparagli", 4500, "Piccioni!"); suono(330, 280, 0.35, 0.3);
    }
  }
  // --- la fuga: al disegno spuntano le gambe e corre via; se non lo si riprende, torna da solo
  function scappa() {
    if (!disegno.tratti.size) return finitoDispetto("fuga"); fineTratto(); gesto = giro = manico = dritta = null; const b = disegno.ingombro(new THREE.Box3()), g = disegno.gruppo, c = b.getCenter(new THREE.Vector3()), m = b.getSize(new THREE.Vector3());
    fuga = { t: 0, fase: "via", da: g.position.clone(), c, sotto: Math.max(0.24, c.y - m.y / 2), largo: Math.min(0.11, Math.max(0.03, Math.hypot(m.x, m.z) * 0.18)), raggio: Math.max(0.16, m.length() / 2), dir: new THREE.Vector3(0, 0, -1).applyQuaternion(testaQ).setY(0).normalize(), s: 0, f: 0, inviato: 1, scosse: 0, verso: 0, estremo: null, ultima: 0, k: 0 };
    annuncia("Scappa! Mano da ragno e scuotila", 5000, "Scappa!"); suono(500, 950, 0.25, 0.25); if (audio) passetti(audio, audio.destination, 0.5);
  }
  function fineFuga() { if (!fuga) return; const p = fuga.da; disegno.poni(p.x, p.y, p.z); fuga = null; mosso = true; effetti.corri(null); effetti.tessi(null); filo.invia({ t: "gambe", d: null }); filo.invia({ t: "tela", da: null }); finitoDispetto("fuga"); }
  function accendi() { // due o tre focolai, il più possibile lontani tra loro
    const punti = [...disegno.tratti.values()].flatMap((t) => t.punti); if (!punti.length) return finitoDispetto("incendio");
    const c = [punti[Math.floor(Math.random() * punti.length)].clone()]; while (c.length < 3) { let m = null, dm = 0.12; for (const p of punti) { const d = Math.min(...c.map((x) => x.distanceTo(p))); if (d > dm) { dm = d; m = p; } } if (!m) break; c.push(m.clone()); }
    fuochi = { c, t: 0, inviato: 0 }; effetti.accendi(c); filo.invia({ t: "fuoco", p: c.flatMap(mm) }); annuncia("Al fuoco! Getta l'acqua", 4500, "Al fuoco!"); fruscio(0.8, 0.3);
  }
  function brucia() { // le parti vicine ai focolai spariscono
    fineTratto(); const R = 0.095, c = fuochi.c; fuochi = null; effetti.spegni(); filo.invia({ t: "spegni" });
    ritaglia(c.map((x) => ({ c: x, r: R })));
    finitoDispetto("incendio"); suono(200, 60, 0.6, 0.3);
  }
  function pulisci() { azzeraDispetti(); fineTratto(); disegno.vuota(); filo.invia({ t: "clr" }); }
  function cancellaTutto() { fineTratto(); const v = [...disegno.tratti.values()]; if (!v.length) return; v.forEach(togli); }
  // il tasto Ruota: un tocco accende e spegne la modalità, tenuto premuto raddrizza il disegno
  function cambiaRuota() { ruota = !ruota; if (ruota && !disegno.tratti.size) { ruota = false; annuncia("Prima disegna qualcosa", 1800); } else if (ruota) annuncia("Pizzica e muovi: il disegno gira", 2500, ""); }
  function raddrizza() { if (!disegno.tratti.size || fuga) return; fineTratto(); manico = null; dritta = { t: 0, da: disegno.gruppo.quaternion.clone(), c: disegno.gruppo.localToWorld(disegno.scatola(new THREE.Box3()).getCenter(new THREE.Vector3())) }; }
  function scatto() { // il dito medio: il disegno esplode
    fineTratto(); disegno.esplodi(); filo.invia({ t: "boom" }); suono(300, 45, 0.6, 0.3);
  }
  function getta(da) { // l'acqua scioglie il disegno. Se c'è un incendio, invece, lo spegne e basta
    if (fuochi || performance.now() < grazia) {
      if (fuochi) { finitoDispetto("incendio"); annuncia("Incendio spento!", 2000); } fuochi = null; grazia = performance.now() + 2000; effetti.spegni(); disegno.spruzza(da.clone()); filo.invia({ t: "spegni", da: da.toArray().map((n) => Math.round(n * 1000) / 1000) }); fruscio(0.9, 0.35); return;
    }
    fineTratto(); disegno.sciogli(da.clone()); filo.invia({ t: "acqua", da: da.toArray().map((n) => Math.round(n * 1000) / 1000) }); fruscio(0.9, 0.35);
  }
  function fruscio(dura, vol) { // rumore d'acqua
    if (audio?.state !== "running") return; const t = audio.currentTime, b = audio.createBuffer(1, Math.ceil(audio.sampleRate * dura), audio.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(); n.buffer = b; f.type = "bandpass"; f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(1800, t + dura * 0.3); f.frequency.exponentialRampToValueAtTime(400, t + dura);
    g.gain.setValueAtTime(0.01, t); g.gain.exponentialRampToValueAtTime(vol, t + dura * 0.25); g.gain.exponentialRampToValueAtTime(0.001, t + dura); n.connect(f).connect(g).connect(audio.destination); n.start(t);
  }
  // toglie dai tratti solo quello che sta dentro le sfere {c, r}; il resto rimane, tagliato di netto
  const S1 = new THREE.Vector3(), S2 = new THREE.Vector3();
  function ritaglia(sfere) {
    let tolto = false;
    for (const t of [...disegno.tratti.values()]) {
      const p = t.punti, dentro = (q) => sfere.some((s) => s.c.distanceToSquared(q) < (s.r + t.w) ** 2);
      const passa = (a, b) => sfere.some((s) => { S1.copy(b).sub(a); const l = S1.lengthSq(), k = l ? Math.min(1, Math.max(0, S2.copy(s.c).sub(a).dot(S1) / l)) : 0; return S2.copy(a).addScaledVector(S1, k).distanceToSquared(s.c) < (s.r + t.w) ** 2; });
      if (!(p.length === 1 ? dentro(p[0]) : p.some((q, i) => i && passa(p[i - 1], q)))) continue;
      t.aggiorna(); tolto = true; const pezzi = []; let pezzo = null; const metti = (q, i) => { if (dentro(q)) pezzo = null; else { if (!pezzo) pezzi.push(pezzo = { da: i, p: [] }); pezzo.p.push(q); pezzo.a = i; } };
      p.forEach((q, i) => { if (i && passa(p[i - 1], q)) { const n = Math.ceil(q.distanceTo(p[i - 1]) / 0.004); for (let k = 1; k < n; k++) metti(p[i - 1].clone().lerp(q, k / n), i - 1 + k / n); } metti(q, i); });
      togli(t);
      for (const z of pezzi) {
        if (z.p.length < 2) continue; const i = Math.floor(z.da), n = new Tratto({ id: seme + ++conta, g: t.g, c: t.c, w: t.w, k: (z.da > 0 || t.segue ? 1 : 0) | (z.a < p.length - 1 || t.prosegue ? 2 : 0), v: t.ritmo[i], o: t.inizio + t.arco[i] });
        z.p.forEach((q) => n.aggiungi(q.x, q.y, q.z)); disegno.metti(n); filo.invia(n.dati());
      }
    }
    return tolto;
  }
  // la gomma: cancella dove passa, anche tra una lettura e l'altra se la mano è veloce
  function cancellaVicino(p, g) {
    const adesso = performance.now(); if (g.quando && adesso - g.quando < 35) return false; g.quando = adesso; const da = g.da || p.clone(), n = Math.min(12, Math.ceil(da.distanceTo(p) / 0.02)), sfere = [{ c: p.clone(), r: GOMMA }];
    for (let k = 1; k < n; k++) sfere.push({ c: da.clone().lerp(p, k / n), r: GOMMA }); g.da = p.clone(); return ritaglia(sfere);
  }

  // --- mani nude: sagoma semitrasparente con il bordo chiaro ---
  const OSSA = ["wrist", "thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip", ...["index", "middle", "ring", "pinky"].flatMap((d) => ["metacarpal", "phalanx-proximal", "phalanx-intermediate", "phalanx-distal", "tip"].map((o) => `${d}-finger-${o}`))];
  const pelle = new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    vertexShader: `#include <common>
      #include <skinning_pars_vertex>
      varying vec3 vN; varying vec3 vV;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 mv = modelViewMatrix * vec4(transformed, 1.0); vN = normalMatrix * objectNormal; vV = -mv.xyz; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV;
      void main() {
        float bordo = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        gl_FragColor = vec4(mix(vec3(0.10, 0.07, 0.19), vec3(0.93, 0.89, 1.0), bordo), mix(0.42, 0.95, bordo));
        #include <colorspace_fragment>
      }` });
  const soloProfondita = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  async function vesti(m) {
    const lato = m.lato; if (m.sagoma?.userData.lato === lato) return;
    m.sagoma?.removeFromParent(); m.sagoma = null;
    try {
      const g = await new THREE.GLTFLoader().loadAsync(lato === "left" ? "mano-sinistra.glb" : "mano-destra.glb"); if (m.lato !== lato || m.sagoma) return;
      const o = m.sagoma = g.scene.children[0], pezzi = []; o.userData.lato = lato; o.visible = false; o.traverse((x) => x.isSkinnedMesh && pezzi.push(x));
      for (const x of pezzi) { // prima la profondità, poi il colore: così non si vedono le dita dietro alle dita
        const dietro = new THREE.SkinnedMesh(x.geometry, soloProfondita); dietro.bind(x.skeleton, x.bindMatrix); dietro.position.copy(x.position); dietro.quaternion.copy(x.quaternion); dietro.scale.copy(x.scale); x.parent.add(dietro);
        x.material = pelle; x.frustumCulled = dietro.frustumCulled = false; dietro.renderOrder = 4; x.renderOrder = 5;
      }
      m.dita.add(o); m.ossa = OSSA.map((n) => [n, o.getObjectByName(n)]).filter((c) => c[1]);
    } catch (e) { console.warn("Sagoma della mano non caricata", e); }
  }


  // --- controller ---
  const mani = [0, 1].map((i) => {
    const raggio = render.xr.getController(i), m = { raggio, lato: null, input: null, premuto: false, su: {}, dita: render.xr.getHand(i) }; scena.add(raggio, m.dita);

    const penna = new THREE.Group(), asta = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.006, 0.12, 12), new THREE.MeshLambertMaterial({ color: "#fff1dc" }));
    m.asta = asta; m.punta = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial()); asta.rotation.x = Math.PI / 2; asta.position.z = -0.005; m.punta.position.z = -0.07; penna.add(asta, m.punta); raggio.add(penna); m.penna = penna;
    m.linea = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 1, 6).rotateX(Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: "#fff1dc", transparent: true, opacity: 0.6 })); raggio.add(m.linea);
    raggio.addEventListener("connected", (e) => { m.input = e.data; m.lato = e.data.handedness === "none" ? (i ? "left" : "right") : e.data.handedness; if (e.data.hand) vesti(m); });
    raggio.addEventListener("disconnected", () => { m.input = null; if (m.lato === destra) fineTratto(); m.lato = null; m.premuto = false; if (m.sagoma) m.sagoma.visible = false; });
    return m;
  });
  const vibra = (m, f = 0.4, ms = 30) => m.input?.gamepad?.hapticActuators?.[0]?.pulse?.(f, ms);

  // --- dita: pollice e indice uniti valgono come il grilletto ---
  const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), aMani = () => mani.some((m) => m.input?.hand);
  const punto = (m, nome, v) => { const j = m.dita.joints[nome]; return j?.visible ? v.setFromMatrixPosition(j.matrixWorld) : null; };
  // quanto è dritto un dito: 1 = disteso, circa 0,5 = chiuso
  const VD = [0, 1, 2, 3].map(() => new THREE.Vector3());
  function dritto(m, dito) {
    const p = ["phalanx-proximal", "phalanx-intermediate", "phalanx-distal", "tip"].map((o, i) => punto(m, `${dito}-finger-${o}`, VD[i])); if (p.some((x) => !x)) return null;
    return p[0].distanceTo(p[3]) / (p[0].distanceTo(p[1]) + p[1].distanceTo(p[2]) + p[2].distanceTo(p[3]) + 1e-6);
  }
  // orientamento della mano: A dal mignolo all'indice, F dal polso alle nocche, W dove guarda il palmo, C centro della presa
  const TV0 = new THREE.Vector3(), TV1 = new THREE.Vector3();
  function telaio(m) {
    const t = m.telaio ??= { A: new THREE.Vector3(), F: new THREE.Vector3(), W: new THREE.Vector3(), C: new THREE.Vector3(), ok: false, palmo: 0, dita: 0 };
    const i = punto(m, "index-finger-phalanx-proximal", t.A), g = punto(m, "pinky-finger-phalanx-proximal", TV0), c = punto(m, "middle-finger-phalanx-proximal", t.C), w = punto(m, "wrist", TV1); t.ok = !!(i && g && c && w); if (!t.ok) return t;
    t.F.copy(c).sub(w); t.A.sub(g).normalize(); t.F.addScaledVector(t.A, -t.F.dot(t.A)).normalize(); t.W.crossVectors(t.F, t.A).multiplyScalar(m.lato === "left" ? 1 : -1); t.C.addScaledVector(t.W, 0.03).addScaledVector(t.F, -0.004);
    TV0.copy(testa).sub(t.C).setY(0).normalize(); t.palmo = t.W.dot(TV0); t.dita = t.F.dot(TV0); // 1 = rivolto verso chi gioca
    return t;
  }

  // gesti della mano che disegna. Se il gesto è già in corso le soglie sono più larghe, così non sfarfalla
  // +1 pollice in su, -1 in giù, con le altre dita chiuse
  function pollice(m) {
    if (["index", "middle", "ring", "pinky"].some((d) => { const x = dritto(m, d); return x == null || x > 0.8; })) return 0;
    const t = punto(m, "thumb-tip", VD[0]), b = punto(m, "thumb-metacarpal", VD[1]), k = punto(m, "index-finger-phalanx-proximal", VD[2]); const n = punto(m, "middle-finger-phalanx-intermediate", VD[3]); if (!t || !b || !k || !n || t.distanceTo(k) < 0.045 || t.distanceTo(n) < 0.05) return 0; // appoggiato sulle dita = pugno, non pollice alzato
    const y = t.sub(b).normalize().y; return y > 0.72 ? 1 : y < -0.72 ? -1 : 0;
  }
  // mano a pistola: direzione dell'indice e altezza del pollice
  const PG = { ok: false, da: new THREE.Vector3(), dir: new THREE.Vector3(), pollice: 0 };
  function pistola(m) {
    const i = dritto(m, "index"), a = ["middle", "ring", "pinky"].filter((d) => (dritto(m, d) ?? 1) < 0.86).length; PG.ok = false; if (i == null || i < 0.84 || a < 2) return PG;
    const k = punto(m, "index-finger-phalanx-proximal", VD[0]), p = punto(m, "index-finger-tip", VD[1]), t = punto(m, "thumb-tip", VD[2]); if (!k || !p || !t) return PG;
    PG.ok = true; PG.da.copy(p); PG.dir.copy(p).sub(k).normalize(); PG.pollice = t.distanceTo(k); return PG;
  }
  // pugno: tutte e quattro le dita richiuse. Nel pizzico l'indice resta quasi disteso, quindi i due non si confondono
  function pugno(m) { const x = ["index", "middle", "ring", "pinky"].map((d) => dritto(m, d)); return !x.includes(null) && x.every((y) => y < 0.66); }
  // mano da ragno: indice e mignolo distesi, medio e anulare chiusi
  function ragno(m, gia) { const [i, me, an, mi] = ["index", "middle", "ring", "pinky"].map((d) => dritto(m, d)); return ![i, me, an, mi].includes(null) && i > (gia ? 0.78 : 0.86) && mi > (gia ? 0.74 : 0.84) && me < (gia ? 0.9 : 0.82) && an < (gia ? 0.9 : 0.82); }
  const ultimaC = new THREE.Vector3(), GA = new THREE.Vector3(), GF = new THREE.Vector3(), GW = new THREE.Vector3();
  function gestoMano(m, ora) {
    const [i, me, an, mi] = ["index", "middle", "ring", "pinky"].map((d) => dritto(m, d)); if ([i, me, an, mi].includes(null)) return null; const T = m.telaio;
    const si = (x, g) => x > (ora === g ? 0.82 : 0.92), no = (x, g) => x < (ora === g ? 0.86 : 0.76);
    // come se reggesse un barattolo, con il palmo girato bene verso di sé. In modalità rotazione solo se c'è un incendio da spegnere
    if ((!ruota || fuochi) && T.palmo > (ora === "pompa" ? 0.25 : 0.72) && m.stretta > (ora === "pompa" ? 0.012 : 0.022) && [i, me, an, mi].every((x) => x < (ora === "pompa" ? 0.97 : 0.9))) return "pompa";
    if (m.stretta < 0.045) return null;
    if (si(me, "medio") && no(i, "medio") && no(an, "medio") && no(mi, "medio")) return "medio";
    if ([i, me, an, mi].every((x) => si(x, "spingi"))) { // mano aperta con il palmo in avanti
      const a = punto(m, "index-finger-phalanx-proximal", GA), b = punto(m, "pinky-finger-phalanx-proximal", GW), c = punto(m, "middle-finger-phalanx-proximal", GF), w = punto(m, "wrist", VD[0]); if (!a || !b || !c || !w) return null;
      a.sub(b).normalize(); VD[1].copy(w).sub(testa).setY(0).normalize(); c.sub(w).normalize(); GW.crossVectors(c, a).normalize().multiplyScalar(m.lato === "left" ? 1 : -1);
      if (GW.dot(VD[1]) > (ora === "spingi" ? 0.3 : 0.5) && c.y > (ora === "spingi" ? 0.2 : 0.45)) return "spingi";
    }
    return null;
  }
  const vivi = () => stormo.filter((p) => ["arriva", "sale", "posa"].includes(p.fase)), bersaglio = () => vivi().length > 0;
  // Quando una mano copre l'altra il visore sbaglia a stimare le dita (di solito le vede aperte).
  // Finché le mani sono vicine, la mano che regge la tanica conserva l'ultima forma vista bene e segue solo il polso.
  const inverso = new THREE.Matrix4(), scalaUno = new THREE.Vector3(1, 1, 1), misto = new THREE.Matrix4();
  function tieniForma(m, altraMano, dt) {
    const gg = m.dita.joints, polso = gg.wrist, centro = gg["middle-finger-phalanx-proximal"]; if (!polso || !centro) return;
    const f = m.forma ??= { ossa: new Map(), p: new THREE.Vector3(), q: new THREE.Quaternion(), palmo: new THREE.Vector3(), pronta: false, ferma: false, persa: 0 };
    const riferimento = f.ferma || !centro.visible ? f.palmo : centro.position, dito = altraMano?.dita.joints["index-finger-tip"], pol2 = altraMano?.dita.joints["middle-finger-phalanx-proximal"];
    const d = m.libera ? 9 : Math.min(dito?.visible ? dito.position.distanceTo(riferimento) : 9, pol2?.visible ? pol2.position.distanceTo(riferimento) : 9);
    if (f.pronta && d < (f.ferma ? 0.28 : 0.24)) { // l'errore può iniziare un attimo prima: se poco fa era un pugno, vale il pugno
      if (!f.ferma && f.pugno && performance.now() - f.quando < 2500) for (const [n, x] of f.pugno) f.ossa.get(n)?.copy(x);
      f.ferma = true;
    } else if (d < 9 || m.libera || !altraMano?.input) f.ferma = false; // se l'altra mano sparisce del tutto, si aspetta che torni
    if (!f.ferma) {
      if (!polso.visible || !centro.visible) return;
      f.p.copy(polso.position); f.q.copy(polso.quaternion); f.palmo.copy(centro.position); f.persa = 0; inverso.copy(polso.matrix).invert(); f.pronta = true;
      for (const n in gg) if (n !== "wrist") { if (!gg[n].visible) { f.pronta = f.ossa.size > 20; continue; } if (!f.ossa.has(n)) f.ossa.set(n, new THREE.Matrix4()); f.ossa.get(n).multiplyMatrices(inverso, gg[n].matrix); }
      const punta = gg["middle-finger-tip"]; if (f.pronta && punta?.visible && punta.position.distanceTo(centro.position) < 0.055) { f.pugno ??= new Map(); for (const [n, x] of f.ossa) { if (!f.pugno.has(n)) f.pugno.set(n, new THREE.Matrix4()); f.pugno.get(n).copy(x); } f.quando = performance.now(); }
      return;
    }
    if (polso.visible) { const k = 1 - Math.exp(-dt * 14); f.p.lerp(polso.position, k); f.q.slerp(polso.quaternion, k); f.persa = 0; } else if ((f.persa += dt) > 2) { f.ferma = false; f.pronta = false; return; }
    m.dita.visible = true; misto.compose(f.p, f.q, scalaUno);
    for (const n in gg) {
      const g = gg[n]; if (n === "wrist") g.matrix.copy(misto); else if (f.ossa.has(n)) g.matrix.multiplyMatrices(misto, f.ossa.get(n)); else continue;
      g.matrix.decompose(g.position, g.quaternion, g.scale); g.visible = true; g.matrixWorldNeedsUpdate = true;
    }
    f.palmo.copy(centro.position);
  }
  function leggiDita(m) {
    if (m.sagoma) {
      m.sagoma.visible = !!m.dita.joints.wrist?.visible;
      for (const [n, o] of m.ossa || []) { const j = m.dita.joints[n]; if (j?.visible) { o.position.copy(j.position); o.quaternion.copy(j.quaternion); } }
    }
    m.dita.updateWorldMatrix(true, true);
    const a = punto(m, "thumb-tip", V1), b = punto(m, "index-finger-tip", V2); m.viste = !!(a && b);
    if (m.viste) { m.stretta = a.distanceTo(b); (m.presa ??= new THREE.Vector3()).copy(a).lerp(b, 0.5); (m.indice ??= new THREE.Vector3()).copy(b); }
  }

  // --- pannelli ---
  const mini = new Pannello(0.13, 0.05, 416, 160), tavolozza = new Pannello(0.2, 0.25, 640, 800), grande = new Pannello(1.2, 0.68, 1200, 680); scena.add(grande.mesh); scena.add(tavolozza.mesh); scena.add(mini.mesh);
  const avviso = new Pannello(0.52, 0.09, 1040, 180), etichetta = new Pannello(0.17, 0.056, 544, 180); for (const p of [avviso, etichetta]) { p.mesh.visible = false; p.mesh.renderOrder = 40; scena.add(p.mesh); } avviso.mesh.material.depthTest = false; avviso.mesh.renderOrder = 70;
  tavolozza.alto = 0.25; mini.alto = 0.05; tavolozza.mesh.scale.setScalar(0.92);
  // l'orologio al polso, nello stesso stile della mano, e il fascio di luce che proietta la tavolozza
  const orologio = new THREE.Group(), quadrante = new THREE.MeshBasicMaterial({ color: "#fff1dc" });
  { const cint = new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0065, 10, 40), pelle), cassa = new THREE.Mesh(new THREE.CylinderGeometry(0.0185, 0.0205, 0.009, 28), pelle), vetro = new THREE.Mesh(new THREE.CircleGeometry(0.0145, 28).rotateX(-Math.PI / 2), quadrante);
    cint.scale.set(1, 0.8, 2.1); cassa.position.y = 0.0285; vetro.position.y = 0.0335; orologio.add(cint, cassa, vetro); cint.renderOrder = cassa.renderOrder = 6; vetro.renderOrder = 7; orologio.visible = false; scena.add(orologio); }
  const raggi = new THREE.BufferGeometry(); raggi.setAttribute("position", new THREE.BufferAttribute(new Float32Array(15), 3)); raggi.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1]);
  const fascio = new THREE.Mesh(raggi, new THREE.MeshBasicMaterial({ color: "#fff1dc", transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); fascio.frustumCulled = false; fascio.visible = false; scena.add(fascio);
  // i barattoli: la parte stretta (3 cm) sta nella mano, la bocca svasata sporge sopra il pugno
  const plastica = new THREE.MeshLambertMaterial({ color: "#d9cff2", emissive: "#3a2d5c" }), liquido = new THREE.MeshLambertMaterial(), acqua = new THREE.MeshLambertMaterial({ color: "#6fd0ff", emissive: "#1d5f86" });
  const vetroChiaro = pelle.clone(); vetroChiaro.fragmentShader = pelle.fragmentShader.replace("mix(0.42, 0.95, bordo)", "mix(0.06, 0.8, bordo)"); // trasparente, per vedere il livello
  function barattolo(dentro) {
    const g = new THREE.Group(), tornio = (p, m, o = 0) => { const x = new THREE.Mesh(new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 28), m); x.renderOrder = o; g.add(x); };
    // il liquido viene ritagliato all'altezza giusta: quattro quinti del pieno stanno nella bocca larga, la parte che si vede sopra la mano
    const pieno = new THREE.Mesh(new THREE.BufferGeometry(), dentro); g.add(pieno); let visto = -1;
    g.livello = (k) => {
      k = Math.round(k * 80) / 80; if (k === visto) return; visto = k; pieno.visible = k > 0; if (!k) return;
      const y = k > 0.2 ? 0.036 + (k - 0.2) / 0.8 * 0.038 : -0.052 + k / 0.2 * 0.088, p = [[0, -0.052], [0.0125, -0.052]];
      if (y <= 0.036) p.push([0.0125, y]); else { p.push([0.0125, 0.036]); if (y <= 0.054) p.push([0.0125 + (y - 0.036) / 0.018 * 0.0155, y]); else p.push([0.028, 0.054], [0.028, y]); } p.push([0, y]);
      pieno.geometry.dispose(); pieno.geometry = new THREE.LatheGeometry(p.map(([r, z]) => new THREE.Vector2(r, z)), 28);
    };
    g.livello(1);
    tornio([[0, -0.058], [0.0145, -0.058], [0.016, -0.055], [0.016, 0.036], [0.032, 0.053], [0.032, 0.082]], vetroChiaro, 6);
    for (const [r, y] of [[0.032, 0.082], [0.016, -0.056]]) { const b = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0028, 8, 32).rotateX(Math.PI / 2), plastica); b.position.y = y; g.add(b); }
    g.visible = false; scena.add(g); return g;
  }
  const tanica = barattolo(liquido), secchio = barattolo(acqua);
  const perdite = [0, 1, 2].map(() => { const g = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 6), liquido); g.visible = false; scena.add(g); return g; });
  const cerchio = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 8, 64).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#fff1dc", transparent: true, opacity: 0.55 })); cerchio.visible = false; scena.add(cerchio);
  // tutto segue il pugno: A lungo il manico, F verso le nocche, W verso il palmo, C centro del pugno
  const A = new THREE.Vector3(), F = new THREE.Vector3(), C = new THREE.Vector3(), Z = new THREE.Vector3(), Y = new THREE.Vector3(), W = new THREE.Vector3(), K = new THREE.Matrix4(), QR = new THREE.Quaternion(), QS = new THREE.Quaternion(), ALTO = new THREE.Vector3(0, 1, 0), POLSO = new THREE.Vector3();
  function impugna(m, pan, testa, dt, subito) {
    const nuda = !!m.input.hand, liscio = subito ? 1 : 1 - Math.exp(-dt * 20);
    if (nuda) {
      const ind = punto(m, "index-finger-phalanx-proximal", A), mig = punto(m, "pinky-finger-phalanx-proximal", Z), med = punto(m, "middle-finger-phalanx-proximal", C), pol = punto(m, "wrist", POLSO); if (!ind || !mig || !med || !pol) return;
      F.copy(med).sub(pol); A.sub(Z).normalize(); F.addScaledVector(A, -F.dot(A)).normalize(); W.crossVectors(F, A).multiplyScalar(m.lato === "left" ? 1 : -1); C.addScaledVector(W, 0.03).addScaledVector(F, -0.004);
    } else {
      m.raggio.getWorldPosition(C); m.raggio.getWorldQuaternion(QS); A.set(0, 1, 0).applyQuaternion(QS); F.set(0, 0, -1).applyQuaternion(QS); W.set(m.lato === "left" ? 1 : -1, 0, 0).applyQuaternion(QS);
    }
    tanica.visible = pan === tavolozza;
    tanica.position.lerp(C, liscio); tanica.quaternion.slerp(QS.setFromRotationMatrix(K.makeBasis(W, A, Z.crossVectors(W, A))), liscio); tanica.updateMatrixWorld();
    if (!nuda) return;
    orologio.visible = true; quadrante.color.set(COLORI[S ? S.turno % S.O.n : 0]).lerp(BIANCO, 0.35);
    Y.copy(W).negate(); orologio.quaternion.slerp(QS.setFromRotationMatrix(K.makeBasis(Z.crossVectors(Y, F), Y, F)), liscio); orologio.position.lerp(POLSO.addScaledVector(F, -0.014), liscio); orologio.updateMatrixWorld();
    const t = 0.62; Z.copy(F).multiplyScalar(-Math.cos(t)).addScaledVector(A, Math.sin(t)); Y.copy(A).multiplyScalar(Math.cos(t)).addScaledVector(F, Math.sin(t)); C.addScaledVector(A, 0.1).addScaledVector(F, 0.09).addScaledVector(W, -0.09);
    QR.setFromRotationMatrix(K.makeBasis(W.crossVectors(Y, Z), Y, Z)); QS.setFromRotationMatrix(K.lookAt(testa, C, ALTO)); QR.slerp(QS, 0.45);
    C.addScaledVector(Y.set(0, 1, 0).applyQuaternion(QR), pan.alto / 2 * pan.mesh.scale.y);
    pan.mesh.position.lerp(C, liscio); pan.mesh.quaternion.slerp(QR, liscio); pan.mesh.updateMatrixWorld();
    const lx = pan === mini ? 0.065 : 0.1, ly = pan.alto / 2, v = raggi.attributes.position; v.setXYZ(0, ...orologio.localToWorld(Y.set(0, 0.034, 0)).toArray());
    [[-lx, -ly], [lx, -ly], [lx, ly], [-lx, ly]].forEach(([x, y], i) => v.setXYZ(i + 1, ...pan.mesh.localToWorld(Y.set(x * 0.94, y * 0.96, -0.001)).toArray())); v.needsUpdate = true; fascio.visible = pan.mesh.visible;
  }
  const BIANCO = new THREE.Color("#ffffff");
  const disegnaMini = () => mini.disegna("m", () => { const su = mini.tasto("r", 0, 0, 416, 160, () => { posa = true; }); mini.riquadro(0, 0, 416, 160, 44, su ? "#fff1dc" : "#54447f"); mini.scritta("Ricentra", 208, 84, 64, su ? "#1f1733" : "#fff1dc"); });
  const aiuti = () => S?.O.aiuti !== 0;
  const tempo = () => { const s = Math.ceil((S?.resta || 0) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  function disegnaTavolozza() {
    const p = tavolozza, sec = Math.ceil((S?.resta || 0) / 1000);
    p.disegna([parola?.p, tempo(), tinta, spessore, gomma, S?.pausa, rete, S?.turno, !colore, bucato, S?.rubati, S?.O.aiuti, performance.now() < sicuro, ruota, tieni ? Math.round(tieni.t * 30) + (tieni.fatto ? "f" : "") : ""].join(), () => {
      p.riquadro(0, 0, 640, 800, 48, COLORI[S.turno % S.O.n]); p.riquadro(8, 8, 624, 784, 41, "#3a2d5c");
      p.scritta(parola?.p ?? "", 320, 72, 72, "#fff1dc", 600, 580);
      p.scritta(rete !== "collegato" ? "TV scollegata" : S?.pausa ? "In pausa" : bucato && aiuti() ? "Buco! Tappalo con l'indice" : !colore && aiuti() ? "Colore finito: intingi l'indice!" : `${tempo()}  ·  ${parola?.punti ?? 0} ${parola?.punti === 1 ? "punto" : "punti"}`, 320, 145, 40, sec <= 10 || (aiuti() && (!colore || bucato)) ? "#ffd23f" : "#cfc3ea", 500);
      TINTE.forEach((c, i) => {
        const x = 38 + (i % 6) * 95, y = 190 + Math.floor(i / 6) * 102, qui = libero(i), su = qui && p.tasto("c" + i, x, y, 90, 96, () => { cambiaTinta(i); gomma = false; });
        if (!qui) { p.riquadro(x + 8, y + 11, 74, 74, 22, "#1f1733"); p.x.strokeStyle = "#7c69ad"; p.x.lineWidth = 7; p.x.lineCap = "round"; p.x.beginPath(); p.x.moveTo(x + 31, y + 34); p.x.lineTo(x + 59, y + 62); p.x.moveTo(x + 59, y + 34); p.x.lineTo(x + 31, y + 62); p.x.stroke(); return; }
        if (!gomma && i === tinta) p.riquadro(x, y + 3, 90, 90, 30, "#fff1dc"); else if (su) p.riquadro(x, y + 3, 90, 90, 30, "#7c69ad");
        p.riquadro(x + 8, y + 11, 74, 74, 22, i === NERO ? "#b9add6" : "#1f1733"); p.riquadro(x + 12, y + 15, 66, 66, 19, c);
      });
      SPESSORI.forEach((_, i) => {
        const x = 40 + i * 114, su = p.tasto("s" + i, x, 412, 104, 104, () => { spessore = i; gomma = false; });
        p.riquadro(x, 412, 104, 104, 30, !gomma && i === spessore ? "#fff1dc" : su ? "#7c69ad" : "#54447f");
        p.x.fillStyle = !gomma && i === spessore ? "#1f1733" : "#fff1dc"; p.x.beginPath(); p.x.arc(x + 52, 464, [9, 19, 36][i], 0, 7); p.x.fill();
      });
      const b = (id, s, x, y, w, f, on) => { const su = p.tasto(id, x, y, w, 104, f); p.riquadro(x, y, w, 104, 30, on ? "#fff1dc" : su ? "#7c69ad" : "#54447f"); p.scritta(s, x + w / 2, y + 54, 40, on ? "#1f1733" : "#fff1dc", 600, w - 24); };
      b("g", "Gomma", 382, 412, 218, () => gomma = !gomma, gomma);
      { const su = p.tasto("r", 40, 530, 560, 104, () => { tieni = { t: 0, fatto: false }; }), k = tieni ? Math.min(1, Math.max(0, tieni.t - 0.12) / (PIENO - 0.12)) : 0, scuro = ruota ? "#1f1733" : "#fff1dc";
        p.riquadro(40, 530, 560, 104, 30, ruota ? "#fff1dc" : su ? "#7c69ad" : "#54447f");
        if (k > 0) { p.x.save(); p.x.beginPath(); p.x.roundRect(40, 530, 560, 104, 30); p.x.clip(); p.x.fillStyle = "#ffbc2b"; p.x.fillRect(40, 530, 560 * k, 104); p.x.restore(); }
        p.scritta(ruota ? "Rotazione accesa" : "Ruota", 320, 568, 40, k > 0.5 ? "#1f1733" : scuro, 600, 520); p.scritta(tieni?.fatto ? "Raddrizzato" : "tieni premuto per raddrizzare", 320, 608, 26, k > 0.5 || ruota ? "#1f1733" : "#cfc3ea", 500, 520); }
      b("x", performance.now() < sicuro ? "Sicuro?" : "Cancella tutto", 40, 648, 332, () => { if (performance.now() < sicuro) { sicuro = 0; cancellaTutto(); } else sicuro = performance.now() + 2500; }, performance.now() < sicuro);
      b("m", "Mano", 382, 648, 218, () => { destra = destra === "right" ? "left" : "right"; salva("mancino", destra === "left"); });
    });
  }
  function disegnaGrande() {
    const p = grande, a = S ? S.turno % S.O.n : 0, nome = S?.squadre[a].nome, k = COLORI[a];
    const base = (t, s) => { p.riquadro(0, 0, 1200, 680, 60, S && S.fase !== "attesa" && S.fase !== "finale" ? k : "#54447f"); p.riquadro(12, 12, 1176, 656, 50, "#3a2d5c"); p.scritta(t, 600, 120, 84, "#fff1dc", 600, 1100); if (s) p.scritta(s, 600, 215, 46, "#cfc3ea", 500, 1100); };
    const modo = rete !== "collegato" ? "rete" : !S || S.fase === "attesa" ? "attesa" : S.fase === "gioco" ? (offerta ? "scelta" : "") : S.fase;
    grande.mesh.visible = !!modo && !(modo === "rete" && parola); if (!grande.mesh.visible) return;
    p.disegna([modo, nome, offerta, S?.iniziato && tempo(), aMani(), S?.parole.length].join(), () => {
      if (modo === "rete") base("Mi ricollego alla TV…", "Resta con il visore acceso, ci penso io.");
      if (modo === "attesa") base("Tutto pronto", "Dal telefono, ingranaggio e poi «Inizia».");
      if (modo === "esito") base(S.O.parole > 1 ? "Turno finito!" : { ok: "Indovinata!", passa: "Turno finito" }[S.motivo] || "Tempo scaduto!", "Togli il visore e passalo all'altra squadra.");
      if (modo === "finale") base("Partita finita", "Il risultato è sulla TV.");
      if (modo === "pronto") {
        base(`Tocca a ${nome}`, aMani() ? "Punta il pulsante con la mano e unisci pollice e indice." : "Le parole le vedi solo tu. Punta il pulsante e premi il grilletto.");
        const su = p.tasto("pronto", 330, 330, 540, 190, () => filo.invia({ t: "pronto" })); p.riquadro(330, 330, 540, 190, 60, su ? "#fff1dc" : k); p.scritta("Sono pronto", 600, 428, 74, "#1f1733");
      }
      if (modo === "scelta") {
        base(S.O.parole > 1 ? `Parola ${S.parole.length + 1} di ${S.O.parole}` : "Scegli cosa disegnare", S.iniziato ? `Il tempo corre: ${tempo()}` : "Il tempo parte quando scegli.");
        offerta.forEach((w, i) => {
          const x = 50 + i * 375, su = p.tasto("w" + i, x, 280, 350, 340, () => scegli(i));
          p.riquadro(x, 280, 350, 340, 50, su ? k : "#fff1dc");
          const righe = w.length > 11 && w.includes(" ") ? spezza(w) : [w];
          righe.forEach((r, j) => p.scritta(r, x + 175, 410 + (j - (righe.length - 1) / 2) * 62, 62, "#1f1733", 600, 310));
          p.scritta(`${S.O["p" + i]} ${S.O["p" + i] === 1 ? "punto" : "punti"}`, x + 175, 560, 42, "#5b4a86", 600);
        });
      }
    });
  }
  const spezza = (w) => { const p = w.split(" "); let m = 1, best = 99; for (let i = 1; i < p.length; i++) { const d = Math.abs(p.slice(0, i).join(" ").length - p.slice(i).join(" ").length); if (d < best) { best = d; m = i; } } return [p.slice(0, m).join(" "), p.slice(m).join(" ")]; };

  // --- ciclo ---
  const ray = new THREE.Raycaster(), P = new THREE.Vector3(), PL = new THREE.Vector3(), centroD = new THREE.Vector3(), VA = new THREE.Vector3(), scatola = new THREE.Box3(), O = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(-0.55, 0, 0), QT = new THREE.Quaternion().setFromEuler(E);
  // rotazione libera: di lato gira, in su e in giù inclina, girando il polso ruota sul piano di chi guarda
  const QM = new THREE.Quaternion(), QF = new THREE.Quaternion(), M1 = new THREE.Vector3(), M2 = new THREE.Vector3(), SALE = new THREE.Vector3(0, 1, 0), liscio = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  function prendi(p, sguardo) { const a = new THREE.Vector3(0, 0, -1).applyQuaternion(sguardo).setY(0).normalize(); manico = { da: p.clone(), p: p.clone(), q: null, avanti: a, destra: new THREE.Vector3(-a.z, 0, a.x), modo: null, polso: 0, mL: 0, mS: 0, c: disegno.gruppo.localToWorld(disegno.scatola(new THREE.Box3()).getCenter(new THREE.Vector3())) }; }
  function giraConLaMano(p, q, dt) {
    const m = manico, k = 1 - Math.exp(-dt * 18); m.q ??= q.clone(); M1.copy(m.p); m.p.lerp(p, k); M1.subVectors(m.p, M1); QF.copy(m.q).invert(); m.q.slerp(q, k); QF.premultiply(m.q); if (QF.w < 0) QF.set(-QF.x, -QF.y, -QF.z, -QF.w);
    const torce = 2 * Math.atan2(M2.set(QF.x, QF.y, QF.z).dot(m.avanti), QF.w); if (M1.length() > 0.2 || Math.abs(torce) > 0.6) return; m.polso += torce;
    // all'inizio della presa si capisce se si sta spostando la mano o girando il polso; l'altro movimento non conta finché non si lascia
    if (!m.modo) { if (m.da.distanceTo(m.p) > 0.015) m.modo = "muovi"; else if (Math.abs(m.polso) > 0.2) m.modo = "polso"; else return; }
    if (m.modo === "polso") QM.setFromAxisAngle(m.avanti, torce * 1.4);
    else { // le piccole sbavature nell'altra direzione vengono ignorate
      const x = M1.dot(m.destra), y = M1.y, cala = Math.exp(-dt * 6); m.mL = m.mL * cala + Math.abs(x); m.mS = m.mS * cala + Math.abs(y);
      QM.setFromAxisAngle(SALE, x * 14 * liscio((m.mL / (m.mS + 1e-6) - 0.2) / 0.35)).multiply(QF.setFromAxisAngle(m.destra, -y * 14 * liscio((m.mS / (m.mL + 1e-6) - 0.2) / 0.35)));
    }
    disegno.ruota(m.c, QM); mosso = true;
  }

  let prima = 0, inviato = 0, attesaGiro = 0, toccato = false, ultimoPan = null, fuori = 0, intinto = false, onda = 0, schizzo = 0, versoSe = false, fatto = false, nato = 0, chiusaDa = 0, mossa = 0, verdetto = { v: 0, t: 0, fatto: false }, ticTinta = 0, passate = new Map();
  render.setAnimationLoop((ora, quadro) => {
    if (!render.xr.isPresenting) return;
    const dt = Math.min(0.1, (ora - prima) / 1000); prima = ora;
    // il centro della testa: la telecamera di three.js, a questo punto, è ancora quella dell'occhio sinistro
    const capo = quadro?.getViewerPose(render.xr.getReferenceSpace())?.transform; if (capo) { testa.copy(capo.position); testaQ.copy(capo.orientation); }
    // se la finestra resta fuori dalla vista (visore tolto e rimesso), torna davanti da sola
    if (grande.mesh.visible) {
      D.set(0, 0, -1).applyQuaternion(testaQ).setY(0).normalize(); V1.copy(grande.mesh.position).sub(testa).setY(0); const lontana = V1.length();
      fuori = D.dot(V1.normalize()) < 0.55 || lontana > 2.3 || lontana < 0.5 || Math.abs(grande.mesh.position.y - testa.y) > 0.7 ? fuori + dt : 0; if (fuori > 1.5) { posa = true; fuori = 0; }
    }
    if (posa && testa.lengthSq() > 0.01) { // il pannello grande compare davanti agli occhi
      posa = false; D.set(0, 0, -1).applyQuaternion(testaQ).setY(0); if (D.lengthSq() < 0.01) D.set(0, 0, -1); D.normalize();
      grande.mesh.position.copy(testa).addScaledVector(D, 1.25); grande.mesh.position.y = Math.max(0.8, testa.y - 0.08); grande.mesh.lookAt(testa.x, grande.mesh.position.y, testa.z);
    }
    const penna = mani.find((m) => m.input && m.lato === destra) || mani.find((m) => m.input), altra = mani.find((m) => m.input && m !== penna);
    const disegna = puoDisegnare() && !fuga; if (penna?.input.hand) leggiDita(penna);
    if (altra?.input.hand) { altra.libera = !!(penna?.input.hand && pollice(penna)); tieniForma(altra, penna?.input.hand ? penna : null, dt); leggiDita(altra); }
    const dopo = fulmine ? performance.now() - fulmine : -1; // il fulmine: due secondi di sfarfallio, poi la tavolozza sparisce
    tavolozza.mesh.visible = !!altra && !!parola && (dopo < 0 || (dopo < 2000 && Math.sin(dopo / 37) + Math.sin(dopo / 91) > dopo / 1300 - 0.9));
    mini.mesh.visible = !!altra && !parola && grande.mesh.visible;
    const pan = mini.mesh.visible ? mini : tavolozza, cambiato = pan !== ultimoPan; ultimoPan = pan;
    orologio.visible = fascio.visible = tanica.visible = false;
    const tiene = !!altra && (pan.mesh.visible || !!parola); if (tiene) impugna(altra, pan, testa, dt, cambiato || !altra.impugnata); if (altra) altra.impugnata = tiene;
    viviDispetti(dt, ora, penna, altra, disegna, dopo);
    coloreVisto += (colore - coloreVisto) * (1 - Math.exp(-dt * 9)); if (Math.abs(colore - coloreVisto) < 0.004) coloreVisto = colore; tanica.livello(coloreVisto); liquido.color.set(TINTE[tinta]); liquido.emissive.copy(liquido.color).multiplyScalar(0.35);
    onda = Math.max(0, onda - dt * 2.5); tanica.scale.setScalar(1 + onda * 0.12 + (!colore ? 0.05 + 0.05 * Math.sin(ora / 110) : 0)); if (tanica.visible) tanica.updateMatrixWorld();
    if (altra && !altra.input.hand) { altra.raggio.getWorldPosition(P); altra.raggio.getWorldQuaternion(Q); pan.mesh.position.set(0, pan === mini ? 0.06 : 0.1, -0.12).applyQuaternion(Q).add(P); pan.mesh.quaternion.copy(Q).multiply(QT); pan.mesh.updateMatrixWorld(); }
    for (const m of mani) { m.penna.visible = m === penna; m.asta.visible = !m.input?.hand; m.linea.visible = false; }
    disegnaGrande(); if (tavolozza.mesh.visible) disegnaTavolozza(); if (mini.mesh.visible) disegnaMini();
    if (penna) {
      penna.raggio.updateWorldMatrix(true, true); penna.raggio.getWorldPosition(O); penna.raggio.getWorldQuaternion(Q); D.set(0, 0, -1).applyQuaternion(Q); ray.set(O, D);
      const r = ruota ? 0.01 : gomma ? GOMMA : Math.max(0.006, SPESSORI[spessore]); penna.punta.scale.setScalar(r); penna.punta.material.color.set(gomma || ruota ? "#fff1dc" : TINTE[tinta]);
      const mano = !!penna.input.hand; let tasto = null, pann = null, vicino = false;
      if (!mano) penna.punta.position.set(0, 0, -0.07);
      else if (penna.viste) { penna.punta.position.copy(penna.raggio.worldToLocal(P.copy(penna.presa))); penna.punta.updateWorldMatrix(false, false); }
      // intingere: la punta dell'indice (o della penna) scende nella bocca della tanica
      let inTanica = false, dTanica = 9;
      if (tanica.visible && (!mano || penna.viste)) {
        const q = tanica.worldToLocal(V1.copy(mano ? penna.indice : penna.punta.getWorldPosition(V2))), lato = Math.hypot(q.x, q.z); dTanica = Math.hypot(lato, q.y - 0.075); inTanica = lato < 0.055 && q.y > -0.03 && q.y < 0.15;
        if (!intinto && !attivo && lato < 0.038 && q.y < 0.076 && q.y > 0) { intinto = true; if (bucato) { bucato = false; finitoDispetto("buco"); annuncia("Buco tappato!", 1800); } if (colore < 1) { colore = Math.min(1, colore + 1 / (S?.O.immersioni || 4)); onda = 1; suono(260 + colore * 260, 620 + colore * 500, 0.14); vibra(penna, 0.6, 50); } }
        else if (intinto && (lato > 0.052 || q.y > 0.094)) intinto = false;
      } else intinto = false;
      const LX = pan === mini ? 0.13 : 0.2, LY = pan.alto;
      // con le dita la tavolozza si tocca con la punta dell'indice
      if (mano && penna.viste && !attivo && !gesto && !inTanica && pan.mesh.visible) {
        const q = pan.mesh.worldToLocal(V1.copy(penna.indice)), dentro = Math.abs(q.x) < LX / 2 + 0.015 && Math.abs(q.y) < LY / 2 + 0.015 && Math.abs(q.z) < 0.07;
        if (dentro) { vicino = true; pann = pan; tasto = pan.trova({ x: q.x / LX + 0.5, y: q.y / LY + 0.5 });
          if (q.z < 0.008 && !toccato) { toccato = true; tasto?.azione(); } }
        if (!dentro || q.z > 0.02) toccato = false;
      }
      if (!attivo && !gesto) for (const p of [tavolozza, mini, grande]) {
        if (!p.mesh.visible || pann || (mano && p !== grande)) continue; ray.far = p === grande ? 6 : 0.45; const h = ray.intersectObject(p.mesh, false)[0];
        if (h) { pann = p; tasto = p.trova(h.uv); penna.linea.visible = true; penna.linea.scale.z = h.distance; }
      }
      for (const p of [tavolozza, mini, grande]) { const id = p === pann ? tasto?.id ?? null : null; if (id !== p.sopra) { p.sopra = id; if (id) vibra(penna, 0.15, 12); } }
      const chiusa = mano && penna.viste && pugno(penna); chiusaDa = chiusa ? chiusaDa + dt : 0; if (chiusa && attivo) { const t = attivo; if (ora - nato < 350) { fineTratto(); togli(t); } else if (chiusaDa > 0.2) fineTratto(); }
      // il tasto Ruota tenuto premuto si riempie: quando è pieno raddrizza, se si lascia prima vale come tocco
      if (tieni) {
        const resta = pann === tavolozza && tasto?.id === "r" && (vicino ? toccato : penna.premuto);
        if (!resta) { if (!tieni.fatto) cambiaRuota(); tieni = null; } else if (!tieni.fatto && (tieni.t += dt) >= PIENO) { tieni.fatto = true; raddrizza(); vibra(penna, 0.7, 60); }
      }
      const tocco = ruota || (pann && !attivo && !gesto) ? 0.016 : (S?.O.pizzico || 10) / 1000;
      const b = mano ? [] : penna.input.gamepad?.buttons || [], g = !mano ? b[0]?.value || 0 : !penna.viste ? 0 : penna.stretta < tocco ? 1 : penna.stretta < tocco + (manico ? 0.014 : 0.007) ? 0.35 : 0, era = penna.premuto; penna.premuto = era ? g > 0.25 : g > 0.45;
      penna.punta.getWorldPosition(P); PL.copy(P); disegno.gruppo.worldToLocal(PL);
      // con il palmo o le dita rivolti verso di sé non si disegna: è la posizione del menu del visore
      if (mano) { const t = telaio(penna); versoSe = t.ok && (t.palmo > (versoSe ? 0.35 : 0.5) || t.dita > (versoSe ? 0.35 : 0.5)); } else versoSe = false;
      // gesti: palmo aperto in avanti = allontana e avvicina; barattolo pompato tre volte = acqua; dito medio = scatto d'artista
      const vicinoTav = (pan.mesh.visible && P.distanceTo(pan.mesh.position) < 0.22) || dTanica < 0.15, puo = disegna && !attivo && !gesto && !manico && disegno.tratti.size > 0;
      let vuole = !puo || verdetto.v ? null : mano ? (penna.viste && penna.telaio.ok ? gestoMano(penna, giro?.tipo) : null) : (penna.input.gamepad?.buttons[1]?.value || 0) > 0.5 ? "gira" : null;
      if (vicinoTav && !giro && vuole !== "pompa") vuole = null; if (vuole === "medio" && bersaglio()) vuole = null;
      if (vuole !== "medio") fatto = false;
      { const c = mano && penna.telaio?.ok ? penna.telaio.C : null; if (c) { mossa += ((ultimaC.distanceTo(c) / Math.max(dt, 0.001)) - mossa) * (1 - Math.exp(-dt * 14)); ultimaC.copy(c); } } // velocità della mano
      attesaGiro = vuole === (giro?.tipo ?? null) || (vuole === "medio" && fatto) ? 0 : attesaGiro + dt;
      if (vuole === "pompa" && !giro && mossa > 0.18) attesaGiro = 0; // il barattolo compare solo se la mano resta ferma un attimo
      if (attesaGiro > (!mano ? 0 : giro ? 0.3 : vuole === "medio" ? 0.45 : vuole === "pompa" ? 0.35 : 0.2)) {
        attesaGiro = 0; if (giro) mosso = true; giro = null;
        if (vuole === "medio") { fatto = true; scatto(); } else if (vuole) { D.set(0, 0, -1).applyQuaternion(testaQ).setY(0).normalize(); giro = { tipo: vuole, avanti: D.clone(), colpi: 0, verso: 0, estremo: null, quando: ora, mano: new THREE.Vector3().copy(mano ? punto(penna, "index-finger-phalanx-proximal", V1) || P : O) }; vibra(penna); }
      }
      if (giro && (!disegna || !disegno.tratti.size)) giro = null;
      const assi = !mano && puo ? penna.input.gamepad?.axes || [] : [], sx = Math.abs(assi[2] || 0) > 0.25 ? assi[2] : 0, sy = Math.abs(assi[3] || 0) > 0.25 ? assi[3] : 0;
      secchio.visible = giro?.tipo === "pompa" && penna.telaio.ok;
      if (secchio.visible) { // conta le pompate: avvicina e allontana, tre volte
        const t = penna.telaio, l = 1 - Math.exp(-dt * 22); secchio.position.copy(t.C); secchio.quaternion.slerp(QS.setFromRotationMatrix(K.makeBasis(t.W, t.A, Z.crossVectors(t.W, t.A))), giro.estremo === null ? 1 : l);
        const s = V2.copy(t.C).sub(testa).dot(giro.avanti); giro.estremo ??= s; schizzo = Math.max(0, schizzo - dt * 4); secchio.scale.setScalar(1 + schizzo * 0.14 + giro.colpi * 0.03);
        const passo = s - giro.estremo; if (giro.verso >= 0 ? passo > 0 : passo < 0) giro.estremo = s; // si continua nello stesso verso
        if (giro.verso >= 0 ? passo < -0.05 : passo > 0.05) { giro.verso = passo < 0 ? -1 : 1; giro.estremo = s; giro.quando = ora; schizzo = 1; if (giro.verso > 0) giro.colpi++; if (giro.colpi < 3) fruscio(0.16, 0.12); }
        if (ora - giro.quando > 1600) { giro.colpi = 0; giro.verso = 0; giro.estremo = s; giro.quando = ora; }
        if (giro.colpi >= 3) { getta(secchio.localToWorld(V2.set(0, 0.08, 0))); giro = null; secchio.visible = false; }
      } else if (giro || sx || sy) {
        disegno.gruppo.localToWorld(disegno.scatola(scatola).getCenter(centroD));
        // "avanti" e "destra" (D) dipendono dallo sguardo all'inizio del gesto, non da dove è finito il disegno
        if (giro) giro.avanti.lerp(V1.set(0, 0, -1).applyQuaternion(testaQ).setY(0).normalize(), 1 - Math.exp(-dt * 3)).normalize(); // se ci si gira durante il gesto, la direzione segue
        const avanti = giro ? VA.copy(giro.avanti) : VA.set(0, 0, -1).applyQuaternion(testaQ).setY(0).normalize(); D.set(-avanti.z, 0, avanti.x);
        let angolo = sx * 2.4 * dt, passo = -sy * 1.4 * dt; const ora2 = giro && (mano ? punto(penna, "index-finger-phalanx-proximal", V1) : V1.copy(O));
        if (ora2) {
          V2.copy(giro.mano); giro.mano.lerp(ora2, 1 - Math.exp(-dt * 18)); const d = V2.subVectors(giro.mano, V2), svelto = Math.min(1, d.length() / Math.max(dt, 0.001) / 0.5); // più la mano è veloce, più rende: con calma si è precisi
          if (giro.tipo === "gira") { if (d.length() < 0.2) angolo += d.dot(D) * (15 + 6 * svelto); }
          else if (vuole === "spingi" && d.length() < 0.2) passo += d.dot(avanti) * (2.5 + 3 * svelto);
        }
        if (angolo) disegno.gira(centroD, angolo);
        if (passo) { // il disegno si allontana lungo la linea che lo unisce agli occhi, così nella vista non si sposta di lato
          V2.copy(centroD).sub(testa).setY(0); const lontano = V2.length(), arrivo = Math.min(5, Math.max(0.45, lontano + passo)), svelta = Math.abs(passo) + 2.5 * dt, nuovo = lontano + Math.min(svelta, Math.max(-svelta, arrivo - lontano));
          let lato = lontano > 0.2 ? Math.atan2(V2.dot(D), V2.dot(avanti)) : 0; // di quanto è fuori dal centro dello sguardo
          if (giro && Math.abs(lato) > 0.35) giro.centra = true; if (giro?.centra) lato *= Math.exp(-Math.abs(passo) * 5); // solo se è molto di lato torna al centro
          V2.copy(testa).addScaledVector(avanti, Math.cos(lato) * nuovo).addScaledVector(D, Math.sin(lato) * nuovo).setY(centroD.y).sub(centroD); disegno.sposta(V2); centroD.add(V2);
        }
        mosso = true;
      }
      if (ruota && !disegno.tratti.size) ruota = false;
      if (manico && (!penna.premuto || !ruota || !disegna || fuga || giro)) { manico = null; mosso = true; }
      if (manico) giraConLaMano(mano && punto(penna, "middle-finger-phalanx-proximal", V1) || V1.copy(O), mano ? QS.setFromRotationMatrix(K.makeBasis(penna.telaio.W, penna.telaio.A, Z.crossVectors(penna.telaio.W, penna.telaio.A))) : QS.copy(Q), dt);
      if (dritta) { // torna com'era quando è stato disegnato
        dritta.t = Math.min(1, dritta.t + dt / 0.35); const e = 1 - (1 - dritta.t) ** 3; QM.copy(dritta.da).slerp(QF.identity(), e).multiply(QF.copy(disegno.gruppo.quaternion).invert()); disegno.ruota(dritta.c, QM); mosso = true; if (dritta.t === 1 || !disegno.tratti.size) dritta = null;
      }
      cerchio.visible = !!((giro && giro.tipo !== "pompa") || sx || sy || (ruota && disegna && !fuga));
      if (cerchio.visible) { disegno.ingombro(scatola); scatola.getSize(V2); const largo = Math.max(0.15, Math.hypot(V2.x, V2.z) / 2 + 0.05); scatola.getCenter(cerchio.position); cerchio.position.y = scatola.min.y - 0.03; cerchio.scale.set(largo, 1, largo); cerchio.material.opacity = manico || giro ? 0.95 : 0.5; }
      if (giro) { penna.linea.visible = false; penna.punta.visible = false; } else penna.punta.visible = !versoSe;
      if (giro || verdetto.v || (bersaglio() && mano && pistola(penna).ok)) { /* mentre si fa un gesto non si disegna */ }
      else if (penna.premuto && !era && !chiusa && !(bersaglio() && !mano && spara(mirato(O, D)))) {
        if (pann) { if (tasto && !vicino) { vibra(penna, 0.6, 35); tasto.azione(); } }
        else if (disegna && !inTanica && !versoSe) ruota ? (!fuga && !dritta && prendi(mano && punto(penna, "middle-finger-phalanx-proximal", V1) || O, testaQ), vibra(penna, 0.4, 25)) : gomma ? (gesto = {}) : (nato = ora, iniziaTratto(PL));
      } else if (penna.premuto && disegna) { if (attivo) continua(PL, dt); }
      if (gesto && penna.premuto && !versoSe) { if (cancellaVicino(PL, gesto)) vibra(penna, 0.5, 40); }
      if ((!penna.premuto || !disegna || versoSe) && attivo) fineTratto();
      if (!penna.premuto && gesto) gesto = null;
      const giu = (i) => { const x = !!b[i]?.pressed, y = penna.su[i]; penna.su[i] = x; return x && !y; };
      if (giu(5) && disegna) { gomma = !gomma; vibra(penna); }
    }
    else cerchio.visible = secchio.visible = false;
    disegno.aggiorna(dt); effetti.aggiorna(dt); effetti.davanti(testa, testaQ, 2.1, 1.7);
    const cuore = S?.fase === "gioco" && S.iniziato && !S.pausa && rete === "collegato" ? batticuore(S.resta - Math.min(1000, performance.now() - ricevuto), S.O.allarme) : { forza: 0, battito: -1 }; effetti.cornice(cuore.forza, testa, testaQ);
    if (cuore.battito !== battito) { battito = cuore.battito; if (battito >= 0) { suono(70, 45, 0.18, 0.7); setTimeout(() => suono(58, 38, 0.2, 0.5), 200); mani.forEach((x) => vibra(x, 0.35, 50)); } }
    if (ora - inviato > 50) {
      inviato = ora; spedisci(); if (mosso) { mosso = false; inviaRotazione(); }
      if (penna && S?.fase === "gioco") filo.invia({ t: "h", p: testa.toArray().map(tre), q: testaQ.toArray().map(tre), m: P.toArray().map(tre), r: Q.toArray().map(tre), c: gomma ? "#fff1dc" : TINTE[tinta] });
    }
    if (!penna) { avviso.mesh.visible = false; }
    render.render(scena, cam);
  });
  const DX = new THREE.Vector3(), DY = new THREE.Vector3(), DP = new THREE.Vector3(), IQ = new THREE.Quaternion();
  // il piccione più vicino alla linea di mira, con 8 gradi di tolleranza (13 se c'è il mirino)
  function mirato(da, dir) { let m = null, best = S?.O.mirino ? 0.972 : 0.9903; for (const p of vivi()) { const k = DX.copy(p.p).sub(da).normalize().dot(dir); if (k > best) { best = k; m = p; } } return m; }
  function spara(preso) {
    if (audio) pew(audio, audio.destination, 0.45); filo.invia({ t: "pew" }); if (!preso) return true;
    effetti.scoppia(preso.p); effetti.piccioni[preso.i].visible = false; filo.invia({ t: "pic", i: preso.i, p: preso.p.toArray().map(tre), y: 0, f: 3 }); stormo = stormo.filter((p) => p !== preso); suono(900, 1500, 0.15, 0.2);
    if (!stormo.length) { finitoDispetto("piccione"); annuncia("Presi tutti!", 1800); } else annuncia(`Preso! Ne ${vivi().length === 1 ? "resta 1" : `restano ${vivi().length}`}`, 1500); return true;
  }
  function viviDispetti(dt, ora, penna, altra, disegna, dopo) {
    const adesso = performance.now(), fermo = !!S?.pausa;
    // colore impazzito
    if (S?.attivi?.colore > 0 && parola && !fermo && (ticTinta += dt) > 0.7) { ticTinta = 0; const l = TINTE.map((_, i) => i).filter((i) => i !== tinta && libero(i)); if (l.length) cambiaTinta(l[Math.floor(Math.random() * l.length)]); }
    // buco nel barattolo: un pieno se ne va in 12 secondi
    if (bucato && disegna) { const c = colore; colore = Math.max(0, colore - dt / 12); if (c > 0 && !colore) { fineTratto(); finito(); } }
    perdite.forEach((g, i) => { g.visible = bucato && tanica.visible && colore > 0; if (g.visible) { const k = (ora / 550 + i / 3) % 1; g.position.copy(tanica.localToWorld(DX.set(0.014, -0.045, 0.012))); g.position.y -= k * k * 0.55; g.scale.setScalar(1 - k * 0.4); } });
    // incendio
    if (fuochi && !fermo) {
      fuochi.t += dt; effetti.forza = Math.min(1, fuochi.t / S.O.dura_incendio); if ((fuochi.inviato += dt) > 0.4) { fuochi.inviato = 0; filo.invia({ t: "forza", k: tre(effetti.forza) }); }
      if (fuochi.t >= S.O.dura_incendio) { annuncia("Bruciato!", 2000); brucia(); }
    }
    // piccioni: appena uno si posa e sgancia, gli altri se ne vanno
    if (stormo.length && !fermo) {
      for (const pic of stormo) {
        pic.t += dt; const g = effetti.piccioni[pic.i]; DP.copy(pic.p); g.battito = 1; let f = 0;
        if (pic.fase === "arriva") { DX.copy(testa).addScaledVector(pic.d, 0.9).y += 0.4; const manca = DX.distanceTo(pic.p); pic.p.addScaledVector(DX.sub(pic.p).normalize(), Math.min(manca, dt * pic.v)); { // vola a zig zag, sempre meno man mano che arriva
            const z = Math.min(1, Math.max(0, (manca - 0.6) / 1.5)) * pic.v; pic.p.x -= pic.d.z * Math.cos(pic.t * 4.2 + pic.o) * z * 0.8 * dt; pic.p.z += pic.d.x * Math.cos(pic.t * 4.2 + pic.o) * z * 0.8 * dt; pic.p.y += Math.sin(pic.t * 5.3 + pic.o * 2) * z * 0.45 * dt; } if (manca < 0.08) { pic.fase = "sale"; pic.t = 0; } }
        else if (pic.fase === "sale") { DX.copy(testa).y += 0.24; pic.p.lerp(DX, 1 - Math.exp(-dt * 5)); if (pic.t > 1) { pic.fase = "posa"; pic.t = 0; } }
        else if (pic.fase === "posa") { f = 1; g.battito = 0; DX.copy(testa).y += 0.24; pic.p.lerp(DX, 1 - Math.exp(-dt * 16)); if (pic.t > 0.9) { for (const x of stormo) { x.fase = "parte"; x.t = 0; } cacca = { k: 0, t: 0, passate: 0, via: 0, inviato: 1 }; annuncia("Pulisciti: tre passate con la mano!", 3000, ""); suono(160, 60, 0.7, 0.35); } }
        else { f = 2; pic.p.addScaledVector(pic.d, -dt * 1.8).y += dt * 1.1; if (pic.t > 2.5) f = 4; }
        DX.copy(pic.p).sub(DP); if (DX.x * DX.x + DX.z * DX.z > 1e-7 && pic.fase !== "posa") pic.y = Math.atan2(DX.x, DX.z); else if (pic.fase === "posa") pic.y = Math.atan2(pic.d.x, pic.d.z);
        g.position.copy(pic.p); g.rotation.y = pic.y; g.visible = f < 4; if ((pic.inviato += dt) > 0.06 || f === 4) { pic.inviato = 0; filo.invia({ t: "pic", i: pic.i, p: pic.p.toArray().map(tre), y: tre(pic.y), f }); } pic.via = f === 4;
      }
      stormo = stormo.filter((p) => !p.via);
    }
    { // mira: una fila di puntini parte dall'indice e diventa gialla sul bersaglio
      let preso = null, vista = false; const c = colpoPistola;
      if (bersaglio() && penna && !fermo) {
        if (penna.input.hand) {
          const s = penna.viste ? pistola(penna) : PG; if (!penna.viste) s.ok = false;
          if (s.ok) {
            vista = true; (c.dir ??= s.dir.clone()).lerp(s.dir, c.max ? 1 - Math.exp(-dt * 16) : 1).normalize(); DY.copy(c.dir); DP.copy(s.da); preso = mirato(s.da, c.dir); if (preso) { c.mira = adesso; c.chi = preso; }
            c.max = Math.max(c.max * Math.exp(-dt * 0.25), s.pollice); if (s.pollice > c.max * 0.92 && s.pollice > 0.055) c.pronto = true;
            if (c.pronto && s.pollice < c.max * 0.8) { c.pronto = false; spara(adesso - c.mira < 350 && vivi().includes(c.chi) ? c.chi : null); } // conta la mira di un attimo prima: abbassando il pollice la mano si muove
          } else { c.pronto = false; c.max = 0; }
        } else { vista = true; penna.raggio.getWorldPosition(DP); preso = mirato(DP, DY.set(0, 0, -1).applyQuaternion(penna.raggio.getWorldQuaternion(IQ))); }
      } else c.max = 0;
      if (preso && !vivi().includes(preso)) preso = null;
      vista &&= !!S?.O.mirino; effetti.mira(vista ? DP : null, DY, preso ? preso.p.distanceTo(DP) - 0.15 : 6, !!preso); effetti.mirino.visible = vista && !!preso; if (preso) { effetti.mirino.position.copy(preso.p); effetti.mirino.lookAt(testa); }
    }
    // la fuga
    if (fuga && !disegno.tratti.size) fineFuga();
    if (fuga && !fermo) {
      const g = fuga, corre = g.fase === "via" && g.t > 0.9; g.t += dt; g.k = Math.min(1, g.t / 0.5); let y = Math.atan2(g.dir.x, g.dir.z) - (g.fase === "via" ? Math.cos(g.t * 2.1) * 0.75 * Math.min(1, g.t) : 0);
      if (corre) { g.s += dt * Math.min(3.6, 0.8 + (g.t - 0.9) * 2.6) * Math.max(0, 1 - g.s / 7.6); g.f += dt * 15; } else if (g.fase === "via") g.f += dt * 5;
      if (g.fase === "torna" || g.fase === "tirato") { y += g.fase === "torna" ? Math.PI : 0; g.f += dt * 17; g.s = Math.max(0, g.s - dt * (g.fase === "torna" ? 7 : 11)); }
      const zig = g.fase === "via" ? Math.sin(g.t * 2.1) * Math.min(0.5, g.s * 0.12) : 0, salto = Math.abs(Math.sin(g.f)) * 0.045 * g.k; DX.copy(g.da).addScaledVector(g.dir, g.s); DX.x += -g.dir.z * zig; DX.z += g.dir.x * zig; DX.y += salto; disegno.poni(DX.x, DX.y, DX.z); mosso = true;
      DP.copy(g.c).add(DX).sub(g.da); const dati = { x: tre(DP.x), z: tre(DP.z), h: tre(g.sotto + salto), l: g.largo, y: tre(y), f: tre(g.f), k: tre(g.k) }; effetti.corri(dati); // DP: centro del disegno adesso
      // la ragnatela: mano da ragno scossa avanti e indietro
      const nuda = penna?.input.hand, su = g.fase === "via" && penna && (nuda ? penna.viste && penna.telaio?.ok && ragno(penna, g.verso !== 0) : false);
      if (su) {
        const q = DY.copy(penna.telaio.C).sub(testa).dot(g.dir); g.estremo ??= q; g.ultima ||= adesso; const passo = q - g.estremo; if (g.verso >= 0 ? passo > 0 : passo < 0) g.estremo = q;
        if (g.verso >= 0 ? passo < -0.018 : passo > 0.018) { g.verso = passo < 0 ? -1 : 1; g.estremo = q; g.ultima = adesso; g.scosse++; soffio(audio, audio?.destination, 0.05, 0.15, 1800, 900); } if (adesso - g.ultima > 900) { g.scosse = 0; g.verso = 0; g.estremo = q; g.ultima = adesso; }
      } else if (g.fase === "via" && g.ultima && adesso - g.ultima > 900) { g.scosse = 0; g.verso = 0; g.estremo = null; g.ultima = 0; }
      if (g.fase === "via" && (g.scosse >= 4 || (penna && !nuda && penna.input.gamepad?.buttons[1]?.pressed)) && g.t > 0.6) { g.fase = "lancio"; g.t2 = 0; if (audio) thwip(audio, audio.destination, 0.6); }
      if (g.fase === "lancio" || g.fase === "tirato") {
        g.t2 += dt; const k = Math.min(1, g.t2 / 0.35); if (nuda && penna?.telaio?.ok) DY.copy(penna.telaio.C); else if (penna) penna.raggio.getWorldPosition(DY); effetti.tessi(DY, DP, k, g.raggio * 1.15); if (k === 1 && g.fase === "lancio") { g.fase = "tirato"; annuncia("Preso al volo!", 1800); }
        if (g.inviato + dt > 0.05) filo.invia({ t: "tela", da: DY.toArray().map(tre), a: DP.toArray().map(tre), k: tre(k), r: tre(g.raggio * 1.15) });
      }
      if ((g.inviato += dt) > 0.05) { g.inviato = 0; filo.invia({ t: "gambe", d: dati }); }
      if (g.fase === "via" && g.t > S.O.dura_fuga) { g.fase = "torna"; annuncia("Torna indietro da solo…", 1800); }
      if ((g.fase === "torna" || g.fase === "tirato") && g.s <= 0) fineFuga();
    }
    // la popò: cola, poi svanisce da sola o si pulisce passando la mano davanti agli occhi
    if (cacca && !fermo) {
      cacca.t += dt; cacca.k = Math.min(1, cacca.t / 1.6); IQ.copy(testaQ).invert();
      for (const m of mani) {
        const q = m.input && (m.input.hand ? punto(m, "middle-finger-phalanx-proximal", DP) : m.raggio.getWorldPosition(DP)); if (!q) { passate.delete(m); continue; }
        q.sub(testa).applyQuaternion(IQ); const davanti = q.z < -0.06 && q.z > -0.5 && Math.abs(q.x) < 0.34 && Math.abs(q.y) < 0.24, p = passate.get(m);
        // una passata = almeno 20 cm nello stesso verso; per la successiva si torna indietro o si toglie la mano
        if (!davanti) { passate.delete(m); continue; } if (!p || attivo) { passate.set(m, { x: q.x, da: q.x, verso: 0, fatta: false }); continue; }
        const dx = q.x - p.x; p.x = q.x; if (Math.abs(dx) > 0.001 && Math.sign(dx) !== p.verso) { p.torna = (p.torna || 0) + Math.abs(dx); if (!p.verso || p.torna > 0.03) { p.verso = Math.sign(dx); p.da = q.x; p.fatta = false; p.torna = 0; } } else p.torna = 0;
        if (!p.fatta && Math.abs(q.x - p.da) > 0.2) { p.fatta = true; cacca.passate++; suono(300, 700, 0.12, 0.15); }
      }
      cacca.via += (cacca.passate / 3 - cacca.via) * (1 - Math.exp(-dt * 9)); if (cacca.passate >= 3 && cacca.via > 0.97) cacca.via = 1; const dura = S.O.dura_piccione, a = Math.max(0, Math.min(1 - cacca.via, (dura - cacca.t) / 0.8)); effetti.sporco.k = cacca.k; effetti.sporco.a = Math.min(1, a);
      if ((cacca.inviato += dt) > 0.08 || a <= 0) { cacca.inviato = 0; filo.invia({ t: "cacca", k: a > 0 ? tre(cacca.k) : 0, a: tre(effetti.sporco.a) }); }
      if (a <= 0) { effetti.sporco.k = 0; cacca = null; finitoDispetto("piccione"); }
    }
    // entrambi i pollici in su = indovinata, in giù = passa: vanno tenuti mezzo secondo
    const pp = penna?.input.hand && altra?.input.hand && puoDisegnare() && S.O.pollici && !attivo ? [pollice(penna), pollice(altra)] : [0, 0], v = pp[0] === pp[1] ? pp[0] : 0;
    if (!v) { verdetto.v = 0; verdetto.t = 0; verdetto.fatto = false; } else { if (v !== verdetto.v) { verdetto.t = 0; verdetto.fatto = false; } verdetto.v = v; verdetto.t += dt; if (verdetto.t > 0.5 && !verdetto.fatto) { verdetto.fatto = true; filo.invia({ t: "verdetto", ok: v > 0 }); suono(v > 0 ? 500 : 350, v > 0 ? 1000 : 180, 0.3); } }
    // scritte: avviso davanti agli occhi e, dopo il fulmine, la parola sopra il polso
    const gesto2 = verdetto.v && verdetto.t > 0.1 && !verdetto.fatto, testoA = gesto2 ? (verdetto.v > 0 ? "Indovinata…" : "Passo…") : adesso < avvisoFino && parola ? avvisoT : ""; avviso.mesh.visible = !!testoA;
    if (testoA) {
      DX.set(0, -0.31, -0.8).applyQuaternion(testaQ).add(testa); if (avviso.nuovo !== testoA) { avviso.nuovo = testoA; if (!avviso.prima) avviso.mesh.position.copy(DX); } avviso.prima = true; avviso.mesh.position.lerp(DX, 1 - Math.exp(-dt * 7)); avviso.mesh.lookAt(testa);
      const k = gesto2 ? Math.round(Math.min(1, verdetto.t / 0.5) * 20) / 20 : 0; avviso.disegna(testoA + k, () => { avviso.riquadro(0, 0, 1040, 180, 60, "#ffd23f"); avviso.riquadro(9, 9, 1022, 162, 52, "#3a2d5c"); if (k) avviso.riquadro(9, 9, Math.max(104, 1022 * k), 162, 52, verdetto.v > 0 ? "#1f8f7d" : "#8c2f3c"); avviso.scritta(testoA, 520, 94, 66, "#fff1dc", 600, 960); });
    } else { avviso.prima = false; avviso.nuovo = ""; }
    etichetta.mesh.visible = !!altra && !!parola && dopo > 2000;
    if (etichetta.mesh.visible) {
      if (altra.input.hand) DX.copy(orologio.position); else altra.raggio.getWorldPosition(DX); DX.y += 0.23; DX.addScaledVector(DY.copy(DX).sub(testa).setY(0).normalize(), 0.08); etichetta.mesh.position.lerp(DX, etichetta.mesh.position.distanceTo(DX) > 0.4 ? 1 : 1 - Math.exp(-dt * 14)); etichetta.mesh.lookAt(testa);
      etichetta.disegna([parola.p, tempo(), !colore, bucato, aiuti()].join(), () => { etichetta.riquadro(0, 0, 544, 180, 44, "#3a2d5c"); etichetta.scritta(parola.p, 272, 62, 62, "#fff1dc", 600, 500); etichetta.scritta(bucato && aiuti() ? "Buco! Tappalo" : !colore && aiuti() ? "Intingi l'indice!" : tempo(), 272, 132, 40, aiuti() && (!colore || bucato) ? "#ffd23f" : "#cfc3ea", 500, 500); });
    }
  }
  const tre = (n) => Math.round(n * 1000) / 1000;

  app.onclick = async (e) => {
    const c = e.target.closest("button")?.dataset.c;
    if (c === "codice") { filo.chiudi(); render.setAnimationLoop(null); app.onclick = null; return chiediCodice("visore"); }
    if (c === "vr") try {
      try { audio ??= new AudioContext(); audio.resume(); } catch {}
      const s = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] });
      s.addEventListener("end", () => { fineTratto(); gesto = null; pagina(); }); await render.xr.setSession(s); posa = true;
      s.addEventListener("visibilitychange", () => { if (s.visibilityState === "visible") posa = true; }); render.xr.getReferenceSpace()?.addEventListener("reset", () => { posa = true; });
    } catch (err) { app.querySelector("p").textContent = "Non riesco ad aprire la VR: " + err.message; }
  };
  pagina();
}
