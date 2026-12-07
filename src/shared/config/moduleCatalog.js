// Catalogul modulelor aplicației: o singură sursă pentru meniul desktop, meniul mobil, bara de jos,
// cartonașele din Dashboard, căutarea globală și blocarea paginilor ascunse.
// d = vizibil pe desktop · m = vizibil pe mobil · h = apare pe pagina Acasă (cartonașe)
// badge = 'indexuri' | 'cereri' | 'comunicare' (număr afișat lângă link)
// fix = nu poate fi ascuns · adminOnly = doar administratorul general · inMeniu:false = nu apare ca link în meniu
// „Comunicare” și „Firme” apar și celor care nu sunt administratori doar dacă au acces la cel puțin o adresă / firmă (vezi MeniuContext)
export const SECTIUNI = ['Acasă', 'Clienți', 'Imobile', 'Furnizori', 'Firme', 'Comunicare', 'Rapoarte', 'Arhivă documente', 'Administrare']

export const MODULE = [
  { key: 'dashboard',   to: '/dashboard',          paths: ['/dashboard'], icon: 'ti-layout-dashboard', label: 'Dashboard', scurt: 'Acasă', section: 'Acasă', fix: true, def: { d: true, m: true, h: true } },

  { key: 'clienti',     to: '/clienti',            paths: ['/clienti'], icon: 'ti-users', label: 'Lista clienți', scurt: 'Clienți', section: 'Clienți', def: { d: true, m: true, h: true } },
  { key: 'citire',      to: '/citire',             paths: ['/citire', '/utilitati', '/utilitati-mobile', '/validare-indexuri', '/nota-administratie'], icon: 'ti-bolt', label: 'Indexuri consum', scurt: 'Citire', section: 'Clienți', badge: 'indexuri', def: { d: true, m: true, h: true } },
  { key: 'fisa_lunii', to: '/fisa-lunii', paths: ['/fisa-lunii'], icon: 'ti-checklist', label: 'Registru lunar', scurt: 'Registru', section: 'Clienți', def: { d: true, m: true, h: true } },
  { key: 'facturi',     to: '/facturi',            paths: ['/facturi', '/emite', '/emite-utilitati', '/emise'], icon: 'ti-receipt', label: 'Emitere și încasări', section: 'Clienți', def: { d: true, m: false, h: true } },
  { key: 'nota',        to: '/nota-administratie', paths: [], icon: 'ti-droplet', label: 'Notă apă bloc', section: 'Clienți', inMeniu: false, def: { d: true, m: true, h: true } },
  { key: 'nota_calcul', to: '/nota-calcul',        paths: ['/nota-calcul'], icon: 'ti-calculator', label: 'Notă de calcul', scurt: 'Notă', section: 'Clienți', inMeniu: false, def: { d: true, m: true, h: true } },

  { key: 'spatii',      to: '/spatii',             paths: ['/spatii'], icon: 'ti-building', label: 'Imobile și spații', section: 'Imobile', def: { d: true, m: false, h: true } },
  { key: 'contracte',   to: '/contracte',          paths: ['/contracte'], icon: 'ti-file-text', label: 'Contracte', section: 'Imobile', def: { d: true, m: false, h: true } },
  { key: 'locuri_consum', to: '/locuri-consum', paths: ['/locuri-consum'], icon: 'ti-plug-connected', label: 'Locuri de consum', section: 'Administrare', adminOnly: true, def: { d: true, m: false, h: false } },

  { key: 'furnizori',   to: '/furnizori',          paths: ['/furnizori'], icon: 'ti-truck-delivery', label: 'Furnizori', section: 'Administrare', adminOnly: true, def: { d: true, m: false, h: false } },
  { key: 'facturi_utilitati', to: '/facturi-utilitati', paths: ['/facturi-utilitati'], icon: 'ti-mail-opened', label: 'Facturi utilități', scurt: 'Utilități', section: 'Furnizori', def: { d: true, m: false, h: false } },

  { key: 'comunicare', to: '/comunicare', paths: ['/comunicare'], icon: 'ti-mail', label: 'E-mail', section: 'Comunicare', badge: 'comunicare', def: { d: true, m: true, h: false } },
  { key: 'conv_clienti',   to: '/comunicare-clienti',   paths: ['/comunicare-clienti'],   icon: 'ti-users', label: 'Clienți', section: 'Comunicare', def: { d: true, m: false, h: false } },
  { key: 'conv_furnizori', to: '/comunicare-furnizori', paths: ['/comunicare-furnizori'], icon: 'ti-truck-delivery', label: 'Furnizori', section: 'Comunicare', def: { d: true, m: false, h: false } },
  { key: 'sarcini', to: '/sarcini', paths: ['/sarcini'], icon: 'ti-checklist', label: 'Sarcini', section: 'Comunicare', badge: 'sarcini', def: { d: true, m: true, h: false } },
  { key: 'portal',      to: '/portal-chiriasi',    paths: ['/portal-chiriasi'], icon: 'ti-link', label: 'Portal chiriași', section: 'Comunicare', def: { d: true, m: true, h: true } },

  { key: 'biblioteca',  to: '/biblioteca',         paths: ['/biblioteca'], icon: 'ti-archive', label: 'Arhivă documente', section: 'Arhivă documente', def: { d: true, m: true, h: true } },
  { key: 'rapoarte',    to: '/rapoarte',           paths: ['/rapoarte'], icon: 'ti-chart-bar', label: 'Rapoarte', section: 'Rapoarte', def: { d: true, m: false, h: true } },
  { key: 'extras_banca', to: '/extras-banca', paths: ['/extras-banca'], icon: 'ti-building-bank', label: 'Import extras de cont', section: 'Firme', def: { d: true, m: false, h: false } },
  { key: 'firme',      to: '/firme',             paths: ['/firme', '/entitati'], icon: 'ti-building-bank', label: 'Firme', section: 'Firme', def: { d: true, m: false, h: false } },

  { key: 'utilizatori', to: '/utilizatori',        paths: ['/utilizatori'], icon: 'ti-user-cog', label: 'Utilizatori și acces', section: 'Administrare', adminOnly: true, fix: true, def: { d: true, m: false, h: true } },
  { key: 'acces',       to: '/acces',              paths: ['/acces'], icon: 'ti-key', label: 'Acces imobile', section: 'Administrare', adminOnly: true, inMeniu: false, fix: true, def: { d: true, m: false, h: false } },
  { key: 'casute',     to: '/adrese-email',       paths: ['/adrese-email'], icon: 'ti-mail-cog', label: 'Adrese e-mail', section: 'Administrare', adminOnly: true, def: { d: true, m: false, h: false } },
  { key: 'config',      to: '/config',             paths: ['/config'], icon: 'ti-settings', label: 'Configurare și meniu', section: 'Administrare', adminOnly: true, fix: true, def: { d: true, m: false, h: true } },
  { key: 'meniu',       to: '/meniu',              paths: ['/meniu'], icon: 'ti-layout-sidebar', label: 'Administrare meniu', section: 'Administrare', adminOnly: true, inMeniu: false, fix: true, def: { d: true, m: false, h: false } },
  { key: 'cartonas',    to: '/cartonas',           paths: ['/cartonas'], icon: 'ti-id-badge-2', label: 'Cartonaș consumuri', section: 'Administrare', adminOnly: true, def: { d: true, m: false, h: false } },
  { key: 'facturi_test', to: '/facturi-test', paths: ['/facturi-test'], icon: 'ti-file-search', label: 'Test extragere facturi', section: 'Administrare', adminOnly: true, def: { d: false, m: false, h: false } },
  { key: 'audit',      to: '/audit',             paths: ['/audit'], icon: 'ti-history', label: 'Istoric și verificare', section: 'Administrare', adminOnly: true, def: { d: true, m: false, h: false } },
]

