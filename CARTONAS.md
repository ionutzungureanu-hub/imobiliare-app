# Cartonașul lunar de consumuri

În **Fișa lunii** → „Cartonaș cu linkuri către facturi” → **Pregătește cartonașul**.
Aplicația salvează fișa, creează linkuri publice către PDF-urile facturilor, desenează imaginea (logo, adresa locației, utilitate + sumă, total) și scrie mesajul cu linkuri.

- **Trimite pe WhatsApp**: imaginea + mesajul (pe telefon se deschide partajarea; pe calculator se descarcă imaginea și se deschide WhatsApp cu mesajul scris).
- **Copiază e-mail**: HTML cu stilul cartonașului, de lipit într-un mesaj nou din Gmail. **Descarcă HTML** dă același conținut ca fișier.
- Linkurile (`/.netlify/functions/factura-publica?t=…`) se deschid fără cont, sunt valabile 180 de zile și nu pot fi ghicite (token de 48 de caractere). PDF-ul rămâne în Storage, protejat de reguli; funcția doar trimite un URL scurt (10 minute) către el.
- Rândurile fără PDF salvat (de exemplu sumele introduse manual fără PDF atașat) apar în cartonaș fără link.
- La rândurile de Internet/Telefonie însumate din mai multe facturi, linkul duce la prima factură.

Fișiere noi: `src/modules/administrare/services/cartonas.js`, `netlify/functions/factura-link.mjs`, `netlify/functions/factura-publica.mjs`, `public/cartonas/ico-*.png` (iconițe pentru e-mail). Colecția `linkuri_factura` e accesibilă doar funcțiilor (regulile o blochează implicit).
