// Monta scripts/dados/locais-todos.json: a lista completa de academias ao ar livre e pontos
// de calistenia do Brasil, já com nome, cidade e bairro. Depois dela, rode
// scripts/atualizar-fotos.mjs, que escolhe as fotos e grava a lista que vem com o app.
//
// Uso (Node 22.18 ou mais recente):  node scripts/atualizar-locais.mjs
//
// De onde vêm os dados, todos do OpenStreetMap (licença ODbL):
//   1. os locais e as praças e parques ao redor: serviço público QLever (qlever.dev);
//   2. cidade, bairro e rua de cada local: Nominatim, uma consulta por segundo, que é o
//      limite do serviço. Por isso a primeira execução leva cerca de duas horas.
// As respostas ficam guardadas em scripts/.cache (fora do repositório). Uma execução
// interrompida continua de onde parou; para buscar tudo de novo, apague essa pasta.
//
// As regras de nome, tipo, recursos e endereço são as mesmas do app (arquivos em src/).
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { BASE_FEATURES, encodeBase } from '../src/baseList.ts'
import { parseAddress } from '../src/geo.ts'
import { describeOsm } from '../src/osmTags.ts'
import { areaNameFor, areaRank, contains, fallbackName, isGenericName } from '../src/placeName.ts'
import { typeLabel } from '../src/types.ts'

const CACHE = process.env.CACHE ?? new URL('./.cache', import.meta.url).pathname
const OUT = new URL('./dados/locais-todos.json', import.meta.url).pathname
const QLEVER = 'https://qlever.dev/api/osm-planet'
const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse'
const USER_AGENT = 'seed-builder/1.0'
// Margem em volta de praças e parques. É maior que a do app (40 m, NEAR_METERS) só para
// trazer candidatos; quem decide é areaNameFor, com a regra do app.
const AREA_METERS = 60

mkdirSync(CACHE, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const PREFIXES = `
PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
PREFIX spatialSearch: <https://qlever.cs.uni-freiburg.de/spatialSearch/>`

// O QLever não sabe dizer "dentro do Brasil": a busca usa o retângulo que envolve o país
// e os locais dos países vizinhos saem depois, pelo país que o Nominatim informa.
const GYMS = `
  { ?s osmkey:leisure "fitness_station" } UNION { ?s osmkey:sport ?sp . FILTER(CONTAINS(?sp,"calisthenics")) }
  ?s geo:hasGeometry/geo:asWKT ?g .
  BIND(geof:centroid(?g) AS ?c)
  BIND(geof:latitude(?c) AS ?lat) BIND(geof:longitude(?c) AS ?lon)
  FILTER(?lat > -33.8 && ?lat < 5.3 && ?lon > -74.0 && ?lon < -34.7)`

const AREA_KINDS = `
  { ?a osmkey:leisure ?l . FILTER(?l IN ("park","garden","recreation_ground","sports_centre")) }
  UNION { ?a osmkey:place "square" } UNION { ?a osmkey:highway "pedestrian" }
  UNION { ?a osmkey:landuse "recreation_ground" } UNION { ?a osmkey:natural "beach" }`

async function qlever(query) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(QLEVER, {
      method: 'POST',
      headers: { Accept: 'text/tab-separated-values', 'Content-Type': 'application/sparql-query' },
      body: PREFIXES + query,
    })
    const text = await res.text()
    if (res.ok) return text
    // O serviço dá a cada cliente um tempo de consulta por hora e avisa quanto falta esperar.
    const wait = /retry in (\d+)s/.exec(text)
    if (!wait || attempt >= 6) throw new Error(`QLever: HTTP ${res.status} ${text.slice(0, 300)}`)
    console.log(`QLever pediu para esperar ${wait[1]} s…`)
    await sleep((Number(wait[1]) + 5) * 1000)
  }
}

async function cached(file, make) {
  const path = `${CACHE}/${file}`
  if (!existsSync(path)) writeFileSync(path, await make())
  return readFileSync(path, 'utf8')
}

