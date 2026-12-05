import { useEffect, useMemo, useState } from 'react'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useImobile } from '../../../shared/hooks/useImobile'
import { getConfigCartonas, saveConfigCartonas } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import { TIPURI_CARTONAS, CAMPURI_CARTONAS, SETARE_IMPLICITA } from '../services/fisaCalcul'

// Administrare → Cartonaș: ce se vede pe cartonașul trimis chiriașilor. Totalul și linkul facturii apar mereu.
export default function CartonasSetari() {
  const toast = useToast()
  const { imobile, spatii } = useImobile()
  const [cfg, setCfg] = useState({ implicit: {}, spatii: {} })
  const [imobilId, setImobilId] = useState('')
  const [spatiuId, setSpatiuId] = useState('')
  const [murdar, setMurdar] = useState(false)
  const [ocupat, setOcupat] = useState(false)

  useEffect(() => { getConfigCartonas().then((c) => c && setCfg({ implicit: c.implicit || {}, spatii: c.spatii || {} })).catch((e) => toast(mesajEroare(e, 'Încărcare setări'), 'error')) }, [])
  const spatiiImobil = useMemo(() => spatii.filter((s) => s.imobilId === imobilId), [spatii, imobilId])

  const valImplicit = (tip, camp) => (cfg.implicit?.[tip]?.[camp] ?? SETARE_IMPLICITA[camp])
  const setImplicit = (tip, camp, v) => { setCfg((c) => ({ ...c, implicit: { ...c.implicit, [tip]: { ...(c.implicit?.[tip] || {}), [camp]: v } } })); setMurdar(true) }

  const exceptie = spatiuId ? cfg.spatii?.[spatiuId] : null
  const valSpatiu = (tip, camp) => (exceptie?.[tip]?.[camp] ?? valImplicit(tip, camp))
  const setSpatiu = (tip, camp, v) => {
    setCfg((c) => {
      const cur = c.spatii?.[spatiuId] || {}
      // pornim excepția de la valorile implicite, ca să nu schimbe nimic până nu bifezi ceva
      const baza = Object.fromEntries(TIPURI_CARTONAS.map((t) => [t.key, Object.fromEntries(CAMPURI_CARTONAS.map((f) => [f.key, cur[t.key]?.[f.key] ?? valImplicit(t.key, f.key)]))]))
      baza[tip][camp] = v
      return { ...c, spatii: { ...c.spatii, [spatiuId]: baza } }
    })
    setMurdar(true)
  }
  const stergeExceptie = () => { setCfg((c) => { const sp = { ...c.spatii }; delete sp[spatiuId]; return { ...c, spatii: sp } }); setMurdar(true) }

  const salveaza = async () => {
    setOcupat(true)
    try { await saveConfigCartonas({ implicit: cfg.implicit, spatii: cfg.spatii }); setMurdar(false); toast('Setări salvate.') } catch (e) { toast(mesajEroare(e, 'Salvare'), 'error') }
    setOcupat(false)
  }

  const card = { background: '#fff', border: '1px solid #e5e5e0', borderRadius: 10, padding: 14, marginBottom: 14 }
  const tabel = (val, set, dezactivat) => (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
        <thead>
          <tr style={{ textAlign: 'left', color: '#777', fontSize: 12 }}>
            <th style={{ padding: '6px 8px' }}>Utilitate</th>
            {CAMPURI_CARTONAS.map((c) => <th key={c.key} style={{ padding: '6px 8px' }}>{c.nume}<div style={{ fontWeight: 400, color: '#999' }}>ex. {c.exemplu}</div></th>)}
          </tr>
        </thead>
        <tbody>
          {TIPURI_CARTONAS.map((t) => (
            <tr key={t.key} style={{ borderTop: '1px solid #eee' }}>
              <td style={{ padding: '8px', fontWeight: 600 }}>{t.nume}</td>
              {CAMPURI_CARTONAS.map((c) => (
                <td key={c.key} style={{ padding: '8px' }}>
                  <input type="checkbox" disabled={dezactivat} checked={!!val(t.key, c.key)} onChange={(e) => set(t.key, c.key, e.target.checked)} style={{ width: 20, height: 20 }} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <>
      <Topbar title="Cartonaș consumuri" subtitle="Ce se vede pe cartonașul trimis chiriașilor" />
      <div className="content" style={{ maxWidth: 860 }}>
        <div style={card}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Pentru toate spațiile (implicit)</div>
          <div style={{ fontSize: 12, color: '#777', marginBottom: 8 }}>Adresa, utilitatea, suma, totalul de plată și linkul facturii apar mereu. Aici alegi doar detaliile de sub fiecare utilitate.</div>
          {tabel(valImplicit, setImplicit, false)}
        </div>

        <div style={card}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>Excepție pentru un spațiu</div>
          <div style={{ fontSize: 12, color: '#777', marginBottom: 8 }}>De exemplu: la un spațiu arăți consumul și indexurile, la altul doar suma.</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10, marginBottom: 10 }}>
            <select value={imobilId} onChange={(e) => { setImobilId(e.target.value); setSpatiuId('') }}>
              <option value="">— imobil —</option>{imobile.map((i) => <option key={i.id} value={i.id}>{i.nume}</option>)}
            </select>
            <select value={spatiuId} onChange={(e) => setSpatiuId(e.target.value)} disabled={!imobilId}>
              <option value="">— spațiu —</option>{spatiiImobil.map((s) => <option key={s.id} value={s.id}>{s.denumire}{cfg.spatii?.[s.id] ? ' ●' : ''}</option>)}
            </select>
          </div>
          {spatiuId && (
            <>
              <div style={{ fontSize: 13, marginBottom: 8, color: exceptie ? '#a15c00' : '#777' }}>
                {exceptie ? 'Acest spațiu are setări proprii.' : 'Acest spațiu folosește setările implicite. Bifează ceva ca să creezi o excepție.'}
                {exceptie && <button className="btn btn-ghost btn-sm" style={{ marginLeft: 10 }} onClick={stergeExceptie}>Folosește setările implicite</button>}
              </div>
              {tabel(valSpatiu, setSpatiu, false)}
            </>
          )}
        </div>

        <button className="btn btn-primary" disabled={!murdar || ocupat} onClick={salveaza}>{ocupat ? 'Se salvează…' : 'Salvează setările'}</button>
      </div>
    </>
  )
}
