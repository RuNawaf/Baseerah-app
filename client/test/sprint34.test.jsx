import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Report } from '../src/components/Report.jsx';
import { guidanceFor, hasGuidance } from '../src/guidance.js';
import { I18nContext, makeI18n } from '../src/i18n.js';
import { scoreFor, summarizeReport } from '../src/reportData.js';
import { page, scanState, SITE } from './fakeApi.js';

function violation(id, impact, category, targets, extra = {}) {
  return {
    id,
    impact,
    category,
    help: `${id} help`,
    description: `${id} description from axe-core`,
    helpUrl: `https://dequeuniversity.com/rules/axe/4.11/${id}`,
    wcag: ['wcag2a'],
    nodeCount: targets.length,
    nodes: targets.map((target) => ({ target, html: `<x class="${target}">`, failureSummary: '' })),
    ...extra,
  };
}

const home = page('/', 'succeeded', {
  issueCount: 4,
  worstImpact: 'critical',
  failedAreas: [],
  violations: [
    violation('image-alt', 'critical', 'altText', ['img.logo', 'img.hero']),
    violation('color-contrast', 'serious', 'contrast', ['p.faint']),
    violation('heading-order', 'moderate', 'headings', ['h4']),
  ],
});
const about = page('/about.html', 'succeeded', {
  issueCount: 2,
  worstImpact: 'critical',
  failedAreas: ['contrast'],
  violations: [violation('image-alt', 'critical', 'altText', ['img.team']), violation('aria-roledescription', 'minor', 'other', ['div.x'])],
});

function reportOf(pages) {
  const issues = pages.reduce((sum, p) => sum + (p.status === 'succeeded' ? p.issueCount : 0), 0);
  return {
    url: `${SITE}/`,
    startedAt: '2026-11-30T10:00:00.000Z',
    finishedAt: '2026-11-30T10:00:30.000Z',
    totals: {
      discoveredPages: pages.length,
      succeededPages: pages.filter((p) => p.status === 'succeeded').length,
      failedPages: pages.filter((p) => p.status === 'failed').length,
      skippedPages: 0,
      issues,
    },
    limitsReached: [],
    pages,
  };
}

function renderReport(pages, lang = 'en') {
  const report = reportOf(pages);
  const scan = scanState('completed', { pages, report });
  render(
    <I18nContext.Provider value={makeI18n(lang)}>
      <Report scan={scan} headingRef={{ current: null }} onNewScan={() => {}} onScanAgain={() => {}} />
    </I18nContext.Provider>,
  );
  return report;
}

describe('US-14: accessibility score', () => {
  it('is decided by the severity of the issues', () => {
    expect(scoreFor({ critical: 0, serious: 0, moderate: 0, minor: 0 })).toEqual({ level: 'gold', next: null });
    expect(scoreFor({ critical: 0, serious: 0, moderate: 2, minor: 1 })).toEqual({ level: 'silver', next: { level: 'gold', issues: 3 } });
    expect(scoreFor({ critical: 0, serious: 4, moderate: 1, minor: 0 })).toEqual({ level: 'bronze', next: { level: 'silver', issues: 4, impact: 'serious' } });
    expect(scoreFor({ critical: 1, serious: 0, moderate: 0, minor: 0 })).toEqual({ level: 'none', next: { level: 'bronze', issues: 1, impact: 'critical' } });
  });

  it('shows Gold with a clean website and explains the rule', () => {
    renderReport([page('/', 'succeeded', { violations: [], failedAreas: [] })]);
    const card = screen.getByRole('region', { name: /Accessibility score/ });
    expect(screen.getByTestId('score-level')).toHaveTextContent('Gold');
    expect(card).toHaveTextContent('No issues were found on the scanned pages. This is the highest level.');
    expect(card).toHaveTextContent('not an official W3C conformance claim');
  });

  it('says what it takes to reach the next level', () => {
    renderReport([home, about]);
    expect(screen.getByTestId('score-level')).toHaveTextContent('Not rated yet');
    expect(screen.getByRole('region', { name: /Accessibility score/ })).toHaveTextContent('Fix the 3 issues rated critical to reach Bronze.');
  });
});

describe('US-12 and US-15: all issues in one report, grouped by type', () => {
  it('lists every rule once under its type, with the elements across all pages', () => {
    const summary = summarizeReport(reportOf([home, about]));
    expect(summary.byArea.map((group) => [group.area, group.rules.map((r) => r.id), group.elements])).toEqual([
      ['altText', ['image-alt'], 3],
      ['contrast', ['color-contrast'], 1],
      ['headings', ['heading-order'], 1],
      ['other', ['aria-roledescription'], 1],
    ]);
    renderReport([home, about]);
    const types = screen.getByRole('region', { name: 'All issues by type' });
    expect(within(types).getByRole('heading', { name: /Images/ })).toHaveTextContent('3 elements');
    expect(within(types).getAllByText('image-alt help')).toHaveLength(1);
    expect(types).toHaveTextContent('3 elements on 2 pages');
  });

  it('says so when no issues were found instead of showing an empty list', () => {
    renderReport([page('/', 'succeeded', { violations: [], failedAreas: [] })]);
    expect(screen.getByRole('region', { name: 'All issues by type' })).toHaveTextContent('No issues were found on the scanned pages.');
  });
});

