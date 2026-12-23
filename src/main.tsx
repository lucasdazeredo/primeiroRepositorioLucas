import { StrictMode } from 'react'
import Root from './Root'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './styles.css'
import App from './App'
import { fixOsmNames } from './osm'
import { backfillCities, loadPlaces } from './store'
import { fillStreetPhotos } from './streetView'

// Primeiro o nome da praça ou parque; depois cidade, bairro e, se faltar nome, a rua;
// por último, a vista da rua dos locais importados que ainda não têm foto.
loadPlaces().then(fixOsmNames).then(backfillCities).then(fillStreetPhotos)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
