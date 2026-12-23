import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './styles.css'
import App from './App'
import { fixOsmNames } from './osm'
import { refreshSession } from './api'
import { backfillCities, loadPlaces, loadShared } from './store'
import { fillStreetPhotos } from './streetView'

// Primeiro o nome da praça ou parque; depois cidade, bairro e, se faltar nome, a rua;
// por último, a vista da rua dos locais importados que ainda não têm foto.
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
loadPlaces().then(fixOsmNames).then(backfillCities).then(fillStreetPhotos)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
