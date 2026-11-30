import "server-only";
import type { Transaction } from "./calendar";

export const sandboxCookie = "daybook_sandbox";
export const sandboxLifetime = 8 * 60 * 60;

type SandboxSession = {
  expires: number;
  accessToken?: string;
  cursor: string | null;
  ready: boolean;
  transactions: Map<string, Transaction>;
  busy: boolean;
};

const runtime = globalThis as typeof globalThis & { daybookSandbox?: Map<string, SandboxSession> };
const sessions = runtime.daybookSandbox ??= new Map();

export function getSandbox(id: string | undefined) {
  const session = id && sessions.get(id);
  return session && session.expires > Date.now() ? session : undefined;
}

export function createSandbox(id: string) {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (session.expires <= now) sessions.delete(id);
  }
  if (sessions.size >= 64) throw new Error("Sandbox session limit reached");
  sessions.set(id, {
    expires: now + sandboxLifetime * 1000, cursor: null, ready: false,
    transactions: new Map(), busy: false,
  });
}
