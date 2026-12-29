const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
const SIGN_IN_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
];
const TOKEN_KEY = 'hqteca.token';
const LINKED_KEY = 'hqteca.drive-linked';
const PENDING_KEY = 'hqteca.sign-in';
/** Renews a little early, so a request does not start with a token about to end. */
const EXPIRY_MARGIN_MS = 60_000;

export type AuthStatus = 'unavailable' | 'disconnected' | 'expired' | 'connected';

/** The person has to tap a button to sign in again. */
export class AuthExpiredError extends Error {
  constructor() {
    super('A conexão com o Google Drive expirou.');
    this.name = 'AuthExpiredError';
  }
}

interface Token {
  value: string;
  expiresAt: number;
}

let token = readToken();
let expiryTimer = 0;
const listeners = new Set<() => void>();

/** Session storage only: the token survives a reload and is gone when the tab closes. */
function readToken(): Token | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null') as Token | null;
    return saved && saved.expiresAt > Date.now() ? saved : undefined;
  } catch {
    return undefined;
  }
}

function setToken(next: Token | undefined): void {
  token = next;
  try {
    if (next) sessionStorage.setItem(TOKEN_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // The token stays in memory only.
  }
  scheduleExpiry();
  listeners.forEach((listener) => listener());
}

function scheduleExpiry(): void {
  clearTimeout(expiryTimer);
  if (token) {
    expiryTimer = window.setTimeout(() => setToken(undefined), Math.max(token.expiresAt - Date.now(), 0));
  }
}
scheduleExpiry();

function isLinked(): boolean {
  try {
    return localStorage.getItem(LINKED_KEY) === 'yes';
  } catch {
    return false;
  }
}

function setLinked(linked: boolean): void {
  try {
    if (linked) localStorage.setItem(LINKED_KEY, 'yes');
    else localStorage.removeItem(LINKED_KEY);
  } catch {
    // Without storage the app asks to connect again, instead of to reconnect.
  }
}

export function authStatus(): AuthStatus {
  if (!CLIENT_ID) return 'unavailable';
  if (token && token.expiresAt > Date.now()) return 'connected';
  return isLinked() ? 'expired' : 'disconnected';
}

/** Calls the listener whenever the connection changes. Returns the function that stops it. */
export function onAuthChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function accessToken(): string {
  if (!token || token.expiresAt <= Date.now()) throw new AuthExpiredError();
  return token.value;
}

/** Called when Google refuses the token before its time. */
export function dropToken(): void {
  if (token) setToken(undefined);
}

/** What the app was doing when it left for the Google page. */
interface PendingSignIn {
  state: string;
  hash: string;
}

/**
 * Goes to the Google page in this same tab, so that no window can be blocked. Google comes back to
 * the app, where finishSignIn takes over.
 */
export function connect(): void {
  const pending: PendingSignIn = { state: crypto.randomUUID(), hash: location.hash };
  sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    // Must be identical to the address registered at Google, which has no final slash.
    redirect_uri: location.origin,
    response_type: 'token',
    scope: SCOPES.join(' '),
    state: pending.state,
  });
  location.assign(`${SIGN_IN_URL}?${params}`);
}

export type SignInResult = { connected: true } | { connected: false; problem: string };

/**
 * Reads the answer of Google from the address and cleans it at once, so the token does not stay in
 * the history. Must run before any screen reads the address. Returns undefined on a normal opening.
 */
export function finishSignIn(): SignInResult | undefined {
  const answer = new URLSearchParams(location.hash.slice(1));
  if (!answer.has('state') || !(answer.has('access_token') || answer.has('error'))) return undefined;

  let pending: PendingSignIn | null = null;
  try {
    pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as PendingSignIn | null;
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // Treated below as an answer that was not asked for.
  }
  history.replaceState(null, '', location.pathname + (pending?.hash ?? ''));

  const fail = (problem: string): SignInResult => ({ connected: false, problem });
  if (!pending || pending.state !== answer.get('state')) {
    return fail('A conexão com o Google não foi concluída. Tente de novo.');
  }
  const value = answer.get('access_token');
  if (!value) {
    return answer.get('error') === 'access_denied'
      ? fail('A conexão foi cancelada na página do Google.')
      : fail(`O Google recusou a conexão (${answer.get('error')}).`);
  }
  const granted = answer.get('scope')?.split(' ');
  if (granted && !SCOPES.every((scope) => granted.includes(scope))) {
    return fail('Faltou uma permissão. Conecte de novo e deixe todas as opções marcadas na página do Google.');
  }
  setLinked(true);
  setToken({
    value,
    expiresAt: Date.now() + (Number(answer.get('expires_in')) || 3600) * 1000 - EXPIRY_MARGIN_MS,
  });
  return { connected: true };
}

/** Withdraws the permission given to the app and forgets the connection on this device. */
export function disconnect(): void {
  if (token) {
    // The answer cannot be read from another site, but the request arrives.
    void fetch(REVOKE_URL, {
      method: 'POST',
      mode: 'no-cors',
      body: new URLSearchParams({ token: token.value }),
    }).catch(() => undefined);
  }
  setLinked(false);
  setToken(undefined);
}
