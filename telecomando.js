// Il telefono di ogni giocatore: nome e squadra, dispetti, e la pagina con l'ingranaggio per chi organizza.
import { Filo, leggi, salva } from "./rete.js";
import { chiediCodice } from "./gioco.js";
import { COLORI } from "./squadre.js";
import { VERSIONE, DISPETTI, SEZIONI, ICONE, ripulisci } from "./opzioni.js";
const testo = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const orario = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export function avvia(app, codice) {
  app.className = "tel"; let S = null, vecchia = false, visore = false, gioc = [], rete = "cerco", html = "", pagina = "gioco", bozza = null, salvato = 0;
  let io = leggi("giocatore") || { id: Math.random().toString(36).slice(2, 10), nome: "", squadra: null }, provv = null;
  const sveglio = () => navigator.wakeLock?.request("screen").catch(() => {});
  sveglio(); document.addEventListener("visibilitychange", () => !document.hidden && sveglio());
  const cmd = (c, m) => filo.invia({ t: "cmd", c, ...m });
  const ciao = () => { salva("giocatore", io); if (io.nome && io.org !== undefined) filo.invia({ t: "ciao", ...io }); };
  const filo = new Filo(codice, "tel", { stato: (s) => { rete = s; if (s === "collegato") ciao(); mostra(); }, messaggio: (m) => { if (m.t === "stato") { S = m.S; vecchia = m.ver !== VERSIONE; visore = m.visore; gioc = m.gioc || []; mostra(); } } });

  const dentro = () => io.nome && io.org !== undefined && io.squadra != null && io.squadra < S.O.n;
  const nomeSq = (i) => testo(S.squadre[i].nome), squadre = () => S.squadre.slice(0, S.O.n);
  const classifica = () => `<div class="classifica">${squadre().map((s, i) => `<div style="--c:${COLORI[i]}" class="${i === io.squadra ? "mia" : ""}"><span>${testo(s.nome)}</span><b>${s.punti}</b></div>`).join("")}</div>`;

  function ingresso() {
    provv ??= { nome: io.nome, squadra: io.squadra != null && io.squadra < S.O.n ? io.squadra : null, org: !!io.org };
    return `<section class="entra"><h1>Chi sei?</h1><input data-campo="nome" maxlength="14" placeholder="Il tuo nome" autocomplete="off" aria-label="Il tuo nome" value="${testo(provv.nome)}">
      <h2>La tua squadra</h2><div class="scegli">${squadre().map((s, i) => `<button data-a="squadra" data-i="${i}" style="--c:${COLORI[i]}" class="${provv.squadra === i ? "scelto" : ""}"><b>${testo(s.nome)}</b><span>${gioc.filter((g) => g.squadra === i && g.id !== io.id).map((g) => testo(g.nome)).join(", ") || "Ancora nessuno"}</span></button>`).join("")}</div>
      <button class="casella ${provv.org ? "su" : ""}" data-a="org" role="checkbox" aria-checked="${provv.org}"><i></i><span><b>Organizzatore</b><small>${gioc.some((g) => g.org && g.id !== io.id) ? `Lo è già ${testo(gioc.find((g) => g.org && g.id !== io.id).nome)}` : "Avvia la partita e cambia le impostazioni"}</small></span></button>
      <button class="grande" data-a="entra">Entra</button></section>`;
  }
  function testata() {
    return `<header><button class="chi" data-a="chi" style="--c:${COLORI[io.squadra]}"><b>${testo(io.nome)}</b><span>${nomeSq(io.squadra)}</span></button>
      ${S.O.dispetti ? `<div class="monete" aria-label="Monete della squadra">${ICONE.moneta}<b>${S.squadre[io.squadra].monete}</b></div>` : ""}${io.org ? `<button class="ruota" data-a="opzioni" aria-label="Impostazioni">${ICONE.ingranaggio}</button>` : ""}</header>`;
  }
  function motivo(d) {
    const O = S.O, s = S.squadre[io.squadra];
    if (S.no?.[d.id]) return S.no[d.id]; if ((S.usati?.[io.squadra] || 0) >= O.massimo) return O.parole === 1 ? "Già usato in questo turno" : "Già usato in questa parola";
    const manca = O["costo_" + d.id] - s.monete; return manca > 0 ? `${manca === 1 ? "Manca 1 moneta" : `Mancano ${manca} monete`}` : "";
  }
  function giocoPagina() {
    const a = S.turno % S.O.n, tocca = a === io.squadra, sec = Math.ceil(S.resta / 1000); let h = testata();
    if (S.fase === "attesa") h += `<section class="vuoto"><h1>Siete dentro!</h1><p>${io.org ? "Quando ci siete tutti, apri l'ingranaggio e premi «Inizia»." : gioc.some((g) => g.org) ? `${testo(gioc.find((g) => g.org).nome)} farà partire la partita.` : "Manca un organizzatore: tocca il tuo nome qui sopra e spunta la casella."}</p></section><div class="scegli rosa">${squadre().map((s, i) => `<div style="--c:${COLORI[i]}"><b>${testo(s.nome)}</b><span>${gioc.filter((g) => g.squadra === i).map((g) => testo(g.nome)).join(", ") || "Ancora nessuno"}</span></div>`).join("")}</div>`;
    if (S.fase === "pronto") h += classifica() + `<section class="vuoto"><h1>${tocca ? "Tocca a voi!" : `Tocca a ${nomeSq(a)}`}</h1><p>${tocca ? "Uno di voi indossa il visore e preme «Sono pronto»." : S.O.dispetti ? "Preparate i cancheri da lanciare." : "Guardate la TV."}</p></section>`;
    if (S.fase === "gioco") {
      h += `<div class="stato"><b class="${sec <= 10 && S.iniziato ? "poco" : ""}">${orario(S.resta)}</b><span>${!visore ? "Visore scollegato" : S.pausa ? "In pausa" : S.punti == null ? "Sta scegliendo la parola" : `In palio: ${S.punti}`}${S.O.parole > 1 ? `<br>Parola ${Math.min(S.O.parole, S.parole.length + 1)} di ${S.O.parole}` : ""}</span></div>`;
      if (S.ultimo) h += `<p class="colpo">${ICONE[S.ultimo.id === "furtotutto" ? "furtotutto" : S.ultimo.id]}<span><b>${testo(DISPETTI.find((d) => d.id === S.ultimo.id).nome)}</b> da ${testo(S.ultimo.nome)}, ${nomeSq(S.ultimo.da)}</span></p>`;
      if (tocca) h += `<section class="vuoto"><h1>Indovinate!</h1><p>Guardate la TV e dite la parola ad alta voce.</p></section><div class="giro">Trascina qui per girare il disegno in TV</div><button class="filo" data-c="vista" data-auto="1">Torna alla vista automatica</button>`;
      else if (S.O.dispetti) h += `<h2>Lanciate un canchero a ${nomeSq(a)}</h2><div class="dispetti">${DISPETTI.filter((d) => S.O["on_" + d.id]).map((d) => { const m = motivo(d); return `<button data-a="dispetto" data-id="${d.id}" ${m ? "disabled" : ""}>${ICONE[d.id]}<span><b>${d.nome}</b><small>${m || d.cosa}</small></span><i>${ICONE.moneta}${S.O["costo_" + d.id]}</i></button>`; }).join("")}</div>`;
      else h += `<section class="vuoto"><h1>Gioca ${nomeSq(a)}</h1><p>Guardate la TV.</p></section>`;
    }
    if (S.fase === "esito") { const tot = S.parole.reduce((s, p) => s + (p.ok ? p.punti : 0), 0); h += classifica() + `<section class="vuoto"><h1>${nomeSq(a)}: +${tot}</h1><ul>${S.parole.map((p) => `<li class="${p.ok ? "si" : ""}">${testo(p.parola ?? "…")}<b>${p.ok ? "+" + p.punti : "0"}</b></li>`).join("")}</ul></section>`; }
    if (S.fase === "finale") { const mx = Math.max(...squadre().map((s) => s.punti)), vince = squadre().filter((s) => s.punti === mx); h += classifica() + `<section class="vuoto"><h1>${vince.length > 1 ? "Pareggio!" : `Vince ${testo(vince[0].nome)}!`}</h1></section>`; }
    return h;
  }
  const diversa = () => bozza && (JSON.stringify(ripulisci(bozza.O)) !== JSON.stringify(ripulisci(S.O)) || bozza.nomi.some((n, i) => n !== S.squadre[i].nome));
  function voce(v) {
    const x = bozza.O[v.k], fermo = v.fisso && S.fase !== "attesa";
    if (v.tipo === "scelta") return `<div class="voce larga"><span>${v.nome}${fermo ? " (si cambia a partita ferma)" : ""}</span><div class="tanti" style="--n:${v.valori.length}">${v.valori.map((z) => [].concat(z)).map(([z, s = z]) => `<button data-a="imposta" data-k="${v.k}" data-v="${z}" class="${z === x ? "scelto" : ""}" ${fermo ? "disabled" : ""}>${s}</button>`).join("")}</div></div>`;
    if (v.tipo === "si") return `<div class="voce"><span>${v.nome}</span><button class="leva ${x ? "su" : ""}" data-a="imposta" data-k="${v.k}" data-v="${x ? 0 : 1}" role="switch" aria-checked="${!!x}" aria-label="${v.nome}"><i></i></button></div>`;
    return `<div class="voce"><span>${v.nome}</span><div class="conta"><button data-a="passo" data-k="${v.k}" data-d="-1" aria-label="Meno" ${x <= v.min ? "disabled" : ""}>−</button><b>${String(x).replace(".", ",")}${v.unita ? " " + v.unita : ""}</b><button data-a="passo" data-k="${v.k}" data-d="1" aria-label="Più" ${x >= v.max ? "disabled" : ""}>+</button></div></div>`;
  }
  function opzioniPagina() {
    bozza ??= { O: { ...S.O }, nomi: S.squadre.map((s) => s.nome) }; const g = S.fase === "gioco", div = diversa(), a = S.turno % S.O.n;
    const tasti = S.fase === "attesa" ? `<button class="grande" data-c="inizia" ${visore ? "" : "disabled"}>${visore ? "Inizia la partita" : "Collegate prima il visore"}</button>`
      : S.fase === "esito" ? `<button class="grande" data-c="avanti">${S.turno + 1 >= S.O.turni * S.O.n ? "Risultato finale" : "Prossimo turno"}</button>`
      : S.fase === "finale" ? `<button class="grande" data-c="nuova">Nuova partita</button>`
      : g ? `<div class="due"><button data-c="ok" ${S.punti == null ? "disabled" : ""}>Indovinata</button><button data-c="passa" ${S.punti == null ? "disabled" : ""}>Passa</button></div><div class="due"><button data-c="pausa" ${S.iniziato ? "" : "disabled"}>${S.pausa ? "Riprendi" : "Pausa"}</button><button data-c="ricentra">Ricentra nel visore</button></div>`
      : `<p class="nota">Tocca a ${nomeSq(a)}: si parte dal visore.</p><button data-c="ricentra">Ricentra la finestra nel visore</button>`;
    return `<header><button class="indietro" data-a="gioco">‹ Torna al gioco</button></header><h1>Impostazioni</h1><p class="nota">Le vedi solo tu, che organizzi la partita.</p>
      <section class="gruppo">${tasti}</section>
      ${S.fase !== "attesa" ? `<section class="gruppo"><h2>Correggi punti e monete</h2>${squadre().map((s, i) => `<div class="voce doppia" style="--c:${COLORI[i]}"><span class="col">${testo(s.nome)}</span><div class="conta"><button data-c="punto" data-i="${i}" data-d="-1" aria-label="Togli un punto">−</button><b>${s.punti}</b><button data-c="punto" data-i="${i}" data-d="1" aria-label="Aggiungi un punto">+</button></div>${S.O.dispetti ? `<div class="conta"><button data-c="moneta" data-i="${i}" data-d="-1" aria-label="Togli una moneta">−</button><b class="m">${ICONE.moneta}${s.monete}</b><button data-c="moneta" data-i="${i}" data-d="1" aria-label="Aggiungi una moneta">+</button></div>` : ""}</div>`).join("")}</section>` : ""}
      <section class="gruppo"><h2>Prova a lanciare i cancheri</h2><p>Gratis e senza limiti, anche contro la tua squadra. Si lanciano mentre qualcuno disegna.</p><div class="prove">${DISPETTI.map((d) => `<button data-a="prova" data-id="${d.id}" ${S.noProva?.[d.id] ? "disabled" : ""}>${ICONE[d.id]}<span>${d.nome}${S.noProva?.[d.id] ? `<small>${S.noProva[d.id]}</small>` : ""}</span></button>`).join("")}</div></section>
      <section class="gruppo"><h2>Nomi delle squadre</h2><div class="nomi">${bozza.nomi.slice(0, bozza.O.n).map((n, i) => `<input data-campo="squadra" data-i="${i}" maxlength="16" style="--c:${COLORI[i]}" aria-label="Nome squadra ${i + 1}" value="${testo(n)}">`).join("")}</div></section>
      ${SEZIONI.map((s) => `<section class="gruppo ${s.dispetti ? "singoli" : ""}"><h2>${s.titolo}</h2>${s.voci.filter((v) => !s.dispetti || v.tipo === "si" || bozza.O["on_" + v.k.split("_")[1]]).map((v) => voce(v.k === "durata" && !bozza.O.parole ? { ...v, nome: "Secondi per turno" } : v)).join("")}</section>`).join("")}
      <section class="gruppo"><button data-a="base">Rimetti i valori di partenza</button>${S.fase !== "attesa" ? `<button class="rischio" data-a="fine">Interrompi la partita</button>` : ""}<button class="filo" data-a="codice">Cambia codice della TV</button></section>
      <div class="salva ${div ? "su" : ""}">${div ? `<button data-a="scarta">Annulla</button><button class="grande" data-a="salva">Salva modifiche</button>` : Date.now() - salvato < 2500 ? "<p>Modifiche salvate</p>" : ""}</div>`;
  }
  function mostra(forza) {
    const att = document.activeElement; if (!forza && att?.tagName === "INPUT" && app.contains(att)) return;
    let h;
    if (rete !== "collegato" || !S) h = `<section class="vuoto"><h1>${rete === "nontrovato" ? "Non trovo la TV" : "Mi collego alla TV…"}</h1><p>Codice ${testo(codice)}. ${rete === "nontrovato" ? "Controlla che la pagina della TV sia aperta e che il codice sia lo stesso." : "Ci vogliono pochi secondi."}</p><button data-a="codice">Cambia codice</button></section>`;
    else h = !dentro() || provv ? ingresso() : pagina === "opzioni" ? opzioniPagina() : giocoPagina();
    if (S && rete === "collegato" && vecchia) h = `<p class="vecchia">La TV e questo telefono hanno versioni diverse del gioco: ricaricate la pagina su tutti e due.</p>` + h;
    const vivo = S && rete === "collegato" && dentro() && !provv && pagina === "gioco" && ["pronto", "gioco", "esito"].includes(S.fase);
    app.classList.toggle("turno", !!vivo); app.style.setProperty("--c", vivo ? COLORI[S.turno % S.O.n] : "#ffd23f");
    if (h === html) return;
    if (tocco && S?.fase === "gioco") { const b = app.querySelector(".stato b"); if (b) b.textContent = orario(S.resta); return; } // durante il trascinamento non si ricostruisce la pagina
    app.innerHTML = html = h;
  }
  const azioni = {
    codice: () => { filo.chiudi(); app.onclick = null; chiediCodice("tel"); return true; },
    chi: () => { provv = { nome: io.nome, squadra: io.squadra, org: !!io.org }; },
    squadra: (d) => { provv.squadra = +d.i; },
    org: () => { provv.org = !provv.org; }, prova: (d) => { navigator.vibrate?.(40); cmd("prova", { id: d.id }); return true; },
    entra: () => {
      const n = provv.nome.trim().slice(0, 14); if (!n) { app.querySelector("input")?.focus(); return true; } if (provv.squadra == null) { app.querySelector(".scegli")?.classList.add("manca"); return true; }
      io = { ...io, nome: n, squadra: provv.squadra, org: !!provv.org }; if (!io.org) pagina = "gioco"; provv = null; ciao(); scrollTo(0, 0);
    },
    dispetto: (d) => { navigator.vibrate?.(40); cmd("dispetto", { id: d.id }); return true; },
    opzioni: () => { pagina = "opzioni"; bozza = null; scrollTo(0, 0); }, gioco: () => { if (diversa() && !confirm("Ci sono modifiche non salvate. Uscire senza salvare?")) return true; pagina = "gioco"; bozza = null; scrollTo(0, 0); },
    imposta: (d) => { bozza.O[d.k] = +d.v; },
    passo: (d) => { const v = SEZIONI.flatMap((s) => s.voci).find((x) => x.k === d.k), x = bozza.O[d.k]; let y = x + v.passo * d.d; if (v.passo === 1 && x % 1) y = d.d > 0 ? Math.ceil(x) : Math.floor(x); bozza.O[d.k] = Math.min(v.max, Math.max(v.min, y)); },
    base: () => { bozza.O = { ...ripulisci({}), n: S.fase === "attesa" ? 2 : S.O.n }; }, scarta: () => { bozza = null; },
    salva: () => { cmd("salva", { O: ripulisci(bozza.O), nomi: bozza.nomi }); salvato = Date.now(); S.O = { ...ripulisci(bozza.O), n: S.fase === "attesa" ? bozza.O.n : S.O.n }; bozza.nomi.forEach((n, i) => { S.squadre[i].nome = n; }); bozza = null; setTimeout(() => mostra(), 2600); },
    fine: () => { if (confirm("Interrompere la partita e azzerare punti e monete?")) cmd("nuova"); return true; }
  };
  app.onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return; const { a, c, ...d } = b.dataset;
    if (document.activeElement?.tagName === "INPUT") document.activeElement.blur();
    if (a) { if (!azioni[a](d)) mostra(true); return; }
    if (c) { navigator.vibrate?.(25); cmd(c, Object.fromEntries(Object.entries(d).map(([k, v]) => [k, +v]))); }
  };
  app.oninput = (e) => { const t = e.target; if (t.dataset.campo === "nome") provv.nome = t.value; else if (t.dataset.campo === "squadra") bozza.nomi[+t.dataset.i] = t.value; };
  app.addEventListener("focusout", () => setTimeout(() => mostra(), 60));
  app.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") e.target.blur(); });
  let tocco = null, ultimo = 0;
  app.addEventListener("pointerdown", (e) => { if (e.target.closest(".giro")) { tocco = { x: e.clientX, y: e.clientY }; e.target.setPointerCapture(e.pointerId); } });
  app.addEventListener("pointermove", (e) => { if (!tocco || Date.now() - ultimo < 40) return; ultimo = Date.now(); cmd("vista", { dx: e.clientX - tocco.x, dy: e.clientY - tocco.y }); tocco = { x: e.clientX, y: e.clientY }; });
  const su = () => { if (tocco) { tocco = null; mostra(); } }; app.addEventListener("pointerup", su); app.addEventListener("pointercancel", su);
  mostra();
}
