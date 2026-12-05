// Mesajul trimis chiriașului împreună cu linkul de portal.
// Textul de bază e editabil per spațiu (`mesajTrimitere`); lista contoarelor bifate se adaugă automat.
export const MESAJ_IMPLICIT = 'Bună ziua! Vă rog să trimiteți indexurile contoarelor dvs. și poza lor'

export const numeContor = (c) => c.denumire || c.tip || 'Contor'

// Contoarele cerute chiriașului: cele din instantaneul portalului, filtrate după bife.
export const contoareActive = (p) =>
  (p?.contoare || []).filter(c => (p.utilitatiActive ? p.utilitatiActive.includes(numeContor(c)) : true))

export const mesajPortal = (p, url) => {
  const baza = (p?.mesajTrimitere || MESAJ_IMPLICIT).trim().replace(/[:.\s]+$/, '')
  const lista = contoareActive(p).map(c => numeContor(c).toLowerCase())
  return `${baza}${lista.length ? ` (${lista.join(', ')})` : ''}: ${url}`
}
