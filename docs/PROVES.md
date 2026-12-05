# Proves funcionals i de seguretat

Aquest document recull les proves per verificar que l'aplicació funciona correctament abans de començar-la a fer servir i després de cada actualització.

- **A** = prova automàtica inclosa (s'executa amb una ordre).
- **M** = prova manual (es fa amb el mòbil o l'ordinador). Marca ☐ → ☑.

---

## 1. Proves automàtiques

| # | Ordre (des de la carpeta del projecte) | Resultat esperat |
|---|---|---|
| A1 | `node --test tests/unitat.test.mjs` | `# pass 18`, `# fail 0` |
| A2 | `PGHOST=localhost PGUSER=postgres ./tests/sql-local/executa.sh` (cal un PostgreSQL local de proves) | «TOTES LES PROVES DE SEGURETAT DE LA BASE DE DADES HAN PASSAT» |
| A3 | `python3 tests/e2e/servidor_proves.py 8765 &` i `python3 tests/e2e/proves_navegador.py` | «Resultat: 49/49 proves correctes» |
| A4 | `node tests/prova-seguretat-supabase.mjs` (amb `js/config.js` omplert) | «TOTES LES PROVES DE SEGURETAT HAN PASSAT» |
| A5 | `EMAIL=... PASSWORD=... node tests/prova-seguretat-supabase.mjs` | Igual que A4, amb les proves amb sessió |

### Què cobreix A1 (càlculs)
Format d'imports (12,00 €), dates DD/MM/AAAA, lectura de números amb coma o punt, hores («1 h 30 min»), arrodoniment a cèntims, setmana de dilluns a diumenge, CSV per a Excel (BOM, `;`, cometes, fórmules), escapament d'HTML, import de línies, totals d'intervenció i de treball, IVA, treball sense IVA, preu per client/general i que els canvis de tarifa no afecten registres antics, validació i restauració de còpies (sense duplicats, ordre correcte, òrfens).

### Què cobreix A2 (base de dades)
Execució doble de l'esquema (idempotent); només es pot crear un usuari; el visitant sense sessió no pot llegir ni inserir; un segon usuari no veu, no modifica, no esborra ni sobreescriu (upsert) les dades del primer; no es poden crear files a nom d'un altre; no es pot penjar un treball en un client d'un altre (clau forana composta); no es pot canviar el propietari d'una fila; validacions (nom buit, minuts negatius, més de 24 h, estat inventat, preu negatiu, quantitat 0, IVA > 100 %, treball inexistent); preu 0 € acceptat; esborrat en cascada.

### Què cobreix A3 (aplicació completa, Supabase simulat)
Inici de sessió (incorrecte i correcte), creació de la configuració inicial, apuntar treball amb client i treball nous, botons d'hores, material sense preu, totals en viu i del treball amb IVA, valors desats al servidor (NULL ≠ 0), memòria de materials amb últim preu, segona visita, doble clic sense duplicats, desar sense connexió, indicador de pendents, avís en tancar la pàgina, obrir l'app sense connexió, enviament automàtic en tornar la connexió, segon dispositiu, canvis de l'ordinador al mòbil, error del servidor i reintent, sessió caducada sense pèrdua de dades, completar preus, canvi d'estat, pendents de facturar agrupats, facturat/cobrat, resum del mes, CSV, impressió, còpia JSON sense identificadors interns, restauració sense duplicats i en compte buit, recuperació d'esborranys, protecció contra injecció d'HTML, avís en tancar sessió amb dades pendents, paperera, dades d'exemple, vista d'ordinador, cap error de JavaScript.

---

## 2. Proves manuals al mòbil (abans de començar)

### Accés
- ☐ M1. Obrir la web en una finestra privada → surt la pantalla d'inici de sessió (cap dada visible).
- ☐ M2. Contrasenya incorrecta → «El correu o la contrasenya no són correctes».
- ☐ M3. Entrar amb «Mantenir la sessió» marcat, tancar el navegador i tornar-lo a obrir → continua dins.
- ☐ M4. El gestor de contrasenyes del mòbil ofereix desar la contrasenya i després l'omple sol.
- ☐ M5. «He oblidat la contrasenya» → arriba el correu → l'enllaç obre la pantalla de contrasenya nova → es pot entrar amb la nova.
- ☐ M6. Configuració → Tancar la sessió → torna a la pantalla d'inici de sessió.

### Instal·lació
- ☐ M7. Android: menú ⋮ → Instal·lar l'aplicació → la icona surt a la pantalla d'inici i s'obre sense barra d'adreces.
- ☐ M8. iPhone: Safari → Compartir → Afegir a la pantalla d'inici → s'obre com a aplicació.

### Apuntar
- ☐ M9. Apuntar un treball complet (client nou, treball nou, 1 h 30 min, 2 materials) en menys d'un minut.
- ☐ M10. Els camps de quantitat, preu i hores obren el **teclat numèric**.
- ☐ M11. La data surt com a DD/MM/AAAA i tocant-la s'obre el calendari.
- ☐ M12. Un material ja utilitzat surt suggerit amb l'últim preu; el preu es pot canviar.
- ☐ M13. Material amb preu en blanc → «Preu pendent» (i l'inici avisa de materials sense preu).
- ☐ M14. Comprovar a mà un total: 1 h 30 min × 40 €/h = 60 €; 10 m × 1,20 € = 12 €; desplaçament 10 € → **82,00 €** sense IVA; amb 21 % → 17,22 € d'IVA i **99,22 €** de total.

### Sense connexió (modo avió)
- ☐ M15. Posar el mòbil en mode avió, apuntar una visita i desar → «Desat en aquest dispositiu», l'indicador diu «Sense connexió · 1 per enviar» i la visita porta «Pendent d'enviar».
- ☐ M16. Tancar l'aplicació i tornar-la a obrir en mode avió → s'obre i la visita hi és.
- ☐ M17. Treure el mode avió → en uns segons l'indicador passa a «Tot desat» i, a l'ordinador, la visita apareix.
- ☐ M18. Començar a apuntar, tancar l'aplicació sense desar, tornar-la a obrir → «Tens un treball a mig apuntar» → Recuperar.

### Ordinador de casa
- ☐ M19. Les dades apuntades al mòbil es veuen a l'ordinador.
- ☐ M20. Completar un preu pendent a l'ordinador → al mòbil desapareix l'avís.
- ☐ M21. Imprimir un treball i desar-lo en PDF: surten totes les visites, dates, hores, materials i totals.
- ☐ M22. Exportar a CSV i obrir-lo amb Excel: accents correctes, columnes separades, imports amb coma.

### Estats i resum
- ☐ M23. Canviar un treball a «Acabat, pendent de facturar» → surt a Pendents de facturar, agrupat pel client, i el número vermell de baix augmenta.
- ☐ M24. «Ja l'he facturat» → passa a «pendents de cobrar»; «Ja l'he cobrat» → desapareix dels pendents.
- ☐ M25. Resum: les hores d'avui, setmana i mes coincideixen amb el que s'ha apuntat. Triar dates concretes funciona.

### Protecció de dades
- ☐ M26. Eliminar una visita → va a la Paperera → Recuperar.
- ☐ M27. Arxivar un client amb imports pendents → avisa abans.
- ☐ M28. Canviar el preu general per hora → els treballs antics mantenen el seu import.
- ☐ M29. Descarregar una còpia de seguretat i restaurar-la → «No hi havia res a restaurar» (sense duplicats).

---

## 3. Proves de seguretat manuals (al tauler de Supabase)

- ☐ S1. **Table Editor**: cada taula mostra l'etiqueta **RLS enabled**.
- ☐ S2. **Authentication → Sign In / Providers**: *Allow new users to sign up* **desactivat**.
- ☐ S3. **Authentication → Users**: només hi ha **un** usuari.
- ☐ S4. A `js/config.js` del repositori de GitHub hi ha la clau `sb_publishable_…` (o `anon`), **mai** `sb_secret_…` ni `service_role`.
- ☐ S5. Executar a **SQL Editor**:
  ```sql
  select tablename, policyname, cmd, roles from pg_policies where schemaname = 'public' order by 1, 3;
  ```
  → 4 polítiques per taula (select, insert, update, delete), totes per al rol `authenticated`.
- ☐ S6. **Advisors → Security Advisor** (al tauler de Supabase): sense avisos crítics sobre aquestes taules.
- ☐ S7. Obrir la web, prémer F12 → *Application* → *Cache Storage*: només hi ha fitxers de l'aplicació (HTML, JS, CSS, icones), cap resposta de `supabase.co`.
