// La pagina del visore: qui si disegna.
import * as THREE from "./three.min.js";
import { Filo, leggi, salva } from "./rete.js";
import { Disegno, Tratto, MAX_PUNTI, mm, stanza } from "./tratti.js";
import { COLORI } from "./squadre.js";
import { chiediCodice } from "./gioco.js";

const TINTE = ["#ffffff", "#ffd23f", "#ff8c42", "#f0413e", "#ff7ec8", "#a66bff", "#3f7cff", "#4fd8ff", "#3fce6a", "#9a6238"];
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
  app.className = "centro"; let rete = "cerco";
  const pagina = () => {
    const vr = !!navigator.xr;
    app.innerHTML = `<section class="vuoto"><h1>${rete === "collegato" ? "Visore collegato" : rete === "nontrovato" ? "Non trovo la TV" : "Mi collego alla TV…"}</h1>
      <p>${!vr ? "Questo browser non supporta la VR: apri la pagina nel browser del Quest." : rete === "nontrovato" ? `Codice ${codice}: controlla che sia quello mostrato sulla TV.` : "Liberate un po' di spazio attorno a chi disegna."}</p>
      <button class="grande" data-c="vr" ${vr ? "" : "disabled"}>Entra in VR</button><button class="secondo" data-c="codice">Cambia codice</button></section>`;
  };

  // --- scena ---
  await caricaParole();
  await document.fonts.load("600 40px Fredoka").catch(() => {});
  const render = new THREE.WebGLRenderer({ antialias: true }); render.xr.enabled = true; render.xr.setReferenceSpaceType("local-floor");
  const scena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, 1, 0.02, 40), tingi = stanza(scena);
  const disegno = new Disegno(scena);

  // --- partita ---
  let S = null, parola = null, offerta = null, chiuse = [], annulli = [], posa = true;
  const filo = new Filo(codice, "visore", {
    stato: (s) => { rete = s; pagina(); if (s === "collegato") { filo.invia({ t: "clr" }); for (const t of disegno.tratti.values()) filo.invia(t.dati()); inviaRotazione(); } },
    messaggio: (m) => {
      if (m.t === "ricentra") posa = true;
      else if (m.t === "chiusa") {
        filo.invia({ t: "rivela", n: m.n, parola: parola?.p ?? "?" }); parola = null; offerta = null; pulisci();
      } else if (m.t === "stato") {
        const prima = S; S = m.S; tingi(["pronto", "gioco", "esito"].includes(S.fase) ? COLORI[S.turno % S.n] : null);
        if (S.fase !== "gioco") { offerta = null; if (S.fase !== "esito") parola = null; fineTratto(); if (S.fase === "pronto" || S.fase === "attesa") if (disegno.tratti.size) pulisci(); }
        else if (S.punti != null && !parola) filo.invia({ t: "persa" });
        else if (S.punti == null && !parola && !offerta) offerta = pesca();
        else if (S.punti == null && parola && prima?.punti != null) { parola = null; offerta = pesca(); }
        if (prima?.fase !== S.fase || (prima?.punti == null) !== (S.punti == null)) posa = true;
        if (S.fase === "gioco" && Math.ceil(S.resta / 1000) === 10 && S.iniziato) mani.forEach((x) => vibra(x, 0.8, 200));
      }
    }
  });
  function scegli(i) {
    if (!offerta || S?.punti != null || !filo.aperto) return; parola = { p: offerta[i], punti: i + 1 }; offerta = null; posa = true;
    salva("usate", [...new Set([...(leggi("usate") || []), parola.p])]);
    filo.invia({ t: "scelta", punti: i + 1 });
  }

  // --- strumenti ---
  let tinta = 0, spessore = 1, gomma = false, destra = leggi("mancino") ? "left" : "right", attivo = null, conta = 0, coda = [];
  const seme = Math.random().toString(36).slice(2, 6), liscia = new THREE.Vector3();
  const puoDisegnare = () => S?.fase === "gioco" && !!parola && !S.pausa;
  function nuovoTratto(g) { const t = new Tratto({ id: seme + ++conta, g: g ?? seme + conta, c: TINTE[tinta], w: SPESSORI[spessore] }); disegno.metti(t); return t; }
  function iniziaTratto(p) { liscia.copy(p); attivo = nuovoTratto(); attivo.aggiungi(p.x, p.y, p.z); filo.invia(attivo.dati()); annulli.push({ tipo: "tratto", g: attivo.g }); }
  function continua(p, dt) {
    const corsa = liscia.distanceTo(p) / Math.max(dt, 0.001); liscia.lerp(p, 1 - Math.exp(-dt * Math.min(45, 14 + corsa * 40))); const u = attivo.punti.at(-1);
    if (liscia.distanceTo(u) < 0.005) return;
    if (attivo.punti.length >= MAX_PUNTI) { const g = attivo.g; spedisci(); attivo = nuovoTratto(g); attivo.aggiungi(u.x, u.y, u.z); filo.invia(attivo.dati()); }
    attivo.aggiungi(liscia.x, liscia.y, liscia.z); coda.push(...mm(liscia));
  }
  function spedisci() { if (attivo && coda.length) filo.invia({ t: "p", id: attivo.id, p: coda }); coda = []; }
  function fineTratto() { spedisci(); attivo = null; }
  function togli(t) { disegno.togli(t.id); filo.invia({ t: "u", id: t.id }); }
  const inviaRotazione = () => { const g = disegno.gruppo; filo.invia({ t: "rot", p: g.position.toArray().map((n) => Math.round(n * 1e4) / 1e4), a: Math.round(g.rotation.y * 1e4) / 1e4 }); };
  function pulisci() { fineTratto(); disegno.vuota(); annulli = []; filo.invia({ t: "clr" }); }
  function cancellaTutto() { fineTratto(); const v = [...disegno.tratti.values()]; if (!v.length) return; v.forEach(togli); annulli.push({ tipo: "tolti", dati: v.map((t) => t.dati()) }); }
  function annulla() {
    fineTratto(); const a = annulli.pop(); if (!a) return;
    if (a.tipo === "tratto") [...disegno.tratti.values()].filter((t) => t.g === a.g).forEach(togli);
    else a.dati.forEach((d) => { disegno.ricevi(d); filo.invia(d); });
  }
  function cancellaVicino(p, gesto) {
    const colpiti = new Set([...disegno.tratti.values()].filter((t) => t.vicino(p, 0.02)).map((t) => t.g)); if (!colpiti.size) return false;
    const via = [...disegno.tratti.values()].filter((t) => colpiti.has(t.g)); via.forEach(togli); gesto.push(...via.map((t) => t.dati())); return true;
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
  // "pistola": pollice e indice distesi, le altre tre dita chiuse. Se è già attiva le soglie sono più larghe, così non sfarfalla
  function pistola(m, attiva) {
    const i = dritto(m, "index"), altre = ["middle", "ring", "pinky"].map((d) => dritto(m, d)); if (i == null || altre.includes(null)) return false;
    const t = punto(m, "thumb-tip", VD[0]), k = punto(m, "index-finger-phalanx-proximal", VD[1]); if (!t || !k) return false;
    return i > (attiva ? 0.82 : 0.92) && altre.filter((x) => x < (attiva ? 0.86 : 0.76)).length >= (attiva ? 2 : 3) && t.distanceTo(k) > (attiva ? 0.045 : 0.06) && m.stretta > 0.045;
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
  // il supporto di legno dietro ai pannelli e il manico che si stringe nel pugno
  const legno = new THREE.MeshLambertMaterial({ color: "#c8935a", emissive: "#3a2513" });
  for (const [pan, w, h, a] of [[tavolozza, 0.214, 0.264, 0.022], [mini, 0.142, 0.062, 0.018]]) {
    const f = new THREE.Shape(), x = w / 2, y = h / 2; f.moveTo(-x + a, -y); f.lineTo(x - a, -y); f.quadraticCurveTo(x, -y, x, -y + a); f.lineTo(x, y - a); f.quadraticCurveTo(x, y, x - a, y); f.lineTo(-x + a, y); f.quadraticCurveTo(-x, y, -x, y - a); f.lineTo(-x, -y + a); f.quadraticCurveTo(-x, -y, -x + a, -y);
    const tavola = new THREE.Mesh(new THREE.ExtrudeGeometry(f, { depth: 0.007, bevelEnabled: false, curveSegments: 6 }), legno); tavola.position.z = -0.0085; pan.mesh.add(tavola); pan.alto = h; pan.mesh.renderOrder = 1;
  }
  tavolozza.mesh.scale.setScalar(0.92);
  const manico = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.13, 4, 12), legno); manico.visible = false; scena.add(manico);
  const cerchio = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 8, 64).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#fff1dc", transparent: true, opacity: 0.55 })); cerchio.visible = false; scena.add(cerchio);
  // la paletta segue il pugno; la testa è un po' snodata, per restare leggibile
  const A = new THREE.Vector3(), F = new THREE.Vector3(), C = new THREE.Vector3(), Z = new THREE.Vector3(), Y = new THREE.Vector3(), W = new THREE.Vector3(), K = new THREE.Matrix4(), QR = new THREE.Quaternion(), QS = new THREE.Quaternion(), ALTO = new THREE.Vector3(0, 1, 0);
  function impugna(m, pan, testa, dt, subito) {
    const ind = punto(m, "index-finger-phalanx-proximal", A), mig = punto(m, "pinky-finger-phalanx-proximal", Z), med = punto(m, "middle-finger-phalanx-proximal", C), pol = punto(m, "wrist", Y); if (!ind || !mig || !med || !pol) return;
    F.copy(med).sub(pol); A.sub(Z).normalize(); F.addScaledVector(A, -F.dot(A)).normalize();                 // A: lungo il manico, F: verso le nocche
    W.crossVectors(F, A).multiplyScalar(m.lato === "left" ? 1 : -1); C.addScaledVector(W, 0.028).addScaledVector(F, -0.008); // C: centro del pugno
    const liscio = subito ? 1 : 1 - Math.exp(-dt * 20);
    manico.position.lerp(W.copy(C).addScaledVector(A, 0.012), liscio); manico.quaternion.slerp(QS.setFromUnitVectors(ALTO, A), liscio); manico.visible = true;
    const t = 0.62; Z.copy(F).multiplyScalar(-Math.cos(t)).addScaledVector(A, Math.sin(t)); Y.copy(A).multiplyScalar(Math.cos(t)).addScaledVector(F, Math.sin(t)); W.crossVectors(Y, Z);
    QR.setFromRotationMatrix(K.makeBasis(W, Y, Z)); C.addScaledVector(A, 0.082);                               // C: attacco della paletta
    QS.setFromRotationMatrix(K.lookAt(testa, C, ALTO)); QR.slerp(QS, 0.45);
    C.addScaledVector(Y.set(0, 1, 0).applyQuaternion(QR), pan.alto / 2 * pan.mesh.scale.y - 0.004);
    pan.mesh.position.lerp(C, liscio); pan.mesh.quaternion.slerp(QR, liscio); pan.mesh.updateMatrixWorld();
  }
  const disegnaMini = () => mini.disegna("m", () => { const su = mini.tasto("r", 0, 0, 416, 160, () => { posa = true; }); mini.riquadro(0, 0, 416, 160, 44, su ? "#fff1dc" : "#54447f"); mini.scritta("Ricentra", 208, 84, 64, su ? "#1f1733" : "#fff1dc"); });
  const tempo = () => { const s = Math.ceil((S?.resta || 0) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  function disegnaTavolozza() {
    const p = tavolozza, sec = Math.ceil((S?.resta || 0) / 1000);
    p.disegna([parola?.p, tempo(), tinta, spessore, gomma, S?.pausa, rete, S?.turno].join(), () => {
      p.riquadro(0, 0, 640, 800, 48, COLORI[S.turno % S.n]); p.riquadro(8, 8, 624, 784, 41, "#3a2d5c");
      p.scritta(parola?.p ?? "", 320, 72, 72, "#fff1dc", 600, 580);
      p.scritta(rete !== "collegato" ? "TV scollegata" : S?.pausa ? "In pausa" : `${tempo()}  ·  ${parola?.punti ?? 0} ${parola?.punti === 1 ? "punto" : "punti"}`, 320, 145, 40, sec <= 10 ? "#ffd23f" : "#cfc3ea", 500);
      TINTE.forEach((c, i) => {
        const x = 40 + (i % 5) * 114, y = 195 + Math.floor(i / 5) * 114, su = p.tasto("c" + i, x, y, 104, 104, () => { tinta = i; gomma = false; });
        if (!gomma && i === tinta) p.riquadro(x, y, 104, 104, 34, "#fff1dc"); else if (su) p.riquadro(x, y, 104, 104, 34, "#7c69ad");
        p.riquadro(x + 12, y + 12, 80, 80, 24, "#1f1733"); p.riquadro(x + 16, y + 16, 72, 72, 21, c);
      });
      SPESSORI.forEach((_, i) => {
        const x = 40 + i * 114, su = p.tasto("s" + i, x, 440, 104, 104, () => { spessore = i; gomma = false; });
        p.riquadro(x, 440, 104, 104, 30, !gomma && i === spessore ? "#fff1dc" : su ? "#7c69ad" : "#54447f");
        p.x.fillStyle = !gomma && i === spessore ? "#1f1733" : "#fff1dc"; p.x.beginPath(); p.x.arc(x + 52, 492, [9, 19, 36][i], 0, 7); p.x.fill();
      });
      const b = (id, s, x, y, w, f, on) => { const su = p.tasto(id, x, y, w, 104, f); p.riquadro(x, y, w, 104, 30, on ? "#fff1dc" : su ? "#7c69ad" : "#54447f"); p.scritta(s, x + w / 2, y + 54, 40, on ? "#1f1733" : "#fff1dc", 600, w - 24); };
      b("g", "Gomma", 382, 440, 218, () => gomma = !gomma, gomma);
      b("a", "Annulla", 40, 558, 275, annulla); b("x", "Cancella tutto", 325, 558, 275, cancellaTutto);
      b("m", "Cambia mano", 40, 676, 560, () => { destra = destra === "right" ? "left" : "right"; salva("mancino", destra === "left"); });
    });
  }
  function disegnaGrande() {
    const p = grande, a = S ? S.turno % S.n : 0, nome = S?.squadre[a].nome, k = COLORI[a];
    const base = (t, s) => { p.riquadro(0, 0, 1200, 680, 60, S && S.fase !== "attesa" && S.fase !== "finale" ? k : "#54447f"); p.riquadro(12, 12, 1176, 656, 50, "#3a2d5c"); p.scritta(t, 600, 120, 84, "#fff1dc", 600, 1100); if (s) p.scritta(s, 600, 215, 46, "#cfc3ea", 500, 1100); };
    const modo = rete !== "collegato" ? "rete" : !S || S.fase === "attesa" ? "attesa" : S.fase === "gioco" ? (offerta ? "scelta" : "") : S.fase;
    grande.mesh.visible = !!modo && !(modo === "rete" && parola); if (!grande.mesh.visible) return;
    p.disegna([modo, nome, offerta, S?.iniziato && tempo(), aMani()].join(), () => {
      if (modo === "rete") base("Mi ricollego alla TV…", "Resta con il visore acceso, ci penso io.");
      if (modo === "attesa") base("Tutto pronto", "Premete «Inizia» sul telefono.");
      if (modo === "esito") base({ ok: "Indovinata!", passa: "Turno finito" }[S.motivo] || "Tempo scaduto!", "Togli il visore e passalo all'altra squadra.");
      if (modo === "finale") base("Partita finita", "Il risultato è sulla TV.");
      if (modo === "pronto") {
        base(`Tocca a ${nome}`, aMani() ? "Punta il pulsante con la mano e unisci pollice e indice." : "Le parole le vedi solo tu. Punta il pulsante e premi il grilletto.");
        const su = p.tasto("pronto", 330, 330, 540, 190, () => filo.invia({ t: "pronto" })); p.riquadro(330, 330, 540, 190, 60, su ? "#fff1dc" : k); p.scritta("Sono pronto", 600, 428, 74, "#1f1733");
      }
      if (modo === "scelta") {
        base("Scegli cosa disegnare", S.iniziato ? `Il tempo corre: ${tempo()}` : "Il tempo parte quando scegli.");
        offerta.forEach((w, i) => {
          const x = 50 + i * 375, su = p.tasto("w" + i, x, 280, 350, 340, () => scegli(i));
          p.riquadro(x, 280, 350, 340, 50, su ? k : "#fff1dc");
          const righe = w.length > 11 && w.includes(" ") ? spezza(w) : [w];
          righe.forEach((r, j) => p.scritta(r, x + 175, 410 + (j - (righe.length - 1) / 2) * 62, 62, "#1f1733", 600, 310));
          p.scritta(`${i + 1} ${i ? "punti" : "punto"}`, x + 175, 560, 42, "#5b4a86", 600);
        });
      }
    });
  }
  const spezza = (w) => { const p = w.split(" "); let m = 1, best = 99; for (let i = 1; i < p.length; i++) { const d = Math.abs(p.slice(0, i).join(" ").length - p.slice(i).join(" ").length); if (d < best) { best = d; m = i; } } return [p.slice(0, m).join(" "), p.slice(m).join(" ")]; };

  // --- ciclo ---
  const ray = new THREE.Raycaster(), P = new THREE.Vector3(), PL = new THREE.Vector3(), centroD = new THREE.Vector3(), scatola = new THREE.Box3(), O = new THREE.Vector3(), D = new THREE.Vector3(), Q = new THREE.Quaternion(), testa = new THREE.Vector3(), testaQ = new THREE.Quaternion(), E = new THREE.Euler(-0.55, 0, 0), QT = new THREE.Quaternion().setFromEuler(E);
  let prima = 0, inviato = 0, gesto = null, giro = null, attesaGiro = 0, toccato = false, ultimoPan = null, fuori = 0;
  render.setAnimationLoop((ora) => {
    if (!render.xr.isPresenting) return;
    const dt = Math.min(0.1, (ora - prima) / 1000); prima = ora;
    const xc = render.xr.getCamera(); xc.getWorldPosition(testa); xc.getWorldQuaternion(testaQ);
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
    const disegna = puoDisegnare(); for (const m of mani) if (m.input?.hand) leggiDita(m);
    tavolozza.mesh.visible = !!altra && !!parola;
    mini.mesh.visible = !!altra && !parola && grande.mesh.visible;
    const pan = mini.mesh.visible ? mini : tavolozza, cambiato = pan !== ultimoPan; ultimoPan = pan;
    manico.visible = false;
    if (altra?.input.hand) { if (pan.mesh.visible) impugna(altra, pan, testa, dt, cambiato || !altra.impugnata); altra.impugnata = pan.mesh.visible;
    } else if (altra) { altra.raggio.getWorldPosition(P); altra.raggio.getWorldQuaternion(Q); pan.mesh.position.set(0, pan === mini ? 0.06 : 0.1, -0.12).applyQuaternion(Q).add(P); pan.mesh.quaternion.copy(Q).multiply(QT); pan.mesh.updateMatrixWorld(); }
    for (const m of mani) { m.penna.visible = m === penna; m.asta.visible = !m.input?.hand; m.linea.visible = false; }
    disegnaGrande(); if (tavolozza.mesh.visible) disegnaTavolozza(); if (mini.mesh.visible) disegnaMini();
    if (penna) {
      penna.raggio.updateWorldMatrix(true, true); penna.raggio.getWorldPosition(O); penna.raggio.getWorldQuaternion(Q); D.set(0, 0, -1).applyQuaternion(Q); ray.set(O, D);
      const r = gomma ? 0.02 : Math.max(0.006, SPESSORI[spessore]); penna.punta.scale.setScalar(r); penna.punta.material.color.set(gomma ? "#fff1dc" : TINTE[tinta]);
      const mano = !!penna.input.hand; let tasto = null, pann = null, vicino = false;
      if (!mano) penna.punta.position.set(0, 0, -0.07);
      else if (penna.viste) { penna.punta.position.copy(penna.raggio.worldToLocal(P.copy(penna.presa))); penna.punta.updateWorldMatrix(false, false); }
      const LX = pan === mini ? 0.13 : 0.2, LY = pan === mini ? 0.05 : 0.25;
      // con le dita la tavolozza si tocca con la punta dell'indice
      if (mano && penna.viste && !attivo && !gesto && pan.mesh.visible) {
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
      const b = mano ? [] : penna.input.gamepad?.buttons || [], g = !mano ? b[0]?.value || 0 : !penna.viste ? 0 : penna.stretta < 0.016 ? 1 : penna.stretta < 0.03 ? 0.35 : 0, era = penna.premuto; penna.premuto = era ? g > 0.25 : g > 0.45;
      penna.punta.getWorldPosition(P); PL.copy(P); disegno.gruppo.worldToLocal(PL);
      // girare il disegno: mano a pistola (o tasto laterale del controller) e si sposta la mano di lato
      const vicinoTav = pan.mesh.visible && P.distanceTo(pan.mesh.position) < 0.3;
      const vuole = disegna && !attivo && !gesto && disegno.tratti.size > 0 && (mano ? penna.viste && (giro || !vicinoTav) && pistola(penna, !!giro) : (penna.input.gamepad?.buttons[1]?.value || 0) > 0.5);
      attesaGiro = vuole === !!giro ? 0 : attesaGiro + dt;
      if (attesaGiro > (mano ? (giro ? 0.12 : 0.2) : 0)) {
        attesaGiro = 0;
        if (vuole) { giro = { mano: new THREE.Vector3().copy(mano ? punto(penna, "index-finger-phalanx-proximal", V1) || P : O) }; vibra(penna); } else { giro = null; inviaRotazione(); }
      }
      if (giro && (!disegna || !disegno.tratti.size)) giro = null;
      if (giro) {
        const ora2 = mano ? punto(penna, "index-finger-phalanx-proximal", V1) : V1.copy(O);
        if (ora2) {
          disegno.scatola(scatola); scatola.getSize(V2); const largo = Math.max(0.15, Math.hypot(V2.x, V2.z) / 2 + 0.05), basso = V2.y / 2; disegno.gruppo.localToWorld(scatola.getCenter(centroD));
          V2.copy(centroD).sub(testa).setY(0).normalize(); D.set(-V2.z, 0, V2.x); // D: la destra di chi guarda il disegno
          const a = V2.copy(ora2).sub(giro.mano).dot(D) * 5; giro.mano.copy(ora2); if (Math.abs(a) < 1) disegno.gira(centroD, a);
          cerchio.position.copy(centroD).setY(centroD.y - basso - 0.03); cerchio.scale.set(largo, 1, largo);
        }
      }
      cerchio.visible = !!giro; if (giro) { penna.linea.visible = false; penna.punta.visible = false; } else penna.punta.visible = true;
      if (giro) { /* mentre si gira non si disegna */ }
      else if (penna.premuto && !era) {
        if (pann) { if (tasto && !vicino) { vibra(penna, 0.6, 35); tasto.azione(); } }
        else if (disegna) gomma ? (gesto = []) : iniziaTratto(PL);
      } else if (penna.premuto && disegna) { if (attivo) continua(PL, dt); }
      if (gesto && penna.premuto) { if (cancellaVicino(PL, gesto)) vibra(penna, 0.5, 40); }
      if ((!penna.premuto || !disegna) && attivo) fineTratto();
      if (!penna.premuto && gesto) { if (gesto.length) annulli.push({ tipo: "tolti", dati: gesto }); gesto = null; }
      const giu = (i) => { const x = !!b[i]?.pressed, y = penna.su[i]; penna.su[i] = x; return x && !y; };
      if (giu(4) && disegna) { annulla(); vibra(penna); }
      if (giu(5) && disegna) { gomma = !gomma; vibra(penna); }
    }
    else cerchio.visible = false;
    disegno.aggiorna();
    if (ora - inviato > 50) {
      inviato = ora; spedisci(); if (giro) inviaRotazione();
      if (penna && S?.fase === "gioco") filo.invia({ t: "h", p: testa.toArray().map(tre), q: testaQ.toArray().map(tre), m: P.toArray().map(tre), r: Q.toArray().map(tre), c: gomma ? "#fff1dc" : TINTE[tinta] });
    }
    render.render(scena, cam);
  });
  const tre = (n) => Math.round(n * 1000) / 1000;

  app.onclick = async (e) => {
    const c = e.target.closest("button")?.dataset.c;
    if (c === "codice") { filo.chiudi(); render.setAnimationLoop(null); app.onclick = null; return chiediCodice("visore"); }
    if (c === "vr") try {
      const s = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] });
      s.addEventListener("end", () => { fineTratto(); gesto = null; pagina(); }); await render.xr.setSession(s); posa = true;
      s.addEventListener("visibilitychange", () => { if (s.visibilityState === "visible") posa = true; }); render.xr.getReferenceSpace()?.addEventListener("reset", () => { posa = true; });
    } catch (err) { app.querySelector("p").textContent = "Non riesco ad aprire la VR: " + err.message; }
  };
  pagina();
}
