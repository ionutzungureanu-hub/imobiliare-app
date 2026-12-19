import { useEffect, useState } from 'react'
import Topbar from '../../../shared/components/Topbar'
import { useToast } from '../../../shared/components/Toast'
import { useImobile } from '../../../shared/hooks/useImobile'
import { getFurnizori, getLocuriConsum, getFacturiUtilitati } from '../../../shared/firebase/firestore'
import { mesajEroare } from '../../../shared/utils/eroare'
import { seMatchFurnizor } from '../services/frecventaFacturi'
import DePrimit from './DePrimit'
import DePlatit from './DePlatit'
import { SceletTabel } from '../../../shared/components/Schelet'

// Ecranele de lucru cu facturile primite (secțiunea „Utilități”): ce trebuie primit și ce trebuie plătit.
// Folosesc aceleași date ca Administrare → Furnizori / Locuri de consum, în limita drepturilor fiecăruia pe imobil.
function useDate() {
  const toast = useToast()
  const { imobile } = useImobile()
  const [d, setD] = useState({ furnizori: [], locuri: [], facturi: [], incarc: true })
  const incarca = async () => {
    try {
      const [furnizori, locuri, facturi] = await Promise.all([getFurnizori().catch(() => []), getLocuriConsum().catch(() => []), getFacturiUtilitati().catch(() => [])])
      setD({ furnizori, locuri, facturi, incarc: false })
    } catch (e) { toast(mesajEroare(e, 'Încărcare'), 'error'); setD(x => ({ ...x, incarc: false })) }
  }
  useEffect(() => { incarca() }, [])
  return { ...d, imobile, incarca }
}

export function PaginaDePrimit({ incorporat = false } = {}) {
  const { locuri, facturi, imobile, incarc } = useDate()
  return (
    <>
      {!incorporat && <Topbar title="De primit" subtitle="Ce facturi trebuie să primești în fiecare lună și ce lipsește" />}
      <div className={incorporat ? undefined : 'content'}>{incarc ? <SceletTabel randuri={5} coloane={5} /> : <DePrimit locuri={locuri} facturi={facturi} imobile={imobile} />}</div>
    </>
  )
}

export function PaginaDePlatit({ incorporat = false } = {}) {
  const { furnizori, locuri, facturi, imobile, incarc, incarca } = useDate()
  return (
    <>
      {!incorporat && <Topbar title="De plătit" subtitle="Facturile neplătite, pe cine plătește, și plățile făcute" />}
      <div className={incorporat ? undefined : 'content'}>
        {incarc ? <SceletTabel randuri={5} coloane={5} />
          : <DePlatit facturi={facturi} locuri={locuri} imobile={imobile} onSchimbat={incarca}
              contPlata={(f) => furnizori.find(x => seMatchFurnizor(x.nume, f.furnizor))?.contPlata || ''} />}
      </div>
    </>
  )
}
