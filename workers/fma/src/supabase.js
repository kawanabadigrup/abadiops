/**
 * Klien Supabase REST/RPC (eksklusif schema `fma`) + Auth Admin API untuk Cloudflare Worker.
 */

export function createSupabaseClient(env, fetchFn = fetch) {
  const baseUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = String(env.SUPABASE_SECRET_KEY || '');

  function ensureConfig() {
    if (!baseUrl || !serviceKey) {
      throw new Error('SUPABASE_URL atau SUPABASE_SECRET_KEY belum dikonfigurasi pada Worker.');
    }
  }

  async function request(path, { method = 'GET', body, schema = 'fma', headers = {} } = {}) {
    ensureConfig();
    const res = await fetchFn(`${baseUrl}${path}`, {
      method,
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        ...(schema ? { 'Accept-Profile': schema, 'Content-Profile': schema } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text };
      }
    }

    if (!res.ok) {
      const msg = data?.message || data?.msg || data?.error_description || data?.error || `Supabase HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      err.payload = data;
      throw err;
    }

    return data;
  }

  return {
    rpc(fnName, params = {}) {
      return request(`/rest/v1/rpc/${fnName}`, { method: 'POST', body: params });
    },
    select(table, query = '') {
      const qs = query ? `?${query}` : '';
      return request(`/rest/v1/${table}${qs}`, { method: 'GET' });
    },
    insert(table, payload, { returnRep = true } = {}) {
      return request(`/rest/v1/${table}`, {
        method: 'POST',
        body: payload,
        headers: returnRep ? { Prefer: 'return=representation' } : {},
      });
    },
    update(table, query, payload, { returnRep = true } = {}) {
      return request(`/rest/v1/${table}?${query}`, {
        method: 'PATCH',
        body: payload,
        headers: returnRep ? { Prefer: 'return=representation' } : {},
      });
    },
    authGetUser(jwt) {
      ensureConfig();
      return fetchFn(`${baseUrl}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${jwt}`,
        },
      }).then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      });
    },
    async authSignInWithPassword({ email, password }) {
      ensureConfig();
      const res = await fetchFn(`${baseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const text = await res.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = { raw: text };
        }
      }

      if (!res.ok) {
        const msg = data?.error_description || data?.msg || data?.message || data?.error || `Auth HTTP ${res.status}`;
        const err = new Error(msg);
        err.status = res.status;
        err.payload = data;
        throw err;
      }

      return data;
    },
    async authRefreshSession(refreshToken) {
      ensureConfig();
      const res = await fetchFn(`${baseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      const text = await res.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = { raw: text };
        }
      }

      if (!res.ok) {
        const msg = data?.error_description || data?.msg || data?.message || data?.error || `Auth refresh HTTP ${res.status}`;
        const err = new Error(msg);
        err.status = res.status;
        err.payload = data;
        throw err;
      }

      return data;
    },
    asUser(jwt) {
      const userHeaders = { Authorization: `Bearer ${jwt}` };
      return {
        rpc(fnName, params = {}) {
          return request(`/rest/v1/rpc/${fnName}`, {
            method: 'POST',
            body: params,
            headers: userHeaders,
          });
        },
        select(table, query = '') {
          const qs = query ? `?${query}` : '';
          return request(`/rest/v1/${table}${qs}`, {
            method: 'GET',
            headers: userHeaders,
          });
        },
      };
    },
    authAdminCreateUser({ email, password, userMetadata = {} }) {
      return request('/auth/v1/admin/users', {
        method: 'POST',
        schema: null,
        body: {
          email,
          password,
          email_confirm: true,
          user_metadata: userMetadata,
        },
      });
    },
    authAdminUpdateUser(userId, attrs) {
      return request(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PUT',
        schema: null,
        body: attrs,
      });
    },
  };
}
