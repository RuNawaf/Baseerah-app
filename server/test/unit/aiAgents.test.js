import { describe, expect, it, vi } from 'vitest';
import { cleanName, createAiAgents, summaryInput } from '../../src/ai/claudeAgents.js';
import { runAgents } from '../../src/scanner/agents.js';
import { suggestLinkName } from '../../src/scanner/suggestions.js';

const png = Buffer.from('89504e470d0a1a0a', 'hex');

function fakeClient(...replies) {
  const create = vi.fn(async () => replies.shift());
  return { client: { beta: { messages: { create } } }, create };
}

const text = (value, stop_reason = 'end_turn') => ({ stop_reason, content: [{ type: 'text', text: value }] });

function violation(id, impact, nodes) {
  return {
    id,
    impact,
    help: `${id} help`,
    description: 'd',
    helpUrl: 'u',
    tags: [],
    nodes: nodes.map(([target, html]) => ({ target: [target], html, failureSummary: '' })),
  };
}

describe('AI roles of the labels and links agents', () => {
  it('names a field from a screenshot of it and its surroundings, in the page language', async () => {
    const { client, create } = fakeClient(text('"Phone number"'));
    const ai = createAiAgents({ model: 'claude-opus-5-5', client });
    const name = await ai.label({ png, context: { html: '<input name="p">', nearbyText: 'Phone:', pageLang: 'en', pageTitle: 'Shop' } });
    expect(name).toBe('Phone number');
    const request = create.mock.calls[0][0];
    expect(request).toMatchObject({ model: 'claude-opus-5-5', output_config: { effort: 'low' }, fallbacks: 'default' });
    expect(request.system).toContain('form fields and buttons');
    expect(request.messages[0].content[0]).toMatchObject({ type: 'image', source: { media_type: 'image/png' } });
    expect(request.messages[0].content[1].text).toContain('Element HTML: <input name="p">');
    expect(request.messages[0].content[1].text).toContain('Text right before it: Phone:');
  });

  it('names a link from where it goes', async () => {
    const { client, create } = fakeClient(text('Instagram page'));
    const name = await createAiAgents({ model: 'm', client }).link({ png, context: { linkHref: 'https://instagram.com/bakery' } });
    expect(name).toBe('Instagram page');
    expect(create.mock.calls[0][0].system).toContain('You name links');
    expect(create.mock.calls[0][0].messages[0].content[1].text).toContain('Link goes to: https://instagram.com/bakery');
  });

  it('keeps the rules when Claude cannot tell or declines', async () => {
    const { client } = fakeClient(text('UNKNOWN'), text('', 'refusal'));
    const ai = createAiAgents({ model: 'm', client });
    expect(await ai.label({ png, context: {} })).toBeNull();
    expect(await ai.link({ png, context: {} })).toBeNull();
  });

  it('cleans a name into one short line', () => {
    expect(cleanName('  “search the menu.”\nmore')).toBe('Search the menu');
    expect(cleanName('x'.repeat(200))).toHaveLength(80);
    expect(cleanName('unknown')).toBeNull();
    expect(cleanName('   ')).toBeNull();
  });
});

describe('the labels and links agents with AI', () => {
  const violations = [
    violation('label', 'critical', [['input.q', '<input class="q" name="q">']]),
    violation('link-name', 'serious', [['a.ig', '<a class="ig" href="https://instagram.com/b"><svg></svg></a>']]),
    violation('link-in-text-block', 'serious', [['a.inline', '<a class="inline" href="/x">x</a>']]),
  ];
  const contexts = new Map([
    ['input.q', { tag: 'input', name: 'q' }],
    ['a.ig', { tag: 'a', linkHref: 'https://instagram.com/b' }],
    ['a.inline', { tag: 'a', linkHref: '/x' }],
  ]);

  it('asks each agent’s own AI role about its elements, and writes the code with the AI name', async () => {
    const asked = [];
    const askAi = async (agent, targets) => {
      asked.push([agent.ai, targets.map((t) => t.target)]);
      return new Map(targets.map(({ target }) => [target, agent.ai === 'label' ? 'Search recipes' : 'Instagram page']));
    };
    const { violations: found } = await runAgents(violations, { askAi, collectContext: async () => contexts });
    expect(asked.sort()).toEqual([['label', ['input.q']], ['link', ['a.ig']]]);
    const byId = Object.fromEntries(found.map((v) => [v.id, v]));
    expect(byId.label.nodes[0].suggestion).toMatchObject({ text: 'Search recipes', basis: 'aiElement', kind: 'label' });
    expect(byId['link-name'].nodes[0].suggestion).toEqual({
      text: 'Instagram page',
      basis: 'aiElement',
      kind: 'name',
      code: '<a aria-label="Instagram page" class="ig" href="https://instagram.com/b"><svg></svg></a>',
    });
    // Link rules about colour or wording get no suggestion, so the AI is not asked about them.
    expect(byId['link-in-text-block'].nodes[0].suggestion).toBeUndefined();
  });

  it('keeps the rule-based link name when the AI gives none', async () => {
    const { violations: found } = await runAgents(violations, {
      askAi: async () => new Map([['a.ig', null]]),
      collectContext: async () => contexts,
    });
    expect(found.find((v) => v.id === 'link-name').nodes[0].suggestion).toMatchObject({ text: 'B', basis: 'link' });
  });
});

