# Cartonașul lunar de consumuri

În **Registru lunar** → „Cartonaș cu linkuri către facturi” → **Pregătește cartonașul**.
Aplicația salvează fișa, creează linkuri publice către PDF-urile facturilor, desenează imaginea (logo, adresa locației, utilitate + sumă, total) și scrie mesajul cu linkuri.

- **Trimite pe WhatsApp**: imaginea + mesajul (pe telefon se deschide partajarea; pe calculator se descarcă imaginea și se deschide WhatsApp cu mesajul scris).
- **Copiază e-mail**: HTML cu stilul cartonașului, de lipit într-un mesaj nou din Gmail. **Descarcă HTML** dă același conținut ca fișier.
- Linkurile (`/.netlify/functions/factura-publica?t=…`) se deschid fără cont, sunt valabile 180 de zile și nu pot fi ghicite (token de 48 de caractere). PDF-ul rămâne în Storage, protejat de reguli; funcția doar trimite un URL scurt (10 minute) către el.
- Rândurile fără PDF salvat (de exemplu sumele introduse manual fără PDF atașat) apar în cartonaș fără link.
- La rândurile de Internet/Telefonie însumate din mai multe facturi, linkul duce la prima factură.

Fișiere noi: `src/modules/administrare/services/cartonas.js`, `netlify/functions/factura-link.mjs`, `netlify/functions/factura-publica.mjs`, `public/cartonas/ico-*.png` (iconițe pentru e-mail). Colecția `linkuri_factura` e accesibilă doar funcțiilor (regulile o blochează implicit).

## Calcul în Registrul lunar și setări cartonaș

- Fiecare rând arată „Din factură”: index vechi → nou, consum, preț unitar cu TVA, total factură.
- **Suma e editabilă** pe orice rând. Dacă diferă de factură apare „modificat”, iar „Revino la factură” o readuce.
- **Consum propriu** (energie, gaz): indexurile subcontorului. Indexul vechi se preia din ultima fișă marcată „Am trimis” a spațiului (oricâte luni în urmă; se poate corecta), iar suma = consum propriu × preț unitar. La gaz: mc × PCS × preț (lei/kWh). Fără preț în factură, suma se introduce manual.
- **Sumele fixe** (Internet, Telefonie, apă) au doar câmpul de sumă.
- **Administrare → Cartonaș consumuri**: pe fiecare tip de utilitate se bifează ce apare sub utilitate (consum și preț, indexuri, furnizor, perioadă). Există setări implicite și excepții pe spațiu (în Firestore: `config/cartonas`, citibil de personal, scris doar de administrator). Totalul și linkul facturii apar mereu.
- PDF-ul Registrului lunar afișează consumul propriu când există.
