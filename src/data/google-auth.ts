const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
const SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
];
const TOKEN_KEY = 'hqteca.token';
const LINKED_KEY = 'hqteca.drive-linked';
/** Renews a little early, so a request does not start with a token about to end. */
const EXPIRY_MARGIN_MS = 60_000;

interface TokenResponse {
  access_token?: string;
  expires_in?: string | number;
  scope?: string;
  error?: string;
}

interface TokenClient {
  requestAccessToken(): void;
}

interface GoogleOAuth {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    prompt: string;
    callback(response: TokenResponse): void;
    error_callback(error: { type?: string }): void;
  }): TokenClient;
  revoke(token: string, done: () => void): void;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth } };
  }
}

export type AuthStatus = 'unavailable' | 'disconnected' | 'expired' | 'connected';

/** The person has to tap a button to sign in again. */
export class AuthExpiredError extends Error {
  constructor() {
    super('A conexão com o Google Drive expirou.');
    this.name = 'AuthExpiredError';
  }
}

export class ConnectError extends Error {}

interface Token {
  value: string;
  expiresAt: number;
}

let token = readToken();
let expiryTimer = 0;
let script: Promise<GoogleOAuth> | undefined;
/** Set once the script is loaded, so the window can open in the same instant as the tap. */
let loaded: GoogleOAuth | undefined;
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

/** Loads the Google script ahead of the tap, because browsers block windows that open late. */
export function prepareSignIn(): Promise<GoogleOAuth> {
  script ??= new Promise<GoogleOAuth>((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = SCRIPT_URL;
    tag.async = true;
    tag.onload = () => {
      const oauth = window.google?.accounts?.oauth2;
      loaded = oauth;
      if (oauth) resolve(oauth);
      else reject(new Error('Google script without OAuth'));
    };
    tag.onerror = () => {
      tag.remove();
      reject(new Error('Google script did not load'));
    };
    document.head.append(tag);
  }).catch((error: unknown) => {
    script = undefined;
    throw error;
  });
  return script;
}

/** Opens the Google window. Must be called from a tap or click. */
export async function connect(): Promise<void> {
  if (!loaded) {
    try {
      await prepareSignIn();
    } catch {
      throw new ConnectError('O Google não respondeu. Confira a internet e tente de novo.');
    }
    // Too long after the tap, the browser would block the window.
    if (navigator.userActivation && !navigator.userActivation.isActive) {
      throw new ConnectError('O Google demorou para responder, mas já está pronto. Toque de novo para conectar.');
    }
  }
  const oauth = loaded!;
  const response = await new Promise<TokenResponse>((resolve, reject) => {
    oauth
      .initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES.join(' '),
        // Asks only what is missing, so that reconnecting takes as few taps as possible.
        prompt: '',
        callback: resolve,
        error_callback: (error) => {
          reject(
            new ConnectError(
              error.type === 'popup_failed_to_open'
                ? 'O navegador bloqueou a janela do Google. Clique no aviso de pop-up bloqueado, na barra de endereço, permita para este site e tente de novo.'
                : 'A janela do Google foi fechada antes do fim. Tente de novo.',
            ),
          );
        },
      })
      .requestAccessToken();
  });
  if (!response.access_token) {
    throw new ConnectError(`O Google recusou a conexão (${response.error ?? 'sem motivo informado'}).`);
  }
  const granted = (response.scope ?? '').split(' ');
  if (!SCOPES.every((scope) => granted.includes(scope))) {
    throw new ConnectError('Faltou uma permissão. Conecte de novo e deixe todas as opções marcadas na janela do Google.');
  }
  setLinked(true);
  setToken({
    value: response.access_token,
    expiresAt: Date.now() + Number(response.expires_in ?? 3600) * 1000 - EXPIRY_MARGIN_MS,
  });
}

/** Withdraws the permission given to the app and forgets the connection on this device. */
export function disconnect(): void {
  if (token) window.google?.accounts?.oauth2?.revoke(token.value, () => undefined);
  setLinked(false);
  setToken(undefined);
}
