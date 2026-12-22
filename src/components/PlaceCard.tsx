import { distanceKm, formatDistance, timeAgo, type LatLng } from '../geo'
import { cityLabel, featureLabel, typeLabel, type Place } from '../types'
import { Icon } from './Icons'

export function statusText(p: Place) {
  if (p.confirmedAt) return `Confirmado ${timeAgo(p.confirmedAt)}`
  if (p.source === 'osm') return 'Ainda não confirmado'
  return `Adicionado ${timeAgo(p.createdAt)}`
}

export function Status({ place }: { place: Place }) {
  return (
    <span className={`status ${place.confirmedAt ? 'status-ok' : 'status-wait'}`}>
      <i aria-hidden="true" />
      {statusText(place)}
    </span>
  )
}

export function whereText(p: Place) {
  if (!p.city) return ''
  return p.neighborhood ? `${p.neighborhood} · ${cityLabel(p)}` : cityLabel(p)
}

const MAX_TAGS = 4

export default function PlaceCard({ place, userPos }: { place: Place; userPos: LatLng | null }) {
  const where = whereText(place)
  const tags = place.features.slice(0, MAX_TAGS)
  const more = place.features.length - tags.length
  return (
    <>
      <div className="card-head">
        <div className="card-title">
          <h2>{place.name}</h2>
          {where && (
            <p className="card-where">
              <Icon name="pin" size={14} />
              <span>{where}</span>
            </p>
          )}
        </div>
        {userPos && <span className="dist">{formatDistance(distanceKm(userPos, place))}</span>}
      </div>
      <p className="card-meta">
        <span>{typeLabel(place.type)}</span>
        <Status place={place} />
      </p>
      {tags.length > 0 && (
        <div className="tags">
          {tags.map((f) => (
            <span key={f} className="tag">
              {featureLabel(f)}
            </span>
          ))}
          {more > 0 && <span className="tag tag-more">+{more}</span>}
        </div>
      )}
    </>
  )
}
