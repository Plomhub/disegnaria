// Collegamento diretto (WebRTC) tra TV, visore e telefoni.
import { VERSIONE } from "./opzioni.js";
const PREFISSO = "disegnaria3d-";
const q = new URLSearchParams(location.search).get("server"); // solo per prove in locale
const OPZ = q ? { host: q.split(":")[0], port: +q.split(":")[1], path: "/", secure: false, config: { iceServers: [] } } : {};
const Peer = window.Peer;

export const leggi = (k) => { try { return JSON.parse(localStorage.getItem("disegnaria." + k)); } catch { return null; } };
export const salva = (k, v) => { try { localStorage.setItem("disegnaria." + k, JSON.stringify(v)); } catch {} };

const nuovoCodice = () => String(1000 + Math.floor(Math.random() * 9000));

// La TV: riceve tutti gli altri dispositivi.
export class Centro {
  constructor({ codice, messaggio, cambio }) {
    this.messaggio = messaggio; this.cambio = cambio;
    this.linee = new Set(); this.codice = leggi("codiceTV") || nuovoCodice(); this.pronto = false; this.prove = 0;
    this.apri();
    setInterval(() => this.controlla(), 2000);
  }
  apri() {
    const peer = this.peer = new Peer(PREFISSO + this.codice, OPZ);
    peer.on("open", () => { this.pronto = true; this.prove = 0; salva("codiceTV", this.codice); this.cambio(); });
    peer.on("connection", (c) => {
      c.ruolo = c.metadata?.ruolo;
      c.on("open", () => {
        if (c.ruolo === "visore") for (const l of [...this.linee]) if (l.ruolo === "visore") this.togli(l);
        c.visto = Date.now(); this.linee.add(c); this.cambio(c);
      });
      c.on("data", (m) => { c.visto = Date.now(); if (m.t === "ping") c.send({ t: "pong" }); else if (this.linee.has(c)) this.messaggio(m, c); });
      c.on("close", () => this.togli(c)); c.on("error", () => this.togli(c));
    });
    peer.on("error", (e) => {
      if (peer !== this.peer || this.pronto) return;
      peer.destroy();
      if (e.type === "unavailable-id" && ++this.prove > 12) { this.codice = nuovoCodice(); this.prove = 0; }
      setTimeout(() => this.apri(), 2000); this.cambio();
    });
  }
  togli(c) { if (this.linee.delete(c)) { try { c.close(); } catch {} this.cambio(); } }
  controlla() {
    // il servizio che presenta i dispositivi può cadere anche se quelli già collegati restano: si insiste finché non torna
    if (this.pronto && this.peer.destroyed) { this.pronto = false; this.apri(); this.cambio(); }
    else if (this.pronto && this.peer.disconnected) { try { this.peer.reconnect(); } catch {} }
    for (const c of [...this.linee]) if (Date.now() - c.visto > 9000) this.togli(c);
  }
  quanti(ruolo) { return [...this.linee].filter((c) => c.ruolo === ruolo).length; }
  invia(m, ruolo) { for (const c of this.linee) if (c.open && (!ruolo || c.ruolo === ruolo)) c.send(m); }
}

// Visore e telefoni: si collegano alla TV e si ricollegano da soli.
export class Filo {
  constructor(codice, ruolo, { messaggio, stato }) {
    Object.assign(this, { codice, ruolo, messaggio, avvisa: stato, aperto: false, giro: 0 });
    this.apri();
    this.timer = setInterval(() => {
      if (this.aperto && Date.now() - this.visto > 7000) this.riprova("perso");
      else if (this.aperto) this.invia({ t: "ping" });
      else if (Date.now() - this.inizio > 12000) this.riprova("perso");
    }, 2000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && !this.aperto && !this.chiuso) this.riprova("perso"); });
  }
  apri() {
    const giro = ++this.giro, vale = () => giro === this.giro && !this.chiuso;
    this.inizio = Date.now(); try { this.peer?.destroy(); } catch {}
    const peer = this.peer = new Peer(OPZ);
    peer.on("open", () => {
      if (!vale()) return;
      const c = this.linea = peer.connect(PREFISSO + this.codice, { reliable: true, serialization: "json", metadata: { ruolo: this.ruolo, ver: VERSIONE } });
      c.on("open", () => { if (!vale()) return; this.aperto = true; this.visto = Date.now(); this.avvisa("collegato"); });
      c.on("data", (m) => { if (!vale()) return; this.visto = Date.now(); if (m.t !== "pong") this.messaggio(m); });
      c.on("close", () => vale() && this.riprova("perso"));
    });
    peer.on("error", (e) => vale() && !this.aperto && this.riprova(e.type === "peer-unavailable" ? "nontrovato" : "perso"));
  }
  riprova(motivo) {
    this.aperto = false; this.giro++; this.inizio = Date.now(); this.avvisa(motivo);
    clearTimeout(this.attesa); this.attesa = setTimeout(() => { if (!this.chiuso) this.apri(); }, 1500);
  }
  chiudi() { this.chiuso = true; clearInterval(this.timer); clearTimeout(this.attesa); try { this.peer?.destroy(); } catch {} }
  invia(m) { if (this.aperto && this.linea.open) this.linea.send(m); }
}
