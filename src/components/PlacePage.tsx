import { useEffect, useState } from 'react'
import { createPlace, deleteSharedPhoto, deleteSharedPlace, isSharedPhoto, ratePlace, sharedPhotoId, uploadPhotos, useSession } from '../api'
import { directionsUrl, distanceKm, formatDistance, mapsUrl, timeAgo, type LatLng } from '../geo'
import { compressPhoto } from '../photo'
import { sharedKey } from '../shared'
import { loadShared, newId, removePlace, updatePlace, useShared } from '../store'
import { onWikiPhotoError, wikiPhotoCredit, wikiPhotoPage, wikiPhotoUrl, type WikiCredit } from '../wikiPhoto'
import { CONDITIONS, EQUIPMENT, formatPrice, hasPaidType, isPaid, placeTypes, qualityFor, typeLabel, type Place, type Scores } from '../types'
import { Icon, Logo } from './Icons'
import { usePhotoInputs } from './PhotoInputs'
import { Status, whereText } from './PlaceCard'
import { QualityInput, QualitySummary } from './Quality'

interface Props {
  place: Place
  userPos: LatLng | null
  onBack(): void
  toast(msg: string): void
}

export default function PlacePage({ place, userPos, onBack, toast }: Props) {
  const [report, setReport] = useState('')
  const [sending, setSending] = useState(false)
  const { user, rules } = useSession()
  // Local que existe só neste aparelho: cadastrado antes de o app ter banco compartilhado.
  const localOnly = place.source === 'user' && !place.shared
  const needsReview = rules.requireApproval && !user?.admin
  // A foto da Wikipédia só aparece enquanto ninguém enviou foto do local.
  const wiki = place.photos.length === 0 ? place.wikiPhoto : undefined
  const [credit, setCredit] = useState<{ file: string; value: WikiCredit } | null>(null)
  useEffect(() => {
    if (!wiki) return
    let active = true
    wikiPhotoCredit(wiki).then((value) => active && value && setCredit({ file: wiki.file, value }))
    return () => {
      active = false
    }
  }, [wiki])
  const wikiCredit = wiki && credit?.file === wiki.file ? credit.value : null
  const equipment = EQUIPMENT.filter((e) => place.features.includes(e.key))
  // Nos locais da lista que vem com o app ninguém marca o que existe lá: os banheiros
  // aparecem quando alguém já deu nota a eles.
  const fromList = place.source === 'osm'
  const qualityItems = qualityFor(place.features, fromList)
  const ratedToilets = fromList && qualityItems.some((q) => q.needs === 'banheiro' && place.quality?.avg[q.key] != null)
  const conditions = CONDITIONS.filter((c) => place.features.includes(c.key) || (c.key === 'banheiro' && ratedToilets))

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
      const photos = (await Promise.all([...files].map((f) => compressPhoto(f)))).slice(0, rules.maxPhotosPerUpload)
      if (localOnly) {
        await updatePlace(place.id, (p) => ({ ...p, photos: [...p.photos, ...photos] }))
        toast(photos.length > 1 ? 'Fotos adicionadas.' : 'Foto adicionada.')
        return
      }
      setSending(true)
      const { status } = await uploadPhotos(sharedKey(place), photos)
      await loadShared()
      toast(
        status === 'approved'
          ? photos.length > 1 ? 'Fotos publicadas.' : 'Foto publicada.'
          : `${photos.length > 1 ? 'Fotos enviadas. Elas aparecem' : 'Foto enviada. Ela aparece'} para todos depois da aprovação.`,
      )
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : 'Não foi possível enviar a foto.')
    } finally {
      setSending(false)
    }
  }

  // Avaliação de qualidade de quem está logado: aberta para preencher ou trocar.
  const [rating, setRating] = useState<Scores | null>(null)
  const [savingRating, setSavingRating] = useState(false)
  const myRating = place.quality?.mine
  const openRating = () => {
    if (user && !user.mustConfirm) return setRating(myRating ?? {})
    toast(user ? 'Confirme seu e-mail para avaliar. O link está na aba Conta.' : 'Entre na sua conta para avaliar.')
    window.location.hash = '/conta'
  }
  const saveRating = async () => {
    if (!rating) return
    setSavingRating(true)
    try {
      await ratePlace(sharedKey(place), rating)
      await loadShared()
      setRating(null)
      toast(Object.keys(rating).length ? 'Avaliação publicada. Obrigado!' : 'Avaliação retirada.')
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setSavingRating(false)
    }
  }

  const photoInputs = usePhotoInputs(addPhotos)
  // As fotos vão para o banco compartilhado, então é preciso ter conta antes de escolher a foto.
  const withAccount = (open: () => void) => () => {
    if (localOnly || user) return open()
    toast('Entre na sua conta para enviar fotos.')
    window.location.hash = '/conta'
  }

  // Envia para o banco compartilhado um local que estava só neste aparelho.
  const share = async () => {
    if (!user) {
      toast('Entre na sua conta para enviar o local.')
      window.location.hash = '/conta'
      return
    }
    const photos = place.photos.filter((src) => src.startsWith('data:image/jpeg')).slice(0, rules.maxPhotosPerUpload)
    if (rules.requirePhoto && photos.length === 0) return toast('Adicione uma foto do local antes de enviar.')
    setSending(true)
    try {
      const { id, status } = await createPlace({
        name: place.name,
        address: place.address || place.name,
        city: place.city,
        neighborhood: place.neighborhood,
        state: place.state,
        type: place.type,
        lat: place.lat,
        lng: place.lng,
        features: place.features,
        notes: place.notes,
        photos,
        priceDay: place.priceDay,
        priceMonth: place.priceMonth,
      })
      await loadShared()
      await removePlace(place.id)
      toast(status === 'approved' ? 'Local publicado para todos.' : 'Local enviado. Ele aparece para todos depois da aprovação.')
      window.location.replace(`#/local/${id}`)
    } catch (e) {
      toast((e as Error).message)
      setSending(false)
    }
  }

  const removePhoto = async (src: string) => {
    if (!window.confirm('Remover esta foto?')) return
    try {
      await deleteSharedPhoto(sharedPhotoId(src))
      await loadShared()
      toast('Foto removida.')
    } catch (e) {
      toast((e as Error).message)
    }
  }
  // Quem enviou pode remover as próprias fotos pendentes pela conta; aqui, só o administrador.
  const removable = user?.admin ? place.photos.filter(isSharedPhoto) : []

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

  const canRemove = !place.shared || place.mine || user?.admin
  const remove = async () => {
    if (!window.confirm(`Excluir "${place.name}"?${place.shared ? ' Ele sai do mapa de todo mundo.' : ''}`)) return
    try {
      if (place.shared) {
        await deleteSharedPlace(place.id)
        await loadShared()
      }
      await removePlace(place.id)
      onBack()
    } catch (e) {
      toast((e as Error).message)
    }
  }

  const where = whereText(place)
  // Fotos de licença livre trazidas do Wikimedia Commons: mostram autor e licença.
  const sharedPhotos = useShared().photos
  const credited = place.photos.flatMap((src, i) => {
    const credit = isSharedPhoto(src) ? sharedPhotos.find((f) => f.id === sharedPhotoId(src))?.credit : undefined
    return credit ? [{ n: i + 1, credit }] : []
  })

  return (
    <div className="page">
      <div className={`gallery-wrap${place.photos.length || wiki ? '' : ' gallery-wrap-empty'}`}>
        {place.photos.length > 0 ? (
          <div className="gallery">
            {place.photos.map((src, i) => (
              <img key={i} src={src} alt={`Foto ${i + 1} de ${place.name}`} />
            ))}
          </div>
        ) : wiki ? (
          <div className="gallery">
            <img src={wikiPhotoUrl(wiki, 960)} alt={`Foto de ${wiki.title}`} onError={onWikiPhotoError(wiki, 960)} />
            <span className="wiki-tag">Foto do lugar · Wikipédia</span>
          </div>
        ) : (
          <div className="gallery-empty">
            <Logo size={40} />
            <p>Este local ainda não tem fotos</p>
          </div>
        )}
        <button className="round-btn back" aria-label="Voltar" onClick={onBack}>
          <Icon name="back" />
        </button>
        {place.photos.length > 1 && <span className="photo-count">{place.photos.length} fotos</span>}
      </div>

      {wiki && (
        <p className="wiki-credit">
          Foto de {wiki.title}, o lugar onde o local fica. Pode não mostrar os aparelhos.{' '}
          <a href={wikiPhotoPage(wiki)} target="_blank" rel="noreferrer">
            {wikiCredit?.author ? `Foto de ${wikiCredit.author}` : 'Autor e licença'} no Wikimedia Commons
          </a>
          {wikiCredit?.license && (
            <>
              , licença{' '}
              {wikiCredit.licenseUrl ? (
                <a href={wikiCredit.licenseUrl} target="_blank" rel="noreferrer">
                  {wikiCredit.license}
                </a>
              ) : (
                wikiCredit.license
              )}
            </>
          )}
          . Envie uma foto sua para substituir.
        </p>
      )}

      {credited.length > 0 && (
        <p className="wiki-credit">
          {credited.map(({ n, credit }) => (
            <span key={n}>
              {place.photos.length > 1 ? `Foto ${n}: ` : 'Foto: '}
              <a href={credit.source} target="_blank" rel="noreferrer">
                {credit.author || 'autor'} no Wikimedia Commons
              </a>
              {credit.license && (
                <>
                  , licença{' '}
                  {credit.licenseUrl ? (
                    <a href={credit.licenseUrl} target="_blank" rel="noreferrer">
                      {credit.license}
                    </a>
                  ) : (
                    credit.license
                  )}
                </>
              )}
              .{' '}
            </span>
          ))}
        </p>
      )}

      <div className="page-body">
        <header className="stack-8">
          {place.status === 'pending' && (
            <p className="notice">
              <Icon name="alert" size={18} />
              <span>Aguardando aprovação. Por enquanto só você vê este local; ele entra no mapa de todos depois da conferência.</span>
            </p>
          )}
          <div className="row-8">
            {placeTypes(place).map((t) => (
              <span key={t} className={`badge${isPaid(t) ? ' badge-paid' : ''}`}>
                {typeLabel(t)}
              </span>
            ))}
          </div>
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
          {place.author && <p className="small muted">Adicionado por {place.author}</p>}
        </header>

        <div className="stack-8">
          <a className="btn btn-dark big" href={directionsUrl(place)} target="_blank" rel="noreferrer">
            <Icon name="route" size={18} /> Como chegar
          </a>
          <button className="btn btn-line" onClick={confirm}>
            <Icon name="check" size={18} /> Confirmar que ainda existe
          </button>
        </div>

        {localOnly && (
          <section className="card">
            <h2>Este local está só neste aparelho</h2>
            <p className="small muted">
              Ele foi cadastrado antes de o app ter contas. Envie para o mapa de todo mundo
              {rules.requirePhoto && place.photos.length === 0 ? ' (antes, adicione uma foto abaixo)' : ''}.
            </p>
            <button className="btn btn-primary" onClick={share} disabled={sending}>
              {sending ? 'Enviando…' : 'Enviar para todos'}
            </button>
          </section>
        )}

        <section className="card">
          <h2>Fotos</h2>
          <p className="small muted">
            {place.photos.length ? 'Tem uma foto mais recente? Adicione aqui.' : 'Seja a primeira pessoa a mostrar como é o local.'}
          </p>
          <div className="grid-2">
            <button className="btn btn-soft" onClick={withAccount(photoInputs.openCamera)} disabled={sending}>
              <Icon name="camera" size={18} /> Tirar foto
            </button>
            <button className="btn btn-soft" onClick={withAccount(photoInputs.openGallery)} disabled={sending}>
              <Icon name="image" size={18} /> Galeria
            </button>
          </div>
          {photoInputs.inputs}
          {sending && !localOnly && <p className="small muted">Enviando…</p>}
          {!localOnly && !user && <p className="small muted">É preciso entrar na sua conta para enviar fotos.</p>}
          {!localOnly && user && needsReview && !place.pendingPhotos && place.status !== 'pending' && (
            <p className="small muted">A foto aparece para todos depois de uma conferência rápida.</p>
          )}
          {place.pendingPhotos ? (
            <p className="notice">
              <Icon name="alert" size={18} />
              <span>
                {place.pendingPhotos === 1 ? 'Sua foto aguarda' : `Suas ${place.pendingPhotos} fotos aguardam`} aprovação. Por
                enquanto só você vê.
              </span>
            </p>
          ) : null}
          {removable.length > 0 && (
            <>
              <p className="small muted">Administrador: toque no X para remover uma foto enviada.</p>
              <div className="photo-grid">
                {removable.map((src) => (
                  <div key={src} className="thumb">
                    <img src={src} alt="" />
                    <button type="button" aria-label="Remover foto" onClick={() => removePhoto(src)}>
                      <Icon name="close" size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        {hasPaidType(place) && (
          <section className="card">
            <h2>Valores</h2>
            {place.priceDay != null || place.priceMonth != null ? (
              <>
                <dl className="prices">
                  {place.priceDay != null && (
                    <div>
                      <dt>Diária</dt>
                      <dd>{formatPrice(place.priceDay)}</dd>
                    </div>
                  )}
                  {place.priceMonth != null && (
                    <div>
                      <dt>Mensalidade</dt>
                      <dd>{formatPrice(place.priceMonth)}</dd>
                    </div>
                  )}
                </dl>
                <p className="small muted">
                  Informados por quem cadastrou, {timeAgo(place.createdAt)}. Podem ter mudado: confirme com a academia.
                </p>
              </>
            ) : (
              <p className="muted">Academia paga. Os valores não foram informados; consulte a academia.</p>
            )}
          </section>
        )}

        <section className="card">
          <h2>Qualidade</h2>
          {place.quality ? (
            <QualitySummary quality={place.quality} items={qualityItems} />
          ) : (
            <p className="muted">Ninguém avaliou este local ainda. Como estão os equipamentos e a conservação?</p>
          )}
          {localOnly ? (
            <p className="small muted">Envie o local para todos para ele poder ser avaliado.</p>
          ) : rating ? (
            <>
              <QualityInput value={rating} onChange={setRating} items={qualityItems} has={place.features} />
              <div className="grid-2">
                <button className="btn btn-line" onClick={() => setRating(null)} disabled={savingRating}>
                  Cancelar
                </button>
                <button
                  className="btn btn-dark"
                  onClick={saveRating}
                  disabled={savingRating || (!myRating && Object.keys(rating).length === 0)}
                >
                  {savingRating ? 'Salvando…' : Object.keys(rating).length === 0 && myRating ? 'Retirar avaliação' : 'Salvar avaliação'}
                </button>
              </div>
            </>
          ) : (
            <button className="btn btn-soft" onClick={openRating}>
              {myRating ? 'Mudar minha avaliação' : 'Avaliar este local'}
            </button>
          )}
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
            <p className="muted">Nada informado sobre iluminação, água, cobertura, banheiros ou espaço para correr.</p>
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

        {canRemove && (
          <button className="link-danger" onClick={remove}>
            Excluir este local
          </button>
        )}
      </div>
    </div>
  )
}
