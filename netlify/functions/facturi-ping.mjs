// Verifică secretul partajat (folosit de scriptul Gmail înainte de fiecare rulare). Nu citește și nu scrie date.
import { timingSafeEqual } from 'node:crypto'

const egal = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''))
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y)
}
export const handler = async (event) => {
  const secret = process.env.FACTURI_SECRET
  if (!secret) return { statusCode: 500, body: JSON.stringify({ error: 'Lipsește FACTURI_SECRET din Netlify.' }) }
  const h = event.headers || {}
  if (!egal(h['x-rentis-secret'], secret)) return { statusCode: 401, body: JSON.stringify({ error: 'Secret invalid.' }) }
  return { statusCode: 200, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ok: true, anthropic: !!process.env.ANTHROPIC_API_KEY }) }
}
