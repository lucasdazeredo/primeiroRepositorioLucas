import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './styles.css'
import App from './App'
import { fixOsmNames } from './osm'
import { backfillCities, loadPlaces } from './store'

// Primeiro o nome da praça ou parque; depois cidade, bairro e, se faltar nome, a rua.
loadPlaces().then(fixOsmNames).then(backfillCities)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
