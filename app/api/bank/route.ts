import { NextRequest, NextResponse } from "next/server";
import { admin, configured, session } from "../../../lib/supabase";
import { decrypt, encrypt, plaid, plaidConfigured } from "../../../lib/plaid";

type Connection = {
  item_id: string;
  encrypted_token: string;
  cursor: string | null;
  history_ready: boolean;
};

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

const json = NextResponse.json;

async function sync(db: ReturnType<typeof admin>, owner: string, item: Connection) {
  let cursor = item.cursor;
  let ready = item.history_ready;
  const changed = new Map<string, object>();
  const removed = new Set<string>();
  const access_token = decrypt(item.encrypted_token);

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

    const { data, error } = await db.rpc("apply_transaction_sync", {
      owner, item: item.item_id, old_cursor: item.cursor, new_cursor: cursor,
      ready, changed: [...changed.values()], removed: [...removed],
    });
    if (error || !data) throw new Error("Transaction sync conflicted");
    return;
  }
  throw new Error("Transaction sync exceeded page limit");
}

export async function POST(request: NextRequest) {
  if (!configured() || !plaidConfigured()) {
    return json({ error: "Bank linking is awaiting Sandbox setup." }, { status: 503 });
  }
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "Invalid request." }, { status: 400 });
  }
  const { data: { user } } = await (await session(true)).auth.getUser();
  if (!user) return json({ error: "Please sign in again." }, { status: 401 });

  try {
    const { operation, publicToken } = await request.json();
    const db = admin();
    const { data: item, error } = await db.from("bank_connections")
      .select("item_id,encrypted_token,cursor,history_ready").eq("user_id", user.id).maybeSingle();
    if (error) throw error;

    if (operation === "link" && !item) {
      const { link_token } = await plaid<{ link_token: string }>("/link/token/create", {
        client_name: "Daybook", user: { client_user_id: user.id }, products: ["transactions"],
        country_codes: ["US"], language: "en", transactions: { days_requested: 90 },
      });
      return json({ linkToken: link_token });
    }

    if (operation === "exchange" && !item && typeof publicToken === "string" && publicToken.length <= 512) {
      const linked = await plaid<{ access_token: string; item_id: string }>("/item/public_token/exchange", {
        public_token: publicToken,
      });
      const connection = {
        user_id: user.id, item_id: linked.item_id, encrypted_token: encrypt(linked.access_token),
        cursor: null, history_ready: false,
      };
      const { error: insertError } = await db.from("bank_connections").insert(connection);
      if (insertError) {
        await plaid("/item/remove", { access_token: linked.access_token });
        throw insertError;
      }
      return json({ connected: true });
    }

    if (operation === "sync" && item) {
      await sync(db, user.id, item);
      return json({ synced: true });
    }

    return json({ error: "This bank action is unavailable." }, { status: 409 });
  } catch {
    return json({ error: "The bank request failed. Please try again." }, { status: 502 });
  }
}
