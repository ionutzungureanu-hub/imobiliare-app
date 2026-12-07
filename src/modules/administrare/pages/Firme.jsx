import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Topbar from '../../../shared/components/Topbar'
import Taburi from '../../../shared/components/Taburi'
import EntitatiEmitente from '../../facturare/pages/EntitatiEmitente'
import { FirmeDocumente } from './RegistruFirme'

// Firmele emitente: date (serie, TVA, scadență, text factură) și documente. Fiecare persoană vede doar firmele
// la care are acces; cine are acces la o firmă vede și face tot pentru ea. Accesul îl dă administratorul (Utilizatori și acces).
export default function Firme() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState(params.get('tab') === 'documente' ? 'documente' : 'date')
  const schimba = (t) => { setTab(t); setParams({ tab: t }, { replace: true }) }
  return (
    <>
      <Topbar title="Firme" subtitle="Datele și documentele firmelor la care ai acces" />
      <div className="content">
        <Taburi activ={tab} onSchimba={schimba} taburi={[{ key: 'date', label: 'Date firme', icon: 'ti-building-bank' }, { key: 'documente', label: 'Documente', icon: 'ti-files' }]} />
        {tab === 'date' ? <EntitatiEmitente incorporat /> : <FirmeDocumente incorporat />}
      </div>
    </>
  )
}
