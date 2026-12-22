// Visit steps: anonymous daily totals of how far visits get, what got in the way and where they ended, for
// the owner's Admin > Visits page (js/journey.js sends them). One small document per day (visits/YYYY-MM-DD).
// Nothing here identifies a person: only names from js/visits.js are kept, with counts. Counts are
// approximate: two visits saving at the same instant can overwrite one tick.

import { getJSON, setJSON } from "./store.mjs";
import { cleanMessage, browserFamily } from "./errors.mjs";
import { STEPS, SIGNALS, SCREENS, WHY, SOURCES, LOADS, DEVICES, FUNNEL, SOURCE_FUNNEL, AD_SOURCES } from "../../js/visits.js";

const KEEP_DAYS = 120, MAX_DETAILS = 40; // different details kept per problem and day
const AUTOMATED = /bot|crawl|spider|slurp|preview|headless|lighthouse|curl|wget|python|scrap/i;
const day = (d = new Date()) => d.toISOString().slice(0, 10);
const empty = () => ({ steps: { phone: {}, computer: {} }, signals: {}, exits: {}, entries: {}, sources: {}, loads: {}, details: {}, bySource: {} });
const add = (t, k, n) => { t[k] = Math.max(0, (t[k] || 0) + n); if (!t[k]) delete t[k]; };
const names = (list, known, max = 30) => (Array.isArray(list) ? [...new Set(list.slice(0, max))].filter((k) => typeof k === "string" && Object.hasOwn(known, k)) : []);
const exitKey = (x) => (x && Object.hasOwn(SCREENS, x.screen) && Object.hasOwn(WHY, x.why) ? `${x.screen}|${x.why}` : null);

/** Records one report from a visit (see js/journey.js). Every field comes from the browser and is checked. */
export async function recordVisit(ev, { userAgent = "" } = {}) {
  if (!ev || typeof ev !== "object" || ev.kind !== "journey" || AUTOMATED.test(userAgent)) return false;
  const device = Object.hasOwn(DEVICES, ev.device) ? ev.device : "computer";
  const steps = names(ev.steps, STEPS), signals = names(ev.signals, SIGNALS);
  // A take-back only comes with a new end (the real page always sends both), so a crafted request can move
  // a count from one row to another but never wipe counts out.
  const exit = exitKey(ev.exit), undo = exit ? exitKey(ev.undo) : null;
  const load = Object.hasOwn(LOADS, ev.load) ? ev.load : null, undoLoad = exit && Object.hasOwn(LOADS, ev.undoLoad) ? ev.undoLoad : null;
  const entry = Object.hasOwn(SCREENS, ev.entry) ? ev.entry : null, source = Object.hasOwn(SOURCES, ev.source) ? ev.source : null;
  if (!steps.length && !signals.length && !exit && !load && !entry) return false;
  const key = `visits/${day()}`, d = { ...empty(), ...((await getJSON(key)) || {}) };
  d.steps = { ...empty().steps, ...d.steps };
  for (const s of steps) add(d.steps[device], s, 1);
  for (const s of signals) {
    add(d.signals, s, 1);
    // What it was ("7 s, first visit", an error's message, the filters on), with the browser family. Emails and long
    // numbers are masked, as in Site health.
    const text = cleanMessage(typeof ev.details?.[s] === "string" ? ev.details[s] : "").slice(0, 160);
    if (!text) continue;
    const t = (d.details[s] ||= {}), k = `${text} · ${browserFamily(userAgent)}`;
    if (t[k] || Object.keys(t).length < MAX_DETAILS) add(t, k, 1);
  }
  // A visit that came back takes back the end it sent before (on the day it was sent, if that's today).
  if (undo && undo !== exit) add(d.exits, undo, -1);
  if (exit && exit !== undo) add(d.exits, exit, 1);
  if (undoLoad && undoLoad !== load) add(d.loads, undoLoad, -1);
  if (load && load !== undoLoad) add(d.loads, load, 1);
  if (entry) add(d.entries, entry, 1);
  if (source && entry) add(d.sources, source, 1); // (sent with every report, counted with the first)
  if (source) for (const s of steps) if (SOURCE_FUNNEL.includes(s)) add((d.bySource[source] ||= {}), s, 1);
  await setJSON(key, d);
  return true;
}

/** Totals for the last `days` days (Admin > Visits). */
export async function visitSummary(days = 30) {
  days = Math.max(1, Math.min(KEEP_DAYS, Number(days) || 30));
  const out = { ...empty(), days, byDay: [] };
  const docs = await Promise.all(Array.from({ length: days }, (_, i) => {
    const d = day(new Date(Date.now() - i * 864e5));
    return getJSON(`visits/${d}`).then((x) => [d, x]).catch(() => [d, null]);
  }));
  for (const [d, x] of docs) {
    out.byDay.push({ day: d, visits: (x?.steps?.phone?.arrive || 0) + (x?.steps?.computer?.arrive || 0) });
    if (!x) continue;
    for (const dev of Object.keys(DEVICES)) for (const [k, v] of Object.entries(x.steps?.[dev] || {})) add(out.steps[dev], k, v);
    for (const t of ["signals", "exits", "entries", "sources", "loads"]) for (const [k, v] of Object.entries(x[t] || {})) if (t !== "loads" || Object.hasOwn(LOADS, k)) add(out[t], k, v);
    for (const [s, t] of Object.entries(x.bySource || {})) for (const [k, v] of Object.entries(t)) add((out.bySource[s] ||= {}), k, v);
    for (const [s, t] of Object.entries(x.details || {})) for (const [k, v] of Object.entries(t)) add((out.details[s] ||= {}), k, v);
  }
  out.byDay.reverse();
  const total = (k) => (out.steps.phone[k] || 0) + (out.steps.computer[k] || 0);
  out.visits = { all: total("arrive"), phone: out.steps.phone.arrive || 0, computer: out.steps.computer.arrive || 0 };
  out.funnel = FUNNEL.map((k) => ({ step: k, all: total(k), phone: out.steps.phone[k] || 0, computer: out.steps.computer[k] || 0 }));
  out.other = Object.keys(STEPS).filter((k) => !FUNNEL.includes(k)).map((k) => ({ step: k, all: total(k), phone: out.steps.phone[k] || 0, computer: out.steps.computer[k] || 0 }))
    .filter((r) => r.all).sort((a, b) => b.all - a.all);
  // The path from visit to tour request, by ad (counted since Dec 22, 2026): one row per step, one column per source.
  const from = (src, k) => out.bySource[src]?.[k] || 0, others = Object.keys(SOURCES).filter((k) => !AD_SOURCES.includes(k));
  out.sourceFunnel = { ads: AD_SOURCES.filter((a) => from(a, "arrive")), rows: SOURCE_FUNNEL.map((k) => ({
    step: k, all: Object.keys(SOURCES).reduce((n, src) => n + from(src, k), 0), ...Object.fromEntries(AD_SOURCES.map((a) => [a, from(a, k)])), free: others.reduce((n, src) => n + from(src, k), 0) })) };
  const sorted = (t) => Object.entries(t).sort((a, b) => b[1] - a[1]);
  out.exits = sorted(out.exits).slice(0, 25).map(([k, n]) => { const [screen, why] = k.split("|"); return { screen, why, n }; });
  for (const t of ["signals", "entries", "sources", "loads"]) out[t] = sorted(out[t]);
  for (const s of Object.keys(out.details)) out.details[s] = sorted(out.details[s]).slice(0, 10);
  return out;
}
