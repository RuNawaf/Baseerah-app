import AxeBuilder from '@axe-core/playwright';
import { AppError } from '../errors/AppError.js';
import { USER_AGENT } from '../validation/network.js';
import { AGENTS, agentFor, runAgents, summarizeViolation } from './agents.js';

const MAX_NODES_PER_RULE = 10;
const SETTLE_TIMEOUT_MS = 3000;

/** Converts Playwright navigation errors into the public error codes. */
export function mapNavigationError(err, timeoutMs) {
  if (err instanceof AppError) return err;
  const message = String(err?.message ?? '');

  if (err?.name === 'TimeoutError' || message.includes('Timeout')) {
    return new AppError('TIMEOUT', {
      message: `The page did not finish loading within ${Math.round(timeoutMs / 1000)} seconds.`,
    });
  }
  if (message.includes('ERR_BLOCKED_BY_CLIENT')) return new AppError('BLOCKED_ADDRESS');
  if (message.includes('ERR_NAME_NOT_RESOLVED')) return new AppError('DNS_NOT_FOUND');
  if (message.includes('Download is starting')) return new AppError('UNSUPPORTED_CONTENT');
  if (/ERR_(CONNECTION|ADDRESS|NETWORK|INTERNET|SSL|CERT|EMPTY_RESPONSE|TUNNEL)/.test(message)) {
    return new AppError('UNREACHABLE');
  }
  if (message.includes('ERR_TOO_MANY_REDIRECTS')) return new AppError('TOO_MANY_REDIRECTS');
  return new AppError('NAVIGATION_FAILED');
}

/** Every violation summarized by the agent that owns its rule (see agents.js). */
export function summarizeViolations(violations, contexts = new Map()) {
  return violations.map((violation) => summarizeViolation(violation, agentFor(violation.id), contexts));
}

/** CSS selectors of the shown elements an agent needs page context for (not those inside iframes). */
function contextTargets(violations) {
  const targets = new Set();
  for (const violation of violations) {
    for (const node of violation.nodes.slice(0, MAX_NODES_PER_RULE)) {
      if (node.target.length === 1 && typeof node.target[0] === 'string') targets.add(node.target[0]);
    }
  }
  return [...targets];
}

/**
 * Reads, without changing anything, what the page says about each element: its attributes,
 * a caption, the link around it, the text next to it and icon hints. Runs inside the browser.
 */
