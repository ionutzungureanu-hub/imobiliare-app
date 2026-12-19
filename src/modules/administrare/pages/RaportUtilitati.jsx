import { useEffect, useMemo, useState } from 'react'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { useImobile } from '../../../shared/hooks/useImobile'
import { getFacturiUtilitati, getLocuriConsum } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import { CATEGORII } from './LocuriConsum'
import { SceletTabel } from '../../../shared/components/Schelet'

const LUNI = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec']
const nr = (v, z = 0) => (Number(v) || 0).toLocaleString('ro-RO', { minimumFractionDigits: z, maximumFractionDigits: z })
const esteCorectie = (f) => f.tipFactura === 'regularizare' || f.tipFactura === 'storno'
const CATEG = [...CATEGORII, { k: 'altul', et: 'Altele', ic: 'ti-file' }]
const UNITATE = { energie: 'kWh', gaz: 'mc', apa: 'mc' }
const zi = (iso) => (iso ? iso.split('-').reverse().join('.') : '–')

// Istoric facturi de utilități: pe imobil, pe lună, pe categorie (din facturile primite pe e-mail)
export default function RaportUtilitati() {
  const toast = useToast()
  const { isAdmin } = useAuth()
  const { imobile } = useImobile()
  const [facturi, setFacturi] = useState([])
  const [locuri, setLocuri] = useState([])
  const [loading, setLoading] = useState(true)
  const [an, setAn] = useState(new Date().getFullYear())
  const [fImobil, setFImobil] = useState('')
  const [metrica, setMetrica] = useState('cost') // cost | consum | pret
  const [dupa, setDupa] = useState('perioada') // perioada | emitere
  const [sel, setSel] = useState(null) // { imobilId, categ, luna }

  useEffect(() => {
    (async () => {
      setLoading(true)
      try {
        const [f, l] = await Promise.all([getFacturiUtilitati(), getLocuriConsum()])
        setFacturi(f); setLocuri(l)
      } catch (e) { toast(mesajEroare(e, 'Încărcare facturi'), 'error') }
      setLoading(false)
    })()
  }, [imobile.length])

  const categLoc = useMemo(() => Object.fromEntries(locuri.map((l) => [l.id, l.categorie])), [locuri])
  const lunaDe = (f) => String((dupa === 'perioada' ? (f.perioadaPana || f.perioadaDe) : null) || f.dataEmitere || '').slice(0, 7)
  const categDe = (f) => categLoc[f.locConsumId] || (['energie', 'gaz', 'apa', 'internet', 'telefonie'].includes(f.tipServiciu) ? f.tipServiciu : 'altul')

  // agregare: imobil → categorie → luna(1..12) → { cost, consum, costNormal, consumNormal, facturi[] }
  const agreg = useMemo(() => {
    const m = {}
    for (const f of facturi) {
      if (!f.imobilId) continue
      const l = lunaDe(f)
      if (!l.startsWith(`${an}-`)) continue
      const luna = Number(l.slice(5, 7)); if (!luna) continue
      const c = categDe(f)
      const cel = (((m[f.imobilId] ||= {})[c] ||= {})[luna] ||= { cost: 0, consum: 0, costN: 0, consumN: 0, corectii: 0, facturi: [] })
      const total = Number(f.totalCuTva) || 0
      const consum = c === 'gaz' || c === 'energie' || c === 'apa' ? Number(f.consum) || 0 : 0
      cel.cost += total; cel.consum += consum
      if (esteCorectie(f)) cel.corectii++; else { cel.costN += total; cel.consumN += consum }
      cel.facturi.push(f)
    }
    return m
  }, [facturi, an, dupa, categLoc])

  const fara = facturi.filter((f) => !f.imobilId).length
  const valoare = (cel) => {
    if (!cel) return null
    if (metrica === 'cost') return cel.cost
    if (metrica === 'consum') return cel.consum
    return cel.consumN > 0 ? cel.costN / cel.consumN : null
  }
  const fmtV = (v, categ) => (v === null ? '' : metrica === 'pret' ? nr(v, 3) : metrica === 'cost' ? nr(v, 2) : nr(v, 0))
  const unit = (categ) => metrica === 'cost' ? 'lei' : metrica === 'consum' ? (UNITATE[categ] || '') : `lei/${UNITATE[categ] || ''}`

  const exportCsv = () => {
    const rows = [['Imobil', 'Categorie', 'Luna', 'Cost (lei)', 'Consum', 'Unitate', 'Nr. facturi']]
    for (const im of imobile.filter((i) => !fImobil || i.id === fImobil)) {
      for (const c of CATEG) for (let l = 1; l <= 12; l++) {
        const cel = agreg[im.id]?.[c.k]?.[l]; if (!cel) continue
        rows.push([im.nume, c.et, `${an}-${String(l).padStart(2, '0')}`, cel.cost.toFixed(2).replace('.', ','), String(cel.consum).replace('.', ','), UNITATE[c.k] || '', cel.facturi.length])
      }
    }
    const csv = '﻿' + rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = `istoric-utilitati-${an}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }

  const imobileVizibile = imobile.filter((i) => !fImobil || i.id === fImobil)
  const th = { textAlign: 'right', padding: '6px 8px', fontSize: 12, whiteSpace: 'nowrap' }
  const ani = [0, 1, 2, 3].map((i) => new Date().getFullYear() - i)

  return (
    <>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <select value={an} onChange={(e) => setAn(Number(e.target.value))}>{ani.map((a) => <option key={a} value={a}>{a}</option>)}</select>
        <select value={fImobil} onChange={(e) => setFImobil(e.target.value)}>
          <option value="">Toate imobilele</option>{imobile.map((i) => <option key={i.id} value={i.id}>{i.nume}</option>)}
        </select>
        <select value={metrica} onChange={(e) => setMetrica(e.target.value)}>
          <option value="cost">Cost (lei, cu TVA)</option>
          <option value="consum">Consum (kWh / mc)</option>
          <option value="pret">Cost mediu pe unitate</option>
        </select>
        <select value={dupa} onChange={(e) => setDupa(e.target.value)}>
          <option value="perioada">Lună după perioada facturată</option>
          <option value="emitere">Lună după data emiterii</option>
        </select>
        <button className="btn btn-ghost btn-sm" onClick={exportCsv}><i className="ti ti-download" /> Export CSV</button>
      </div>

      {loading ? <SceletTabel randuri={6} coloane={5} /> : (
        <>
          {isAdmin && fara > 0 && <div style={{ marginBottom: 12, fontSize: 13, color: '#a15c00' }}>⚠ {fara} facturi nu sunt atribuite unui imobil și nu apar aici. Le atribui din „Facturi utilități (e-mail)".</div>}
          {imobileVizibile.map((im) => {
            const dateIm = agreg[im.id] || {}
            const categorii = CATEG.filter((c) => dateIm[c.k] || c.k !== 'altul')
            const totalLuna = (l) => Object.values(dateIm).reduce((s, perLuna) => s + (perLuna[l]?.cost || 0), 0)
            return (
              <div key={im.id} className="card" style={{ marginBottom: 16, overflowX: 'auto' }}>
                <div className="card-header"><b>{im.nume}</b></div>
                <table style={{ minWidth: 900 }}>
                  <thead><tr>
                    <th style={{ ...th, textAlign: 'left' }}>Categorie</th>
                    {LUNI.map((l) => <th key={l} style={th}>{l}</th>)}
                    <th style={th}>Total {an}</th>
                  </tr></thead>
                  <tbody>
                    {categorii.map((c) => {
                      const perLuna = dateIm[c.k] || {}
                      const valori = Object.values(perLuna).map(valoare).filter((v) => v !== null && v > 0)
                      const max = Math.max(0, ...valori)
                      const totCost = Object.values(perLuna).reduce((s, x) => s + x.cost, 0)
                      const totConsum = Object.values(perLuna).reduce((s, x) => s + x.consum, 0)
                      return (
                        <tr key={c.k}>
                          <td style={{ whiteSpace: 'nowrap' }}><i className={`ti ${c.ic}`} /> {c.et}</td>
                          {LUNI.map((_, i) => {
                            const cel = perLuna[i + 1]
                            const v = valoare(cel)
                            const intens = max > 0 && v > 0 ? 0.08 + 0.32 * (v / max) : 0
                            const activ = sel && sel.imobilId === im.id && sel.categ === c.k && sel.luna === i + 1
                            return (
                              <td key={i} onClick={() => cel && setSel(activ ? null : { imobilId: im.id, categ: c.k, luna: i + 1 })}
                                style={{ textAlign: 'right', cursor: cel ? 'pointer' : 'default', background: activ ? '#dbe7f7' : intens ? `rgba(31,58,95,${intens})` : undefined, whiteSpace: 'nowrap' }}
                                title={cel ? `${cel.facturi.length} factură/facturi` : ''}>
                                {cel ? <>{fmtV(v, c.k) || '–'}{cel.corectii > 0 && <sup title="Include regularizări/storno"> ✱</sup>}</> : ''}
                              </td>
                            )
                          })}
                          <td style={{ textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {metrica === 'cost' ? nr(totCost, 2) : metrica === 'consum' ? (totConsum ? nr(totConsum) : '–') : '–'}
                          </td>
                        </tr>
                      )
                    })}
                    {metrica === 'cost' && (
                      <tr style={{ fontWeight: 700, borderTop: '2px solid #ccc' }}>
                        <td>Total lună</td>
                        {LUNI.map((_, i) => <td key={i} style={{ textAlign: 'right' }}>{totalLuna(i + 1) ? nr(totalLuna(i + 1), 2) : ''}</td>)}
                        <td style={{ textAlign: 'right' }}>{nr(LUNI.reduce((s, _, i) => s + totalLuna(i + 1), 0), 2)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                <div style={{ padding: '6px 12px', fontSize: 12, color: '#777' }}>
                  Unitate: {metrica === 'cost' ? 'lei cu TVA' : metrica === 'consum' ? 'kWh (energie), mc (gaz, apă)' : 'lei per kWh / mc'}. ✱ = include regularizări sau storno (la „cost mediu" acestea sunt excluse). Click pe o lună pentru facturi.
                </div>
                {sel && sel.imobilId === im.id && (() => {
                  const cel = agreg[im.id]?.[sel.categ]?.[sel.luna]
                  if (!cel) return null
                  return (
                    <div style={{ padding: 12, background: '#f8f9fb', borderTop: '1px solid #eee' }}>
                      <b>{CATEG.find((c) => c.k === sel.categ)?.et} · {LUNI[sel.luna - 1]} {an}</b>
                      <table style={{ marginTop: 6, fontSize: 13 }}>
                        <thead><tr><th>Emisă</th><th>Furnizor</th><th>Nr. factură</th><th>Perioadă</th><th>Consum</th><th style={{ textAlign: 'right' }}>Total (lei)</th><th>Tip</th></tr></thead>
                        <tbody>
                          {cel.facturi.map((f) => (
                            <tr key={f.id}>
                              <td>{zi(f.dataEmitere)}</td><td>{f.furnizor}</td><td>{[f.serie, f.nrFactura].filter(Boolean).join(' ') || f.idFactura || '–'}</td>
                              <td>{zi(f.perioadaDe)} – {zi(f.perioadaPana)}</td><td>{f.consum != null ? `${nr(f.consum, 2)} ${f.unitateConsum || ''}` : '–'}</td>
                              <td style={{ textAlign: 'right' }}>{nr(f.totalCuTva, 2)}</td><td>{esteCorectie(f) ? f.tipFactura : 'normală'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                })()}
              </div>
            )
          })}
          {imobileVizibile.length === 0 && <div className="card"><div className="empty"><p>Niciun imobil disponibil.</p></div></div>}
        </>
      )}
    </>
  )
}
