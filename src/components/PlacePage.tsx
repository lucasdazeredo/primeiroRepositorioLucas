import { useState } from 'react'
import { directionsUrl, distanceKm, formatDistance, timeAgo, type LatLng } from '../geo'
import { compressPhoto } from '../photo'
import { newId, removePlace, updatePlace } from '../store'
import { CONDITIONS, EQUIPMENT, cityLabel, typeLabel, type Place } from '../types'
import { Icon } from './Icons'
import { usePhotoInputs } from './PhotoInputs'
import { statusText } from './PlaceCard'

interface Props {
  place: Place
  userPos: LatLng | null
  onBack(): void
  toast(msg: string): void
}

export default function PlacePage({ place, userPos, onBack, toast }: Props) {
  const [report, setReport] = useState('')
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

  return (
    <div className="page">
      <div className="gallery-wrap">
        {place.photos.length > 0 ? (
          <div className="gallery">
            {place.photos.map((src, i) => (
              <img key={i} src={src} alt={`Foto ${i + 1} de ${place.name}`} />
            ))}
          </div>
        ) : (
          <div className="gallery-empty">
            <p>Ainda sem fotos</p>
          </div>
        )}
        <button className="round-btn back" aria-label="Voltar" onClick={onBack}>
          <Icon name="back" />
        </button>
        {place.photos.length > 1 && <span className="photo-count">{place.photos.length} fotos</span>}
      </div>

      <div className="page-body">
        <header className="stack-8">
          <span className="badge">{typeLabel(place.type)}</span>
          <h1>{place.name}</h1>
          {place.address && <p className="text">{place.address}</p>}
          {place.city && (
            <p className="text">
              {place.neighborhood && <>{place.neighborhood}, </>}
              {cityLabel(place)}
            </p>
          )}
          <p className="muted">
            {userPos && <>a {formatDistance(distanceKm(userPos, place))} de você · </>}
            <span className={place.confirmedAt ? 'ok' : ''}>{statusText(place)}</span>
            {place.confirmations > 1 && <> · {place.confirmations} confirmações</>}
          </p>
        </header>

        <div className="row-8">
          <a className="btn btn-dark grow" href={directionsUrl(place)} target="_blank" rel="noreferrer">
            Como chegar
          </a>
          <button className="btn btn-line grow" onClick={confirm}>
            <Icon name="check" size={18} /> Ainda existe
          </button>
          <button className="btn btn-line icon-only" aria-label="Tirar foto" onClick={photoInputs.openCamera}>
            <Icon name="camera" size={20} />
          </button>
          <button className="btn btn-line icon-only" aria-label="Escolher foto da galeria" onClick={photoInputs.openGallery}>
            <Icon name="image" size={20} />
          </button>
          {photoInputs.inputs}
        </div>

        <section>
          <h2>Equipamentos</h2>
          {equipment.length ? (
            <ul className="rows">
              {equipment.map((e) => (
                <li key={e.key}>{e.label}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nenhum equipamento informado.</p>
          )}
        </section>

        <section>
          <h2>Condições</h2>
          {conditions.length ? (
            <div className="tags">
              {conditions.map((c) => (
                <span key={c.key} className="tag">
                  {c.label}
                </span>
              ))}
            </div>
          ) : (
            <p className="muted">Nada informado sobre iluminação, água ou cobertura.</p>
          )}
        </section>

        {place.notes && (
          <section>
            <h2>Observações</h2>
            <p className="text">{place.notes}</p>
          </section>
        )}

        <section>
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
