import { useEffect, useState } from 'react'
import { directionsUrl, distanceKm, formatDistance, mapsUrl, timeAgo, type LatLng } from '../geo'
import { compressPhoto } from '../photo'
import { newId, removePlace, updatePlace } from '../store'
import { ensureStreetPhoto, refreshStreetPhoto, streetPhotoLink, streetPhotoYear } from '../streetView'
import { CONDITIONS, EQUIPMENT, typeLabel, type Place } from '../types'
import { Icon, Logo } from './Icons'
import { usePhotoInputs } from './PhotoInputs'
import { Status, whereText } from './PlaceCard'

interface Props {
  place: Place
  userPos: LatLng | null
  onBack(): void
  toast(msg: string): void
}

export default function PlacePage({ place, userPos, onBack, toast }: Props) {
  const [report, setReport] = useState('')
  useEffect(() => ensureStreetPhoto(place.id), [place.id])
  const equipment = EQUIPMENT.filter((e) => place.features.includes(e.key))
  const conditions = CONDITIONS.filter((c) => place.features.includes(c.key))

  const confirm = () => {
    updatePlace(place.id, (p) => ({
      ...p,
      confirmedAt: Date.now(),
      confirmations: p.confirmations + 1,
    }))
    toast('Obrigado! Local confirmado.')
  }

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    try {
      const photos = await Promise.all([...files].map((f) => compressPhoto(f)))
      await updatePlace(place.id, (p) => ({ ...p, photos: [...p.photos, ...photos] }))
      toast(photos.length > 1 ? 'Fotos adicionadas.' : 'Foto adicionada.')
    } catch {
      toast('Não foi possível salvar a foto.')
    }
  }

  const photoInputs = usePhotoInputs(addPhotos)

  const sendReport = (e: React.FormEvent) => {
    e.preventDefault()
    const text = report.trim()
    if (!text) return
    updatePlace(place.id, (p) => ({
      ...p,
      reports: [{ id: newId(), text, createdAt: Date.now() }, ...p.reports],
    }))
    setReport('')
    toast('Relato publicado.')
  }

  const remove = () => {
    if (window.confirm(`Excluir "${place.name}"?`)) {
      removePlace(place.id)
      onBack()
    }
  }

  const where = whereText(place)
  // A vista da rua só aparece enquanto ninguém enviou foto do local.
  const street = place.photos.length === 0 ? place.streetPhoto : undefined
  const streetYear = street && streetPhotoYear(street)

  return (
    <div className="page">
      <div className={`gallery-wrap${place.photos.length || street ? '' : ' gallery-wrap-empty'}`}>
        {place.photos.length > 0 ? (
          <div className="gallery">
            {place.photos.map((src, i) => (
              <img key={i} src={src} alt={`Foto ${i + 1} de ${place.name}`} />
            ))}
          </div>
        ) : street ? (
          <div className="gallery">
            <img
              src={street.url}
              alt={`Vista da rua perto de ${place.name}`}
              onError={() => refreshStreetPhoto(place.id)}
            />
            <span className="street-tag">Vista da rua{streetYear && <> · {streetYear}</>}</span>
          </div>
        ) : (
          <div className="gallery-empty">
            <Logo size={40} color="#0b7a48" />
            <p>Este local ainda não tem fotos</p>
          </div>
        )}
        <button className="round-btn back" aria-label="Voltar" onClick={onBack}>
          <Icon name="back" />
        </button>
        {place.photos.length > 1 && <span className="photo-count">{place.photos.length} fotos</span>}
      </div>

      {street && (
        <p className="street-credit">
          Foto tirada da rua, a {street.distance} m do local. Pode não mostrar os aparelhos.{' '}
          <a href={streetPhotoLink(street)} target="_blank" rel="noreferrer">
            {street.author ? `Foto de ${street.author}` : 'Foto'} no Mapillary
          </a>
          , licença{' '}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br" target="_blank" rel="noreferrer">
            CC BY-SA
          </a>
          . Envie uma foto sua para substituir.
        </p>
      )}

      <div className="page-body">
        <header className="stack-8">
          <span className="badge">{typeLabel(place.type)}</span>
          <h1>{place.name}</h1>
          {(place.address || where) && (
            <p className="place-where">
              <Icon name="pin" size={18} />
              <a href={mapsUrl(place)} target="_blank" rel="noreferrer" aria-label={`${place.address || where} (abrir no Google Maps)`}>
                {place.address && <span className="text">{place.address}</span>}
                {where && <span className="muted">{where}</span>}
              </a>
            </p>
          )}
          <p className="status-row">
            <Status place={place} />
            {place.confirmations > 1 && <span className="muted">{place.confirmations} confirmações</span>}
            {userPos && <span className="muted">a {formatDistance(distanceKm(userPos, place))} de você</span>}
          </p>
        </header>

        <div className="stack-8">
          <a className="btn btn-dark big" href={directionsUrl(place)} target="_blank" rel="noreferrer">
            <Icon name="route" size={18} /> Como chegar
          </a>
          <button className="btn btn-line" onClick={confirm}>
            <Icon name="check" size={18} /> Confirmar que ainda existe
          </button>
        </div>

        <section className="card">
          <h2>Fotos</h2>
          <p className="small muted">
            {place.photos.length ? 'Tem uma foto mais recente? Adicione aqui.' : 'Seja a primeira pessoa a mostrar como é o local.'}
          </p>
          <div className="grid-2">
            <button className="btn btn-soft" onClick={photoInputs.openCamera}>
              <Icon name="camera" size={18} /> Tirar foto
            </button>
            <button className="btn btn-soft" onClick={photoInputs.openGallery}>
              <Icon name="image" size={18} /> Galeria
            </button>
          </div>
          {photoInputs.inputs}
        </section>

        <section className="card">
          <h2>Equipamentos</h2>
          {equipment.length ? (
            <ul className="checks">
              {equipment.map((e) => (
                <li key={e.key}>
                  <Icon name="check" size={16} />
                  {e.label}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nenhum equipamento informado.</p>
          )}
        </section>

        <section className="card">
          <h2>Condições</h2>
          {conditions.length ? (
            <ul className="checks">
              {conditions.map((c) => (
                <li key={c.key}>
                  <Icon name="check" size={16} />
                  {c.label}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nada informado sobre iluminação, água ou cobertura.</p>
          )}
        </section>

        {place.notes && (
          <section className="card">
            <h2>Observações</h2>
            <p className="text">{place.notes}</p>
          </section>
        )}

        <section className="card">
          <h2>Relatos</h2>
          <form className="stack-8" onSubmit={sendReport}>
            <label htmlFor="report" className="label">
              Mudou algo ou tem algum problema?
            </label>
            <textarea
              id="report"
              rows={2}
              value={report}
              onChange={(e) => setReport(e.target.value)}
              placeholder="Ex.: barra trocada, paralela solta, luz queimada"
            />
            <button className="btn btn-line self-start" disabled={!report.trim()}>
              Publicar relato
            </button>
          </form>
          {place.reports.length > 0 && (
            <ul className="reports">
              {place.reports.map((r) => (
                <li key={r.id}>
                  <p className="text">{r.text}</p>
                  <p className="small muted">{timeAgo(r.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <button className="link-danger" onClick={remove}>
          Excluir este local
        </button>
      </div>
    </div>
  )
}
