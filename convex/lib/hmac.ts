/**
 * HMAC-SHA256 signing shared by both directions (Convex → n8n and n8n → Convex).
 * The signed text is `${timestamp}.${METHOD} ${path}.${body}`, so a signature
 * can't be replayed later, on another endpoint, or with a different body.
 */
export const MAX_AGE_SECONDS = 300;

const enc = new TextEncoder();

async function key(secret: string) {
  return await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export function signedText(timestamp: string, method: string, path: string, body: string) {
  return `${timestamp}.${method.toUpperCase()} ${path}.${body}`;
}

export async function sign(secret: string, text: string): Promise<string> {
  return hex(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(text)));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verify(
  secret: string,
  req: { timestamp: string | null; signature: string | null; method: string; path: string; body: string },
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!secret || !req.timestamp || !req.signature) return false;
  const ts = Number(req.timestamp);
  if (!Number.isInteger(ts) || Math.abs(nowSeconds - ts) > MAX_AGE_SECONDS) return false;
  const expected = await sign(secret, signedText(req.timestamp, req.method, req.path, req.body));
  return constantTimeEqual(expected, req.signature.toLowerCase());
}
