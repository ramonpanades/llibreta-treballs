#!/usr/bin/env python3
"""
Proves funcionals automàtiques al navegador (Chrome) amb Supabase simulat.

Requisits:  pip install playwright   i   python -m playwright install chromium
Execució:
    python3 tests/e2e/servidor_proves.py 8765 &      # 1. servidor de proves
    python3 tests/e2e/proves_navegador.py            # 2. proves
Opcions: --captures DIR  desa captures de pantalla de cada pantalla.
         --chrome RUTA   fa servir un Chrome concret.
"""
import argparse, json, os, re, sys, tempfile, urllib.request
from playwright.sync_api import sync_playwright, expect

ap = argparse.ArgumentParser()
ap.add_argument('--url', default='http://localhost:8765/')
ap.add_argument('--captures', default=None)
ap.add_argument('--chrome', default=None)
args = ap.parse_args()
BASE = args.url
EMAIL, PASSWORD = 'autonom@exemple.cat', 'contrasenya123'
expect.set_options(timeout=8000)

def admin(path, body=None):
    req = urllib.request.Request(BASE.rstrip('/') + '/__mock/admin/' + path, data=json.dumps(body or {}).encode() if body is not None or path != 'dump' else None, method='POST' if path != 'dump' else 'GET')
    req.add_header('content-type', 'application/json')
    with urllib.request.urlopen(req) as r: return json.loads(r.read())

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('  OK   ' if cond else '  FALLA') + ' ' + name + (f'  ({detail})' if detail and not cond else ''))

def shot(page, name):
    if args.captures:
        os.makedirs(args.captures, exist_ok=True)
        page.screenshot(path=os.path.join(args.captures, name + '.png'), full_page=True)

def modal_click(page, text):
    page.locator('.modal-actions button', has_text=text).first.click()

def login(page):
    page.goto(BASE)
    page.wait_for_selector('#login-email')
    page.fill('#login-email', EMAIL)
    page.fill('#login-password', PASSWORD)
    page.click('#login-form button[type=submit]')
    page.wait_for_selector('#shell:not([hidden])')

def wait_synced(page, timeout=10000):
    expect(page.locator('#sync-btn')).to_contain_text('Tot desat', timeout=timeout)

def wait_server(pred, timeout=10.0):
    import time
    t0 = time.time()
    while time.time() - t0 < timeout:
        d = admin('dump')
        if pred(d): return True
        time.sleep(0.25)
    return False

