import { useState } from 'react'
import { auth } from '../../../shared/firebase/config'

const MAX = 3_500_000
const citesteB64 = (f) => new Promise((ok, no) => {
  const fr = new FileReader()
  fr.onload = () => ok(String(fr.result).split(',')[1])
  fr.onerror = no
  fr.readAsDataURL(f)
})

// Pagină de TEST (doar administrator): extrage datele din PDF-uri de facturi, fără să scrie nimic în baza de date.
export default function FacturiTest() {
  const [rez, setRez] = useState([])
  const [model, setModel] = useState('claude-haiku-5-5')
  const [lucru, setLucru] = useState(false)

  const reincearca = async (i) => {
    setLucru(true)
    const f = rez[i].fisier
    try {
      const idToken = await auth.currentUser.getIdToken()
      const r = await fetch('/.netlify/functions/facturi-extrage', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken, pdfBase64: await citesteB64(f), numeFisier: f.name, model: 'claude-sonnet-5-5' }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || `Eroare ${r.status}`)
      setRez((x) => x.map((y, j) => (j === i ? { nume: f.name, fisier: f, ...d } : y)))
    } catch (e) { setRez((x) => x.map((y, j) => (j === i ? { ...y, eroare: e.message } : y))) }
    setLucru(false)
  }

  const ruleaza = async (fisiere) => {
    setLucru(true)
    for (const f of fisiere) {
      let rand = { nume: f.name, fisier: f }
      try {
        if (f.size > MAX) throw new Error('Fișier prea mare (max 3,5 MB).')
        const idToken = await auth.currentUser.getIdToken()
        const r = await fetch('/.netlify/functions/facturi-extrage', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken, pdfBase64: await citesteB64(f), numeFisier: f.name, model }),
        })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || `Eroare ${r.status}`)
        rand = { ...rand, ...d }
      } catch (e) { rand.eroare = e.message }
      setRez((x) => [...x, rand])
    }
    setLucru(false)
  }

  const th = { textAlign: 'left', padding: '6px 8px', borderBottom: '1px solid #ddd', fontSize: 12, whiteSpace: 'nowrap' }
  const td = { padding: '6px 8px', borderBottom: '1px solid #eee', fontSize: 13, verticalAlign: 'top' }
  return (
    <div style={{ padding: 16, maxWidth: 1200 }}>
      <h2>Test extragere facturi</h2>
      <p style={{ color: '#666' }}>Alege PDF-uri de facturi. Nu se salvează nimic. Costul e sub 1 cent pe factură cu Haiku.</p>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', margin: '12px 0' }}>
        <input type="file" accept="application/pdf" multiple disabled={lucru} onChange={(e) => { ruleaza([...e.target.files]); e.target.value = '' }} />
        <select value={model} onChange={(e) => setModel(e.target.value)}>
          <option value="claude-haiku-5-5">Haiku 5.5 (ieftin)</option>
          <option value="claude-sonnet-5-5">Sonnet 5.5 (mai precis)</option>
        </select>
        {lucru && <span>Se procesează…</span>}
        {rez.length > 0 && <button onClick={() => setRez([])}>Golește</button>}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr>{['Fișier', 'Furnizor', 'Tip', 'Nr. factură', 'Emisă', 'Perioadă', 'Index vechi→nou', 'Consum', 'Preț final (lei/kWh sau mc)', 'Total', 'Loc consum / POD', 'Stare', 'Model'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {rez.map((x, i) => {
              if (x.eroare) return <tr key={i}><td style={td}>{x.nume}</td><td style={{ ...td, color: '#b00020' }} colSpan={12}>{x.eroare}</td></tr>
              const f = x.rezultat; const v = f.validare
              return (
                <tr key={i}>
                  <td style={td}>{x.nume}</td><td style={td}>{f.furnizor}</td><td style={td}>{f.tipServiciu}{f.tipFactura && f.tipFactura !== 'normala' ? ` (${f.tipFactura})` : ''}</td>
                  <td style={td}>{f.serie || ''} {f.nrFactura}</td><td style={td}>{f.dataEmitere}</td><td style={td}>{f.perioadaDe || '–'} → {f.perioadaPana || '–'}</td>
                  <td style={td}>{f.indexVechi ?? '–'} → {f.indexNou ?? '–'}{f.tipIndex ? ` (${f.tipIndex})` : ''}</td>
                  <td style={td}>{f.consum ?? '–'} {f.unitateConsum || ''}{f.consumKwh ? ` · ${f.consumKwh} kWh` : ''}</td>
                  <td style={td}>{f.pretFinalCuTva ?? '–'}{f.pretEnergieFaraTva ? <div style={{ fontSize: 12, color: '#666' }}>energie fără TVA: {f.pretEnergieFaraTva}</div> : null}</td><td style={td}>{f.totalCuTva} lei</td>
                  <td style={td}>{f.locConsum?.cod || '–'}<br />{f.locConsum?.pod || ''}</td>
                  <td style={{ ...td, color: v.stare === 'OK' ? '#0a7a3b' : '#b45309' }}><b>{v.stare === 'OK' ? 'OK' : 'De verificat'}</b>{v.motive.map((m) => <div key={m} style={{ fontSize: 12 }}>{m}</div>)}{f.observatii ? <div style={{ fontSize: 12, color: '#666' }}>{f.observatii}</div> : null}</td>
                  <td style={td}>{x.model?.replace('claude-', '')}{v.stare !== 'OK' && x.model !== 'claude-sonnet-5-5' ? <div><button disabled={lucru} onClick={() => reincearca(i)}>Reîncearcă cu Sonnet</button></div> : null}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
