// Real Chromium + axe-core against the local fixture website.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crawlWebsite } from '../../src/crawler/crawler.js';
import { createBrowserManager } from '../../src/scanner/browser.js';
import { AGENTS } from '../../src/scanner/agents.js';
import { scanPage } from '../../src/scanner/pageScanner.js';
import { startFixtureServers } from '../fixtures/serve.js';

const allowAll = async () => {};

let fixtures;
let browserManager;
let browser;

beforeAll(async () => {
  fixtures = await startFixtureServers();
  browserManager = createBrowserManager({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined });
  browser = await browserManager.getBrowser();
});

afterAll(async () => {
  await browserManager?.close();
  await fixtures?.close();
});

function scanner(timeoutMs = 8000) {
  return (url) => scanPage({ browser, url, origin: fixtures.siteOrigin, timeoutMs, guardHost: allowAll });
}

describe('website crawl on the fixture site (US-04, US-06)', () => {
  let result;
  beforeAll(async () => {
    result = await crawlWebsite({
      startUrl: `${fixtures.siteOrigin}/`,
      origin: fixtures.siteOrigin,
      limits: { maxPages: 50, maxDepth: 5, concurrency: 3, maxDurationMs: 120_000 },
      scanPage: scanner(),
    });
  });

  const pathOf = (page) => {
    const url = new URL(page.url);
    return url.pathname + url.search;
  };

  it('scans every internal HTML page exactly once', () => {
    expect(result.pages.map(pathOf).sort()).toEqual(
      [
        '/',
        '/about.html',
        '/about.html?a=1&b=2',
        '/contact/',
        '/deep/1.html',
        '/deep/2.html',
        '/deep/3.html',
        '/deep/4.html',
        '/missing.html',
        '/redirect-me',
      ].sort(),
    );
  });

  it('never visits the external website', () => {
    expect(fixtures.hits.external).toEqual([]);
  });

  it('never requests non-HTML links as pages', () => {
    const pageRequests = fixtures.hits.site;
    for (const file of ['/files/menu.pdf', '/files/data.json', '/files/promo.mp4', '/files/brochure.html', '/files/app.js']) {
      expect(pageRequests).not.toContain(file);
    }
  });

  it('runs axe-core on each loaded page and records the issues', () => {
    const home = result.pages.find((p) => pathOf(p) === '/');
    expect(home.status).toBe('succeeded');
    expect(home.issueCount).toBeGreaterThan(0);
    const ruleIds = home.violations.map((v) => v.id);
    expect(ruleIds).toEqual(expect.arrayContaining(['image-alt', 'color-contrast']));
    expect(home.violations[0].nodes[0]).toHaveProperty('html');

    const about = result.pages.find((p) => pathOf(p) === '/about.html');
    expect(about.violations.map((v) => v.id)).toContain('label');

    const contact = result.pages.find((p) => pathOf(p) === '/contact/');
    expect(contact.violations.map((v) => v.id)).toContain('button-name');
  });

  it('records the broken link as a failed page and continues (US-06 AC-3)', () => {
    const missing = result.pages.find((p) => pathOf(p) === '/missing.html');
    expect(missing.status).toBe('failed');
    expect(missing.error.code).toBe('HTTP_ERROR');
    expect(missing.error.message).toContain('404');
    expect(result.pages.filter((p) => p.status === 'succeeded')).toHaveLength(8);
  });

  it('does not count a redirect to an already scanned page twice', () => {
    const redirect = result.pages.find((p) => pathOf(p) === '/redirect-me');
    expect(redirect.status).toBe('skipped');
  });

  it('never submits forms', () => {
    expect(fixtures.hits.site.some((url) => url.startsWith('/subscribe'))).toBe(false);
  });
});

