import { lazy, Suspense, useEffect, useState } from 'react'
import Taburi from '../../../shared/components/Taburi'
import { useSearchParams } from 'react-router-dom'
import { getIndexuriPrimite } from '../../../shared/firebase/firestore'

const Utilitati        = lazy(() => import('./Utilitati'))
const UtilitatiMobile  = lazy(() => import('./UtilitatiMobile'))
const ValidareIndexuri = lazy(() => import('./ValidareIndexuri'))
const NotaAdministratie = lazy(() => import('./NotaAdministratie'))

// Ecran unic pentru indexuri și consum: citire, validarea indexurilor primite de la chiriași, nota către administrația blocului
export default function Citire() {
  const [params, setParams] = useSearchParams()
  const tab = ['validare', 'nota'].includes(params.get('tab')) ? params.get('tab') : 'citire'
  const [nr, setNr] = useState(0)
  const [mobil, setMobil] = useState(window.innerWidth <= 768)

  useEffect(() => {
    const h = () => setMobil(window.innerWidth <= 768)
    window.addEventListener('resize', h)
    return () => window.removeEventListener('resize', h)
  }, [])

  useEffect(() => {
    getIndexuriPrimite('asteptare').then(l => setNr(l.length)).catch(() => {})
  }, [tab])

  const alege = (id) => setParams(id === 'citire' ? {} : { tab: id })

  return (
    <div>
      <div style={{ background: 'var(--white)', borderBottom: '1px solid var(--border)', padding: '12px 12px 0' }}>
        <Taburi activ={tab} onSchimba={alege} style={{ marginBottom: 12 }} taburi={[
          { key: 'citire', icon: mobil ? 'ti-bolt' : 'ti-plug', label: 'Citire' },
          { key: 'validare', icon: 'ti-checks', label: 'De validat', extra: nr > 0 ? <span style={{ background: '#9B2C2C', color: '#fff', borderRadius: 10, fontSize: 11, padding: '1px 7px' }}>{nr}</span> : null },
          { key: 'nota', icon: 'ti-droplet', label: 'Notă administrație' },
        ]} />
      </div>
      <Suspense fallback={<div style={{ padding: 24, color: 'var(--slate)' }}>Se încarcă...</div>}>
        {tab === 'validare' ? <ValidareIndexuri /> : tab === 'nota' ? <NotaAdministratie /> : (mobil ? <UtilitatiMobile /> : <Utilitati />)}
      </Suspense>
    </div>
  )
}
