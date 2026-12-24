// Voice clips recorded while walking through a home ("Touring now", js/livetour.js). A clip is kept on this phone the moment
// it ends and goes only once its words are in the notes, so a dead spot, a full quota or a closed tab loses nothing.
// Clips belong to the account they were recorded on; nobody else signed in here sees them or has them sent.
//   { id, who, home: { id, address }, room, at, ms, type, data: ArrayBuffer }
// Written down, but the words can't be kept yet: { ..., data: null, text, why: "full" (no room in the note) or "unsaved" }.
// Two things keep a clip from being written down or added twice: its words replace the sound the moment they arrive, and the
// clips whose words are in the notes are remembered by number (saidAlready), whatever the notes say by now.
const DAYS = 30, WAITING = "toured.clips";
const memory = new Map(); // when this browser can't keep files (some private windows)

/** The longest single recording. Several short ones are written down faster, and more people fit in the day. */
export const CLIP_MS = 90e3;

/* ---------- the microphone, for both kinds of voice notes ---------- */
export function recType() {
  for (const t of ["audio/webm;codecs=opus", "audio/mp4", "audio/webm", "audio/ogg;codecs=opus"]) if (window.MediaRecorder?.isTypeSupported?.(t)) return t;
  return null;
}
/** { stream, recorder }, or an Error whose message can be shown. */
export async function openMic() {
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch (e) { throw new Error(e.name === "NotFoundError" ? "No microphone found. Please type your note." : "The microphone is blocked. Allow it for itoured.com in your browser's settings, or type your note."); }
  try { return { stream, recorder: new MediaRecorder(stream, { mimeType: recType(), audioBitsPerSecond: 32000 }) }; }
  catch { stream.getTracks().forEach((t) => t.stop()); throw new Error("This browser can't record. Please type your note."); }
}

