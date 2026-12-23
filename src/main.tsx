import { StrictMode } from 'react'
import Root from './Root'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './styles.css'
import App from './App'
import { fixOsmNames } from './osm'
import { refreshSession } from './api'
import { backfillCities, loadPlaces, loadShared } from './store'

// Conta e locais compartilhados: ao abrir e de novo quando a pessoa volta ao app depois
// de um tempo, para ela ver o que foi enviado ou aprovado nesse intervalo.
let sharedAt = 0
const syncShared = () => {
  sharedAt = Date.now()
  refreshSession()
  loadShared()
}
syncShared()
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - sharedAt > 60_000) syncShared()
})
// Primeiro o nome da praça ou parque; depois cidade, bairro e, se faltar nome, a rua.
loadPlaces().then(fixOsmNames).then(backfillCities)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
