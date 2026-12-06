import { auth } from '../firebase/config'

// Apeluri către funcțiile server din Comunicare (trimitere prin Resend, atașamente cu URL semnat).
const apel = async (functie, payload) => {
  const user = auth.currentUser
  if (!user) throw new Error('Nu ești autentificat.')
  const idToken = await user.getIdToken()
  let r
  try {
    r = await fetch(`/.netlify/functions/${functie}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, idToken }) })
  } catch { throw new Error('Serverul nu poate fi contactat.') }
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error || `Eroare server (${r.status}).`)
  return d
}

export const trimiteMesajCasuta = (p) => apel('comunicare-trimite', p)
export const stergeDefinitiv = (p) => apel('comunicare-sterge', p)
export const copiazaInArhiva = (p) => apel('comunicare-arhiveaza', p)
export const urlAtasament = (mesajId, index) => apel('comunicare-atasament', { mesajId, index }).then(d => d.url)

// Fișier din <input type="file"> → { nume, tip, base64 }
export const fisierBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve({ nume: file.name, tip: file.type || 'application/octet-stream', base64: String(r.result).split(',')[1] || '' })
  r.onerror = () => reject(new Error('Nu am putut citi fișierul.'))
  r.readAsDataURL(file)
})
