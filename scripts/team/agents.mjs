// Reads the iToured agent team from .claude/agents/*.md (and each agent's notes in knowledge/<agent>/):
// one source for the Agent SDK script (ask-team.mjs), the team page's roster and the team chat's
// instructions (build-team.mjs writes them out).

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

// Groups for the team page, in order.
export const GROUPS = [
  ["Coordination", ["orchestrator", "meta-agent"]],
  ["Data and integrations", ["mls-feed-engineer", "public-records-analyst", "api-integration-expert", "netlify-engineer"]],
  ["Design and language", ["ux-designer", "ui-designer", "localization-expert"]],
  ["Testing", ["qa-engineer"]],
  ["Review (read-only)", ["idx-compliance-expert", "fair-housing-consumer-law-reviewer", "security-expert"]],
];
// Display titles (the agents keep their role names).
export const TITLES = {
  "orchestrator": "Orchestrator", "meta-agent": "Meta agent", "mls-feed-engineer": "MLS feed engineer",
  "public-records-analyst": "Public records analyst", "api-integration-expert": "API integration expert",
  "netlify-engineer": "Netlify engineer", "ux-designer": "UX designer", "ui-designer": "UI designer",
  "localization-expert": "Localization expert (Spanish)", "qa-engineer": "QA engineer",
  "idx-compliance-expert": "IDX compliance expert", "fair-housing-consumer-law-reviewer": "Fair housing and consumer law reviewer",
  "security-expert": "Security expert",
};

/** One agent file -> { name, description, tools, model, personality, instructions }. */
export function parseAgent(text) {
  const m = String(text).match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error("agent file has no front matter");
  const fm = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  let body = m[2].trim();
  const p = body.match(/^Personality:\s*(.+?)\n\n/s);
  const personality = p ? p[1].replace(/\s+/g, " ").trim() : "";
  if (p) body = body.slice(p[0].length).trim();
  return {
    name: fm.name,
    description: fm.description || "",
    tools: fm.tools ? fm.tools.split(",").map((t) => t.trim()).filter(Boolean) : null, // null = all tools
    model: fm.model || "inherit",
    personality,
    instructions: body,
  };
}

/** Every agent, in team-page order, with its knowledge notes (public-safe summaries). */
export function loadTeam(root = ROOT) {
  const dir = join(root, ".claude", "agents");
  const byName = new Map();
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
    const a = parseAgent(readFileSync(join(dir, f), "utf8"));
    const kdir = join(root, "knowledge", a.name);
    a.knowledge = existsSync(kdir)
      ? readdirSync(kdir).filter((f) => f.endsWith(".md")).sort().map((f) => ({ file: `knowledge/${a.name}/${f}`, text: readFileSync(join(kdir, f), "utf8") }))
      : [];
    a.file = `.claude/agents/${f}`;
    byName.set(a.name, a);
  }
  const ordered = [];
  for (const [group, names] of GROUPS) for (const n of names) if (byName.has(n)) { ordered.push({ ...byName.get(n), group }); byName.delete(n); }
  for (const a of byName.values()) ordered.push({ ...a, group: "Other" }); // a new agent not grouped yet
  return ordered;
}

export const readOnly = (a) => Array.isArray(a.tools) && a.tools.every((t) => ["Read", "Grep", "Glob"].includes(t));
