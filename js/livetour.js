// "Touring now": the buyer walks through the home, taps, says what they see, taps again. Every clip is kept on the phone at
// once (js/clips.js) and its words land in the home's private notes, room by room. Nothing is recorded between taps: in
// Florida everyone in a private conversation has to agree to a recording (s. 934.03(2)(d)), so it never just runs along.
import { ROOMS, NOTE_KEEP } from "./journal.js";
import { openMic, keepClip, dropClip, clipsOf, CLIP_MS } from "./clips.js";

const TOUR_MS = 4 * 3600e3, LIVE = "toured.live";
const $ = (s, el = document) => el.querySelector(s);

/** The tour someone is on (survives a reload): { who, id, address, at }, or null. */
export function liveTour(who) {
  try { const t = JSON.parse(localStorage.getItem(LIVE)); return t && who && t.who === who && Date.now() - t.at < TOUR_MS ? t : null; } catch { return null; }
}
const remember = (t) => { try { if (t) localStorage.setItem(LIVE, JSON.stringify(t)); else localStorage.removeItem(LIVE); } catch { /* it just won't survive a reload */ } };

/** `ctx`: app, modal, form, MIC, clock, send (js/clips.js clipSender), finish(home, typing). */
export function setupLive({ app, modal, form, MIC, clock, send, finish }) {
  const { store, esc } = app;
  let on = null; // { who, home, room, rec, waiting: [clips], msg, bad, lock }
  const note = () => store.getTour(on.home.id, on.who)?.note || "";
  const full = () => note().length > NOTE_KEEP - 300;

  function open(home) {
    on = { who: store.accountId(), home, room: "", rec: null, waiting: [], msg: "", bad: false, lock: null };
    remember({ who: on.who, id: home.id, address: home.address, at: Date.now() });
    form.innerHTML = `
      <h2 id="tourTitle">Touring now</h2>
      <p class="muted" translate="no">${esc(home.address)}</p>
      <div class="quick-q lt-rooms"><b id="lt-where">Where are you? <span class="muted">(optional)</span></b>
        <span class="tag-pick" role="group" aria-labelledby="lt-where">${Object.keys(ROOMS).map((r, i) => `<input type="checkbox" name="room" value="${esc(r)}" id="lt-${i}"><label for="lt-${i}">${r}</label>`).join("")}</span></div>
      <div class="lt-talk"><button class="lt-mic" type="button" id="ltMic"></button><p class="lt-msg" id="ltMsg" role="status"></p></div>
      <p class="lt-busy" id="ltBusy" hidden><span>Voice notes are busy. What you said is safe on this phone.</span> <button class="linkbtn" type="button" id="ltType">Type instead</button></p>
      <div class="lt-said" id="ltSaid"></div>
      <p class="tj-hint">Records only while the button is red. Record yourself only: in Florida, everyone in a conversation has to agree to be recorded.</p>
      <p class="tj-hint">Private. Groq, an AI service, turns it into text, then the recording is deleted.</p>
      <div class="modal-actions tj-actions lt-end"><button class="btn" type="submit" id="ltDone">Finish tour</button></div>`;
    form.oninput = (e) => { // one room at a time; tapping it again clears it
      if (e.target.name !== "room") return;
      const pick = e.target.checked ? e.target.value : "";
      if (on.rec && pick !== on.room) stop(); // what was said so far belongs to the room they were in
      on.room = pick;
      for (const x of form.querySelectorAll("[name=room]")) x.checked = x.value === pick;
    };
    form.onsubmit = (e) => { e.preventDefault(); done(); };
    $("#ltType").onclick = () => done(true);
    $("#ltMic").onclick = () => (on.rec ? stop() : start());
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    awake();
    refresh();
  }
  function draw() {
    if (!on || !$("#ltMic")) return;
    const b = $("#ltMic"), rec = Boolean(on.rec);
    if (b.dataset.on !== String(rec)) {
      b.dataset.on = String(rec); b.classList.toggle("is-on", rec);
      b.innerHTML = rec ? `<span class="tj-dot" aria-hidden="true"></span><span>Stop</span><span id="ltTime" translate="no">0:00</span>` : `${MIC}<span>Tap and talk</span>`;
    }
    b.disabled = !rec && full();
    $("#ltMsg").textContent = full() && !rec ? "Your notes for this home are full. Finish the tour, then shorten them." : on.msg || (rec ? "Say what you see, hear and think." : "Say what you notice, then tap again to stop.");
    $("#ltMsg").classList.toggle("is-bad", on.bad);
    $("#ltBusy").hidden = !(send.busy && on.waiting.length);
    const lines = note().split("\n").filter(Boolean);
    $("#ltSaid").innerHTML = lines.length || on.waiting.length ? `<b>Your notes so far</b>
      ${lines.map((l) => `<p translate="no">${esc(l)}</p>`).join("")}
      ${on.waiting.map((c) => `<p class="lt-wait"><span>${c.room ? `<span translate="no">${esc(c.room)}: </span>` : ""}${send.now === c.id ? `<span class="nl-spin" aria-hidden="true"></span> <span>Writing down what you said…</span>` : c.why === "full" ? `<span>Not in your notes yet, they're full:</span> <span class="held-text" tabindex="0" translate="no">${esc(c.text)}</span>` : `<span>Saved on this phone. We'll write it down when we can.</span>`}</span> <span class="muted" translate="no">${clock(c.ms)}</span></p>`).join("")}` : "";
  }
  /** Reads what is waiting for this home, and draws. */
  async function refresh(msg, bad = false) {
    const me = on;
    if (!me) return;
    if (msg !== undefined) { me.msg = msg; me.bad = bad; }
    const mine = (await clipsOf(me.who)).filter((c) => c.home.id === me.home.id);
    if (on === me) { me.waiting = mine; draw(); }
  }

  async function start() {
    const me = on;
    if (me.rec || me.asking) return;
    me.asking = true;
    let mic;
    try { mic = await openMic(); } catch (e) { me.asking = false; me.msg = e.message; me.bad = true; return draw(); }
    me.asking = false;
    if (on !== me || me.who !== store.accountId()) { mic.stream.getTracks().forEach((t) => t.stop()); return; } // closed while the phone was asking
    const { stream, recorder } = mic, r = me.rec = { recorder, room: me.room && (app.isEs ? ROOMS[me.room] : me.room), at: Date.now(), chunks: [] };
    recorder.ondataavailable = (e) => { if (e.data?.size) r.chunks.push(e.data); };
    r.saved = new Promise((ok) => {
      recorder.onstop = async () => {
        clearInterval(r.timer); stream.getTracks().forEach((t) => t.stop());
        const ms = Date.now() - r.at;
        me.rec = null;
        if (ms < 700 || !r.chunks.length) { if (on === me) refresh("That was too short. Tap, talk, then tap Stop.", true); return ok(); }
        const type = recorder.mimeType || r.chunks[0].type, data = await new Blob(r.chunks, { type }).arrayBuffer();
        const kept = await keepClip({ id: `${r.at}-${Math.random().toString(36).slice(2, 8)}`, who: me.who, home: me.home, room: r.room, at: r.at, ms, type, data });
        ok();
        if (on === me) await refresh(!kept ? "This phone can't keep recordings. Leave this page open until your words show up." : ms >= CLIP_MS ? "90 seconds saved. Tap to keep talking." : "Saved. Keep walking, and tap when you see something else.", !kept);
        if (me.who === store.accountId()) send(me.who);
      };
    });
    stream.getAudioTracks()[0]?.addEventListener("ended", stop); // a phone call took the microphone
    recorder.start();
    navigator.vibrate?.(30);
    me.msg = ""; me.bad = false;
    draw();
    r.timer = setInterval(() => {
      const ms = Date.now() - r.at;
      if ($("#ltTime")) $("#ltTime").textContent = clock(ms);
      if (ms >= CLIP_MS) stop();
    }, 250);
  }
  /** Ends the recording; the clip is kept. Resolves once it is. */
  function stop() {
    const r = on?.rec;
    if (!r) return Promise.resolve();
    if (r.recorder.state !== "inactive") { r.recorder.stop(); navigator.vibrate?.(30); }
    return r.saved;
  }
  async function done(typing = false) {
    const { home } = on;
    await stop();
    remember(null);
    if (!on) return;
    on.lock?.release?.().catch(() => {}); on = null;
    finish(home, typing);
  }
  /** The window closed (X, Back, account change): the tour can be picked up again for a while. */
  function closed() {
    if (!on) return false;
    stop(); on.lock?.release?.().catch(() => {}); on = null;
    return true;
  }
  async function awake() { // the screen stays on, so a lock screen doesn't cut them off
    const me = on;
    try { const l = await navigator.wakeLock?.request("screen"); if (on === me && me) me.lock = l; else l?.release?.(); } catch { /* low battery, or not supported */ }
  }
  document.addEventListener("visibilitychange", () => { if (!on) return; if (document.visibilityState === "hidden") stop(); else { awake(); send(on.who); } });
  /** The home was taken off My tours: its clips go too. */
  async function forget(who, id) { for (const c of await clipsOf(who)) if (c.home.id === id) await dropClip(c.id); if (liveTour(who)?.id === id) remember(null); }

  return { open, stop, closed, refresh, forget, home: () => on?.home || null, who: () => on?.who || null };
}
