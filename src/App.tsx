import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from './api'
import Account from './components/Account'
import Admin from './components/Admin'
import AddPlace from './components/AddPlace'
import Landing from './components/Landing'
import Filters from './components/Filters'
import { Icon, Logo, Wordmark, type IconName } from './components/Icons'
import MapView, { type MapHandle } from './components/MapView'
import PlaceCard from './components/PlaceCard'
import PlacePage from './components/PlacePage'
import { directionsUrl, distanceKm, locate, timeAgo, type LatLng } from './geo'
import { fetchOsmPlaces, fixOsmNames } from './osm'
import { addPlaces, backfillCities, hasOsmId, useLoaded, usePlaces } from './store'
import { onWikiPhotoError, wikiPhotoUrl } from './wikiPhoto'
import { cityLabel, hasPaidType, neighborhoodLabel, type Feature, type Place } from './types'

type Route =
  | { name: 'home' }
  | { name: 'map' }
  | { name: 'list' }
  | { name: 'feed' }
  | { name: 'new' }
  | { name: 'account' }
  | { name: 'admin'; path: string }
  | { name: 'place'; id: string }

function parseRoute(hash: string): Route {
  const h = hash.replace(/^#\/?/, '')
  if (h === 'mapa') return { name: 'map' }
  if (h === 'lista') return { name: 'list' }
  if (h === 'novidades') return { name: 'feed' }
  if (h === 'novo') return { name: 'new' }
  if (h.startsWith('conta')) return { name: 'account' }
  if (h === 'admin' || h.startsWith('admin/')) return { name: 'admin', path: h.slice(6) }
  if (h.startsWith('local/')) return { name: 'place', id: h.slice(6) }
  if (h === '') return { name: 'home' }
  return { name: 'map' }
}

const go = (hash: string) => {
  window.location.hash = hash
}

// Vitrine da página de entrada: fotos escolhidas a dedo, olhando uma a uma, por serem
// claras e convidativas. A ordem é a de preferência; entram as três primeiras de cidades
// diferentes, e as demais ficam de reserva caso um local saia da lista.
const SHOWCASE_PHOTOS = [
  'Copacabana Sunny Day -) - panoramio.jpg',
  'São Paulo Skyline Marginal Pinheiros.JPG',
  "'JardimBotanico.BotanicalGarden.CuritibaParanaBrasilBrazil.JPG",
  'Praia de Iracema 24.jpg',
  'Pq.aclimação7.JPG',
]

export default function App() {
  const places = usePlaces()
  const loaded = useLoaded()
  const session = useSession()
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash))
  const [filters, setFilters] = useState<Feature[]>([])
  const [freeOnly, setFreeOnly] = useState(false)
  const [city, setCity] = useState('')
  const [hood, setHood] = useState('')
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

  const routePlaceName = route.name === 'place' ? places.find((p) => p.id === route.id)?.name : undefined
  useEffect(() => {
    const section = { home: '', map: 'Mapa', list: 'Locais', feed: 'Novidades', new: 'Adicionar local', account: 'Conta', admin: 'Painel administrativo', place: routePlaceName ?? '' }[route.name]
    document.title = section ? `${section} · Onde Tem Barra` : 'Onde Tem Barra: o mapa de quem treina na rua'
  }, [route.name, routePlaceName])

  const toast = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3500)
  }, [])

  // Cidades com locais cadastrados, em ordem alfabética, com a contagem de cada uma.
  const cities = useMemo(() => {
    const count = new Map<string, number>()
    for (const p of places) count.set(cityLabel(p), (count.get(cityLabel(p)) ?? 0) + 1)
    return [...count].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
  }, [places])
  const activeCity = cities.some(([c]) => c === city) ? city : ''

  // Bairros da cidade escolhida.
  // Vitrine da página de entrada: três locais com foto, de cidades diferentes,
  // com preferência para os que têm foto enviada por alguém.
  const featured = useMemo(() => {
    const picked: Place[] = []
    for (const file of SHOWCASE_PHOTOS) {
      const best = places
        .filter((p) => p.city && p.status !== 'pending' && p.photos.length === 0 && p.wikiPhoto?.file === file)
        .sort((a, b) => b.features.length - a.features.length)[0]
      if (best && !picked.some((p) => p.city === best.city)) picked.push(best)
      if (picked.length === 3) break
    }
    return picked
  }, [places])

  const hoods = useMemo(() => {
    const count = new Map<string, number>()
    for (const p of places)
      if (activeCity && cityLabel(p) === activeCity)
        count.set(neighborhoodLabel(p), (count.get(neighborhoodLabel(p)) ?? 0) + 1)
    return [...count].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
  }, [places, activeCity])
  const activeHood = hoods.some(([h]) => h === hood) ? hood : ''

  const visible = useMemo(
    () =>
      places.filter(
        (p) =>
          (!activeCity || cityLabel(p) === activeCity) &&
          (!activeHood || neighborhoodLabel(p) === activeHood) &&
          (!freeOnly || !hasPaidType(p)) &&
          filters.every((f) => p.features.includes(f)),
      ),
    [places, filters, freeOnly, activeCity, activeHood],
  )

  // Cidade escolhida na página de entrada: o mapa ainda não existe, então o
  // enquadramento fica para quando ele abrir.
  const pendingFit = useRef(false)
  const pickCityFromHome = (next: string) => {
    setCity(next)
    setHood('')
    setSelectedId(null)
    pendingFit.current = true
    go('/mapa')
  }
  useEffect(() => {
    if (route.name !== 'map' || !pendingFit.current) return
    pendingFit.current = false
    if (activeCity) mapHandle.current?.fitTo(places.filter((p) => cityLabel(p) === activeCity))
    // Só ao chegar no mapa.
  }, [route.name])

  const pickCity = (next: string) => {
    setCity(next)
    setHood('')
    setSelectedId(null)
    if (next) mapHandle.current?.fitTo(places.filter((p) => cityLabel(p) === next))
  }

  const pickHood = (next: string) => {
    setHood(next)
    setSelectedId(null)
    mapHandle.current?.fitTo(
      places.filter((p) => cityLabel(p) === activeCity && (!next || neighborhoodLabel(p) === next)),
    )
  }

  const areaFilter = (
    <div className="area-filter">
      <AreaSelect label="Cidade" all={`Todas as cidades (${places.length})`} options={cities} value={activeCity} onChange={pickCity} />
      {activeCity && hoods.length > 0 && (
        <AreaSelect label="Bairro" all="Todos os bairros" options={hoods} value={activeHood} onChange={pickHood} />
      )}
    </div>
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
      const fresh = found.filter((p) => !hasOsmId(p.osmId!))
      if (fresh.length) {
        await addPlaces(fresh)
        fixOsmNames().then(backfillCities)
      }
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

  if (route.name === 'home') {
    return <Landing total={places.length} cities={cities} featured={featured} onPickCity={pickCityFromHome} />
  }

  if (route.name === 'new') {
    return (
      <>
        <AddPlace
          onClose={() => go('/mapa')}
          onCreated={(id) => {
            setFilters([])
            setFreeOnly(false)
            setCity('')
            setHood('')
            setSelectedId(id)
            go('/mapa')
          }}
          toast={toast}
        />
        <Toast msg={toastMsg} />
      </>
    )
  }

  if (route.name === 'admin') {
    return (
      <>
        <Admin path={route.path} toast={toast} />
        <Toast msg={toastMsg} />
      </>
    )
  }

  if (route.name === 'place') {
    const place = places.find((p) => p.id === route.id)
    return (
      <>
        {place ? (
          <PlacePage place={place} userPos={userPos} onBack={() => history.length > 1 ? history.back() : go('/mapa')} toast={toast} />
        ) : (
          <div className="page">
            <div className="empty">
              <Logo size={40} />
              <h2>{loaded ? 'Local não encontrado' : 'Carregando…'}</h2>
              {loaded && (
                <>
                  <p className="muted">Ele pode ter sido excluído ou o endereço está incorreto.</p>
                  <a className="btn btn-dark" href="#/mapa">
                    Voltar ao mapa
                  </a>
                </>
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
              <a className="brand-home" href="#/" aria-label="Página inicial do Onde Tem Barra">
                <Logo size={26} />
                <Wordmark />
              </a>
              <span className="count">
                {visible.length} {visible.length === 1 ? 'local' : 'locais'}
              </span>
            </div>
            {places.length > 0 && areaFilter}
            <Filters active={filters} onChange={setFilters} freeOnly={freeOnly} onFreeOnly={setFreeOnly} />
          </div>

          {!selected && places.length > 0 && (
            <button className="map-pill" onClick={importOsm} disabled={importing}>
              <Icon name="search" size={16} />
              {importing ? 'Buscando…' : 'Buscar locais nesta área'}
            </button>
          )}

          <div className="fabs">
            <button className="fab fab-light" aria-label="Ir para minha localização" onClick={findMe}>
              <Icon name="target" />
            </button>
          </div>

          {selected ? (
            <div className="sheet">
              <button className="sheet-close" aria-label="Fechar" onClick={() => setSelectedId(null)}>
                <Icon name="close" size={18} />
              </button>
              <div className="sheet-row">
                <PlaceThumb place={selected} />
                <div className="grow">
                  <PlaceCard place={selected} userPos={userPos} />
                </div>
              </div>
              <div className="sheet-actions">
                <a className="btn btn-dark" href={directionsUrl(selected)} target="_blank" rel="noreferrer">
                  <Icon name="route" size={18} /> Como chegar
                </a>
                <a className="btn btn-line" href={`#/local/${selected.id}`}>
                  Ver local
                </a>
              </div>
            </div>
          ) : (
            loaded &&
            places.length === 0 && (
              <div className="sheet">
                <h2>O mapa ainda está vazio</h2>
                <p className="text">
                  Adicione o lugar onde você treina ou busque os locais já cadastrados no OpenStreetMap
                  para esta área.
                </p>
                <div className="sheet-actions">
                  <button className="btn btn-line" onClick={importOsm} disabled={importing}>
                    {importing ? 'Buscando…' : 'Buscar nesta área'}
                  </button>
                  <a className="btn btn-primary" href="#/novo">
                    Adicionar local
                  </a>
                </div>
              </div>
            )
          )}
        </main>
      )}

      {route.name === 'list' && (
        <ListPage
          places={visible}
          total={places.length}
          userPos={userPos}
          filters={filters}
          setFilters={setFilters}
          freeOnly={freeOnly}
          setFreeOnly={setFreeOnly}
          areaFilter={areaFilter}
        />
      )}
      {route.name === 'feed' && <FeedPage places={places} />}
      {route.name === 'account' && <Account toast={toast} />}

      <nav className="tabbar">
        <a href="#/mapa" aria-current={route.name === 'map' ? 'page' : undefined}>
          <Icon name="map" />
          Mapa
        </a>
        <a href="#/lista" aria-current={route.name === 'list' ? 'page' : undefined}>
          <Icon name="list" />
          Lista
        </a>
        <a className="tab-add" href="#/novo" aria-label="Adicionar local">
          <Icon name="plus" size={26} />
        </a>
        <a href="#/novidades" aria-current={route.name === 'feed' ? 'page' : undefined}>
          <Icon name="bell" />
          Novidades
        </a>
        <a href="#/conta" aria-current={route.name === 'account' ? 'page' : undefined}>
          <Icon name="user" />
          {session.user ? 'Conta' : 'Entrar'}
          {session.pending > 0 && <span className="tab-badge" aria-label={`${session.pending} envios aguardando aprovação`}>{session.pending}</span>}
        </a>
      </nav>
      <Toast msg={toastMsg} />
    </div>
  )
}

/** Miniatura do local: foto enviada, foto da Wikipédia ou, sem nenhuma, o símbolo do app. */
function PlaceThumb({ place: p }: { place: Place }) {
  if (p.photos[0]) return <img src={p.photos[0]} alt="" />
  if (p.wikiPhoto) {
    return (
      <img
        src={wikiPhotoUrl(p.wikiPhoto, 330)}
        alt=""
        title={`Foto de ${p.wikiPhoto.title} (Wikimedia Commons)`}
        loading="lazy"
        onError={onWikiPhotoError(p.wikiPhoto, 330)}
      />
    )
  }
  return (
    <span className="thumb-empty">
      <Logo size={24} />
    </span>
  )
}

const PAGE = 60 // quantos locais a lista mostra por vez
const collator = new Intl.Collator('pt-BR')

function Toast({ msg }: { msg: string }) {
  return (
    <div className="toast-wrap" role="status" aria-live="polite">
      {msg && <div className="toast">{msg}</div>}
    </div>
  )
}

function AreaSelect({
  label,
  all,
  options,
  value,
  onChange,
}: {
  label: string
  all: string
  options: [string, number][]
  value: string
  onChange(next: string): void
}) {
  return (
    <select className="area-select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{all}</option>
      {options.map(([name, n]) => (
        <option key={name} value={name}>
          {name} ({n})
        </option>
      ))}
    </select>
  )
}

function ListPage({
  places,
  total,
  userPos,
  filters,
  setFilters,
  freeOnly,
  setFreeOnly,
  areaFilter,
}: {
  places: Place[]
  total: number
  userPos: LatLng | null
  filters: Feature[]
  setFilters(f: Feature[]): void
  freeOnly: boolean
  setFreeOnly(v: boolean): void
  areaFilter: React.ReactNode
}) {
  // Com a localização: do mais perto para o mais longe. Sem ela: por cidade, bairro e nome.
  const sorted = useMemo(() => {
    const copy = [...places]
    if (userPos) {
      const dist = new Map(copy.map((p) => [p.id, distanceKm(userPos, p)]))
      copy.sort((a, b) => dist.get(a.id)! - dist.get(b.id)!)
    } else {
      const key = new Map(copy.map((p) => [p.id, [cityLabel(p), neighborhoodLabel(p), p.name]]))
      copy.sort((a, b) => {
        const ka = key.get(a.id)!
        const kb = key.get(b.id)!
        return collator.compare(ka[0], kb[0]) || collator.compare(ka[1], kb[1]) || collator.compare(ka[2], kb[2])
      })
    }
    return copy
  }, [places, userPos])
  // A lista mostra um trecho por vez, para não pesar no celular; volta ao começo quando
  // os filtros mudam.
  const [limit, setLimit] = useState(PAGE)
  useEffect(() => setLimit(PAGE), [places.length, userPos])
  // Agrupa por cidade, mantendo a ordem (distância ou alfabética) dentro de cada grupo.
  const groups = useMemo(() => {
    const by = new Map<string, Place[]>()
    for (const p of sorted.slice(0, limit)) {
      const group = by.get(cityLabel(p))
      if (group) group.push(p)
      else by.set(cityLabel(p), [p])
    }
    return [...by]
  }, [sorted, limit])
  const cityTotals = useMemo(() => {
    const count = new Map<string, number>()
    for (const p of sorted) count.set(cityLabel(p), (count.get(cityLabel(p)) ?? 0) + 1)
    return count
  }, [sorted])
  return (
    <main className="page with-tabs">
      <div className="page-body">
        <header className="stack-8">
          <h1>Locais</h1>
          <p className="muted">
            {userPos
              ? 'Por cidade, do mais perto para o mais longe.'
              : 'Por cidade e bairro. Ative sua localização no mapa para ver os mais próximos primeiro.'}
          </p>
        </header>
        {areaFilter}
        <Filters active={filters} onChange={setFilters} freeOnly={freeOnly} onFreeOnly={setFreeOnly} />
        {sorted.length === 0 ? (
          <div className="empty">
            <Logo size={40} />
            <h2>{total === 0 ? 'Nenhum local cadastrado ainda' : 'Nenhum local com esses filtros'}</h2>
            <p className="muted">
              {total === 0 ? 'Adicione o lugar onde você treina e ajude quem está começando.' : 'Tire algum filtro ou escolha outra cidade.'}
            </p>
          </div>
        ) : (
          groups.map(([cityName, items]) => (
            <section key={cityName}>
              <h2>
                {cityName} <span className="group-count">{cityTotals.get(cityName)}</span>
              </h2>
              <ul className="place-list">
                {items.map((p) => (
                  <li key={p.id}>
                    <a href={`#/local/${p.id}`} className="place-item">
                      <PlaceThumb place={p} />
                      <div className="grow">
                        <PlaceCard place={p} userPos={userPos} />
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        {sorted.length > limit && (
          <button className="btn btn-line big" onClick={() => setLimit(limit + PAGE)}>
            Mostrar mais locais ({sorted.length - limit} restantes)
          </button>
        )}
        <a className="btn btn-primary big" href="#/novo">
          <Icon name="plus" size={18} /> Adicionar local
        </a>
      </div>
    </main>
  )
}

function FeedPage({ places }: { places: Place[] }) {
  const events = useMemo(() => {
    const out: { key: string; at: number; place: Place; text: string; icon: IconName; tone: string }[] = []
    for (const p of places) {
      if (p.source === 'user') out.push({ key: p.id + 'c', at: p.createdAt, place: p, text: 'Novo local adicionado', icon: 'plus', tone: 'new' })
      if (p.confirmedAt && p.confirmedAt !== p.createdAt)
        out.push({ key: p.id + 'k', at: p.confirmedAt, place: p, text: 'Confirmaram que ainda existe', icon: 'check', tone: 'ok' })
      for (const r of p.reports) out.push({ key: r.id, at: r.createdAt, place: p, text: `Relato: ${r.text}`, icon: 'alert', tone: 'report' })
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
          <div className="empty">
            <Logo size={40} />
            <h2>Ainda não há novidades</h2>
            <p className="muted">Elas aparecem quando alguém adiciona, confirma ou relata algo sobre um local.</p>
          </div>
        ) : (
          <ul className="feed">
            {events.map((e) => (
              <li key={e.key}>
                <a href={`#/local/${e.place.id}`} className="feed-item">
                  <span className={`feed-icon feed-${e.tone}`}>
                    <Icon name={e.icon} size={18} />
                  </span>
                  <span className="grow">
                    <b>{e.place.name}</b>
                    <span className="text">{e.text}</span>
                  </span>
                  <span className="small muted nowrap">{timeAgo(e.at)}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}
