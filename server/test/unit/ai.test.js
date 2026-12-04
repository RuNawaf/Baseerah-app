import { describe, expect, it, vi } from 'vitest';
import { cleanAltText, createImageDescriber } from '../../src/ai/imageDescriber.js';
import { applyDescriptions, runAgents } from '../../src/scanner/agents.js';
import { loadConfig } from '../../src/config.js';

const png = Buffer.from('89504e470d0a1a0a', 'hex');

function fakeClient(reply) {
  const create = vi.fn(async () => reply);
  return { client: { beta: { messages: { create } } }, create };
}

function textReply(text, stop_reason = 'end_turn') {
  return { stop_reason, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] };
}

describe('AI alternative text (images agent)', () => {
  it('sends the screenshot and the page details to Claude, with low effort and a refusal fallback', async () => {
    const { client, create } = fakeClient(textReply('Team of five people in the Riyadh office'));
    const describe = createImageDescriber({ model: 'claude-opus-5-5', client });
    const text = await describe({
      png,
      context: { pageTitle: 'Bakery – About', pageLang: 'en', linkHref: '/team', caption: '', src: '/img/team.jpg' },
    });
    expect(text).toBe('Team of five people in the Riyadh office');

    const request = create.mock.calls[0][0];
    expect(request).toMatchObject({ model: 'claude-opus-5-5', output_config: { effort: 'low' }, fallbacks: 'default' });
    expect(request.betas).toEqual(['server-side-fallback-2026-07-01']);
    const [image, details] = request.messages[0].content;
    expect(image).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } });
    expect(details.text).toContain('Page language: en');
    expect(details.text).toContain('The image is inside a link to: /team');
  });

  it('returns nothing usable when Claude declines', async () => {
    const { client } = fakeClient(textReply('', 'refusal'));
    expect(await createImageDescriber({ model: 'm', client })({ png, context: {} })).toBeNull();
  });

  it('marks a decorative image with an empty description', async () => {
    const { client } = fakeClient(textReply('DECORATIVE'));
    expect(await createImageDescriber({ model: 'm', client })({ png, context: {} })).toBe('');
  });

  it('cleans the reply into one short line', () => {
    expect(cleanAltText('"Image of a sourdough loaf on a table"\nExtra line')).toBe('A sourdough loaf on a table');
    expect(cleanAltText('  شعار مخبز بصيرة  ')).toBe('شعار مخبز بصيرة');
    expect(cleanAltText('x'.repeat(200))).toHaveLength(125);
    expect(cleanAltText('decorative.')).toBe('');
    expect(cleanAltText('   ')).toBeNull();
  });
});

// Page context for every shown element, as the page scanner would read it.
const collectContext = async (violations) =>
  new Map(violations.flatMap((v) => v.nodes.map((node) => [node.target[0], { tag: node.html.match(/^<(\w+)/)?.[1], pageTitle: 'Bakery' }])));

describe('the images agent with AI', () => {
  const violations = [
    {
      id: 'image-alt',
      impact: 'critical',
      help: 'Images must have alternative text',
      description: 'd',
      helpUrl: 'u',
      tags: [],
      nodes: [
        { target: ['img.a'], html: '<img class="a" src="logo.png">', failureSummary: '' },
        { target: ['img.b'], html: '<img class="b" src="line.png">', failureSummary: '' },
        { target: ['img.c'], html: '<img class="c" src="x.png">', failureSummary: '' },
      ],
    },
  ];

  it('replaces the rule-based suggestion with the AI description, and keeps it where the AI gave none', async () => {
    const describe = vi.fn(async () => new Map([['img.a', 'Bakery logo'], ['img.b', ''], ['img.c', null]]));
    const { violations: [images], failedAreas } = await runAgents(violations, { askAi: describe, collectContext });
    expect(failedAreas).toEqual([]);
    expect(images.nodes[0].suggestion).toEqual({ text: 'Bakery logo', basis: 'ai', attribute: 'alt', code: '<img alt="Bakery logo" class="a" src="logo.png">' });
    expect(images.nodes[1].suggestion).toMatchObject({ text: null, basis: 'aiDecorative', code: '<img alt="" class="b" src="line.png">' });
    expect(images.nodes[2].suggestion.basis).not.toMatch(/^ai/);
    expect(describe).toHaveBeenCalledTimes(1);
  });

  it('keeps the rule-based suggestions and the agent’s findings when the AI fails', async () => {
    const describe = vi.fn(async () => {
      throw new Error('API down');
    });
    const { violations: [images], failedAreas } = await runAgents(violations, { askAi: describe, collectContext });
    expect(failedAreas).toEqual([]);
    expect(images.nodes).toHaveLength(3);
    expect(images.nodes.every((node) => node.suggestion && !node.suggestion.basis.startsWith('ai'))).toBe(true);
  });

  it('does not run for agents without an AI role', async () => {
    const describe = vi.fn(async () => new Map());
    await runAgents([{ ...violations[0], id: 'color-contrast' }], { askAi: describe, collectContext });
    expect(describe).not.toHaveBeenCalled();
  });

  it('leaves findings without a suggestion untouched', () => {
    const findings = [{ nodes: [{ target: 'p', html: '<p>', contrast: {} }] }];
    expect(applyDescriptions(findings, new Map([['p', 'text']]))[0].nodes[0]).toEqual({ target: 'p', html: '<p>', contrast: {} });
  });
});

describe('AI configuration', () => {
  it('turns on only with an API key, and never in tests unless asked', () => {
    expect(loadConfig({ NODE_ENV: 'production' }).ai.enabled).toBe(false);
    expect(loadConfig({ NODE_ENV: 'production', ANTHROPIC_API_KEY: 'k' }).ai).toMatchObject({
      enabled: true,
      model: 'claude-opus-5-5',
      maxPerAgentPerPage: 3,
      maxCallsPerScan: 30,
    });
    expect(loadConfig({ NODE_ENV: 'production', ANTHROPIC_API_KEY: 'k', AI_DESCRIPTIONS: 'false' }).ai.enabled).toBe(false);
    expect(loadConfig({ NODE_ENV: 'test', ANTHROPIC_API_KEY: 'k' }).ai.enabled).toBe(false);
  });

  it('never keeps the key itself in the configuration', () => {
    expect(JSON.stringify(loadConfig({ NODE_ENV: 'production', ANTHROPIC_API_KEY: 'secret-key' }))).not.toContain('secret-key');
  });
});