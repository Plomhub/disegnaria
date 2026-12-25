// Punto di partenza: capisce su quale dispositivo siamo e apre la pagina giusta.
import { leggi, salva } from "./rete.js";
const app = document.getElementById("app");
const param = new URLSearchParams(location.hash.slice(1));
const nelVisore = /OculusBrowser|Quest/i.test(navigator.userAgent);

const apriTV = async () => (await import("./tv.js")).avvia(app);
const apri = { visore: async (c) => (await import("./visore.js")).avvia(app, c), tel: async (c) => (await import("./telecomando.js")).avvia(app, c) };

export function chiediCodice(ruolo, errore = "") {
  let codice = ""; const vecchio = leggi("codice");
  const disegna = () => {
    app.className = "centro";
    app.innerHTML = `<section class="codice"><h1>Il codice sulla TV</h1>
      <div class="cifre">${[0, 1, 2, 3].map((i) => `<b>${codice[i] ?? ""}</b>`).join("")}</div>
      <p class="errore">${errore}</p>
      ${vecchio && !codice ? `<button class="grande" data-n="v">Usa ancora ${vecchio}</button>` : ""}
      <div class="tasti">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-n="${n}">${n}</button>`).join("")}
      <button data-n="x" aria-label="Cancella">⌫</button><button data-n="0">0</button><span></span></div></section>`;
  };
  app.onclick = (e) => {
    const n = e.target.closest("button")?.dataset.n; if (!n) return; errore = "";
    if (n === "v") codice = vecchio; else if (n === "x") codice = codice.slice(0, -1); else codice = (codice + n).slice(0, 4);
    if (codice.length === 4) { app.onclick = null; salva("codice", codice); apri[ruolo](codice); } else disegna();
  };
  disegna();
}

function inizio() {
  app.className = "centro";
  app.innerHTML = `<section class="scelta"><h1>Disegnaria</h1><p>Disegna nell'aria, gli altri indovinano.</p>
    <button class="grande" data-r="tv">Questa è la TV</button>
    <button class="secondo" data-r="tel">Questo è il telecomando</button>
    <button class="secondo" data-r="visore">Questo è il visore</button></section>`;
  app.onclick = (e) => {
    const r = e.target.closest("button")?.dataset.r; if (!r) return; app.onclick = null;
    r === "tv" ? apriTV() : chiediCodice(r);
  };
}

if (param.has("tel")) { salva("codice", param.get("tel")); apri.tel(param.get("tel")); }
else if (nelVisore || param.has("visore")) chiediCodice("visore");
else inizio();
