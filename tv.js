// La pagina della TV: tiene il punteggio e il tempo, e ricostruisce il disegno in 3D.
import * as THREE from "./three.min.js";
import qrcode from "./qrcode.js";
import { Centro, leggi, salva } from "./rete.js";
import { Disegno, stanza } from "./tratti.js";
import { COLORI, NOMI } from "./squadre.js";

const testo = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const nuova = (v) => ({ fase: "attesa", n: v?.n || 2, modo: v?.modo ?? 1, motivo: "",
  squadre: NOMI.map((nome, i) => ({ nome: v?.squadre[i]?.nome || nome, punti: 0 })),
  turno: 0, durata: v?.durata || 90, turni: v?.turni || 3, resta: 0, pausa: false, iniziato: false, punti: null, parole: [] });

export function avvia(app) {
  app.className = "tv";
  app.innerHTML = `<canvas id="tela"></canvas><div id="sopra"></div><div id="lampo" aria-live="polite"></div>
    <button id="pieno">Schermo intero</button>`;
  const sopra = app.querySelector("#sopra"), lampo = app.querySelector("#lampo"), pieno = app.querySelector("#pieno");
  pieno.onclick = () => document.documentElement.requestFullscreen?.();
  document.addEventListener("fullscreenchange", () => pieno.hidden = !!document.fullscreenElement);
  const sveglio = () => navigator.wakeLock?.request("screen").catch(() => {});
  sveglio(); document.addEventListener("visibilitychange", () => !document.hidden && sveglio());

  // --- suoni ---
  let audio; const sblocca = () => { try { audio ??= new AudioContext(); audio.resume(); } catch {} };
  sblocca(); addEventListener("pointerdown", sblocca); addEventListener("keydown", sblocca);
  const nota = (f, quando = 0, dura = 0.18, vol = 0.16, tipo = "triangle") => {
    if (audio?.state !== "running") return;
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + quando;
    o.type = tipo; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dura);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dura);
  };
  const pernacchia = () => {
    if (audio?.state !== "running") return; const t = audio.currentTime, o = audio.createOscillator(), l = audio.createOscillator(), lg = audio.createGain(), trem = audio.createGain(), g = audio.createGain(), f = audio.createBiquadFilter();
    o.type = "sawtooth"; o.frequency.setValueAtTime(115, t); o.frequency.linearRampToValueAtTime(150, t + 0.25); o.frequency.exponentialRampToValueAtTime(58, t + 0.95);
    l.type = "square"; l.frequency.setValueAtTime(34, t); l.frequency.linearRampToValueAtTime(17, t + 0.95); lg.gain.value = 0.45; trem.gain.value = 0.55; l.connect(lg).connect(trem.gain);
    f.type = "lowpass"; f.frequency.value = 900; f.Q.value = 3; g.gain.setValueAtTime(0.4, t); g.gain.setValueAtTime(0.4, t + 0.75); g.gain.exponentialRampToValueAtTime(0.001, t + 1);
    o.connect(trem).connect(f).connect(g).connect(audio.destination); o.start(t); l.start(t); o.stop(t + 1); l.stop(t + 1);
  };
  const suoni = { ok: () => [523, 659, 784, 1047].forEach((f, i) => nota(f, i * 0.09, 0.3)), passa: () => [330, 262].forEach((f, i) => nota(f, i * 0.13, 0.25)),
    tic: () => nota(880, 0, 0.07, 0.1), fine: () => [392, 330, 262, 196].forEach((f, i) => nota(f, i * 0.16, 0.45)), via: () => [440, 660].forEach((f, i) => nota(f, i * 0.12, 0.2)) };

  // --- partita ---
  const salvata = leggi("partita2");
  let S = salvata && Date.now() - salvata.quando < 3 * 3600e3 ? { ...salvata.S, pausa: salvata.S.iniziato } : nuova();
  let ultimo = Date.now(), ticPrima = 99;
  const sq = () => S.turno % S.n, inGioco = () => S.squadre.slice(0, S.n);
  // modo 1: più disegni finché c'è tempo; modo 0: un disegno per turno
  const mostraLampo = (html, c) => { lampo.innerHTML = html; lampo.style.setProperty("--c", c); lampo.classList.remove("vai"); void lampo.offsetWidth; lampo.classList.add("vai"); };

  const centro = new Centro({
    cambio: (c) => { if (c?.ruolo === "visore") { disegno.vuota(); rotazione.set(0, 0, 0, 0); } stato(); },
    messaggio: (m, c) => {
      if (c.ruolo === "visore") daVisore(m); else if (m.t === "cmd") comando(m);
    }
  });
  function stato() {
    const m = { t: "stato", S, visore: centro.quanti("visore") > 0 };
    centro.invia(m); salva("partita2", { S, quando: Date.now() }); disegnaSopra();
  }
  function chiudiParola(ok) {
    if (S.punti == null) return;
    const n = S.parole.length; S.parole.push({ punti: S.punti, ok, parola: null });
    if (ok) S.squadre[sq()].punti += S.punti;
    S.punti = null; centro.invia({ t: "chiusa", n }, "visore");
    if (!S.modo) { S.fase = "esito"; S.iniziato = false; S.motivo = ok ? "ok" : "passa"; }
  }
  function comando({ c, ...m }) {
    if (c === "vista") { vista.manuale = !m.auto; if (!m.auto) { vista.giro += m.dx * 0.008; vista.alto = Math.max(-0.25, Math.min(1.35, vista.alto + m.dy * 0.006)); } return; }
    if (c === "inizia" && S.fase === "attesa") { S.fase = "pronto"; suoni.via(); }
    else if (c === "opzioni" && S.fase === "attesa") {
      if ([60, 90, 120].includes(m.durata)) S.durata = m.durata;
      if ([2, 3, 5].includes(m.turni)) S.turni = m.turni;
      if ([2, 3, 4].includes(m.n)) S.n = m.n;
      if ([0, 1].includes(m.modo)) S.modo = m.modo;
      if (m.nome != null && S.squadre[m.i]) S.squadre[m.i].nome = String(m.nome).trim().slice(0, 16) || NOMI[m.i];
    }
    else if (c === "ok" && S.punti != null) { chiudiParola(true); suoni.ok(); }
    else if (c === "passa" && S.punti != null) { chiudiParola(false); suoni.passa(); }
    else if (c === "pausa" && S.fase === "gioco" && S.iniziato) S.pausa = !S.pausa;
    else if (c === "avanti" && S.fase === "esito") { S.turno++; S.parole = []; S.fase = S.turno >= S.turni * S.n ? "finale" : "pronto"; if (S.fase === "finale") suoni.ok(); }
    else if (c === "punto") { const s = S.squadre[m.i]; if (s) s.punti = Math.max(0, s.punti + (m.d > 0 ? 1 : -1)); }
    else if (c === "ricentra") return centro.invia({ t: "ricentra" }, "visore");
    else if (c === "nuova") { S = nuova(S); disegno.vuota(); rotazione.set(0, 0, 0, 0); }
    stato();
  }
  function daVisore(m) {
    if (m.t === "h") { avatar.dati = m; return; }
    if (["s", "p", "u", "clr", "rot", "boom"].includes(m.t)) {
      if (m.t === "boom") { disegno.esplodi(); pernacchia(); mostraLampo("<small>Scatto d'artista!</small><strong>#@%&!</strong>", COLORI[sq()]); return; }
      if (m.t === "rot") { rotazione.set(...m.p, m.a); return; }
      if (m.t === "clr") rotazione.set(0, 0, 0, 0);
      if (m.t === "s" && !disegno.tratti.size) inquadra();
      return disegno.ricevi(m);
    }
    if (m.t === "pronto" && S.fase === "pronto") Object.assign(S, { fase: "gioco", iniziato: false, pausa: false, resta: S.durata * 1000, punti: null, parole: [] });
    else if (m.t === "scelta" && S.fase === "gioco" && S.punti == null) { S.punti = m.punti; if (!S.iniziato) { S.iniziato = true; ultimo = Date.now(); ticPrima = 99; suoni.via(); } }
    else if (m.t === "persa" && S.fase === "gioco") S.punti = null;
    else if (m.t === "rivela" && S.parole[m.n]) {
      const p = S.parole[m.n]; p.parola = m.parola;
      if (S.fase === "gioco") mostraLampo(`<small>${p.ok ? "Indovinata!" : "Passata"}</small><strong>${testo(p.parola)}</strong>${p.ok ? `<em>+${p.punti}</em>` : ""}`, p.ok ? COLORI[sq()] : "#b9add6");
    }
    stato();
  }
  setInterval(() => {
    const ora = Date.now(), dt = ora - ultimo; ultimo = ora;
    if (S.fase !== "gioco" || !S.iniziato || S.pausa) return;
    S.resta = Math.max(0, S.resta - dt);
    const sec = Math.ceil(S.resta / 1000);
    if (sec !== ticPrima) {
      ticPrima = sec; if (sec <= 10 && sec > 0) suoni.tic();
      if (!sec) { chiudiParola(false); S.fase = "esito"; S.iniziato = false; S.motivo = "tempo"; suoni.fine(); }
      stato();
    }
  }, 100);
  // tasti di riserva, se il telefono si scarica
  addEventListener("keydown", (e) => {
    const c = { i: "ok", p: "passa", " ": "pausa", Enter: S.fase === "attesa" ? "inizia" : "avanti" }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (c) { e.preventDefault(); comando({ c }); }
  });

  // --- scritte ---
  let ultimoHtml = "", tingi, mat;
  function disegnaSopra() {
    const v = centro.quanti("visore"), t = centro.quanti("tel"), a = sq(), nome = testo(S.squadre[a].nome);
    const punti = inGioco().map((s, i) => `<div class="squadra ${S.fase !== "finale" && i === a ? "attiva" : ""}" style="--c:${COLORI[i]}"><span>${testo(s.nome)}</span><b>${s.punti}</b></div>`);
    let h = ""; const qr = qrcode(0, "M"); qr.addData(location.href.split("#")[0] + "#tel=" + centro.codice); qr.make();
    if (S.fase === "attesa") {
      h = `<section class="ingresso"><div class="passi"><h1>Disegnaria</h1>
        <ol><li class="${t ? "fatto" : ""}"><b>${t ? "Telefono collegato" : "Inquadra il QR con il telefono"}</b><span>Diventa il telecomando, da usare sul divano.</span></li>
        <li class="${v ? "fatto" : ""}"><b>${v ? "Visore collegato" : "Nel browser del visore apri"}</b><span>${v ? "Premi «Entra in VR» e indossalo." : `<i>${testo((location.host + location.pathname).replace(/index\.html$/, "").replace(/\/$/, ""))}</i> e inserisci il codice.`}</span></li>
        <li><b>Premi «Inizia» sul telefono</b><span>${S.n} squadre, ${S.turni} turni a testa da ${S.durata} secondi. ${S.modo ? "Più disegni per turno." : "Un disegno per turno."}</span></li></ol></div>
        <div class="aggancio">${centro.pronto ? `<div class="qr">${qr.createSvgTag({ cellSize: 8, margin: 16, scalable: true })}</div><p>Codice</p><strong>${centro.codice}</strong>` : `<p>Mi collego a internet…</p>`}</div></section>`;
    } else {
      const sec = Math.ceil((S.iniziato || S.fase === "gioco" ? S.resta : 0) / 1000);
      const tempo = S.fase === "gioco" ? `<div class="tempo ${sec <= 10 && S.iniziato ? "poco" : ""}">${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}</div>` : "";
      const meta = Math.ceil(S.n / 2);
      h = `<header class="${S.n > 2 ? "tante" : ""}"><div>${punti.slice(0, meta).join("")}</div>${tempo || "<i></i>"}<div>${punti.slice(meta).join("")}</div></header>${S.fase === "gioco" ? `<div class="cornice"></div>` : ""}`;
      if (S.fase === "pronto") h += `<section class="annuncio" style="--c:${COLORI[a]}"><small>Turno ${Math.floor(S.turno / S.n) + 1} di ${S.turni}</small><h2>Tocca a ${nome}</h2><p>${v ? "Chi disegna indossa il visore e preme «Sono pronto»." : "Il visore non è collegato."}</p></section>`;
      if (S.fase === "gioco") {
        const avviso = !v ? "Visore scollegato, lo sto aspettando" : S.pausa ? "In pausa" : S.punti == null ? `${nome}: sta scegliendo la parola` : `Parola da ${S.punti} ${S.punti === 1 ? "punto" : "punti"}`;
        h += `<footer>${avviso}</footer>`;
      }
      if (S.fase === "esito") {
        const tot = S.parole.reduce((s, p) => s + (p.ok ? p.punti : 0), 0);
        h += `<section class="annuncio" style="--c:${COLORI[a]}"><small>${{ ok: "Indovinata!", passa: "Non indovinata" }[S.motivo] || "Tempo scaduto"}</small><h2>${nome}: +${tot}</h2><ul>${S.parole.map((p) => `<li class="${p.ok ? "si" : "no"}">${testo(p.parola ?? "…")}<i>${p.ok ? "+" + p.punti : "0"}</i></li>`).join("")}</ul></section>`;
      }
      if (S.fase === "finale") {
        const max = Math.max(...inGioco().map((s) => s.punti)), prime = inGioco().filter((s) => s.punti === max), w = prime.length > 1 ? -1 : S.squadre.indexOf(prime[0]);
        const classifica = inGioco().map((s, i) => ({ ...s, i })).sort((x, y) => y.punti - x.punti);
        h += `<section class="annuncio" style="--c:${w < 0 ? "#fff1dc" : COLORI[w]}"><small>Fine partita</small><h2>${w < 0 ? "Pareggio!" : `Vince ${testo(S.squadre[w].nome)}!`}</h2>${w < 0 && S.n > 2 ? `<p>${prime.map((s) => testo(s.nome)).join(" e ")}</p>` : ""}<ul>${classifica.map((s) => `<li class="si" style="--c:${COLORI[s.i]}">${testo(s.nome)}<i>${s.punti}</i></li>`).join("")}</ul></section>`;
      }
    }
    // a partita iniziata il codice resta nell'angolo; se non c'è nessun telefono torna anche il QR
    if (S.fase !== "attesa" && centro.pronto) h += t ? `<div class="angolo">Codice <b>${centro.codice}</b></div>` : `<div class="angolo senza"><div class="qr">${qr.createSvgTag({ cellSize: 8, margin: 16, scalable: true })}</div><div>Telefono scollegato.<br>Inquadra il QR<br>per riprendere.<br>Codice <b>${centro.codice}</b></div></div>`;
    if (h !== ultimoHtml) sopra.innerHTML = ultimoHtml = h;
    app.dataset.fase = S.fase; const vivo = ["pronto", "gioco", "esito"].includes(S.fase);
    app.style.setProperty("--c", vivo ? COLORI[a] : "#ffd23f"); tingi?.(vivo ? COLORI[a] : null); if (vivo) mat?.color.set("#d9cff2").lerp(new THREE.Color(COLORI[a]), 0.6);
  }

  // --- disegno 3D ---
  const render = new THREE.WebGLRenderer({ canvas: app.querySelector("#tela"), antialias: true });
  const scena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, 0.05, 40); tingi = stanza(scena);
  const disegno = new Disegno(scena);
  const misura = () => { render.setPixelRatio(Math.min(devicePixelRatio, 2)); render.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
  addEventListener("resize", misura); misura();
  // sagoma di chi disegna
  mat = new THREE.MeshLambertMaterial({ color: "#d9cff2", transparent: true, opacity: 0.35, depthWrite: false });
  const testa = new THREE.Group(), viso = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 14), mat), masc = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.095, 0.08), mat);
  masc.position.set(0, 0.01, -0.1); testa.add(viso, masc);
  const penna = new THREE.Group(), asta = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.007, 0.13, 10), new THREE.MeshLambertMaterial({ color: "#fff1dc" })), punta = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8), new THREE.MeshBasicMaterial());
  asta.rotation.x = Math.PI / 2; asta.position.z = 0.07; penna.add(asta, punta); scena.add(testa, penna);
  const avatar = { dati: null }, rotazione = new THREE.Vector4();

  const vista = { base: 0, giro: 0, alto: 0.16, manuale: false }, centroV = new THREE.Vector3(0, 1.3, -0.6), meta = new THREE.Vector3(), box = new THREE.Box3(), v3 = new THREE.Vector3(), quat = new THREE.Quaternion();
  let dist = 2.2, giroV = 0, altoV = 0.16;
  // la telecamera parte dal lato di chi disegna, così le scritte non sono al contrario
  function inquadra() {
    if (avatar.dati) { v3.set(0, 0, -1).applyQuaternion(quat.fromArray(avatar.dati.q)); vista.base = Math.atan2(-v3.x, -v3.z); }
    Object.assign(vista, { giro: 0, alto: 0.16, manuale: false });
  }
  let prima = performance.now();
  render.setAnimationLoop(() => {
    const ora = performance.now(), dt = Math.min(0.1, (ora - prima) / 1000), k = 1 - Math.exp(-dt * 3); prima = ora;
    disegno.aggiorna(dt);
    { const g = disegno.gruppo, f = 1 - Math.exp(-dt * 16); g.position.lerp(v3.set(rotazione.x, rotazione.y, rotazione.z), f); g.rotation.y += (rotazione.w - g.rotation.y) * f; g.updateMatrixWorld(true); }
    disegno.scatola(box);
    let raggio = 0.45;
    if (!box.isEmpty()) { disegno.gruppo.localToWorld(box.getCenter(meta)); raggio = Math.max(0.3, box.getSize(v3).length() / 2); }
    else if (avatar.dati) { v3.set(0, 0, -1).applyQuaternion(quat.fromArray(avatar.dati.q)).setY(0).normalize(); meta.fromArray(avatar.dati.p).addScaledVector(v3, 0.6); meta.y -= 0.15; }
    else meta.set(0, 1.3, -0.6);
    centroV.lerp(meta, k);
    const semi = Math.min(cam.fov * Math.PI / 360, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect));
    dist += (raggio / Math.sin(semi) * 1.3 - dist) * k;
    const oscilla = vista.manuale ? 0 : Math.sin(ora / 1000 * Math.PI * 2 / 14) * 0.6;
    giroV += (vista.giro + oscilla - giroV) * (1 - Math.exp(-dt * 6)); altoV += (vista.alto - altoV) * (1 - Math.exp(-dt * 6));
    const y = vista.base - giroV;
    cam.position.set(centroV.x + Math.sin(y) * Math.cos(altoV) * dist, Math.max(0.1, centroV.y + Math.sin(altoV) * dist), centroV.z + Math.cos(y) * Math.cos(altoV) * dist);
    cam.lookAt(centroV);
    const d = avatar.dati; testa.visible = penna.visible = !!d && centro.quanti("visore") > 0 && S.fase === "gioco";
    if (d) {
      const f = 1 - Math.exp(-dt * 14);
      testa.position.lerp(v3.fromArray(d.p), f); testa.quaternion.slerp(quat.fromArray(d.q), f);
      penna.position.lerp(v3.fromArray(d.m), f); penna.quaternion.slerp(quat.fromArray(d.r), f); punta.material.color.set(d.c);
      // se la testa copre il disegno, diventa quasi invisibile
      v3.copy(centroV).sub(cam.position).normalize(); const w = meta.copy(testa.position).sub(cam.position), lungo = w.dot(v3), lato = Math.sqrt(Math.max(0, w.lengthSq() - lungo * lungo));
      mat.opacity = lungo < dist ? Math.min(0.35, Math.max(0.04, (lato - 0.15) * 0.8)) : 0.35;
    }
    render.render(scena, cam);
  });
  stato();
}