describe('Sprint 2 checks on real pages (US-07 to US-11)', () => {
  let checks;
  let home;
  let about;
  let contact;
  beforeAll(async () => {
    const scan = scanner();
    [checks, home, about, contact] = await Promise.all(
      ['/checks.html', '/', '/about.html', '/contact/'].map((path) => scan(`${fixtures.siteOrigin}${path}`)),
    );
  });

  const nodesOf = (page, ruleId) => page.violations.find((v) => v.id === ruleId)?.nodes ?? [];

  it('reports images without alternative text and skips decorative or described images (US-07)', () => {
    const images = nodesOf(checks, 'image-alt');
    expect(images).toHaveLength(2);
    expect(images.every((node) => !/alt=/.test(node.html))).toBe(true);
  });

  it('suggests alternative text for each image without changing the page (US-08)', () => {
    const [linked, captioned] = nodesOf(checks, 'image-alt');
    expect(linked.suggestion).toMatchObject({ text: 'About', basis: 'link' });
    expect(captioned.suggestion).toMatchObject({ text: 'Our sourdough loaf', basis: 'caption' });
    expect(nodesOf(home, 'image-alt')[0].suggestion.text).toBe('Fixture Bakery logo');
    // The page itself still has no alt text: the suggestion is only shown.
    expect(nodesOf(home, 'image-alt')[0].html).not.toContain('alt=');
  });

  it('shows the colours and ratio of low-contrast text, and skips readable text (US-09)', () => {
    const nodes = nodesOf(checks, 'color-contrast');
    expect(nodes).toHaveLength(1);
    expect(nodes[0].contrast).toEqual({
      foreground: '#999999',
      background: '#ffffff',
      ratio: 2.84,
      required: 4.5,
      fontSize: '12.0pt (16px)',
      fontWeight: 'normal',
    });
    expect(nodesOf(home, 'color-contrast')[0].contrast).toMatchObject({ foreground: '#bbbbbb', ratio: 1.91 });
  });

  it('reports fields and buttons without accessible names, and skips labelled ones (US-10)', () => {
    const fields = nodesOf(checks, 'label').map((node) => node.target);
    expect(fields).toHaveLength(2);
    expect(fields.join(' ')).not.toMatch(/full-name|city/);
    expect(nodesOf(checks, 'button-name')).toHaveLength(1);
  });

  it('suggests a label for each field and a name for each icon button (US-11)', () => {
    expect(nodesOf(checks, 'label').map((node) => node.suggestion.text)).toEqual(['Phone', 'First name']);
    expect(nodesOf(checks, 'button-name')[0].suggestion).toMatchObject({ text: 'Search', kind: 'name' });
    expect(nodesOf(about, 'label')[0].suggestion.code).toBe(
      '<label for="email">Email address</label>\n<input id="email" type="email" name="email">',
    );
    expect(nodesOf(contact, 'button-name')[0].suggestion.text).toBe('Open menu');
  });
});

describe('specialized agents on a real page (US-20 to US-22)', () => {
  it('labels every finding with the area of the agent that produced it', async () => {
    const result = await scanner()(`${fixtures.siteOrigin}/checks.html`);
    const areas = Object.fromEntries(result.violations.map((v) => [v.id, v.category]));
    expect(areas).toMatchObject({ 'image-alt': 'altText', 'color-contrast': 'contrast', label: 'label', 'button-name': 'label', 'link-name': 'links' });
    expect(result.failedAreas).toEqual([]);
  });

  it('keeps the other findings and names the area when one agent fails', async () => {
    const agents = AGENTS.map((agent) =>
      agent.area === 'altText'
        ? {
            ...agent,
            details: () => {
              throw new Error('images agent crashed');
            },
          }
        : agent,
    );
    const result = await scanPage({ browser, url: `${fixtures.siteOrigin}/checks.html`, origin: fixtures.siteOrigin, timeoutMs: 8000, guardHost: allowAll, agents });
    expect(result.status).toBe('succeeded');
    expect(result.failedAreas).toEqual(['altText']);
    const ids = result.violations.map((v) => v.id);
    expect(ids).not.toContain('image-alt');
    expect(ids).toEqual(expect.arrayContaining(['color-contrast', 'label', 'button-name']));
    expect(result.issueCount).toBe(result.violations.reduce((sum, v) => sum + v.nodeCount, 0));
  });
});

