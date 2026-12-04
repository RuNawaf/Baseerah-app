import { describe, expect, it } from 'vitest';
import { AGENTS, agentFor, combineFindings, runAgents } from '../../src/scanner/agents.js';

function violation(id, impact, targets) {
  return {
    id,
    impact,
    help: `${id} help`,
    description: `${id} description`,
    helpUrl: `https://dequeuniversity.com/rules/axe/4.11/${id}`,
    tags: ['wcag2a'],
    nodes: targets.map((target) => ({ target: [target], html: `<x class="${target}">`, failureSummary: 'Fix it' })),
  };
}

const axeViolations = [
  violation('image-alt', 'critical', ['img.a', 'img.b']),
  violation('color-contrast', 'serious', ['p.faint']),
  violation('label', 'critical', ['input.email']),
  violation('heading-order', 'moderate', ['h4']),
  violation('link-name', 'serious', ['a.icon']),
  violation('tabindex', 'serious', ['div.tab']),
  violation('html-has-lang', 'serious', ['html']),
];

describe('specialized agents (US-20)', () => {
  it('gives every supported issue type its own agent', () => {
    expect(AGENTS.map((agent) => agent.area)).toEqual(['altText', 'contrast', 'label', 'keyboard', 'headings', 'links', 'other']);
  });

  it('assigns each rule to exactly one agent', () => {
    expect(agentFor('image-alt').area).toBe('altText');
    expect(agentFor('color-contrast').area).toBe('contrast');
    expect(agentFor('button-name').area).toBe('label');
    expect(agentFor('tabindex').area).toBe('keyboard');
    expect(agentFor('heading-order').area).toBe('headings');
    expect(agentFor('link-name').area).toBe('links');
    expect(agentFor('html-has-lang').area).toBe('other');
    const listed = AGENTS.flatMap((agent) => agent.rules ?? []);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('returns findings only for each agent’s own area', async () => {
    const seen = [];
    const agents = AGENTS.map((agent) => ({
      ...agent,
      details: () => {
        seen.push(agent.area);
        return {};
      },
    }));
    const { violations } = await runAgents(axeViolations, { agents });
    expect(violations.map((v) => [v.id, v.category])).toEqual([
      ['image-alt', 'altText'],
      ['label', 'label'],
      ['color-contrast', 'contrast'],
      ['html-has-lang', 'other'],
      ['link-name', 'links'],
      ['tabindex', 'keyboard'],
      ['heading-order', 'headings'],
    ]);
    expect(new Set(seen)).toEqual(new Set(['altText', 'contrast', 'label', 'keyboard', 'headings', 'links', 'other']));
  });

  it('asks the page for context only for the agents that need it', async () => {
    const asked = [];
    await runAgents(axeViolations, {
      collectContext: async (violations) => {
        asked.push(violations.map((v) => v.id));
        return new Map();
      },
    });
    expect(asked.sort()).toEqual([['image-alt'], ['label'], ['link-name']]);
  });
});

describe('combining agent findings (US-21)', () => {
  it('merges all findings into one list, most severe first', async () => {
    const { violations, failedAreas } = await runAgents(axeViolations);
    expect(failedAreas).toEqual([]);
    expect(violations).toHaveLength(axeViolations.length);
    expect(violations.slice(0, 2).map((v) => v.impact)).toEqual(['critical', 'critical']);
    expect(violations.at(-1).impact).toBe('moderate');
  });

  it('shows an issue reported twice on the same element only once', () => {
    const a = { id: 'image-alt', impact: 'critical', nodeCount: 2, nodes: [{ target: 'img.a' }, { target: 'img.b' }] };
    const b = { id: 'image-alt', impact: 'critical', nodeCount: 2, nodes: [{ target: 'img.b' }, { target: 'img.c' }] };
    const [merged] = combineFindings([[a], [b]]);
    expect(merged.nodes.map((node) => node.target)).toEqual(['img.a', 'img.b', 'img.c']);
    expect(merged.nodeCount).toBe(3);
  });

  it('removes a duplicate element inside one agent’s findings', () => {
    const a = { id: 'label', impact: 'critical', nodeCount: 2, nodes: [{ target: 'input' }, { target: 'input' }] };
    const [merged] = combineFindings([[a]]);
    expect(merged.nodeCount).toBe(1);
  });
});

describe('agent failure (US-22)', () => {
  it('still produces the report and names the area that could not be analyzed', async () => {
    const agents = AGENTS.map((agent) =>
      agent.area === 'contrast'
        ? {
            ...agent,
            details: () => {
              throw new Error('contrast agent crashed');
            },
          }
        : agent,
    );
    const { violations, failedAreas } = await runAgents(axeViolations, { agents });
    expect(failedAreas).toEqual(['contrast']);
    expect(violations.map((v) => v.id)).not.toContain('color-contrast');
    expect(violations).toHaveLength(axeViolations.length - 1);
  });

  it('survives a failure while reading the page', async () => {
    const { violations, failedAreas } = await runAgents(axeViolations, {
      collectContext: async () => {
        throw new Error('page closed');
      },
    });
    expect(failedAreas.sort()).toEqual(['altText', 'label', 'links']);
    expect(violations.map((v) => v.id)).toContain('color-contrast');
  });
});