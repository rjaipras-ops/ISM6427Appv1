// The tour journal's screens ("My tours"): the notes window, voice notes, the list and the side-by-side comparison.
// Talking while walking through a home: js/livetour.js, with the recordings waiting in js/clips.js.
// Loaded only when someone opens one of them (js/app.js), so it never slows the first page down.
// The notes are private: js/store.js keeps them in this browser and on the account; rules in js/journal.js.
import { DECISIONS, PASS_REASONS, NOTE_KEEP, MAX_COMPARE, joinNotes, noteParts, voiceWanted, addSaid, saidFits } from "./journal.js";
import { recType, openMic, clipsOf, keepClip, dropClip, clipSender, oneTab, claimClip, saidAlready, markSaid, CLIP_MS } from "./clips.js";
import { KINDS, NOTE, suggest, aboutPeople, shareReview } from "./noteideas.js";
import { setupLive } from "./livetour.js";
import { sameHome } from "./homekey.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function setup(app) {
  const { S, store, esc, toast } = app;
  const modal = $("#tourModal"), form = $("#tourForm");
  const localDay = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const starText = (n) => (n ? `<span class="tj-stars" role="img" aria-label="${n} of 5 stars">${"★".repeat(n)}<i>${"★".repeat(5 - n)}</i></span>` : "");
  const badge = (t) => (t.decision ? `<span class="tj-badge tj-${t.decision}">${DECISIONS[t.decision]}</span>` : "");
  const where = () => ({ account: "kept on your account", waiting: store.toursSending() ? "saving to your account…" : "kept on this device", device: "kept in this browser" })[store.toursKept()];

  /* ---------- the notes window ---------- */
  // `who`: the account it was opened on (null: not signed in). Everything in it is saved to that account only.
  let cur = null; // { who, home: { id, address }, touched, base, onClose }
  let shareWho; // the account whose notes "Help the next buyer?" or the comparison shows
  let saveTimer = 0, sendTimer = 0;
  const entryOf = (home) => store.getTour(home.id, store.accountId()) || { id: home.id, address: home.address, toured: localDay(), decision: null, rating: null, why: [], note: "" };

  function readForm() {
    const fd = new FormData(form);
    return { ...cur.base, toured: fd.get("toured") || null, decision: fd.get("decision"), rating: Number(fd.get("myRating")) || null, why: fd.getAll("why"), note: String(fd.get("note") || "") };
  }
  function save() {
    clearTimeout(saveTimer); saveTimer = 0;
    if (!cur) return;
    const t = readForm(), now = store.getTour(t.id, cur.who);
    if (now && now.at > (cur.base.at || 0) && now.note !== cur.base.note) { // changed meanwhile, on another device or tab: keep both
      t.note = joinNotes(t.note, now.note);
      if (t.note !== form.elements.note.value) form.elements.note.value = t.note;
    }
    const stored = store.putTour(t, cur.who);
    cur.base = store.getTour(t.id, cur.who) || t;
    cur.touched = true;
    if (!cur.who) return status(stored ? "Saved in this browser" : "This browser couldn't save your note. Sign in to keep it.");
    status(stored ? "Saved on this device" : "Not saved yet. Keep this page open.");
    if (held.some((c) => c.home.id === t.id && saidFits(t.note, c.text, c.room))) writeDown(cur.who); // there's room now
    clearTimeout(sendTimer); sendTimer = setTimeout(send, 5000); // once they pause
  }
  const status = (text) => { const s = $("#tourSaved"); if (s) s.textContent = text; };
  const NOT_YET = "Saved on this device, but not on your account yet. We'll keep trying.";
  const NOT_SAVED = "This browser's storage is full, and your account couldn't be reached. Keep this page open: we'll keep trying.";
  /** To the account, and says whether it got there. */
  async function send() {
    clearTimeout(sendTimer); sendTimer = 0;
    const open = cur;
    if (!open?.who || open.who !== store.accountId()) return;
    const ok = await store.syncTours();
    if (cur !== open || saveTimer || sendTimer) return;
    const now = store.getTour(open.home.id, open.who);
    if (now && now.at > (open.base.at || 0) && form.elements.note.value === open.base.note) { open.base = now; fill(now); }
    status(ok ? "Saved to your account" : store.tourSafe(open.home.id, open.who) ? NOT_YET : NOT_SAVED);
  }
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 250); };

  function fill(t) {
    form.elements.toured.value = t.toured || "";
    for (const x of $$("[name=decision]", form)) x.checked = x.value === t.decision;
    for (const x of $$("[name=myRating]", form)) x.checked = Number(x.value) === t.rating;
    for (const x of $$("[name=why]", form)) x.checked = t.why.includes(x.value);
    form.elements.note.value = t.note;
    $("#tourWhy").hidden = t.decision !== "passed";
    $("#tourRemove").hidden = !store.getTour(t.id, cur.who);
    shareButton();
  }
  // "Turn into a tour review": once there's something to share, for a home they can review and haven't yet.
  const canShare = (home) => { const l = S.byId.get(home.id); return !reviewed(home) && !(l && app.reviewsOffFor(l.ListingId, l.MlsNumber, store.homeKeyOf(l))); };
  function shareButton() { const b = $("#tourToReview"); if (b) b.hidden = !(form.elements.note.value.trim() || form.elements.myRating.value); }

  const canRecord = () => Boolean(S.features?.voice && store.isRemote() && window.MediaRecorder && navigator.mediaDevices?.getUserMedia && recType() != null);
  const MIC = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

  function openNotes(home, { onClose = null } = {}) {
    const t = entryOf(home);
    cur = { who: store.accountId(), home, base: t, touched: false, onClose };
    const picks = (name, opts, type = "radio") => `<span class="tag-pick" role="${type === "radio" ? "radiogroup" : "group"}" aria-labelledby="tq-${name}">${opts.map(([v, l], i) => `<input type="${type}" name="${name}" value="${esc(v)}" id="t-${name}-${i}"><label for="t-${name}-${i}">${l}</label>`).join("")}</span>`;
    form.innerHTML = `
      <h2 id="tourTitle">My tour notes</h2>
      <p class="muted" translate="no">${esc(home.address)}</p>
      <p class="tj-private">Private. Other iToured users can't see your notes.</p>
      <div class="quick-q"><b id="tq-decision">What do you think?</b>${picks("decision", Object.entries(DECISIONS))}</div>
      <div class="quick-q" id="tourWhy" hidden><b id="tq-why">Why did you pass?</b>${picks("why", PASS_REASONS.map((r) => [r, r]), "checkbox")}</div>
      <div class="quick-q quick-stars"><div class="rate-row"><span>My rating</span><span class="star-input" role="radiogroup" aria-label="My rating">
        ${[5, 4, 3, 2, 1].map((n) => `<input type="radio" id="t-r-${n}" name="myRating" value="${n}"><label for="t-r-${n}" title="${n} star${n > 1 ? "s" : ""}">★</label>`).join("")}</span></div></div>
      <label class="quick-q quick-date"><b>Date you toured</b><input type="date" name="toured" max="${localDay()}"></label>
      <div class="tj-note"><label for="tourNote">My notes</label>
        <div id="tourVoice"></div>
        <textarea id="tourNote" name="note" rows="5" maxlength="${NOTE_KEEP}" placeholder="e.g. Loved the kitchen. The roof looks old. Traffic noise in the main bedroom."></textarea></div>
      <p class="tj-saved muted" id="tourSaved" role="status"></p>
      ${store.isRemote() && !S.user ? `<p class="tj-keep"><button class="linkbtn" type="button" id="tourSignIn">Sign in</button> <span>to keep your notes and see them on your other devices.</span></p>` : ""}
      <div class="modal-actions tj-actions">
        <button class="linkbtn danger" type="button" id="tourRemove" hidden>Remove</button>
        ${canShare(home) ? `<button class="btn btn-ghost" type="button" id="tourToReview" hidden>Turn into a tour review</button>` : ""}
        <button class="btn" type="submit" id="tourDone">Done</button>
      </div>`;
    fill(t);
    drawVoice();
    form.oninput = (e) => {
      if (e.target.name === "decision") $("#tourWhy").hidden = e.target.value !== "passed";
      if (e.target.name === "note") saveSoon(); else save();
      $("#tourRemove").hidden = false;
      shareButton();
    };
    form.onsubmit = (e) => { e.preventDefault(); save(); modal.close(); toast("Saved to My tours"); };
    if ($("#tourToReview")) $("#tourToReview").onclick = () => {
      save();
      const t = store.getTour(home.id, cur.who);
      modal.addEventListener("close", () => setTimeout(() => { if (t && !modal.open) openShare(t); }), { once: true });
      modal.close();
    };
    $("#tourRemove").onclick = () => {
      if (!confirm(app.tr("Remove this home and its notes from My tours?"))) return;
      clearTimeout(saveTimer); saveTimer = 0;
      stopRecording({ discard: true });
      removedAt.set(home.id, Date.now());
      store.putTour({ id: home.id, gone: true }, cur.who);
      if (cur.who) live.forget(cur.who, home.id);
      cur.touched = true; cur.removed = true;
      modal.close(); toast("Removed from My tours");
    };
    if ($("#tourSignIn")) $("#tourSignIn").onclick = () => { if (saveTimer) save(); app.requireAuth(() => { $(".tj-keep", form)?.remove(); drawVoice(); }, "Sign in to keep your tour notes. They stay open behind this window."); };
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    // Another device may have a newer version: bring it in, unless they've started writing.
    const mine = cur;
    if (mine.who) store.syncTours().then(() => {
      const now = cur === mine && !cur.touched && !saveTimer && store.getTour(home.id, mine.who);
      if (now && now.at > (cur.base.at || 0)) { cur.base = now; fill(now); }
    });
  }
  modal.addEventListener("close", () => {
    if (live.closed()) { app.changed(); return; }
    if (!cur) return;
    if (saveTimer) save();
    clearTimeout(sendTimer); sendTimer = 0;
    stopRecording(); // what was said so far still becomes text
    const { who, home, touched, removed, onClose } = cur, t = store.getTour(home.id, who);
    cur = null; form.oninput = form.onsubmit = null;
    if (touched) {
      if (t && !removed && (t.note || t.decision || t.rating)) { app.step("tourNote"); if (store.getTours().some((x) => x.id !== home.id && (x.note || x.decision || x.rating))) app.step("tourAgain"); }
      if (who && who === store.accountId()) store.syncTours().then((ok) => { if (!ok && who === store.accountId()) toast(store.tourSafe(home.id, who) ? NOT_YET : NOT_SAVED); refresh(); });
    }
    onClose?.(home.id);
  });
  // Closing the tab or switching apps: keep what's typed, and stop the microphone.
  const leaving = () => { if (saveTimer) save(); if (cur?.touched && cur.who && cur.who === store.accountId()) store.syncTours({ leaving: true }); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { stopRecording(); leaving(); } });
  addEventListener("pagehide", leaving);

  /* ---------- voice notes ---------- */
  // One recording at a time. Its text goes to the home it was started for, even when the window is closed meanwhile.
  // It belongs to the account it was recorded on and to that entry: signed out, or the home removed meanwhile, it's dropped.
  const removedAt = new Map(); // home id -> when it was removed here
  let working = null; // the recording being turned into text
  let rec = null; // { who, at, home, recorder, stream, chunks, started, timer, discard }
  let voice = { state: "idle", msg: "" }, lastSaid = null; // lastSaid: { id, problem } the last clip with nothing in it
  const clock = (ms) => `${Math.floor(ms / 60e3)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
  const KEYBOARD = `<p class="tj-hint tj-kbd">Tip: tap the microphone on your keyboard to talk instead of typing.</p>`;
  function drawVoice() {
    const box = $("#tourVoice");
    if (!box) return;
    if (!canRecord()) {
      box.innerHTML = matchMedia("(pointer: coarse)").matches ? KEYBOARD : "";
      return;
    }
    box.innerHTML = `
      ${voice.state === "recording" ? `<button class="tj-mic is-on" type="button" id="micBtn"><span class="tj-dot" aria-hidden="true"></span><span>Stop</span> <span id="micTime" translate="no">0:00</span></button>`
        : voice.state === "working" ? `<button class="tj-mic" type="button" disabled><span class="nl-spin" aria-hidden="true"></span><span>Writing down what you said…</span></button>`
        : `<button class="tj-mic" type="button" id="micBtn">${MIC}<span>Record a voice note</span></button>`}
      <p class="tj-hint${voice.bad ? " is-bad" : ""}" id="micMsg" role="status">${esc(voice.msg || "Record your own thoughts after the tour, not other people. Up to 90 seconds.")}</p>
      <div class="tj-hint" id="clipsLeft" hidden></div>
      ${writeDown.busy ? KEYBOARD : ""}
      <p class="tj-hint">Groq, an AI service, turns it into text. iToured doesn't keep the recording.</p>
      ${voice.state === "idle" && matchMedia("(pointer: coarse)").matches ? `<p class="tj-keep"><span>Still in the home?</span> <button class="linkbtn" type="button" id="goLive">Talk as you walk</button></p>` : ""}
