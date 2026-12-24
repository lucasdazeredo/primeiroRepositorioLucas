import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import { geocode, locate, reverseGeocode, type LatLng } from '../geo'
import { compressPhoto } from '../photo'
import { createPlace, useSession } from '../api'
import { loadShared } from '../store'
import { CONDITIONS, EQUIPMENT, MAX_PRICE_CENTS, PLACE_TYPES, isPaid, parsePrice, qualityFor, sortTypes, type Feature, type PlaceType, type Scores } from '../types'
import { AuthForm, ConfirmNotice } from './Account'
import AddressField from './AddressField'
import { Icon, Pin } from './Icons'
import { createBaseMap, lastView } from './MapView'
import { usePhotoInputs } from './PhotoInputs'
import { QualityInput } from './Quality'

interface Props {
  onClose(): void
  onCreated(id: string): void
  toast(msg: string): void
}

const Step = ({ n, title, hint }: { n: number; title: string; hint?: string }) => (
  <div className="step-head">
    <span className="step-n">{n}</span>
    <div>
      <h2>{title}</h2>
      {hint && <p className="small muted">{hint}</p>}
    </div>
  </div>
)

// Só quem tem conta adiciona locais, para o envio ir ao banco compartilhado.
export default function AddPlace(props: Props) {
  const { ready, user } = useSession()
  if (user && !user.mustConfirm) return <AddPlaceForm {...props} />
  return (
    <div className="page">
      <div className="topbar">
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={props.onClose}>
          <Icon name="close" />
        </button>
        <h1 className="h-small">Adicionar local</h1>
      </div>
      <div className="page-body">
        {user ? (
          <ConfirmNotice />
        ) : ready ? (
          <AuthForm intro="Para adicionar um local, entre ou crie sua conta. É grátis e leva um minuto. Assim o local aparece para todo mundo, e não só no seu aparelho." />
        ) : (
          <p className="muted">Carregando…</p>
        )}
      </div>
    </div>
  )
}

