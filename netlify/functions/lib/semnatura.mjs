// Cartonașul de semnătură adăugat automat la mesajele din Comunicare.
// Folosit și de funcția server (trimitere), și de previzualizarea din Administrare — același aspect în ambele locuri.
export const SEMN_CID = 'logo-semnatura'

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const curat = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200)
const linkSite = (s) => { const t = curat(s); return !t ? '' : /^https?:\/\//i.test(t) ? t : `https://${t}` }

// semn: { nume, functie, telefon, site } · logoSrc: „cid:…” (la trimitere) sau data URL (previzualizare) · adresa: adresa căsuței
export function semnaturaHtml({ semn = {}, adresa = '', logoSrc = '' }) {
  const nume = curat(semn.nume), functie = curat(semn.functie), tel = curat(semn.telefon), site = curat(semn.site)
  const rand = (h, st = '') => `<div style="${st}">${h}</div>`
  const date = [
    nume && rand(esc(nume), 'font-size:15px;font-weight:bold;color:#1F2A44'),
    functie && rand(esc(functie), 'color:#6B7280'),
    (tel || adresa || site) && '<div style="height:6px"></div>',
    tel && rand(`Tel: <a href="tel:${esc(tel.replace(/[^\d+]/g, ''))}" style="color:#2A2A30;text-decoration:none">${esc(tel)}</a>`),
    adresa && rand(`E-mail: <a href="mailto:${esc(adresa)}" style="color:#2A2A30;text-decoration:none">${esc(adresa)}</a>`),
    site && rand(`<a href="${esc(linkSite(site))}" style="color:#B8860B;text-decoration:none">${esc(site)}</a>`),
  ].filter(Boolean).join('')
  const logo = logoSrc ? `<td style="padding-right:16px;vertical-align:middle"><img src="${esc(logoSrc)}" alt="" style="display:block;max-width:150px;max-height:70px"></td>` : ''
  return `<table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:22px;border-top:2px solid #B8860B;padding-top:12px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#2A2A30"><tr>${logo}<td style="vertical-align:middle">${date}</td></tr></table>`
}

export function semnaturaText({ semn = {}, adresa = '' }) {
  const l = [curat(semn.nume), curat(semn.functie), curat(semn.telefon) && `Tel: ${curat(semn.telefon)}`, adresa && `E-mail: ${adresa}`, curat(semn.site)].filter(Boolean)
  return l.length ? `\n\n--\n${l.join('\n')}` : ''
}

// data URL de imagine permis pentru logo (PNG/JPEG/GIF, maximum ~300 KB)
export function logoDinDataUrl(url) {
  const m = /^data:(image\/(?:png|jpeg|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(url || ''))
  if (!m || m[2].length > 400000) return null
  return { tip: m[1], base64: m[2], ext: m[1] === 'image/png' ? 'png' : m[1] === 'image/gif' ? 'gif' : 'jpg' }
}