// Valor de uma célula do TSV do QLever: <endereço>, "texto", "texto"@pt ou "texto"^^<tipo>.
function cell(raw) {
  if (!raw) return ''
  if (raw.startsWith('<')) return raw.slice(1, -1)
  if (!raw.startsWith('"')) return raw
  return raw
    .slice(1, raw.lastIndexOf('"'))
    .replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c))
}
const rows = (tsv) =>
  tsv
    .split('\n')
    .slice(1)
    .filter(Boolean)
    .map((line) => line.split('\t').map(cell))
const osmIdOf = (iri) => iri.replace('https://www.openstreetmap.org/', '')

// Contornos de uma geometria WKT, qualquer que seja o tipo dela.
function wktRings(wkt) {
  const rings = []
  for (const [, list] of wkt.matchAll(/\(([^()]+)\)/g))
    rings.push(
      list.split(',').map((pair) => {
        const [lon, lat] = pair.trim().split(/\s+/).map(Number)
        return { lat, lon }
      }),
    )
  return rings
}

// 1. Locais.
const gymsTsv = await cached('gyms.tsv', () =>
  qlever(`SELECT ?s ?c ?name ?fs ?sport ?lit ?cov WHERE { ${GYMS}
    OPTIONAL { ?s osmkey:name ?name } OPTIONAL { ?s osmkey:fitness_station ?fs }
    OPTIONAL { ?s osmkey:sport ?sport } OPTIONAL { ?s osmkey:lit ?lit } OPTIONAL { ?s osmkey:covered ?cov } }`),
)
const gyms = new Map()
for (const [iri, c, name, fs, sport, lit, cov] of rows(gymsTsv)) {
  const [{ lat, lon }] = wktRings(c)[0]
  const tags = {}
  for (const [k, v] of Object.entries({ name, fitness_station: fs, sport, lit, covered: cov })) if (v) tags[k] = v
  if (!gyms.has(osmIdOf(iri))) gyms.set(osmIdOf(iri), { osmId: osmIdOf(iri), lat, lon, tags })
}
console.log(`${gyms.size} locais no retângulo que envolve o Brasil`)

// 2. Praças, parques e afins com nome, que contêm algum local ou ficam a poucos metros.
const areasTsv = await cached('areas.tsv', () =>
  qlever(`SELECT DISTINCT ?a ?ag WHERE { ${GYMS}
    SERVICE spatialSearch: {
      _:config spatialSearch:algorithm spatialSearch:libspatialjoin ;
               spatialSearch:joinType spatialSearch:within-dist ;
               spatialSearch:left ?g ; spatialSearch:right ?ag ;
               spatialSearch:maxDistance ${AREA_METERS} ; spatialSearch:payload ?a .
      { ${AREA_KINDS} ?a osmkey:name ?aname . ?a geo:hasGeometry/geo:asWKT ?ag . }
    } }`),
)
const areaRows = rows(areasTsv)
const TAGS_FILE = `${CACHE}/areatags.tsv`
if (!existsSync(TAGS_FILE)) {
  let out = ''
  for (let i = 0; i < areaRows.length; i += 500) {
    const iris = areaRows.slice(i, i + 500).map(([iri]) => `<${iri}>`).join(' ')
    const tsv = await qlever(`SELECT ?a ?name ?leisure ?place ?highway ?landuse ?natural WHERE {
      VALUES ?a { ${iris} } ?a osmkey:name ?name .
      OPTIONAL { ?a osmkey:leisure ?leisure } OPTIONAL { ?a osmkey:place ?place }
      OPTIONAL { ?a osmkey:highway ?highway } OPTIONAL { ?a osmkey:landuse ?landuse }
      OPTIONAL { ?a osmkey:natural ?natural } }`)
    out += tsv.split('\n').slice(1).filter(Boolean).join('\n') + '\n'
  }
  writeFileSync(TAGS_FILE, 'header\n' + out)
}
const areaTags = new Map()
for (const [iri, name, leisure, place, highway, landuse, natural] of rows(readFileSync(TAGS_FILE, 'utf8'))) {
  const tags = { name }
  for (const [k, v] of Object.entries({ leisure, place, highway, landuse, natural })) if (v) tags[k] = v
  areaTags.set(iri, tags)
}
// A mesma forma que o app monta em toNamedArea (src/placeName.ts).
const areas = []
for (const [iri, wkt] of areaRows) {
  const tags = areaTags.get(iri)
  const name = tags?.name.trim()
  const rank = tags ? areaRank(tags) : null
  if (!name || rank == null || isGenericName(name)) continue
  const parts = wktRings(wkt)
  const rings = parts.filter((r) => r.length >= 2)
  if (rings.length) {
    const pts = rings.flat()
    const lats = pts.map((p) => p.lat)
    const lons = pts.map((p) => p.lon)
    const box = { s: Math.min(...lats), n: Math.max(...lats), w: Math.min(...lons), e: Math.max(...lons) }
    areas.push({ name, rank, size: (box.n - box.s) * (box.e - box.w), rings, box })
  } else if (parts[0]?.length === 1) {
    const point = parts[0][0]
    areas.push({ name, rank, size: 0, rings: [], point, box: { s: point.lat, n: point.lat, w: point.lon, e: point.lon } })
  }
}
console.log(`${areas.length} praças, parques e afins com nome perto dos locais`)

