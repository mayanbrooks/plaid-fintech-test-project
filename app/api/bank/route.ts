import { NextRequest, NextResponse } from "next/server";
import { admin, configured, session } from "../../../lib/supabase";
import { bankErrorMessage, createLinkToken, decrypt, encrypt, exchangeToken, plaid, plaidConfigured, transactionUpdates } from "../../../lib/plaid";

import { sandboxBank } from "./sandbox";

type Connection = {
  item_id: string;
  encrypted_token: string;
  cursor: string | null;
  history_ready: boolean;
};

const json = NextResponse.json;

async function sync(db: ReturnType<typeof admin>, owner: string, item: Connection) {
  const { cursor, ready, changed, removed } = await transactionUpdates(decrypt(item.encrypted_token), item.cursor, item.history_ready);
  const { data, error } = await db.rpc("apply_transaction_sync", {
    owner, item: item.item_id, old_cursor: item.cursor, new_cursor: cursor, ready, changed, removed,
  });
  if (error || !data) throw new Error("Transaction sync conflicted");
}

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return json({ error: "Invalid request." }, { status: 400 });
  }
  if (!configured()) return sandboxBank(request);
  if (!plaidConfigured()) {
    return json({ error: "Bank linking is awaiting Sandbox setup." }, { status: 503 });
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
      return json({ linkToken: await createLinkToken(user.id) });
    }

    if (operation === "exchange" && !item && typeof publicToken === "string" && publicToken.length <= 512) {
      const linked = await exchangeToken(publicToken);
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
  } catch (error) {
    return json({ error: bankErrorMessage(error) }, { status: 502 });
  }
}
