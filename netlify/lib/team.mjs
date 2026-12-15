// "Ask the whole team" on itoured.com/team: a question about how iToured is built and run goes to the
// orchestrator, which picks one to three of the 13 agents; each answers in parallel with its own instructions,
// personality and notes (lib/team-data.mjs, generated from .claude/agents and knowledge/), and the orchestrator
// combines their answers. In Claude Code the agents run on Claude; this public demo uses the site's free
// Gemini key, with its own daily caps so it can't use up what search and the chat assistant need.
// Never logs what visitors type.
//
// Environment (Netlify): GEMINI_API_KEY (or GEMINI_API_KEY_2), optional TEAM_DAILY_LIMIT / TEAM_PER_VISITOR.

import { createHash } from "node:crypto";
import { getJSON, setJSON } from "./store.mjs";
import { TEAM } from "./team-data.mjs";
import { BLOCKED } from "../../js/nlsearch.js";

const MODELS = () => [process.env.TEAM_GEMINI_MODEL, "gemini-2.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash-lite"].filter(Boolean);
const API = () => process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com";
const apiKey = () => (process.env.GEMINI_API_KEY_2 || process.env.GEMINI_API_KEY || "").trim();
const DAILY = () => Number(process.env.TEAM_DAILY_LIMIT) || 60;      // questions a day, all visitors
const PER_VISITOR = () => Number(process.env.TEAM_PER_VISITOR) || 8; // questions a day, one visitor
const MAX_EXPERTS = 3;
// The demo is temporary: it closes with the /team pages (netlify/edge-functions/team-window.js).
const TEAM_CLOSES = "2026-12-19T05:00:00Z"; // the end of Thursday, Dec 18, 2026, Florida time
export const teamOpen = (now = Date.now()) => now < Date.parse(process.env.TEAM_UNTIL || TEAM_CLOSES);
export const teamEnabled = () => Boolean(apiKey()) && teamOpen();

// What every agent knows about the project (public facts only).
const PROJECT = `iToured (itoured.com) is a South Florida home search where people who toured a home in person post reviews
of it. It is run by Rajesh Jaiprashad, a licensed Florida real estate sales associate with LoKation Real Estate, and was
built for his ISM6427 course with a team of 13 AI agents in Claude Code. Listings come from BeachesMLS through IDX
(Spark RESO API, synced to a compact index). Static HTML/JS front end, Netlify Functions and Netlify Blobs; English and
Spanish. Public data on listing pages: Florida DOR tax roll records and tax estimates, FEMA flood zones, USGS elevation,
public school zones and Florida DOE grades, OpenStreetMap parks and Florida DOT traffic counts, FRED mortgage rates.
A daily public record check on GitHub Actions compares listings with the tax roll (a private report for the owner) and a
daily site check tests the live site. AI search and the chat assistant use Google Gemini with a Groq reasoning model as a
second look. Changes are saved to GitHub with [skip netlify] and deployed in batches only when the owner says so (each
Netlify deploy costs credits). The source code is public on GitHub (rjaipras-ops/ISM6427Appv1).`;

const RULES = `Answer questions about how iToured is designed, built, tested, deployed and kept compliant. You can't run or
change anything from this page: say what you would do and which files are involved. Never give legal, tax or financial
advice, never describe or rank areas by who lives there or how safe they are, and never invent facts, numbers or files:
if you don't know, say so. Plain words, no markdown headings.`;

const clean = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

// The site's fair-housing word list is built for home searches, where "safe" means a neighborhood. Here
// "is this endpoint safe?" is about code, so "safe"/"safety" alone counts only next to a place or people.
const PLACES_OR_PEOPLE = /\b(neighbou?rhoods?|areas?|communit(y|ies)|streets?|blocks?|zip|cit(y|ies)|towns?|regions?|parts? of|families|famil(y|ies)|kids|children|people|residents|neighbou?rs|live|living|move|moving|schools?)\b/;
export function fairHousingBlocked(q) {
  const t = ` ${String(q || "").toLowerCase()} `;
  if (!BLOCKED.test(t)) return false;
  if (PLACES_OR_PEOPLE.test(t)) return true;
  return BLOCKED.test(t.replace(/\b(safe(st|r|ly)?|safety|(low |no |high )?crime)\b/g, " "));
}