describe('US-13 and US-16 to US-19: each issue explained', () => {
  async function openRule(name) {
    const user = userEvent.setup();
    const types = screen.getByRole('region', { name: /All issues by type|كل المشكلات/ });
    const summary = within(types).getByText(name, { selector: '.issue-type-name' }).closest('summary');
    await user.click(summary);
    return summary.closest('details');
  }

  it('explains the issue simply, names who it affects, recommends a fix with code, and shows where it is', async () => {
    renderReport([home, about]);
    const rule = await openRule('image-alt help');
    expect(within(rule).getByTestId('rule-simple')).toHaveTextContent('A screen reader cannot tell what this image shows');
    expect(within(rule).getByTestId('rule-groups')).toHaveTextContent('Blind people using screen readers');
    expect(within(rule).getByTestId('rule-fix')).toHaveTextContent('Add an alt attribute that says what the image shows.');
    expect(rule).toHaveTextContent('<img src="team.jpg" alt="Our team at the Riyadh office">');
    // US-13: each affected element with its page and code.
    expect(rule).toHaveTextContent('img.logo');
    expect(rule).toHaveTextContent('/about.html');
    expect(rule).toHaveTextContent('<x class="img.team">');
  });

  it('names more than one group where an issue affects several', async () => {
    renderReport([home, about]);
    const rule = await openRule('color-contrast help');
    expect(within(rule).getByTestId('rule-groups')).toHaveTextContent('People with low vision');
    expect(within(rule).getByTestId('rule-groups')).toHaveTextContent('People with colour vision deficiency');
  });

  it('falls back to axe-core’s text for a rule without written guidance', async () => {
    renderReport([home, about]);
    const rule = await openRule('aria-roledescription help');
    expect(within(rule).getByTestId('rule-simple')).toHaveTextContent('aria-roledescription description from axe-core');
    expect(within(rule).getByTestId('rule-fix')).toHaveTextContent('aria-roledescription help');
    expect(rule).toHaveTextContent('No code example for this rule yet.');
  });

  it('is written in Arabic for the Arabic interface', async () => {
    renderReport([home, about], 'ar');
    const rule = await openRule('image-alt help');
    expect(within(rule).getByTestId('rule-simple')).toHaveTextContent('قارئ الشاشة لا يعرف ما تعرضه الصورة');
    expect(within(rule).getByTestId('rule-groups')).toHaveTextContent('المكفوفون مستخدمو قارئ الشاشة');
    expect(screen.getByTestId('score-level')).toHaveTextContent('لم يُصنَّف بعد');
  });

  it('has guidance with a code example for the common rules of every area', () => {
    for (const id of ['image-alt', 'color-contrast', 'label', 'button-name', 'tabindex', 'heading-order', 'link-name', 'html-has-lang']) {
      expect(hasGuidance(id)).toBe(true);
      const guide = guidanceFor({ id }, 'ar');
      expect(guide.example).not.toBeNull();
      expect(guide.simple).not.toBe('');
      expect(guide.fix).not.toBe('');
    }
  });
});

describe('US-22: checks that could not run', () => {
  it('names the area and the pages it is missing on', () => {
    renderReport([home, about]);
    expect(screen.getByTestId('failed-areas')).toHaveTextContent('Some checks could not run. Results are missing for: Colour contrast (1 page).');
    expect(screen.getByRole('region', { name: /Accessibility score/ })).toHaveTextContent('Pages or checks that could not run are not part of the score.');
  });

  it('shows no notice when every check ran', () => {
    renderReport([home]);
    expect(screen.queryByTestId('failed-areas')).not.toBeInTheDocument();
  });
});

describe('AI suggestions in the report', () => {
  const aiPage = page('/', 'succeeded', {
    issueCount: 2,
    worstImpact: 'critical',
    failedAreas: [],
    violations: [
      violation('image-alt', 'critical', 'altText', ['img.team', 'img.line'], {
        nodes: [
          { target: 'img.team', html: '<img class="team">', failureSummary: '', suggestion: { text: 'Team of five in the Riyadh office', basis: 'ai', attribute: 'alt', code: '<img alt="Team of five in the Riyadh office" class="team">' } },
          { target: 'img.line', html: '<img class="line">', failureSummary: '', suggestion: { text: null, basis: 'aiDecorative', attribute: 'alt', code: '<img alt="" class="line">' } },
        ],
      }),
    ],
  });

  it('says the text was written by AI and must be checked, and counts both as ready', async () => {
    const user = userEvent.setup();
    renderReport([aiPage]);
    expect(within(screen.getByRole('region', { name: 'Key checks' })).getByText('2 suggestions ready')).toBeInTheDocument();
    const row = screen.getByText('/', { selector: '.page-path' }).closest('details');
    await user.click(row.querySelector('summary'));
    expect(row).toHaveTextContent('Team of five in the Riyadh office');
    expect(row).toHaveTextContent('Written by AI (Claude) from the image itself. Check that it is accurate before you use it.');
    expect(row).toHaveTextContent('AI (Claude) found this image decorative, so it suggests an empty alt text.');
    expect(row).toHaveTextContent('<img alt="" class="line">');
  });
});

