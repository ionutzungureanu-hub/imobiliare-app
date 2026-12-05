import { useEffect, useMemo } from 'react'

// Un singur selector pentru „unde lucrez”: imobilele cu un singur spațiu (apartament, spațiu unitar) apar ca o intrare,
// iar imobilele cu mai multe spații apar ca grup cu spațiile lor. Când există o singură locație, se alege singură
// și în loc de listă apare adresa.
// onChange(imobilId, spatiuId); `marcate` = { [spatiuId]: true } pentru a pune un ● lângă anumite spații.
export default function SelectorLocatie({ imobile = [], spatii = [], spatiuId = '', onChange, placeholder = '— Alege locația —', marcate = null, style }) {
  const grupuri = useMemo(
    () => imobile.map((im) => ({ im, sp: spatii.filter((s) => s.imobilId === im.id) })).filter((g) => g.sp.length > 0),
    [imobile, spatii]
  )
  const optiuni = grupuri.flatMap((g) => g.sp.map((s) => ({ im: g.im, s })))
  const unica = optiuni.length === 1 ? optiuni[0] : null

  useEffect(() => {
    if (unica && spatiuId !== unica.s.id) onChange(unica.im.id, unica.s.id)
  }, [unica?.s.id, spatiuId])

  const alege = (id) => {
    const o = optiuni.find((x) => x.s.id === id)
    onChange(o ? o.im.id : '', o ? o.s.id : '')
  }
  const eticheta = (s, text) => `${text}${marcate?.[s.id] ? ' ●' : ''}`

  if (unica) {
    return (
      <div style={{ padding: '9px 12px', background: 'var(--blue-light, #E4E8F2)', borderRadius: 8, border: '1px solid var(--blue-mid, #C4CCE0)', fontSize: 13, fontWeight: 500, ...style }}>
        {unica.im.adresa ? `${unica.im.adresa} · ` : ''}{unica.s.denumire || unica.im.nume}
      </div>
    )
  }
  return (
    <select value={spatiuId || ''} onChange={(e) => alege(e.target.value)} style={{ width: '100%', ...style }}>
      <option value="">{placeholder}</option>
      {grupuri.map((g) => (g.sp.length === 1
        ? <option key={g.sp[0].id} value={g.sp[0].id}>{eticheta(g.sp[0], g.im.nume)}</option>
        : (
          <optgroup key={g.im.id} label={g.im.nume}>
            {g.sp.map((s) => <option key={s.id} value={s.id}>{eticheta(s, s.denumire)}</option>)}
          </optgroup>
        )))}
    </select>
  )
}