async function gemini(system, user, { json = false, maxTokens = 700 } = {}) {
  let last = "no model";
  for (const model of MODELS()) {
    const res = await fetch(`${API()}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens, ...(json ? { responseMimeType: "application/json" } : {}) },
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 404 || res.status === 400 || res.status === 429 || res.status >= 500) { last = `${model}: ${res.status}`; continue; }
    if (!res.ok) throw new Error(`Gemini ${res.status}`);
    const data = await res.json();
    const cand = data.candidates?.[0];
    if (data.promptFeedback?.blockReason || !cand || cand.finishReason === "SAFETY") return "";
    return (cand.content?.parts || []).map((p) => p.text || "").join("").trim();
  }
  throw new Error(`No usable Gemini model (${last})`);
}

async function underLimit(visitor) {
  const key = `team/usage-${new Date().toISOString().slice(0, 10)}`;
  const u = (await getJSON(key).catch(() => null)) || { total: 0, by: {} };
  const id = createHash("sha256").update(String(visitor || "unknown")).digest("hex").slice(0, 12);
  if (u.total >= DAILY() || (u.by[id] || 0) >= PER_VISITOR()) return false;
  u.total += 1; u.by[id] = (u.by[id] || 0) + 1;
  await setJSON(key, u).catch(() => {});
  return true;
}

const agentSystem = (name) => {
  const a = TEAM[name];
  return `You are the ${a.title} on the iToured agent team (${name}). ${a.personality ? `Personality: ${a.personality}` : ""}
${a.readOnly ? "You are a read-only reviewer: you review and advise, you never edit code." : ""}
Your job: ${a.description}

Your instructions in the project:
${a.instructions}

${a.notes ? `Your notes:\n${a.notes}\n` : ""}
About the project: ${PROJECT}

${RULES} Answer from your own role only, in your own voice, in at most 150 words.`;
};

/** Which agents should answer (1 to 3), with a short reason each. Falls back to the orchestrator alone. */
export function pickExperts(raw) {
  const out = [];
  for (const x of Array.isArray(raw?.experts) ? raw.experts : []) {
    const name = typeof x === "string" ? x : x?.name;
    if (!TEAM[name] || name === "orchestrator" || out.some((o) => o.name === name)) continue;
    out.push({ name, why: clean(typeof x === "object" ? x.why : "", 160) });
    if (out.length >= MAX_EXPERTS) break;
  }
  return out;
}

/** @returns {{ok:true, experts:[{name,title,model,why,answer}], answer} | {ok:false, reason, status}} */
export async function askTeam(question, visitor, { only = null } = {}) {
  if (!teamOpen()) return { ok: false, reason: "closed", status: 410 };
  if (!teamEnabled()) return { ok: false, reason: "off", status: 503 };
  const q = clean(question, 600);
  if (q.length < 5) return { ok: false, reason: "empty", status: 400 };
  if (fairHousingBlocked(q)) {
    return { ok: true, experts: [], declined: true,
      answer: "The team can't discuss who lives in an area or how safe it is: iToured never describes, ranks or filters places that way (fair housing). Ask about how the site is built, tested or kept compliant instead." };
  }
  if (only && (!TEAM[only] || only === "orchestrator")) only = null;
  if (!(await underLimit(visitor))) return { ok: false, reason: "limit", status: 429 };
  try {
    let experts;
    if (only) experts = [{ name: only, why: "You asked this agent directly." }];
    else {
      const roster = Object.entries(TEAM).filter(([n]) => n !== "orchestrator").map(([n, a]) => `- ${n}: ${a.description}`).join("\n");
      const route = await gemini(`You are the orchestrator of the iToured agent team. ${TEAM.orchestrator.personality}
Pick the one to three agents whose expertise best answers the question. Visible changes need the read-only reviewers
(idx-compliance-expert, fair-housing-consumer-law-reviewer); keys, admin, uploads or logs need security-expert.
Team:\n${roster}\n\nReply with JSON only: {"experts": [{"name": "agent-name", "why": "one short sentence"}]}`, `Question: ${q}`, { json: true, maxTokens: 300 });
      try { experts = pickExperts(JSON.parse(route.slice(route.indexOf("{"), route.lastIndexOf("}") + 1))); } catch { experts = []; }
      if (!experts.length) experts = [{ name: "qa-engineer", why: "Default when no specialist fits." }];
    }
    const answers = await Promise.all(experts.map(async (e) => ({ ...e, title: TEAM[e.name].title, model: TEAM[e.name].model,
      answer: clean(await gemini(agentSystem(e.name), q).catch(() => ""), 1600) || "(No answer this time.)" })));
    let answer = answers[0].answer;
    if (answers.length > 1) {
      answer = clean(await gemini(`You are the orchestrator of the iToured agent team. ${TEAM.orchestrator.personality}
Combine the agents' answers into one reply of at most 180 words: the plan or answer first, then who owns each part.
Keep any reviewer's REQUIRED point. Don't add facts the agents didn't give. ${RULES}`,
        `Question: ${q}\n\n${answers.map((a) => `${a.title} (${a.name}):\n${a.answer}`).join("\n\n")}`, { maxTokens: 600 }).catch(() => ""), 1800) || answers.map((a) => `${a.title}: ${a.answer}`).join("\n\n");
    }
    return { ok: true, experts: answers, answer };
  } catch (e) {
    console.error("team:", e.message); // never what visitors type
    return { ok: false, reason: "error", status: 502 };
  }
}
