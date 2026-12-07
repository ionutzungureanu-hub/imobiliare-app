import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth'
import { auth } from '../firebase/config'
import { getUserProfile, getAccesUser, setScope, updateUserProfile, getEntitatiAccesUser, getCasuteAccesUser, upsertDirector } from '../firebase/firestore'
import { setApelativ, adreseaza } from '../utils/apelativ'

// Confirmările din aplicație se adresează direct: „Ionuț, ștergi contractul?”
if (typeof window !== 'undefined' && !window.__confirmApelativ) {
  const _confirm = window.confirm.bind(window)
  window.confirm = (m) => _confirm(adreseaza(String(m)))
  window.__confirmApelativ = true
}

const AuthContext = createContext(null)

// Model de acces:
//  • administrator general = users/{uid}.rol === 'admin'  → vede tot
//  • ceilalți au acces pe imobil: acces/{uid}.imobile = { imobilId: 1|2|3 }
//      1 Vizualizare · 2 Operare · 3 Administrare
//  • cont fără profil și fără acces → nu vede nimic
export function AuthProvider({ children }) {
  const [user,    setUser]    = useState(null)
  const [profile, setProfile] = useState(null)
  const [acces,   setAcces]   = useState(null)
  const [entIds,  setEntIds]   = useState([])
  const [casuteIds, setCasuteIds] = useState([])
  const [loading, setLoading] = useState(true)

  const incarca = useCallback(async (u) => {
    if (!u) { setProfile(null); setAcces(null); setEntIds([]); setCasuteIds([]); setScope({ admin: false, ids: [], ent: [] }); return }
    // Cele trei citiri pornesc deodată (entitățile se ignoră pentru administrator)
    const [rProf, rAcc, rEnt, rCas] = await Promise.allSettled([getUserProfile(u.uid), getAccesUser(u.uid), getEntitatiAccesUser(u.uid), getCasuteAccesUser(u.uid)])
    const prof = rProf.status === 'fulfilled' ? rProf.value : (console.warn('profil', rProf.reason), null)
    const acc  = rAcc.status === 'fulfilled' ? rAcc.value : (console.warn('acces', rAcc.reason), null)
    const activ  = !prof || prof.activ !== false
    const admin  = !!prof && prof.rol === 'admin' && activ
    const ids    = activ && acc ? Object.keys(acc.imobile || {}).filter(k => (acc.imobile[k] || 0) >= 1) : []
    const ent = activ && !admin && rEnt.status === 'fulfilled' ? (rEnt.value || []) : []
    setScope({ admin, ids, ent })      // înainte de orice încărcare de date
    setEntIds(ent)
    setCasuteIds(activ && rCas.status === 'fulfilled' ? (rCas.value || []) : [])
    setApelativ(prof?.apelativ || '')
    setProfile(prof)
    setAcces(acc)
    if (activ) upsertDirector(u.uid, prof?.nume || prof?.numeAfisat || (u.email || '').split('@')[0], u.email || '').catch(() => {})
  }, [])

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async u => {
      setUser(u)
      await incarca(u)
      setLoading(false)
    })
    return unsub
  }, [incarca])

  const login    = (email, password) => signInWithEmailAndPassword(auth, email, password)
  const logout   = () => signOut(auth)
  const reload   = () => incarca(auth.currentUser)
  const salveazaApelativ = async (v) => {
    const val = (v || '').trim()
    await updateUserProfile(auth.currentUser.uid, { apelativ: val })
    setApelativ(val)
    setProfile(p => ({ ...(p || {}), apelativ: val }))
  }

  const activ    = !profile || profile.activ !== false
  const isAdmin  = !!profile && profile.rol === 'admin' && activ
  const harta    = (activ && acces?.imobile) || {}
  const accessIds = isAdmin ? [] : Object.keys(harta).filter(k => harta[k] >= 1)

  // Nivelul utilizatorului pe un imobil (admin general = 3)
  const nivelPe   = (imobilId) => isAdmin ? 3 : (harta[imobilId] || 0)
  const canView   = (imobilId) => nivelPe(imobilId) >= 1
  const canWrite  = (imobilId) => nivelPe(imobilId) >= 2
  const canAdmin  = (imobilId) => nivelPe(imobilId) >= 3
  const imobileAdministrate = null
  const esteDelegat = false
  const canEnt    = (entId) => isAdmin || entIds.includes(entId)
  const faraAcces = !!user && !isAdmin && accessIds.length === 0 && entIds.length === 0 && casuteIds.length === 0

  return (
    <AuthContext.Provider value={{
      user, profile, acces, loading, login, logout, reload, salveazaApelativ,
      isAdmin, accessIds, nivelPe, canView, canWrite, canAdmin,
      imobileAdministrate, esteDelegat, faraAcces, entitatiIds: entIds, canEnt, casuteIds,
    }}>
      {!loading && children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
