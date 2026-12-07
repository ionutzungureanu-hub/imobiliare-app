# Rentis

Aplicație internă pentru administrarea proprietăților: clienți și contracte, facturare (FGO), utilități, facturi primite de la furnizori, plăți, documente și comunicare pe e-mail.

## Stack

- **React 18 + Vite 5** — frontend
- **Firebase** — Auth, Firestore, Storage
- **Netlify** — hosting și funcții server (`netlify/functions`); deploy automat din `main`
- **Cloudflare** — DNS și Email Routing pentru `rentis.ro`; Email Worker (`cloudflare/email-worker.js`)
- **Resend** — trimiterea e-mailurilor din aplicație
- **FGO** — emiterea facturilor (configurat în aplicație)

## Fluxuri principale

- **Facturi de la furnizori:** furnizorii trimit la `utilitati@rentis.ro` → Cloudflare Email Worker → `email-primeste` → coadă de extragere (PDF → date) → Facturi utilități. Detalii în `FACTURI_EMAIL.md`.
- **Comunicare:** adresele `@rentis.ro` (office@, utilitati@, facturari@ …) se adaugă din Administrare → Adrese e-mail, cu drepturi de vizualizare pe persoană. Mesajele primite ajung prin același Worker; cele trimise pleacă prin Resend, cu semnătură și logo.
- **Furnizori:** locurile de consum sunt sursa unică (furnizor + imobil + cod + frecvență + plătitor); vederile „De primit” și „De plătit” se calculează din ele.
- **Arhivă documente:** documente pe client, imobil, firmă emitentă și furnizor; pot fi atașate în mesaje, iar atașamentele primite se pot salva în arhivă.

## Setup local

```bash
cp .env.example .env   # completează valorile Firebase
npm install
npm run dev
npm test               # teste pentru extragere și fișa PDF
```

## Variabile de mediu

Vezi `.env.example`. Variabilele `VITE_*` sunt pentru aplicație; cele pentru funcțiile server (Firebase Admin, `FACTURI_SECRET`, `RESEND_API_KEY`, `ANTHROPIC_API_KEY`) se setează doar în Netlify.

## Deploy

1. Se lucrează pe ramuri; PR spre `main`.
2. Netlify construiește (`npm run build`, publish `dist`) și publică automat după merge.
3. Regulile Firebase se publică manual din consolă: `firestore.rules` (Firestore → Rules) și `storage.rules` (Storage → Rules).

## Fișiere utile

- `FACTURI_EMAIL.md` — recepția facturilor și Comunicare (Cloudflare + Resend)
- `FACTURI_GMAIL.md`, `apps-script/` — traseul vechi prin Gmail, păstrat cât timp rulează în paralel
- `CARTONAS.md` — cartonașul lunar de consumuri