// 3. Cidade, bairro e rua de cada local.
const REV_FILE = `${CACHE}/rev.tsv`
const readRev = () => {
  const map = new Map()
  if (existsSync(REV_FILE))
    for (const line of readFileSync(REV_FILE, 'utf8').split('\n')) {
      const tab = line.indexOf('\t')
      if (tab > 0) map.set(line.slice(0, tab), JSON.parse(line.slice(tab + 1)))
    }
  return map
}
// Contorno simplificado do Brasil, para não consultar o endereço de quem está claramente
// em um país vizinho. Na dúvida (perto da fronteira), consulta: quem decide é o país que
// o Nominatim informa.
const outline = JSON.parse(
  await cached('brasil.json', async () => {
    const url = 'https://nominatim.openstreetmap.org/lookup?osm_ids=R59470&format=json&polygon_geojson=1&polygon_threshold=0.01'
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } })
    if (!res.ok) throw new Error(`Nominatim: HTTP ${res.status}`)
    return JSON.stringify((await res.json())[0].geojson)
  }),
)
const brazil = {
  rings: (outline.type === 'Polygon' ? [outline.coordinates] : outline.coordinates)
    .flat()
    .map((ring) => ring.map(([lon, lat]) => ({ lat, lon }))),
}
const MARGIN = 0.1 // graus, cerca de 11 km
const maybeInBrazil = (g) =>
  [-MARGIN, 0, MARGIN].some((dLat) =>
    [-MARGIN, 0, MARGIN].some((dLon) => contains(brazil, { lat: g.lat + dLat, lon: g.lon + dLon })),
  )
const candidates = [...gyms.values()].filter(maybeInBrazil)
console.log(`${candidates.length} deles dentro ou perto do Brasil`)

