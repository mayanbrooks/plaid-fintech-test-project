import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Calendar } from "./calendar";
import { Bank } from "./bank";
import { authenticate, logout, resetPassword, updatePassword } from "./actions";
import { admin, configured, session } from "../lib/supabase";
import { plaidConfigured, sandboxConfigured } from "../lib/plaid";
import { getSandbox, sandboxCookie } from "../lib/sandbox";
import { offsetMonth, samples, today, type Transaction } from "../lib/calendar";

const messages: Record<string, string> = {
  setup: "Account setup is unavailable in this environment. You can still explore the sample calendar.",
  failed: "We couldn’t complete that request. Check your details and try again.",
  confirm: "Check your email for a confirmation link.",
  reset: "If an account exists for that email, a reset link is on its way.",
  expired: "That email link is invalid or expired. Request a new link.",
  password: "Choose a password with at least eight characters.",
};

async function monthTransactions(db: ReturnType<typeof admin>, owner: string, month: string) {
  const transactions: Transaction[] = [];
  const pageSize = 500;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await db.from("transactions").select("id,date,name,cents,category,currency,pending")
      .eq("user_id", owner).gte("date", month + "-01").lt("date", offsetMonth(month, 1) + "-01")
      .order("date").order("id").range(start, start + pageSize - 1);
    if (error) return { transactions: [], error };
    transactions.push(...data);
    if (data.length < pageSize) return { transactions, error: null };
  }
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view, status, month: requested } = await searchParams;
  const currentDate = today();
  const month = typeof requested === "string" && /^[2-8][0-9]{3}-(0[1-9]|1[0-2])$/.test(requested) ? requested : currentDate.slice(0, 7);
  const demo = view === "demo";
  const app = view === "app";
  const auth = ["signup", "login", "reset", "password"].includes(String(view));
  const accountsEnabled = configured();
  const sandboxMode = !accountsEnabled;
  const { data } = accountsEnabled ? await (await session()).auth.getUser() : { data: { user: null } };
  if (((app && accountsEnabled) || view === "password") && !data.user) redirect("/?view=login");
  let connection: { history_ready: boolean } | null = null;
  let transactions: Transaction[] = [];
  let dataError = false;
  if (app && sandboxMode && sandboxConfigured()) {
    const sandbox = getSandbox((await cookies()).get(sandboxCookie)?.value);
    if (sandbox?.accessToken) {
      connection = { history_ready: sandbox.ready };
      transactions = [...sandbox.transactions.values()].filter((entry) => entry.date.startsWith(month));
    }
  }
  const bankEnabled = sandboxMode ? sandboxConfigured() : plaidConfigured();
  if (app && data.user && process.env.SUPABASE_SECRET_KEY) {
    const db = admin();
    const owner = data.user.id;
    const [item, rows] = await Promise.all([
      db.from("bank_connections").select("history_ready").eq("user_id", owner).maybeSingle(),
      monthTransactions(db, owner, month),
    ]);
    dataError = Boolean(item.error || rows.error);
    connection = item.data;
    transactions = rows.transactions;
  }

  return <>
    <header className="shell header">
      <Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">◫</span> Daybook</Link>
      <nav aria-label="Main navigation">
        {data.user ? <><Link href="/?view=app">Calendar</Link><form action={logout}><button className="plain">Log out</button></form></>
          : accountsEnabled ? <><Link href="/?view=login">Log in</Link><Link className="button small" href="/?view=signup">Get started</Link></>
          : <Link className="button small" href="/?view=app">Try Plaid Sandbox</Link>}
      </nav>
    </header>
    <main className="shell">
      {!auth && !app && !demo && <>
        <section className="hero">
          <p className="label">Your spending calendar</p>
          <h1>See where your<br />money <em>goes.</em></h1>
          <p className="intro">See what you spent each day. Open any date to find the purchases behind the total and spot habits over time.</p>
          <div className="hero-actions">
            <Link className="button" href={data.user || sandboxMode ? "/?view=app" : "/?view=signup"}>{data.user ? "Open your calendar" : sandboxMode ? "Try Plaid Sandbox" : "Get started"}</Link>
            <Link className="secondary" href="/?view=demo">Try the sample calendar</Link>
          </div>
        </section>
        <section className="preview"><div className="section-heading"><h2>One month at a glance</h2><span>Sample data</span></div>
          <Calendar key={month} month={month} transactions={samples(month)} demo historyReady currentDate={currentDate} />
        </section>
      </>}
      {auth && <section className="card auth">
        <p className="label">Daybook account</p>
        <h1>{view === "signup" ? "Create an account" : view === "reset" ? "Reset your password" : view === "password" ? "Choose a new password" : "Welcome back"}</h1>
        {typeof status === "string" && messages[status] && <p role="status" className="notice">{messages[status]}</p>}
        <form action={view === "reset" ? resetPassword : view === "password" ? updatePassword : authenticate}>
          <input type="hidden" name="mode" value={String(view)} />
          {view !== "password" && <label>Email address<input name="email" type="email" autoComplete="email" required /></label>}
          {view !== "reset" && <label>Password<input name="password" type="password" minLength={view === "login" ? undefined : 8}
            autoComplete={view === "login" ? "current-password" : "new-password"} required /></label>}
          <button className="button">{view === "signup" ? "Sign up" : view === "reset" ? "Send reset link" : view === "password" ? "Update password" : "Log in"}</button>
        </form>
        {view === "login" && <Link href="/?view=reset">Forgot password?</Link>}
        <Link href={view === "login" ? "/?view=signup" : "/?view=login"}>{view === "login" ? "Create an account" : "Back to login"}</Link>
      </section>}
      {(demo || (app && connection && !dataError)) && <section className="dashboard">
        <div className="dashboard-heading"><div><p className="label">{demo ? "Sample data" : sandboxMode ? "Plaid Sandbox" : "Your spending"}</p><h1>Spending calendar</h1></div>
          {!demo && <Bank connected enabled={bankEnabled} />}
        </div>
        {!demo && !connection?.history_ready && <p className="notice">Transaction history is importing. Refresh in a few minutes for the latest activity.</p>}
        <Calendar key={month} month={month} transactions={demo ? samples(month) : transactions} demo={demo}
          historyReady={demo || Boolean(connection?.history_ready)} currentDate={currentDate} />
      </section>}
      {app && (!connection || dataError) && <section className="card auth">
        <p className="label">Plaid Sandbox</p>
        <h1>{dataError ? "Bank data is unavailable" : "Connect your bank"}</h1>
        <p className="muted">{dataError ? "Reload the page to try again." : "Link a test account through Plaid to see its posted purchases in your calendar."}</p>
        {!dataError && <Bank connected={false} enabled={bankEnabled} />}
        {sandboxMode && !bankEnabled && <p className="muted">Set PLAID_CLIENT_ID and PLAID_SECRET in .env.local, then restart the app.</p>}
        <Link href="/?view=demo">Explore the sample calendar</Link>
      </section>}
    </main>
    <footer className="shell footer">Daybook</footer>
  </>;
}
