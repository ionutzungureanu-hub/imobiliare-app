import { getCasute } from '../firebase/firestore'
import { trimiteMesajCasuta } from './casuteService'

// Mesajele către clienți (facturi, note de calcul) pleacă din Comunicare, de pe adresa facturari@rentis.ro,
// cu logo și semnătură, și rămân în istoricul adresei. Adresa se configurează în Administrare → Adrese e-mail.
export const ADRESA_FACTURARI = 'facturari@rentis.ro'

async function dinFacturari({ toEmail, subiect, text }) {
  const casute = await getCasute()
  const c = casute.find(x => x.adresa === ADRESA_FACTURARI && x.activ !== false)
  if (!c) throw new Error(`Adresa ${ADRESA_FACTURARI} nu este configurată sau nu ai drept pe ea (Administrare → Adrese e-mail).`)
  if (!toEmail) throw new Error('Clientul nu are adresă de e-mail.')
  return trimiteMesajCasuta({ casutaId: c.id, catre: [toEmail], subiect, text })
}

// ── TRIMITE FACTURĂ PE EMAIL ───────────────────────────────────
export async function trimiteMail({ toEmail, toName, nrFactura, suma, scadenta, observatii }) {
  const text = [
    `Bună ziua${toName ? `, ${toName}` : ''},`,
    '',
    `Vă transmitem factura ${nrFactura}.`,
    '',
    `Sumă de plată: ${suma}`,
    scadenta ? `Scadență: ${scadenta}` : '',
    observatii ? `\n${observatii}` : '',
    '',
    'Vă mulțumim!',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n')
  return dinFacturari({ toEmail, subiect: `Factură ${nrFactura}`, text })
}

// ── TRIMITE MESAJ LIBER ────────────────────────────────────────
export async function trimiteMesaj({ toEmail, subiect, mesaj }) {
  return dinFacturari({ toEmail, subiect, text: mesaj })
}
