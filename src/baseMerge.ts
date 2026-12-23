// Como a lista que vem com o app convive com os locais que já estão no aparelho.
// Este arquivo não depende do navegador nem do armazenamento, para poder ser testado sozinho.
import { osmIdsOf } from './baseList'
import { isGenericName } from './placeName'
import type { Place } from './types'

const NAME_RANK = { osm: 3, area: 2, street: 1, generic: 0 }
const rank = (p: Place) => (p.nameFrom ? NAME_RANK[p.nameFrom] : 0)

// Um local importado que já estava no aparelho continua sendo o do aparelho, com as fotos,
// confirmações e relatos dele. Da lista ele só recebe o que ainda falta: cidade e bairro,
// o nome, quando o da lista diz melhor onde o local fica, e a foto do lugar. Devolve o mesmo objeto quando
// não há nada a completar.
export function completeFromBase(mine: Place, base: Place): Place {
  if (mine.source !== 'osm') return mine
  let next = mine
  if (!mine.city && base.city)
    next = { ...next, city: base.city, neighborhood: base.neighborhood, state: base.state }
  if (mine.address == null && base.address != null) next = { ...next, address: base.address }
  const unchecked = mine.nameFrom == null && isGenericName(mine.name)
  if (unchecked || (mine.nameFrom != null && rank(base) > rank(mine)))
    next = { ...next, name: base.name, nameFrom: base.nameFrom }
  if (base.wikiPhoto && mine.wikiPhoto?.file !== base.wikiPhoto.file) next = { ...next, wikiPhoto: base.wikiPhoto }
  return next
}

// Junta os locais do aparelho com a lista, sem repetir: fica de fora da lista quem já está
// no aparelho (pelo código do OpenStreetMap, dele ou de um item que é o mesmo lugar) e
// também quem a pessoa excluiu.
export function mergePlaces(mine: Place[], base: Place[], hidden: ReadonlySet<string>): Place[] {
  if (!base.length) return mine
  const taken = new Set<string>()
  for (const p of mine) if (p.osmId) taken.add(p.osmId)
  return [...mine, ...base.filter((p) => !hidden.has(p.osmId!) && !osmIdsOf(p).some((id) => taken.has(id)))]
}
