import { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { ToastProvider, useToast } from './Toast'
import GlobalSearch from './GlobalSearch'
import { ConfirmareHost } from './Confirmare'
import ErrorBoundary from './ErrorBoundary'
import { numarIndexuriPrimite, numarMesajeNecitite, numarNotificari, getCasute } from '../firebase/firestore'
import { useMeniu } from '../context/MeniuContext'
import { moduleDinCale } from '../config/moduleCatalog'
import { pornesteAccesibilitate } from '../utils/accesibilitate'

const Badge = ({ n }) => n > 0 ? (
  <span style={{ marginLeft: 'auto', background: '#9B2C2C', color: '#fff', borderRadius: 10, fontSize: 11, fontWeight: 700, padding: '1px 7px' }}>{n}</span>
) : null

// Salut o singură dată pe sesiune, cu apelativul ales în Configurare
function Salut() {
  const toast = useToast()
  const { profile } = useAuth()
  useEffect(() => {
    if (!profile?.apelativ) return
    try {
      if (sessionStorage.getItem('salut')) return
      sessionStorage.setItem('salut', '1')
    } catch {}
    const h = new Date().getHours()
    const m = h < 5 ? 'Noapte bună' : h < 12 ? 'Bună dimineața' : h < 18 ? 'Bună ziua' : 'Bună seara'
    toast(`${m}, ${profile.apelativ}!`)
  }, [profile?.apelativ])
  return null
}

export default function Layout() {
  const { user, profile, isAdmin, logout, casuteIds } = useAuth()
  const navigate  = useNavigate()
  const location  = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const handleLogout = async () => { await logout(); navigate('/login') }
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768)
  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth <= 768)
    window.addEventListener('resize', handler)
    return () => window.removeEventListener('resize', handler)
  }, [])
  useEffect(() => pornesteAccesibilitate(), [])
  const [inAsteptare, setInAsteptare] = useState(0)
  useEffect(() => {
    numarIndexuriPrimite('asteptare').then(setInAsteptare).catch(() => {})
  }, [location.pathname])
  // Mesaje necitite în Comunicare (pe adresele la care are drept; administratorul pe toate)
  const [necitite, setNecitite] = useState(0)
  useEffect(() => {
    let viu = true
    ;(async () => {
      try {
        const ids = isAdmin ? (await getCasute()).filter(c => c.activ !== false).map(c => c.id) : (casuteIds || [])
        const n = ids.length ? await numarMesajeNecitite(ids) : 0
        if (viu) setNecitite(n)
      } catch { /* insigna e opțională */ }
    })()
    return () => { viu = false }
  }, [location.pathname, isAdmin, (casuteIds || []).join(',')])
  const [notif, setNotif] = useState(0)
  useEffect(() => { numarNotificari().then(setNotif).catch(() => {}) }, [location.pathname])
  const nrBadge = (b) => b === 'indexuri' ? inAsteptare : b === 'comunicare' ? necitite : b === 'sarcini' ? notif : 0
  const { moduleMeniu, bara } = useMeniu()
  // Meniul decide ce se vede (Setări → Administrare meniu)
  const nav = moduleMeniu().map(m => ({ key: m.key, to: m.to, icon: m.icon, label: m.label, section: m.section, badge: m.badge }))
  const MOBILE_NAV = bara().map(m => ({ to: m.to, icon: m.icon, label: m.scurt || m.label, badge: m.badge }))
  // Meniu în cascadă: fiecare secțiune se desface și arată paginile ei; secțiunea cu o singură pagină e link direct
  const ICON_SECTIUNE = { 'Acasă': 'ti-home', 'Imobile': 'ti-building', 'Clienți': 'ti-users', 'Furnizori': 'ti-truck-delivery', 'Firme': 'ti-building-bank', 'Documente și rapoarte': 'ti-books', 'Administrare': 'ti-settings' }
  const sectiuni = []
  nav.forEach(m => {
    let g = sectiuni.find(x => x.nume === m.section)
    if (!g) { g = { nume: m.section, items: [] }; sectiuni.push(g) }
    g.items.push(m)
  })
  const moduleActiv = moduleDinCale(location.pathname)
  const sectiuneActiva = moduleActiv?.section
  const taburiSectiune = sectiuni.find(g => g.nume === sectiuneActiva)?.items || []
  // secțiunile desfăcute: se țin minte, iar cea în care te afli se desface singură
  const [deschise, setDeschise] = useState(() => { try { return JSON.parse(localStorage.getItem('meniu_deschise') || '{}') } catch { return {} } })
  useEffect(() => {
    if (!sectiuneActiva) return
    setDeschise(d => (d[sectiuneActiva] ? d : { ...d, [sectiuneActiva]: true }))
  }, [sectiuneActiva])
  useEffect(() => { try { localStorage.setItem('meniu_deschise', JSON.stringify(deschise)) } catch {} }, [deschise])
  const comuta = (nume) => setDeschise(d => ({ ...d, [nume]: !d[nume] }))

  return (
    <ToastProvider>
      <Salut />
      <ConfirmareHost />
      <a href="#continut" className="skip-link">Sari la conținut</a>
      <div className="app">
        <div className={`sidebar-overlay${sidebarOpen ? ' open' : ''}`} onClick={() => setSidebarOpen(false)} />

        <aside className={`sidebar${sidebarOpen ? ' open' : ''}`}>
          <div className="sidebar-logo">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <img src="/logo-rentis-mark-light.png" alt="Rentis" style={{ width: 168, height: 'auto', display: 'block' }} />
              <button onClick={() => setSidebarOpen(false)} className="sidebar-close-btn"
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: '#D9BF8A', padding: 4, display: 'none' }}>
                <i className="ti ti-x" />
              </button>
            </div>
            <div className="sidebar-logo-sub">Intelligent Property Management</div>
          </div>

          <nav className="sidebar-nav" aria-label="Meniu principal">
            {sectiuni.map(g => {
              const total = g.items.reduce((t, m) => t + nrBadge(m.badge), 0)
              const icon = ICON_SECTIUNE[g.nume] || g.items[0].icon
              if (g.nume === 'Acasă') { // munca de zi cu zi: link-uri directe, cu insigne vizibile
                return (
                  <div key={g.nume}>
                    {g.items.map(m => (
                      <NavLink key={m.key} to={m.to} className={() => `nav-item${moduleActiv?.key === m.key ? ' active' : ''}`} onClick={() => setSidebarOpen(false)}>
                        <i className={`ti ${m.icon}`} />
                        {m.label}
                        {nrBadge(m.badge) > 0 && <Badge n={nrBadge(m.badge)} />}
                      </NavLink>
                    ))}
                  </div>
                )
              }
              if (g.items.length === 1) {
                return (
                  <NavLink key={g.nume} to={g.items[0].to}
                    className={() => `nav-item${sectiuneActiva === g.nume ? ' active' : ''}`}
                    onClick={() => setSidebarOpen(false)}>
                    <i className={`ti ${icon}`} />
                    {g.nume}
                    {total > 0 && <Badge n={total} />}
                  </NavLink>
                )
              }
              const deschis = !!deschise[g.nume]
              return (
                <div key={g.nume}>
                  <button type="button" className={`nav-item nav-group${sectiuneActiva === g.nume ? ' active' : ''}`}
                    aria-expanded={deschis} onClick={() => comuta(g.nume)}>
                    <i className={`ti ${icon}`} />
                    {g.nume}
                    {!deschis && total > 0 && <Badge n={total} />}
                    <i className={`ti ti-chevron-${deschis ? 'up' : 'down'} nav-chevron`} style={{ marginLeft: !deschis && total > 0 ? 6 : 'auto' }} />
                  </button>
                  {deschis && (
                    <div className="nav-sub-list" role="group" aria-label={g.nume}>
                      {g.items.map(m => (
                        <NavLink key={m.key} to={m.to}
                          className={() => `nav-item nav-sub${moduleActiv?.key === m.key ? ' active' : ''}`}
                          onClick={() => setSidebarOpen(false)}>
                          {m.label}
                          {nrBadge(m.badge) > 0 && <Badge n={nrBadge(m.badge)} />}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </nav>

          <div className="sidebar-footer">
            <div style={{ fontSize: 12, color: '#F3EEE3', marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {profile?.nume || user?.email}
            </div>
            <div style={{ fontSize: 10, color: '#D9BF8A', marginBottom: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.16em' }}>
              {isAdmin ? '⬤ Administrator' : '⬤ Manager'}
            </div>
            <button className="btn btn-ghost btn-sm sidebar-logout" style={{ width: '100%' }} onClick={handleLogout}>
              <i className="ti ti-logout" /> Deconectare
            </button>
          </div>
        </aside>

        <div className="main" id="continut" role="main">
          <div className="topbar" style={{ position: 'sticky', top: 0, zIndex: 50 }}>
            <div className="topbar-head" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button className="hamburger" onClick={() => setSidebarOpen(true)}>
                <i className="ti ti-menu-2" />
              </button>
              <div className="topbar-left">
                {sectiuneActiva && taburiSectiune.length > 1 && <div className="crumb">{sectiuneActiva}</div>}
                <h1>{getPageTitle(location.pathname)}</h1>
              </div>
            </div>
            <GlobalSearch isAdmin={isAdmin} isMobile={isMobile} />
            <div className="topbar-right" id="topbar-actions" />
          </div>
          <ErrorBoundary key={location.pathname}><Outlet /></ErrorBoundary>
        </div>

        <nav className="mobile-nav" aria-label="Navigare rapidă">
          <div className="mobile-nav-items">
            {MOBILE_NAV.map(item => (
              <NavLink key={item.to} to={item.to}
                className={({ isActive }) => `mobile-nav-item${isActive ? ' active' : ''}`}>
                <i className={`ti ${item.icon}`} />
                {item.label}
                {item.badge && nrBadge(item.badge) > 0 && (
                  <span style={{ position: 'absolute', top: 2, right: '22%', background: '#9B2C2C', color: '#fff', borderRadius: 10, fontSize: 10, fontWeight: 700, padding: '0 5px' }}>{nrBadge(item.badge)}</span>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </ToastProvider>
  )
}

function getPageTitle(path) {
  const map = {
    '/dashboard': 'Dashboard', '/clienti': 'Lista clienți',
    '/spatii': 'Imobile și spații', '/utilitati': 'Utilități',
    '/utilitati-mobile': 'Citire rapidă', '/citire': 'Indexuri consum', '/facturi': 'Facturi', '/facturi-utilitati': 'Facturi utilități primite', '/de-primit': 'De primit', '/de-platit': 'De plătit', '/firme': 'Firme', '/sarcini': 'Sarcini', '/extras-banca': 'Import extras de cont', '/comunicare-clienti': 'Comunicare clienți', '/comunicare-furnizori': 'Comunicare furnizori', '/locuri-consum': 'Locuri de consum', '/fisa-lunii': 'Registru lunar', '/locuri-consum': 'Locuri de consum', '/audit': 'Istoric și verificare', '/entitati': 'Firme emitente', '/facturi-test': 'Test extragere facturi', '/cartonas': 'Cartonaș consumuri',
    '/nota-calcul': 'Notă de calcul',
    '/validare-indexuri': 'Validare indexuri',
    '/biblioteca': 'Arhivă documente', '/contracte': 'Contracte', '/rapoarte': 'Rapoarte',
    '/emite': 'Factură chirie',
    '/emite-utilitati': 'Factură utilități', '/emise': 'Facturi emise',
    '/furnizori': 'Furnizori', '/utilizatori': 'Utilizatori', '/config': 'Configurare',
    '/acces': 'Acces imobile', '/meniu': 'Administrare meniu', '/portal-chiriasi': 'Portal chiriași',
  }
  return map[path] || map[path.split('/').slice(0, 2).join('/')] || 'Rentis'
}