function AddPlaceForm({ onClose, onCreated, toast }: Props) {
  const { rules, user } = useSession()
  const mapEl = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const pos = useRef<LatLng>(lastView.center)
  const [photos, setPhotos] = useState<string[]>([])
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [searching, setSearching] = useState(false)
  const lastSearched = useRef('')
  // Um local pode ter mais de um tipo. Começa vazio para a pessoa escolher de propósito.
  const [types, setTypes] = useState<PlaceType[]>([])
  const paid = types.some(isPaid)
  const [features, setFeatures] = useState<Feature[]>([])
  const [notes, setNotes] = useState('')
  const [priceDay, setPriceDay] = useState('')
  const [priceMonth, setPriceMonth] = useState('')
  const [scores, setScores] = useState<Scores>({})
  const [locating, setLocating] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const m = createBaseMap(mapEl.current!, lastView.center, Math.max(lastView.zoom, 16))
    map.current = m
    m.on('move', () => {
      const c = m.getCenter()
      pos.current = { lat: c.lat, lng: c.lng }
    })
    return () => {
      m.remove()
    }
  }, [])

  const useMyLocation = async () => {
    setLocating(true)
    try {
      const p = await locate()
      map.current?.setView([p.lat, p.lng], 18)
      if (!address.trim()) {
        // Preenche o endereço a partir do GPS; a pessoa confere e corrige se precisar.
        const found = (await reverseGeocode(p).catch(() => null))?.address
        if (found) {
          setAddress(found)
          lastSearched.current = found
        }
      }
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setLocating(false)
    }
  }

  const findAddress = async () => {
    const q = address.trim()
    if (!q) return
    lastSearched.current = q
    setSearching(true)
    try {
      const p = await geocode(q, pos.current)
      if (p) map.current?.setView([p.lat, p.lng], 18)
      else toast('Não achei esse endereço no mapa. Inclua a cidade ou arraste o mapa até o local.')
    } catch {
      toast('Não foi possível buscar o endereço agora. Arraste o mapa até o local.')
    } finally {
      setSearching(false)
    }
  }

  const pickPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    try {
      const next = await Promise.all([...files].map((f) => compressPhoto(f)))
      if (photos.length + next.length > rules.maxPhotosPerUpload) toast(`São no máximo ${rules.maxPhotosPerUpload} fotos por local.`)
      setPhotos((p) => [...p, ...next].slice(0, rules.maxPhotosPerUpload))
    } catch {
      toast('Não foi possível ler a foto.')
    }
  }

  const photoInputs = usePhotoInputs(pickPhotos)

  const toggleType = (t: PlaceType) => setTypes((cur) => sortTypes(cur.includes(t) ? cur.filter((k) => k !== t) : [...cur, t]))
  const toggle = (f: Feature) =>
    setFeatures((cur) => (cur.includes(f) ? cur.filter((k) => k !== f) : [...cur, f]))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      toast('Dê um nome ao local.')
      document.getElementById('name')?.focus()
      return
    }
    if (!address.trim()) {
      toast('Informe o endereço do local.')
      document.getElementById('address')?.focus()
      return
    }
    if (rules.requirePhoto && photos.length === 0) {
      toast('Adicione pelo menos uma foto do local.')
      document.getElementById('photos')?.scrollIntoView({ block: 'center' })
      return
    }
    if (types.length === 0) {
      toast('Escolha o tipo de local.')
      document.getElementById('types')?.scrollIntoView({ block: 'center' })
      return
    }
    // Valores da academia paga: opcionais, mas o que for digitado precisa ser um valor.
    const prices = { priceDay: paid ? parsePrice(priceDay) : null, priceMonth: paid ? parsePrice(priceMonth) : null }
    for (const [key, id] of [['priceDay', 'price-day'], ['priceMonth', 'price-month']] as const) {
      const v = prices[key]
      if (v != null && (Number.isNaN(v) || v > MAX_PRICE_CENTS)) {
        toast('Confira o valor: use só números, como 25 ou 129,90.')
        document.getElementById(id)?.focus()
        return
      }
    }
    setSaving(true)
    // Cidade e bairro vêm da posição confirmada no mapa. Se a consulta falhar, é preenchida depois.
    const info = await reverseGeocode(pos.current).catch(() => null)
    try {
      const { id, status } = await createPlace({
        name: name.trim(),
        address: address.trim(),
        city: info?.city ?? undefined,
        neighborhood: info?.neighborhood ?? undefined,
        state: info?.state ?? undefined,
        type: types[0],
        types,
        lat: pos.current.lat,
        lng: pos.current.lng,
        features,
        notes: notes.trim(),
        photos,
        ...prices,
        scores,
      })
      await loadShared()
      lastView.center = pos.current
      toast(status === 'approved' ? 'Local publicado.' : 'Local enviado. Ele aparece para todos depois da aprovação.')
      onCreated(id)
    } catch (err) {
      setSaving(false)
      toast((err as Error).message)
    }
  }

  return (
    <form className="page" onSubmit={submit} noValidate>
      <div className="topbar">
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <Icon name="close" />
        </button>
        <h1 className="h-small">Adicionar local</h1>
      </div>
      <div className="page-body">
        <p className="text muted-ink">
          Leva menos de um minuto. Vale qualquer lugar onde dá para treinar, mesmo sem equipamento
          próprio de calistenia. Academia paga também vale, se tiver barras ou outro equipamento para calistenia.
        </p>

        <section className="card">
          <Step n={1} title="Nome do local" hint="O nome pelo qual o lugar é conhecido." />
          <input
            id="name"
            type="text"
            aria-label="Nome do local"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Praça da Assembleia"
            maxLength={80}
          />
        </section>

        <section className="card">
          <Step n={2} title="Onde fica" />
          <label htmlFor="address" className="label">
            Endereço <span className="req">obrigatório</span>
          </label>
          <div className="field-row">
            <AddressField
              id="address"
              value={address}
              onChange={setAddress}
              onPick={(found) => {
                lastSearched.current = found.label
                map.current?.setView([found.lat, found.lng], 18)
              }}
              onEnter={findAddress}
              onBlur={() => {
                if (address.trim() !== lastSearched.current) findAddress()
              }}
              near={() => pos.current}
              placeholder="Ex.: Av. Beira Rio, 500, Piracicaba"
            />
            <button type="button" className="btn btn-line" onClick={findAddress} disabled={searching || !address.trim()}>
              {searching ? 'Buscando…' : 'Ver no mapa'}
            </button>
          </div>
          <button type="button" className="btn btn-soft" onClick={useMyLocation} disabled={locating}>
            <Icon name="target" size={18} />
            {locating ? 'Localizando…' : 'Estou no local: usar meu GPS'}
          </button>
          <div className="mini-map-wrap">
            <div ref={mapEl} className="mini-map" />
            <div className="crosshair">
              <Pin size={36} />
            </div>
          </div>
          <p className="small muted">
            Confira se o marcador está no lugar certo. Se precisar, arraste o mapa para ajustar.
          </p>
        </section>

        <section className="card" id="photos">
          <Step
            n={3}
            title="Fotos"
            hint={
              rules.requirePhoto
                ? 'Pelo menos uma foto atual do local, mostrando os equipamentos.'
                : 'Opcional, mas ajuda muito quem vai ao local pela primeira vez.'
            }
          />
          <div className="photo-grid">
            {photos.map((src, i) => (
              <div key={i} className="thumb">
                <img src={src} alt={`Foto ${i + 1}`} />
                <button
                  type="button"
                  aria-label={`Remover foto ${i + 1}`}
                  onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))}
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
            <button type="button" className="add-photo" onClick={photoInputs.openCamera}>
              <Icon name="camera" size={24} />
              Tirar foto
            </button>
            <button type="button" className="add-photo" onClick={photoInputs.openGallery}>
              <Icon name="image" size={24} />
              Galeria
            </button>
          </div>
          {photoInputs.inputs}
        </section>

        <section className="card" id="types">
          <Step n={4} title="Tipo de local" hint="Pode marcar mais de um, se o lugar for mais de uma coisa." />
          <div className="grid-2">
            {PLACE_TYPES.map((t) => (
              <label key={t.key} className="option">
                <input type="checkbox" checked={types.includes(t.key)} onChange={() => toggleType(t.key)} />
                {t.label}
              </label>
            ))}
          </div>
          {paid && (
            <>
              <p className="small muted">
                Academia particular que tem equipamento para calistenia. Se souber os valores, informe: ajuda quem quer
                treinar só um dia.
              </p>
              <div className="price-row">
                <div>
                  <label htmlFor="price-day" className="label">
                    Diária <span className="req">opcional</span>
                  </label>
                  <div className="price-field">
                    <span>R$</span>
                    <input id="price-day" type="text" inputMode="decimal" value={priceDay} onChange={(e) => setPriceDay(e.target.value)} placeholder="25" maxLength={10} />
                  </div>
                </div>
                <div>
                  <label htmlFor="price-month" className="label">
                    Mensalidade <span className="req">opcional</span>
                  </label>
                  <div className="price-field">
                    <span>R$</span>
                    <input id="price-month" type="text" inputMode="decimal" value={priceMonth} onChange={(e) => setPriceMonth(e.target.value)} placeholder="129,90" maxLength={10} />
                  </div>
                </div>
              </div>
            </>
          )}
        </section>

        <section className="card">
          <Step n={5} title="O que tem lá" hint="Marque tudo o que existe no local." />
          <div className="grid-2">
            {[...EQUIPMENT, ...CONDITIONS].map((f) => (
              <label key={f.key} className="option">
                <input type="checkbox" checked={features.includes(f.key)} onChange={() => toggle(f.key)} />
                {f.label}
              </label>
            ))}
          </div>
          <label htmlFor="notes" className="label">
            Observações <span className="req">opcional</span>
          </label>
          <textarea
            id="notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: alturas das barras, tipo de piso, melhor horário"
            maxLength={500}
          />
        </section>

        <section className="card">
          <Step n={6} title="Qualidade" hint="Opcional. Como o local está hoje? Avalie só o que você conhece." />
          <QualityInput value={scores} onChange={setScores} items={qualityFor(features)} />
        </section>
      </div>
      <div className="submit-bar">
        <button className="btn btn-primary big" disabled={saving}>
          {saving ? 'Enviando…' : rules.requireApproval && !user?.admin ? 'Enviar local' : 'Publicar local'}
        </button>
      </div>
    </form>
  )
}
