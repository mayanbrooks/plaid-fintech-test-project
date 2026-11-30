"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePlaidLink } from "react-plaid-link";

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
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run(operation: string, publicToken?: string) {
    setBusy(true);
    setMessage("");
    let linked = false;
    try {
      const result = await bank(operation, publicToken);
      if (result.linkToken) {
        setToken(result.linkToken);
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
      setMessage(linked ? "Bank connected. Use Refresh transactions to retry the import." :
        error instanceof Error ? error.message : "Please try again.");
      if (linked) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const { open, ready, error } = usePlaidLink({
    token,
    onSuccess: (publicToken) => {
      setToken(null);
      void run("exchange", publicToken);
    },
    onExit: (linkError) => {
      setToken(null);
      setMessage(linkError ? "Plaid could not complete the connection. Please try again." : "Connection canceled.");
    },
  });

  useEffect(() => {
    if (token && ready) open();
  }, [token, ready, open]);

  return <div className="bank-actions">
    <button className="button" disabled={!enabled || busy || Boolean(token && !error)}
      onClick={() => void run(connected ? "sync" : "link")}>
      {busy || (token && !error) ? "Working…" : connected ? "Refresh transactions" : "Connect bank"}
    </button>
    <p role="status">{!enabled ? "Plaid Sandbox setup is required." : error && token ? "Plaid Link could not load. Try again." : message}</p>
  </div>;
}