`;
    if ($("#goLive")) $("#goLive").onclick = () => { const { home } = cur; if (saveTimer) save(); modal.addEventListener("close", () => setTimeout(() => goLive(home)), { once: true }); modal.close(); };
    showLeft();
    if ($("#micBtn")) $("#micBtn").onclick = () => (voice.state === "recording" ? stopRecording() : startRecording());
  }
  const say = (state, msg = "", bad = false) => { voice.state = state; voice.msg = msg; voice.bad = bad; drawVoice(); };

  async function startRecording() {
    if (!S.user) { if (saveTimer) save(); app.requireAuth(() => { $(".tj-keep", form)?.remove(); say("idle", "Signed in. Tap the button to record."); }, "Sign in to use voice notes. Your notes stay open behind this window."); return; }
    if (rec || !cur) return;
    const home = cur.home, who = S.user.id;
    let mic;
    try { mic = await openMic(); } catch (e) { say("idle", e.message, true); return; }
    const { stream, recorder } = mic;
    if (cur?.home.id !== home.id || rec || S.user?.id !== who) { stream.getTracks().forEach((t) => t.stop()); return; } // closed while the phone was asking
    const r = rec = { who, at: Date.now(), home, recorder, stream, chunks: [], started: Date.now(), discard: false };
    recorder.ondataavailable = (e) => { if (e.data?.size) r.chunks.push(e.data); };
    recorder.onstop = () => {
      clearInterval(r.timer); r.stream.getTracks().forEach((t) => t.stop());
      if (rec === r) rec = null;
      if (r.discard) return say("idle");
      if (Date.now() - r.started < 700 || !r.chunks.length) return say("idle", "That was too short. Tap, talk, then tap Stop.", true);
      write({ who, at: r.at, home, ms: Date.now() - r.started, blob: new Blob(r.chunks, { type: recorder.mimeType || recType() }) });
    };
    stream.getAudioTracks()[0]?.addEventListener("ended", () => stopRecording()); // a phone call took the microphone
    recorder.start();
    say("recording");
    r.timer = setInterval(() => {
      const ms = Date.now() - r.started;
      if ($("#micTime")) $("#micTime").textContent = `${clock(ms)} / ${clock(CLIP_MS)}`;
      if (ms >= CLIP_MS) stopRecording();
    }, 250);
  }
  function stopRecording({ discard = false } = {}) {
    if (!rec) return;
    if (discard) rec.discard = true;
    if (rec.recorder.state !== "inactive") rec.recorder.stop();
  }
  function write(job) {
    const p = turnIntoText(job).finally(() => { if (working === p) working = null; });
    return (working = p);
  }
  /** The recording is kept on this phone first, like a clip of "Touring now": a full quota, no signal or a closed tab loses nothing. */
  async function turnIntoText({ who, at, home, ms, blob }) {
    const id = `${at}-${Math.random().toString(36).slice(2, 8)}`, open = () => cur?.home.id === home.id && cur.who === who;
    say("working");
    const kept = await keepClip({ id, who, home: { id: home.id, address: home.address }, room: "", at, ms, type: blob.type, data: await blob.arrayBuffer() });
    lastSaid = null;
    if (who === store.accountId()) await writeDown(who);
    const left = (await clipsOf(who)).find((c) => c.id === id);
    if (who !== store.accountId()) return say("idle"); // (it waits here for the account it was recorded on)
    if (lastSaid?.id === id) return say("idle", lastSaid.problem, true); // nothing in it to write down
    if (left && !left.why) {
      say("idle", kept ? writeDown.why : "This device can't keep recordings. Leave this page open until your words show up.", true);
      if (!open()) toast(kept ? "Your voice note is kept on this device. We'll write it down when we can." : "This device can't keep recordings. Leave this page open until your words show up.");
    } else if (left) {
      say("idle");
      if (left.why === "full" && !open()) toast("Your note for this home is full. What you said is waiting there.");
    } else if (!saidAlready(id)) say("idle"); // the home was removed meanwhile
    else if (open()) say("idle", "Added. Check the words and fix anything that's wrong.");
    else { say("idle"); toast("Voice note added to My tours"); }
  }

  /** Puts what someone said into the home's notes. `here`: in the open window, otherwise straight into My tours. `kept`: null
   *  once the words are saved for good, or "full" (no room: nothing was added) or "unsaved" (only on this page so far). */
  async function addWords({ id, who, home, room = "" }, text, base) {
    const here = cur?.home.id === home.id && cur.who === who, box = here ? form.elements.note : null, t = store.getTour(home.id, who) || base;
    const note = here ? box.value : t.note;
    if (!saidAlready(id)) { // (tried before, and only the saving was missing)
      if (!saidFits(note, text, room)) return { here, kept: "full" };
      if (here) {
        box.value = addSaid(note, text, room);
        cur.base = { ...cur.base, said: true };
        save(); shareButton();
        $("#tourRemove").hidden = false;
        box.scrollTop = box.scrollHeight;
      } else { store.putTour({ ...t, note: addSaid(note, text, room), said: true }, who); store.syncTours(); app.changed(home.id); }
      markSaid(id, store.tourSafe(home.id, who));
    }
    if (!store.tourSafe(home.id, who)) await store.syncTours();
    const safe = store.tourSafe(home.id, who);
    if (safe) markSaid(id, true);
    return { here, kept: safe ? null : "unsaved" };
  }

  /* ---------- touring now: talk as you walk ---------- */
  let held = []; // clips of the home whose notes are open that are written down, but not in the notes: there's no room
  const writeDown = clipSender({
    list: clipsOf, drop: dropClip, hold: keepClip, toText: (blob, ms) => store.voiceToText(blob, ms), alone: oneTab, claim: claimClip, said: saidAlready,
    wanted: (c) => (c.who !== S.user?.id || c.who !== store.accountId() ? null : voiceWanted(c, S.user.id, removedAt.get(c.home.id)) && !store.tourGoneSince(c.home.id, c.at, c.who)),
    add: async (c, text) => { if (!c.text) app.step("voiceNote"); return (await addWords(c, text, { ...c.home, toured: localDay(c.at), decision: null, rating: null, why: [], note: "" })).kept; },
    changed: (c, problem) => { if (problem) lastSaid = { id: c.id, problem }; if (live.home()) live.refresh(problem, Boolean(problem)); else if (problem && cur?.home.id === c.home.id) say("idle", problem, true); showLeft(); },
  });
  const live = setupLive({ app, modal, form, MIC, clock, send: writeDown, finish: (home, typing) => { openNotes(home, { onClose: app.changed }); if (typing) form.elements.note.focus(); writeDown(store.accountId()); } });
  async function showLeft() {
    const me = cur, el = $("#clipsLeft");
    if (!el || !me?.who) { held = []; return; }
    const mine = (await clipsOf(me.who)).filter((c) => c.home.id === me.home.id);
    if (cur !== me) return;
    held = mine.filter((c) => c.why === "full");
    const waiting = mine.some((c) => !c.why); // ("unsaved": the words are in the note already, and the line below it says what's wrong)
    el.hidden = !held.length && !waiting;
    el.innerHTML = held.length ? `<p class="is-bad">There's no room left in this note. Shorten it, and this is added by itself:</p>
      ${held.map((c) => `<p class="tj-held"><span class="held-text" tabindex="0" translate="no">${esc(c.room ? `${c.room}: ${c.text}` : c.text)}</span> <button class="linkbtn" type="button" data-unhold="${esc(c.id)}">Don't keep it</button></p>`).join("")}`
      : waiting ? `<p>Some of what you said is still on this device. It's added here when it's written down.</p>${voice.state === "idle" && !writeDown.now ? `<p class="tj-left"><button class="linkbtn" type="button" id="clipsNow">Try now</button><button class="linkbtn" type="button" id="clipsDrop">Delete it</button></p>` : ""}` : "";
    if ($("#clipsNow")) $("#clipsNow").onclick = async () => {
      say("working"); const ok = await writeDown(me.who);
      say("idle", ok ? "Added. Check the words and fix anything that's wrong." : writeDown.why, !ok);
    };
    if ($("#clipsDrop")) $("#clipsDrop").onclick = async () => {
      if (!confirm(app.tr("Delete what you recorded for this home and isn't written down yet?"))) return;
      for (const c of mine) if (!c.why && writeDown.now !== c.id) await dropClip(c.id);
      say("idle");
    };
    for (const b of $$("[data-unhold]", el)) b.onclick = async () => { if (confirm(app.tr("Delete these words?"))) { await dropClip(b.dataset.unhold); showLeft(); } };
  }
  function goLive(home) {
    if (!canRecord()) { openNotes(home, { onClose: app.changed }); return; }
    if (!S.user) { app.requireAuth(() => goLive(home), "Sign in once and your tour notes are kept on your account."); return; }
    live.open(home); writeDown(S.user.id);
  }
  /** Clips left from before (no signal, a closed tab): written down now. */
  const sendWaiting = () => { if (S.user) writeDown(S.user.id); };
  addEventListener("online", sendWaiting);

  /** Before signing out: what was just said still gets written down, on this account (at most `ms`). */
  async function finishVoice(ms = 12000) {
    stopRecording();
    if (live.home()) { await live.stop(); modal.close(); }
    if (S.user) await Promise.race([writeDown(S.user.id), new Promise((r) => setTimeout(r, ms))]); // (what doesn't get through stays here for this account)
    await new Promise((r) => setTimeout(r, 50)); // the recorder hands over its last piece
    if (working) await Promise.race([working, new Promise((r) => setTimeout(r, ms))]);
  }
  /** Someone else is signed in now (or nobody): nothing recorded before goes to them. */
  function accountChanged() {
    const id = store.accountId();
    if (rec && rec.who !== S.user?.id) stopRecording({ discard: true });
    if (live.home() && live.who() !== id) modal.close();
    sendWaiting();
    if (cur && cur.who !== id) {
      if (cur.who) { // someone else's notes are open: kept for them on this device, off the screen
        setTimeout(() => toast("Your notes were closed because the account changed. They're kept for the account you wrote them on."), 900); // (after "Signed in as…")
        modal.close();
      } else { cur.who = id; if (cur.touched || saveTimer) save(); } // written as a guest: they signed in to keep them
    } else if (!cur && modal.open && shareWho && shareWho !== id) modal.close();
    const compare = $("#compareModal");
    if (compare.open && shareWho && shareWho !== id) { compare.close(); $("#compareBody").innerHTML = ""; }
    picked = new Set([...picked].filter((x) => store.getTour(x)));
    if (voice.state === "idle") say("idle"); // (what it said was for the account before)
  }

  /* ---------- "Help the next buyer?": choose what goes into a public review ---------- */
  function openShare(t, onClose) {
    const parts = noteParts(t.note);
    shareWho = store.accountId();
    const kinds = parts.map(suggest);
    if (!parts.length && !t.rating) { toReview(t, shareReview(t, [])); return; }
    form.innerHTML = `
      <h2 id="tourTitle">Help the next buyer?</h2>
      <p class="muted" translate="no">${esc(t.address)}</p>
      <p class="tj-private">Tick what you want to share. You'll check it and certify your tour before anything is posted. The rest stays private.</p>
      <div class="tj-parts">
        ${t.rating ? `<label><input type="checkbox" name="stars"><span>${starText(t.rating)} <span>My rating</span></span></label>` : ""}
        ${parts.map((p, i) => `<div class="tj-part"><label><input type="checkbox" name="part" value="${i}"${aboutPeople(p) ? " disabled" : ""}><span translate="no">${esc(p)}</span></label>
          ${aboutPeople(p) ? `<p class="tj-hint">Stays private. Reviews describe the home and street, not safety or the people who live nearby.</p>` : `<div class="tj-kind"><select name="kind${i}" aria-label="What this is about">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}"${k === kinds[i] ? " selected" : ""}>${l}</option>`).join("")}</select></div>`}</div>`).join("")}
      </div>
      ${kinds.some((k) => k !== NOTE) ? `<p class="tj-hint">The labels are our guess, made on this device. Change any that are wrong.</p>` : ""}
      <div class="modal-actions"><button class="linkbtn" type="button" id="shareBack">Keep everything private</button><button class="btn" type="submit">Continue to the review</button></div>`;
    $("#shareBack").onclick = () => modal.close();
    form.oninput = null;
    form.onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(form), pre = shareReview(t, fd.getAll("part").map((i) => ({ text: parts[i], kind: fd.get(`kind${i}`) || NOTE })), { rating: fd.has("stars") });
      modal.close();
      toReview(t, pre);
    };
    cur = null;
    modal.showModal(); modal.scrollTop = 0;
  }
  function toReview(t, pre) {
    pre.onPosted = () => { app.step("noteReview"); if (t.said) app.step("voiceReview"); };
    const l = S.byId.get(t.id);
    if (l) { app.openReviewForm({ ...l, onReviewChange: () => app.changed(t.id) }, null, pre); return; }
    app.reviewByAddress(t.address, pre); // not listed on iToured (any more): Look up finds the home first
  }

  /* ---------- My tours ---------- */
  let filter = "", picked = new Set(), page = null;
  const reviewed = (t) => {
    if (!S.user) return false;
    const l = S.byId.get(t.id);
    if (l) return store.getReviewsForHome(l).some((r) => r.userId === S.user.id);
    return store.getReviewsByUser(S.user.id).some((r) => r.listingId === t.id || sameHome(r.address, t.address));
  };
  function cardHTML(t) {
    const l = S.byId.get(t.id);
    const name = `<span translate="no">${esc(t.address)}</span>`;
    const off = l && app.reviewsOffFor(l.ListingId, l.MlsNumber, store.homeKeyOf(l));
    return `<article class="tj-card" data-tour="${esc(t.id)}">
      <div class="tj-pic">${l?.primaryPhotoUrl ? `<img src="${esc(l.primaryPhotoUrl)}" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ""}${l ? app.houseSVG(l) : app.typeIcon("House")}</div>
      <div class="tj-main">
        <div class="tj-top">${badge(t)}${starText(t.rating)}${t.toured ? `<span class="muted">Toured ${app.fmtDate(t.toured)}</span>` : ""}</div>
        <h2>${l ? `<a href="${app.listingHref(l)}">${name}</a>` : name}</h2>
        <p class="tj-facts">${l ? `<b>${app.fmt$(l.ListPrice)}</b> ${app.factsHTML(l, "card")}` : `<span class="muted">Not for sale on iToured now</span>`}</p>
        ${t.why.length ? `<p class="tj-why"><b>Passed because:</b> ${t.why.map((w) => `<span>${esc(w)}</span>`).join(", ")}</p>` : ""}
        ${t.note ? `<p class="tj-text" translate="no">${esc(t.note)}</p>` : ""}
        ${l && app.isMls(l) ? `<p class="courtesy">${app.mlsMark()}<span>Courtesy of ${esc(l.ListOfficeName)}</span></p>` : ""}
        <div class="tj-btns">
          <button class="btn btn-ghost" type="button" data-tj="edit">${t.note || t.decision || t.rating ? "Edit notes" : "Add notes"}</button>
          ${reviewed(t) ? `<a class="linkbtn" href="#/my-reviews">You reviewed this home</a>` : off ? "" : `<button class="linkbtn" type="button" data-tj="share">Help the next buyer?</button>`}
          ${l ? `<label class="tj-cmp"><input type="checkbox" data-tj-pick ${picked.has(t.id) ? "checked" : ""}> <span>Compare</span></label>` : ""}
        </div>
      </div>
    </article>`;
  }
  function renderPage(el) {
    page = el;
    const all = store.getTours().sort((a, b) => String(b.toured || "").localeCompare(String(a.toured || "")) || b.at - a.at);
    picked = new Set([...picked].filter((id) => S.byId.has(id) && all.some((t) => t.id === id)));
    const count = (d) => all.filter((t) => t.decision === d).length;
    if (filter && !count(filter)) filter = "";
    const rows = filter ? all.filter((t) => t.decision === filter) : all;
    const mine = new Set(all.map((t) => t.id)), waiting = store.toursSending() ? 0 : store.toursWaiting();
    const saved = [...S.saved].reverse().map((id) => S.byId.get(id)).filter((l) => l && !mine.has(l.ListingId)).slice(0, 3);
    const chips = Object.keys(DECISIONS).filter(count);
    el.innerHTML = `
      <h1>My tours</h1>
      <p class="muted">${all.length ? `<span>${all.length} ${all.length === 1 ? "home" : "homes"} toured</span> · <span>${where()}</span>${waiting ? ` · <span>${waiting === 1 ? "1 change isn't on your account yet" : `${waiting} changes aren't on your account yet`}</span> <button class="linkbtn" type="button" data-tj-send>Try again</button>` : ""}` : "Private notes on the homes you tour, side by side."}</p>
      <form class="tj-add" id="tjAdd" autocomplete="off"><label for="tjAddr">Add a home you toured</label>
        <div class="tj-addbox"><input id="tjAddr" type="text" maxlength="120" placeholder="Type its address" role="combobox" aria-expanded="false" aria-controls="tjSuggest" aria-autocomplete="list"><button class="btn" type="submit">Add</button>
          <ul class="tp-suggest" id="tjSuggest" hidden></ul></div>
        <p class="form-error" id="tjAddErr" role="alert"></p></form>
      ${saved.length ? `<div class="tj-saved-homes"><p>Toured any of your saved homes?</p>${saved.map((l) => `<button type="button" class="tj-savedbtn" data-tj-add="${esc(l.ListingId)}"><span aria-hidden="true">+</span> <span translate="no">${esc(l.StreetAddress)}</span></button>`).join("")}</div>` : ""}
      ${store.isRemote() && !S.user ? `<div class="keep-saves"><p>${all.length ? "<b>Keep your notes.</b> <span>They live only in this browser until you sign in.</span>" : "Notes on your account? Sign in to see them here."}</p><button class="btn" type="button" data-signin>Sign in</button></div>` : ""}
      ${all.length > 1 && chips.length ? `<div class="tj-filter" role="group" aria-label="Show">${[["", "All", all.length], ...chips.map((d) => [d, DECISIONS[d], count(d)])].map(([k, l, n]) => `<button type="button" data-tj-filter="${k}" aria-pressed="${k === filter}"><span>${l}</span> <b>${n}</b></button>`).join("")}</div>` : ""}
      ${rows.length ? `<div class="tj-list">${rows.map(cardHTML).join("")}</div>`
        : `<div class="empty tj-empty"><h2>Remember every home you tour</h2><p>After a tour, open the home and tap “Toured it? Add private notes”. Say or type what you noticed, then compare your favorites.</p><a class="btn" href="#/">Find a home</a></div>`}
      <div class="tj-bar" id="tjBar" hidden><span id="tjBarText"></span><button class="btn" type="button" id="tjCompare">Compare</button></div>`;
    drawBar();
    wireAdd(el);
    el.onclick = (e) => {
      const f = e.target.closest("[data-tj-filter]");
      if (f) { filter = f.dataset.tjFilter; renderPage(el); $(`[data-tj-filter="${filter}"]`, el)?.focus(); return; }
      const add = e.target.closest("[data-tj-add]");
      if (add) { const l = S.byId.get(add.dataset.tjAdd); if (l) openNotes(homeOf(l), { onClose: app.changed }); return; }
      if (e.target.closest("#tjCompare")) { openCompare(); return; }
      const again = e.target.closest("[data-tj-send]");
      if (again) { again.disabled = true; store.syncTours().then((ok) => { toast(ok ? "Saved to your account" : NOT_YET); refresh(); }); return; }
      const act = e.target.closest("[data-tj]")?.dataset.tj, t = act && store.getTour(e.target.closest("[data-tour]").dataset.tour);
      if (t && act === "edit") openNotes({ id: t.id, address: t.address }, { onClose: app.changed });
      if (t && act === "share") openShare(t);
    };
    el.onchange = (e) => {
      if (!e.target.matches("[data-tj-pick]")) return;
      const id = e.target.closest("[data-tour]").dataset.tour;
      if (e.target.checked && picked.size >= MAX_COMPARE) { e.target.checked = false; toast(`Compare up to ${MAX_COMPARE} homes at a time`); return; }
      e.target.checked ? picked.add(id) : picked.delete(id);
      drawBar();
    };
  }
  const homeOf = (l) => ({ id: l.ListingId, address: l.UnparsedAddress });
  function drawBar() {
    const bar = $("#tjBar");
    if (!bar) return;
    bar.hidden = !picked.size;
    $("#tjBarText").textContent = picked.size === 1 ? "Pick one more home to compare" : `${picked.size} homes picked`;
    $("#tjCompare").disabled = picked.size < 2;
  }
  function wireAdd(el) {
    const input = $("#tjAddr", el), ul = $("#tjSuggest", el), err = $("#tjAddErr", el);
    const close = () => { ul.hidden = true; ul.innerHTML = ""; input.setAttribute("aria-expanded", "false"); };
    const show = () => {
      err.textContent = "";
      const homes = app.listedMatches(input.value);
      if (!homes.length) return close();
      ul.innerHTML = homes.map((l) => `<li><button type="button" data-tj-add="${esc(l.ListingId)}" translate="no">${esc(l.UnparsedAddress)}</button></li>`).join("");
      ul.hidden = false; input.setAttribute("aria-expanded", "true");
    };
    let t; input.oninput = () => { clearTimeout(t); t = setTimeout(show, 120); };
    input.onkeydown = (e) => { if (e.key === "Escape") close(); if (e.key === "ArrowDown") { const b = $("button", ul); if (b) { e.preventDefault(); b.focus(); } } };
    ul.onkeydown = (e) => {
      const all = $$("button", ul), i = all.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); (all[i + (e.key === "ArrowDown" ? 1 : -1)] || input).focus(); }
      if (e.key === "Escape") { close(); input.focus(); }
    };
    $("#tjAdd", el).onsubmit = (e) => {
      e.preventDefault(); clearTimeout(t);
      const typed = input.value.replace(/\s+/g, " ").trim(), homes = app.listedMatches(typed, 2);
      if (homes.length === 1) return openNotes(homeOf(homes[0]), { onClose: app.changed });
      if (homes.length > 1) return show(); // several units: pick one
      if (!/^\d+\S*\s+\S/.test(typed)) { err.textContent = "Type the street address, for example 123 Main St, Boca Raton."; return; }
      // Not for sale on iToured: any home can go in the journal (the same address once).
      const same = store.getTours().find((x) => app.addrNorm(x.address) === app.addrNorm(typed));
      openNotes(same ? { id: same.id, address: same.address } : { id: `T-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, address: typed }, { onClose: app.changed });
    };
  }

  /* ---------- side by side ---------- */
  function openCompare() {
    const homes = [...picked].map((id) => ({ l: S.byId.get(id), t: store.getTour(id) })).filter((x) => x.l && x.t);
    if (homes.length < 2) return;
    shareWho = store.accountId();
    const n = (v, f = (x) => x) => (v == null || v === "" ? `<span class="muted">Not given</span>` : f(v));
    const row = (label, cell) => `<tr><th scope="row">${label}</th>${homes.map((x) => `<td>${cell(x)}</td>`).join("")}</tr>`;
    const box = $("#compareBody");
    box.innerHTML = `<h2 id="compareTitle">Compare your tours</h2>
      <div class="tj-scroll" tabindex="0" role="region" aria-labelledby="compareTitle"><table class="tj-table">
        <thead><tr><td></td>${homes.map(({ l }) => `<th scope="col"><a href="${app.listingHref(l)}" translate="no">${esc(l.StreetAddress)}</a><small translate="no">${esc(app.placeOf(l))}</small></th>`).join("")}</tr></thead>
        <tbody>
        ${row("My rating", ({ t }) => starText(t.rating) || "–")}
        ${row("Decision", ({ t }) => badge(t) || "–")}
        ${row("Price", ({ l }) => `<b>${app.fmt$(l.ListPrice)}</b>`)}
        ${row("Est. monthly cost", ({ l }) => app.monthly(l))}
        ${row("Beds", ({ l }) => n(l.BedroomsTotal))}
        ${row("Baths", ({ l }) => n(l.BathroomsTotalInteger))}
        ${row("Living area", ({ l }) => n(l.LivingArea, (v) => `${app.fmtN(v)} <span>sqft</span>`))}
        ${row("Price / sqft", ({ l }) => n(l.PricePerSqFt, app.fmt$))}
        ${row("HOA", ({ l }) => app.hoaText(l))}
        ${row("Year built", ({ l }) => n(l.demo.YearBuilt))}
        ${row("Days on market", ({ l }) => n(l.demo.DaysOnMarket))}
        ${row("My notes", ({ t }) => (t.note ? `<div class="tj-cellnote" translate="no">${esc(t.note)}</div>` : "–"))}
        ${row("Listing", ({ l }) => (app.isMls(l) ? `<span class="courtesy">${app.mlsMark()}<span>Courtesy of ${esc(l.ListOfficeName)}</span></span>` : esc(l.ListOfficeName)))}
        </tbody></table></div>
      <p class="muted tj-fine">Monthly cost is an estimate: mortgage, taxes, insurance and any HOA fee given. Listing facts come from the listing; check them before you decide.</p>`;
    box.onclick = (e) => { if (e.target.closest("a")) $("#compareModal").close(); };
    $("#compareModal").showModal(); $("#compareModal").scrollTop = 0;
  }

  function refresh() { if (page?.isConnected && location.hash === "#/my-tours") renderPage(page); }
  return { openNotes, openShare, renderPage, refresh, redrawVoice: drawVoice, finishVoice, accountChanged, goLive, sendWaiting };
}