let rev = readRev()
// O serviço às vezes recusa uma consulta; quem ficou sem resposta é tentado de novo.
for (let pass = 0; pass < 4; pass++) {
  rev = readRev()
  const missing = candidates.filter((g) => !rev.has(g.osmId))
  if (!missing.length) break
  console.log(`Consultando o endereço de ${missing.length} locais (um por segundo)…`)
  for (const g of missing) {
    const started = Date.now()
    const params = new URLSearchParams({ lat: g.lat, lon: g.lon, format: 'jsonv2', zoom: '18', 'accept-language': 'pt-BR' })
    try {
      const res = await fetch(`${NOMINATIM}?${params}`, { headers: { 'User-Agent': USER_AGENT } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      appendFileSync(REV_FILE, `${g.osmId}\t${JSON.stringify(await res.json())}\n`)
    } catch (e) {
      console.log(`${g.osmId}: ${e.message}`)
      await sleep(5000)
    }
    await sleep(Math.max(0, 1050 - (Date.now() - started)))
  }
}
rev = readRev()
const stillMissing = candidates.filter((g) => !rev.has(g.osmId))
if (stillMissing.length) {
  console.error(`Faltou o endereço de ${stillMissing.length} locais. Rode de novo para completar.`)
  process.exit(1)
}

// 4. A lista.
const M = 111320
const entries = []
for (const g of candidates) {
  const address = rev.get(g.osmId).address ?? {}
  if (address.country_code !== 'br') continue
  const info = parseAddress(address)
  const { type, features } = describeOsm(g.tags)
  const own = isGenericName(g.tags.name) ? null : g.tags.name.trim()
  let name = own
  let nameFrom = 'osm'
  if (!name) {
    const dLat = 100 / M
    const dLon = 100 / (M * Math.cos((g.lat * Math.PI) / 180))
    const near = areas.filter(
      (a) => a.box.s - dLat <= g.lat && a.box.n + dLat >= g.lat && a.box.w - dLon <= g.lon && a.box.e + dLon >= g.lon,
    )
    name = areaNameFor(g, near)
    nameFrom = 'area'
  }
  if (!name) {
    name = fallbackName(typeLabel(type), info.street, info.neighborhood)
    nameFrom = name === typeLabel(type) ? 'generic' : 'street'
  }
  const street = [info.street, address.house_number].filter(Boolean).join(', ') || null
  entries.push({ osmId: g.osmId, lat: g.lat, lng: g.lon, name, nameFrom, type, features, city: info.city, state: info.state, neighborhood: info.neighborhood, street })
}
// No OpenStreetMap é comum cada aparelho da mesma praça estar mapeado como um item. Itens
// com o mesmo nome, na mesma cidade e a poucos metros um do outro viram um só local: fica o
// código do primeiro, a posição é o meio deles e os recursos se somam.
const SAME_PLACE_METERS = 60
const groupOf = new Map() // osmId -> grupo (lista de itens)
const buckets = new Map()
const bucketKey = (lat, lng) => `${Math.floor(lat * 1000)}:${Math.floor(lng * 1000)}` // ~110 m
for (const e of [...entries].sort((a, b) => a.osmId.localeCompare(b.osmId))) {
  let group = [e]
  const bLat = Math.floor(e.lat * 1000)
  const bLng = Math.floor(e.lng * 1000)
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const o of buckets.get(`${bLat + i}:${bLng + j}`) ?? []) {
        if (o.name !== e.name || o.city !== e.city) continue
        const d = Math.hypot((o.lat - e.lat) * M, (o.lng - e.lng) * M * Math.cos((e.lat * Math.PI) / 180))
        const other = groupOf.get(o.osmId)
        if (d > SAME_PLACE_METERS || other === group) continue
        for (const x of group) groupOf.set(x.osmId, other)
        other.push(...group)
        group = other
      }
  groupOf.set(e.osmId, group)
  const key = bucketKey(e.lat, e.lng)
  buckets.set(key, [...(buckets.get(key) ?? []), e])
}
const merged = [...new Set(groupOf.values())].map((group) => {
  const [first, ...rest] = [...group].sort((a, b) => a.osmId.localeCompare(b.osmId))
  if (!rest.length) return first
  return {
    ...first,
    lat: group.reduce((sum, e) => sum + e.lat, 0) / group.length,
    lng: group.reduce((sum, e) => sum + e.lng, 0) / group.length,
    type: group.some((e) => e.type === 'calistenia') ? 'calistenia' : first.type,
    features: BASE_FEATURES.filter((f) => group.some((e) => e.features.includes(f))),
    alsoOsmIds: rest.map((e) => e.osmId),
  }
})

const file = encodeBase(merged, Date.now())
writeFileSync(OUT, JSON.stringify(file) + '\n')
const count = (from) => merged.filter((e) => e.nameFrom === from).length
console.log(
  `${entries.length} itens do OpenStreetMap no Brasil, que formam ${merged.length} locais em ${file.cities.length} cidades: ` +
    `${count('osm')} com nome próprio, ${count('area')} com o nome da praça ou parque, ` +
    `${count('street')} com tipo e rua, ${count('generic')} só com o tipo.`,
)