describe('AI link names in the report', () => {
  it('shows the links agent’s AI name with its code', async () => {
    const user = userEvent.setup();
    const linkPage = page('/', 'succeeded', {
      issueCount: 1,
      worstImpact: 'serious',
      failedAreas: [],
      violations: [
        violation('link-name', 'serious', 'links', ['a.ig'], {
          nodes: [{ target: 'a.ig', html: '<a class="ig">', failureSummary: '', suggestion: { text: 'Instagram page', basis: 'aiElement', kind: 'name', code: '<a aria-label="Instagram page" class="ig">' } }],
        }),
      ],
    });
    renderReport([linkPage]);
    const row = screen.getByText('/', { selector: '.page-path' }).closest('details');
    await user.click(row.querySelector('summary'));
    expect(row).toHaveTextContent('Suggested accessible name');
    expect(row).toHaveTextContent('Instagram page');
    expect(row).toHaveTextContent('Written by AI (Claude) from a screenshot of the element and the page around it.');
    expect(row).toHaveTextContent('<a aria-label="Instagram page" class="ig">');
  });
});

describe('AI on or off', () => {
  function renderWith(ai) {
    const pages = [page('/', 'succeeded', { violations: [], failedAreas: [] })];
    const scan = { ...scanState('completed', { pages, report: reportOf(pages) }), ai };
    render(
      <I18nContext.Provider value={makeI18n('en')}>
        <Report scan={scan} headingRef={{ current: null }} onNewScan={() => {}} onScanAgain={() => {}} />
      </I18nContext.Provider>,
    );
  }

  it('says AI is off and how to turn it on when no key was set', () => {
    renderWith({ enabled: false });
    expect(screen.getByTestId('ai-note')).toHaveTextContent('AI is off, so suggestions come from clues on the page.');
    expect(screen.getByTestId('ai-note')).toHaveTextContent('paste an Anthropic API key under the scan box');
    expect(screen.queryByTestId('ai-summary')).toBeNull();
  });

  it('says the person’s own key was used', () => {
    renderWith({ enabled: true, source: 'user', problem: null });
    expect(screen.getByTestId('ai-note')).toHaveTextContent('using your API key');
  });

  it('says when the key was rejected and AI was not used', () => {
    renderWith({ enabled: true, source: 'user', problem: 'key' });
    expect(screen.getByTestId('ai-note')).toHaveTextContent('Your API key was rejected, so AI was not used.');
  });

  it('says image suggestions come from AI when a key was set', () => {
    renderWith({ enabled: true });
    expect(screen.getByTestId('ai-note')).toHaveTextContent('AI agents (Claude) wrote the suggestions for images, labels and links');
  });

  it('treats an older scan without the flag as AI off', () => {
    renderWith(undefined);
    expect(screen.getByTestId('ai-note')).toHaveTextContent('AI is off');
  });

  const summary = {
    en: { summary: 'Most images have no text for screen readers.', priorities: ['Add alt text to images.', 'Label the search field.'] },
    ar: { summary: 'معظم الصور بلا نص لقارئ الشاشة.', priorities: ['أضف نصًا بديلًا للصور.'] },
  };

  it('shows the coordinator agent’s summary and what to fix first', () => {
    renderWith({ enabled: true, source: 'server', problem: null, summary });
    const panel = screen.getByTestId('ai-summary');
    expect(within(panel).getByRole('heading', { name: 'Summary' })).toBeInTheDocument();
    expect(panel).toHaveTextContent('Written by the AI coordinator agent (Claude)');
    expect(panel).toHaveTextContent('Most images have no text for screen readers.');
    expect(within(panel).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Add alt text to images.', 'Label the search field.']);
  });

  it('shows the summary in Arabic when the page is in Arabic', () => {
    const pages = [page('/', 'succeeded', { violations: [], failedAreas: [] })];
    const scan = { ...scanState('completed', { pages, report: reportOf(pages) }), ai: { enabled: true, summary } };
    render(
      <I18nContext.Provider value={makeI18n('ar')}>
        <Report scan={scan} headingRef={{ current: null }} onNewScan={() => {}} onScanAgain={() => {}} />
      </I18nContext.Provider>,
    );
    const panel = screen.getByTestId('ai-summary');
    expect(within(panel).getByRole('heading', { name: 'الملخص' })).toBeInTheDocument();
    expect(panel).toHaveTextContent('معظم الصور بلا نص لقارئ الشاشة.');
  });
});