function readElementContext(selectors) {
  const text = (value) => (value ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const context = {};
  for (const selector of selectors) {
    let element;
    try {
      element = document.querySelector(selector);
    } catch {
      continue;
    }
    if (!element) continue;

    const link = element.closest('a[href]');
    const figure = element.closest('figure');
    const svgTitle = element.querySelector?.('svg title, title');
    const icons = [element, ...element.querySelectorAll('svg, i, span, img, use')]
      .map((node) => [node.getAttribute('class'), node.getAttribute('href'), node.getAttribute('xlink:href'), node.getAttribute('src'), node.id].join(' '))
      .join(' ');

    // Visible text right before a field ("Email:"), from its parent, without the field's own text.
    let nearbyText = '';
    if (/^(input|select|textarea)$/i.test(element.tagName)) {
      let sibling = element.previousSibling;
      while (sibling && !nearbyText) {
        // Stop at another control: its text belongs to it, not to this field.
        if (sibling.nodeType === 1 && sibling.matches('input, select, textarea, button, :has(input, select, textarea, button)')) break;
        nearbyText = text(sibling.textContent).slice(0, 60);
        sibling = sibling.previousSibling;
      }
    }

    context[selector] = {
      tag: element.tagName.toLowerCase(),
      type: element.getAttribute('type'),
      role: element.getAttribute('role'),
      id: element.id || null,
      name: element.getAttribute('name'),
      placeholder: element.getAttribute('placeholder'),
      title: element.getAttribute('title'),
      autocomplete: element.getAttribute('autocomplete'),
      className: element.getAttribute('class'),
      src: element.currentSrc || element.getAttribute('src') || element.getAttribute('data'),
      caption: figure ? text(figure.querySelector('figcaption')?.textContent) : '',
      linkHref: link ? link.getAttribute('href') : null,
      linkText: link ? text(link.innerText) : '',
      linkLabel: link ? text(link.getAttribute('aria-label') || link.getAttribute('title')) : '',
      svgTitle: svgTitle ? text(svgTitle.textContent) : '',
      iconHint: icons.slice(0, 500),
      nearbyText,
      pageTitle: document.title,
      pageLang: document.documentElement.lang || '',
    };
  }
  return context;
}

/**
 * A PNG of one element. For an image, the element alone. For a field, button or link, the element with some
 * of the page around it, because the text next to it is often what names it. Taken in the scanning browser,
 * so the AI service never fetches the website. null when the element cannot be captured (hidden, gone).
 */
async function captureElement(page, target, withSurroundings) {
  const locator = page.locator(target).first();
  try {
    if (!withSurroundings) return await locator.screenshot({ type: 'png', timeout: 5000, animations: 'disabled' });
    await locator.scrollIntoViewIfNeeded({ timeout: 5000 });
    const box = await locator.boundingBox({ timeout: 5000 });
    const viewport = page.viewportSize();
    if (!box || !box.width || !box.height || !viewport) return null;
    const x = Math.max(0, box.x - 160);
    const y = Math.max(0, box.y - 60);
    const width = Math.min(viewport.width - x, box.width + 320);
    const height = Math.min(viewport.height - y, box.height + 120);
    if (width < 1 || height < 1) return null;
    return await page.screenshot({ type: 'png', clip: { x, y, width, height }, animations: 'disabled', timeout: 5000 });
  } catch {
    return null;
  }
}

/**
 * The AI step of an agent: a screenshot of each of its elements (at most `limit` per agent and page), sent with
 * the element's details to the agent's Claude role in `ai`. An element that cannot be captured or described
 * keeps its rule-based suggestion. `capture` takes one screenshot at a time, since agents run in parallel and
 * a screenshot can scroll the page.
 */
async function askAiOnPage({ agent, targets, contexts, ai, limit, capture }) {
  const ask = ai[agent.ai];
  if (!ask) return new Map();
  const shots = [];
  for (const { target, html } of targets.slice(0, limit)) {
    const png = await capture(target, agent.ai !== 'image');
    if (png) shots.push({ target, html, png });
  }
  const described = await Promise.all(
    shots.map(({ target, html, png }) =>
      ask({ png, context: { ...contexts.get(target), html } })
        .then((text) => [target, text])
        .catch(() => [target, null]),
    ),
  );
  return new Map(described);
}

async function collectElementContext(page, violations) {
  const targets = contextTargets(violations);
  if (!targets.length) return new Map();
  const context = await page.evaluate(readElementContext, targets).catch(() => ({}));
  return new Map(Object.entries(context));
}

/**
 * Every request the scanning browser starts (pages, iframes, scripts, fetch/XHR) goes through this guard,
 * and requests to internal addresses are aborted (SSRF protection).
 * Playwright does not route the individual hops of an HTTP redirect, so a final URL that lands
 * outside the website is rejected after navigation instead (see REDIRECTED_EXTERNAL).
 */
async function installRequestGuard(context, guardHost) {
  await context.route('**/*', async (route) => {
    const request = route.request();
    let url;
    try {
      url = new URL(request.url());
    } catch {
      return route.abort('blockedbyclient');
    }
    if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return route.abort('blockedbyclient');
    // Audio and video never affect the checks and can be huge.
    if (request.resourceType() === 'media') return route.abort('blockedbyclient');

    try {
      await guardHost(url.hostname);
    } catch {
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
}

/**
 * Loads one page and runs axe-core on it. It only navigates and reads the page:
 * no clicks, no form submissions, no downloads.
 *
 * Resolves to { status: 'succeeded' | 'failed', ... } and never throws for page-level problems,
 * so one broken page cannot stop the website scan.
 */
export async function scanPage({
  browser,
  url,
  origin,
  timeoutMs,
  guardHost,
  agents = AGENTS,
  ai = null,
  aiPerAgentPerPage = 3,
}) {
  const startedAt = Date.now();
  const result = {
    url,
    finalUrl: url,
    httpStatus: null,
    status: 'failed',
    issueCount: 0,
    violations: [],
    failedAreas: [],
    links: [],
    error: null,
    durationMs: 0,
  };

  let context;
  // Hard stop in case a page hangs somewhere Playwright's own timeouts do not cover.
  let hardTimer;
  const hardTimeout = new Promise((_, reject) => {
    hardTimer = setTimeout(
      () => reject(new AppError('TIMEOUT', { message: `The page did not finish loading within ${Math.round(timeoutMs / 1000)} seconds.` })),
      timeoutMs * 3,
    );
  });

  const work = (async () => {
    context = await browser.newContext({
      userAgent: USER_AGENT,
      acceptDownloads: false,
      serviceWorkers: 'block',
      viewport: { width: 1280, height: 900 },
    });
    context.setDefaultTimeout(timeoutMs);
    context.setDefaultNavigationTimeout(timeoutMs);
    await installRequestGuard(context, guardHost);

    const page = await context.newPage();
    page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}));

    let response;
    try {
      response = await page.goto(url, { waitUntil: 'load', timeout: timeoutMs });
    } catch (err) {
      throw mapNavigationError(err, timeoutMs);
    }
    if (!response) throw new AppError('NAVIGATION_FAILED');

    result.httpStatus = response.status();
    result.finalUrl = page.url();

    if (response.status() >= 400) {
      throw new AppError('HTTP_ERROR', { message: `The page responded with HTTP ${response.status()}.` });
    }
    const contentType = response.headers()['content-type'] ?? '';
    if (contentType && !/text\/html|application\/xhtml\+xml/i.test(contentType)) {
      throw new AppError('UNSUPPORTED_CONTENT');
    }
    if (new URL(result.finalUrl).origin !== origin) {
      throw new AppError('REDIRECTED_EXTERNAL');
    }

    // Give client-rendered pages a moment to finish; not fatal if the network never goes idle.
    await page.waitForLoadState('networkidle', { timeout: SETTLE_TIMEOUT_MS }).catch(() => {});

    result.links = await page
      .$$eval('a[href], area[href]', (elements) =>
        elements.filter((element) => !element.hasAttribute('download')).map((element) => element.href),
      )
      .catch(() => []);

    let axeResults;
    try {
      axeResults = await new AxeBuilder({ page }).analyze();
    } catch (err) {
      throw new AppError('ANALYSIS_FAILED', { cause: err });
    }

    let shotQueue = Promise.resolve();
    const capture = (target, withSurroundings) => {
      shotQueue = shotQueue.then(() => captureElement(page, target, withSurroundings));
      return shotQueue;
    };
    const analysis = await runAgents(axeResults.violations, {
      agents,
      collectContext: (violations) => collectElementContext(page, violations),
      askAi: ai
        ? (agent, targets, contexts) => askAiOnPage({ agent, targets, contexts, ai, limit: aiPerAgentPerPage, capture })
        : null,
    });
    result.violations = analysis.violations;
    result.failedAreas = analysis.failedAreas;
    result.issueCount = result.violations.reduce((sum, violation) => sum + violation.nodeCount, 0);
    result.status = 'succeeded';
  })();

  try {
    await Promise.race([work, hardTimeout]);
  } catch (err) {
    const error = err instanceof AppError ? err : mapNavigationError(err, timeoutMs);
    result.status = 'failed';
    result.error = error.toJSON();
    result.violations = [];
    result.failedAreas = [];
    result.issueCount = 0;
  } finally {
    clearTimeout(hardTimer);
    work.catch(() => {});
    await context?.close().catch(() => {});
    result.durationMs = Date.now() - startedAt;
  }

  return result;
}