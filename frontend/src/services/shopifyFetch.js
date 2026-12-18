// Private app: login ke baad mila token har backend call ke saath bheja jata hai.
// (Naam shopifyFetch purani files ke imports ke liye hi rakha hai.)

const TOKEN_KEY = "discount_admin_token";
export const AUTH_EXPIRED_EVENT = "discount-auth-expired";

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // localStorage band ho to kuch nahi kar sakte
  }
}

export async function shopifyFetch(url, options = {}) {
  // eslint-disable-next-line no-unused-vars
  const { credentials, ...rest } = options;
  const headers = new Headers(rest.headers || {});
  const token = getAuthToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(url, { ...rest, headers });

  // Token expire / invalid: login screen par bhejo
  if (response.status === 401 && token) {
    setAuthToken("");
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }

  return response;
}
