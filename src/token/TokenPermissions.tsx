import { useEffect, useState } from 'react';
import { useI18n } from '../shared/i18n/I18nProvider';
import { formatMessage } from '../shared/i18n/messages';
import {
  checkTokenAccess,
  tokenFeatures,
  uncheckedAccess,
  type AccessStatus,
} from './tokenAccess';
import {
  useRetryCountdown,
  retryLabel,
} from '../shared/refresh/useRetryCountdown';

const permissions = [...tokenFeatures].sort((a, b) =>
  a.permission.localeCompare(b.permission),
);

const labels = {
  unchecked: 'token.unchecked',
  available: 'token.available',
  denied: 'token.denied',
  invalid: 'token.invalid',
  limited: 'token.limited',
  unknown: 'token.unknown',
} as const satisfies Record<AccessStatus, string>;
const icons: Record<AccessStatus, string> = {
  unchecked: '—',
  available: '✅',
  denied: '🚫',
  invalid: '🚫',
  limited: '⏳',
  unknown: '❔',
};
export function TokenPermissions({
  repo,
  token,
  pending,
  revision,
}: {
  repo: string;
  token: string;
  pending: boolean;
  revision: number;
}) {
  const { language, t } = useI18n();
  const [report, setReport] = useState(uncheckedAccess),
    [busy, setBusy] = useState(false),
    [attempt, setAttempt] = useState(0);
  const retrySeconds = useRetryCountdown(report.retryAt || null);
  useEffect(() => {
    const controller = new AbortController();
    setReport(uncheckedAccess());
    if (!token || pending) {
      setBusy(false);
      return () => controller.abort();
    }
    setBusy(true);
    void checkTokenAccess(repo, token, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setReport(value);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setReport({
            ...uncheckedAccess(),
            message: { key: 'token.verifyFailed' },
          });
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [repo, token, pending, revision, attempt]);
  const message = pending
    ? t('token.applyPending')
    : !token
      ? t('token.applyToCheck')
      : !repo
        ? t('token.chooseRepository')
        : report.message && formatMessage(language, report.message);
  return (
    <section
      className="token-access"
      aria-label={t('token.permissionsLabel')}
      aria-busy={busy}
    >
      <div className="token-access-heading">
        <h3>{t('token.permissions')}</h3>
        <button
          type="button"
          disabled={!token || pending || busy || retrySeconds > 0}
          onClick={() => setAttempt((value) => value + 1)}
        >
          {retrySeconds
            ? retryLabel(retrySeconds, language)
            : t('token.recheck')}
        </button>
      </div>
      {message && (
        <p className="token-access-summary" role="status">
          {message}
        </p>
      )}
      <table
        className="token-permissions"
        aria-label={t('token.permissionAccess')}
      >
        <thead>
          <tr>
            <th scope="col">{t('token.permission')}</th>
            <th scope="col">{t('token.usedFor')}</th>
            <th scope="col">{t('token.check')}</th>
          </tr>
        </thead>
        <tbody>
          {permissions.map((feature) => {
            const check = report.checks[feature.key];
            return (
              <tr key={feature.key}>
                <th scope="row">
                  {feature.permission}
                  <small>{t('token.readOnly')}</small>
                </th>
                <td>{t(feature.description)}</td>
                <td>
                  {busy ? (
                    <span
                      className="loading-spinner"
                      role="status"
                      aria-label={t('token.checkingAccess')}
                    />
                  ) : (
                    <span
                      className={`permission-state permission-${check.status}`}
                      role="img"
                      aria-label={t(labels[check.status])}
                      title={
                        check.message
                          ? formatMessage(language, check.message)
                          : t(labels[check.status])
                      }
                    >
                      {icons[check.status]}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
