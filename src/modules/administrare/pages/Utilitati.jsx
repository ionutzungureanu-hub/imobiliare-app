import { mesajEroare } from '../../../shared/utils/eroare'
import { useEffect, useState, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { updateDoc, doc } from 'firebase/firestore/lite'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useAuth } from '../../../shared/context/AuthContext'
import { useImobile } from '../../../shared/hooks/useImobile'
import { db } from '../../../shared/firebase/config'
import {
  getSpatii, getClienti, getImobile,
  getContoareSpatiu, saveContor, deleteContor,
  getCitiriContor, saveCitire, deleteCitire2,
  getPreturiImobil, updateSpatiuMod, updateSpatiuConsumComunicat,
  getAllContoareCuCitiri
} from '../../../shared/firebase/firestore'
import { extractIndexFromImage, fileToBase64 } from '../services/ocrService'
import { exportDateContoare, exportIstoricContor } from '../services/exportContoare'
import { fmt } from '../../../shared/utils'
import { SceletTabel } from '../../../shared/components/Schelet'

const TODAY = new Date().toISOString().split('T')[0]

// ── Contor card component ─────────────────────────────────────
function ContorCard({ contor, citiri, preturi, onSave, onDelete, onExportIstoric, onSuccess, onError, consumComunicat = false }) {
  const [index,       setIndex]       = useState('')
  const [consumIn,    setConsumIn]    = useState('')
  const [valoare,     setValoare]     = useState('')
  const [data,        setData]        = useState(TODAY)
  const [nota,        setNota]        = useState('')
  const [saving,      setSaving]      = useState(false)
  const [istoricOpen, setIstoricOpen] = useState(false)
  const [vezi, setVezi] = useState(false)
  const [ocrStatus,   setOcrStatus]   = useState('')
  const [editCit,     setEditCit]     = useState(null) // { id, index, valoare, data, nota }
  const [savingEdit,  setSavingEdit]  = useState(false)
  const fileRef = useRef()

  // Compatibilitate cu contoarele vechi (salvate cu "tip" în loc de "denumire")
  const numeContor = contor.denumire || contor.tip || 'Contor fără nume'

  const ultima  = citiri[0]
  const pret    = preturi[numeContor] || 0
  // Apă cu consum comunicat de administrator: se introduce consumul, iar indexul nou = ultimul index + consum
  const modConsum = !!consumComunicat && contor.mod === 'index' && /ap[ăa]/i.test(numeContor)
  const indexNouCalc = modConsum && consumIn !== '' ? Number((Number(ultima?.index ?? 0) + Number(consumIn)).toFixed(3)) : null
  const consum  = modConsum
    ? (consumIn !== '' ? Number(consumIn) : null)
    : (contor.mod === 'index' && index && ultima?.index != null
      ? Math.max(0, Number(index) - Number(ultima.index)) : null)
  const valCalc = consum !== null && pret > 0 ? consum * pret : null

  const handleOCR = async (file) => {
    if (!file) return
    setOcrStatus('processing')
    try {
      const base64 = await fileToBase64(file)
      const result = await extractIndexFromImage(base64, file.type || 'image/jpeg')
      if (result.success && result.value != null) {
        setIndex(String(result.value))
        setOcrStatus('ok:' + result.value)
      } else setOcrStatus('fail')
    } catch { setOcrStatus('fail') }
  }

  const handleSave = async () => {
    if (modConsum && consumIn === '') { onError && onError('Introdu consumul comunicat.'); return }
    if (!modConsum && contor.mod === 'index' && !index) { onError && onError('Introdu indexul.'); return }
    if (contor.mod !== 'index' && !valoare) { onError && onError('Introdu suma.'); return }
    setSaving(true)
    try {
      await saveCitire({
        contorId:       contor.id,
        spatiuId:       contor.spatiuId,
        imobilId:       contor.imobilId,
        tip:            numeContor,
        um:             contor.um,
        mod:            contor.mod,
        destinatie:     contor.destinatie,
        index:          contor.mod === 'index' ? (modConsum ? indexNouCalc : Number(index)) : null,
        indexPrecedent: ultima?.index ?? null,
        consum,
        pret,
        valoare:        contor.mod === 'index' ? valCalc : Number(valoare),
        data:           data || TODAY,
        nota:           nota || (modConsum ? 'Consum comunicat de administrator' : ''),
        ...(modConsum ? { consumComunicat: true } : {}),
      })
      setIndex(''); setConsumIn(''); setValoare(''); setNota(''); setOcrStatus('')
      onSuccess && onSuccess(`Citire salvată — ${numeContor}`)
      onSave()
    } catch (err) {
      onError && onError('Eroare: ' + (err?.message || 'Verifică regulile Firestore'))
    } finally { setSaving(false) }
  }

  const handleSaveEdit = async () => {
    if (!editCit) return
    setSavingEdit(true)
    try {
      const newIndex  = editCit.index != null ? Number(editCit.index) : null
      // Recalculate consum
      const prevCit = citiri[citiri.findIndex(c => c.id === editCit.id) + 1]
      const newConsum = newIndex != null && prevCit?.index != null
        ? Math.max(0, newIndex - Number(prevCit.index)) : editCit.consum
      const newValoare = contor.mod === 'index' && newConsum != null && pret > 0
        ? newConsum * pret
        : editCit.valoare != null ? Number(editCit.valoare) : null
      await updateDoc(doc(db, 'citiri', editCit.id), {
        index:   newIndex,
        valoare: newValoare,
        consum:  newConsum,
        data:    editCit.data,
        nota:    editCit.nota || '',
      })
      onSuccess && onSuccess('Citire actualizată!')
      setEditCit(null)
      onSave()
    } catch (err) {
      onError && onError('Eroare editare: ' + err?.message)
    } finally { setSavingEdit(false) }
  }

  const isIdx = contor.mod === 'index'
  const accent = isIdx ? 'var(--blue)' : 'var(--green)'
  const istoRender = vezi ? citiri : citiri.slice(0, 3)
  const [notaOpen, setNotaOpen] = useState(false)

  return (
    <div style={{ background: 'white', border: '1px solid var(--border)', borderLeft: `4px solid ${accent}`, borderRadius: 10, marginBottom: 8, overflow: 'hidden' }}>

      {/* Rând compact: contor · ultima citire · citire nouă · salvare */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 160px', minWidth: 140 }}>
          <div style={{ fontWeight: 600, fontSize: 14 }}>{numeContor}</div>
          <div style={{ fontSize: 11, color: 'var(--slate)' }}>
            {modConsum ? `Consum comunicat · ${contor.um}` : isIdx ? `Index · ${contor.um}` : contor.mod === 'fix' ? 'Sumă fixă' : 'Sumă bloc'}
            {pret > 0 && isIdx && ` · ${pret} RON/${contor.um}`}
          </div>
        </div>

        <div style={{ flex: '1 1 170px', minWidth: 150, fontSize: 12, lineHeight: 1.4 }}>
          {ultima ? (
            <>
              <div style={{ color: 'var(--slate)' }}>Ultima citire · {ultima.data}</div>
              <div style={{ fontWeight: 600 }}>{isIdx ? `${ultima.index} ${contor.um}` : `${fmt(ultima.valoare)} RON`}</div>
              {isIdx && ultima.consum != null && (
                <div style={{ color: 'var(--green)' }}>
                  consum {ultima.consum} {contor.um}{ultima.valoare != null && ` · ${fmt(ultima.valoare)} RON`}
                </div>
              )}
            </>
          ) : <span style={{ color: 'var(--slate)' }}>Nicio citire încă</span>}
        </div>

        <div style={{ flex: '1 1 150px', minWidth: 120 }}>
          <input
            type="number"
            value={modConsum ? consumIn : isIdx ? index : valoare}
            onChange={e => modConsum ? setConsumIn(e.target.value) : isIdx ? setIndex(e.target.value) : setValoare(e.target.value)}
            placeholder={modConsum ? `Consum ${contor.um}` : isIdx ? (ultima ? `> ${ultima.index}` : 'Index inițial') : 'Sumă RON'}
            step={isIdx && !modConsum ? '1' : '0.01'}
            onKeyDown={e => e.key === 'Enter' && handleSave()}
            style={{ width: '100%', padding: '8px 10px', fontSize: 16, fontWeight: 700, textAlign: 'center', border: `2px solid ${accent}`, borderRadius: 8, color: accent, boxSizing: 'border-box' }}
          />
          {isIdx && consum !== null && (
            <div style={{ marginTop: 3, fontSize: 11, textAlign: 'center', color: 'var(--green)' }}>
              +{consum} {contor.um}{modConsum && indexNouCalc !== null && <> → index {indexNouCalc}</>}{valCalc !== null && <> · <strong>{fmt(valCalc)} RON</strong></>}
            </div>
          )}
        </div>

        <input type="date" value={data} onChange={e => setData(e.target.value)}
          style={{ width: 138, padding: '8px 6px', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />

        {isIdx && !modConsum && (
          <>
            <button className="btn btn-ghost btn-sm" style={{ padding: '9px 10px' }}
              onClick={() => fileRef.current?.click()} disabled={ocrStatus === 'processing'} title="Fotografiază contorul">
              <i className={`ti ${ocrStatus === 'processing' ? 'ti-refresh' : 'ti-camera'}`} style={{ fontSize: 16 }} />
              {ocrStatus && <span style={{ fontSize: 11, marginLeft: 4 }}>{ocrStatus === 'processing' ? '…' : ocrStatus.startsWith('ok') ? '✅' : '⚠️'}</span>}
            </button>
            <input ref={fileRef} type="file" accept="image/*" capture="environment"
              onChange={e => handleOCR(e.target.files[0])} style={{ display: 'none' }} />
          </>
        )}

        <button onClick={handleSave} disabled={saving || !(modConsum ? consumIn : isIdx ? index : valoare)}
          style={{
            padding: '9px 16px', background: saving || !(modConsum ? consumIn : isIdx ? index : valoare) ? 'var(--slate)' : 'var(--blue)',
            color: 'white', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 700,
            cursor: saving || !(modConsum ? consumIn : isIdx ? index : valoare) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'inherit',
          }}>
          <i className={`ti ${saving ? 'ti-refresh' : 'ti-device-floppy'}`} /> {saving ? 'Se salvează…' : 'Salvează'}
        </button>

        <button className="remove-btn" onClick={() => onDelete(contor)} title="Șterge contor">
          <i className="ti ti-x" style={{ fontSize: 13 }} />
        </button>
      </div>

      {(notaOpen || nota) && (
        <div style={{ padding: '0 12px 10px' }}>
          <input value={nota} onChange={e => setNota(e.target.value)} placeholder="Notă (opțional)"
            style={{ width: '100%', padding: '6px 10px', fontSize: 12, border: '1px solid var(--border)', borderRadius: 6, boxSizing: 'border-box' }} />
        </div>
      )}

      {/* Istoric: se deschide cu săgeata */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border)', background: 'var(--slate-light)' }}>
        <button onClick={() => setIstoricOpen(o => !o)} disabled={citiri.length === 0}
          style={{ flex: 1, padding: '7px 12px', background: 'none', border: 'none', cursor: citiri.length ? 'pointer' : 'default', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--slate)', fontFamily: 'inherit', textAlign: 'left' }}>
          <i className="ti ti-chevron-right" style={{ fontSize: 14, transition: 'transform .15s', transform: istoricOpen ? 'rotate(90deg)' : 'none' }} />
          Istoric{citiri.length > 0 ? ` (${citiri.length} citiri)` : ' — nicio citire'}
        </button>
        {!notaOpen && !nota && (
          <button onClick={() => setNotaOpen(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--slate)', padding: '7px 12px', fontFamily: 'inherit' }}>
            + notă
          </button>
        )}
      </div>

      {istoricOpen && citiri.length > 0 && (
        <div>
          <table style={{ fontSize: 12, width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--slate-light)' }}>
                    <th style={{ padding: '5px 10px', textAlign: 'left' }}>Data</th>
                    {contor.mod === 'index' && (
                      <><th style={{ padding: '5px 8px', textAlign: 'center' }}>Index</th>
                      <th style={{ padding: '5px 8px', textAlign: 'center' }}>Consum</th></>
                    )}
                    <th style={{ padding: '5px 10px', textAlign: 'right' }}>Valoare</th>
                    <th style={{ padding: '5px 8px', textAlign: 'center' }}>Acțiuni</th>
                  </tr>
                </thead>
                <tbody>
                  {istoRender.map((cit, i) => (
                    <tr key={cit.id} style={{ background: i === 0 ? 'var(--blue-light)' : i % 2 === 0 ? 'white' : 'var(--slate-light)', borderBottom: '1px solid var(--border)' }}>
                      {editCit?.id === cit.id ? (
                        // ── MOD EDITARE ──
                        <>
                          <td style={{ padding: '4px 6px' }}>
                            <input type="date" value={editCit.data || ''} onChange={e => setEditCit(ec => ({ ...ec, data: e.target.value }))}
                              style={{ padding: '3px 6px', border: '1px solid var(--blue)', borderRadius: 4, fontSize: 11 }} />
                          </td>
                          {contor.mod === 'index' && (
                            <><td style={{ padding: '4px 6px' }}>
                              <input type="number" value={editCit.index ?? ''} onChange={e => setEditCit(ec => ({ ...ec, index: e.target.value }))}
                                style={{ width: 80, padding: '3px 6px', border: '1px solid var(--blue)', borderRadius: 4, fontSize: 12, textAlign: 'center', fontWeight: 700 }} />
                            </td>
                            <td style={{ padding: '4px 6px', textAlign: 'center', color: 'var(--slate)', fontSize: 11 }}>auto</td></>
                          )}
                          <td style={{ padding: '4px 6px' }}>
                            {contor.mod !== 'index' && (
                              <input type="number" value={editCit.valoare ?? ''} onChange={e => setEditCit(ec => ({ ...ec, valoare: e.target.value }))}
                                style={{ width: 70, padding: '3px 6px', border: '1px solid var(--green)', borderRadius: 4, fontSize: 12, textAlign: 'right' }} />
                            )}
                          </td>
                          <td style={{ padding: '4px 8px', textAlign: 'center' }}>
                            <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                              <button className="btn btn-primary btn-sm" onClick={handleSaveEdit} disabled={savingEdit}
                                style={{ padding: '3px 8px', fontSize: 11 }}>
                                {savingEdit ? '...' : '✓'}
                              </button>
                              <button className="btn btn-ghost btn-sm" onClick={() => setEditCit(null)}
                                style={{ padding: '3px 8px', fontSize: 11 }}>✕</button>
                            </div>
                          </td>
                        </>
                      ) : (
                        // ── MOD VIZUALIZARE ──
                        <>
                          <td style={{ padding: '5px 10px', fontWeight: i === 0 ? 600 : 400 }}>{cit.data}</td>
                          {contor.mod === 'index' && (
                            <><td style={{ padding: '5px 8px', textAlign: 'center', fontWeight: 600 }}>{cit.index} {contor.um}</td>
                            <td style={{ padding: '5px 8px', textAlign: 'center', color: 'var(--green)', fontWeight: 600 }}>{cit.consum ?? '—'}</td></>
                          )}
                          <td style={{ padding: '5px 10px', textAlign: 'right', fontWeight: 500 }}>
                            {cit.valoare != null ? fmt(cit.valoare) + ' RON' : '—'}
                          </td>
                          <td style={{ padding: '5px 8px', textAlign: 'center' }}>
                            <div style={{ display: 'flex', gap: 3, justifyContent: 'center' }}>
                              <button className="btn btn-ghost btn-sm" title="Editează"
                                onClick={() => setEditCit({ id: cit.id, index: cit.index, valoare: cit.valoare, data: cit.data, nota: cit.nota })}>
                                <i className="ti ti-pencil" style={{ fontSize: 11 }} />
                              </button>
                              <button className="remove-btn" title="Șterge"
                                onClick={() => { if(confirm('Ștergi această citire?')) deleteCitire2(cit.id).then(onSave) }}>
                                <i className="ti ti-x" style={{ fontSize: 11 }} />
                              </button>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>

          <div style={{ padding: '8px 14px', borderTop: '1px solid var(--border)', display: 'flex', gap: 8, alignItems: 'center' }}>
            {citiri.length > 3 && (
              <button className="btn btn-ghost btn-sm" style={{ fontSize: 11 }} onClick={() => setVezi(v => !v)}>
                {vezi ? 'Arată doar ultimele 3' : `Vezi toate (${citiri.length})`}
              </button>
            )}
            <button className="btn btn-ghost btn-sm" style={{ fontSize: 11 }} onClick={() => exportIstoricContor(contor, citiri)}>
              <i className="ti ti-download" style={{ fontSize: 12 }} /> Export PDF istoric complet
            </button>
          </div>
        </div>
      )}
    </div>
  )
}


// ── Modal contor nou ──────────────────────────────────────────
function ModalContorNou({ spatiu, imobil, contoareExistente, allSpatiiImobil, onSave, onClose }) {
  const [denumire, setDenumire] = useState('')
  const [um,       setUm]       = useState('')
  const [mod,      setMod]      = useState('index')
  const [dest,     setDest]     = useState('chirias')
  const [copyFrom, setCopyFrom] = useState('')
  const [saving,   setSaving]   = useState(false)
  const toast = useToast()

  const handleCopy = (spatiuId) => {
    setCopyFrom(spatiuId)
    // Just set the spatiuId — user will choose which contor to copy
  }

  const handleSave = async () => {
    if (!denumire.trim()) { toast('Completează denumirea.', 'error'); return }
    if (!um.trim()) { toast('Completează unitatea de măsură.', 'error'); return }
    setSaving(true)
    try {
      await saveContor({
        spatiuId: spatiu.id,
        imobilId: imobil?.id || spatiu.imobilId,
        denumire: denumire.trim(),
        um: um.trim(),
        mod,
        destinatie: dest,
        ordine: contoareExistente.length,
      })
      toast('Contor adăugat!')
      onSave()
      onClose()
    } catch (e) { console.error(e); toast(mesajEroare(e), 'error') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-box" style={{ width: 520 }}>
        <div className="modal-head">
          <h3>Contor nou — {spatiu?.denumire}</h3>
          <button className="modal-close" onClick={onClose}><i className="ti ti-x" /></button>
        </div>
        <div className="modal-body">

          {/* Copiere de la alt spațiu */}
          {allSpatiiImobil?.length > 0 && (
            <div style={{ marginBottom: 16, padding: 12, background: 'var(--blue-light)', borderRadius: 8, fontSize: 13 }}>
              <div style={{ fontWeight: 600, marginBottom: 8, color: 'var(--blue)' }}>
                <i className="ti ti-copy" /> Copiază configurație de la alt spațiu
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {allSpatiiImobil.filter(s => s.id !== spatiu.id).map(s => (
                  <button key={s.id} className="btn btn-ghost btn-sm" onClick={async () => {
                    const ct = await getContoareSpatiu(s.id)
                    if (ct.length === 0) { toast('Niciun contor pe spațiul ales.', 'error'); return }
                    // Use first contor as template
                    const tpl = ct[0]
                    setDenumire(tpl.denumire); setUm(tpl.um); setMod(tpl.mod); setDest(tpl.destinatie || 'chirias')
                    toast(`Template copiat de la ${s.denumire}`)
                  }}>
                    {s.denumire}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="form-grid">
            <div className="form-group full">
              <label>Denumire contor *</label>
              <input value={denumire} onChange={e => setDenumire(e.target.value)}
                placeholder="ex. Apometru rece bucătărie, Energie electrică, Internet" autoFocus />
            </div>
            <div className="form-group">
              <label>Unitate de măsură *</label>
              <input value={um} onChange={e => setUm(e.target.value)}
                placeholder="mc / kWh / RON" />
            </div>
            <div className="form-group">
              <label>Mod calcul</label>
              <select value={mod} onChange={e => setMod(e.target.value)}>
                <option value="index">Index — consum automat (contor fizic)</option>
                <option value="fix">Sumă fixă — introduci suma direct</option>
                <option value="bloc">Sumă bloc — suma de la administrație</option>
              </select>
            </div>
            <div className="form-group full">
              <label>Destinație</label>
              <select value={dest} onChange={e => setDest(e.target.value)}>
                <option value="administratie">Administrație bloc — indexul merge la bloc</option>
                <option value="chirias">Chiriaș — apare pe nota/factura chiriașului</option>
                <option value="intern">Intern — doar pentru evidență</option>
              </select>
              <div style={{ fontSize: 11, color: 'var(--slate)', marginTop: 4 }}>
                {dest === 'administratie' && '📊 Indexul se trimite administrației. Suma primită de la bloc se introduce separat ca contor "bloc".'}
                {dest === 'chirias' && '👤 Apare pe nota de calcul sau factura chiriașului.'}
                {dest === 'intern' && '🔒 Doar pentru evidență internă — nu apare pe nicio notă.'}
              </div>
            </div>
          </div>

          {/* Info mod */}
          <div style={{ marginTop: 8, padding: 10, background: 'var(--slate-light)', borderRadius: 8, fontSize: 12, color: 'var(--slate)' }}>
            {mod === 'index' && '📊 Introduci indexul la fiecare citire. Consumul se calculează automat. OCR disponibil.'}
            {mod === 'fix' && '💶 Introduci suma RON direct (ex. abonament internet 50 RON/lună).'}
            {mod === 'bloc' && '🏢 Suma comunicată de administrația blocului (apă, întreținere).'}
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onClose}>Anulează</button>
          <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
            <i className="ti ti-plus" /> {saving ? 'Se salvează...' : 'Adaugă contor'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Pagina principală ─────────────────────────────────────────
export default function Utilitati() {
  const navigate  = useNavigate()
  const toast     = useToast()
  const { imobile } = useImobile()

  const [allSpatii,  setAllSpatii]  = useState([])
  const [clienti,    setClienti]    = useState([])
  const [allImobile, setAllImobile] = useState([])
  const [imobilId,   setImobilId]   = useState('')
  const [spatiuId,   setSpatiuId]   = useState('')
  const [contoare,   setContoare]   = useState([])
  const [citiriMap,  setCitiriMap]  = useState({})
  const [preturi,    setPreturi]    = useState({})
  const [spatiu,     setSpatiu]     = useState(null)
  const [loading,    setLoading]    = useState(false)
  const [modalContor,setModalContor]= useState(false)
  const [exporting,  setExporting]  = useState(false)

  useEffect(() => {
    Promise.all([getSpatii(), getClienti(), getImobile()]).then(([sp, cl, im]) => {
      setAllSpatii(sp); setClienti(cl); setAllImobile(im)
    })
  }, [imobile])

  const spatiiImobil = allSpatii.filter(s => s.imobilId === imobilId)
  const imobilCurent = allImobile.find(im => im.id === imobilId)

  const loadContoare = useCallback(async () => {
    if (!spatiuId) return
    setLoading(true)
    const sp = allSpatii.find(s => s.id === spatiuId)
    setSpatiu(sp)
    const [ct, pr] = await Promise.all([
      getContoareSpatiu(spatiuId),
      imobilId ? getPreturiImobil(imobilId) : Promise.resolve({})
    ])
    setContoare(ct)
    setPreturi(pr)
    const map = {}
    await Promise.all(ct.map(async c => { map[c.id] = await getCitiriContor(c.id) }))
    setCitiriMap(map)
    setLoading(false)
  }, [spatiuId, imobilId, allSpatii])

  useEffect(() => { loadContoare() }, [loadContoare])

  const client = clienti.find(c =>
    spatiu?.clienti?.find(sc => sc.clientId === c.id && sc.rol === 'Chiriaș principal') ||
    c.id === spatiu?.clientId
  )

  const modUtilitati = spatiu?.modUtilitati || (client?.tip === 'PJ' ? 'factura' : 'nota')

  const handleDeleteContor = async (c) => {
    if (!confirm(`Ștergi contorul "${c.denumire || c.tip}" și toate citirile?`)) return
    await deleteContor(c.id); toast('Contor șters.'); loadContoare()
  }

  const handleExportAll = async () => {
    setExporting(true)
    try {
      const all = await getAllContoareCuCitiri()
      await exportDateContoare(all, allSpatii, allImobile)
      toast('Export generat!')
    } catch { toast('Eroare la export.', 'error') }
    finally { setExporting(false) }
  }

  // Grupare contoare pe destinație
  // Backward compat: contoarele fără destinatie → tratate ca 'chirias'
  const ctAdministratie = contoare.filter(c => c.destinatie === 'administratie')
  const ctBloc          = contoare.filter(c => c.mod === 'bloc')
  const ctChirias       = contoare.filter(c => c.mod !== 'bloc' && (c.destinatie === 'chirias' || !c.destinatie))
  const ctIntern        = contoare.filter(c => c.destinatie === 'intern')

  // Total chiriaș
  const totalChirias = contoare
    .filter(c => c.mod === 'bloc' || c.destinatie === 'chirias' || (!c.destinatie && c.mod !== 'administratie'))
    .reduce((sum, c) => {
      const cits = citiriMap[c.id] || []
      const ultima = cits[0]
      return sum + (ultima?.valoare || 0)
    }, 0)

  return (
    <>
      <Topbar title="Utilități" subtitle="Contoare personalizate per spațiu">
        <button className="btn btn-ghost btn-sm" onClick={handleExportAll} disabled={exporting}>
          <i className={`ti ${exporting ? 'ti-refresh' : 'ti-download'}`} /> Export toate datele
        </button>
      </Topbar>

      <div className="content">
        {/* Selector */}
        <div className="card" style={{ marginBottom: 16, padding: 16 }}>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div className="form-group" style={{ flex: 1, minWidth: 180, marginBottom: 0 }}>
              <label>Imobil</label>
              <select value={imobilId} onChange={e => {
                const newImobilId = e.target.value
                setImobilId(newImobilId)
                const im = allImobile.find(i => i.id === newImobilId)
                if (im?.unitar) {
                  // Imobil unitar → selectează automat singurul spațiu asociat
                  const spUnitar = allSpatii.find(s => s.imobilId === newImobilId)
                  setSpatiuId(spUnitar?.id || '')
                } else {
                  setSpatiuId('')
                }
              }}>
                <option value="">— Alege imobil —</option>
                {imobile.map(im => <option key={im.id} value={im.id}>{im.nume}{im.unitar ? ' (unitar)' : ''}</option>)}
              </select>
            </div>
            {imobilId && imobilCurent?.unitar ? (
              <div className="form-group" style={{ flex: 1, minWidth: 180, marginBottom: 0 }}>
                <label>Spațiu</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', background: 'var(--blue-light)', borderRadius: 8, border: '1px solid var(--blue-mid)', fontSize: 13 }}>
                  <i className="ti ti-lock" style={{ fontSize: 13, color: 'var(--blue)' }} />
                  <span style={{ fontWeight: 500 }}>{spatiiImobil[0]?.denumire || imobilCurent.nume}</span>
                  <span style={{ fontSize: 11, color: 'var(--slate)' }}>— selectat automat (imobil unitar)</span>
                </div>
              </div>
            ) : imobilId && (
              <div className="form-group" style={{ flex: 1, minWidth: 180, marginBottom: 0 }}>
                <label>Spațiu</label>
                <select value={spatiuId} onChange={e => setSpatiuId(e.target.value)}>
                  <option value="">— Alege spațiu —</option>
                  {spatiiImobil.map(s => <option key={s.id} value={s.id}>{s.denumire}</option>)}
                </select>
              </div>
            )}
            {spatiu && (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', paddingBottom: 4 }}>
                <span style={{ fontSize: 12, color: 'var(--slate)' }}>Mod:</span>
                {['nota', 'factura'].map(m => (
                  <button key={m} onClick={() => updateSpatiuMod(spatiuId, m).then(loadContoare)}
                    className={`btn btn-sm ${modUtilitati === m ? 'btn-primary' : 'btn-ghost'}`}>
                    {m === 'nota' ? '🧮 Notă calcul' : '🧾 Facturare'}
                  </button>
                ))}
                <button onClick={() => updateSpatiuConsumComunicat(spatiuId, !spatiu.consumComunicat).then(loadContoare)}
                  title="La acest spațiu administratorul blocului comunică consumul de apă; îl introduci direct, nu indexul"
                  className={`btn btn-sm ${spatiu.consumComunicat ? 'btn-primary' : 'btn-ghost'}`} style={{ marginLeft: 8 }}>
                  <i className="ti ti-droplet" /> Apă: consum comunicat de administrator
                </button>
              </div>
            )}
          </div>
        </div>

        {loading && <SceletTabel />}

        {!loading && spatiuId && (
          <>
            {/* Buton adaugă contor */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
              <button className="btn btn-primary btn-sm" onClick={() => setModalContor(true)}>
                <i className="ti ti-plus" /> Contor nou
              </button>
            </div>

            {contoare.length === 0 && (
              <div className="card">
                <div className="empty">
                  <i className="ti ti-plug" />
                  <p>Niciun contor. Adaugă primul contor pentru <strong>{spatiu?.denumire}</strong>.</p>
                </div>
              </div>
            )}

            {/* ── SECȚIUNEA ADMINISTRAȚIE BLOC ──────────────── */}
            {ctAdministratie.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, padding: '6px 12px', background: '#7c3aed20', borderRadius: 8, border: '1px solid #7c3aed40' }}>
                  <i className="ti ti-building" style={{ color: '#8A6D3B' }} />
                  <span style={{ fontWeight: 700, fontSize: 13, color: '#8A6D3B', textTransform: 'uppercase', letterSpacing: '.5px' }}>
                    Administrație bloc
                  </span>
                  <span style={{ fontSize: 11, color: '#7c3aed80' }}>— indexuri transmise la bloc</span>
                </div>
                {ctAdministratie.map(c => (
                  <ContorCard key={c.id} contor={c} citiri={citiriMap[c.id] || []} consumComunicat={!!spatiu?.consumComunicat}
                    preturi={preturi} onSave={loadContoare} onDelete={handleDeleteContor}
                    onExportIstoric={exportIstoricContor}
                    onSuccess={(msg) => toast(msg)}
                    onError={(msg) => toast(msg, 'error')} />
                ))}
                <button className="btn btn-ghost btn-sm" style={{ width: '100%', marginBottom: 8 }}
                  onClick={() => navigate(`/citire?tab=nota&imobilId=${imobilId}&spatiuId=${spatiuId}`)}>
                  <i className="ti ti-file-text" /> Generează notă administrație
                </button>
              </div>
            )}

            {/* ── SECȚIUNEA SUMĂ BLOC ───────────────────────── */}
            {ctBloc.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, padding: '6px 12px', background: '#0284c720', borderRadius: 8, border: '1px solid #0284c740' }}>
                  <i className="ti ti-currency-leu" style={{ color: '#14213D' }} />
                  <span style={{ fontWeight: 700, fontSize: 13, color: '#14213D', textTransform: 'uppercase', letterSpacing: '.5px' }}>
                    Sumă comunicată de bloc
                  </span>
                  <span style={{ fontSize: 11, color: '#0284c780' }}>— introdusă după primirea chitanței</span>
                </div>
                {ctBloc.map(c => (
                  <ContorCard key={c.id} contor={c} citiri={citiriMap[c.id] || []} consumComunicat={!!spatiu?.consumComunicat}
                    preturi={preturi} onSave={loadContoare} onDelete={handleDeleteContor}
                    onExportIstoric={exportIstoricContor}
                    onSuccess={(msg) => toast(msg)}
                    onError={(msg) => toast(msg, 'error')} />
                ))}
              </div>
            )}

            {/* ── ALTE UTILITĂȚI (chiriaș) ──────────────────── */}
            {ctChirias.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, padding: '6px 12px', background: '#16a34a20', borderRadius: 8, border: '1px solid #16a34a40' }}>
                  <i className="ti ti-plug" style={{ color: '#2F6F4F' }} />
                  <span style={{ fontWeight: 700, fontSize: 13, color: '#2F6F4F', textTransform: 'uppercase', letterSpacing: '.5px' }}>
                    Utilități chiriaș
                  </span>
                </div>
                {ctChirias.map(c => (
                  <ContorCard key={c.id} contor={c} citiri={citiriMap[c.id] || []} consumComunicat={!!spatiu?.consumComunicat}
                    preturi={preturi} onSave={loadContoare} onDelete={handleDeleteContor}
                    onExportIstoric={exportIstoricContor}
                    onSuccess={(msg) => toast(msg)}
                    onError={(msg) => toast(msg, 'error')} />
                ))}
              </div>
            )}

            {/* ── INTERN ───────────────────────────────────── */}
            {ctIntern.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, padding: '6px 12px', background: 'var(--slate-light)', borderRadius: 8 }}>
                  <i className="ti ti-lock" style={{ color: 'var(--slate)' }} />
                  <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--slate)', textTransform: 'uppercase', letterSpacing: '.5px' }}>Intern</span>
                </div>
                {ctIntern.map(c => (
                  <ContorCard key={c.id} contor={c} citiri={citiriMap[c.id] || []} consumComunicat={!!spatiu?.consumComunicat}
                    preturi={preturi} onSave={loadContoare} onDelete={handleDeleteContor}
                    onExportIstoric={exportIstoricContor}
                    onSuccess={(msg) => toast(msg)}
                    onError={(msg) => toast(msg, 'error')} />
                ))}
              </div>
            )}

            {/* ── TOTAL CHIRIAȘ ─────────────────────────────── */}
            {(ctChirias.length > 0 || ctBloc.length > 0) && (
              <div style={{ background: 'var(--blue)', borderRadius: 10, padding: '14px 20px', marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ color: 'white' }}>
                  <div style={{ fontSize: 12, opacity: 0.8 }}>TOTAL DE COMUNICAT CHIRIAȘULUI</div>
                  <div style={{ fontSize: 11, opacity: 0.6 }}>Din ultima citire per contor</div>
                </div>
                <div style={{ color: 'white', fontSize: 24, fontWeight: 700 }}>{fmt(totalChirias)} RON</div>
              </div>
            )}

            {/* Acțiuni finale */}
            {contoare.length > 0 && (
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                {modUtilitati === 'nota' ? (
                  <button className="btn btn-primary" onClick={() => navigate(`/nota-calcul?spatiuId=${spatiuId}`)}>
                    <i className="ti ti-calculator" /> Generează notă chiriaș
                  </button>
                ) : (
                  <button className="btn btn-primary" onClick={() => navigate(`/emite-utilitati?spatiuId=${spatiuId}`)}>
                    <i className="ti ti-receipt" /> Generează factură utilități
                  </button>
                )}
              </div>
            )}
          </>
        )}

        {!spatiuId && imobilId && !loading && (
          <div className="empty"><i className="ti ti-building" /><p>Selectează un spațiu.</p></div>
        )}
        {!imobilId && !loading && (
          <div className="empty"><i className="ti ti-home" /><p>Selectează un imobil pentru a începe.</p></div>
        )}
      </div>

      {/* Modal contor nou */}
      {modalContor && (
        <ModalContorNou
          spatiu={spatiu}
          imobil={imobilCurent}
          contoareExistente={contoare}
          allSpatiiImobil={spatiiImobil}
          onSave={loadContoare}
          onClose={() => setModalContor(false)}
        />
      )}
    </>
  )
}
