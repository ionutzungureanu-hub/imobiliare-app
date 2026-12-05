// Cartonașul lunar de consumuri: imagine PNG (WhatsApp), HTML (e-mail) și mesaj text cu linkuri.
// Culori și logo: cele ale aplicației. Imaginea se desenează direct pe <canvas>, fără biblioteci externe.

export const CULORI = {
  navy: '#14213D', navyDeep: '#0C1630', gold: '#B8975A', goldDark: '#8A6D3B', goldLight: '#D9BF8A',
  cream: '#F7F5F0', border: '#E8E3D8', text: '#1B1B1F', slate: '#6B6B70', white: '#FFFFFF',
}

// Contururi (viewBox 64×64), aceleași pentru imagine și pentru PNG-urile din public/cartonas/
export const ICOANE = {
  energie: ['M36 4 12 35h17l-3 25 26-35H34z'],
  gaz: ['M32 5C34 16 46 24 46 38A14 14 0 0 1 18 38C18 30 22 25 26 21C26 27 28 30 31 31C29 22 29 13 32 5Z'],
  apa: ['M32 6C32 6 14 28 14 40a18 18 0 0 0 36 0C50 28 32 6 32 6Z'],
  internet: ['M8 26a34 34 0 0 1 48 0', 'M16 35a22 22 0 0 1 32 0', 'M24 44a10 10 0 0 1 16 0', 'M32 52.5v.5'],
  telefonie: ['M20 6h24a4 4 0 0 1 4 4v44a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4Z', 'M28 50h8'],
  altul: ['M16 8h24l10 10v38H16Z', 'M40 8v10h10', 'M24 30h20', 'M24 40h20'],
}

const lei = (v) => (Number(v) || 0).toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Tipul utilității unui rând din fișă (rândurile vechi n-au tipServiciu salvat: îl deducem din denumire)
export function tipRand(r, facturi = []) {
  const f = r.facturaId ? facturi.find((x) => x.id === r.facturaId) : null
  const t = r.tipServiciu || f?.tipServiciu
  if (t && ICOANE[t]) return t
  const d = String(r.denumire || '').toLowerCase()
  if (d.includes('energie') || d.includes('curent') || d.includes('electric')) return 'energie'
  if (d.includes('gaz')) return 'gaz'
  if (d.includes('apă') || d.includes('apa')) return 'apa'
  if (d.includes('internet')) return 'internet'
  if (d.includes('telefon')) return 'telefonie'
  return 'altul'
}

// date = { adresa, subtitlu, luna, randuri: [{ tip, denumire, suma, link }], total }
export function dateCartonas({ adresa, spatiu, chirias, luna, randuri, total, linkuri = {}, facturi = [] }) {
  return {
    adresa: adresa || spatiu || 'Locație',
    subtitlu: [adresa && spatiu ? spatiu : '', chirias || '', `Consumuri ${luna}`].filter(Boolean).join(' · '),
    luna,
    randuri: randuri.map((r) => ({ tip: tipRand(r, facturi), denumire: r.denumire, suma: Number(String(r.suma ?? '').replace(',', '.')) || 0, link: linkuri[r.id] || '', detalii: r.detalii || [] })),
    total,
  }
}

const incarcaImagine = (src) => new Promise((ok, nu) => { const i = new Image(); i.onload = () => ok(i); i.onerror = nu; i.src = src })

function infasoara(ctx, text, latime) {
  const cuvinte = String(text).split(/\s+/)
  const linii = []
  let cur = ''
  for (const c of cuvinte) {
    const incerc = cur ? `${cur} ${c}` : c
    if (ctx.measureText(incerc).width <= latime || !cur) cur = incerc
    else { linii.push(cur); cur = c }
  }
  if (cur) linii.push(cur)
  return linii
}