export const MODULE_PE_CHEIE = Object.fromEntries(MODULE.map(m => [m.key, m]))
export const BARA_IMPLICIT = ['dashboard', 'clienti', 'citire', 'nota_calcul']
export const MAX_BARA = 4

// Modulul căruia îi aparține o adresă (ex. „/spatii/abc/portal” → spatii)
export const moduleDinCale = (cale) => {
  const p = String(cale || '').split('?')[0]
  return MODULE.find(m => m.paths.some(x => p === x || p.startsWith(x + '/'))) || null
}

// Valoarea efectivă: excepție pe persoană → meniu standard → implicit
export const esteVizibil = (cfg, uid, isAdmin, key, p) => {
  const m = MODULE_PE_CHEIE[key]
  if (!m) return true
  if (m.adminOnly) return !!isAdmin && (m.fix || valoare(cfg, uid, m, p))
  if (m.fix) return true
  return valoare(cfg, uid, m, p)
}
const valoare = (cfg, uid, m, p) => {
  const pers = cfg?.persoane?.[uid]?.[m.key]?.[p]
  if (typeof pers === 'boolean') return pers
  const std = cfg?.standard?.[m.key]?.[p]
  if (typeof std === 'boolean') return std
  return m.def[p]
}
export const valoareStandard = (cfg, key, p) => valoare(cfg, null, MODULE_PE_CHEIE[key], p)

// Ordinea: lista salvată, apoi restul în ordinea implicită; secțiunile rămân în ordinea fixă
export const moduleOrdonate = (cfg) => {
  const ord = cfg?.ordine || []
  const poz = (k) => { const i = ord.indexOf(k); return i === -1 ? 1000 + MODULE.findIndex(m => m.key === k) : i }
  return [...MODULE].sort((a, b) => {
    const sa = SECTIUNI.indexOf(a.section), sb = SECTIUNI.indexOf(b.section)
    return sa !== sb ? sa - sb : poz(a.key) - poz(b.key)
  })
}
