import type { Message } from '../shared/i18n/messages';

export const TOKEN_STORAGE_KEY = 'commit-trail.github-token';

export function readStoredToken(): { token: string; error: Message | null } {
  try {
    return {
      token: localStorage.getItem(TOKEN_STORAGE_KEY) || '',
      error: null,
    };
  } catch {
    return {
      token: '',
      error: { key: 'token.storageUnavailable' },
    };
  }
}

export function saveStoredToken(token: string): Message | null {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
    return null;
  } catch {
    return {
      key: token ? 'token.storageSaveFailed' : 'token.storageRemoveFailed',
    };
  }
}