// Desenează cartonașul (1080 px lățime, înălțime după conținut) și întoarce un Blob PNG.
export async function deseneazaPng(date, logoUrl) {
  const W = 1080, M = 72, FONT = 'Arial, Helvetica, sans-serif'
  const logo = await incarcImagineSigur(logoUrl)
  const mic = document.createElement('canvas').getContext('2d')
  mic.font = `bold 42px ${FONT}`
  const linAdresa = infasoara(mic, date.adresa, W - 2 * M)
  mic.font = `27px ${FONT}`
  const linSub = infasoara(mic, date.subtitlu, W - 2 * M)

  const HEADER = 190
  const inaltimi = date.randuri.map((r) => Math.max(104, 26 + 30 + (r.detalii.length + (r.link ? 1 : 0)) * 33 + 30))
  const yAdresa = HEADER + 62
  const yRanduri = yAdresa + linAdresa.length * 50 + linSub.length * 36 + 36
  const yTotal = yRanduri + inaltimi.reduce((a, b) => a + b, 0) + 24
  const FOOT = 150
  const H = Math.max(900, yTotal + 150 + 40 + FOOT)

  const c = document.createElement('canvas'); c.width = W; c.height = H
  const ctx = c.getContext('2d')
  ctx.fillStyle = CULORI.cream; ctx.fillRect(0, 0, W, H)

  // antet alb cu logo-ul (logo-ul are text bleumarin, deci stă pe fond deschis) și linie aurie
  ctx.fillStyle = CULORI.white; ctx.fillRect(0, 0, W, HEADER)
  ctx.fillStyle = CULORI.gold; ctx.fillRect(0, HEADER - 5, W, 5)
  if (logo) {
    const lw = 420, lh = lw * (logo.naturalHeight / logo.naturalWidth)
    ctx.drawImage(logo, (W - lw) / 2, (HEADER - 5 - lh) / 2, lw, lh)
  } else { ctx.fillStyle = CULORI.navy; ctx.font = `bold 64px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('RENTIS', W / 2, 115); ctx.textAlign = 'left' }

  // adresa + luna
  ctx.fillStyle = CULORI.navy; ctx.font = `bold 42px ${FONT}`; ctx.textBaseline = 'alphabetic'
  linAdresa.forEach((l, i) => ctx.fillText(l, M, yAdresa + 40 + i * 50))
  ctx.fillStyle = CULORI.slate; ctx.font = `27px ${FONT}`
  const ySub = yAdresa + linAdresa.length * 50 + 6
  linSub.forEach((l, i) => ctx.fillText(l, M, ySub + 24 + i * 36))

  // rânduri
  let y = yRanduri
  date.randuri.forEach((r, i) => {
    ctx.fillStyle = CULORI.border; ctx.fillRect(M, y, W - 2 * M, 2)
    ctx.save(); ctx.translate(M + 6, y + 22); ctx.scale(54 / 64, 54 / 64)
    ctx.strokeStyle = CULORI.gold; ctx.lineWidth = 4.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ;(ICOANE[r.tip] || ICOANE.altul).forEach((d) => ctx.stroke(new Path2D(d)))
    ctx.restore()
    const yn = y + 26 + 30
    ctx.fillStyle = CULORI.text; ctx.font = `bold 31px ${FONT}`
    ctx.fillText(r.denumire, M + 96, yn)
    let yl = yn + 34
    ctx.font = `24px ${FONT}`
    r.detalii.forEach((l) => { ctx.fillStyle = CULORI.slate; ctx.fillText(l, M + 96, yl); yl += 33 })
    if (r.link) { ctx.fillStyle = CULORI.goldDark; ctx.fillText('Vezi factura (link în mesaj)', M + 96, yl) }
    ctx.fillStyle = CULORI.navy; ctx.font = `bold 31px ${FONT}`; ctx.textAlign = 'right'
    ctx.fillText(`${lei(r.suma)} lei`, W - M, yn); ctx.textAlign = 'left'
    y += inaltimi[i]
  })

  // total
  ctx.fillStyle = CULORI.gold; ctx.fillRect(M, yTotal, W - 2 * M, 4)
  ctx.fillStyle = CULORI.slate; ctx.font = `24px ${FONT}`
  ctx.fillText('TOTAL DE PLATĂ', M, yTotal + 52)
  ctx.fillStyle = CULORI.navy; ctx.font = `bold 66px ${FONT}`
  ctx.fillText(`${lei(date.total)} lei`, M, yTotal + 126)

  // subsol
  ctx.fillStyle = CULORI.navyDeep; ctx.fillRect(0, H - FOOT, W, FOOT)
  ctx.fillStyle = CULORI.white; ctx.font = `25px ${FONT}`
  ctx.fillText('Pentru întrebări, răspundeți la acest mesaj.', M, H - FOOT + 62)
  ctx.fillStyle = CULORI.goldLight; ctx.font = `bold 27px ${FONT}`
  ctx.fillText('Rentis', M, H - FOOT + 108)

  return new Promise((ok, nu) => c.toBlob((b) => (b ? ok(b) : nu(new Error('Nu am putut genera imaginea.'))), 'image/png'))
}
const incarcImagineSigur = (src) => incarcaImagine(src).catch(() => null)

// Mesajul care însoțește imaginea: linkurile dintr-o imagine nu se apasă, deci le scriem și în text.
export function mesajCuLinkuri(date, intro = '') {
  const linii = date.randuri.map((r) => `• ${r.denumire}: ${lei(r.suma)} lei${(r.detalii || []).map((l) => `\n   ${l}`).join('')}${r.link ? `\n   Factura: ${r.link}` : ''}`)
  return [intro, `*${date.adresa}* – consumuri ${date.luna}`, '', ...linii, '', `*Total de plată: ${lei(date.total)} lei*`].filter((x, i) => i > 0 || x).join('\n')
}

// Mesajul scurt de la WhatsApp: doar linkurile facturilor (sumele sunt deja în imagine). Gol dacă niciun rând nu are link.
export function mesajDoarLinkuri(date) {
  const cu = date.randuri.filter((r) => r.link)
  return cu.length ? `Facturile: ${cu.map((r) => `${r.denumire} ${r.link}`).join(' · ')}` : ''
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// E-mail HTML (tabele + stiluri inline). `origin` = adresa aplicației, de unde se iau logo-ul și iconițele PNG.
export function htmlEmail(date, origin) {
  const F = 'font-family:Arial,Helvetica,sans-serif;'
  const rand = (r) => `
                <!-- RAND_START -->
                <tr>
                  <td width="46" valign="middle" style="width:46px;padding:16px 8px 16px 0;border-top:1px solid ${CULORI.border};"><img src="${origin}/cartonas/ico-${r.tip}.png" width="32" height="32" alt="" style="display:block;border:0;"></td>
                  <td valign="middle" style="padding:16px 8px;border-top:1px solid ${CULORI.border};">
                    <div style="${F}font-size:16px;line-height:22px;font-weight:bold;color:${CULORI.text};">${esc(r.denumire)}</div>${(r.detalii || []).map((l) => `
                    <div style="${F}font-size:13px;line-height:19px;color:${CULORI.slate};">${esc(l)}</div>`).join('')}${r.link ? `
                    <a href="${esc(r.link)}" style="display:inline-block;margin-top:4px;${F}font-size:14px;line-height:20px;color:${CULORI.goldDark};text-decoration:underline;">Vezi factura</a>` : ''}
                  </td>
                  <td align="right" valign="middle" style="padding:16px 0 16px 8px;border-top:1px solid ${CULORI.border};white-space:nowrap;"><div style="${F}font-size:17px;line-height:24px;font-weight:bold;color:${CULORI.navy};">${lei(r.suma)} lei</div></td>
                </tr>
                <!-- RAND_END -->`
  return `<!DOCTYPE html>
<html lang="ro"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Consumuri ${esc(date.luna)} – Rentis</title></head>
<body style="margin:0;padding:0;background-color:${CULORI.cream};${F}color:${CULORI.text};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;background-color:${CULORI.cream};"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0;background-color:${CULORI.white};border:1px solid ${CULORI.border};">
    <tr><td align="center" style="background-color:${CULORI.white};padding:22px 28px 18px 28px;border-bottom:3px solid ${CULORI.gold};"><img src="${origin}/logo-rentis.png" width="240" alt="Rentis – Intelligent Property Management" style="display:block;width:240px;max-width:100%;height:auto;border:0;"></td></tr>
    <tr><td style="background-color:${CULORI.cream};padding:28px 32px 16px 32px;">
      <div style="${F}font-size:25px;line-height:32px;font-weight:bold;color:${CULORI.navy};margin:0 0 7px 0;">${esc(date.adresa)}</div>
      <div style="${F}font-size:15px;line-height:22px;color:${CULORI.slate};">${esc(date.subtitlu)}</div>
    </td></tr>
    <tr><td style="background-color:${CULORI.cream};padding:0 32px 8px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;">${date.randuri.map(rand).join('')}
      </table>
    </td></tr>
    <tr><td style="background-color:${CULORI.cream};padding:12px 32px 28px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse;border-top:2px solid ${CULORI.gold};"><tr><td style="padding-top:18px;">
        <div style="${F}font-size:14px;line-height:20px;color:${CULORI.slate};">TOTAL DE PLATĂ</div>
        <div style="${F}font-size:32px;line-height:40px;font-weight:bold;color:${CULORI.navy};margin-top:4px;">${lei(date.total)} lei</div>
      </td></tr></table>
    </td></tr>
    <tr><td style="background-color:${CULORI.navyDeep};padding:20px 32px 22px 32px;">
      <div style="${F}font-size:14px;line-height:21px;color:${CULORI.white};">Pentru întrebări, răspundeți la acest mesaj.</div>
      <div style="${F}font-size:15px;line-height:22px;font-weight:bold;color:${CULORI.goldLight};margin-top:5px;">Rentis</div>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`
}
