# Trasllat als comptes nous — `https://ramonpanades.github.io/`

Llista de comprovació per moure l'aplicació a un altre compte de GitHub i a un altre compte de Supabase **sense perdre dades**. Segueix l'ordre.

## 1. Al compte actual (abans de tocar res)
- ☐ A tots els mòbils i ordinadors on es fa servir, l'indicador de dalt diu **«Tot desat»**.
- ☐ Configuració → **Descarregar còpia de seguretat**. Guarda el `.json` en lloc segur. (La còpia no conté cap identificador del compte antic: es pot restaurar en un compte nou.)

## 2. Supabase nou
- ☐ Crear el compte a <https://supabase.com> **amb el correu d'en Ramon** (així li arribaran els correus de recuperació de contrasenya).
- ☐ **New project**, regió d'Europa. Guardar la *Database Password*.
- ☐ **SQL Editor → New query**: enganxar tot `supabase/schema.sql` → **Run**. Han de sortir 6 taules amb `rls_actiu = true`.
- ☐ **Authentication → Sign In / Providers**: desactivar *Allow new users to sign up* → Save.
- ☐ **Authentication → Users → Add user → Create new user**: correu i contrasenya d'en Ramon, marcar *Auto Confirm User*.
- ☐ **Authentication → URL Configuration**: *Site URL* = `https://ramonpanades.github.io/` i afegir la mateixa adreça a *Redirect URLs*.
- ☐ **Project Settings → API Keys**: copiar la *Project URL* i la *Publishable key* (`sb_publishable_…`). La *Secret key* no es fa servir mai.

## 3. Configuració
- ☐ Editar `js/config.js` i posar-hi la *Project URL* i la *Publishable key* noves.

## 4. GitHub nou
- ☐ Compte de GitHub amb el nom d'usuari **`ramonpanades`**.
- ☐ **New repository** amb el nom exacte **`ramonpanades.github.io`**, **Public**.
- ☐ **Add file → Upload files**: pujar el **contingut** de la carpeta (que `index.html` quedi a l'arrel) → **Commit changes**.
- ☐ **Settings → Pages**: *Deploy from a branch*, branca `main`, carpeta `/ (root)` → Save.
- ☐ Al cap d'1–2 minuts, `https://ramonpanades.github.io/` mostra la pantalla d'inici de sessió.

## 5. Passar les dades
- ☐ Entrar a `https://ramonpanades.github.io/` amb l'usuari nou.
- ☐ Configuració → **Restaurar una còpia de seguretat** → triar el `.json` del pas 1 → **Afegir el que falta**.
- ☐ Comprovar clients, treballs, pendents de facturar i el Resum del mes.

## 6. Mòbils i ordinadors
- ☐ Esborrar la icona antiga de la pantalla d'inici (apunta a l'adreça i al Supabase antics).
- ☐ Obrir `https://ramonpanades.github.io/` i tornar a instal·lar l'aplicació (Android: ⋮ → Instal·lar; iPhone, Safari: Compartir → Afegir a la pantalla d'inici).
- ☐ Entrar amb «Mantenir la sessió iniciada» marcat.

## 7. Seguretat
- ☐ Des de la carpeta del projecte: `node tests/prova-seguretat-supabase.mjs` → «TOTES LES PROVES DE SEGURETAT HAN PASSAT».

## 8. Tancar els comptes antics (al cap d'una setmana sense problemes)
- ☐ Última còpia de seguretat des de l'adreça antiga (per si de cas).
- ☐ GitHub antic: **Settings → Pages** → despublicar, o esborrar el repositori.
- ☐ Supabase antic: **Project Settings → General** → pausar o esborrar el projecte.
