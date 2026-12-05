import { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { ToastProvider, useToast } from './Toast'
import GlobalSearch from './GlobalSearch'
import ErrorBoundary from './ErrorBoundary'
import { getIndexuriPrimite, getCereriPortal } from '../firebase/firestore'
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
  const { user, profile, isAdmin, logout } = useAuth()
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
  const [cereriNoi, setCereriNoi] = useState(0)
  useEffect(() => {
    getIndexuriPrimite('asteptare').then(l => setInAsteptare(l.length)).catch(() => {})
    getCereriPortal('nou').then(l => setCereriNoi(l.length)).catch(() => {})
  }, [location.pathname])
  const nrBadge = (b) => b === 'indexuri' ? inAsteptare : b === 'cereri' ? cereriNoi : 0
  const { moduleMeniu, bara } = useMeniu()
  // Meniul decide ce se vede (Setări → Administrare meniu)
  const nav = moduleMeniu().map(m => ({ to: m.to, icon: m.icon, label: m.label, section: m.section, badge: m.badge }))
  const MOBILE_NAV = bara().map(m => ({ to: m.to, icon: m.icon, label: m.scurt || m.label, badge: m.badge }))
  // Meniul are un singur element pe secțiune; paginile secțiunii apar ca file deasupra conținutului
  const ICON_SECTIUNE = { 'Acasă': 'ti-home', 'Imobile': 'ti-building', 'Clienți': 'ti-users', 'Furnizori': 'ti-plug-connected', 'Facturare': 'ti-receipt', 'Rapoarte': 'ti-chart-bar', 'Arhivă documente': 'ti-archive', 'Administrare': 'ti-settings' }
  const sectiuni = []
  nav.forEach(m => {
    let g = sectiuni.find(x => x.nume === m.section)
    if (!g) { g = { nume: m.section, items: [] }; sectiuni.push(g) }
    g.items.push(m)
  })
  const sectiuneActiva = moduleDinCale(location.pathname)?.section
  const taburiSectiune = sectiuni.find(g => g.nume === sectiuneActiva)?.items || []

  return (
    <ToastProvider>
      <Salut />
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
              return (
                <NavLink key={g.nume} to={g.items[0].to}
                  className={() => `nav-item${sectiuneActiva === g.nume ? ' active' : ''}`}
                  onClick={() => setSidebarOpen(false)}>
                  <i className={`ti ${ICON_SECTIUNE[g.nume] || g.items[0].icon}`} />
                  {g.nume}
                  {total > 0 && <Badge n={total} />}
                </NavLink>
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button className="hamburger" onClick={() => setSidebarOpen(true)}>
                <i className="ti ti-menu-2" />
              </button>
              <div className="topbar-left">
                <h1>{getPageTitle(location.pathname)}</h1>
              </div>
            </div>
            <GlobalSearch isAdmin={isAdmin} isMobile={isMobile} />
            <div className="topbar-right" id="topbar-actions" />
          </div>
          {taburiSectiune.length > 1 && (
            <div role="tablist" aria-label="Pagini din secțiune" style={{ display: 'flex', gap: 2, background: 'var(--white)', borderBottom: '1px solid var(--border)', padding: '0 20px', overflowX: 'auto' }}>
              {taburiSectiune.map(t => {
                const on = moduleDinCale(location.pathname)?.key === t.key
                return (
                  <NavLink key={t.key} to={t.to} role="tab" aria-selected={on} style={{
                    padding: '12px 16px', whiteSpace: 'nowrap', textDecoration: 'none', fontSize: 13, fontWeight: 600,
                    borderBottom: `3px solid ${on ? 'var(--blue)' : 'transparent'}`, color: on ? 'var(--blue)' : 'var(--slate)',
                  }}>
                    {t.label}
                    {t.badge && nrBadge(t.badge) > 0 && <span style={{ marginLeft: 6, background: '#9B2C2C', color: '#fff', borderRadius: 10, fontSize: 11, fontWeight: 700, padding: '1px 7px' }}>{nrBadge(t.badge)}</span>}
                  </NavLink>
                )
              })}
            </div>
          )}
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
    '/dashboard': 'Dashboard', '/clienti': 'Clienți',
    '/spatii': 'Imobile și spații', '/utilitati': 'Utilități',
    '/utilitati-mobile': 'Citire rapidă', '/citire': 'Citire indexuri', '/comunicare': 'Comunicare', '/facturi': 'Facturi', '/facturi-utilitati': 'Facturi utilități primite', '/fisa-lunii': 'Fișa lunii', '/locuri-consum': 'Locuri de consum', '/audit': 'Istoric și verificare', '/entitati': 'Firme emitente', '/facturi-test': 'Test extragere facturi', '/cartonas': 'Cartonaș consumuri',
    '/nota-calcul': 'Notă de calcul', '/nota-administratie': 'Notă apă bloc',
    '/validare-indexuri': 'Validare indexuri',
    '/biblioteca': 'Arhivă documente', '/contracte': 'Contracte', '/rapoarte': 'Rapoarte',
    '/emite': 'Factură chirie',
    '/emite-utilitati': 'Factură utilități', '/emise': 'Facturi emise',
    '/furnizori': 'Furnizori', '/utilizatori': 'Utilizatori', '/config': 'Configurare',
    '/acces': 'Acces imobile', '/meniu': 'Administrare meniu', '/portal-chiriasi': 'Portal chiriași',
  }
  return map[path] || map[path.split('/').slice(0, 2).join('/')] || 'Rentis'
}
