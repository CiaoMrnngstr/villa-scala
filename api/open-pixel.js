/**
 * Villa Scala — Email Open-Rate 1x1 Transparent GIF Pixel Endpoint
 * Route: https://villa-scala-by-innersparc.vercel.app/api/open-pixel?tid=<TRACKING_ID>
 *
 * Why Vercel + Google Apps Script:
 * Gmail & Apple Mail image proxies require a genuine binary `Content-Type: image/gif`
 * response with strict no-store cache headers (which Apps Script ContentService cannot serve directly).
 * This endpoint serves a 43-byte 1x1 transparent GIF immediately and relays the open event
 * (`tid`, `cid`, user-agent, timestamp) to the Villa Scala Google Apps Script Web App.
 */

const DEFAULT_GAS_WEB_APP_URL =
  process.env.GAS_WEB_APP_URL ||
  'https://script.google.com/macros/s/AKfycbxBDspE4Q8VER20DgAB4N22BvKsQMBWciYcmPY4nH63Nph76B97OZMAZMpZ0md4Zuv2XQ/exec';

// Valid 43-byte 1x1 transparent GIF89a
const TRANSPARENT_GIF_BUFFER = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
);

module.exports = async function handler(req, res) {
  const query = req.query || {};
  const tid = String(query.tid || '').trim();
  const cid = String(query.cid || '').trim();
  const recipient = String(query.r || '').trim();
  const customGasUrl = String(query.gas || '').trim();

  const targetGasUrl =
    customGasUrl && /^https:\/\/script\.google\.com\/macros\/s\//i.test(customGasUrl)
      ? customGasUrl
      : DEFAULT_GAS_WEB_APP_URL;

  if (tid && targetGasUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const ua = String((req.headers && req.headers['user-agent']) || '');
      const params = new URLSearchParams({
        track_open: '1',
        tid,
        cid,
        r: recipient,
        ua: ua.slice(0, 220),
        ts: new Date().toISOString()
      });
      await fetch(`${targetGasUrl}?${params.toString()}`, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          Accept: 'application/json,text/plain,*/*'
        }
      });
    } catch (_) {
      // Never fail rendering the email image even if upstream times out
    } finally {
      clearTimeout(timer);
    }
  }

  res.setHeader('Content-Type', 'image/gif');
  res.setHeader('Content-Length', String(TRANSPARENT_GIF_BUFFER.length));
  res.setHeader(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
  );
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Access-Control-Allow-Origin', '*');
  return res.status(200).send(TRANSPARENT_GIF_BUFFER);
};
