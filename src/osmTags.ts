// Tipo do local e o que ele tem, lidos das etiquetas do OpenStreetMap.
// Este arquivo não depende do navegador nem do armazenamento: é usado pelo app e pelo
// script que monta a lista de locais que vem com ele.
import type { Feature, PlaceType } from './types'

const STATION_FEATURES: Record<string, Feature> = {
  horizontal_bar: 'barra_fixa',
  'horizontal_bar;parallel_bars': 'barra_fixa',
  parallel_bars: 'paralelas',
  rings: 'argolas',
  wall_bars: 'espaldar',
  'sit-up': 'banco_abdominal',
  push_up: 'barras_baixas',
  'push-up': 'barras_baixas',
}

export function describeOsm(tags: Record<string, string>): { type: PlaceType; features: Feature[] } {
  const features = new Set<Feature>()
  for (const part of (tags.fitness_station ?? '').split(';')) {
    const f = STATION_FEATURES[part.trim()]
    if (f) features.add(f)
  }
  if (tags.lit === 'yes') features.add('iluminado')
  if (tags.covered === 'yes') features.add('coberto')
  const type: PlaceType = tags.sport?.includes('calisthenics') ? 'calistenia' : 'academia_ar_livre'
  if (features.size === 0 && type === 'academia_ar_livre') features.add('aparelhos')
  return { type, features: [...features] }
}
