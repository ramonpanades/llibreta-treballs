# Llibreta de treballs

Aplicació web per a un professional autònom d'electricitat, fontaneria, instal·lacions i reparacions. Substitueix la llibreta de paper on s'apunten les **hores** i els **materials** de cada treball a casa dels clients.

- Pensada per fer-la servir **des del mòbil**, amb botons grans i el mínim de passos. També funciona a l'ordinador i a la tauleta.
- Les dades es desen **al núvol** (Supabase) i es veuen igual des del mòbil i des de l'ordinador.
- Funciona **sense connexió**: el que s'apunta en un soterrani es desa al mòbil i s'envia sol quan torna la cobertura.
- S'instal·la al mòbil com una aplicació (PWA), amb icona pròpia.
- Íntegrament en català, amb imports en euros i dates DD/MM/AAAA.
- Funciona amb els plans **gratuïts** de GitHub Pages i Supabase.

> **No és un programa de facturació.** És una eina de registre intern que prepara la informació per facturar després (resums imprimibles, PDF i exportació a Excel).

---

## Índex

1. [Què hi ha en aquest projecte](#1-què-hi-ha-en-aquest-projecte)
2. [Posada en marxa (resum)](#2-posada-en-marxa-resum)
3. [Pas 1 — Crear el compte i el projecte de Supabase](#3-pas-1--crear-el-compte-i-el-projecte-de-supabase)
4. [Pas 2 — Crear la base de dades](#4-pas-2--crear-la-base-de-dades)
5. [Pas 3 — Configurar l'accés (desactivar el registre públic)](#5-pas-3--configurar-laccés-desactivar-el-registre-públic)
6. [Pas 4 — Crear l'únic usuari autoritzat](#6-pas-4--crear-lúnic-usuari-autoritzat)
7. [Pas 5 — Connectar l'aplicació amb Supabase](#7-pas-5--connectar-laplicació-amb-supabase)
8. [Pas 6 — Publicar la web a GitHub Pages](#8-pas-6--publicar-la-web-a-github-pages)
9. [Pas 7 — Comprovar que tot és segur](#9-pas-7--comprovar-que-tot-és-segur)
10. [Instal·lar l'aplicació al mòbil i a l'ordinador](#10-installar-laplicació-al-mòbil-i-a-lordinador)
11. [Ús diari](#11-ús-diari)
12. [Funcionament sense connexió](#12-funcionament-sense-connexió)
13. [Còpies de seguretat i exportació](#13-còpies-de-seguretat-i-exportació)
14. [Actualitzar la web](#14-actualitzar-la-web)
15. [Recuperació de la contrasenya](#15-recuperació-de-la-contrasenya)
16. [Seguretat: com estan protegides les dades](#16-seguretat-com-estan-protegides-les-dades)
17. [Límits dels plans gratuïts](#17-límits-dels-plans-gratuïts)
18. [Proves](#18-proves)
19. [Problemes freqüents](#19-problemes-freqüents)
20. [Detalls tècnics](#20-detalls-tècnics)

---

## 1. Què hi ha en aquest projecte

```
index.html                 Pàgina de l'aplicació
manifest.webmanifest       Dades per instal·lar-la com a aplicació (PWA)
sw.js                      Service worker (obrir-la sense connexió)
.nojekyll                  Indica a GitHub Pages que publiqui els fitxers tal com són
css/styles.css             Disseny
js/config.js               ← AQUÍ es posa l'adreça i la clau pública de Supabase
js/main.js, app.js, …      Codi de l'aplicació
js/core/                   Càlculs, emmagatzematge, sincronització, còpies
js/views/                  Pantalles
js/vendor/supabase.js      Llibreria oficial de Supabase (inclosa, no cal internet extern)
icons/                     Icones de l'aplicació
supabase/schema.sql        Script per crear la base de dades i la seguretat
docs/GUIA-US.md            Guia d'ús curta per a l'autònom
docs/MIGRACIO.md           Passos per traslladar-la als comptes nous (ramonpanades)
docs/PROVES.md             Llista de proves funcionals i de seguretat
tests/                     Proves automàtiques
```

No hi ha cap pas de «compilació»: els fitxers es publiquen tal com són.

---

## 2. Posada en marxa (resum)

| Pas | Què es fa | On | Temps |
|---|---|---|---|
| 1 | Crear compte i projecte | supabase.com | 5 min |
| 2 | Executar `supabase/schema.sql` | Supabase → SQL Editor | 2 min |
| 3 | Desactivar el registre públic i posar l'adreça de la web | Supabase → Authentication | 3 min |
| 4 | Crear l'usuari (correu + contrasenya) | Supabase → Authentication → Users | 2 min |
| 5 | Posar l'adreça i la clau pública a `js/config.js` | Fitxer del projecte | 2 min |
| 6 | Pujar els fitxers a GitHub i activar Pages | github.com | 10 min |
| 7 | Comprovar la seguretat | Ordinador | 5 min |

---

## 3. Pas 1 — Crear el compte i el projecte de Supabase

1. Ves a <https://supabase.com> i prem **Start your project**.
2. Crea el compte. **Important:** fes servir **el mateix correu electrònic que farà servir l'autònom per entrar a l'aplicació** (vegeu l'apartat [15](#15-recuperació-de-la-contrasenya); així funcionarà la recuperació de contrasenya sense configurar res més).
3. Crea una organització (pla **Free**).
4. Prem **New project**:
   - **Name**: `llibreta-treballs` (o el que vulguis).
   - **Database Password**: prem *Generate a password* i **guarda-la** en un lloc segur (no la necessitarà l'aplicació, però és la clau mestra de la base de dades).
   - **Region**: tria una d'Europa (per exemple *West EU (Paris)* o *Central EU (Frankfurt)*).
5. Prem **Create new project** i espera un parell de minuts.

---

## 4. Pas 2 — Crear la base de dades

1. Al menú de l'esquerra del projecte, obre **SQL Editor**.
2. Prem **New query**.
3. Obre el fitxer `supabase/schema.sql` d'aquest projecte, copia'n **tot** el contingut i enganxa'l.
4. Prem **Run**.
5. A sota ha d'aparèixer una taula amb les 6 taules (`clients`, `jobs`, `visits`, `materials`, `material_catalog`, `settings`) i `rls_actiu = true` a totes.

L'script es pot tornar a executar sense perdre dades. Crea:

- Les taules i les relacions (client → treballs → visites → materials).
- Restriccions de validació (p. ex. no es poden desar minuts negatius, preus negatius o estats inventats).
- **Row Level Security** activat a totes les taules, amb polítiques que només deixen a l'usuari amb sessió veure i modificar **les seves** dades.
- Cap permís per als visitants sense sessió.
- Un **bloqueig extra**: la base de dades no permet que existeixi més d'un usuari.

---

## 5. Pas 3 — Configurar l'accés (desactivar el registre públic)

### 5.1. Desactivar el registre de nous usuaris

1. Menú **Authentication** → **Sign In / Providers** (en algunes versions: *Providers* o *Settings*).
2. Desactiva **Allow new users to sign up**.
3. Deixa activat el proveïdor **Email**.
4. Prem **Save**.

A partir d'ara ningú no pot crear-se un compte des de fora. (A més, el bloqueig de l'script SQL impedeix crear un segon usuari encara que algú tornés a activar aquesta opció per error.)

### 5.2. Adreça de la web (per a la recuperació de contrasenya)

Fes aquest pas **després** de publicar la web (pas 6), quan ja sàpigues l'adreça (`https://ramonpanades.github.io/`):

1. **Authentication** → **URL Configuration**.
2. **Site URL**: l'adreça de la web, acabada en `/`. Per a aquesta instal·lació: `https://ramonpanades.github.io/`
3. **Redirect URLs** → **Add URL**: la mateixa adreça.
4. **Save**.

### 5.3. (Opcional) Contrasenyes més segures

**Authentication** → **Sign In / Providers** → **Email**: posa **Minimum password length** a 10 o més.

---

## 6. Pas 4 — Crear l'únic usuari autoritzat

1. **Authentication** → **Users** → **Add user** → **Create new user**.
2. Escriu el **correu** de l'autònom i una **contrasenya** (mínim 8 caràcters; millor 12 o més).
3. Marca **Auto Confirm User**.
4. Prem **Create user**.

Aquest és l'únic compte que podrà entrar a l'aplicació. Si algun dia cal canviar de persona, esborra l'usuari antic i crea el nou (vegeu [problemes freqüents](#19-problemes-freqüents)).

---

## 7. Pas 5 — Connectar l'aplicació amb Supabase

1. A Supabase, obre **Project Settings** (roda dentada) → **API Keys** (o **Data API**, segons la versió).
2. Copia:
   - L'**adreça del projecte** (*Project URL*), del tipus `https://abcdefghij.supabase.co`.
   - La **clau pública**: la **Publishable key** (comença per `sb_publishable_…`). Si el projecte només mostra les claus antigues, fes servir la **anon public** (comença per `eyJ…`).
3. Obre `js/config.js` amb un editor de text i substitueix els dos valors:

```js
export const SUPABASE_URL = 'https://abcdefghij.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_xxxxxxxxxxxxxxxxxxxxxxxx';
```

> ⚠️ **MAI** posis la **Secret key** (`sb_secret_…`) ni la clau **service_role**. Aquestes claus salten totes les proteccions. L'aplicació detecta si n'hi has posat una i es nega a funcionar. Si mai l'has publicat per error, ves a Supabase i **genera claus noves** immediatament.

La clau pública **pot** ser visible al codi de la web: està feta per a això. Les dades estan protegides per l'inici de sessió i per les polítiques RLS de la base de dades.

---

## 8. Pas 6 — Publicar la web a GitHub Pages

### 8.1. Crear el repositori

1. Crea un compte a <https://github.com> (si no en tens).
2. Prem **+** (a dalt a la dreta) → **New repository**.
3. **Repository name**: `ramonpanades.github.io` (exactament així, al compte `ramonpanades`; és el que fa que la web quedi a l'arrel `https://ramonpanades.github.io/`).
4. **Public** (amb el pla gratuït de GitHub, Pages només funciona amb repositoris públics; no és un problema perquè el codi no conté cap dada ni cap clau secreta).
5. Prem **Create repository**.

### 8.2. Pujar els fitxers (sense programes)

1. Descomprimeix el ZIP del projecte a l'ordinador.
2. Al repositori, prem **uploading an existing file** (o **Add file** → **Upload files**).
3. Arrossega **tot el contingut** de la carpeta descomprimida (no la carpeta en si: que `index.html` quedi a l'arrel del repositori). Assegura't que també es puja el fitxer `.nojekyll` (en alguns ordinadors els fitxers que comencen per punt estan ocults: si no el veus, no passa res, l'aplicació funciona igualment).
4. Prem **Commit changes**.

Alternativa amb Git (per a qui en sàpiga):

```bash
git init && git add . && git commit -m "Llibreta de treballs"
git branch -M main
git remote add origin https://github.com/ramonpanades/ramonpanades.github.io.git
git push -u origin main
```

### 8.3. Activar GitHub Pages

1. Al repositori: **Settings** → **Pages**.
2. **Source**: *Deploy from a branch*.
3. **Branch**: `main` i carpeta `/ (root)`. Prem **Save**.
4. Espera 1–2 minuts. A dalt apareixerà l'adreça: `https://ramonpanades.github.io/`.
5. Torna al [pas 5.2](#52-adreça-de-la-web-per-a-la-recuperació-de-contrasenya) i posa aquesta adreça a Supabase.

Totes les rutes de l'aplicació són relatives: funciona igual a l'arrel (`ramonpanades.github.io`) que dins d'un subdirectori.

> **Domini propi** (opcional): si la vols publicar en un domini propi, configura'l a *Settings → Pages → Custom domain* i posa la nova adreça a Supabase (pas 5.2).

---

## 9. Pas 7 — Comprovar que tot és segur

### 9.1. Comprovació ràpida des del navegador

1. Obre l'adreça de la web en una **finestra privada**. Ha d'aparèixer la pantalla d'inici de sessió.
2. Prova una contrasenya incorrecta → «El correu o la contrasenya no són correctes».
3. Entra amb el correu i la contrasenya bons.

### 9.2. Prova automàtica de seguretat (recomanada)

Cal tenir [Node.js](https://nodejs.org) 18 o superior. Des de la carpeta del projecte:

```bash
node tests/prova-seguretat-supabase.mjs
```

Comprova que no hi ha claus secretes al codi, que un visitant sense sessió no pot llegir ni escriure cap taula i que no es poden crear comptes nous. Per provar també l'aïllament amb sessió:

```bash
EMAIL=correu@exemple.cat PASSWORD='la-contrasenya' node tests/prova-seguretat-supabase.mjs
```

(A Windows PowerShell: `$env:EMAIL="..."; $env:PASSWORD="..."; node tests/prova-seguretat-supabase.mjs`)

---

## 10. Instal·lar l'aplicació al mòbil i a l'ordinador

### Android (Chrome)
1. Obre l'adreça de la web amb **Chrome** i entra.
2. Toca el menú **⋮** (a dalt a la dreta) → **Instal·lar l'aplicació** (o **Afegir a la pantalla d'inici**).
3. Confirma. Apareixerà la icona **Llibreta** a la pantalla del mòbil.

### iPhone (Safari)
1. Obre l'adreça amb **Safari** (ha de ser Safari).
2. Toca el botó **Compartir** (quadrat amb una fletxa cap amunt).
3. Tria **Afegir a la pantalla d'inici** → **Afegir**.

### Ordinador (Chrome o Edge)
A la barra d'adreces apareix una icona d'**instal·lar** (una pantalla amb una fletxa). També es pot fer servir directament des del navegador, com qualsevol web; convé afegir-la als preferits.

L'aplicació mateixa mostra aquestes instruccions a **Configuració → Instal·lar l'aplicació al mòbil**.

---

## 11. Ús diari

Hi ha una guia curta per a l'autònom a [`docs/GUIA-US.md`](docs/GUIA-US.md). En resum:

1. **Apuntar un treball** (botó gran o «+» de baix): tria el client (o escriu-ne el nom per crear-lo), tria el treball (o escriu-ne un de nou), toca **+15 min / +30 min / +1 hora**, afegeix materials i prem **Desar**. La data és la d'avui (es pot canviar).
2. **Pendents de facturar**: tots els treballs acabats que encara no s'han facturat, agrupats per client. Un toc a **Ja l'he facturat** i després **Ja l'he cobrat**.
3. **Resum de treballs**: hores d'avui, de la setmana i del mes; imports per període; impressió i exportació a Excel.
4. Des de casa, a l'ordinador: completar preus que faltaven, corregir hores, imprimir resums o desar-los en PDF.

Conceptes:

- **Client** → té **treballs** (encàrrecs, p. ex. «Reforma del bany») → cada treball té **visites** (intervencions en dies diferents) → cada visita té hores, materials i despeses.
- **Estats del treball**: En curs → Acabat, pendent de facturar → Facturat → Cobrat.
- **Preu per hora**: general (Configuració), per client (fitxa del client) i per visita («Canviar el preu»). Cada visita guarda el seu preu: si canvies la tarifa, els treballs antics no canvien.
- **IVA**: configurable i opcional. Cada treball guarda el seu percentatge (es pot canviar a la fitxa del treball).
- **Material sense preu**: es deixa el preu en blanc i queda marcat **«Preu pendent»** (no és el mateix que 0 €). La pantalla d'inici avisa i es completa des de **Materials sense preu**.
- **Res no s'esborra per error**: clients, treballs i visites van a la **Paperera** (Configuració → Paperera) i es poden recuperar.

---

## 12. Funcionament sense connexió

- Tot el que s'apunta es desa **primer al mòbil** (IndexedDB) i s'envia al núvol tan aviat com hi ha connexió.
- L'indicador de dalt sempre diu la veritat:
  - ✓ **Tot desat**: tot és al núvol.
  - ☁ **N per enviar**: hi ha canvis al mòbil que encara no són al núvol.
  - **Sense connexió**: no hi ha cobertura; es continua treballant normalment.
  - ⚠ **Error en desar**: el servidor ha rebutjat algun canvi (toca l'indicador per veure'l i tornar-ho a provar).
- Una visita **mai** es mostra com a desada al núvol fins que el servidor ho ha confirmat. Les fitxes pendents porten l'etiqueta **«Pendent d'enviar»**.
- No es creen duplicats: cada registre té un identificador únic generat al mòbil; si s'envia dues vegades, el servidor el desa una sola vegada.
- Els formularis a mig fer es guarden sols: si el mòbil es queda sense bateria o es tanca l'aplicació, en tornar a «Apuntar un treball» es pot recuperar.
- L'aplicació s'obre sense connexió si abans s'hi ha entrat amb connexió en aquell dispositiu.
- **No tanquis la sessió** mentre hi hagi canvis per enviar (l'aplicació avisa).

---

## 13. Còpies de seguretat i exportació

### Fer una còpia
**Configuració → Còpies de seguretat → Descarregar còpia de seguretat.** Es descarrega un fitxer `copia-llibreta-AAAA-MM-DD_HHMM.json` amb **totes** les dades. Recomanació: un cop al mes, guarda'l en un llapis USB o al teu núvol personal (Google Drive, OneDrive…). L'aplicació recorda quan es va fer l'última còpia.

### Restaurar una còpia
**Configuració → Restaurar una còpia de seguretat** i tria el fitxer. Cal connexió. Es pot triar:

- **Afegir el que falta** (recomanat): recupera el que no hi ha ara, sense tocar res del que ja existeix. No crea duplicats.
- **Substituir**: a més, torna les fitxes que ja existeixen a com estaven a la còpia.

Abans de restaurar, l'aplicació descarrega automàticament una còpia de les dades actuals (per si de cas).

### Canviar de proveïdor en el futur
El fitxer JSON és un format obert i documentat: cada taula és una llista d'objectes amb noms de camp clars (`clients`, `jobs`, `visits`, `materials`…), dates ISO i imports numèrics. No conté cap identificador intern de Supabase, de manera que es pot importar en qualsevol altra base de dades.

### Excel
**Configuració → Exportar a Excel (CSV)**: clients, treballs (amb totals), intervencions i materials. Al **Resum** també es poden exportar les intervencions d'un període. Els fitxers fan servir `;` com a separador, coma decimal i codificació UTF-8, i s'obren directament amb Excel en català o castellà.

### PDF i impressió
A la fitxa de cada treball: **Imprimir o PDF**. Al Resum: **Imprimir o PDF** del període. A la finestra d'impressió es pot triar **Desar com a PDF**.

---

## 14. Actualitzar la web

1. Puja els fitxers modificats al repositori de GitHub (**Add file → Upload files**, substituint els antics) o fes `git push`.
2. GitHub Pages publica la versió nova en 1–2 minuts.
3. Els mòbils la carreguen sola el proper cop que s'obri l'aplicació amb connexió (el service worker sempre demana primer la versió més nova).
4. Si afegeixes o canvies el nom de fitxers JavaScript, afegeix-los també a la llista `APP_FILES` de `sw.js` i augmenta `VERSION` (p. ex. `v1.0.1`).

> No modifiquis l'estructura de la base de dades sense actualitzar també `supabase/schema.sql` i el codi.

---

## 15. Recuperació de la contrasenya

A la pantalla d'inici: **He oblidat la contrasenya** → s'envia un correu amb un enllaç → en obrir-lo, l'aplicació demana la contrasenya nova.

Condicions perquè funcioni:

- L'adreça de la web ha d'estar a **Site URL** i **Redirect URLs** (pas 5.2).
- El servei de correu gratuït de Supabase **només envia correus als membres de l'organització de Supabase** i té un límit de pocs correus per hora. Per això es recomana crear el compte de Supabase amb **el mateix correu** de l'autònom. Si l'usuari de l'aplicació té un altre correu, cal o bé afegir aquest correu com a membre de l'organització (*Organization settings → Team → Invite*), o bé configurar un servidor de correu propi (*Authentication → Emails → SMTP Settings*).
- Alternativa sempre disponible: entrar a Supabase → **Authentication → Users**, obrir l'usuari i canviar-li la contrasenya (o enviar-li un enllaç de recuperació).

La contrasenya també es pot canviar des de l'aplicació: **Configuració → Canviar la contrasenya** (demana l'actual).

---

## 16. Seguretat: com estan protegides les dades

| Amenaça | Protecció |
|---|---|
| Algú coneix l'adreça de la web | Cal iniciar sessió amb correu i contrasenya (Supabase Auth). |
| Algú llegeix el codi de GitHub | El codi només conté la clau **pública**. Sense sessió, la base de dades no retorna res: el rol `anon` no té cap permís i totes les taules tenen RLS. |
| Algú intenta crear-se un compte | Registre públic desactivat a Supabase **i** bloqueig a la base de dades: no pot existir més d'un usuari. |
| Un altre usuari (si n'hi hagués) | Polítiques RLS: cada usuari només veu i modifica les files amb el seu `user_id`. Les claus foranes compostes impedeixen enllaçar dades d'un altre usuari. |
| Dades incorrectes | Restriccions a la base de dades (longituds, imports ≥ 0, minuts entre 0 i 1440, estats vàlids, dates vàlides). |
| Codi maliciós injectat en un nom o observació | Tot el text es mostra escapat; *Content Security Policy* que només permet scripts propis. |
| Clau secreta publicada per error | L'aplicació es nega a funcionar si detecta una clau `sb_secret_` o `service_role`. La prova `tests/prova-seguretat-supabase.mjs` també ho revisa. |
| Dispositiu compartit | Opció «Mantenir la sessió iniciada en aquest dispositiu» (desmarcar-la en ordinadors aliens). En tancar la sessió s'esborren totes les dades locals. |
| Service worker | Només guarda els fitxers de l'aplicació; mai respostes de Supabase ni dades personals. |
| Contrasenya | La gestiona Supabase (mai passa pel codi de l'aplicació ni es desa enlloc). El formulari és compatible amb el gestor de contrasenyes del navegador. |

Si la web es publica en un **domini propi de Supabase** (no `*.supabase.co`), cal afegir aquest domini a la directiva `connect-src` de la línia *Content-Security-Policy* de `index.html`.

---

## 17. Límits dels plans gratuïts

- **Supabase Free**: 500 MB de base de dades (suficient per a molts anys de registres d'un autònom) i 2 projectes actius.
- **Pausa per inactivitat**: Supabase **pausa els projectes gratuïts que no tenen activitat durant 7 dies**. Si l'aplicació es fa servir cada setmana no passa. Si es pausa, Supabase envia un correu d'avís; per reactivar-lo: entrar a <https://supabase.com/dashboard>, obrir el projecte i prémer **Resume project**. Les dades no es perden. Mentre està pausat, l'aplicació continua guardant al mòbil el que s'apunta i ho enviarà quan es reactivi.
- **Sense còpies automàtiques al pla gratuït**: per això és important descarregar còpies de seguretat periòdicament (apartat 13).
- **GitHub Pages**: gratuït per a repositoris públics; 1 GB i 100 GB de trànsit al mes (de sobres).

---

## 18. Proves

Llista completa a [`docs/PROVES.md`](docs/PROVES.md). Proves automàtiques incloses:

| Prova | Ordre | Què comprova |
|---|---|---|
| Càlculs i formats | `node --test tests/unitat.test.mjs` | Imports, IVA, arrodoniments, dates, hores, CSV, còpies de seguretat. |
| Seguretat de la base de dades (local) | `PGHOST=... PGUSER=... ./tests/sql-local/executa.sh` | Executa `schema.sql` en un PostgreSQL local i prova RLS, aïllament entre usuaris, bloqueig de registre, validacions i cascades (33 comprovacions). |
| Aplicació completa al navegador | `python3 tests/e2e/servidor_proves.py 8765 &` i després `python3 tests/e2e/proves_navegador.py` | 49 comprovacions: inici de sessió, apuntar treballs, càlculs, treball sense connexió, sincronització entre dispositius, errors del servidor, sessió caducada, preus pendents, estats, resum, CSV, impressió, còpia i restauració, esborranys, protecció contra injecció de codi, paperera i dades d'exemple. Fa servir un Supabase simulat. |
| Seguretat del projecte real | `node tests/prova-seguretat-supabase.mjs` | Accés sense sessió, registre públic, claus al codi (i, amb sessió, aïllament). |

Les proves del navegador necessiten `pip install playwright` i `python -m playwright install chromium`.

---

## 19. Problemes freqüents

**«L'aplicació encara no està configurada».** Falta omplir `js/config.js` (pas 5).

**«El correu o la contrasenya no són correctes».** Revisa majúscules i espais. Si cal, canvia la contrasenya des de Supabase → Authentication → Users.

**L'indicador diu «N per enviar» i no baixa.** No hi ha connexió (o és molt feble). Quan torni la cobertura s'enviarà sol. Si fa dies que dura, comprova que el projecte de Supabase no estigui pausat (apartat 17).

**«Error en desar».** Toca l'indicador: hi apareix el motiu. «Tornar a provar» ho reintenta; «Descartar» recupera la versió del núvol.

**«La sessió ha caducat».** Prem **Entrar** a la franja vermella i torna a escriure la contrasenya. Els canvis pendents no es perden.

**He esborrat una visita, un treball o un client.** Configuració → **Paperera** → Recuperar.

**No arriba el correu de recuperació de contrasenya.** Vegeu l'apartat 15. Revisa la carpeta de correu brossa.

**Vull provar l'aplicació amb dades inventades.** Configuració → **Dades d'exemple** → Carregar. Es poden esborrar en qualsevol moment sense tocar les dades reals.

**Cal canviar l'usuari autoritzat.** A Supabase → Authentication → Users: per canviar el correu, edita l'usuari existent. Per crear-ne un de nou, primer cal esborrar l'antic (el bloqueig només admet un usuari). Ull: esborrar l'usuari **esborra totes les seves dades**; fes abans una còpia de seguretat i restaura-la després amb el nou usuari.

**Després d'actualitzar la web, el mòbil encara mostra la versió antiga.** Tanca l'aplicació del tot i torna-la a obrir amb connexió.

---

## 20. Detalls tècnics

- **Frontend**: HTML5, CSS3 i JavaScript (mòduls ES), sense *frameworks* ni compilació. Única dependència: `@supabase/supabase-js` v2 (inclosa a `js/vendor/`, llicència MIT).
- **Navegació**: per *hash* (`#/clients`, `#/treball/…`), compatible amb GitHub Pages sense configuració.
- **Dades**: Supabase PostgreSQL. Taules: `settings`, `clients`, `jobs` (treballs), `visits` (intervencions), `materials`, `material_catalog` (memòria de materials i últims preus; no és un control d'estoc).
- **Sincronització**: còpia local a IndexedDB + cua de sortida. Escriptures idempotents (`upsert` per UUID). En descarregar, les fitxes amb canvis pendents tenen prioritat; la resta es reemplaça per la versió del servidor (l'última escriptura guanya, adequat per a un únic usuari). Sincronitza en obrir l'app, en recuperar la connexió, en tornar a l'app i periòdicament.
- **Imports**: arrodonits a cèntims per línia i per visita; l'IVA s'aplica sobre la base imposable del treball.
- **Sessió**: Supabase Auth amb correu i contrasenya. Sessió persistent (localStorage) o només mentre el navegador estigui obert (sessionStorage), a elecció de l'usuari.
- **Navegadors**: Chrome/Edge/Firefox actuals, Safari 15.4+ (iOS 15.4+).
