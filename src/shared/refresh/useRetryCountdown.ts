import { useEffect, useState } from 'react';
import { formatNumber } from '../i18n/format';
import type { Language } from '../i18n/language';
import { translate } from '../i18n/messages';

export function useRetryCountdown(retryAt: number | null) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const value = Math.max(
        0,
        Math.ceil(((retryAt || 0) - Date.now()) / 1000),
      );
      setSeconds(value);
      if (value) timer = setTimeout(tick, 1000);
    }
    tick();
    return () => clearTimeout(timer);
  }, [retryAt]);
  return seconds;
}
// Callers outside the translated screens still use English by default.
export function retryLabel(
  seconds: number,
  language: Language = 'en',
  unit: 'auto' | 'seconds' = 'auto',
) {
  if (!seconds) return translate(language, 'refresh.retry');
  if (unit === 'auto' && seconds >= 60)
    return translate(language, 'refresh.retryMinutes', {
      count: formatNumber(language, Math.ceil(seconds / 60)),
    });
  return translate(language, 'refresh.retrySeconds', {
    count: formatNumber(language, seconds),
  });
}
