// Text simplu în care adresele http(s):// și www. devin linkuri care se deschid într-o filă nouă.
const RE = /((?:https?:\/\/|www\.)[^\s<>"]+)/gi

export default function TextCuLinkuri({ text }) {
  const parti = String(text || '').split(RE)
  return parti.map((p, i) => {
    if (i % 2 === 0) return p
    // semnele de punctuație de la capăt nu fac parte din adresă
    const m = p.match(/^(.*?)([.,;:!?)\]'”]*)$/)
    const url = m[1]; const coada = m[2]
    const href = /^www\./i.test(url) ? `https://${url}` : url
    return (
      <span key={i}>
        <a href={href} target="_blank" rel="noopener noreferrer nofollow" style={{ color: 'var(--blue, #1f5fa8)', textDecoration: 'underline', wordBreak: 'break-all' }}>{url}</a>{coada}
      </span>
    )
  })
}
