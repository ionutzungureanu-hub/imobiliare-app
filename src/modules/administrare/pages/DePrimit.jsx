import { useMemo, useState } from 'react'
import { CATEGORII } from './LocuriConsum'
import { facturiLoc, stareLuna, frecventaLoc, etFrecventa, sugereaza, lunaCurenta, lunaMutata, numeLuna } from '../services/frecventaFacturi'
import FiltreRestrans from '../../../shared/components/FiltreRestrans'

const lei = (v) => (Number(v) || 0).toLocaleString('ro-RO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const zi = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('.')
const STARI = {
  primita: { et: 'Primită', cls: 'badge-green' },
  asteptata: { et: 'Așteptată', cls: 'badge-amber' },
  intarziata: { et: 'Întârziată', cls: 'badge-red' },
}

// Ce facturi trebuie să primești într-o lună, calculat din locurile de consum (frecvența din istoric sau setată) și din facturile primite.
export default function DePrimit({ locuri, facturi, imobile }) {
  const [luna, setLuna] = useState(lunaCurenta())
  const [fFurn, setFFurn] = useState('')
  const [fImob, setFImob] = useState('')
  const [fStare, setFStare] = useState('')
  const numeImobil = (id) => imobile.find(i => i.id === id)?.nume || '–'

  const randuri = useMemo(() => locuri
    .map(l => { const fl = facturiLoc(l, facturi); return { l, fl, ...stareLuna(l, fl, luna) } })
    .filter(r => r.asteptata), [locuri, facturi, luna])
  const furnizoriL = [...new Set(randuri.map(r => String(r.l.furnizor || 'Fără furnizor').trim()))].sort()
  const filtrate = randuri.filter(r => (!fFurn || String(r.l.furnizor || 'Fără furnizor').trim() === fFurn) && (!fImob || r.l.imobilId === fImob) && (!fStare || r.stare === fStare))
  const nr = (st) => filtrate.filter(r => r.stare === st).length
  const grupuri = furnizoriL.map(fz => ({ fz, l: filtrate.filter(r => String(r.l.furnizor || 'Fără furnizor').trim() === fz) })).filter(g => g.l.length)

  return (
    <>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <button className="btn btn-ghost btn-sm" onClick={() => setLuna(lunaMutata(luna, -1))}><i className="ti ti-chevron-left" /></button>
          <b style={{ minWidth: 130, textAlign: 'center', textTransform: 'capitalize' }}>{numeLuna(luna)}</b>
          <button className="btn btn-ghost btn-sm" onClick={() => setLuna(lunaMutata(luna, 1))}><i className="ti ti-chevron-right" /></button>
          {luna !== lunaCurenta() && <button className="btn btn-ghost btn-sm" onClick={() => setLuna(lunaCurenta())}>Luna curentă</button>}
        </div>
        <FiltreRestrans nr={[fFurn, fImob, fStare].filter(Boolean).length} onReset={() => { setFFurn(''); setFImob(''); setFStare('') }}>
        <select value={fFurn} onChange={e => setFFurn(e.target.value)}><option value="">Toți furnizorii</option>{furnizoriL.map(x => <option key={x}>{x}</option>)}</select>
        <select value={fImob} onChange={e => setFImob(e.target.value)}><option value="">Toate imobilele</option>{imobile.map(i => <option key={i.id} value={i.id}>{i.nume}</option>)}</select>
        <select value={fStare} onChange={e => setFStare(e.target.value)}><option value="">Toate stările</option>{Object.entries(STARI).map(([k, v]) => <option key={k} value={k}>{v.et}</option>)}</select>
        </FiltreRestrans>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <span className="badge badge-green">{nr('primita')} primite</span>
          <span className="badge badge-amber">{nr('asteptata')} așteptate</span>
          <span className="badge badge-red">{nr('intarziata')} întârziate</span>
        </span>
      </div>
      {grupuri.length === 0 && <div className="card"><div className="empty"><i className="ti ti-circle-check" /><p>Nicio factură așteptată în această lună. Adaugă locuri de consum în vederea „Locuri de consum”.</p></div></div>}
      {grupuri.map(g => (
        <div key={g.fz} className="card" style={{ marginBottom: 14 }}>
          <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <b>{g.fz}</b><span style={{ fontSize: 13, color: '#666' }}>{g.l.filter(r => r.stare === 'primita').length} din {g.l.length} primite</span>
          </div>
          <div style={{ overflowX: 'auto' }}><table className="tabel-carduri">
            <thead><tr><th>Imobil</th><th>Serviciu</th><th>Cod</th><th>Frecvență</th><th>Stare</th><th>Factura</th></tr></thead>
            <tbody>{g.l.sort((a, b) => numeImobil(a.l.imobilId).localeCompare(numeImobil(b.l.imobilId))).map(({ l, fl, stare, facturi: fp }) => (
              <tr key={l.id}>
                <td data-label="Imobil">{numeImobil(l.imobilId)}</td>
                <td data-label="Serviciu">{CATEGORII.find(c => c.k === l.categorie)?.et || '–'}</td>
                <td data-label="Cod" style={{ fontSize: 12 }}>{l.codLocConsum || l.pod || l.codClient || '–'}</td>
                <td data-label="Frecvență">{etFrecventa(frecventaLoc(l, fl))}{!l.frecventa && sugereaza(fl) && <small style={{ color: '#888' }}> · din istoric</small>}</td>
                <td data-label="Stare"><span className={`badge ${STARI[stare].cls}`}>{STARI[stare].et}</span></td>
                <td data-label="Factura" style={{ fontSize: 12 }}>{fp.length ? fp.map(f => <div key={f.id}>{zi(f.dataEmitere)} · {`${f.serie || ''} ${f.nrFactura || ''}`.trim() || '–'} · <b>{lei(f.totalCuTva)} lei</b></div>) : <span style={{ color: '#888' }}>{fl.length ? `ultima: ${zi(fl[fl.length - 1].dataEmitere)}` : 'fără istoric'}</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      ))}
    </>
  )
}
