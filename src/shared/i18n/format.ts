import type { Language } from './language';

// Options can select just the date, just the time, or both.
export function formatDateTime(
  language: Language,
  value: Date | number,
  options?: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat(language, options).format(value);
}

export function formatClockTime(language: Language, value: Date | number) {
  return formatDateTime(language, value, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
}

export function formatNumber(
  language: Language,
  value: number,
  options?: Intl.NumberFormatOptions,
) {
  return new Intl.NumberFormat(language, options).format(value);
}
