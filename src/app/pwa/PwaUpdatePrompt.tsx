import { useState, useSyncExternalStore } from 'react';
import { useI18n } from '../../shared/i18n/I18nProvider';
import { formatMessage } from '../../shared/i18n/messages';
import { pwaUpdates } from './pwa';

export function PwaUpdatePrompt() {
  const { language, t } = useI18n();
  const state = useSyncExternalStore(
    pwaUpdates.subscribe,
    pwaUpdates.getSnapshot,
  );
  const [buttonSize, setButtonSize] = useState<{
    minWidth: number;
    minHeight: number;
  }>();
  if (!state.visible) return null;
  return (
    <section
      className="pwa-update"
      data-pwa-ui
      role="status"
      aria-label={t('pwa.update')}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          pwaUpdates.dismiss();
        }
      }}
    >
      <span>
        {state.error ? formatMessage(language, state.error) : t('pwa.ready')}
      </span>
      <button
        className="pwa-update-apply primary"
        type="button"
        style={state.applying ? buttonSize : undefined}
        disabled={state.applying}
        onClick={(event) => {
          const { width, height } = event.currentTarget.getBoundingClientRect();
          setButtonSize({ minWidth: width, minHeight: height });
          void pwaUpdates.apply();
        }}
      >
        {state.applying ? t('pwa.applying') : t('pwa.apply')}
      </button>
      <button
        className="pwa-update-later"
        type="button"
        disabled={state.applying}
        aria-label={t('pwa.dismiss')}
        onClick={pwaUpdates.dismiss}
      >
        {t('pwa.later')}
      </button>
    </section>
  );
}
