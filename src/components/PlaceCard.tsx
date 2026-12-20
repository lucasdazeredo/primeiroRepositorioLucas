import { distanceKm, formatDistance, timeAgo, type LatLng } from '../geo'
import { cityLabel, featureLabel, typeLabel, type Place } from '../types'

export function statusText(p: Place) {
  if (p.confirmedAt) return `confirmado ${timeAgo(p.confirmedAt)}`
  if (p.source === 'osm') return 'do OpenStreetMap, ainda não confirmado'
  return `adicionado ${timeAgo(p.createdAt)}`
}

export default function PlaceCard({ place, userPos }: { place: Place; userPos: LatLng | null }) {
  return (
    <>
      <div className="card-head">
        <div className="card-title">
          <h2>{place.name}</h2>
          <p className="muted">
            {place.city && (
              <>
                {place.neighborhood && <>{place.neighborhood}, </>}
                {cityLabel(place)} ·{' '}
              </>
            )}
            {typeLabel(place.type)} · {statusText(place)}
          </p>
        </div>
        {userPos && <span className="dist">{formatDistance(distanceKm(userPos, place))}</span>}
      </div>
      {place.features.length > 0 && (
        <div className="tags">
          {place.features.map((f) => (
            <span key={f} className="tag">
              {featureLabel(f)}
            </span>
          ))}
        </div>
      )}
    </>
  )
}
