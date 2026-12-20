import L from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import { geocode, locate, reverseGeocode, type LatLng } from '../geo'
import { compressPhoto } from '../photo'
import { addPlace, newId } from '../store'
import { CONDITIONS, EQUIPMENT, PLACE_TYPES, type Feature, type PlaceType } from '../types'
import { Icon, Logo } from './Icons'
import { createBaseMap, lastView } from './MapView'
import { usePhotoInputs } from './PhotoInputs'

interface Props {
  onClose(): void
  onCreated(id: string): void
  toast(msg: string): void
}

export default function AddPlace({ onClose, onCreated, toast }: Props) {
  const mapEl = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const pos = useRef<LatLng>(lastView.center)
  const [photos, setPhotos] = useState<string[]>([])
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [searching, setSearching] = useState(false)
  const lastSearched = useRef('')
  const [type, setType] = useState<PlaceType>('academia_ar_livre')
  const [features, setFeatures] = useState<Feature[]>([])
  const [notes, setNotes] = useState('')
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
      setPhotos((p) => [...p, ...next])
    } catch {
      toast('Não foi possível ler a foto.')
    }
  }

  const photoInputs = usePhotoInputs(pickPhotos)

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
    setSaving(true)
    const now = Date.now()
    const id = newId()
    // Cidade e bairro vêm da posição confirmada no mapa. Se a consulta falhar, é preenchida depois.
    const info = await reverseGeocode(pos.current).catch(() => null)
    try {
      await addPlace({
        id,
        name: name.trim(),
        address: address.trim(),
        city: info?.city ?? undefined,
        neighborhood: info?.neighborhood ?? undefined,
        state: info?.state ?? undefined,
        type,
        lat: pos.current.lat,
        lng: pos.current.lng,
        features,
        notes: notes.trim(),
        photos,
        createdAt: now,
        confirmedAt: now,
        confirmations: 1,
        reports: [],
        source: 'user',
      })
      lastView.center = pos.current
      toast('Local publicado.')
      onCreated(id)
    } catch {
      setSaving(false)
      toast('Não foi possível salvar. O armazenamento do aparelho pode estar cheio.')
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
        <p className="text">
          Leva menos de um minuto. Vale qualquer lugar onde dá para treinar, mesmo sem equipamento
          próprio de calistenia.
        </p>

        <section>
          <label htmlFor="name" className="label">
            Nome do local
          </label>
          <input
            id="name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Praça do bairro, pista do parque"
            maxLength={80}
          />
        </section>

        <section>
          <h2>1. Onde fica</h2>
          <label htmlFor="address" className="label">
            Endereço
          </label>
          <div className="field-row">
            <input
              id="address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              onBlur={() => {
                if (address.trim() !== lastSearched.current) findAddress()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  findAddress()
                }
              }}
              placeholder="Ex.: Av. Beira Rio, 500, Piracicaba"
              maxLength={160}
              autoComplete="street-address"
              required
            />
            <button type="button" className="btn btn-line" onClick={findAddress} disabled={searching || !address.trim()}>
              {searching ? 'Buscando…' : 'Ver no mapa'}
            </button>
          </div>
          <button type="button" className="btn btn-line" onClick={useMyLocation} disabled={locating}>
            <Icon name="target" size={18} />
            {locating ? 'Localizando…' : 'Estou no local: usar meu GPS'}
          </button>
          <p className="small muted">
            Confira no mapa se o marcador está no lugar certo. Se precisar, arraste o mapa para ajustar.
          </p>
          <div className="mini-map-wrap">
            <div ref={mapEl} className="mini-map" />
            <div className="crosshair">
              <Logo size={38} />
            </div>
          </div>
        </section>

        <section>
          <h2>2. Fotos</h2>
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


        <section>
          <h2>3. Tipo de local</h2>
          <div className="grid-2">
            {PLACE_TYPES.map((t) => (
              <label key={t.key} className="option">
                <input type="radio" name="type" checked={type === t.key} onChange={() => setType(t.key)} />
                {t.label}
              </label>
            ))}
          </div>
        </section>

        <section>
          <h2>4. O que tem lá</h2>
          <div className="grid-2">
            {[...EQUIPMENT, ...CONDITIONS].map((f) => (
              <label key={f.key} className="option">
                <input type="checkbox" checked={features.includes(f.key)} onChange={() => toggle(f.key)} />
                {f.label}
              </label>
            ))}
          </div>
          <label htmlFor="notes" className="label">
            Observações (opcional)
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

        <button className="btn btn-primary big" disabled={saving}>
          {saving ? 'Publicando…' : 'Publicar local'}
        </button>
      </div>
    </form>
  )
}
