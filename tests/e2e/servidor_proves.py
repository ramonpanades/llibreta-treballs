#!/usr/bin/env python3
"""
Servidor de PROVES per a la Llibreta de treballs.

Serveix l'aplicació en local i simula Supabase en memòria (autenticació,
taules, claus foranes i esborrat en cascada), de manera que les proves
automàtiques (proves_navegador.py) poden provar tota l'aplicació sense
tocar el projecte real.

    python3 tests/e2e/servidor_proves.py 8765

Usuari de proves:  autonom@exemple.cat  /  contrasenya123
"""
import json, sys, threading, time, uuid
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
EMAIL, PASSWORD = 'autonom@exemple.cat', 'contrasenya123'
USER = {'id': '11111111-1111-4111-8111-111111111111', 'email': EMAIL}
TABLES = ['settings', 'clients', 'jobs', 'visits', 'materials', 'material_catalog']
FAKE_CONFIG = b"export const SUPABASE_URL = 'https://prova.supabase.co';\nexport const SUPABASE_KEY = 'sb_publishable_prova_local';\n"

lock = threading.Lock()
state = {}

def reset():
    state.clear()
    state.update({t: {} for t in TABLES})
    state['valid_tokens'] = set()
    state['valid_refresh'] = set()
    state['fail_next'] = 0
    state['requests'] = 0
    state['password'] = PASSWORD
reset()

def key_of(table, row, on_conflict):
    cols = [c.strip() for c in (on_conflict or 'id').split(',')]
    return '|'.join(str(row.get(c)) for c in cols)

def new_session(expires_in=3600):
    tok, ref = 'tok-' + uuid.uuid4().hex, 'ref-' + uuid.uuid4().hex
    state['valid_tokens'].add(tok); state['valid_refresh'].add(ref)
    return {'access_token': tok, 'refresh_token': ref, 'expires_at': int(time.time()) + expires_in, 'token_type': 'bearer', 'user': USER}

def err(msg, code, status):
    return {'data': None, 'error': {'message': msg, 'code': code, 'details': '', 'hint': ''}, 'status': status}

PARENT = {'jobs': ('client_id', 'clients'), 'visits': ('job_id', 'jobs'), 'materials': ('visit_id', 'visits')}
CHILDREN = {'clients': ('jobs', 'client_id'), 'jobs': ('visits', 'job_id'), 'visits': ('materials', 'visit_id')}

def cascade(table, ids):
    if table not in CHILDREN: return
    child, fk = CHILDREN[table]
    gone = [k for k, r in state[child].items() if r.get(fk) in ids]
    gone_ids = {state[child][k]['id'] for k in gone}
    for k in gone: del state[child][k]
    cascade(child, gone_ids)

def handle(path, body):
    state['requests'] += 1
    if path == '/login':
        if body.get('email', '').lower() == EMAIL and body.get('password') == state['password']:
            return {'data': new_session(), 'error': None, 'status': 200}
        return err('Invalid login credentials', 'invalid_credentials', 400)
    if path == '/token':
        if body.get('refresh_token') in state['valid_refresh']:
            return {'data': new_session(), 'error': None, 'status': 200}
        return err('Invalid Refresh Token', 'refresh_token_not_found', 400)
    if path == '/recover':
        return {'data': {}, 'error': None, 'status': 200}
    if path == '/updateuser':
        if body.get('token') not in state['valid_tokens']: return err('JWT expired', 'bad_jwt', 401)
        state['password'] = body.get('password')
        return {'data': {'user': USER}, 'error': None, 'status': 200}

    # ---- Taules (amb comprovació de sessió, com RLS) ----
    if body.get('token') not in state['valid_tokens']:
        return err('JWT expired', 'PGRST301', 401)
    t = body.get('table')
    if t not in TABLES: return err('relation does not exist', '42P01', 404)
    if path == '/select':
        rows = sorted(state[t].values(), key=lambda r: str(r.get(body.get('order') or 'id')))
        a, b = body.get('from', 0), body.get('to', 999)
        return {'data': rows[a:b + 1], 'error': None, 'status': 200}
    if path == '/upsert':
        if state['fail_next'] > 0:
            state['fail_next'] -= 1
            return err('new row violates check constraint (simulat)', '23514', 400)
        rows = body.get('rows', [])
        keys = [key_of(t, r, body.get('onConflict')) for r in rows]
        if len(set(keys)) != len(keys):
            return err('ON CONFLICT DO UPDATE command cannot affect row a second time', '21000', 400)
        for r in rows:
            if r.get('user_id') != USER['id']: return err('new row violates row-level security policy', '42501', 403)
            if t in PARENT:
                fk, parent = PARENT[t]
                if not any(p.get('id') == r.get(fk) for p in state[parent].values()):
                    return err(f'insert or update on table "{t}" violates foreign key constraint', '23503', 409)
            if t == 'visits' and not (0 <= int(r.get('minutes', 0)) <= 1440):
                return err('violates check constraint "visits_minutes_check"', '23514', 400)
        now = time.strftime('%Y-%m-%dT%H:%M:%S+00:00', time.gmtime())
        for k, r in zip(keys, rows):
            state[t][k] = {**r, 'updated_at': now}
        return {'data': None, 'error': None, 'status': 201}
    if path == '/delete':
        col, vals = body.get('col'), set(body.get('vals') or [])
        gone = [k for k, r in state[t].items() if r.get(col) in vals]
        ids = {state[t][k].get('id') for k in gone}
        for k in gone: del state[t][k]
        cascade(t, ids)
        return {'data': None, 'error': None, 'status': 204}
    return err('unknown', 'x', 400)

class H(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw): super().__init__(*a, directory=str(ROOT), **kw)
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def _json(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        p = self.path.split('?')[0]
        if p == '/js/vendor/supabase.js':
            b = (HERE / 'fake-supabase.js').read_bytes()
            self.send_response(200); self.send_header('Content-Type', 'text/javascript'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        if p == '/js/config.js':
            self.send_response(200); self.send_header('Content-Type', 'text/javascript'); self.send_header('Content-Length', str(len(FAKE_CONFIG))); self.end_headers(); self.wfile.write(FAKE_CONFIG); return
        if p == '/__mock/admin/dump':
            with lock: return self._json({t: list(state[t].values()) for t in TABLES})
        return super().do_GET()
    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        body = json.loads(self.rfile.read(n) or b'{}')
        p = self.path
        with lock:
            if p == '/__mock/admin/reset': reset(); return self._json({'ok': True})
            if p == '/__mock/admin/expire': state['valid_tokens'].clear(); return self._json({'ok': True})
            if p == '/__mock/admin/revoke': state['valid_tokens'].clear(); state['valid_refresh'].clear(); return self._json({'ok': True})
            if p == '/__mock/admin/fail_next': state['fail_next'] = int(body.get('n', 1)); return self._json({'ok': True})
            if p.startswith('/__mock/'): return self._json(handle(p[len('/__mock'):], body))
        self.send_error(404)

if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    print(f'Servidor de proves a http://localhost:{port}/  (usuari {EMAIL} / {PASSWORD})')
    ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
