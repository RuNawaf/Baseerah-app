import { contrastDetails } from './findings.js';
import { suggestAltText, suggestLabel } from './suggestions.js';

// US-20: one specialized agent per issue type. axe-core runs once per page; each agent then takes the rules
// of its own area, adds what only it knows (measured colours, suggestions) and returns findings for that area only.
// The last agent has no rule list: it keeps every other rule, so the report never drops an issue (US-12).
export const AGENTS = [
  {
    area: 'altText',
    rules: ['image-alt', 'input-image-alt', 'area-alt', 'role-img-alt', 'svg-img-alt', 'object-alt'],
    needsContext: true,
    details: (node, context) => ({ suggestion: suggestAltText({ ...context, html: node.html }) }),
  },
  {
    area: 'contrast',
    rules: ['color-contrast', 'color-contrast-enhanced'],
    details: (node) => {
      const contrast = contrastDetails(node);
      return contrast ? { contrast } : {};
    },
  },
  {
    area: 'label',
    rules: ['label', 'button-name', 'input-button-name', 'select-name', 'aria-input-field-name', 'aria-toggle-field-name'],
    needsContext: true,
    details: (node, context) => ({ suggestion: suggestLabel({ ...context, html: node.html }) }),
  },
  {
    area: 'keyboard',
    rules: ['tabindex', 'scrollable-region-focusable', 'nested-interactive', 'aria-hidden-focus', 'frame-focusable-content', 'accesskeys', 'bypass', 'skip-link'],
  },
  {
    area: 'headings',
    rules: ['heading-order', 'empty-heading', 'page-has-heading-one', 'p-as-heading'],
  },
  {
    area: 'links',
    rules: ['link-name', 'link-in-text-block', 'identical-links-same-purpose'],
  },
  { area: 'other', rules: null },
];

export const AREAS = AGENTS.map((agent) => agent.area);

const MAX_NODES_PER_RULE = 10;
const IMPACT_RANK = { critical: 0, serious: 1, moderate: 2, minor: 3 };

function truncate(text, max) {
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** The agent responsible for an axe-core rule: the first that lists it, else the one without a list. */
export function agentFor(ruleId, agents = AGENTS) {
  return agents.find((agent) => agent.rules?.includes(ruleId)) ?? agents.find((agent) => !agent.rules) ?? null;
}

/** One axe-core violation as the report shows it, with the agent's extra details on each shown element. */
export function summarizeViolation(violation, agent, contexts = new Map()) {
  return {
    id: violation.id,
    impact: violation.impact ?? 'unknown',
    help: violation.help,
    description: violation.description,
    helpUrl: violation.helpUrl,
    category: agent?.area ?? null,
    wcag: (violation.tags ?? []).filter((tag) => /^wcag\d/.test(tag)),
    nodeCount: violation.nodes.length,
    nodes: violation.nodes.slice(0, MAX_NODES_PER_RULE).map((node) => {
      const target = node.target.map(String).join(' ');
      const html = truncate(node.html, 300);
      return {
        target,
        html,
        failureSummary: truncate(node.failureSummary, 500),
        ...(agent?.details ? agent.details({ ...node, html }, contexts.get(target)) : {}),
      };
    }),
  };
}

/**
 * US-21. Merges the findings of all agents into one list. A rule reported by more than one agent appears once,
 * and an element reported twice for the same rule appears once. Most severe rules come first.
 */
export function combineFindings(lists) {
  const byRule = new Map();
  for (const violation of lists.flat()) {
    const existing = byRule.get(violation.id);
    if (!existing) {
      const seen = new Set();
      const nodes = violation.nodes.filter((node) => !seen.has(node.target) && seen.add(node.target));
      byRule.set(violation.id, { ...violation, nodes, nodeCount: violation.nodeCount - (violation.nodes.length - nodes.length) });
      continue;
    }
    const known = new Set(existing.nodes.map((node) => node.target));
    const added = violation.nodes.filter((node) => !known.has(node.target) && known.add(node.target));
    const duplicates = violation.nodes.length - added.length;
    existing.nodes = [...existing.nodes, ...added].slice(0, MAX_NODES_PER_RULE);
    existing.nodeCount += violation.nodeCount - duplicates;
  }
  return [...byRule.values()].sort(
    (a, b) => (IMPACT_RANK[a.impact] ?? 4) - (IMPACT_RANK[b.impact] ?? 4) || a.id.localeCompare(b.id),
  );
}

async function runAgent(agent, violations, collectContext) {
  const contexts = agent.needsContext && violations.length ? await collectContext(violations) : new Map();
  return violations.map((violation) => summarizeViolation(violation, agent, contexts));
}

/**
 * US-20 and US-22. Runs every agent on its own rules. An agent that fails does not stop the others:
 * the report keeps their findings and lists the area that could not be analyzed.
 */
export async function runAgents(violations, { agents = AGENTS, collectContext = async () => new Map() } = {}) {
  const owned = agents.map((agent) => violations.filter((violation) => agentFor(violation.id, agents) === agent));
  const settled = await Promise.allSettled(agents.map((agent, i) => runAgent(agent, owned[i], collectContext)));

  const findings = [];
  const failedAreas = [];
  settled.forEach((outcome, i) => {
    if (outcome.status === 'fulfilled') findings.push(outcome.value);
    else failedAreas.push(agents[i].area);
  });
  return { violations: combineFindings(findings), failedAreas };
}