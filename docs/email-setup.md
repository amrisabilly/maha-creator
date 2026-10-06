# Email blast setup

Email goes out through [Resend](https://resend.com), from a domain you verify
there. The app side is done: campaigns are queued in the database, and a
Vercel Cron job (`/api/cron/campaigns`, every minute) sends them at about
70–80 emails a minute, within Resend's default limit of 2 requests a second.
1,350 people take about 20 minutes. Each email carries a stable idempotency
key, so a retry can't deliver it twice.

The steps below need your accounts and secrets. Claude can check DNS and the
deployment between steps, but can't type API keys or secrets into dashboards.

## 1. Pick the sending address

Use a **subdomain** of a domain you own, for example `mail.<your-domain>`, and
send as `Maha Creators <hello@mail.<your-domain>>`. A subdomain keeps a bad
day of bulk mail from hurting the main domain's reputation.

Pick a reply-to inbox that someone actually reads (`EMAIL_REPLY_TO`). Replies
saying "STOP" and unsubscribe requests arrive there. Record them under
**Settings → Opt-outs** so that person is skipped from then on.

## 2. Verify the domain in Resend

1. Sign up at resend.com, then go to **Domains → Add domain** and enter the subdomain.
   Pick the **Tokyo (ap-northeast-1)** region, the closest one to Singapore.
2. Resend shows the DNS records to add: a DKIM `TXT` record (`resend._domainkey`),
   and an `MX` and SPF `TXT` record on `send.<subdomain>`. Add them exactly as shown
   at your DNS host (Cloudflare, Vercel Domains, Niagahoster…).
3. Also add a DMARC record, which Gmail and Yahoo require of bulk senders:
   `TXT` on `_dmarc.<your-domain>` with value `v=DMARC1; p=none; rua=mailto:<your reply-to>`.
4. Click **Verify** in Resend. It usually takes minutes, and at most a few hours.
   Claude can check the records from here with `dig` if it's slow.

## 3. Create the API key

In Resend, go to **API Keys → Create**. Choose permission **Sending access**,
limited to that one domain. Copy it once; it's shown only once.

## 4. Set the environment variables in Vercel

In **maha-creators-crm → Settings → Environment Variables**, set each of these
for **Production**:

| Name | Value |
|---|---|
| `RESEND_API_KEY` | the key from step 3 |
| `EMAIL_FROM` | `Maha Creators <hello@mail.<your-domain>>` |
| `EMAIL_REPLY_TO` | the inbox from step 1 |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → `service_role` / secret key. Server-only, and never under a `NEXT_PUBLIC_` name. |
| `CRON_SECRET` | a random value — run `openssl rand -hex 32` in a terminal |
| `CAMPAIGN_WORKER_ENABLED` | `false` for now. It's switched on in step 6. |

Then go to **Deployments → ⋯ → Redeploy** on the latest one, so the variables apply.

## 5. Send a test to yourself

1. Go to **Settings → Templates → New**, choose channel **Email**, then write a
   subject and body. `{{name}}`, `{{event}}` and `{{tier}}` are filled in per person.
2. Go to **Campaigns → New**, pick any audience and the template, and use
   **Send test** to your own address.
3. With the worker still off, open the test campaign and click
   **Continue sending**. It should arrive within a minute.
4. Check that the test:
   - landed in the inbox, not spam;
   - shows the sender name you chose;
   - has a working reply-to;
   - shows Gmail's "Unsubscribe" link next to the sender;
   - appears in Resend → Emails with status *Delivered*.

## 6. Turn on automatic sending

Set `CAMPAIGN_WORKER_ENABLED` to `true` and redeploy. From then on, queued
campaigns send by themselves, a minute at a time. The campaign page shows
progress, and you can close the browser.

## If something goes wrong

- **Failed** means Resend refused the email, for example an invalid address.
  It's safe to send again after fixing the cause.
- **Unknown** means the worker stopped or timed out before Resend confirmed the
  send. Check Resend → Emails before sending again. The app never resends these
  automatically.
- **Spam placement** for the first sends is normal on a new domain. Start with
  your most engaged segment (recent buyers), a few hundred people at a time,
  and grow over a week or two.
