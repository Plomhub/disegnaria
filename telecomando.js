// Il telefono: telecomando della partita.
import { Filo } from "./rete.js";
import { chiediCodice } from "./gioco.js";
import { COLORI } from "./squadre.js";
const testo = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function avvia(app, codice) {
  app.className = "tel"; let S = null, visore = false, rete = "cerco", html = "";
  const sveglio = () => navigator.wakeLock?.request("screen").catch(() => {});
  sveglio(); document.addEventListener("visibilitychange", () => !document.hidden && sveglio());
  const filo = new Filo(codice, "tel", { stato: (s) => { rete = s; mostra(); }, messaggio: (m) => { if (m.t === "stato") { S = m.S; visore = m.visore; mostra(); } } });
  const cmd = (c, m) => filo.invia({ t: "cmd", c, ...m });

  const gruppo = (nome, valori, attuale, unita) => `<div class="opz"><span>${unita}</span><div style="--n:${valori.length}">${valori.map((v) => [].concat(v)).map(([v, s = v]) => `<button data-c="opzioni" data-${nome}="${v}" class="${v === attuale ? "scelto" : ""}">${s}</button>`).join("")}</div></div>`;
  function mostra() {
    if (app.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    let h;
    if (rete !== "collegato" || !S) {
      h = `<section class="vuoto"><h1>${rete === "nontrovato" ? "Non trovo la TV" : "Mi collego alla TV…"}</h1><p>Codice ${testo(codice)}. ${rete === "nontrovato" ? "Controlla che la pagina della TV sia aperta e che il codice sia lo stesso." : "Ci vogliono pochi secondi."}</p><button class="secondo" data-c="_codice">Cambia codice</button></section>`;
    } else {
      const a = S.turno % S.n, squadre = S.squadre.slice(0, S.n), sec = Math.ceil(S.resta / 1000), nome = testo(S.squadre[a].nome);
      const punti = `<div class="punti">${squadre.map((s, i) => `<div class="${i === a && S.fase !== "finale" ? "attiva" : ""}" style="--c:${COLORI[i]}"><span>${testo(s.nome)}</span><p><button data-c="punto" data-i="${i}" data-d="-1" aria-label="Togli un punto">−</button><b>${s.punti}</b><button data-c="punto" data-i="${i}" data-d="1" aria-label="Aggiungi un punto">+</button></p></div>`).join("")}</div>`;
      if (S.fase === "attesa") h = `<h1>Prepara la partita</h1>${gruppo("n", [2, 3, 4], S.n, "Squadre")}
        <div class="nomi">${squadre.map((s, i) => `<label style="--c:${COLORI[i]}"><input data-i="${i}" maxlength="16" aria-label="Nome squadra ${i + 1}" value="${testo(s.nome)}"></label>`).join("")}</div>
        ${gruppo("modo", [[0, "Un disegno"], [1, "Finché c'è tempo"]], S.modo, "In ogni turno")}${gruppo("durata", [60, 90, 120], S.durata, "Secondi per turno")}${gruppo("turni", [2, 3, 5], S.turni, "Turni per squadra")}
        <p class="nota">${visore ? "Visore collegato." : "Il visore non è ancora collegato."}</p><button class="grande" data-c="inizia" ${visore ? "" : "disabled"}>Inizia</button>`;
      else {
        h = punti;
        if (S.fase === "pronto") h += `<section class="vuoto"><h1>Tocca a ${nome}</h1><p>${visore ? "Passate il visore a chi disegna. Si parte quando preme «Sono pronto»." : "Il visore è scollegato: riaprite la sua pagina."}</p><button class="secondo" data-c="ricentra">Ricentra la finestra nel visore</button></section>`;
        if (S.fase === "gioco") h += `<div class="stato"><b class="${sec <= 10 && S.iniziato ? "poco" : ""}">${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}</b><span>${!visore ? "Visore scollegato" : S.punti == null ? "Sta scegliendo la parola" : "In palio: " + S.punti}</span></div>
          <button class="ok" data-c="ok" ${S.punti == null ? "disabled" : ""}>Indovinata</button>
          <div class="due"><button class="secondo" data-c="passa" ${S.punti == null ? "disabled" : ""}>Passa</button><button class="secondo" data-c="pausa" ${S.iniziato ? "" : "disabled"}>${S.pausa ? "Riprendi" : "Pausa"}</button></div>
          <div class="giro">Trascina qui per girare il disegno</div><div class="due"><button class="filo" data-c="vista" data-auto="1">Vista automatica</button><button class="filo" data-c="ricentra">Ricentra nel visore</button></div>`;
        if (S.fase === "esito") h += `<section class="vuoto"><h1>${{ ok: "Indovinata!", passa: "Non indovinata" }[S.motivo] || "Tempo scaduto"}</h1><p>${S.motivo === "tempo" ? "Se l'ultima era giusta al pelo, correggi" : "Se serve, correggi"} i punti con + e −.</p><button class="grande" data-c="avanti">${S.turno + 1 >= S.turni * S.n ? "Risultato finale" : "Prossimo turno"}</button></section>`;
        if (S.fase === "finale") h += `<section class="vuoto"><h1>Fine partita</h1><button class="grande" data-c="nuova">Nuova partita</button></section>`;
        else h += `<button class="filo" data-c="_fine">Interrompi la partita</button>`;
      }
    }
    const vivo = S && rete === "collegato" && ["pronto", "gioco", "esito"].includes(S.fase);
    app.classList.toggle("turno", !!vivo); app.style.setProperty("--c", vivo ? COLORI[S.turno % S.n] : "#ffd23f");
    if (h === html) return;
    // durante il trascinamento non ricostruire la pagina
    if (tocco && S?.fase === "gioco") { const b = app.querySelector(".stato b"); if (b) b.textContent = /<b class="[^"]*">([^<]+)<\/b><span>/.exec(h.split('class="stato"')[1] || "")?.[1] ?? b.textContent; return; }
    app.innerHTML = html = h;
  }
  app.onclick = (e) => {
    const b = e.target.closest("button[data-c]"); if (!b) return; const { c, ...d } = b.dataset;
    if (c === "_codice") { filo.chiudi(); app.onclick = null; return chiediCodice("tel"); }
    if (c === "_fine") { if (confirm("Interrompere la partita e azzerare i punti?")) cmd("nuova"); return; }
    navigator.vibrate?.(25);
    cmd(c, Object.fromEntries(Object.entries(d).map(([k, v]) => [k, +v])));
  };
  app.addEventListener("change", (e) => { if (e.target.tagName === "INPUT") { cmd("opzioni", { i: +e.target.dataset.i, nome: e.target.value }); } });
  app.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") e.target.blur(); });
  let tocco = null, ultimo = 0;
  app.addEventListener("pointerdown", (e) => { if (e.target.closest(".giro")) { tocco = { x: e.clientX, y: e.clientY }; e.target.setPointerCapture(e.pointerId); } });
  app.addEventListener("pointermove", (e) => { if (!tocco || Date.now() - ultimo < 40) return; ultimo = Date.now(); cmd("vista", { dx: e.clientX - tocco.x, dy: e.clientY - tocco.y }); tocco = { x: e.clientX, y: e.clientY }; });
  const su = () => { if (tocco) { tocco = null; mostra(); } }; app.addEventListener("pointerup", su); app.addEventListener("pointercancel", su);
  mostra();
}
