"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { useRouter } from "next/navigation";
import type { PlaidHandler } from "react-plaid-link";

async function bank(operation: string, publicToken?: string) {
  const response = await fetch("/api/bank", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation, publicToken }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data as { linkToken?: string };
}

export function Bank({ connected, enabled }: { connected: boolean; enabled: boolean }) {
  const router = useRouter();
  const handler = useRef<PlaidHandler>(null);
  const mounted = useRef(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      handler.current?.destroy();
      handler.current = null;
    };
  }, []);

  async function run(operation: string, publicToken?: string) {
    setBusy(true);
    setMessage("");
    let linked = false;
    let linkOpen = false;
    try {
      const result = await bank(operation, publicToken);
      if (!mounted.current) return;
      if (result.linkToken) {
        if (!window.Plaid) throw new Error("Plaid Link could not load. Reload the page and try again.");
        const close = () => {
          if (handler.current !== instance) return false;
          handler.current = null;
          instance.destroy();
          return true;
        };
        const instance = window.Plaid.create({
          token: result.linkToken,
          onSuccess: (token) => {
            if (!close()) return;
            if (token) void run("exchange", token);
            else {
              setBusy(false);
              setMessage("Plaid did not return a connection token. Try again.");
            }
          },
          onExit: (error) => {
            if (!close()) return;
            setBusy(false);
            setMessage(error ? "Plaid could not complete the connection. Please try again." : "Connection canceled.");
          },
        });
        handler.current = instance;
        instance.open();
        linkOpen = true;
        return;
      }
      if (operation === "exchange") {
        linked = true;
        setMessage("Bank connected. Importing transactions…");
        await bank("sync");
      }
      setMessage("Refresh complete. Initial history may take a few minutes.");
      router.refresh();
    } catch (error) {
      const instance = handler.current;
      handler.current = null;
      instance?.destroy();
      const reason = error instanceof Error ? error.message : "Please try again.";
      setMessage(linked ? "Bank connected. " + reason + " Use Refresh transactions to retry." : reason);
      if (linked) router.refresh();
    } finally {
      if (!linkOpen) setBusy(false);
    }
  }

  return <div className="bank-actions">
    {enabled && !connected && <Script src="https://cdn.plaid.com/link/v2/stable/link-initialize.js"
      onReady={() => setReady(Boolean(window.Plaid))}
      onError={() => setMessage("Plaid Link could not load. Reload the page to try again.")} />}
    <button className="button" disabled={!enabled || busy || (!connected && !ready)}
      onClick={() => void run(connected ? "sync" : "link")}>
      {busy ? "Working…" : connected ? "Refresh transactions" : "Connect bank"}
    </button>
    <p role="status">{!enabled ? "Plaid Sandbox setup is required." : message}</p>
  </div>;
}
