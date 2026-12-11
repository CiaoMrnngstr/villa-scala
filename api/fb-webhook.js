/**
 * Villa Scala — Meta Messenger & Lead Ads Webhook Bridge -> Sales Agent Router
 * Callback URL for Meta App Dashboard:
 *   https://villa-scala-by-innersparc.vercel.app/api/fb-webhook
 *
 * Default Verify Token (override via Vercel env `FB_VERIFY_TOKEN`):
 *   villascala_verify_2026
 *
 * Solves Meta's webhook verification (`GET hub.challenge`) and `POST` redirect restriction
 * by responding HTTP 200 directly to Meta while relaying the full webhook event JSON to
 * the Villa Scala Google Apps Script CRM (`doPost`) for automatic Sales Agent routing.
 */

const DEFAULT_GAS_WEB_APP_URL =
  process.env.GAS_WEB_APP_URL ||
  'https://script.google.com/macros/s/AKfycbxBDspE4Q8VER20DgAB4N22BvKsQMBWciYcmPY4nH63Nph76B97OZMAZMpZ0md4Zuv2XQ/exec';

const DEFAULT_VERIFY_TOKEN = process.env.FB_VERIFY_TOKEN || 'villascala_verify_2026';

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Hub-Signature-256');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // 1. Meta Webhook Verification Handshake (GET)
  if (req.method === 'GET') {
    const q = req.query || {};
    const mode = q['hub.mode'];
    const token = q['hub.verify_token'];
    const challenge = q['hub.challenge'];

    if (mode === 'subscribe') {
      if (token && (token === DEFAULT_VERIFY_TOKEN || token === process.env.META_VERIFY_TOKEN)) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.status(200).send(String(challenge || ''));
      }
      return res.status(403).send('Forbidden: Verify token mismatch');
    }

    // Friendly health check when opened in browser
    return res.status(200).json({
      ok: true,
      service: 'Villa Scala Meta Messenger <-> Sales Agent Webhook Bridge',
      callbackUrl: 'https://villa-scala-by-innersparc.vercel.app/api/fb-webhook',
      ready: true
    });
  }

  // 2. Incoming Meta Messenger / Leadgen Event Delivery (POST)
  if (req.method === 'POST') {
    let payload = req.body;
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
      } catch (_) {
        payload = { raw: payload };
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let relayResult = { forwarded: false };

    try {
      const gasEndpoint = `${DEFAULT_GAS_WEB_APP_URL}?source=vercel_fb_webhook`;
      const upstream = await fetch(gasEndpoint, {
        method: 'POST',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          vsWebhookAction: 'META_MESSENGER_EVENT',
          receivedAt: new Date().toISOString(),
          verifyTokenHint: DEFAULT_VERIFY_TOKEN,
          metaPayload: payload || {}
        })
      });
      const text = await upstream.text();
      relayResult = {
        forwarded: true,
        status: upstream.status,
        preview: text.slice(0, 300)
      };
    } catch (err) {
      relayResult = {
        forwarded: false,
        error: err && err.message ? err.message : String(err)
      };
    } finally {
      clearTimeout(timer);
    }

    // Meta requires a fast 200 response ("EVENT_RECEIVED") so it never disables the webhook
    if (payload && payload.vsAdminDiagnostic) {
      return res.status(200).json({ ok: true, relay: relayResult });
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).send('EVENT_RECEIVED');
  }

  return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
};
