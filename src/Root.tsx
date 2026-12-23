import { useEffect, useState } from 'react'
import App from './App'
import InfoPages, { INFO_PAGES } from './components/InfoPages'

// As páginas institucionais (Sobre, Termos, Privacidade e Contato) são só texto
// e ficam fora do App, que cuida do mapa, da lista e dos locais.
const infoOf = (hash: string) => INFO_PAGES.find((p) => p.path === hash.replace(/^#\/?/, ''))

export default function Root() {
  const [info, setInfo] = useState(() => infoOf(window.location.hash))

  useEffect(() => {
    const onHash = () => setInfo(infoOf(window.location.hash))
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (info) document.title = `${info.label} · Onde Tem Barra`
  }, [info])

  return info ? <InfoPages page={info.page} /> : <App />
}
