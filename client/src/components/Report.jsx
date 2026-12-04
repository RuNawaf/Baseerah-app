import { useMemo, useRef } from 'react';
import { displayHost, displayPath, formatDuration, formatTime } from '../format.js';
import { useI18n } from '../i18n.js';
import { guidanceFor } from '../guidance.js';
import { CHECKS, IMPACTS, SCORE_LEVELS, summarizeReport } from '../reportData.js';
import { PageMap, PageMapLegend, PageTile, tileKind } from './PageMap.jsx';

const MAX_RULES = 5;

function Impact({ impact }) {
  const { impact: impactLabel } = useI18n();
  const level = 4 - IMPACTS.indexOf(impact);
  return (
    <span className="impact">
      <span className="impact-meter" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={n <= level ? `on sev-${impact}` : ''} />
        ))}
      </span>
      {impactLabel(impact)}
    </span>
  );
}

/** A 100% bar of the issues by severity, with the legend as a table that carries the figures. */
function SeverityBreakdown({ byImpact, total }) {
  const { t, impact: impactLabel } = useI18n();
  return (
    <>
      <div className="sev-bar" aria-hidden="true">
        {total > 0 ? (
          IMPACTS.filter((impact) => byImpact[impact] > 0).map((impact) => (
            <span key={impact} className={`sev-${impact}`} style={{ flexGrow: byImpact[impact] }} />
          ))
        ) : (
          <span className="sev-none" />
        )}
      </div>
      <table className="sev-table">
        <caption className="visually-hidden">{t('severityCaption')}</caption>
        <thead className="visually-hidden">
          <tr>
            <th scope="col">{t('severity')}</th>
            <th scope="col">{t('colIssues')}</th>
            <th scope="col">{t('share')}</th>
          </tr>
        </thead>
        <tbody>
          {IMPACTS.map((impact) => (
            <tr key={impact} className={byImpact[impact] === 0 ? 'is-zero' : ''}>
              <th scope="row">
                <span className={`swatch sev-${impact}`} aria-hidden="true" />
                {impactLabel(impact)}
              </th>
              <td className="num" data-testid={`sev-${impact}`}>
                {byImpact[impact]}
              </td>
              <td className="num share">{total ? `${Math.round((byImpact[impact] / total) * 100)}%` : '–'}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{t('total')}</th>
            <td className="num">{total}</td>
            <td className="num share">{total ? '100%' : '–'}</td>
          </tr>
        </tfoot>
      </table>
    </>
  );
}

const CHECK_TITLE = { altText: 'checkAltText', contrast: 'checkContrast', label: 'checkLabel' };

/** US-09: the measured colours of one low-contrast element. */
function ContrastDetails({ contrast }) {
  const { t } = useI18n();
  return (
    <div className="node-extra contrast-detail">
      <dl className="contrast-colors">
        <div>
          <dt>{t('contrastText')}</dt>
          <dd>
            <span className="color-chip" style={{ background: contrast.foreground }} aria-hidden="true" />
            <code dir="ltr">{contrast.foreground}</code>
          </dd>
        </div>
        <div>
          <dt>{t('contrastBackground')}</dt>
          <dd>
            <span className="color-chip" style={{ background: contrast.background }} aria-hidden="true" />
            <code dir="ltr">{contrast.background}</code>
          </dd>
        </div>
      </dl>
      <p className="contrast-ratio" data-testid="contrast-ratio">
        {contrast.ratio !== null && contrast.required !== null
          ? t('contrastRatio', { ratio: contrast.ratio, required: contrast.required })
          : t('contrastUnknown')}
        {contrast.fontSize && ` ${t('contrastFont', { size: contrast.fontSize, weight: contrast.fontWeight ?? '' })}`}
      </p>
    </div>
  );
}

/** US-08 and US-11: a suggested text and code for one element. The page itself is never changed. */
function Suggestion({ suggestion, category }) {
  const { t } = useI18n();
  const title = category === 'altText' ? t('suggestAlt') : suggestion.kind === 'name' ? t('suggestName') : t('suggestLabel');
  return (
    <div className="node-extra suggestion">
      <p className="suggestion-head">
        <strong>{title}</strong>{' '}
        {suggestion.text && (
          <bdi className="suggestion-text" data-testid="suggestion-text">
            {suggestion.text}
          </bdi>
        )}
      </p>
      <p className="suggestion-basis">
        {suggestion.text || suggestion.basis === 'aiDecorative' ? t(`basis_${suggestion.basis}`) : t('suggestNoText')}
      </p>
      {suggestion.code && (
        <>
          <p className="suggestion-code-label">{t('suggestCode')}</p>
          <pre className="node-html suggestion-code" dir="ltr">
            <code>{suggestion.code}</code>
          </pre>
        </>
      )}
    </div>
  );
}

function Violation({ violation }) {
  const { t, count } = useI18n();
  const hasSuggestions = violation.nodes.some((node) => node.suggestion);
  return (
    <li className="violation">
      <div className="violation-head">
        <h4 dir="ltr">{violation.help}</h4>
        <Impact impact={violation.impact} />
      </div>
      <p className="violation-meta">
        {t('elementsAffected', { elements: count(violation.nodeCount, 'element'), rule: '' })}
        <code>{violation.id}</code>
        {violation.wcag.length > 0 && t('wcagTags', { tags: violation.wcag.join(', ') })}.
      </p>
      <p dir="ltr">{violation.description}</p>
      <ul className="nodes">
        {violation.nodes.map((node, index) => (
          <li key={`${node.target}-${index}`}>
            <code className="node-target">{node.target}</code>
            <pre className="node-html">
              <code>{node.html}</code>
            </pre>
            {node.contrast && <ContrastDetails contrast={node.contrast} />}
            {node.suggestion && <Suggestion suggestion={node.suggestion} category={violation.category} />}
          </li>
        ))}
      </ul>
      {violation.nodeCount > violation.nodes.length && (
        <p className="violation-more">
          {t('showing', { shown: violation.nodes.length, total: violation.nodeCount })}
        </p>
      )}
      {hasSuggestions && <p className="suggestion-note">{t('suggestNote')}</p>}
      <a href={violation.helpUrl} target="_blank" rel="noopener noreferrer">
        {t('howToFix')}
        <span className="visually-hidden"> {t('newTab')}</span>
      </a>
    </li>
  );
}

function Medal({ level }) {
  const fill = { gold: '#B8860B', silver: '#6E7681', bronze: '#9A5B2E', none: '#C9C5BC' }[level];
  return (
    <svg className="medal" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
      <path d="M20 4h10l4 18h-10z M44 4H34l-4 18h10z" fill={level === 'none' ? '#E4E2DC' : '#012866'} />
      <circle cx="32" cy="40" r="20" fill={fill} />
      <circle cx="32" cy="40" r="13" fill="none" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="2" />
    </svg>
  );
}

/** US-14: the website's score, why it got it, and what it takes to reach the next level. */
function ScoreCard({ score, partial }) {
  const { t, count, impact } = useI18n();
  const reached = SCORE_LEVELS.indexOf(score.level);
  let next = t('scoreTop');
  if (score.next) {
    next = score.next.impact
      ? t('scoreNextImpact', {
          issues: count(score.next.issues, 'issue'),
          impact: impact(score.next.impact).toLowerCase(),
          level: t(`score_${score.next.level}`),
        })
      : t('scoreNextAll', { issues: count(score.next.issues, 'issue'), level: t(`score_${score.next.level}`) });
  }
  return (
    <section className={`panel score score-${score.level}`} aria-labelledby="score-title">
      <Medal level={score.level} />
      <div className="score-text">
        <h2 id="score-title">
          <span className="score-label">{t('scoreTitle')}</span>{' '}
          <span className="score-level" data-testid="score-level">
            {t(`score_${score.level}`)}
          </span>
        </h2>
        <p>
          {t(`scoreReason_${score.level}`)} {next}
        </p>
        <p className="score-note">
          {t('scoreNote')}
          {partial && ` ${t('scorePartial')}`}
        </p>
      </div>
      <ol className="score-ladder" aria-label={t('scoreLadder')}>
        {SCORE_LEVELS.map((level, index) => (
          <li key={level} className={`step step-${level}${index <= reached ? ' is-reached' : ''}`} aria-current={level === score.level ? 'true' : undefined}>
            <span className="step-dot" aria-hidden="true" />
            {t(`score_${level}`)}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** US-13 and US-16 to US-19: one issue type, explained simply, with who it affects, the fix, an example and where it is. */
function IssueType({ rule }) {
  const { t, count, lang } = useI18n();
  const guide = guidanceFor(rule, lang);
  return (
    <li className="issue-type">
      <details>
        <summary>
          <span className="issue-type-name" dir="ltr">
            {rule.help}
          </span>
          <Impact impact={rule.impact} />
          <span className="issue-type-meta">
            {t('typeMeta', { elements: count(rule.elements, 'element'), pages: count(rule.pages, 'page') })}
          </span>
        </summary>
        <div className="issue-type-body">
          <div>
            <h4>{t('ruleWhat')}</h4>
            <p data-testid="rule-simple">{guide.simple}</p>
          </div>
          <div>
            <h4>{t('ruleWho')}</h4>
            <ul className="group-list" data-testid="rule-groups">
              {guide.groups.map((group) => (
                <li key={group}>{t(`group_${group}`)}</li>
              ))}
            </ul>
          </div>
          <div>
            <h4>{t('ruleFix')}</h4>
            <p data-testid="rule-fix">{guide.fix}</p>
          </div>
          <div>
            <h4>{t('ruleExample')}</h4>
            {guide.example ? (
              <div className="example" dir="ltr">
                <p className="example-label">{t('exampleBefore')}</p>
                <pre className="node-html example-bad">
                  <code>{guide.example.bad}</code>
                </pre>
                <p className="example-label">{t('exampleAfter')}</p>
                <pre className="node-html example-good">
                  <code>{guide.example.good}</code>
                </pre>
              </div>
            ) : (
              <p>{t('exampleNone')}</p>
            )}
          </div>
          <div className="issue-type-where">
            <h4>{t('ruleWhere')}</h4>
            <ul className="nodes">
              {rule.occurrences.map((occurrence, index) => (
                <li key={`${occurrence.url}-${occurrence.target}-${index}`}>
                  <span className="occurrence-page">{displayPath(occurrence.url)}</span>{' '}
                  <code className="node-target">{occurrence.target}</code>
                  <pre className="node-html">
                    <code>{occurrence.html}</code>
                  </pre>
                </li>
              ))}
            </ul>
            {rule.elements > rule.occurrences.length && (
              <p className="violation-more">{t('ruleMoreWhere', { shown: rule.occurrences.length, total: rule.elements })}</p>
            )}
            <a href={rule.helpUrl} target="_blank" rel="noopener noreferrer">
              {t('howToFix')}
              <span className="visually-hidden"> {t('newTab')}</span>
            </a>
          </div>
        </div>
      </details>
    </li>
  );
}

/** US-12 and US-15: every issue on the website in one place, grouped by the area of the agent that found it. */
function IssueTypes({ byArea }) {
  const { t, count } = useI18n();
  return (
    <section className="panel types" aria-labelledby="types-title">
      <header className="panel-head">
        <h2 id="types-title">{t('typesTitle')}</h2>
        <p className="meta">{t('typesHint')}</p>
      </header>
      {byArea.length === 0 ? (
        <p className="empty-line">{t('typesNone')}</p>
      ) : (
        byArea.map((group) => (
          <section key={group.area} className="type-group" aria-labelledby={`area-${group.area}`}>
            <h3 id={`area-${group.area}`}>
              {t(`area_${group.area}`)} <span className="type-count">{count(group.elements, 'element')}</span>
            </h3>
            <ul className="issue-types">
              {group.rules.map((rule) => (
                <IssueType key={rule.id} rule={rule} />
              ))}
            </ul>
          </section>
        ))
      )}
    </section>
  );
}

/** The coordinator agent's summary: what the AI found across every agent's findings, and what to fix first. */
function AiSummary({ summary }) {
  const { t, lang } = useI18n();
  const text = summary?.[lang] ?? summary?.en;
  if (!text?.summary) return null;
  return (
    <section className="panel ai-summary" aria-labelledby="ai-summary-title" data-testid="ai-summary">
      <header className="panel-head">
        <h2 id="ai-summary-title">{t('aiSummaryTitle')}</h2>
        <p className="meta">{t('aiSummaryHint')}</p>
      </header>
      <p className="ai-summary-text">{text.summary}</p>
      {text.priorities.length > 0 && (
        <>
          <h3 className="ai-summary-sub">{t('aiSummaryFirst')}</h3>
          <ol className="ai-priorities">
            {text.priorities.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

/** US-07, US-09 and US-10 at a glance: how many elements fail each check across the website. */
function KeyChecks({ checks, ai }) {
  const { t, count } = useI18n();
  return (
    <section className="panel checks" aria-labelledby="checks-title">
      <header className="panel-head">
        <h2 id="checks-title">{t('checksTitle')}</h2>
        <p className="meta">{t('checksHint')}</p>
      </header>
      <ul className="check-list">
        {CHECKS.map((check) => {
          const { elements, suggestions, lowestRatio } = checks[check];
          let detail = t('checkNone');
          if (elements > 0) {
            detail =
              check === 'contrast'
                ? lowestRatio !== null
                  ? t('checkLowest', { ratio: lowestRatio })
                  : ''
                : t('checkSuggestions', { suggestions: count(suggestions, 'suggestion') });
          }
          return (
            <li key={check} className={`check${elements === 0 ? ' is-zero' : ''}`}>
              <span className="check-name">{t(CHECK_TITLE[check])}</span>
              <span className="check-figure num" data-testid={`check-${check}`}>
                {elements}
              </span>
              <span className="check-detail">{detail}</span>
            </li>
          );
        })}
      </ul>
      <p className="ai-note" data-testid="ai-note">
        {ai?.problem === 'key' ? t('aiKeyRejected') : ai?.enabled ? t(ai.source === 'user' ? 'aiOnUser' : 'aiOn') : t('aiOff')}
      </p>
    </section>
  );
}

function SeverityCells({ counts }) {
  const { impact: impactLabel } = useI18n();
  return IMPACTS.map((impact) => (
    <span key={impact} className={`cell num${counts && counts[impact] === 0 ? ' is-zero' : ''}`}>
      {counts ? counts[impact] : '–'}
      <span className="visually-hidden"> {impactLabel(impact)}</span>
    </span>
  ));
}

function severityText(counts, { t, impact: impactLabel, lang }) {
  const parts = IMPACTS.filter((impact) => counts[impact] > 0).map((impact) => `${counts[impact]} ${impactLabel(impact)}`);
  return parts.length ? parts.join(lang === 'ar' ? '، ' : ', ') : t('noIssues');
}

export function Report({ scan, headingRef, onNewScan, onScanAgain }) {
  const i18n = useI18n();
  const { t, count, impact: impactLabel, lang } = i18n;
  const { report } = scan;
  const summary = useMemo(() => summarizeReport(report), [report]);
  const rowRefs = useRef(new Map());
  const host = displayHost(report.url);
  const { topRule, counts } = summary;

  function showPage(page) {
    const row = rowRefs.current.get(page.url);
    if (!row) return;
    if (row.tagName === 'DETAILS') row.open = true;
    row.scrollIntoView?.({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    row.querySelector('summary, .row-main')?.focus();
  }

  return (
    <article className="report" aria-labelledby="report-title">
      <div className="title-row">
        <div>
          <h1 id="report-title" ref={headingRef} tabIndex={-1}>
            <span className="visually-hidden">{t('reportFor')}</span> <span dir="ltr">{host}</span>
          </h1>
          <p className="sub">
            <a href={report.url} target="_blank" rel="noopener noreferrer" className="url">
              {report.url}
            </a>
            <span className="stamp">
              {t('started', {
                start: formatTime(report.startedAt, lang),
                end: formatTime(report.finishedAt, lang),
                duration: formatDuration(report.startedAt, report.finishedAt, lang),
              })}
            </span>
          </p>
        </div>
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={onNewScan}>
            {t('scanAnother')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onScanAgain(report.url)}>
            {t('scanAgain')}
          </button>
        </div>
      </div>

      <p className="finding">
        {topRule ? (
          <>
            <strong>{t('fixFirst')}</strong> <bdi>{topRule.help}</bdi>
            {t('fixFirstText', {
              impact: impactLabel(topRule.impact),
              elements: count(topRule.elements, 'element'),
              pages: count(topRule.pages, 'page'),
            }).replace('{rule}', '')}
          </>
        ) : (
          <>{t('noIssuesFinding', { pages: count(counts.scanned, 'scannedPage') })}</>
        )}
      </p>

      {report.limitsReached.map((limit) => (
        <p key={limit.type} className="notice-warning">
          <strong>{t('partial')}</strong> {i18n.limit(limit, scan.limits)}
        </p>
      ))}

      {summary.failedAreas.length > 0 && (
        <p className="notice-warning" data-testid="failed-areas">
          <strong>{t('failedAreasTitle')}</strong>{' '}
          {t('failedAreasText', {
            areas: summary.failedAreas
              .map(({ area, pages }) => t('failedAreaItem', { area: t(`area_${area}`), pages: count(pages, 'page') }))
              .join(lang === 'ar' ? '، ' : ', '),
          })}
        </p>
      )}

      <ScoreCard score={summary.score} partial={counts.failed > 0 || summary.failedAreas.length > 0} />

      <div className="grid overview">
        <section className="panel" aria-labelledby="issues-title">
          <header className="panel-head">
            <h2 id="issues-title">{t('issuesTitle')}</h2>
            <p className="meta">{t('affected')}</p>
          </header>
          <p className="answer">
            <span className="answer-figure num" data-testid="total-issues">
              {summary.issues}
            </span>{' '}
            <span className="answer-unit">{i18n.unit(summary.issues, 'issue')}</span>
          </p>
          <p className="answer-sub">
            {t('onPages', { n: summary.pagesWithIssues, pages: count(counts.scanned, 'scannedPage') })}
          </p>
          <SeverityBreakdown byImpact={summary.byImpact} total={summary.issues} />
        </section>

        <section className="panel" aria-labelledby="rules-title">
          <header className="panel-head">
            <h2 id="rules-title">{t('rulesTitle')}</h2>
            <p className="meta">{count(summary.rules.length, 'rule')}</p>
          </header>
          {summary.rules.length === 0 ? (
            <p className="empty-line">{t('noRules')}</p>
          ) : (
            <ol className="rule-list">
              {summary.rules.slice(0, MAX_RULES).map((rule, index) => (
                <li key={rule.id}>
                  <div className="rule-line">
                    <span className="rule-name" dir="ltr">
                      {rule.help}
                    </span>
                    <span className="num rule-value">{rule.elements}</span>
                  </div>
                  <div className="rule-bar" aria-hidden="true">
                    <span
                      className={index === 0 ? 'lead' : ''}
                      style={{ width: `${Math.max(4, (rule.elements / summary.rules[0].elements) * 88)}%` }}
                    />
                  </div>
                  <p className="rule-meta">
                    {t('ruleMeta', { impact: impactLabel(rule.impact), pages: count(rule.pages, 'page') })}
                  </p>
                </li>
              ))}
            </ol>
          )}
          {summary.rules.length > MAX_RULES && (
            <p className="rule-more">{t('moreRules', { n: summary.rules.length - MAX_RULES })}</p>
          )}
        </section>

        <section className="panel" aria-labelledby="map-title">
          <header className="panel-head">
            <h2 id="map-title">{t('pagesTitle')}</h2>
            <p className="meta">{t('selectPage')}</p>
          </header>
          <PageMap pages={report.pages} label={t('pagesOnSite')} onSelect={showPage} />
          <PageMapLegend pages={report.pages} />
          <dl className="kv tally">
            <div>
              <dt>{t('tallyFound')}</dt>
              <dd className="num" data-testid="total-discovered">
                {counts.found}
              </dd>
            </div>
            <div>
              <dt>{t('tallyScanned')}</dt>
              <dd className="num" data-testid="total-succeeded">
                {counts.scanned}
              </dd>
            </div>
            <div>
              <dt>{t('tallyFailed')}</dt>
              <dd className="num" data-testid="total-failed">
                {counts.failed}
              </dd>
            </div>
            <div>
              <dt>{t('tallySkipped')}</dt>
              <dd className="num" data-testid="total-skipped">
                {counts.skipped}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <AiSummary summary={scan.ai?.summary} />

      <KeyChecks checks={summary.checks} ai={scan.ai} />

      <IssueTypes byArea={summary.byArea} />

      <section className="panel pages" aria-labelledby="pages-title">
        <header className="panel-head">
          <h2 id="pages-title">{t('byPage')}</h2>
          <p className="meta">{t('byPageHint')}</p>
        </header>

        <div className="page-grid page-grid-head" aria-hidden="true">
          <span className="cell-page">{t('colPage')}</span>
          {IMPACTS.map((impact) => (
            <span key={impact} className="cell num">
              {impactLabel(impact)}
            </span>
          ))}
          <span className="cell num">{t('colIssues')}</span>
        </div>

        <ul className="page-rows">
          {summary.pages.map((page) => (
            <li key={page.url}>
              <details ref={(node) => (node ? rowRefs.current.set(page.url, node) : rowRefs.current.delete(page.url))}>
                <summary className="page-grid">
                  <span className="cell-page">
                    <PageTile kind={tileKind(page)} small />
                    <span className="page-lines">
                      <span className="page-path">{displayPath(page.url)}</span>
                      <span className="sev-inline" aria-hidden="true">
                        {severityText(page.counts, i18n)}
                      </span>
                    </span>
                  </span>
                  <SeverityCells counts={page.counts} />
                  <span className={`cell num total${page.issueCount === 0 ? ' is-clean' : ''}`}>
                    {page.issueCount === 0 ? t('none') : page.issueCount}
                    <span className="visually-hidden"> {t('colIssues')}</span>
                  </span>
                </summary>
                <div className="page-body">
                  <p className="page-link">
                    <a href={page.finalUrl} target="_blank" rel="noopener noreferrer">
                      {t('open', { path: displayPath(page.url) })}
                      <span className="visually-hidden"> {t('newTab')}</span>
                    </a>
                  </p>
                  {page.failedAreas?.length > 0 && (
                    <p className="notice-warning">
                      {t('pageFailedAreas', { areas: page.failedAreas.map((area) => t(`area_${area}`)).join(lang === 'ar' ? '، ' : ', ') })}
                    </p>
                  )}
                  {page.violations.length === 0 ? (
                    <p>{t('pageClean')}</p>
                  ) : (
                    <ul className="violations">
                      {page.violations.map((violation) => (
                        <Violation key={violation.id} violation={violation} />
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            </li>
          ))}

          {[...summary.failed, ...summary.skipped].map((page) => (
            <li key={page.url}>
              <div
                className={`page-grid row-${page.status}`}
                ref={(node) => (node ? rowRefs.current.set(page.url, node) : rowRefs.current.delete(page.url))}
              >
                <span className="cell-page row-main" tabIndex={-1}>
                  <PageTile kind={tileKind(page)} small text={page.status === 'failed' ? '!' : '–'} />
                  <span>
                    <span className="page-path">{displayPath(page.url)}</span>
                    <span className="row-reason">
                      {page.status === 'failed'
                        ? `${t('couldNotScan')} ${i18n.error(page.error)}`
                        : `${t('skippedRow')} ${i18n.note(page.note)}`}
                    </span>
                  </span>
                </span>
                <SeverityCells counts={null} />
                <span className="cell num">–</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}