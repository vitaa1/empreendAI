import { clearToken, getApiUrl, getToken, saveToken } from './auth';

// fetch autenticado que se renova sozinho: no 401, troca o refresh (no
// cookie httpOnly, nunca visível aqui) por um access novo e repete a
// requisição original UMA vez. Sem isso, todo access expirado (a cada
// 15min) forçaria login de novo, mesmo com uma sessão de 7 dias ainda
// válida no cookie.
export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const response = await fetchWithToken(input, init);
  if (response.status !== 401) return response;

  const refreshed = await tryRefresh();
  if (!refreshed) {
    clearToken();
    return response;
  }

  // Repetição única: se o access novo também levar 401, o problema não é
  // expiração — não insiste indefinidamente.
  return fetchWithToken(input, init);
}

function fetchWithToken(input: RequestInfo | URL, init: RequestInit): Promise<Response> {
  const token = getToken();
  return fetch(input, {
    ...init,
    headers: {
      ...init.headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
}

async function tryRefresh(): Promise<boolean> {
  try {
    const response = await fetch(`${getApiUrl()}/api/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!response.ok) return false;
    const { accessToken } = (await response.json()) as { accessToken: string };
    saveToken(accessToken);
    return true;
  } catch {
    return false;
  }
}
