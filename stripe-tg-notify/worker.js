// Stripe -> Telegram payment notifier (Cloudflare Worker)
//
// Secrets (Worker → Settings → Variables and Secrets, type "Secret"):
//   STRIPE_WEBHOOK_SECRET  whsec_...  (from the Stripe webhook endpoint you add for this Worker)
//   TG_BOT_TOKEN           123456789:AAH...  (from @BotFather)
//   TG_CHAT_ID             your chat id (group ids are negative, e.g. -100...)
//
// It only reads the event Stripe sends, checks the signature, and posts a
// message to Telegram. It does not touch orders, credits or the site.

const TOLERANCE_SEC = 300; // reject events signed more than 5 minutes ago

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response('ok');

    const body = await request.text();
    const sig = request.headers.get('stripe-signature') || '';
    // STRIPE_WEBHOOK_SECRET_TEST is optional: the secret of a test-mode endpoint, for trying it out.
    const okSig = (await verifyStripe(body, sig, env.STRIPE_WEBHOOK_SECRET))
      || (await verifyStripe(body, sig, env.STRIPE_WEBHOOK_SECRET_TEST));
    if (!okSig) {
      return new Response('bad signature', { status: 400 });
    }

    let event;
    try { event = JSON.parse(body); } catch { return new Response('bad json', { status: 400 }); }

    const text = formatEvent(event);
    if (!text) return new Response('ignored'); // event we don't notify about

    const ok = await sendTelegram(env, text);
    // Non-2xx makes Stripe retry later, so a Telegram hiccup doesn't lose the message.
    return ok ? new Response('sent') : new Response('telegram failed', { status: 502 });
  },
};

// ---------- Stripe signature (t=...,v1=... HMAC-SHA256 of "t.body") ----------
export async function verifyStripe(body, header, secret, now = Date.now()) {
  if (!secret || !header) return false;
  let t = null;
  const v1 = [];
  for (const part of header.split(',')) {
    const i = part.indexOf('=');
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === 't') t = v;
    else if (k === 'v1') v1.push(v);
  }
  if (!t || !v1.length || !/^\d+$/.test(t)) return false;
  if (Math.abs(now / 1000 - Number(t)) > TOLERANCE_SEC) return false;

  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`));
  const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return v1.some((s) => timingSafeEqual(s, expected));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------- Message formatting ----------
const ZERO_DECIMAL = new Set(['bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf']);

export function money(amount, currency) {
  const cur = String(currency || '').toLowerCase();
  const value = ZERO_DECIMAL.has(cur) ? amount : amount / 100;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur.toUpperCase() }).format(value);
  } catch {
    return `${value} ${cur.toUpperCase()}`;
  }
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function line(label, value) {
  return value ? `${label}: ${esc(value)}` : null;
}

function invoicePlan(inv) {
  const l = inv.lines && inv.lines.data && inv.lines.data[0];
  return l ? l.description : '';
}

export function formatEvent(event) {
  const o = (event.data && event.data.object) || {};
  const test = event.livemode === false ? ' [TEST]' : '';
  let title;
  let rows = [];

  switch (event.type) {
    // One-off payments (credit packs). Subscription checkouts are skipped here
    // because invoice.paid already reports the first payment.
    case 'checkout.session.completed':
      if (o.mode === 'subscription') return null;
      if (o.payment_status !== 'paid') return null;
      title = `💰 New payment ${money(o.amount_total, o.currency)}`;
      rows = [line('Customer', o.customer_details && o.customer_details.email)];
      break;

    case 'invoice.paid': {
      if (!o.amount_paid) return null; // skip $0 invoices (trials, 100% coupons)
      const first = o.billing_reason === 'subscription_create';
      title = `${first ? '🎉 New subscription' : '🔁 Renewal paid'} ${money(o.amount_paid, o.currency)}`;
      rows = [line('Plan', invoicePlan(o)), line('Customer', o.customer_email)];
      break;
    }

    case 'invoice.payment_failed':
      title = `⚠️ Payment failed ${money(o.amount_due, o.currency)}`;
      rows = [
        line('Plan', invoicePlan(o)),
        line('Customer', o.customer_email),
        line('Attempt', o.attempt_count),
      ];
      break;

    case 'customer.subscription.deleted':
      title = '👋 Subscription ended';
      rows = [line('Plan', o.items && o.items.data && o.items.data[0] && o.items.data[0].price && o.items.data[0].price.nickname)];
      break;

    case 'charge.refunded':
      title = `↩️ Refund ${money(o.amount_refunded, o.currency)}`;
      rows = [line('Customer', (o.billing_details && o.billing_details.email) || o.receipt_email)];
      break;

    case 'charge.dispute.created':
      title = `🚨 Dispute opened ${money(o.amount, o.currency)}`;
      rows = [line('Reason', o.reason), line('Respond by', o.evidence_details && o.evidence_details.due_by && new Date(o.evidence_details.due_by * 1000).toISOString().slice(0, 10))];
      break;

    default:
      return null;
  }

  return [`<b>${esc(title)}${test}</b>`, ...rows.filter(Boolean)].join('\n');
}

// ---------- Telegram ----------
async function sendTelegram(env, text) {
  const res = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: env.TG_CHAT_ID,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    }),
  });
  return res.ok;
}
