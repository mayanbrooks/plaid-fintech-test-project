import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function plaidConfigured() {
  return Boolean(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET &&
    process.env.SUPABASE_SECRET_KEY && Buffer.from(process.env.PLAID_TOKEN_KEY ?? "", "base64").length === 32);
}

export async function plaid<T>(path: string, payload: object): Promise<T> {
  const response = await fetch("https://sandbox.plaid.com" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({ ...payload, client_id: process.env.PLAID_CLIENT_ID, secret: process.env.PLAID_SECRET }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Plaid request failed");
  return response.json();
}

function key() {
  return Buffer.from(process.env.PLAID_TOKEN_KEY!, "base64");
}

export function encrypt(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const value = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), value]).toString("base64");
}

export function decrypt(value: string) {
  const bytes = Buffer.from(value, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
}
