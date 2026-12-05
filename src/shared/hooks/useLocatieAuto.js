import { useEffect } from 'react'

// Alege automat imobilul când ai acces la unul singur și spațiul când imobilul are un singur spațiu,
// ca paginile să nu mai ceară o alegere inutilă. Întoarce ce se poate ascunde din selector.
export function useLocatieAuto({ imobile = [], spatii = [], imobilId, setImobilId, spatiuId, setSpatiuId }) {
  const unImobil = imobile.length === 1
  useEffect(() => {
    if (unImobil && imobilId !== imobile[0].id) setImobilId(imobile[0].id)
  }, [unImobil, imobile[0]?.id])

  const spImobil = spatii.filter(s => s.imobilId === imobilId)
  const unSpatiu = !!imobilId && spImobil.length === 1
  useEffect(() => {
    if (unSpatiu && spatiuId !== spImobil[0].id) setSpatiuId(spImobil[0].id)
  }, [unSpatiu, imobilId, spImobil[0]?.id])

  return { ascundeImobil: unImobil, ascundeSpatiu: unSpatiu, spatiuUnic: unSpatiu ? spImobil[0] : null }
}
