// Email Worker Cloudflare pentru utilitati@rentis.ro
// Trimite fiecare e-mail primit către Rentis (funcția email-primeste), unde facturile sunt citite și salvate.
// Variabile (Worker → Settings → Variables and Secrets):
//   RENTIS_SECRET  (Secret)  = același cu FACTURI_SECRET din Netlify
//   RENTIS_URL     (Text)    = https://imobiliare-app.netlify.app/.netlify/functions/email-primeste
//   COPIE_LA       (Text, opțional) = adresă verificată în Email Routing; primește o copie de siguranță DOAR a mesajelor pentru utilitati@rentis.ro
//   (mesajele de la celelalte adrese, ex. office@, nu se copiază nicăieri: conțin corespondență privată)
const MAX = 4_500_000

export default {
  async email(message, env) {
    let copiat = false
    const pentruFacturi = String(message.to || '').toLowerCase() === 'utilitati@rentis.ro'
    if (env.COPIE_LA && pentruFacturi) {
      try { await message.forward(env.COPIE_LA); copiat = true } catch (e) { console.log('copie eșuată: ' + e.message) }
    }
    if (message.rawSize > MAX) {
      console.log('mesaj prea mare: ' + message.rawSize)
      if (!copiat) message.setReject('Mesajul este prea mare (maxim 4 MB).')
      return
    }
    try {
      const raw = await new Response(message.raw).arrayBuffer()
      const r = await fetch(env.RENTIS_URL, {
        method: 'POST',
        headers: {
          'content-type': 'message/rfc822',
          'x-rentis-secret': env.RENTIS_SECRET,
          'x-rentis-from': message.from || '',
          'x-rentis-to': message.to || '',
        },
        body: raw,
      })
      if (!r.ok) throw new Error('Rentis HTTP ' + r.status)
    } catch (e) {
      console.log('trimitere eșuată: ' + e.message)
      if (!copiat) throw e // fără copie de siguranță, mesajul nu trebuie pierdut: expeditorul reîncearcă
    }
  },
}
