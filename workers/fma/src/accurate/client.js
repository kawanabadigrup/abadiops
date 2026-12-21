/**
 * Klien Accurate Online API (Bearer + HMAC-SHA256 + host cache + serial rate limiter 140 ms).
 */

export class AccurateApiError extends Error {
  constructor(message, { kind = 'business', status = 500, payload = null } = {}) {
    super(message);
    this.name = 'AccurateApiError';
    this.kind = kind; // 'auth' | 'rate_limit' | 'network' | 'business'
    this.status = status;
    this.payload = payload;
  }
}

const encoder = new TextEncoder();

export async function signAccurateTimestamp(timestampMs, apiSecret) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(apiSecret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(String(timestampMs)));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function createAccurateClient(env, opts = {}) {
  const fetchFn = opts.fetchFn || fetch;
  const sleepFn = opts.sleepFn || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const nowFn = opts.nowFn || (() => Date.now());
  const minGapMs = opts.minGapMs ?? 140;
  const accountBaseUrl = (opts.accountBaseUrl || 'https://account.accurate.id').replace(/\/+$/, '');

  let cachedHost = opts.initialHost || null;
  let lastRequestAt = 0;
  let serialQueue = Promise.resolve();

  function getCredentials() {
    const token = String(env.ACCURATE_API_TOKEN || '').trim();
    const secret = String(env.ACCURATE_API_SECRET || '').trim();
    if (!token || !secret) {
      throw new AccurateApiError('ACCURATE_API_TOKEN atau ACCURATE_API_SECRET belum dikonfigurasi.', {
        kind: 'auth',
        status: 500,
      });
    }
    return { token, secret };
  }

  function runSerial(task) {
    const next = serialQueue.then(async () => {
      const elapsed = nowFn() - lastRequestAt;
      if (lastRequestAt > 0 && elapsed < minGapMs) {
        await sleepFn(minGapMs - elapsed);
      }
      try {
        return await task();
      } finally {
        lastRequestAt = nowFn();
      }
    });
    serialQueue = next.catch(() => {});
    return next;
  }

  async function signedHeaders() {
    const { token, secret } = getCredentials();
    const ts = String(nowFn());
    const signature = await signAccurateTimestamp(ts, secret);
    return {
      Authorization: `Bearer ${token}`,
      'X-Api-Timestamp': ts,
      'X-Api-Signature': signature,
    };
  }

  async function rawFetch(url, init) {
    let res;
    try {
      res = await fetchFn(url, init);
    } catch (err) {
      throw new AccurateApiError(`Koneksi ke Accurate gagal/timeout: ${err.message}`, {
        kind: 'network',
        status: 0,
      });
    }

    const text = await res.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = { raw: text };
      }
    }

    if (res.status === 401 || res.status === 403) {
      throw new AccurateApiError(json?.d?.[0] || json?.message || `Accurate auth error HTTP ${res.status}`, {
        kind: 'auth',
        status: res.status,
        payload: json,
      });
    }
    if (res.status === 429) {
      throw new AccurateApiError('Accurate rate limit tercapai (HTTP 429).', {
        kind: 'rate_limit',
        status: 429,
        payload: json,
      });
    }
    if (!res.ok) {
      throw new AccurateApiError(json?.d?.[0] || json?.message || `Accurate HTTP ${res.status}`, {
        kind: res.status >= 500 ? 'network' : 'business',
        status: res.status,
        payload: json,
      });
    }

    if (json && json.s === false) {
      const msg = Array.isArray(json.d) ? json.d.join('; ') : json.message || 'Permintaan ditolak Accurate.';
      throw new AccurateApiError(msg, { kind: 'business', status: 400, payload: json });
    }

    return json;
  }

  async function resolveHost() {
    if (cachedHost) return cachedHost;
    return runSerial(async () => {
      if (cachedHost) return cachedHost;
      const headers = await signedHeaders();
      const json = await rawFetch(`${accountBaseUrl}/api/api-token.do`, {
        method: 'POST',
        headers,
      });
      const host =
        json?.d?.database?.host ||
        json?.d?.['data']?.database?.host ||
        json?.database?.host ||
        json?.host;
      if (!host) {
        throw new AccurateApiError('Host database Accurate tidak ditemukan pada respons api-token.do.', {
          kind: 'business',
          status: 500,
          payload: json,
        });
      }
      cachedHost = String(host).replace(/\/+$/, '');
      return cachedHost;
    });
  }

  async function callApi(path, { method = 'GET', query = null, form = null } = {}) {
    const host = await resolveHost();
    return runSerial(async () => {
      const headers = await signedHeaders();
      const cleanPath = path.startsWith('/') ? path : `/${path}`;
      const qs = query ? `?${new URLSearchParams(query).toString()}` : '';
      const url = `${host}/accurate/api${cleanPath}${qs}`;

      const init = { method, headers: { ...headers } };
      if (form !== null && method !== 'GET') {
        init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
        init.body = new URLSearchParams(form).toString();
      }

      return rawFetch(url, init);
    });
  }

  return {
    resolveHost,
    callApi,
    clearHostCache() {
      cachedHost = null;
    },
  };
}