describe('rule-based link names', () => {
  it('uses the title, the icon, then where the link goes', () => {
    expect(suggestLinkName({ title: 'Our menu', linkHref: '/m' })).toMatchObject({ text: 'Our menu', basis: 'title' });
    expect(suggestLinkName({ iconHint: 'fa-cart', linkHref: '/c' })).toMatchObject({ text: 'Shopping cart', basis: 'icon' });
    expect(suggestLinkName({ linkHref: '/about-us.html', html: '<a href="/about-us.html"><img src="i.png"></a>' })).toEqual({
      text: 'About us',
      basis: 'link',
      kind: 'name',
      code: '<a aria-label="About us" href="/about-us.html"><img src="i.png"></a>',
    });
    expect(suggestLinkName({ linkHref: 'javascript:void(0)', html: '<a>' })).toMatchObject({ text: null, basis: 'none', code: '<a aria-label="Say where the link goes">' });
  });
});

describe('the coordinator agent', () => {
  const report = {
    url: 'https://bakery.example/',
    totals: { succeededPages: 2, failedPages: 1, issues: 5 },
    pages: [
      { status: 'succeeded', violations: [{ id: 'image-alt', category: 'altText', impact: 'critical', help: 'Images need alt', nodeCount: 3, nodes: [{ html: '<img src="secret.png">' }] }] },
      { status: 'succeeded', violations: [{ id: 'image-alt', category: 'altText', impact: 'critical', help: 'Images need alt', nodeCount: 1, nodes: [] }, { id: 'label', category: 'label', impact: 'critical', help: 'Labels', nodeCount: 1, nodes: [] }] },
      { status: 'failed', violations: [] },
    ],
  };

  it('reads every agent’s findings per rule, without page content', () => {
    const input = summaryInput(report);
    expect(input).toEqual({
      website: 'https://bakery.example/',
      pagesScanned: 2,
      pagesFailed: 1,
      totalIssues: 5,
      findings: [
        { rule: 'image-alt', area: 'altText', impact: 'critical', help: 'Images need alt', elements: 4, pages: 2 },
        { rule: 'label', area: 'label', impact: 'critical', help: 'Labels', elements: 1, pages: 1 },
      ],
    });
    expect(JSON.stringify(input)).not.toContain('secret.png');
  });

  it('asks for a summary in English and Arabic as structured JSON, and keeps three priorities', async () => {
    const reply = {
      en: { summary: 'Most images lack text.', priorities: ['Add alt text.', 'Label fields.', 'Fix contrast.', 'Extra.'] },
      ar: { summary: 'معظم الصور بلا نص.', priorities: ['أضف نصًا بديلًا.'] },
    };
    const { client, create } = fakeClient(text(JSON.stringify(reply)));
    const summary = await createAiAgents({ model: 'm', client }).summarize(report);
    expect(summary.en.priorities).toEqual(['Add alt text.', 'Label fields.', 'Fix contrast.']);
    expect(summary.ar).toEqual(reply.ar);
    const request = create.mock.calls[0][0];
    expect(request.output_config).toMatchObject({ effort: 'low', format: { type: 'json_schema' } });
    expect(request.output_config.format.schema.required).toEqual(['en', 'ar']);
    expect(request.system).toContain('coordinator');
    expect(request).not.toHaveProperty('fallbacks');
  });

  it('gives no summary when the reply is unusable', async () => {
    const { client } = fakeClient(text('not json'), text(JSON.stringify({ en: { summary: 'x', priorities: [] } })), text('', 'refusal'));
    const ai = createAiAgents({ model: 'm', client });
    expect(await ai.summarize(report)).toBeNull();
    expect(await ai.summarize(report)).toBeNull();
    expect(await ai.summarize(report)).toBeNull();
  });
});
