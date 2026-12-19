import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AddPlace from './components/AddPlace'
import Filters from './components/Filters'
import { Icon, Logo } from './components/Icons'
import MapView, { type MapHandle } from './components/MapView'
import PlaceCard from './components/PlaceCard'
import PlacePage from './components/PlacePage'
import { distanceKm, locate, timeAgo, type LatLng } from './geo'
import { fetchOsmPlaces } from './osm'
import { addPlaces, useLoaded, usePlaces } from './store'
import type { Feature, Place } from './types'

type Route =
  | { name: 'map' }
  | { name: 'list' }
  | { name: 'feed' }
  | { name: 'new' }
  | { name: 'place'; id: string }

function parseRoute(hash: string): Route {
  const h = hash.replace(/^#\/?/, '')
  if (h === 'lista') return { name: 'list' }
  if (h === 'novidades') return { name: 'feed' }
  if (h === 'novo') return { name: 'new' }
  if (h.startsWith('local/')) return { name: 'place', id: h.slice(6) }
  return { name: 'map' }
}

const go = (hash: string) => {
  window.location.hash = hash
}

export default function App() {
  const places = usePlaces()
  const loaded = useLoaded()
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))
  const [filters, setFilters] = useState<Feature[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [userPos, setUserPos] = useState<LatLng | null>(null)
  const [toastMsg, setToastMsg] = useState('')
  const [importing, setImporting] = useState(false)
  const mapHandle = useRef<MapHandle | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    const onHash = () => {
      setRoute(parseRoute(window.location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const toast = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3500)
  }, [])

  const visible = useMemo(
    () => places.filter((p) => filters.every((f) => p.features.includes(f))),
    [places, filters],
  )
  const selected = visible.find((p) => p.id === selectedId) ?? null

  const findMe = async () => {
    try {
      const p = await locate()
      setUserPos(p)
      mapHandle.current?.flyTo(p)
    } catch (e) {
      toast((e as Error).message)
    }
  }

  const importOsm = async () => {
    const map = mapHandle.current
    if (!map) return
    if (map.zoom() < 11) {
      toast('Aproxime o mapa de uma cidade para buscar.')
      return
    }
    setImporting(true)
    try {
      const found = await fetchOsmPlaces(map.bounds())
      const known = new Set(places.map((p) => p.osmId).filter(Boolean))
      const fresh = found.filter((p) => !known.has(p.osmId))
      if (fresh.length) await addPlaces(fresh)
      toast(
        fresh.length
          ? `${fresh.length} ${fresh.length === 1 ? 'local importado' : 'locais importados'} do OpenStreetMap.`
          : found.length
            ? 'Os locais do OpenStreetMap desta área já estão no mapa.'
            : 'O OpenStreetMap não tem locais cadastrados nesta área.',
      )
    } catch {
      toast('Não foi possível consultar o OpenStreetMap agora. Tente de novo em instantes.')
    } finally {
      setImporting(false)
    }
  }

  if (route.name === 'new') {
    return (
      <>
        <AddPlace
          onClose={() => go('/')}
          onCreated={(id) => {
            setFilters([])
            setSelectedId(id)
            go('/')
          }}
          toast={toast}
        />
        <Toast msg={toastMsg} />
      </>
    )
  }

  if (route.name === 'place') {
    const place = places.find((p) => p.id === route.id)
    return (
      <>
        {place ? (
          <PlacePage place={place} userPos={userPos} onBack={() => history.length > 1 ? history.back() : go('/')} toast={toast} />
        ) : (
          <div className="page">
            <div className="page-body">
              <h1>{loaded ? 'Local não encontrado' : 'Carregando…'}</h1>
              {loaded && (
                <a className="btn btn-dark self-start" href="#/">
                  Voltar ao mapa
                </a>
              )}
            </div>
          </div>
        )}
        <Toast msg={toastMsg} />
      </>
    )
  }

  return (
    <div className="shell">
      {route.name === 'map' && (
        <main className="map-screen">
          <MapView
            places={visible}
            selectedId={selected?.id ?? null}
            userPos={userPos}
            onSelect={setSelectedId}
            handle={mapHandle}
          />
          <div className="map-top">
            <div className="brand-bar">
              <Logo size={24} />
              <span className="wordmark">
                onde tem <b>barra</b>
              </span>
              <span className="count">
                {visible.length} {visible.length === 1 ? 'local' : 'locais'}
              </span>
            </div>
            <Filters active={filters} onChange={setFilters} />
          </div>

          <div className={`fabs${selected ? ' fabs-up' : ''}`}>
            <button className="fab fab-light" aria-label="Importar locais do OpenStreetMap nesta área" onClick={importOsm} disabled={importing}>
              <Icon name="download" />
            </button>
            <button className="fab fab-light" aria-label="Ir para minha localização" onClick={findMe}>
              <Icon name="target" />
            </button>
            <a className="fab" aria-label="Adicionar local" href="#/novo">
              <Icon name="plus" size={26} />
            </a>
          </div>

          {selected ? (
            <div className="sheet">
              <PlaceCard place={selected} userPos={userPos} />
              <a className="btn btn-dark" href={`#/local/${selected.id}`}>
                Ver local
              </a>
            </div>
          ) : (
            loaded &&
            places.length === 0 && (
              <div className="sheet">
                <h2>O mapa ainda está vazio</h2>
                <p className="text">
                  Adicione o lugar onde você treina ou busque as academias ao ar livre já cadastradas
                  no OpenStreetMap para esta área.
                </p>
                <div className="row-8">
                  <a className="btn btn-primary grow" href="#/novo">
                    Adicionar local
                  </a>
                  <button className="btn btn-line grow" onClick={importOsm} disabled={importing}>
                    {importing ? 'Buscando…' : 'Buscar no OpenStreetMap'}
                  </button>
                </div>
              </div>
            )
          )}
        </main>
      )}

      {route.name === 'list' && (
        <ListPage places={visible} total={places.length} userPos={userPos} filters={filters} setFilters={setFilters} />
      )}
      {route.name === 'feed' && <FeedPage places={places} />}

      <nav className="tabbar">
        <a href="#/" aria-current={route.name === 'map' ? 'page' : undefined}>
          <Icon name="map" />
          Mapa
        </a>
        <a href="#/lista" aria-current={route.name === 'list' ? 'page' : undefined}>
          <Icon name="list" />
          Lista
        </a>
        <a href="#/novidades" aria-current={route.name === 'feed' ? 'page' : undefined}>
          <Icon name="bell" />
          Novidades
        </a>
      </nav>
      <Toast msg={toastMsg} />
    </div>
  )
}

