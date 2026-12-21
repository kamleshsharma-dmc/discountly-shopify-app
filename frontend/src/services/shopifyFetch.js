// Embedded app: har backend call ke saath App Bridge ka session token bheja jata hai.
// Token ~1 minute mein expire hota hai, isliye kahin save nahi karte; App Bridge khud cache/renew karta hai.

export const AUTH_EXPIRED_EVENT = "discount-auth-expired";

const TOKEN_TIMEOUT_MS = 10000;

async function getSessionToken() {
  const openFromAdmin = "Open this app from your Shopify admin (Apps).";
  if (!window.shopify?.idToken) throw new Error(openFromAdmin);

  // Shopify admin ke bahar idToken() kabhi resolve nahi hota
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(openFromAdmin)), TOKEN_TIMEOUT_MS);
  });
  try {
    return await Promise.race([window.shopify.idToken(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function shopifyFetch(url, options = {}) {
  const send = async () => {
    const headers = new Headers(options.headers || {});
    headers.set("Authorization", `Bearer ${await getSessionToken()}`);
    return fetch(url, { ...options, headers });
  };

  let response = await send();
  // Token raaste mein expire ho gaya ho to naye token se ek baar phir
  if (response.status === 401) response = await send();
  if (response.status === 401) window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));

  return response;
}