describe('AI agents on a real page', () => {
  it('sends a real screenshot of each element to its agent’s AI role, with the page details', async () => {
    const calls = { image: [], label: [], link: [] };
    const ai = {
      image: async ({ png, context }) => {
        calls.image.push({ png, context });
        return context.caption ? 'A round sourdough loaf' : 'Arrow pointing to the About page';
      },
      label: async ({ png, context }) => {
        calls.label.push({ png, context });
        return `AI ${context.tag}`;
      },
      link: async ({ png, context }) => {
        calls.link.push({ png, context });
        return 'About the bakery';
      },
    };
    const result = await scanPage({
      browser,
      url: `${fixtures.siteOrigin}/checks.html`,
      origin: fixtures.siteOrigin,
      timeoutMs: 8000,
      guardHost: allowAll,
      ai,
      aiPerAgentPerPage: 10,
    });
    expect(calls.image).toHaveLength(2);
    expect(calls.label.length).toBeGreaterThanOrEqual(3);
    expect(calls.link).toHaveLength(1);
    for (const { png, context } of [...calls.image, ...calls.label, ...calls.link]) {
      expect(png.subarray(0, 4).toString('hex')).toBe('89504e47');
      expect(context).toMatchObject({ pageTitle: 'Checks – Fixture Bakery', pageLang: 'en' });
      expect(context.html).toMatch(/^</);
    }
    expect(calls.link[0].context.linkHref).toBe('/about.html');
    const byId = Object.fromEntries(result.violations.map((v) => [v.id, v]));
    expect(byId['image-alt'].nodes.map((node) => [node.suggestion.text, node.suggestion.basis])).toEqual([
      ['Arrow pointing to the About page', 'ai'],
      ['A round sourdough loaf', 'ai'],
    ]);
    expect(byId['button-name'].nodes[0].suggestion).toMatchObject({ text: 'AI button', basis: 'aiElement' });
    expect(byId['link-name'].nodes[0].suggestion).toMatchObject({ text: 'About the bakery', basis: 'aiElement' });
    expect(byId['link-name'].nodes[0].suggestion.code).toContain('aria-label="About the bakery"');
  });

  it('keeps rule-based link names without AI', async () => {
    const result = await scanPage({ browser, url: `${fixtures.siteOrigin}/checks.html`, origin: fixtures.siteOrigin, timeoutMs: 8000, guardHost: allowAll });
    expect(result.violations.find((v) => v.id === 'link-name').nodes[0].suggestion).toMatchObject({ text: 'About', basis: 'link' });
  });

  it('sends at most the configured number of elements per agent and page', async () => {
    const calls = { image: 0, label: 0 };
    await scanPage({
      browser,
      url: `${fixtures.siteOrigin}/checks.html`,
      origin: fixtures.siteOrigin,
      timeoutMs: 8000,
      guardHost: allowAll,
      ai: {
        image: async () => {
          calls.image += 1;
          return 'x';
        },
        label: async () => {
          calls.label += 1;
          return 'x';
        },
      },
      aiPerAgentPerPage: 1,
    });
    expect(calls).toEqual({ image: 1, label: 1 });
  });
});

describe('single page failures (US-06 AC-2)', () => {
  it('times out a page that never responds', async () => {
    const result = await scanner(1500)(`${fixtures.siteOrigin}/slow.html`);
    expect(result.status).toBe('failed');
    expect(result.error.code).toBe('TIMEOUT');
  });

  it('fails a server error page with the HTTP status', async () => {
    const result = await scanner()(`${fixtures.siteOrigin}/server-error.html`);
    expect(result.error).toMatchObject({ code: 'HTTP_ERROR' });
    expect(result.error.message).toContain('500');
  });

  it('rejects non-HTML content', async () => {
    const result = await scanner()(`${fixtures.siteOrigin}/files/data.json`);
    expect(result.error.code).toBe('UNSUPPORTED_CONTENT');
  });

  it('rejects a page that redirects to another website', async () => {
    const result = await scanner()(`${fixtures.siteOrigin}/leave`);
    expect(result.error.code).toBe('REDIRECTED_EXTERNAL');
  });

  it('aborts requests the SSRF guard refuses', async () => {
    const result = await scanPage({
      browser,
      url: `${fixtures.siteOrigin}/`,
      origin: fixtures.siteOrigin,
      timeoutMs: 5000,
      guardHost: async () => {
        throw new Error('blocked');
      },
    });
    expect(result.status).toBe('failed');
    expect(result.error.code).toBe('BLOCKED_ADDRESS');
  });
});