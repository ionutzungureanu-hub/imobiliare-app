// „@Nume” într-un text → uid-urile colegilor menționați (fără autorul însuși)
export const mentiuniDin = (text, director, myUid) => {
  const t = String(text || '').toLowerCase()
  return director.filter(d => d.id !== myUid && d.nume && t.includes('@' + String(d.nume).toLowerCase())).map(d => d.id)
}
