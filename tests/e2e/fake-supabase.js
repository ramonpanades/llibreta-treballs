// =====================================================================
//  SUPABASE SIMULAT — només per a les proves automàtiques (tests/e2e).
//  Substitueix js/vendor/supabase.js quan l'aplicació es serveix amb
//  servidor_proves.py. Les dades viuen en memòria al servidor de proves.
//  NO s'utilitza mai a l'aplicació publicada.
// =====================================================================
(function () {
  const MOCK = '/__mock';
  const netErr = () => ({ data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' }, status: 0 });
  async function call(path, body) {
    try {
      const r = await fetch(MOCK + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return await r.json();
    } catch (e) { return netErr(); }
  }

  function createClient(url, key, opts) {
    const st = opts.auth.storage; const sk = opts.auth.storageKey;
    const listeners = [];
    const token = () => { try { return JSON.parse(st.getItem(sk) || 'null')?.access_token || null; } catch { return null; } };
    const retryable = () => ({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 });

    class Builder {
      constructor(t) { this.t = t; this.op = null; }
      upsert(rows, o) { this.op = { type: 'upsert', rows: Array.isArray(rows) ? rows : [rows], onConflict: o?.onConflict || 'id' }; return this; }
      delete() { this.op = { type: 'delete' }; return this; }
      in(col, vals) { this.op.col = col; this.op.vals = vals; return this; }
      select() { this.op = { type: 'select' }; return this; }
      order(col) { this.op.order = col; return this; }
      range(a, b) { this.op.from = a; this.op.to = b; return this; }
      then(res, rej) { return call('/' + this.op.type, { table: this.t, token: token(), ...this.op }).then(res, rej); }
    }

    const auth = {
      async getSession() {
        const raw = st.getItem(sk);
        if (!raw) return { data: { session: null }, error: null };
        const s = JSON.parse(raw);
        if (s.expires_at * 1000 > Date.now()) return { data: { session: s }, error: null };
        const r = await call('/token', { refresh_token: s.refresh_token });
        if (r.status === 0) return { data: { session: null }, error: retryable() };
        if (r.error) { st.removeItem(sk); return { data: { session: null }, error: r.error }; }
        st.setItem(sk, JSON.stringify(r.data));
        return { data: { session: r.data }, error: null };
      },
      async signInWithPassword({ email, password }) {
        const r = await call('/login', { email, password });
        if (r.status === 0) return { data: {}, error: retryable() };
        if (r.error) return { data: { user: null, session: null }, error: r.error };
        st.setItem(sk, JSON.stringify(r.data));
        listeners.forEach(cb => cb('SIGNED_IN', r.data));
        return { data: { user: r.data.user, session: r.data }, error: null };
      },
      async signOut() { st.removeItem(sk); listeners.forEach(cb => cb('SIGNED_OUT', null)); return { error: null }; },
      onAuthStateChange(cb) { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      async resetPasswordForEmail(email, o) { const r = await call('/recover', { email, redirectTo: o?.redirectTo }); return r.status === 0 ? { data: null, error: retryable() } : { data: {}, error: null }; },
      async updateUser({ password }) {
        const r = await call('/updateuser', { password, token: token() });
        if (r.status === 0) return { data: {}, error: retryable() };
        if (r.error) return { data: {}, error: r.error };
        return { data: { user: JSON.parse(st.getItem(sk)).user }, error: null };
      },
    };
    return { auth, from: t => new Builder(t) };
  }
  window.supabase = { createClient };
})();
