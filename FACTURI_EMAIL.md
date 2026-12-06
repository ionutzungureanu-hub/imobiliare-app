# Facturi prin e-mail direct (utilitati@rentis.ro → Rentis)

Fără Gmail și fără Apps Script: Cloudflare trimite fiecare mesaj primit la `utilitati@rentis.ro` către funcția `email-primeste`, care citește mesajul și îl dă aceleiași procesări ca importul din Gmail (aceleași reguli: expeditori și subiecte ignorate din „Setări import”, PDF atașat sau „factur” în subiect, dedublare, legare de loc de consum).

Dacă expeditorul nu e în lista de expeditori, mesajul nu se procesează, dar apare o intrare în erorile importului (adaugă domeniul la furnizor sau la Setări import).

## Instalare (o singură dată)
Netlify nu are nimic nou de setat: se folosește același `FACTURI_SECRET`.

1. **Cloudflare → Workers & Pages → Create → Create Worker** → denumește `rentis-email` → Deploy → Edit code → lipește conținutul din `cloudflare/email-worker.js` → Deploy.
2. Worker → **Settings → Variables and Secrets** → adaugă:
   - `RENTIS_SECRET` (tip Secret) = valoarea `FACTURI_SECRET` din Netlify
   - `RENTIS_URL` (tip Text) = `https://imobiliare-app.netlify.app/.netlify/functions/email-primeste`
   - `COPIE_LA` (tip Text, recomandat la început) = `utilitatioasiu@gmail.com` (copie de siguranță)
3. **Email → Email Routing → Routing rules** → regula `utilitati@rentis.ro` → Edit → Action: **Send to a Worker** → `rentis-email` → Save.
4. Trimite un mesaj de test (de la un furnizor sau redirecționat) și verifică în Rentis → Facturi utilități.

Când facturile intră corect, șterge variabila `COPIE_LA` și oprește scriptul Apps Script (declanșatorul zilnic).

## Comunicare (office@rentis.ro etc.)
Adresele de corespondență se adaugă în Rentis → Administrare → **Adrese e-mail**, unde administratorul bifează cine le poate vedea. Mesajele primite apar în meniul **Comunicare**.
- Primire: în Cloudflare → Email Routing → Routing rules, adresa (ex. `office@rentis.ro`) are acțiunea **Send to a Worker → rentis-email** (același Worker ca la facturi; funcția alege după destinatar).
- Trimitere: prin Resend (`RESEND_API_KEY` în Netlify; domeniul `rentis.ro` verificat în Resend).
- Mesajele de la adresele de comunicare NU se copiază la Gmail (copia `COPIE_LA` e doar pentru `utilitati@`).
