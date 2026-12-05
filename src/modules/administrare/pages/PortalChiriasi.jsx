import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { mesajEroare } from '../../../shared/utils/eroare'
import { SceletTabel } from '../../../shared/components/Schelet'
import StareGoala from '../../../shared/components/StareGoala'
import {
  getImobile, getSpatii, getPortale, savePortal, setPortalActiv, genTokenPortal,
  getIndexuriPrimite, getContoareSpatiu, getComunicari, getClienti, logTrimitere,
} from '../../../shared/firebase/firestore'
import { MESAJ_IMPLICIT, mesajPortal, numeContor } from '../services/portalMesaj'

const dataRo = (ts) => ts?.seconds ? new Date(ts.seconds * 1000).toLocaleString('ro-RO', { dateStyle: 'short', timeStyle: 'short' }) : '—'
const ETICHETE_TRIMITERE = { link_indexuri: 'Link indexuri', cartonas: 'Cartonaș consumuri', pdf: 'PDF utilități', mesaj: 'E-mail' }

export default function PortalChiriasi() {
  const toast = useToast()
  const { canWrite } = useAuth()

  const [tab, setTab]         = useState('linkuri')
  const [imobile, setImobile] = useState([])
  const [spatii, setSpatii]   = useState([])
  const [portale, setPortale] = useState([])
  const [istoric, setIstoric] = useState([])
  const [clienti, setClienti] = useState([])
  const [indexuri, setIndexuri] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy]       = useState('')
  const [copiat, setCopiat]   = useState('')
  const [nou, setNou] = useState(null) // { sp, contoare, bife, mesaj }

  const load = async () => {
    setLoading(true)
    try {
      const [im, sp, po, ix, ist, cl] = await Promise.all([getImobile(), getSpatii(), getPortale(), getIndexuriPrimite('asteptare'), getComunicari().catch(() => []), getClienti().catch(() => [])])
      setImobile(im); setSpatii(sp); setPortale(po); setIndexuri(ix.length); setIstoric(ist); setClienti(cl)
    } catch (e) { console.error(e); toast(mesajEroare(e, 'Eroare la încărcare'), 'error') }
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const portalDe = useMemo(() => new Map(portale.map(p => [p.spatiuId, p])), [portale])
  const numeSpatiu = (id) => spatii.find(s => s.id === id)?.denumire || id
  const numeImobil = (id) => { const i = imobile.find(x => x.id === id); return i ? (i.nume || i.denumire) : '—' }
  const link = (p) => `${window.location.origin}/portal/${p.token}`
  const expirat = (p) => !!p.valabilPanaTs?.seconds && p.valabilPanaTs.seconds * 1000 < Date.now()

  const deschideCreare = async (sp) => {
    setBusy(sp.id)
    try {
      const ct = (await getContoareSpatiu(sp.id)).filter(c => c.mod === 'index')
      setNou({ sp, contoare: ct, bife: ct.map(numeContor), mesaj: MESAJ_IMPLICIT })
    } catch (e) { console.error(e); toast(mesajEroare(e, 'Nu s-au putut încărca contoarele'), 'error') }
    setBusy('')
  }
  const creeaza = async () => {
    const { sp, bife, mesaj } = nou
    if (bife.length === 0) { toast('Bifează cel puțin un contor.', 'error'); return }
    setBusy(sp.id)
    try {
      await savePortal({
        spatiuId: sp.id, imobilId: sp.imobilId, titlu: sp.denumire || '',
        mesajTrimitere: mesaj.trim() || MESAJ_IMPLICIT, utilitatiActive: bife,
        token: genTokenPortal(), activ: true,
      })
      setNou(null); toast('Link creat.'); await load()
    } catch (e) { console.error(e); toast(mesajEroare(e, 'Nu s-a putut crea linkul'), 'error') }
    setBusy('')
  }
  const regenereaza = async (p) => {
    if (!confirm('Regenerezi linkul? Linkul vechi încetează să funcționeze și trebuie retrimis chiriașului.')) return
    setBusy(p.spatiuId)
    try {
      await savePortal({ ...p, token: genTokenPortal() })
      toast('Link nou generat.'); await load()
    } catch (e) { console.error(e); toast(mesajEroare(e), 'error') }
    setBusy('')
  }
  const comuta = async (p) => {
    setBusy(p.spatiuId)
    try { await setPortalActiv(p.id, p.activ === false); await load() }
    catch (e) { toast(mesajEroare(e), 'error') }
    setBusy('')
  }
  const copiaza = async (p) => {
    try { await navigator.clipboard.writeText(link(p)); setCopiat(p.id); setTimeout(() => setCopiat(''), 1800) }
    catch { toast('Nu am putut copia.', 'error') }
  }
  const chiriasSpatiu = (spatiuId) => {
    const sp = spatii.find(x => x.id === spatiuId)
    return (sp?.clienti || []).filter(c => c.activ !== false).map(c => clienti.find(x => x.id === c.clientId)?.nume).filter(Boolean).join(', ')
  }
  const noteaza = async (p, canal) => {
    await logTrimitere({ tip: 'link_indexuri', canal, spatiuId: p.spatiuId, imobilId: p.imobilId, clientNume: chiriasSpatiu(p.spatiuId), detalii: 'Link pentru transmiterea indexurilor' })
    getComunicari().then(setIstoric).catch(() => {})
  }

  return (
    <>
<Topbar title="Portal chiriași" subtitle="Un link pentru fiecare spațiu, valabil cât contractul" />
      {nou && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && !busy && setNou(null)}>
          <div className="modal-box" style={{ width: 440, maxWidth: '94vw' }}>
            <h3 style={{ margin: '0 0 4px' }}>Link pentru {nou.sp.denumire}</h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--slate)' }}>Bifează contoarele pe care le completează chiriașul.</p>
            {nou.contoare.length === 0
              ? <div style={{ fontSize: 13, color: 'var(--slate)', marginBottom: 14 }}>Acest spațiu nu are contoare cu index configurate.</div>
              : nou.contoare.map(c => {
                const n = numeContor(c)
                return (
                  <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', marginBottom: 6, borderRadius: 8, border: '1px solid var(--border)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={nou.bife.includes(n)}
                      onChange={() => setNou(x => ({ ...x, bife: x.bife.includes(n) ? x.bife.filter(b => b !== n) : [...x.bife, n] }))} />
                    <span style={{ fontWeight: 500 }}>{n}</span>
                    {c.um && <span style={{ fontSize: 12, color: 'var(--slate)' }}>({c.um})</span>}
                  </label>
                )
              })}
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, margin: '12px 0 4px' }}>Mesaj</label>
            <textarea rows={3} value={nou.mesaj} onChange={e => setNou(x => ({ ...x, mesaj: e.target.value }))} style={{ width: '100%', resize: 'vertical' }} />
            <div style={{ fontSize: 12, color: 'var(--slate)', margin: '6px 0 14px' }}>
              Se trimite: {mesajPortal({ mesajTrimitere: nou.mesaj, contoare: nou.contoare, utilitatiActive: nou.bife }, 'link')}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn btn-ghost" onClick={() => setNou(null)} disabled={!!busy}>Anulează</button>
              <button className="btn btn-primary" onClick={creeaza} disabled={!!busy}>Creează link</button>
            </div>
          </div>
        </div>
      )}

      <div className="content">
        <div style={{ display: 'flex', gap: 24, borderBottom: '1px solid var(--border)', marginBottom: 18 }}>
          {[['linkuri', 'Linkuri spații'], ['istoric', `Istoric trimiteri (${istoric.length})`]].map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} style={{
              background: 'none', border: 'none', padding: '0 0 10px', cursor: 'pointer', fontWeight: tab === k ? 700 : 500,
              color: tab === k ? 'var(--blue)' : 'var(--slate)', borderBottom: tab === k ? '2px solid var(--gold)' : '2px solid transparent',
            }}>{l}</button>
          ))}
        </div>

        {loading ? <SceletTabel /> : tab === 'linkuri' ? (
          <>
            {indexuri > 0 && (
              <div className="alert alert-info" style={{ marginBottom: 14 }}>
                <i className="ti ti-bolt" />
                <span>Ai <strong>{indexuri}</strong> indexuri trimise de chiriași care așteaptă validarea. <Link to="/citire?tab=validare">Validează acum →</Link></span>
              </div>
            )}
            {imobile.length === 0 && <div className="card"><div className="empty"><i className="ti ti-building" /><p>Nu ai acces la niciun imobil.</p></div></div>}
            {imobile.map(im => {
              const sp = spatii.filter(s => s.imobilId === im.id)
              return (
                <div className="card" key={im.id} style={{ marginBottom: 16 }}>
                  <div className="card-header"><div className="card-title">{im.nume || im.denumire}</div></div>
                  <div style={{ overflowX: 'auto' }}>
                    <table>
                      <thead><tr><th>Spațiu</th><th>Stare</th><th>Valabil până</th><th style={{ textAlign: 'right' }}>Acțiuni</th></tr></thead>
                      <tbody>
                        {sp.length === 0 && <tr><td colSpan={4} style={{ color: 'var(--slate)' }}>Niciun spațiu.</td></tr>}
                        {sp.map(s => {
                          const p = portalDe.get(s.id)
                          const poate = canWrite(im.id)
                          return (
                            <tr key={s.id}>
                              <td style={{ fontWeight: 600 }}>{s.denumire}</td>
                              <td>
                                {!p ? <span className="badge badge-gray">Fără link</span>
                                  : expirat(p) ? <span className="badge badge-red">Expirat</span>
                                  : p.activ === false ? <span className="badge badge-amber">Dezactivat</span>
                                  : <span className="badge badge-green">Activ</span>}
                              </td>
                              <td style={{ fontSize: 12, color: 'var(--slate)' }}>{p ? (p.valabilPana || 'cât timp există contractul') : '—'}</td>
                              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                {!p ? (
                                  poate && <button className="btn btn-primary btn-sm" disabled={busy === s.id} onClick={() => deschideCreare(s)}><i className="ti ti-link" /> Creează link</button>
                                ) : (
                                  <>
                                    <button className="btn btn-primary btn-sm" onClick={() => copiaza(p)}><i className={`ti ${copiat === p.id ? 'ti-check' : 'ti-copy'}`} /> {copiat === p.id ? 'Copiat' : 'Copiază'}</button>{' '}
                                    <a className="btn btn-success btn-sm" target="_blank" rel="noreferrer" onClick={() => noteaza(p, 'whatsapp')}
                                      href={`https://wa.me/?text=${encodeURIComponent(mesajPortal(p, link(p)))}`}><i className="ti ti-brand-whatsapp" /></a>{' '}
                                    <a className="btn btn-ghost btn-sm" onClick={() => noteaza(p, 'email')}
                                      href={`mailto:?subject=${encodeURIComponent('Portal chiriaș')}&body=${encodeURIComponent(mesajPortal(p, link(p)))}`}><i className="ti ti-mail" /></a>{' '}
                                    {poate && (
                                      <>
                                        <Link className="btn btn-ghost btn-sm" to={`/spatii/${s.id}/portal`} title="Setări portal"><i className="ti ti-settings" /></Link>{' '}
                                        <button className="btn btn-ghost btn-sm" disabled={busy === s.id} onClick={() => comuta(p)} title={p.activ === false ? 'Activează' : 'Dezactivează'}>
                                          <i className={`ti ${p.activ === false ? 'ti-player-play' : 'ti-player-pause'}`} /></button>{' '}
                                        <button className="btn btn-ghost btn-sm" disabled={busy === s.id} onClick={() => regenereaza(p)} title="Regenerează linkul"><i className="ti ti-refresh" /></button>
                                      </>
                                    )}
                                  </>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })}
          </>
        ) : (
          <div className="card">
            {istoric.length === 0 ? (
              <StareGoala icon="ti-history" titlu="Nicio trimitere înregistrată" text="Aici apar linkurile de indexuri, cartonașele și PDF-urile trimise chiriașilor." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table>
                  <thead><tr><th>Data</th><th>Chiriaș · spațiu</th><th>Ce s-a trimis</th><th>Canal</th></tr></thead>
                  <tbody>
                    {istoric.map(h => {
                      const nume = h.clientNume || clienti.find(c => c.id === h.clientId)?.nume || chiriasSpatiu(h.spatiuId)
                      const sp = h.spatiuId ? numeSpatiu(h.spatiuId) : ''
                      return (
                        <tr key={h.id}>
                          <td style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{dataRo(h.trimisLa)}</td>
                          <td style={{ fontWeight: 600 }}>{[nume, sp].filter(Boolean).join(' – ') || '—'}</td>
                          <td style={{ fontSize: 13 }}>{ETICHETE_TRIMITERE[h.tip] || 'Mesaj'}{h.subiect ? <span style={{ color: 'var(--slate)' }}> · {h.subiect}</span> : ''}</td>
                          <td style={{ fontSize: 13 }}>{h.canal === 'whatsapp' ? 'WhatsApp' : 'E-mail'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )
}
