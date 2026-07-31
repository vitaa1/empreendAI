const TOKEN_KEY = 'empreendai:accessToken';
const USER_ID_KEY = 'empreendai:userId';

export function saveToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

// Separado de saveToken/getToken porque o dono da conversa (escopo do
// conversationId — ver conversation.ts) precisa sobreviver ao F5 mesmo
// quando o access token expira e é renovado por baixo pelo authFetch.
export function saveUserId(userId: string): void {
  localStorage.setItem(USER_ID_KEY, userId);
}

export function getUserId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(USER_ID_KEY);
}

export function clearUserId(): void {
  localStorage.removeItem(USER_ID_KEY);
}

export function getApiUrl(): string {
  const url = process.env.NEXT_PUBLIC_API_URL;
  if (!url) {
    throw new Error('NEXT_PUBLIC_API_URL não está configurada');
  }
  return url;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  business: { id: string; name: string };
}

export type LoginResult =
  | { ok: true; user: AuthUser }
  | { ok: false; error: 'invalid_credentials' | 'server_error' | 'network_error' };

// credentials:'include' é o que faz o navegador aceitar e guardar o
// Set-Cookie do refresh token httpOnly — sem isso, o cookie da resposta é
// simplesmente descartado por ser uma origem diferente (porta) da do
// frontend.
export async function login(email: string, password: string): Promise<LoginResult> {
  try {
    const response = await fetch(`${getApiUrl()}/api/v1/auth/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });

    if (!response.ok) {
      return {
        ok: false,
        error: response.status === 401 ? 'invalid_credentials' : 'server_error',
      };
    }

    const body = (await response.json()) as {
      accessToken: string;
      user: AuthUser;
    };
    saveToken(body.accessToken);
    saveUserId(body.user.id);
    return { ok: true, user: body.user };
  } catch {
    return { ok: false, error: 'network_error' };
  }
}

// Best-effort: a sessão local é limpa mesmo se a chamada ao servidor
// falhar (rede fora, backend indisponível) — o usuário não pode ficar
// preso "logado" no próprio navegador por causa de uma falha de rede.
export async function logout(): Promise<void> {
  const token = getToken();
  try {
    await fetch(`${getApiUrl()}/api/v1/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    // ignorado de propósito — ver comentário acima
  } finally {
    clearToken();
    clearUserId();
  }
}
