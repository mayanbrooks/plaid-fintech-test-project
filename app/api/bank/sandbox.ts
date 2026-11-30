import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { bankErrorMessage, createLinkToken, exchangeToken, sandboxConfigured, transactionUpdates } from "../../../lib/plaid";
import { createSandbox, getSandbox, sandboxCookie, sandboxLifetime } from "../../../lib/sandbox";

const json = NextResponse.json;

export async function sandboxBank(request: NextRequest) {
  if (!sandboxConfigured()) return json({ error: "Add your Plaid Sandbox API keys first." }, { status: 503 });

  try {
    const { operation, publicToken } = await request.json();
    const id = request.cookies.get(sandboxCookie)?.value;
    const session = getSandbox(id);
    if (operation === "link" && !session?.accessToken) {
      const sessionId = session ? id! : randomUUID();
      const response = json({ linkToken: await createLinkToken(sessionId) });
      if (!session) {
        createSandbox(sessionId);
        response.cookies.set(sandboxCookie, sessionId, {
          httpOnly: true, secure: request.nextUrl.protocol === "https:",
          sameSite: "lax", path: "/", maxAge: sandboxLifetime,
        });
      }
      return response;
    }
    if (!session) return json({ error: "Sandbox session expired. Reload and connect again." }, { status: 409 });
    if (session.busy) return json({ error: "A bank request is already running." }, { status: 409 });

    session.busy = true;
    try {
      if (operation === "exchange" && !session.accessToken && typeof publicToken === "string" && publicToken.length <= 512) {
        const linked = await exchangeToken(publicToken);
        session.accessToken = linked.access_token;
        return json({ connected: true });
      }
      if (operation === "sync" && session.accessToken) {
        const update = await transactionUpdates(session.accessToken, session.cursor, session.ready);
        for (const id of update.removed) session.transactions.delete(id);
        for (const transaction of update.changed) session.transactions.set(transaction.id, transaction);
        session.cursor = update.cursor;
        session.ready = update.ready;
        return json({ synced: true });
      }
      return json({ error: "This bank action is unavailable." }, { status: 409 });
    } finally {
      session.busy = false;
    }
  } catch (error) {
    return json({ error: bankErrorMessage(error) }, { status: 502 });
  }
}
