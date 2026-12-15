// Ask the iToured agent team from the command line with the Claude Agent SDK (Claude Code as a library).
// The 13 agents are read from .claude/agents/*.md (their instructions, tools and model) and passed to the
// SDK as subagents; Claude routes the question to them through the Agent tool. Read-only: the agents can
// read and search the repository but not edit files or run commands.
//
//   npm install --no-save @anthropic-ai/claude-agent-sdk
//   ant auth login        # or set ANTHROPIC_API_KEY
//   node scripts/team/ask-team.mjs "How does the daily public record check work?"
//   node scripts/team/ask-team.mjs --agent security-expert "Is the new /api/errors endpoint safe?"
//   node scripts/team/ask-team.mjs --list     # print the team as the SDK will see it (no API call)
//
// Docs: https://code.claude.com/docs/en/agent-sdk/subagents

import { loadTeam, ROOT, TITLES } from "./agents.mjs";

const READ_ONLY = ["Read", "Grep", "Glob"];
const args = process.argv.slice(2);
const listOnly = args.includes("--list");
let only = null;
const words = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--agent") only = args[++i] || null;
  else if (!args[i].startsWith("--")) words.push(args[i]);
}
const question = words.join(" ").trim();

const team = loadTeam();
// The SDK's programmatic subagent definitions: description (when to use it), prompt (its instructions,
// personality and notes), tools (read-only here) and model.
const agents = Object.fromEntries(team.map((a) => [a.name, {
  description: a.description,
  prompt: [
    a.personality && `Personality: ${a.personality}`,
    a.instructions,
    a.knowledge.length && `Your notes (knowledge/${a.name}/):\n\n${a.knowledge.map((k) => `### ${k.file}\n${k.text}`).join("\n\n")}`,
  ].filter(Boolean).join("\n\n"),
  tools: (a.tools || READ_ONLY).filter((t) => READ_ONLY.includes(t)),
  ...(a.model && a.model !== "inherit" ? { model: a.model } : {}),
}]));

if (listOnly) {
  for (const a of team) console.log(`${a.name.padEnd(36)} ${String(agents[a.name].model || "inherit").padEnd(7)} ${agents[a.name].tools.join(", ")}  ${TITLES[a.name] || ""}`);
  process.exit(0);
}
if (!question) { console.error('Usage: node scripts/team/ask-team.mjs [--agent <name>] "your question"'); process.exit(1); }
if (only && !agents[only]) { console.error(`No agent named ${only}. Try --list.`); process.exit(1); }

let query;
try { ({ query } = await import("@anthropic-ai/claude-agent-sdk")); }
catch { console.error("Install the SDK first: npm install --no-save @anthropic-ai/claude-agent-sdk"); process.exit(1); }

const prompt = only
  ? `Use the ${only} subagent to answer this question about the iToured project, then give its answer in full:\n\n${question}`
  : `You coordinate the iToured agent team (see the orchestrator's instructions). Pick the one to three subagents whose expertise fits this question, ask them in parallel through the Agent tool, then combine their answers into one reply that says which agent said what:\n\n${question}`;

for await (const message of query({
  prompt,
  options: {
    cwd: ROOT,
    agents,
    allowedTools: [...READ_ONLY, "Agent"], // auto-approved; nothing that edits files or runs commands
    disallowedTools: ["Edit", "Write", "Bash", "NotebookEdit", "WebFetch", "WebSearch"],
  },
})) {
  if (message.type === "assistant") {
    for (const block of message.message?.content || []) {
      if (block.type === "tool_use" && block.name === "Agent") console.log(`→ asking ${block.input?.subagent_type || "an agent"}…`);
    }
  }
  if (message.type === "result") console.log(`\n${message.result ?? `(finished: ${message.subtype})`}`);
}