/* ---------- where clips wait ---------- */
let opened = null;
const db = () => (opened ||= new Promise((done) => {
  try {
    const r = indexedDB.open("itoured-voice", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("clips", { keyPath: "id" });
    // iPhones close the store of a page that was in the background for a while: opened again when it's needed.
    r.onsuccess = () => { r.result.onclose = () => { opened = null; }; done(r.result); }; r.onerror = r.onblocked = () => { opened = null; done(null); };
  } catch { done(null); }
}));
async function run(mode, f) {
  let d = await db(), t;
  if (!d) throw new Error("no storage");
  try { t = d.transaction("clips", mode); } catch { opened = null; d = await db(); if (!d) throw new Error("no storage"); t = d.transaction("clips", mode); }
  return new Promise((done, failed) => {
    const r = f(t.objectStore("clips"));
    t.oncomplete = () => done(r.result); t.onerror = t.onabort = () => failed(t.error);
  });
}
/** Keeps a clip. False when it's only in this page's memory. */
export async function keepClip(c) {
  try { await run("readwrite", (s) => s.put(c)); return true; } catch { memory.set(c.id, c); return false; }
}
/** Takes a clip away. False when the browser wouldn't. */
export async function dropClip(id) { memory.delete(id); return run("readwrite", (s) => s.delete(id)).then(() => true, () => false); }

// Clips whose words are in the notes. On this page from the moment they're put there; in the browser once the note is saved,
// so that words lost with an unsaved note are added again.
const SAID = "toured.said", said = new Set();
const saidList = () => { try { const l = JSON.parse(localStorage.getItem(SAID)); return Array.isArray(l) ? l : []; } catch { return []; } };
export const saidAlready = (id) => said.has(id) || saidList().includes(id);
export function markSaid(id, saved) {
  said.add(id);
  if (saved) try { const l = saidList(); if (!l.includes(id)) localStorage.setItem(SAID, JSON.stringify([...l, id].slice(-300))); } catch { /* this page still knows */ }
}

const PAGE = Math.random().toString(36).slice(2), CLAIM = 90e3;
/**
 * Takes a clip for this page, for browsers that can't make open tabs take turns (oneTab): the clip as it is now, null when it's
 * gone, or false when another tab has it. Reading and marking are one step, so two tabs can't both get it.
 */
export async function claimClip(c) {
  if (navigator.locks || memory.has(c.id)) return c;
  let got = null;
  try {
    await run("readwrite", (s) => {
      const r = s.get(c.id);
      r.onsuccess = () => {
        const now = r.result;
        if (!now) return;
        if (now.by && now.by !== PAGE && Date.now() - now.byAt < CLAIM) { got = false; return; }
        s.put(got = { ...now, by: PAGE, byAt: Date.now() });
      };
      return r;
    });
    return got;
  } catch { return c; }
}
/** This account's clips, oldest first. */
export async function clipsOf(who) {
  const all = [...(await run("readonly", (s) => s.getAll()).catch(() => [])).filter((c) => !memory.has(c.id)), ...memory.values()], old = Date.now() - DAYS * 864e5;
  for (const c of all) if (c.at < old) await dropClip(c.id);
  const mine = all.filter((c) => c.who === who && c.at >= old).sort((a, b) => a.at - b.at);
  try { if (mine.length) localStorage.setItem(WAITING, who); else if (localStorage.getItem(WAITING) === who) localStorage.removeItem(WAITING); } catch { /* fine */ }
  return mine;
}

/* ---------- turning them into words ---------- */
/**
 * Sends the waiting clips one by one, oldest first. `deps`: list(who), drop(id), toText(blob, ms), and
 *   wanted(clip): true, false (the home was removed: drop it) or null (someone else is signed in: leave it for them)
 *   claim(clip): js/clips.js claimClip. said(id): its words are in the notes already.
 *   add(clip, text): puts the words in the notes. The recording goes only once they are really kept there: "full" (no room in
 *   the note) or "unsaved" (neither this browser nor the account has them yet) means they aren't, and hold(clip) keeps the
 *   words, without the sound, for the next time. changed(clip, problem): something to show.
 * `send.busy`: the service can't take more right now (the page offers the keyboard's microphone meanwhile). `send.why`: what
 * went wrong the last time, to show.
 * `send(who)` answers true when nothing is waiting any more. What fails is tried again by itself while the page is open.
 */
export function clipSender({ list, drop, toText, wanted, add, hold, changed, claim = async (c) => c, said: written = () => false, wait = (f, ms) => setTimeout(f, ms), stop = clearTimeout, alone = (f) => f() }) {
  let going = null, timer = 0, fails = 0;
  const gone = new Set();
  async function all(who) {
    const held = new Set();
    let unsaved = false, elsewhere = false;
    const away = async (id) => { gone.add(id); await drop(id); }; // (one the browser won't delete isn't taken up again)
    for (let c; (c = (await list(who)).find((x) => !held.has(x.id) && !gone.has(x.id)));) {
      const ok = wanted(c);
      if (ok === null) return false;
      if (ok === false || (written(c.id) && c.why !== "unsaved")) { await away(c.id); continue; }
      const mine = await claim(c);
      if (mine === null) { gone.add(c.id); continue; }
      if (mine === false) { held.add(c.id); elsewhere = true; continue; }
      c = mine;
      send.now = c.id; changed(c);
      let text = c.text;
      if (!text) try {
        text = await toText(new Blob([c.data], { type: c.type }), c.ms);
        await hold({ ...c, data: null, text }); // the words first: signed out, closed or full, it isn't sent again
      }
      catch (e) {
        send.now = null;
        if ([400, 413, 415, 422].includes(e.status)) { await away(c.id); changed(c, e.message); continue; } // nothing in it to write down
        send.busy = e.status === 429 || e.status === 503; send.why = e.message;
        // When the service says how long, that long; otherwise longer each time.
        const ms = e.wait ? Math.min(3600, Math.max(5, e.wait)) * 1e3 : e.status === 429 ? 15 * 60e3 : [20e3, 60e3, 300e3, 900e3, 3600e3][Math.min(fails++, 4)];
        stop(timer); timer = wait(() => send(who), ms);
        changed(c);
        return false;
      }
      send.now = null; send.busy = false; send.why = ""; fails = 0;
      let why = null;
      if (wanted(c)) why = await add(c, text); // (they may have removed the home, or signed out, in the meantime)
      else if (wanted(c) === null) return false; // (someone else signed in: the words wait for their owner)
      if (why === "full" || why === "unsaved") {
        held.add(c.id); unsaved ||= why === "unsaved";
        if (c.why !== why) await hold({ ...c, data: null, text, why });
      } else await away(c.id);
      changed(c);
    }
    if (unsaved || elsewhere) { stop(timer); timer = wait(() => send(who), 60e3); }
    return !held.size;
  }
  function send(who) {
    if (going) return going.then(() => (going ? going : send(who)));
    stop(timer);
    const p = Promise.resolve(alone(() => all(who))).catch(() => false).then((ok) => { going = null; return ok; });
    return (going = p);
  }
  send.now = null; send.busy = false; send.why = "";
  return send;
}
/** One tab at a time, so that two open tabs never write the same clip down twice. */
export const oneTab = (f) => (navigator.locks ? navigator.locks.request("itoured-voice", f) : f());
