// Painel administrativo: todas as contas e todos os locais enviados, com edição.
// Só administradores entram; o servidor confere de novo em cada pedido.
import L from 'leaflet'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  deleteAdminUser,
  deleteSharedPhoto,
  deleteSharedPlace,
  fetchAdminPlaces,
  fetchAdminUsers,
  photoUrl,
  refreshSession,
  review,
  updateAdminPlace,
  updateAdminUser,
  uploadPhotos,
  useSession,
  type AdminPlace,
  type AdminUser,
  type PhotoCredit,
} from '../api'
import { geocode, mapsUrl, reverseGeocode, type LatLng } from '../geo'
import { compressPhoto } from '../photo'
import { loadShared } from '../store'
import { CONDITIONS, EQUIPMENT, MAX_PRICE_CENTS, PLACE_TYPES, isPaid, parsePrice, placeTypes, sortTypes, typesLabel, type Feature, type PlaceType } from '../types'
import AddressField from './AddressField'
import { Icon, Logo, Pin } from './Icons'
import { createBaseMap } from './MapView'
import { usePhotoInputs } from './PhotoInputs'
import PhotoSearch from './PhotoSearch'

type Toast = (msg: string) => void

const STATUS = {
  pending: ['Aguardando aprovação', 'pill-wait'],
  approved: ['No mapa', 'pill-ok'],
  rejected: ['Não aprovado', 'pill-no'],
} as const
type Status = keyof typeof STATUS

const day = (ts: number) => new Date(ts).toLocaleDateString('pt-BR')
// Busca sem diferença de maiúsculas nem de acentos.
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const matches = (query: string, ...fields: (string | null | undefined)[]) => {
  const q = plain(query.trim())
  return !q || fields.some((f) => f && plain(f).includes(q))
}
// Centavos no formato que o campo de valor aceita: 3000 vira "30", 14990 vira "149,90".
const priceText = (cents: number | null) => (cents == null ? '' : (cents / 100).toFixed(cents % 100 ? 2 : 0).replace('.', ','))
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

interface Data {
  users: AdminUser[]
  places: AdminPlace[]
}

export default function Admin({ path, toast }: { path: string; toast: Toast }) {
  const { ready, user } = useSession()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  // A busca dos locais fica aqui para a lista de usuários poder abrir "os locais desta conta".
  const [placeQuery, setPlaceQuery] = useState('')
  const isAdmin = Boolean(user?.admin)

  const load = useCallback(async () => {
    try {
      const [u, p] = await Promise.all([fetchAdminUsers(), fetchAdminPlaces()])
      setData({ users: u.users, places: p.places })
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    if (isAdmin) load()
  }, [isAdmin, load])

  // O que muda aqui também muda o mapa de todo mundo e a contagem da fila de aprovação.
  const changed = useCallback(async () => {
    await load()
    loadShared()
    refreshSession()
  }, [load])

  const editing = path.startsWith('local/') ? path.slice(6) : ''
  const tab = path === 'usuarios' ? 'users' : 'places'

  if (!ready || !isAdmin || (!data && !error))
    return (
      <main className="page admin">
        <Top title="Painel administrativo" back="#/conta" />
        <div className="empty">
          <Logo size={40} />
          {!ready || isAdmin ? (
            <h2>Carregando…</h2>
          ) : (
            <>
              <h2>Área restrita</h2>
              <p className="muted">O painel é só para administradores do Onde Tem Barra.</p>
              <a className="btn btn-dark" href="#/conta">
                {user ? 'Voltar para a conta' : 'Entrar'}
              </a>
            </>
          )}
        </div>
      </main>
    )

  if (!data)
    return (
      <main className="page admin">
        <Top title="Painel administrativo" back="#/conta" />
        <div className="page-body">
          <p className="form-error" role="alert">
            {error}
          </p>
          <button className="btn btn-line self-start" onClick={load}>
            Tentar de novo
          </button>
        </div>
      </main>
    )

  if (editing) {
    const place = data.places.find((p) => p.id === editing)
    return place ? (
      <PlaceEditor key={place.id} place={place} toast={toast} changed={changed} />
    ) : (
      <main className="page admin">
        <Top title="Editar local" back="#/admin" />
        <div className="empty">
          <h2>Local não encontrado</h2>
          <p className="muted">Ele pode ter sido excluído.</p>
          <a className="btn btn-dark" href="#/admin">
            Voltar ao painel
          </a>
        </div>
      </main>
    )
  }

  const waiting = data.places.filter((p) => p.status === 'pending').length
  return (
    <main className="page admin">
      <Top title="Painel administrativo" back="#/conta" />
      <div className="page-body">
        <dl className="admin-stats">
          <div>
            <dt>{data.places.length}</dt>
            <dd>{data.places.length === 1 ? 'local enviado' : 'locais enviados'}</dd>
          </div>
          <div>
            <dt>{waiting}</dt>
            <dd>aguardando aprovação</dd>
          </div>
          <div>
            <dt>{data.users.length}</dt>
            <dd>{data.users.length === 1 ? 'conta' : 'contas'}</dd>
          </div>
        </dl>
        <div className="seg" role="group" aria-label="Seção do painel">
          <button aria-pressed={tab === 'places'} onClick={() => (window.location.hash = '/admin')}>
            Locais
          </button>
          <button aria-pressed={tab === 'users'} onClick={() => (window.location.hash = '/admin/usuarios')}>
            Usuários
          </button>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {tab === 'places' ? (
          <Places places={data.places} query={placeQuery} setQuery={setPlaceQuery} />
        ) : (
          <Users users={data.users} toast={toast} changed={changed} showPlaces={setPlaceQuery} />
        )}
      </div>
    </main>
  )
}

const Top = ({ title, back }: { title: string; back: string }) => (
  <div className="topbar">
    <a className="icon-btn" href={back} aria-label="Voltar">
      <Icon name="back" />
    </a>
    <h1 className="h-small">{title}</h1>
  </div>
)

const Search = ({ value, onChange, label }: { value: string; onChange(v: string): void; label: string }) => (
  <div className="admin-search">
    <Icon name="search" size={18} />
    <input type="text" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} />
  </div>
)