def norm(s): return s.replace(' ', ' ').replace(' ', ' ')

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=args.chrome) if args.chrome else p.chromium.launch()
    def new_ctx():
        return browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, locale='ca-ES',
                                   timezone_id='Europe/Madrid', accept_downloads=True, service_workers='allow')
    admin('reset')
    ctx = new_ctx()
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    beforeunload = []
    def on_dialog(d):
        if d.type == 'beforeunload': beforeunload.append(1); d.accept()
        else: errors.append('DIÀLEG INESPERAT: ' + d.message); d.dismiss()
    page.on('dialog', on_dialog)

    print('\n1. Inici de sessió')
    page.goto(BASE)
    page.wait_for_selector('#login-email')
    shot(page, '01-inici-sessio')
    page.fill('#login-email', EMAIL); page.fill('#login-password', 'dolenta')
    page.click('#login-form button[type=submit]')
    expect(page.locator('.form-error')).to_contain_text('no són correctes')
    check('Contrasenya incorrecta mostra un missatge comprensible', True)
    page.fill('#login-password', PASSWORD)
    page.click('#login-form button[type=submit]')
    page.wait_for_selector('#shell:not([hidden])')
    check('Amb la contrasenya correcta s\'entra a la pantalla principal', page.locator('.big-tile').count() == 4)
    wait_synced(page)
    for _ in range(20):
        if len(admin('dump')['settings']) == 1: break
        page.wait_for_timeout(250)
    check('Es crea la configuració inicial al núvol', len(admin('dump')['settings']) == 1)
    shot(page, '02-pantalla-principal')

    print('\n2. Apuntar un treball (client nou, treball nou, hores i materials)')
    page.click('.big-tile.primary')
    page.wait_for_selector('#client-q')
    page.fill('#client-q', 'Pere Pou')
    page.click('[data-newclient]')
    page.fill('#job-title', "Canvi d'escalfador")
    page.click('#job-new-btn')
    page.click('[data-add="60"]'); page.click('[data-add="30"]')
    expect(page.locator('#h-display')).to_contain_text('1 h 30 min')
    check('Botons ràpids d\'hores (+1 h, +30 min)', True)
    page.fill('#mat-new', 'Cable elèctric'); page.click('#mat-add-btn')
    line = page.locator('.mat-line').last
    line.locator('.mat-qty').fill('10'); line.locator('.mat-unit').select_option('m'); line.locator('.mat-price').fill('1,20')
    page.fill('#mat-new', 'Aixeta'); page.press('#mat-new', 'Enter')
    expect(page.locator('.mat-line').last.locator('.mat-total')).to_contain_text('Preu pendent')
    check('Material sense preu queda marcat com a «Preu pendent»', True)
    page.fill('#f-exp', '10')
    expect(page.locator('#totals')).to_contain_text('82,00')
    check('Total de la intervenció calculat en viu (60 + 12 + 10 = 82 €)', True)
    shot(page, '03-apuntar-treball')
    page.click('#save-btn')
    page.wait_for_url(re.compile(r'#/treball/'))
    expect(page.locator('#toast')).to_contain_text('Desat al núvol')
    check('En desar amb connexió es confirma «Desat al núvol»', True)
    tot = norm(page.locator('.totals-card').inner_text())
    check('Treball: base imposable 82,00 €', '82,00 €' in tot, tot)
    check('Treball: IVA 21 % = 17,22 €', '17,22 €' in tot, tot)
    check('Treball: total 99,22 €', '99,22 €' in tot, tot)
    d = admin('dump')
    check('Al núvol: 1 client, 1 treball, 1 intervenció, 2 materials', (len(d['clients']), len(d['jobs']), len(d['visits']), len(d['materials'])) == (1, 1, 1, 2), str({k: len(v) for k, v in d.items()}))
    check('El material sense preu es desa com a NULL (no com a 0)', any(m['unit_price'] is None for m in d['materials']))
    check('Memòria de materials actualitzada', len(d['material_catalog']) == 2)
    job_url = page.url
    job_id = job_url.split('#/treball/')[1].split('?')[0]
    client_id = d['clients'][0]['id']
    shot(page, '04-fitxa-treball')

    print('\n3. Segona visita al mateix treball i doble clic a «Desar»')
    page.click('text=Afegir una visita')
    page.wait_for_selector('#h-display')
    check('El client i el treball surten ja triats', 'Pere Pou' in page.locator('#sec-client').inner_text() and "Canvi d'escalfador" in page.locator('#sec-job').inner_text())
    page.click('[data-add="15"]')
    page.fill('#mat-new', 'Cab')
    expect(page.locator('#mat-sugg .sugg').first).to_contain_text('Cable elèctric')
    page.locator('#mat-sugg .sugg').first.click()
    expect(page.locator('.mat-line').last.locator('.mat-price')).to_have_value('1,20')
    check('Recorda el material i l\'últim preu en escriure', True)
    page.locator('#save-btn').dblclick()
    page.wait_for_url(re.compile(r'#/treball/'))
    wait_synced(page)
    check('Doble clic no crea intervencions duplicades', len(admin('dump')['visits']) == 2, str(len(admin('dump')['visits'])))

    print('\n4. Sense connexió')
    ctx.set_offline(True)
    page.click('text=Afegir una visita')
    page.wait_for_selector('#h-display')
    page.click('[data-add="60"]')
    page.click('#save-btn')
    page.wait_for_url(re.compile(r'#/treball/'))
    expect(page.locator('#toast')).to_contain_text("S'enviarà", timeout=9000)
    check('Sense connexió es diu «Desat en aquest dispositiu»', True)
    expect(page.locator('#sync-btn')).to_contain_text('per enviar')
    check('L\'indicador mostra que hi ha dades pendents d\'enviar', True)
    check('La intervenció NO apareix com a desada al núvol', page.locator('.visit-card .sync-pending').count() >= 1)
    check('El servidor encara no la té', len(admin('dump')['visits']) == 2)
    shot(page, '05-sense-connexio')
    import time as _t; t0 = _t.time()
    page.reload(timeout=20000)
    page.wait_for_selector('#shell:not([hidden])', timeout=15000)
    check('Avisa abans de tancar la pàgina si hi ha dades sense enviar i no hi ha connexió', len(beforeunload) == 1)
    check('Sense connexió, l\'aplicació s\'obre en pocs segons', _t.time() - t0 < 10, f'{_t.time() - t0:.1f} s')
    expect(page.locator('#sync-btn')).to_contain_text('per enviar')
    check('L\'aplicació s\'obre sense connexió i conserva les dades pendents', page.locator('.visit-card').count() == 3)
    ctx.set_offline(False)
    wait_synced(page, 15000)
    check('En recuperar la connexió s\'envia automàticament', len(admin('dump')['visits']) == 3)
    expect(page.locator('.sync-pending')).to_have_count(0)
    check('Ja no queda cap marca de «pendent d\'enviar»', True)

    print('\n5. Un segon dispositiu (ordinador de casa) veu les mateixes dades')
    ctx2 = new_ctx(); page2 = ctx2.new_page()
    login(page2)
    page2.goto(BASE + '#/clients')
    expect(page2.locator('#clist')).to_contain_text('Pere Pou')
    page2.goto(job_url.split('?')[0])
    expect(page2.locator('.visit-card')).to_have_count(3)
    check('El segon dispositiu descarrega clients, treballs i visites', True)
    # Canvi des del segon dispositiu → arriba al primer
    page2.goto(BASE + f'#/client/{client_id}/editar')
    page2.fill('#c-phone', '600 111 222')
    page2.click('#cf button[type=submit]')
    page2.wait_for_url(re.compile(r'#/client/'))
    wait_synced(page2)
    page.goto(BASE + f'#/client/{client_id}')
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.evaluate("import('./js/core/store.js').then(s => s.sync({ pull: true }))")
    expect(page.locator('.client-card')).to_contain_text('600 111 222', timeout=10000)
    check('Un canvi fet a l\'ordinador apareix al mòbil', True)
    shot(page, '06-fitxa-client')
    ctx2.close()

    print('\n6. Error del servidor i reintent')
    admin('fail_next', {'n': 1})
    page.goto(BASE + f'#/client/{client_id}/editar')
    page.fill('#c-notes', 'Porta del darrere')
    page.click('#cf button[type=submit]')
    expect(page.locator('#sync-btn')).to_contain_text('Error en desar', timeout=10000)
    check('Si el servidor rebutja un canvi, es mostra «Error en desar»', True)
    page.click('#sync-btn')
    modal_click(page, 'Tornar a provar')
    wait_synced(page)
    check('«Tornar a provar» acaba desant el canvi', any(c.get('notes') == 'Porta del darrere' for c in admin('dump')['clients']))

    print('\n7. Sessió caducada amb canvis pendents')
    admin('revoke')
    page.goto(BASE + f'#/client/{client_id}/editar')
    page.fill('#c-address', 'C. Nou, 5')
    page.click('#cf button[type=submit]')
    expect(page.locator('#auth-banner')).to_be_visible(timeout=10000)
    check('Es demana tornar a entrar sense perdre res', True)
    page.click('#auth-banner-btn')
    page.fill('#login-password', PASSWORD)
    page.click('#login-form button[type=submit]')
    page.wait_for_selector('#shell:not([hidden])')
    wait_synced(page)
    check('Després d\'entrar s\'envien els canvis pendents', any(c.get('address') == 'C. Nou, 5' for c in admin('dump')['clients']))

    print('\n8. Completar preus des de casa')
    page.goto(BASE + '#/inici')
    page.click('a[href="#/sense-preu"]')
    page.locator('[data-mat]').first.fill('25')
    shot(page, '07-sense-preu')
    page.click('#up-form button[type=submit]')
    expect(page.locator('#view')).to_contain_text('Tots els materials tenen preu')
    check('Es poden posar preus als materials pendents', all(m['unit_price'] is not None for m in admin('dump')['materials']))

    print('\n9. Estats del treball i pendents de facturar')
    page.goto(job_url.split('?')[0])
    page.click('[data-st="pendent"]')
    expect(page.locator('[data-st="pendent"]')).to_have_class(re.compile('on'))
    page.goto(BASE + '#/pendents')
    expect(page.locator('#view')).to_contain_text("Canvi d'escalfador")
    expect(page.locator('#badge-pendents')).to_have_text('1')
    check('El treball acabat surt a «Pendents de facturar», agrupat per client', 'Pere Pou' in page.locator('.group-head').first.inner_text())
    shot(page, '08-pendents')
    page.locator('[data-to="facturat"]').first.click()
    expect(page.locator('[data-to="cobrat"]')).to_have_count(1)
    check('«Ja l\'he facturat» el passa a pendent de cobrar', admin('dump')['jobs'][0]['status'] == 'facturat')

    print('\n10. Resum, impressió i CSV')
    page.goto(BASE + '#/resum?p=mes')
    expect(page.locator('.kpis')).to_contain_text('Hores treballades')
    check('El resum mostra les hores del mes (1 h 30 + 15 min + 1 h = 2 h 45 min)', '2 h 45 min' in page.locator('.kpis').inner_text(), page.locator('.kpis').inner_text()[:80])
    shot(page, '09-resum')
    with page.expect_download() as dl:
        page.click('#r-csv')
    path = dl.value.path()
    raw = open(path, 'rb').read()
    check('CSV amb BOM UTF-8, separador «;» i dates DD/MM/AAAA', raw.startswith(b'\xef\xbb\xbf') and b';' in raw and re.search(rb'\d\d/\d\d/\d{4}', raw) is not None)
    page.goto(BASE + f'#/imprimir/treball/{job_id}')
    expect(page.locator('.doc')).to_contain_text('Resum de treball')
    check('Vista d\'impressió del treball amb totes les visites', page.locator('.doc-visit').count() == 3)
    shot(page, '10-impressio')

    print('\n11. Còpia de seguretat i restauració')
    page.goto(BASE + '#/config')
    with page.expect_download() as dl:
        page.click('#b-export')
    bpath = os.path.join(tempfile.gettempdir(), 'copia-prova.json')
    dl.value.save_as(bpath)
    bk = json.load(open(bpath, encoding='utf-8'))
    check('La còpia JSON conté totes les taules', all(len(bk['tables'][t]) > 0 for t in ['clients', 'jobs', 'visits', 'materials']))
    check('La còpia no conté l\'identificador d\'usuari', 'user_id' not in json.dumps(bk['tables']['clients']))
    page.set_input_files('#b-restore', bpath)
    modal_click(page, 'Afegir el que falta')
    expect(page.locator('#toast')).to_contain_text('No hi havia res a restaurar')
    check('Restaurar la mateixa còpia no crea duplicats', len(admin('dump')['visits']) == 3)
    # Restaurar en un compte buit, des d'un dispositiu nou
    admin('reset')
    ctx.close()
    ctx = new_ctx(); page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', on_dialog)
    login(page)
    wait_synced(page)
    page.goto(BASE + '#/config')
    page.set_input_files('#b-restore', bpath)
    modal_click(page, 'Afegir el que falta')
    expect(page.locator('.modal')).to_contain_text('Restauració feta', timeout=10000)
    modal_click(page, "D'acord")
    wait_synced(page)
    d = admin('dump')
    check('Restaurar en un compte buit recupera totes les dades', (len(d['clients']), len(d['jobs']), len(d['visits']), len(d['materials'])) == (1, 1, 3, 3), str({k: len(v) for k, v in d.items()}))

    print('\n12. Recuperació de formularis a mig fer')
    page.goto(BASE + '#/apuntar')
    page.wait_for_selector('#client-q')
    page.locator('[data-client]').first.click()
    page.click('[data-add="30"]')
    page.wait_for_timeout(600)
    page.goto(BASE + '#/inici')
    page.goto(BASE + '#/apuntar')
    expect(page.locator('.modal')).to_contain_text('a mig apuntar')
    modal_click(page, 'Sí, recuperar-lo')
    expect(page.locator('#h-display')).to_contain_text('30 min')
    check('Un registre a mig fer es pot recuperar', True)
    page.click('#cancel-btn'); modal_click(page, 'Sí, sortir')
    page.wait_for_url(re.compile(r'#/inici'))

    print('\n13. Seguretat a la interfície')
    page.goto(BASE + '#/client-nou')
    page.fill('#c-name', '<img src=x onerror=alert(1)>')
    page.click('#cf button[type=submit]')
    page.wait_for_url(re.compile(r'#/client/'))
    check('Els textos amb codi HTML es mostren com a text (sense executar-se)', '<img src=x' in page.locator('.client-name').inner_text())
    ctx.set_offline(True)
    page.goto(BASE + '#/config')
    page.fill('#s-bname', 'Instal·lacions Pou')
    page.click('#cfg-dades button[type=submit]')
    page.wait_for_timeout(500)
    page.click('#logout')
    expect(page.locator('.modal')).to_contain_text('ES PERDRAN')
    check('Tancar la sessió amb dades pendents avisa que es perdrien', True)
    modal_click(page, 'No tancar la sessió')
    ctx.set_offline(False)
    wait_synced(page, 15000)

    print('\n14. Paperera i dades d\'exemple')
    vid = admin('dump')['visits'][0]['id']
    page.goto(BASE + f'#/intervencio/{vid}')
    page.click('#archive-visit'); modal_click(page, 'Sí, eliminar')
    page.wait_for_url(re.compile(r'#/treball/'))
    page.goto(BASE + '#/paperera')
    check('La intervenció eliminada va a la paperera (no s\'esborra)', wait_server(lambda d: any(v['archived'] for v in d['visits'])))
    page.locator('[data-rv]').first.click()
    check('Una intervenció eliminada es pot recuperar de la paperera', wait_server(lambda d: all(not v['archived'] for v in d['visits'])))
    page.goto(BASE + '#/config')
    page.click('#demo-load')
    check('Es carreguen les dades d\'exemple', wait_server(lambda d: len([c for c in d['clients'] if c.get('is_demo')]) == 3 and len(d['visits']) == 3 + 5))
    page.wait_for_selector('#demo-del')
    page.click('#demo-del'); modal_click(page, "Sí, esborrar-les")
    ok_del = wait_server(lambda d: not any(c.get('is_demo') for c in d['clients']) and len(d['clients']) == 2 and len(d['visits']) == 3 and not any(m.get('is_demo') for m in d['materials']))
    check('Les dades d\'exemple s\'esborren (amb visites i materials) sense tocar les reals', ok_del, str({k: len(v) for k, v in admin('dump').items()}))

    print('\n15. Ordinador (pantalla ampla)')
    page.set_viewport_size({'width': 1280, 'height': 900})
    page.goto(BASE + f'#/treball/{job_id}')
    page.wait_for_selector('.totals-card')
    shot(page, '11-ordinador-treball')
    page.set_viewport_size({'width': 390, 'height': 844})

    check('Cap error de JavaScript durant les proves', not errors, '; '.join(errors[:3]))
    browser.close()

ok = sum(1 for r in results if r[1]); total = len(results)
print(f'\nResultat: {ok}/{total} proves correctes')
sys.exit(0 if ok == total else 1)
