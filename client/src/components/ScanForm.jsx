import { useI18n } from '../i18n.js';

export function ScanForm({ value, onChange, onSubmit, aiKey = '', onAiKeyChange, error, busy, phase, inputRef }) {
  const { t, error: errorText } = useI18n();
  // A rejected key is shown next to the key field, not the URL field.
  const keyError = error?.code === 'INVALID_AI_KEY' ? error : null;
  const urlError = keyError ? null : error;
  const describedBy = ['url-hint', urlError ? 'url-error' : null].filter(Boolean).join(' ');

  return (
    <form
      className="scan-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onSubmit();
      }}
    >
      <label htmlFor="url" className="field-label">
        {t('urlLabel')}
      </label>
      <div className={`command${urlError ? ' has-error' : ''}`}>
        <input
          ref={inputRef}
          id="url"
          name="url"
          type="text"
          dir="ltr"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck="false"
          placeholder="https://www.ksu.edu.sa"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={urlError ? 'true' : 'false'}
          aria-describedby={describedBy}
          readOnly={busy}
        />
        <button type="submit" className="command-button" disabled={busy}>
          {phase === 'starting' ? t('checkingButton') : phase === 'scanning' ? t('scanningButton') : t('scanButton')}
        </button>
      </div>
      <p id="url-hint" className="field-hint">
        {t('urlHint')}
      </p>
      {urlError && (
        <p id="url-error" className="field-error" role="alert">
          <ErrorIcon />
          {errorText(urlError)}
        </p>
      )}
      {onAiKeyChange && (
        <details className="ai-key" open={Boolean(keyError) || undefined}>
          <summary>{t('aiKeySummary')}</summary>
          <label htmlFor="ai-key" className="field-label">
            {t('aiKeyLabel')}
          </label>
          <input
            id="ai-key"
            name="ai-key"
            className="ai-key-input"
            type="password"
            dir="ltr"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck="false"
            placeholder="sk-ant-…"
            value={aiKey}
            onChange={(event) => onAiKeyChange(event.target.value)}
            aria-invalid={keyError ? 'true' : 'false'}
            aria-describedby={['ai-key-hint', keyError ? 'ai-key-error' : null].filter(Boolean).join(' ')}
            readOnly={busy}
          />
          <p id="ai-key-hint" className="field-hint">
            {t('aiKeyHint')}{' '}
            <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">
              console.anthropic.com
            </a>
          </p>
          {keyError && (
            <p id="ai-key-error" className="field-error" role="alert">
              <ErrorIcon />
              {errorText(keyError)}
            </p>
          )}
        </details>
      )}
    </form>
  );
}
function ErrorIcon() {
  return (
    <svg className="field-error-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M8 1.5 15 14H1z" />
      <path d="M8 6v3.6M8 11.4v.1" className="stroke" />
    </svg>
  );
}