// ---------- Locais ----------

function Places({ places, query, setQuery }: { places: AdminPlace[]; query: string; setQuery(q: string): void }) {
  const [status, setStatus] = useState<Status | ''>('')
  const shown = useMemo(
    () => places.filter((p) => (!status || p.status === status) && matches(query, p.name, p.address, p.city, p.neighborhood, p.author, p.authorEmail)),
    [places, query, status],
  )
  const filters: [Status | '', string][] = [
    ['', 'Todos'],
    ['pending', 'Aguardando'],
    ['approved', 'No mapa'],
    ['rejected', 'Não aprovados'],
  ]
  return (
    <section>
      <Search value={query} onChange={setQuery} label="Buscar por nome, endereço, cidade ou quem enviou" />
      <div className="chips">
        {filters.map(([key, label]) => (
          <button key={key} className={`chip ${status === key ? 'chip-on' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>
            {label} {key ? places.filter((p) => p.status === key).length : places.length}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="muted admin-none">{places.length === 0 ? 'Ninguém enviou um local ainda.' : 'Nenhum local com esse filtro.'}</p>
      ) : (
        <ul className="admin-list">
          {shown.map((p) => (
            <li key={p.id}>
              <a className="admin-row" href={`#/admin/local/${p.id}`}>
                {p.photos[0] ? (
                  <img src={photoUrl(p.photos[0].id)} alt="" loading="lazy" />
                ) : (
                  <span className="thumb-empty">
                    <Logo size={24} />
                  </span>
                )}
                <span className="grow admin-row-text">
                  <b>{p.name}</b>
                  <span className="muted">{[p.neighborhood, p.city, p.state].filter(Boolean).join(', ') || p.address}</span>
                  <span className="small muted">
                    {typesLabel(p)} · enviado por {p.author} em {day(p.createdAt)}
                  </span>
                  <span className={`pill ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>
                </span>
                <Icon name="chevron" size={18} />
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="small muted">
        Aqui ficam os locais enviados por quem tem conta. Os locais que já vêm com o app (lista do OpenStreetMap) não aparecem nesta
        lista.
      </p>
    </section>
  )
}

function PlaceEditor({ place, toast, changed }: { place: AdminPlace; toast: Toast; changed(): Promise<void> }) {
  const { rules } = useSession()
  const mapEl = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const pos = useRef<LatLng>({ lat: place.lat, lng: place.lng })
  const [name, setName] = useState(place.name)
  const [address, setAddress] = useState(place.address)
  const [city, setCity] = useState(place.city ?? '')
  const [neighborhood, setNeighborhood] = useState(place.neighborhood ?? '')
  const [state, setState] = useState(place.state ?? '')
  const [types, setTypes] = useState<PlaceType[]>(placeTypes(place))
  const paid = types.some(isPaid)
  const [features, setFeatures] = useState<Feature[]>(place.features)
  const [notes, setNotes] = useState(place.notes)
  const [priceDay, setPriceDay] = useState(priceText(place.priceDay))
  const [priceMonth, setPriceMonth] = useState(priceText(place.priceMonth))
  const [status, setStatus] = useState<Status>(place.status)
  const [busy, setBusy] = useState('')

  useEffect(() => {
    const m = createBaseMap(mapEl.current!, pos.current, 17)
    map.current = m
    m.on('move', () => {
      const c = m.getCenter()
      pos.current = { lat: c.lat, lng: c.lng }
    })
    return () => {
      m.remove()
    }
  }, [])

  const run = async (what: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(what)
    try {
      await fn()
      if (done) toast(done)
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const findAddress = () =>
    run('address', async () => {
      const p = await geocode(address.trim(), pos.current).catch(() => null)
      if (p) map.current?.setView([p.lat, p.lng], 18)
      else toast('Não achei esse endereço no mapa. Inclua a cidade ou arraste o mapa até o local.')
    })

  const fillFromMap = () =>
    run('city', async () => {
      const info = await reverseGeocode(pos.current).catch(() => null)
      if (!info) return toast('Não foi possível consultar a posição agora. Preencha à mão.')
      setCity(info.city ?? '')
      setNeighborhood(info.neighborhood ?? '')
      setState(info.state ?? '')
    })

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (types.length === 0) return toast('Escolha pelo menos um tipo de local.')
    const prices = { priceDay: paid ? parsePrice(priceDay) : null, priceMonth: paid ? parsePrice(priceMonth) : null }
    if (Object.values(prices).some((v) => v != null && (Number.isNaN(v) || v > MAX_PRICE_CENTS)))
      return toast('Confira o valor: use só números, como 25 ou 129,90.')
    run(
      'save',
      async () => {
        await updateAdminPlace(place.id, {
          name: name.trim(),
          address: address.trim(),
          city: city.trim(),
          neighborhood: neighborhood.trim(),
          state: state.trim(),
          type: types[0],
          types,
          lat: pos.current.lat,
          lng: pos.current.lng,
          features,
          notes: notes.trim(),
          ...prices,
          status,
        })
        await changed()
      },
      'Alterações salvas.',
    )
  }

  const remove = () => {
    if (!window.confirm(`Excluir "${place.name}"? Ele sai do mapa de todo mundo, com as fotos e as avaliações. Não dá para desfazer.`)) return
    run('delete', async () => {
      await deleteSharedPlace(place.id)
      toast('Local excluído.')
      window.location.hash = '/admin'
      await changed()
    })
  }

  const removePhoto = (id: string) => {
    if (!window.confirm('Excluir esta foto? Não dá para desfazer.')) return
    run(id, async () => {
      await deleteSharedPhoto(id)
      await changed()
    })
  }

  const addPhotos = (files: FileList | null) => {
    if (!files?.length) return
    run(
      'photos',
      async () => {
        const all = await Promise.all([...files].map((f) => compressPhoto(f)))
        for (let i = 0; i < all.length; i += rules.maxPhotosPerUpload) await uploadPhotos(place.id, all.slice(i, i + rules.maxPhotosPerUpload))
        await changed()
      },
      'Fotos adicionadas.',
    )
  }
  const photoInputs = usePhotoInputs(addPhotos)
  // Foto de uso livre escolhida na busca: entra no local com o autor e a licença.
  const addFoundPhoto = async (photo: string, credit: PhotoCredit) => {
    await uploadPhotos(place.id, [photo], [credit])
    await changed()
  }

  const toggleType = (t: PlaceType) => setTypes((cur) => sortTypes(cur.includes(t) ? cur.filter((k) => k !== t) : [...cur, t]))
  const toggle = (f: Feature) => setFeatures((cur) => (cur.includes(f) ? cur.filter((k) => k !== f) : [...cur, f]))
  const saving = busy === 'save'

  return (
    <form className="page admin" onSubmit={save} noValidate>
      <Top title="Editar local" back="#/admin" />
      <div className="page-body">
        <p className="muted">
          Enviado por <b>{place.author}</b> ({place.authorEmail}) em {day(place.createdAt)}.{' '}
          {place.ratings > 0 && `${count(place.ratings, 'avaliação', 'avaliações')} de qualidade. `}
          {place.status !== 'rejected' && (
            <a className="text-link" href={`#/local/${place.id}`}>
              Ver a página do local
            </a>
          )}
        </p>

        <section className="card">
          <h2>Situação</h2>
          <div className="admin-status">
            {(Object.keys(STATUS) as Status[]).map((s) => (
              <label key={s} className="option">
                <input type="radio" name="status" checked={status === s} onChange={() => setStatus(s)} />
                {STATUS[s][0]}
              </label>
            ))}
          </div>
          <p className="small muted">
            Só os locais "No mapa" aparecem para todos. Mudar a situação por aqui não envia e-mail para quem cadastrou; para avisar a
            pessoa, use a fila de aprovação na aba Conta.
          </p>
        </section>

        <section className="card">
          <h2>Nome e endereço</h2>
          <label htmlFor="ed-name" className="label">
            Nome do local
          </label>
          <input id="ed-name" type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <label htmlFor="ed-address" className="label">
            Endereço
          </label>
          <div className="field-row">
            <AddressField
              id="ed-address"
              value={address}
              onChange={setAddress}
              onPick={(found) => {
                map.current?.setView([found.lat, found.lng], 18)
                // A sugestão já diz onde o lugar fica; o que ela não souber continua como estava.
                if (found.city) setCity(found.city)
                if (found.neighborhood) setNeighborhood(found.neighborhood)
                if (found.state) setState(found.state)
              }}
              onEnter={findAddress}
              near={() => pos.current}
            />
            <button type="button" className="btn btn-line" onClick={findAddress} disabled={busy === 'address' || !address.trim()}>
              {busy === 'address' ? 'Buscando…' : 'Ver no mapa'}
            </button>
          </div>
          <div className="mini-map-wrap">
            <div ref={mapEl} className="mini-map" />
            <div className="crosshair">
              <Pin size={36} />
            </div>
          </div>
          <p className="small muted">
            O marcador mostra a posição do local. Para corrigir, arraste o mapa.{' '}
            <a className="text-link" href={mapsUrl(place)} target="_blank" rel="noreferrer">
              Abrir a posição atual no Google Maps
            </a>
          </p>
          <div className="admin-fields">
            <div>
              <label htmlFor="ed-city" className="label">
                Cidade
              </label>
              <input id="ed-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} />
            </div>
            <div>
              <label htmlFor="ed-hood" className="label">
                Bairro
              </label>
              <input id="ed-hood" type="text" value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} maxLength={80} />
            </div>
            <div>
              <label htmlFor="ed-state" className="label">
                Estado
              </label>
              <input id="ed-state" type="text" value={state} onChange={(e) => setState(e.target.value)} maxLength={40} />
            </div>
          </div>
          <button type="button" className="btn btn-soft" onClick={fillFromMap} disabled={busy === 'city'}>
            <Icon name="target" size={18} />
            {busy === 'city' ? 'Consultando…' : 'Preencher cidade e bairro pela posição do mapa'}
          </button>
        </section>

        <section className="card">
          <h2>
            Fotos <span className="group-count">{place.photos.length}</span>
          </h2>
          <div className="photo-grid">
            {place.photos.map((f, i) => (
              <div key={f.id} className="thumb">
                <img src={photoUrl(f.id)} alt={`Foto ${i + 1}`} />
                {f.credit && f.status !== 'pending' && <span className="pill admin-photo-wait admin-photo-free">Commons</span>}
                {f.status === 'pending' && <span className="pill pill-wait admin-photo-wait">Aguardando</span>}
                <button type="button" aria-label={`Excluir foto ${i + 1}`} disabled={busy === f.id} onClick={() => removePhoto(f.id)}>
                  <Icon name="close" size={14} />
                </button>
                {f.status === 'pending' && place.status === 'approved' && (
                  <button
                    type="button"
                    className="admin-photo-ok"
                    disabled={busy === f.id}
                    onClick={() => run(f.id, () => review('photo', f.id, 'approve').then(changed), 'Foto aprovada.')}
                  >
                    Aprovar
                  </button>
                )}
              </div>
            ))}
            <button type="button" className="add-photo" onClick={photoInputs.openGallery} disabled={busy === 'photos'}>
              <Icon name="image" size={24} />
              {busy === 'photos' ? 'Enviando…' : 'Adicionar foto'}
            </button>
          </div>
          {photoInputs.inputs}
          <p className="small muted">Adicionar e excluir fotos vale na hora, sem precisar salvar.</p>
          <PhotoSearch name={name} city={city} position={() => pos.current} onPick={addFoundPhoto} toast={toast} />
        </section>

        <section className="card">
          <h2>Tipo de local</h2>
          <p className="small muted">Pode marcar mais de um.</p>
          <div className="grid-2">
            {PLACE_TYPES.map((t) => (
              <label key={t.key} className="option">
                <input type="checkbox" checked={types.includes(t.key)} onChange={() => toggleType(t.key)} />
                {t.label}
              </label>
            ))}
          </div>
          {paid && (
            <div className="price-row">
              <div>
                <label htmlFor="ed-day" className="label">
                  Diária <span className="req">opcional</span>
                </label>
                <div className="price-field">
                  <span>R$</span>
                  <input id="ed-day" type="text" inputMode="decimal" value={priceDay} onChange={(e) => setPriceDay(e.target.value)} maxLength={10} />
                </div>
              </div>
              <div>
                <label htmlFor="ed-month" className="label">
                  Mensalidade <span className="req">opcional</span>
                </label>
                <div className="price-field">
                  <span>R$</span>
                  <input id="ed-month" type="text" inputMode="decimal" value={priceMonth} onChange={(e) => setPriceMonth(e.target.value)} maxLength={10} />
                </div>
              </div>
            </div>
          )}
        </section>

        <section className="card">
          <h2>O que tem lá</h2>
          <div className="grid-2">
            {[...EQUIPMENT, ...CONDITIONS].map((f) => (
              <label key={f.key} className="option">
                <input type="checkbox" checked={features.includes(f.key)} onChange={() => toggle(f.key)} />
                {f.label}
              </label>
            ))}
          </div>
          <label htmlFor="ed-notes" className="label">
            Observações
          </label>
          <textarea id="ed-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </section>

        <button type="button" className="link-danger" onClick={remove} disabled={busy === 'delete'}>
          Excluir este local
        </button>
      </div>
      <div className="submit-bar">
        <button className="btn btn-primary big" disabled={saving}>
          {saving ? 'Salvando…' : 'Salvar alterações'}
        </button>
      </div>
    </form>
  )
}

// ---------- Usuários ----------

function Users({ users, toast, changed, showPlaces }: { users: AdminUser[]; toast: Toast; changed(): Promise<void>; showPlaces(email: string): void }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState('')
  // A confirmação de e-mail só importa com o envio de e-mails ligado, e não vale para administradores.
  const { mail } = useSession()
  const unconfirmed = (u: AdminUser) => mail && !u.verified && !u.admin
  const shown = useMemo(() => users.filter((u) => matches(query, u.name, u.email)), [users, query])
  return (
    <section>
      <Search value={query} onChange={setQuery} label="Buscar por nome ou e-mail" />
      {shown.length === 0 ? (
        <p className="muted admin-none">Nenhuma conta com esse nome ou e-mail.</p>
      ) : (
        <ul className="admin-list">
          {shown.map((u) => (
            <li key={u.id}>
              <button className="admin-row" aria-expanded={open === u.id} onClick={() => setOpen(open === u.id ? '' : u.id)}>
                <span className="admin-avatar" aria-hidden="true">
                  {u.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="grow admin-row-text">
                  <b>
                    {u.name} {u.me && <span className="muted">(você)</span>}
                  </b>
                  <span className="muted admin-email">{u.email}</span>
                  <span className="small muted">
                    Desde {day(u.createdAt)} · {count(u.places, 'local', 'locais')} · {count(u.photos, 'foto', 'fotos')}
                  </span>
                  <span className="row-8">
                    {u.admin && <span className="pill pill-ok">Administrador</span>}
                    {u.blocked && <span className="pill pill-no">Suspensa</span>}
                    {unconfirmed(u) && <span className="pill pill-wait">E-mail não confirmado</span>}
                  </span>
                </span>
                <Icon name="chevron" size={18} />
              </button>
              {open === u.id && <UserActions user={u} unconfirmed={unconfirmed(u)} toast={toast} changed={changed} showPlaces={showPlaces} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function UserActions({ user: u, unconfirmed, toast, changed, showPlaces }: { user: AdminUser; unconfirmed: boolean; toast: Toast; changed(): Promise<void>; showPlaces(email: string): void }) {
  const [name, setName] = useState(u.name)
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [keep, setKeep] = useState(true)
  // A conta de quem está no painel e a do dono do site não podem ser suspensas, excluídas nem rebaixadas por aqui.
  const locked = u.me || u.owner

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      await fn()
      await changed()
      toast(done)
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const change = (changes: Parameters<typeof updateAdminUser>[1], done: string) => run(() => updateAdminUser(u.id, changes), done)

  return (
    <div className="admin-actions">
      <p className="small muted">
        Entra com {u.google ? 'o Google' : 'e-mail e senha'}.{' '}
        {u.lastLoginAt ? `Última entrada em ${day(u.lastLoginAt)}.` : 'Sem sessão aberta no momento.'}
      </p>
      <label htmlFor={`name-${u.id}`} className="label">
        Nome que aparece nos locais
      </label>
      <div className="field-row">
        <input id={`name-${u.id}`} type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        <button className="btn btn-line" disabled={busy || name.trim() === u.name || name.trim().length < 2} onClick={() => change({ name: name.trim() }, 'Nome alterado.')}>
          Salvar
        </button>
      </div>
      <div className="admin-buttons">
        {u.places > 0 && (
          <a className="btn btn-soft" href="#/admin" onClick={() => showPlaces(u.email)}>
            Ver os locais desta conta
          </a>
        )}
        {unconfirmed && (
          <button className="btn btn-soft" disabled={busy} onClick={() => change({ verified: true }, 'E-mail marcado como confirmado.')}>
            Marcar o e-mail como confirmado
          </button>
        )}
        {!locked && !u.blocked && (
          <button
            className="btn btn-soft"
            disabled={busy}
            onClick={() => {
              if (u.admin || window.confirm(`Tornar ${u.name} administrador? A pessoa vai poder aprovar, editar e excluir locais e contas.`))
                change({ admin: !u.admin }, u.admin ? 'A conta deixou de ser administradora.' : 'A conta agora é administradora.')
            }}
          >
            {u.admin ? 'Tirar a administração' : 'Tornar administrador'}
          </button>
        )}
        {!locked && (
          <button
            className="btn btn-danger-line"
            disabled={busy}
            onClick={() => {
              if (u.blocked || window.confirm(`Suspender ${u.name}? A pessoa sai do app na hora e não consegue mais entrar. Os locais dela continuam no mapa.`))
                change({ blocked: !u.blocked }, u.blocked ? 'Conta reativada.' : 'Conta suspensa.')
            }}
          >
            {u.blocked ? 'Reativar a conta' : 'Suspender a conta'}
          </button>
        )}
        {!locked && !deleting && (
          <button className="btn btn-danger-line" disabled={busy} onClick={() => setDeleting(true)}>
            Excluir a conta
          </button>
        )}
      </div>
      {locked && (
        <p className="small muted">
          {u.me ? 'Esta é a sua conta: ' : 'Esta é a conta do dono do site: '}não dá para suspender, excluir nem tirar a administração por aqui.
        </p>
      )}
      {deleting && (
        <div className="admin-delete">
          <b>Excluir a conta de {u.name}?</b>
          <p className="small">A conta, as avaliações e o acesso são apagados. Não dá para desfazer.</p>
          {u.places + u.photos > 0 && (
            <label className="option">
              <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
              Manter no mapa os locais e as fotos que ela enviou (passam para o seu nome)
            </label>
          )}
          <div className="grid-2">
            <button className="btn btn-line" disabled={busy} onClick={() => setDeleting(false)}>
              Cancelar
            </button>
            <button className="btn btn-danger" disabled={busy} onClick={() => run(() => deleteAdminUser(u.id, keep), 'Conta excluída.')}>
              Excluir
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
