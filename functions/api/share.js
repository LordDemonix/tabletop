/**
 * Cloudflare Pages Function: /api/share
 *
 * Einmal-Schließfach für Ende-zu-Ende-verschlüsselte Decks.
 * - POST /api/share        -> speichert verschlüsselten Blob für max. 10 Min (TTL 600s)
 * - GET  /api/share?id=... -> liest den Blob genau 1x aus und löscht ihn sofort
 *
 * Einrichtung in Cloudflare Pages:
 * 1. KV-Namespace anlegen (z.B. "TISCHRUNDE_SHARE")
 * 2. In deinem Pages-Projekt unter Settings -> Bindings -> KV Namespace binding:
 *    Variable name: SHARE_KV
 *    KV namespace:  TISCHRUNDE_SHARE
 */

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

export async function onRequestPost(context) {
  try {
    const kv = context.env.SHARE_KV;
    if (!kv) {
      return new Response(JSON.stringify({ error: 'SHARE_KV binding missing' }), {
        status: 500,
        headers: JSON_HEADERS
      });
    }

    const body = await context.request.json();
    const { id, payload } = body || {};

    if (!id || typeof id !== 'string' || !/^[0-9a-f]{32,64}$/i.test(id)) {
      return new Response(JSON.stringify({ error: 'Invalid id' }), {
        status: 400,
        headers: JSON_HEADERS
      });
    }
    if (!payload || typeof payload !== 'string' || payload.length > 15 * 1024 * 1024) {
      return new Response(JSON.stringify({ error: 'Invalid or too large payload' }), {
        status: 400,
        headers: JSON_HEADERS
      });
    }

    // Automatische Selbstzerstörung nach 10 Minuten (600 Sekunden)
    await kv.put(`deck:${id}`, payload, { expirationTtl: 600 });

    return new Response(JSON.stringify({ ok: true, expiresIn: 600 }), {
      status: 200,
      headers: JSON_HEADERS
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: 'Failed to store deck' }), {
      status: 500,
      headers: JSON_HEADERS
    });
  }
}

export async function onRequestGet(context) {
  try {
    const kv = context.env.SHARE_KV;
    if (!kv) {
      return new Response(JSON.stringify({ error: 'SHARE_KV binding missing' }), {
        status: 500,
        headers: JSON_HEADERS
      });
    }

    const url = new URL(context.request.url);
    const id = url.searchParams.get('id') || '';

    if (!/^[0-9a-f]{32,64}$/i.test(id)) {
      return new Response(JSON.stringify({ error: 'Invalid id' }), {
        status: 400,
        headers: JSON_HEADERS
      });
    }

    const key = `deck:${id}`;
    const payload = await kv.get(key);
    if (!payload) {
      return new Response(JSON.stringify({ error: 'Not found or expired' }), {
        status: 404,
        headers: JSON_HEADERS
      });
    }

    // Sofort nach dem ersten Abholen löschen (Burn-after-reading)
    await kv.delete(key);

    return new Response(JSON.stringify({ ok: true, payload }), {
      status: 200,
      headers: JSON_HEADERS
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: 'Failed to fetch deck' }), {
      status: 500,
      headers: JSON_HEADERS
    });
  }
}