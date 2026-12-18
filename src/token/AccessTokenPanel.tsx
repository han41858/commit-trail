import type { RefObject } from 'react';
import { PopupBackdrop } from '../shared/ui/PopupBackdrop';
import { useI18n } from '../shared/i18n/I18nProvider';
import { formatNumber } from '../shared/i18n/format';
import { formatMessage, type Message } from '../shared/i18n/messages';
import { TokenPermissions } from './TokenPermissions';

export function AccessTokenPanel({
  panelRef,
  repository,
  appliedToken,
  token,
  revision,
  storageError,
  onTokenChange,
  onApply,
  onRemove,
  onClose,
  onCreate,
}: {
  panelRef: RefObject<HTMLElement | null>;
  repository: string;
  appliedToken: string;
  token: string;
  revision: number;
  storageError: Message | null;
  onTokenChange: (token: string) => void;
  onApply: () => void;
  onRemove: () => void;
  onClose: () => void;
  onCreate: () => void;
}) {
  const { language, t } = useI18n();
  return (
    <PopupBackdrop
      className="auth-backdrop popup-backdrop-centered"
      onClose={onClose}
    >
      <section
        className="auth floating-panel"
        ref={panelRef}
        aria-label={t('token.title')}
      >
        <button
          className="close"
          aria-label={t('token.close')}
          onClick={onClose}
        >
          ×
        </button>
        <h2>{t('token.title')}</h2>
        <p>
          {t('token.requestLimit', {
            anonymous: formatNumber(language, 60),
            authenticated: formatNumber(language, 5000),
          })}
        </p>
        <TokenPermissions
          repo={repository}
          token={appliedToken}
          pending={token.trim() !== appliedToken}
          revision={revision}
        />
        <a
          className="create-token primary"
          aria-label={t('token.createFineGrained')}
          onClick={onCreate}
          href="https://github.com/settings/personal-access-tokens/new?name=Commit%20Trail&amp;contents=read&amp;pull_requests=read&amp;actions=read"
          target="_blank"
          rel="noreferrer"
        >
          {t('token.create')}
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M15 3h6v6M10 14 21 3M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5" />
          </svg>
        </a>
        <form
          className="token-form"
          onSubmit={(e) => {
            e.preventDefault();
            e.currentTarget.querySelector('input')?.blur();
            onApply();
          }}
        >
          <input
            aria-label={t('app.accessToken')}
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => onTokenChange(e.target.value)}
            placeholder={t('token.paste')}
          />
          <button className="primary" type="submit">
            {t('token.apply')}
          </button>
        </form>
        <small>{t('token.saved')}</small>
        {storageError && (
          <p role="alert">{formatMessage(language, storageError)}</p>
        )}
        <button className="remove-token" onClick={onRemove}>
          {t('token.remove')}
        </button>
      </section>
    </PopupBackdrop>
  );
}
