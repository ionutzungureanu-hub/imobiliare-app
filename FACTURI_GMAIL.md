# Import facturi din Gmail (Apps Script → Netlify → Claude → Firestore)

## Cum funcționează
1. Scriptul din contul `utilitatioasiu@gmail.com` caută zilnic mailurile de la furnizori cu PDF atașat (doar citire).
2. Trimite fiecare PDF nou către `/.netlify/functions/facturi-primeste-background`, protejat cu un secret.
3. Funcția îl dă lui Claude (Haiku, apoi Sonnet dacă validarea nu iese OK), validează în cod și scrie în `facturi/{furnizor_seriaNr}`.
4. Dedublare: același mesaj+atașament nu se procesează de două ori, iar documentul are ID din furnizor+serie+număr.
5. Factura se leagă de imobil după cod loc de consum, POD sau cod client (din pagina Locuri de consum). Dacă nu găsește, rămâne cu `imobilId: null` (vizibilă doar adminului).
6. Erorile se scriu în `facturi_erori` (doar admin).

## Instalare
**A. Netlify → Site configuration → Environment variables**
- `FACTURI_SECRET` = o parolă lungă la întâmplare (minim 32 caractere). Scope: Functions. Marchează „Contains secret values”.
- (Există deja `ANTHROPIC_API_KEY`, `FIREBASE_*`.)
- După încărcarea arhivei pe GitHub, așteaptă deploy-ul.

**B. Firebase → Firestore → Rules:** publică `firestore.rules` din arhivă.

**C. Apps Script** (în contul utilitatioasiu@gmail.com)
1. script.google.com → New project → denumește `Rentis facturi`.
2. Project Settings → bifează „Show appsscript.json manifest file”. Înlocuiește conținutul `appsscript.json` cu cel din `apps-script/appsscript.json`.
3. Înlocuiește `Code.gs` cu `apps-script/Code.gs`.
4. În stânga, lângă **Services**, apasă **+** → alege **Gmail API** (v1), identificator `Gmail` → **Add**.
5. Project Settings → Script properties → Add: `RENTIS_SECRET` = același secret ca în Netlify.
6. Rulează `verificaLegatura` (Run). La prima rulare apare autorizarea: Review permissions → alege contul → „Advanced” → „Go to Rentis facturi (unsafe)” → Allow. Ecranul de permisiuni trebuie să spună doar „View your email messages and settings” (citire). Dacă vezi „Read, compose, send, and permanently delete”, NU aproba.
7. Rulează `ruleazaTest` (trimite cel mult 2 facturi) și verifică în aplicație.
8. Rulează `instaleazaDeclansator` o singură dată.

## D. Import din aplicație (butonul „Importă acum")
1. În Apps Script: înlocuiește Code.gs și appsscript.json cu cele noi, salvează.
2. **Deploy → New deployment → Web app** · Execute as: **Me** · Who has access: **Anyone** → Deploy. Aprobă permisiunile (doar citire Gmail). Copiază **Web app URL** (se termină cu `/exec`).
3. Netlify → Environment variables → adaugă `APPS_SCRIPT_URL` = acel URL. Redeploy.
4. Publică `firestore.rules` în Firebase.
5. Rentis → Ciclul lunar → „Facturi utilități (e-mail)" → alege perioada → „Importă acum".
La modificări ulterioare ale Code.gs: Deploy → Manage deployments → editează → Version: New version.

## E. Facturi primite fără PDF (Digi, E.ON)
Mesajele al căror subiect conține „factur…” și nu au PDF (ex. „Factura Digi a fost emisa”, „Factura ta E.ON a fost emisă”, inclusiv redirecționate) sunt citite din text: Claude extrage furnizorul, seria/numărul, suma, scadența și codul clientului. La Digi cu mai multe facturi în același mail se creează câte o înregistrare. Aceste facturi intră mereu „de verificat” și nu au PDF original. Pentru legarea de imobil, adaugă la „Locuri de consum” codul de client (Digi 42411711, E.ON 1001524974).
După actualizare: în Apps Script înlocuiește Code.gs, rulează `ruleazaTest`; mesajele vechi se iau cu perioada aleasă din Rentis.
