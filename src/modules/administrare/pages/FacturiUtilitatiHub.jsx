import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Topbar from '../../../shared/components/Topbar'
import Taburi from '../../../shared/components/Taburi'
import FacturiUtilitati from './FacturiUtilitati'
import { PaginaDePrimit, PaginaDePlatit } from './DateUtilitati'

const TABURI = [
  { key: 'primite', label: 'Facturi primite', icon: 'ti-mail-opened' },
  { key: 'deprimit', label: 'De primit', icon: 'ti-inbox' },
  { key: 'deplatit', label: 'De plătit', icon: 'ti-credit-card' },
]

// Secțiunea „Furnizori” → Facturi utilități: facturile primite, ce mai trebuie primit și ce mai trebuie plătit.
export default function FacturiUtilitatiHub() {
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState(TABURI.some(t => t.key === params.get('tab')) ? params.get('tab') : 'primite')
  const schimba = (t) => { setTab(t); setParams({ tab: t }, { replace: true }) }
  return (
    <>
      <Topbar title="Facturi utilități" subtitle="Facturi primite de la furnizori, ce lipsește și ce trebuie plătit" />
      <div className="content">
        <Taburi activ={tab} onSchimba={schimba} taburi={TABURI} />
        {tab === 'primite' ? <FacturiUtilitati incorporat /> : tab === 'deprimit' ? <PaginaDePrimit incorporat /> : <PaginaDePlatit incorporat />}
      </div>
    </>
  )
}
