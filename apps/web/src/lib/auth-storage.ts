const TOKEN_STORAGE_KEY = 'job_tracker_access_token';
let inMemoryToken: string | null = null;

/**
 * Stores the short-lived JWT access token in memory + sessionStorage (never localStorage),
 * so credentials are cleared when the browser session closes. HttpOnly cookie storage +
 * refresh-token rotation remain a backend production requirement.
 */
export function getAccessToken(): string | null {
  if (inMemoryToken) {
    return inMemoryToken;
  }

  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const stored = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    inMemoryToken = stored;
    return stored;
  } catch {
    return null;
  }
}

export function setAccessToken(token: string): void {
  inMemoryToken = token;
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore sessionStorage errors in restricted browser contexts.
  }
}

export function clearAccessToken(): void {
  inMemoryToken = null;
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore sessionStorage errors.
  }
}
