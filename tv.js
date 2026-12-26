// La pagina della TV: tiene il punteggio e il tempo, e ricostruisce il disegno in 3D.
import * as THREE from "./three.min.js";
import qrcode from "./qrcode.js";
import { Centro, leggi, salva } from "./rete.js";
import { Disegno, stanza } from "./tratti.js";
import { COLORI, NOMI } from "./squadre.js";
import { VERSIONE, DISPETTI, ICONE, batticuore, ripulisci } from "./opzioni.js";
import { Effetti, pew, tuono, thwip, passetti } from "./effetti.js";

const testo = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const TUTTI = 12; // colori della tavolozza; lo 0 è il bianco
const nuova = (v) => { const O = ripulisci(v?.O || leggi("opzioni") || {}); return { fase: "attesa", O, motivo: "",
  squadre: NOMI.map((nome, i) => ({ nome: v?.squadre[i]?.nome || leggi("nomi")?.[i] || nome, punti: 0, monete: O.monete })),
  turno: 0, resta: 0, pausa: false, iniziato: false, punti: null, parole: [], usati: {}, attivi: {}, rubati: [], fulmine: false, trascorso: 0, ultimo: null }; };

export function avvia(app) {
  app.className = "tv";
  app.innerHTML = `<canvas id="tela"></canvas><div id="sopra"></div><div id="lampo" aria-live="polite"></div>
    <div id="ansia"></div><div id="colpo"></div><div id="bagliore"></div><button id="pieno">Schermo intero</button>`;
  const sopra = app.querySelector("#sopra"), lampo = app.querySelector("#lampo"), pieno = app.querySelector("#pieno");
  pieno.onclick = () => document.documentElement.requestFullscreen?.();
  document.addEventListener("fullscreenchange", () => pieno.hidden = !!document.fullscreenElement);
  const sveglio = () => navigator.wakeLock?.request("screen").catch(() => {});
  sveglio(); document.addEventListener("visibilitychange", () => !document.hidden && sveglio());

  // --- suoni ---
  let audio, uscita; const sblocca = () => { try { if (!audio) { audio = new AudioContext(); uscita = audio.createGain(); uscita.connect(audio.destination); } audio.resume(); } catch {} };
  sblocca(); addEventListener("pointerdown", sblocca); addEventListener("keydown", sblocca);
  const nota = (f, quando = 0, dura = 0.18, vol = 0.16, tipo = "triangle") => {
    if (audio?.state !== "running") return;
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + quando;
    o.type = tipo; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dura);
    o.connect(g).connect(uscita); o.start(t); o.stop(t + dura);
  };
  const splash = () => {
    if (audio?.state !== "running") return; const t = audio.currentTime, b = audio.createBuffer(1, audio.sampleRate * 1.1, audio.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(); n.buffer = b; f.type = "bandpass"; f.Q.value = 0.8; f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.2); f.frequency.exponentialRampToValueAtTime(380, t + 1);
    g.gain.setValueAtTime(0.02, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.2); g.gain.exponentialRampToValueAtTime(0.001, t + 1.05); n.connect(f).connect(g).connect(uscita); n.start(t);
    [900, 700, 520, 400].forEach((x, i) => nota(x, 0.45 + i * 0.13, 0.09, 0.08, "sine"));
  };
  const pernacchia = () => {
    if (audio?.state !== "running") return; const t = audio.currentTime, o = audio.createOscillator(), l = audio.createOscillator(), lg = audio.createGain(), trem = audio.createGain(), g = audio.createGain(), f = audio.createBiquadFilter();
    o.type = "sawtooth"; o.frequency.setValueAtTime(115, t); o.frequency.linearRampToValueAtTime(150, t + 0.25); o.frequency.exponentialRampToValueAtTime(58, t + 0.95);
    l.type = "square"; l.frequency.setValueAtTime(34, t); l.frequency.linearRampToValueAtTime(17, t + 0.95); lg.gain.value = 0.45; trem.gain.value = 0.55; l.connect(lg).connect(trem.gain);
    f.type = "lowpass"; f.frequency.value = 900; f.Q.value = 3; g.gain.setValueAtTime(0.4, t); g.gain.setValueAtTime(0.4, t + 0.75); g.gain.exponentialRampToValueAtTime(0.001, t + 1);
    o.connect(trem).connect(f).connect(g).connect(uscita); o.start(t); l.start(t); o.stop(t + 1); l.stop(t + 1);
  };
  const rumore = (dura, vol, f0, f1, quando = 0, tipo = "bandpass") => {
    if (audio?.state !== "running") return; const t = audio.currentTime + quando, b = audio.createBuffer(1, Math.ceil(audio.sampleRate * dura), audio.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const n = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(); n.buffer = b; f.type = tipo; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dura); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dura); n.connect(f).connect(g).connect(uscita); n.start(t);
  };
  const colpi = { colore: () => [500, 760, 420, 900, 610].forEach((f, i) => nota(f, i * 0.07, 0.1)), buco: () => [600, 480, 380, 300].forEach((f, i) => nota(f, i * 0.12, 0.12, 0.16, "sine")), furto: () => [300, 340, 300, 250].forEach((f, i) => nota(f, i * 0.14, 0.12, 0.16, "square")),
    furtotutto: () => [300, 340, 300, 250, 180].forEach((f, i) => nota(f, i * 0.14, 0.16, 0.16, "square")), piccione: () => [0, 0.42, 0.84].forEach((q) => { nota(330, q, 0.16, 0.2, "sine"); nota(290, q + 0.16, 0.2, 0.2, "sine"); }),
    incendio: () => { rumore(1.2, 0.35, 500, 1600); for (let i = 0; i < 9; i++) rumore(0.05, 0.3, 2500, 1500, 0.2 + Math.random() * 1.2); }, fulmine: () => tuono(audio, uscita), fuga: () => { [500, 700, 950].forEach((f, i) => nota(f, i * 0.07, 0.08)); passetti(audio, uscita, 0.6); }, sparo: () => [900, 1200, 1500].forEach((f, i) => nota(f, 0.12 + i * 0.05, 0.07, 0.08)), plop: () => pernacchia() };
  const suoni = { ok: () => [523, 659, 784, 1047].forEach((f, i) => nota(f, i * 0.09, 0.3)), passa: () => [330, 262].forEach((f, i) => nota(f, i * 0.13, 0.25)),
    tic: () => nota(880, 0, 0.07, 0.1), fine: () => [392, 330, 262, 196].forEach((f, i) => nota(f, i * 0.16, 0.45)), via: () => [440, 660].forEach((f, i) => nota(f, i * 0.12, 0.2)) };

  // --- partita ---
  const salvata = leggi("partita3");
  let S = salvata && Date.now() - salvata.quando < 3 * 3600e3 ? { ...salvata.S, O: ripulisci(salvata.S.O), pausa: salvata.S.iniziato } : nuova(), giocatori = leggi("giocatoriTV") || {};
  let ultimo = Date.now(), ticPrima = 99;
  const sq = () => S.turno % S.O.n, inGioco = () => S.squadre.slice(0, S.O.n);
  const presenti = () => [...centro.linee].filter((c) => c.chi && giocatori[c.chi]).map((c) => ({ id: c.chi, ...giocatori[c.chi] })).filter((g, i, t) => t.findIndex((x) => x.id === g.id) === i);
  const colpo = app.querySelector("#colpo"), bagliore = app.querySelector("#bagliore"), rilancia = (e) => { e.classList.remove("vai"); void e.offsetWidth; e.classList.add("vai"); };
  const mostraLampo = (html, c) => { lampo.innerHTML = html; lampo.style.setProperty("--c", c); lampo.classList.remove("vai"); void lampo.offsetWidth; lampo.classList.add("vai"); };

  const centro = new Centro({
    cambio: (c) => { if (c?.ruolo === "visore") { disegno.vuota(); effetti.pulisci(); rotazione.azzera(); } stato(); },
    messaggio: (m, c) => {
      if (c.ruolo === "visore") daVisore(m); else if (m.t === "cmd") { if (["vista", "dispetto"].includes(m.c) || giocatori[c.chi]?.org) comando(m, c.chi); } // il resto spetta all'organizzatore
      else if (m.t === "ciao" && m.id && m.nome) { c.chi = String(m.id); giocatori[c.chi] = { nome: String(m.nome).slice(0, 14), squadra: Math.min(3, Math.max(0, m.squadra | 0)), org: !!m.org }; salva("giocatoriTV", giocatori); stato(); }
    }
  });
  // perché un dispetto non si può lanciare adesso (vuoto = si può); monete e limiti di squadra li aggiunge chi chiede
  function impedimento(id, prova) {
    if (S.fase !== "gioco" || S.punti == null || !S.iniziato) return "Aspettate la parola"; if (S.pausa) return "Partita in pausa";
    const manca = Math.ceil(S.O.attesa - S.trascorso / 1000); if (manca > 0 && !prova) return `Tra ${manca} second${manca === 1 ? "o" : "i"}`;
    if (S.attivi[id]) return "È già in corso"; if (id === "fulmine" && S.fulmine) return "Ha già colpito";
    if (["furto", "furtotutto", "colore"].includes(id) && TUTTI - S.rubati.length <= 1) return "È rimasto solo il bianco";
    if ((id === "incendio" || id === "fuga") && !disegno.tratti.size) return "Il disegno non è ancora iniziato"; if ((id === "incendio" && S.attivi.fuga) || (id === "fuga" && S.attivi.incendio)) return "Uno alla volta: aspettate"; return "";
  }
  function stato() {
    if (uscita) uscita.gain.value = S.O.volume / 5; S.no = Object.fromEntries(DISPETTI.map((d) => [d.id, impedimento(d.id)])); S.noProva = Object.fromEntries(DISPETTI.map((d) => [d.id, impedimento(d.id, true)]));
    centro.invia({ t: "stato", ver: VERSIONE, S, visore: centro.quanti("visore") > 0, gioc: presenti() }); salva("partita3", { S, quando: Date.now() }); disegnaSopra();
  }
  function lanciaDispetto(id, chi, prova) { // prova: dall'ingranaggio, gratis e senza limiti
    const g = giocatori[chi], d = DISPETTI.find((x) => x.id === id); if (!g || !d || g.squadra >= S.O.n || impedimento(id, prova)) return; const s = S.squadre[g.squadra];
    if (!prova) {
      const costo = S.O["costo_" + id]; if (!S.O.dispetti || !S.O["on_" + id] || g.squadra === sq() || s.monete < costo || (S.usati[g.squadra] || 0) >= S.O.massimo) return;
      s.monete -= costo; S.usati[g.squadra] = (S.usati[g.squadra] || 0) + 1;
    }
     S.ultimo = { id, nome: g.nome, da: g.squadra };
    const liberi = [...Array(TUTTI).keys()].filter((i) => !S.rubati.includes(i)).sort(() => Math.random() - 0.5);
    if (id === "furto") S.rubati.push(...liberi.filter((i) => i).slice(0, Math.floor(liberi.length / 2))); // il bianco non si ruba mai
    else if (id === "furtotutto") S.rubati = [...Array(TUTTI).keys()].slice(1);
    else if (id === "fulmine") { S.fulmine = true; S.rubati = [...Array(TUTTI).keys()].slice(1); delete S.attivi.colore; if (avatar.dati) effetti.colpisci(v3.fromArray(avatar.dati.p).clone().add(new THREE.Vector3(0, -0.35, 0))); rilancia(bagliore); }
    else S.attivi[id] = id === "colore" ? S.O.dura_colore * 1000 : 30000; // gli altri li chiude il visore; 30 secondi è solo una sicurezza
    colpi[id](); colpo.style.setProperty("--c", COLORI[g.squadra]); colpo.innerHTML = `${ICONE[id]}<div><b>${d.nome}</b><span>${testo(g.nome)}, ${testo(s.nome)}</span></div>`; rilancia(colpo);
    centro.invia({ t: "dispetto", id, da: s.nome }, "visore");
  }
  function chiudiParola(ok, motivo = ok ? "ok" : "passa") {
    if (S.punti == null) return;
    const n = S.parole.length, s = S.squadre[sq()], O = S.O; S.parole.push({ punti: S.punti, ok, parola: null });
    if (ok) { s.punti += S.punti; s.monete += O.guadagno; }
    Object.assign(S, { punti: null, attivi: {}, rubati: [], fulmine: false, usati: {}, trascorso: 0, ultimo: null, motivo }); effetti.pulisci(); fermaCam = false; centro.invia({ t: "chiusa", n }, "visore");
    if (O.parole) { S.iniziato = false; S.resta = O.durata * 1000; }
    if (O.parole ? S.parole.length >= O.parole : motivo === "tempo") { S.fase = "esito"; S.iniziato = false; }
  }
  function comando({ c, ...m }, chi) {
    if (c === "vista") { vista.manuale = !m.auto; if (!m.auto) { vista.giro += m.dx * 0.008; vista.alto = Math.max(-0.25, Math.min(1.35, vista.alto + m.dy * 0.006)); } return; }
    if (c === "inizia" && S.fase === "attesa") { S.fase = "pronto"; suoni.via(); }
    else if (c === "salva" && m.O) {
      const O = ripulisci(m.O); if (S.fase !== "attesa") O.n = S.O.n; else S.squadre.forEach((s) => { s.monete = O.monete; }); S.O = O; salva("opzioni", O);
      (m.nomi || []).slice(0, 4).forEach((n, i) => { S.squadre[i].nome = String(n).trim().slice(0, 16) || NOMI[i]; }); salva("nomi", S.squadre.map((s) => s.nome));
    }
    else if (c === "dispetto" || c === "prova") lanciaDispetto(m.id, chi, c === "prova");
    else if (c === "ok" && S.punti != null) { chiudiParola(true); suoni.ok(); }
    else if (c === "passa" && S.punti != null) { chiudiParola(false); suoni.passa(); }
    else if (c === "pausa" && S.fase === "gioco" && S.iniziato) S.pausa = !S.pausa;
    else if (c === "avanti" && S.fase === "esito") {
      S.turno++; S.parole = [];
      if (S.O.bonus && S.O.dispetti && S.turno % S.O.n === 0) { const p = inGioco().map((s) => s.punti), min = Math.min(...p); if (min < Math.max(...p)) inGioco().forEach((s) => { if (s.punti === min) s.monete++; }); }
      S.fase = S.turno >= S.O.turni * S.O.n ? "finale" : "pronto"; if (S.fase === "finale") suoni.ok();
    }
    else if (c === "punto" || c === "moneta") { const s = S.squadre[m.i], k = c === "punto" ? "punti" : "monete"; if (s) s[k] = Math.max(0, s[k] + (m.d > 0 ? 1 : -1)); }
    else if (c === "ricentra") return centro.invia({ t: "ricentra" }, "visore");
    else if (c === "nuova") { S = nuova(S); disegno.vuota(); effetti.pulisci(); rotazione.azzera(); }
    stato();
  }
  function daVisore(m) {
    if (m.t === "h") { avatar.dati = m; return; }
    if (m.t === "pic") { // il piccione lo muove il visore
      const p = effetti.piccioni[m.i | 0]; p.position.fromArray(m.p); p.rotation.y = m.y; p.battito = m.f === 1 ? 0 : 1; if (m.f === 3) { effetti.scoppia(v3.fromArray(m.p)); colpi.sparo(); } p.visible = m.f < 3; return;
    }
    if (m.t === "pew") return pew(audio, uscita, 0.5);
    if (m.t === "gambe") { effetti.corri(m.d); if (!m.d) fermaCam = false; else fermaCam = true; return; }
    if (m.t === "tela") { if (m.da) { if (!effetti.filo.visible) thwip(audio, uscita); effetti.tessi(v3.fromArray(m.da).clone(), new THREE.Vector3().fromArray(m.a), m.k, m.r); } else effetti.tessi(null); return;
    }
    if (m.t === "cacca") { if (!effetti.sporco.k && m.k) colpi.plop(); effetti.sporco.k = m.k; effetti.sporco.a = m.a; return; }
    if (m.t === "fuoco") { const p = []; for (let i = 0; i < m.p.length; i += 3) p.push(new THREE.Vector3(m.p[i] / 1e4, m.p[i + 1] / 1e4, m.p[i + 2] / 1e4)); effetti.accendi(p); return; }
    if (m.t === "forza") { effetti.forza = m.k; return; }
    if (m.t === "spegni") { effetti.spegni(); if (m.da) { disegno.spruzza(v3.fromArray(m.da).clone()); splash(); } return; }
    if (["s", "p", "u", "clr", "rot", "boom", "acqua"].includes(m.t)) {
      if (m.t === "acqua") { disegno.sciogli(v3.fromArray(m.da).clone()); splash(); return; }
      if (m.t === "boom") { disegno.esplodi(); pernacchia(); mostraLampo("<small>Scatto d'artista!</small><strong>#@%&!</strong>", COLORI[sq()]); return; }
      if (m.t === "rot") { rotazione.p.fromArray(m.p); rotazione.q.fromArray(m.q); return; }
      if (m.t === "clr") rotazione.azzera();
      if (m.t === "s" && !disegno.tratti.size) inquadra();
      return disegno.ricevi(m);
    }
    if (m.t === "pronto" && S.fase === "pronto") Object.assign(S, { fase: "gioco", iniziato: false, pausa: false, resta: S.O.durata * 1000, punti: null, parole: [], usati: {}, attivi: {}, rubati: [], fulmine: false, ultimo: null });
    else if (m.t === "scelta" && S.fase === "gioco" && S.punti == null) { S.punti = S.O["p" + (m.i | 0)] ?? 1; S.trascorso = 0; if (!S.iniziato) { S.iniziato = true; S.resta = S.O.durata * 1000; ultimo = Date.now(); ticPrima = 99; suoni.via(); } }
    else if (m.t === "persa" && S.fase === "gioco") { Object.assign(S, { punti: null, attivi: {}, rubati: [], fulmine: false }); effetti.pulisci(); if (S.O.parole) S.iniziato = false; }
    else if (m.t === "finito") delete S.attivi[m.id];
    else if (m.t === "verdetto" && S.punti != null && S.O.pollici) { chiudiParola(m.ok); (m.ok ? suoni.ok : suoni.passa)(); }
    else if (m.t === "rivela" && S.parole[m.n]) {
      const p = S.parole[m.n]; p.parola = m.parola;
      if (S.fase === "gioco") mostraLampo(`<small>${p.ok ? "Indovinata!" : S.motivo === "tempo" ? "Tempo scaduto" : "Passata"}</small><strong>${testo(p.parola)}</strong>${p.ok ? `<em>+${p.punti}</em>` : ""}`, p.ok ? COLORI[sq()] : "#b9add6");
    }
    stato();
  }
  setInterval(() => {
    const ora = Date.now(), dt = ora - ultimo; ultimo = ora;
    if (S.fase !== "gioco" || !S.iniziato || S.pausa) return;
    S.resta = Math.max(0, S.resta - dt); if (S.punti != null) S.trascorso += dt;
    let cambia = false; for (const k in S.attivi) if ((S.attivi[k] -= dt) <= 0) { delete S.attivi[k]; cambia = true; }
    const sec = Math.ceil(S.resta / 1000);
    if (sec !== ticPrima || cambia) {
      ticPrima = sec; if (sec <= 3 && sec > 0) suoni.tic();
      if (!sec) { if (S.punti != null) chiudiParola(false, "tempo"); else { S.fase = "esito"; S.iniziato = false; S.motivo = "tempo"; } suoni.fine(); }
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
    const punti = inGioco().map((s, i) => `<div class="squadra ${S.fase !== "finale" && i === a ? "attiva" : ""}" style="--c:${COLORI[i]}"><span>${testo(s.nome)}</span><div class="riga"><b>${s.punti}</b>${S.O.dispetti ? `<i class="mon">${ICONE.moneta}${s.monete}</i>` : ""}</div></div>`), gioc = presenti();
    let h = ""; const qr = qrcode(0, "M"); qr.addData(location.href.split("#")[0] + "#tel=" + centro.codice); qr.make();
    if (S.fase === "attesa") {
      h = `<section class="ingresso"><div class="passi"><h1>Pictionaia</h1>
        <ol><li class="${t ? "fatto" : ""}"><b>${gioc.length ? `${gioc.length} ${gioc.length === 1 ? "giocatore dentro" : "giocatori dentro"}` : "Inquadrate il QR, tutti"}</b><span>Ognuno mette il suo nome e sceglie la squadra.</span></li>
        <li class="${v ? "fatto" : ""}"><b>${v ? "Visore collegato" : "Nel browser del visore apri"}</b><span>${v ? "Premi «Entra in VR» e indossalo." : `<i>${testo((location.host + location.pathname).replace(/index\.html$/, "").replace(/\/$/, ""))}</i> e inserisci il codice.`}</span></li>
        <li><b>L'organizzatore preme «Inizia» dall'ingranaggio</b><span>${S.O.turni} ${S.O.turni === 1 ? "turno" : "turni"} per squadra, ${S.O.parole ? `${S.O.parole} ${S.O.parole === 1 ? "parola" : "parole"} da ${S.O.durata} secondi` : `${S.O.durata} secondi a turno`}.</span></li></ol>
        <div class="rose">${inGioco().map((s, i) => `<div style="--c:${COLORI[i]}"><b>${testo(s.nome)}</b><br>${gioc.filter((g) => g.squadra === i).map((g) => testo(g.nome)).join(", ") || "…"}</div>`).join("")}</div></div>
        <div class="aggancio">${centro.pronto ? `<div class="qr">${qr.createSvgTag({ cellSize: 8, margin: 16, scalable: true })}</div><p>Codice</p><strong>${centro.codice}</strong>` : `<p>Mi collego a internet…</p>`}</div></section>`;
    } else {
      const sec = Math.ceil((S.iniziato || S.fase === "gioco" ? S.resta : 0) / 1000);
      const tempo = S.fase === "gioco" ? `<div class="tempo ${sec <= 10 && S.iniziato ? "poco" : ""}">${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}</div>` : "";
      const meta = Math.ceil(S.O.n / 2);
      h = `<header class="${S.O.n > 2 ? "tante" : ""}"><div>${punti.slice(0, meta).join("")}</div>${tempo || "<i></i>"}<div>${punti.slice(meta).join("")}</div></header>${S.fase === "gioco" ? `<div class="cornice"></div>` : ""}`;
      if (S.fase === "pronto") h += `<section class="annuncio" style="--c:${COLORI[a]}"><small>Turno ${Math.floor(S.turno / S.O.n) + 1} di ${S.O.turni}</small><h2>Tocca a ${nome}</h2><p>${v ? "Chi disegna indossa il visore e preme «Sono pronto»." : "Il visore non è collegato."}</p></section>`;
      if (S.fase === "gioco") {
        const avviso = !v ? "Visore scollegato, lo sto aspettando" : S.pausa ? "In pausa" : S.punti == null ? `${nome}: sta scegliendo la parola${S.O.parole > 1 ? ` ${S.parole.length + 1} di ${S.O.parole}` : ""}` : `Parola da ${S.punti} ${S.punti === 1 ? "punto" : "punti"}`;
        h += `<footer>${avviso}</footer>`;
      }
      if (S.fase === "esito") {
        const tot = S.parole.reduce((s, p) => s + (p.ok ? p.punti : 0), 0);
        h += `<section class="annuncio" style="--c:${COLORI[a]}"><small>${S.O.parole > 1 ? "Turno finito" : { ok: "Indovinata!", passa: "Non indovinata" }[S.motivo] || "Tempo scaduto"}</small><h2>${nome}: +${tot}</h2><ul>${S.parole.map((p) => `<li class="${p.ok ? "si" : "no"}">${testo(p.parola ?? "…")}<i>${p.ok ? "+" + p.punti : "0"}</i></li>`).join("")}</ul></section>`;
      }
      if (S.fase === "finale") {
        const max = Math.max(...inGioco().map((s) => s.punti)), prime = inGioco().filter((s) => s.punti === max), w = prime.length > 1 ? -1 : S.squadre.indexOf(prime[0]);
        const classifica = inGioco().map((s, i) => ({ ...s, i })).sort((x, y) => y.punti - x.punti);
        h += `<section class="annuncio" style="--c:${w < 0 ? "#fff1dc" : COLORI[w]}"><small>Fine partita</small><h2>${w < 0 ? "Pareggio!" : `Vince ${testo(S.squadre[w].nome)}!`}</h2>${w < 0 && S.O.n > 2 ? `<p>${prime.map((s) => testo(s.nome)).join(" e ")}</p>` : ""}<ul>${classifica.map((s) => `<li class="si" style="--c:${COLORI[s.i]}">${testo(s.nome)}<i>${s.punti}</i></li>`).join("")}</ul></section>`;
      }
    }
    // a partita iniziata il codice resta nell'angolo; se non c'è nessun telefono torna anche il QR
    if (S.fase !== "attesa" && centro.pronto) h += t ? `<div class="angolo">Codice <b>${centro.codice}</b></div>` : `<div class="angolo senza"><div class="qr">${qr.createSvgTag({ cellSize: 8, margin: 16, scalable: true })}</div><div>Nessun telefono.<br>Inquadrate il QR<br>per riprendere.<br>Codice <b>${centro.codice}</b></div></div>`;
    const vecchi = [...new Set([...centro.linee].filter((c) => c.metadata?.ver !== VERSIONE).map((c) => c.ruolo === "visore") )].map((x) => x ? "nel visore" : "sui telefoni").join(" e ");
    if (vecchi) h += `<div class="vecchia">Pagina vecchia ${vecchi}: ricaricatela</div>`;
    if (h !== ultimoHtml) sopra.innerHTML = ultimoHtml = h;
    app.dataset.fase = S.fase; const vivo = ["pronto", "gioco", "esito"].includes(S.fase);
    app.style.setProperty("--c", vivo ? COLORI[a] : "#ffd23f"); tingi?.(vivo ? COLORI[a] : null); if (vivo) mat?.color.set("#d9cff2").lerp(new THREE.Color(COLORI[a]), 0.6);
  }

  // --- disegno 3D ---
  const render = new THREE.WebGLRenderer({ canvas: app.querySelector("#tela"), antialias: true });
  const scena = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, 0.05, 40); tingi = stanza(scena);
  const disegno = new Disegno(scena), effetti = new Effetti(scena, disegno.gruppo);
  const misura = () => { render.setPixelRatio(Math.min(devicePixelRatio, 2)); render.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
  addEventListener("resize", misura); misura();
  // sagoma di chi disegna
  mat = new THREE.MeshLambertMaterial({ color: "#d9cff2", transparent: true, opacity: 0.35, depthWrite: false });
  const testa = new THREE.Group(), viso = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 14), mat), masc = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.095, 0.08), mat);
  masc.position.set(0, 0.01, -0.1); testa.add(viso, masc);
  const penna = new THREE.Group(), asta = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.007, 0.13, 10), new THREE.MeshLambertMaterial({ color: "#fff1dc" })), punta = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 8), new THREE.MeshBasicMaterial());
  asta.rotation.x = Math.PI / 2; asta.position.z = 0.07; penna.add(asta, punta); scena.add(testa, penna);
  const avatar = { dati: null }, rotazione = { p: new THREE.Vector3(), q: new THREE.Quaternion(), azzera() { this.p.set(0, 0, 0); this.q.identity(); } };

  const vista = { base: 0, giro: 0, alto: 0.16, manuale: false }, centroV = new THREE.Vector3(0, 1.3, -0.6), meta = new THREE.Vector3(), box = new THREE.Box3(), v3 = new THREE.Vector3(), quat = new THREE.Quaternion();
  let fermaCam = false, dist = 2.2, giroV = 0, altoV = 0.16;
  // la telecamera parte dal lato di chi disegna, così le scritte non sono al contrario
  function inquadra() {
    if (avatar.dati) { v3.set(0, 0, -1).applyQuaternion(quat.fromArray(avatar.dati.q)); vista.base = Math.atan2(-v3.x, -v3.z); }
    Object.assign(vista, { giro: 0, alto: 0.16, manuale: false });
  }
  const ansia = app.querySelector("#ansia"); let prima = performance.now(), battito = -1;
  render.setAnimationLoop(() => {
    const ora = performance.now(), dt = Math.min(0.1, (ora - prima) / 1000), k = 1 - Math.exp(-dt * 3); prima = ora;
    disegno.aggiorna(dt);
    { const g = disegno.gruppo, f = 1 - Math.exp(-dt * 16); g.position.lerp(rotazione.p, f); g.quaternion.slerp(rotazione.q, f); disegno.livella(); }
    disegno.scatola(box);
    let raggio = 0.45;
    if (!box.isEmpty()) { disegno.gruppo.localToWorld(box.getCenter(meta)); raggio = Math.max(0.3, box.getSize(v3).length() / 2); }
    else if (avatar.dati) { v3.set(0, 0, -1).applyQuaternion(quat.fromArray(avatar.dati.q)).setY(0).normalize(); meta.fromArray(avatar.dati.p).addScaledVector(v3, 0.6); meta.y -= 0.15; }
    else meta.set(0, 1.3, -0.6);
    const vola = effetti.piccioni.some((p) => p.visible) && avatar.dati; // col piccione l'inquadratura si allarga fino alla testa di chi disegna
    if (vola) { v3.fromArray(avatar.dati.p); raggio = Math.max(raggio, meta.distanceTo(v3) / 2 + 0.55, 1.2); meta.lerp(v3, 0.5); }
    if (!disegno.tratti.size) fermaCam = false; if (!fermaCam) centroV.lerp(meta, k); // durante la fuga la telecamera resta ferma e il disegno si allontana davvero
    const semi = Math.min(cam.fov * Math.PI / 360, Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect));
    if (!fermaCam) dist += (raggio / Math.sin(semi) * 1.3 - dist) * k;
    const oscilla = vista.manuale || !S.O.oscilla ? 0 : Math.sin(ora / 1000 * Math.PI * 2 / 14) * 0.6;
    giroV += (vista.giro + oscilla - giroV) * (1 - Math.exp(-dt * 6)); altoV += (vista.alto - altoV) * (1 - Math.exp(-dt * 6));
    const y = vista.base - giroV;
    cam.position.set(centroV.x + Math.sin(y) * Math.cos(altoV) * dist, Math.max(0.1, centroV.y + Math.sin(altoV) * dist), centroV.z + Math.cos(y) * Math.cos(altoV) * dist);
    cam.lookAt(centroV);
    const d = avatar.dati; penna.visible = !!d && centro.quanti("visore") > 0 && S.fase === "gioco"; testa.visible = penna.visible && !!S.O.figura;
    if (d) {
      const f = 1 - Math.exp(-dt * 14);
      testa.position.lerp(v3.fromArray(d.p), f); testa.quaternion.slerp(quat.fromArray(d.q), f);
      penna.position.lerp(v3.fromArray(d.m), f); penna.quaternion.slerp(quat.fromArray(d.r), f); punta.material.color.set(d.c);
      // se la testa copre il disegno, diventa quasi invisibile
      v3.copy(centroV).sub(cam.position).normalize(); const w = meta.copy(testa.position).sub(cam.position), lungo = w.dot(v3), lato = Math.sqrt(Math.max(0, w.lengthSq() - lungo * lungo));
      mat.opacity = lungo < dist ? Math.min(0.35, Math.max(vola ? 0.3 : 0.04, (lato - 0.15) * 0.8)) : 0.35;
    }
    const cuore = S.fase === "gioco" && S.iniziato && !S.pausa ? batticuore(S.resta - (Date.now() - ultimo), S.O.allarme) : { forza: 0, battito: -1 }; ansia.style.opacity = cuore.forza;
    if (cuore.battito !== battito) { battito = cuore.battito; if (battito >= 0) { nota(62, 0, 0.16, 0.9, "sine"); nota(50, 0.2, 0.2, 0.7, "sine"); } }
    effetti.aggiorna(dt); { const alto = 2 * 0.5 * Math.tan(cam.fov * Math.PI / 360) * 1.04; effetti.davanti(cam.position, cam.quaternion, alto * cam.aspect, alto); }
    render.render(scena, cam);
  });
  stato();
}
