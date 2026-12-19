import { useEffect, useState } from 'react'

// true pe ecran de telefon (≤768px); se actualizează la redimensionare
export function useMobil() {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 768)
  useEffect(() => { const h = () => setM(window.innerWidth <= 768); window.addEventListener('resize', h); return () => window.removeEventListener('resize', h) }, [])
  return m
}
