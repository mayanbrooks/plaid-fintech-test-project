import "server-only";
import type { Transaction } from "./calendar";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function plaidConfigured() {
  return Boolean(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET &&
    process.env.SUPABASE_SECRET_KEY && Buffer.from(process.env.PLAID_TOKEN_KEY ?? "", "base64").length === 32);
}

const credentialErrors = new Set(["INVALID_API_KEYS", "INVALID_CLIENT_ID", "INVALID_SECRET"]);

export class PlaidRequestError extends Error {
  constructor(readonly path: string, readonly status: number, readonly code: string) {
    super("Plaid request failed");
  }
}

export function bankErrorMessage(error: unknown) {
  if (!(error instanceof PlaidRequestError)) return "The bank request failed. Please try again.";
  console.error("Plaid Sandbox request failed", { endpoint: error.path, status: error.status, code: error.code });
  if (credentialErrors.has(error.code)) {
    return "Plaid rejected the API keys. Check that PLAID_CLIENT_ID and PLAID_SECRET are from the same Plaid Dashboard and that the secret is for Sandbox.";
  }
  if (error.code === "NETWORK_ERROR") return "Daybook could not reach Plaid Sandbox. Check your connection and try again.";
  return "Plaid Sandbox returned " + error.code + ".";
}

export async function plaid<T>(path: string, payload: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch("https://sandbox.plaid.com" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ ...payload, client_id: process.env.PLAID_CLIENT_ID, secret: process.env.PLAID_SECRET }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new PlaidRequestError(path, 0, "NETWORK_ERROR");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const code = body?.error_code;
    throw new PlaidRequestError(path, response.status,
      typeof code === "string" && /^[A-Z][A-Z_]{2,63}$/.test(code) ? code : "UNKNOWN_ERROR");
  }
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

export function sandboxConfigured() {
  return Boolean(process.env.PLAID_CLIENT_ID && process.env.PLAID_SECRET);
}

export async function createLinkToken(userId: string) {
  const result = await plaid<{ link_token: string }>("/link/token/create", {
    client_name: "Daybook", user: { client_user_id: userId }, products: ["transactions"],
    country_codes: ["US"], language: "en", transactions: { days_requested: 90 },
  });
  return result.link_token;
}

export function exchangeToken(publicToken: string) {
  return plaid<{ access_token: string; item_id: string }>("/item/public_token/exchange", {
    public_token: publicToken,
  });
}

type PlaidTransaction = {
  transaction_id: string;
  date: string;
  merchant_name: string | null;
  name: string;
  amount: number;
  iso_currency_code: string | null;
  pending: boolean;
  personal_finance_category?: { primary: string };
};

type SyncPage = {
  added: PlaidTransaction[];
  modified: PlaidTransaction[];
  removed: { transaction_id: string }[];
  has_more: boolean;
  next_cursor: string;
  transactions_update_status?: string;
};

export async function transactionUpdates(access_token: string, initialCursor: string | null, historyReady: boolean) {
  let cursor = initialCursor;
  let ready = historyReady;
  const changed = new Map<string, Transaction>();
  const removed = new Set<string>();

  for (let pageNumber = 0; pageNumber < 100; pageNumber++) {
    const page = await plaid<SyncPage>("/transactions/sync", {
      access_token, ...(cursor ? { cursor } : {}), count: 500,
    });
    for (const transaction of [...page.added, ...page.modified]) {
      const id = transaction.transaction_id;
      removed.delete(id);
      changed.set(id, {
        id, date: transaction.date, name: transaction.merchant_name || transaction.name,
        cents: Math.round(transaction.amount * 100),
        category: transaction.personal_finance_category?.primary ?? "UNCATEGORIZED",
        currency: transaction.iso_currency_code, pending: transaction.pending,
      });
    }
    for (const { transaction_id } of page.removed) {
      changed.delete(transaction_id);
      removed.add(transaction_id);
    }
    cursor = page.next_cursor;
    ready ||= page.transactions_update_status === "HISTORICAL_UPDATE_COMPLETE";
    if (page.has_more) continue;

    return { cursor, ready, changed: [...changed.values()], removed: [...removed] };
  }
  throw new Error("Transaction sync exceeded page limit");
}
