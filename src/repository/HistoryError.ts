import { formatMessage, type Message } from '../shared/i18n/messages';

export class HistoryError extends Error {
  constructor(readonly detail: Message) {
    super(formatMessage('en', detail));
  }
}
