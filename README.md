# Daybook

A mobile-friendly spending calendar built with Next.js, Supabase, and Plaid Sandbox.

## Run the sample

Requires Node.js 22 or newer.

```sh
npm ci
npm run dev
```

Open http://localhost:3000 and select **Try the sample calendar**. The demo uses invented transactions and needs no accounts or keys.

## Enable accounts and bank linking

1. Create a Supabase project and run `supabase/schema.sql` in its SQL Editor.
2. Set the Supabase Auth Site URL to your local app URL. Keep email confirmation enabled and update these Auth email templates:
   - **Confirm signup** link: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
   - **Reset password** link: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
3. Copy `.env.example` to `.env.local` and set the Supabase project URL, publishable key, and server secret key. Create a Plaid Dashboard account and add its **Sandbox** client ID and secret. Generate the token encryption key with `openssl rand -base64 32`. Keep these values out of Git and preserve the encryption key for existing connections.
4. Restart Next.js. Sign up, confirm the email, sign in, and link a Sandbox institution using Plaid's test credentials. If history is still importing, wait a few minutes and use **Refresh transactions**.

The app supports one Sandbox bank connection per user and displays USD posted spending. Income, transfers, and loan payments (including categorized credit card payments) are omitted. Credits and refunds appear separately. Calendar dates use Plaid's posted date, and the default month uses the New York time zone. Plaid requests 90 days of history, with availability determined by the institution. The starter uses manual refresh after the first sync.

Run `npm run build` to verify the production build. Before enabling real bank data, add connection management, webhook-driven sync and retry handling, and test behavior with multiple institutions and account deletion.