function Toast({ msg }: { msg: string }) {
  return (
    <div className="toast-wrap" role="status" aria-live="polite">
      {msg && <div className="toast">{msg}</div>}
    </div>
  )
}

function ListPage({
  places,
  total,
  userPos,
  filters,
  setFilters,
}: {
  places: Place[]
  total: number
  userPos: LatLng | null
  filters: Feature[]
  setFilters(f: Feature[]): void
}) {
  const sorted = useMemo(() => {
    const copy = [...places]
    if (userPos) copy.sort((a, b) => distanceKm(userPos, a) - distanceKm(userPos, b))
    else copy.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    return copy
  }, [places, userPos])
  return (
    <main className="page with-tabs">
      <div className="page-body">
        <header className="stack-8">
          <h1>Locais</h1>
          <p className="muted">
            {userPos ? 'Do mais perto para o mais longe' : 'Em ordem alfabética. Use sua localização no mapa para ordenar por distância.'}
          </p>
        </header>
        <Filters active={filters} onChange={setFilters} />
        {sorted.length === 0 ? (
          <p className="text">
            {total === 0 ? 'Nenhum local cadastrado ainda.' : 'Nenhum local com todos os filtros escolhidos.'}
          </p>
        ) : (
          <ul className="place-list">
            {sorted.map((p) => (
              <li key={p.id}>
                <a href={`#/local/${p.id}`} className="place-item">
                  {p.photos[0] && <img src={p.photos[0]} alt="" />}
                  <div className="grow">
                    <PlaceCard place={p} userPos={userPos} />
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
        <a className="btn btn-primary" href="#/novo">
          Adicionar local
        </a>
      </div>
    </main>
  )
}

function FeedPage({ places }: { places: Place[] }) {
  const events = useMemo(() => {
    const out: { key: string; at: number; place: Place; text: string }[] = []
    for (const p of places) {
      if (p.source === 'user') out.push({ key: p.id + 'c', at: p.createdAt, place: p, text: 'Novo local adicionado' })
      if (p.confirmedAt && p.confirmedAt !== p.createdAt)
        out.push({ key: p.id + 'k', at: p.confirmedAt, place: p, text: 'Confirmado que ainda existe' })
      for (const r of p.reports) out.push({ key: r.id, at: r.createdAt, place: p, text: `Relato: ${r.text}` })
    }
    return out.sort((a, b) => b.at - a.at).slice(0, 50)
  }, [places])
  return (
    <main className="page with-tabs">
      <div className="page-body">
        <header className="stack-8">
          <h1>Novidades</h1>
          <p className="muted">Locais novos, confirmações e relatos</p>
        </header>
        {events.length === 0 ? (
          <p className="text">Ainda não há novidades. Elas aparecem quando alguém adiciona, confirma ou relata algo sobre um local.</p>
        ) : (
          <ul className="reports">
            {events.map((e) => (
              <li key={e.key}>
                <a href={`#/local/${e.place.id}`} className="feed-item">
                  <b>{e.place.name}</b>
                  <span className="text">{e.text}</span>
                  <span className="small muted">{timeAgo(e.at)}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}
