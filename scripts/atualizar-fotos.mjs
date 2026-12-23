// Escolhe a foto de cada local e monta src/data/locais-brasil.json, a lista que vem com o app.
//
// Uso (Node 22.18 ou mais recente):
//   node scripts/atualizar-fotos.mjs           só os locais que têm foto (o padrão)
//   node scripts/atualizar-fotos.mjs --todos   todos os locais, com foto onde houver
//
// Parte da lista completa, scripts/dados/locais-todos.json (feita por atualizar-locais.mjs),
// e procura a foto da praça, do parque ou da praia onde o local fica no Wikidata, que é de
// onde a Wikipédia tira a imagem principal dos artigos. As imagens ficam no Wikimedia Commons.
//
// Uma foto só entra quando há certeza de que é do mesmo lugar:
//   a) a praça ou parque que deu nome ao local está ligada, no OpenStreetMap, a um item do
//      Wikidata; ou
//   b) existe um item do Wikidata com o mesmo nome do local a até 1,5 km dele.
// Em qualquer caso o item precisa ter o mesmo nome do local ou ser uma praça, parque, praia
// ou área verde. Itens de cidades, bairros e pessoas ficam de fora. Sem foto certa, o local
// fica sem foto.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fullOsmId } from '../src/baseList.ts'
import { plainName } from '../src/placeName.ts'

const ALL = process.argv.includes('--todos')
const CACHE = process.env.CACHE ?? new URL('./.cache', import.meta.url).pathname
const IN = new URL('./dados/locais-todos.json', import.meta.url).pathname
const OUT = new URL('../src/data/locais-brasil.json', import.meta.url).pathname
const QLEVER = 'https://qlever.dev/api/osm-planet'
const WIKIDATA = 'https://query.wikidata.org/sparql'
const USER_AGENT = 'seed-builder/1.0'
const AREA_METERS = 60
const NAME_METERS = 1500

// Praça, parque, praia, área verde, parque urbano, jardim botânico, jardim e largo.
const PLACE_KINDS = new Set(['Q174782', 'Q22698', 'Q40080', 'Q22652', 'Q22746', 'Q167346', 'Q1107656', 'Q22808403'])
// Pessoa, município, cidade, bairro e afins: o item existe, mas a foto não é do lugar.
const WRONG_KINDS = new Set(['Q5', 'Q3184121', 'Q1549591', 'Q515', 'Q486972', 'Q20683285', 'Q123705', 'Q2983893'])
const PHOTO = /\.(jpe?g|png|webp)$/i

mkdirSync(CACHE, { recursive: true })
async function cached(file, make) {
  const path = `${CACHE}/${file}`
  if (!existsSync(path)) writeFileSync(path, await make())
  return readFileSync(path, 'utf8')
}
async function sparql(url, query) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { Accept: 'text/tab-separated-values', 'Content-Type': 'application/sparql-query', 'User-Agent': USER_AGENT },
    body: query,
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${new URL(url).host}: HTTP ${res.status} ${text.slice(0, 300)}`)
  return text
}
function cell(raw) {
  if (!raw) return ''
  if (raw.startsWith('<')) return raw.slice(1, -1)
  if (!raw.startsWith('"')) return raw
  return raw.slice(1, raw.lastIndexOf('"')).replace(/\\(.)/g, (_, c) => c)
}
const rows = (tsv) => tsv.split('\n').slice(1).filter(Boolean).map((line) => line.split('\t').map(cell))
const qid = (iri) => iri.slice(iri.lastIndexOf('/') + 1)
const fileOf = (iri) => decodeURIComponent(iri.slice(iri.lastIndexOf('/') + 1))

const base = JSON.parse(readFileSync(IN, 'utf8'))
const places = base.places.map((row) => ({
  row,
  ids: [row[0], ...(row[10] ?? [])].map(fullOsmId),
  lat: row[1],
  lng: row[2],
  name: row[3],
  named: row[4] <= 1, // nome próprio ou da praça ou parque (não "tipo – rua")
}))

// a) Praças, parques e afins ligados ao Wikidata, a poucos metros de cada local.
const linkedTsv = await cached('areas-wikidata.tsv', () =>
  sparql(
    QLEVER,
    `PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
PREFIX spatialSearch: <https://qlever.cs.uni-freiburg.de/spatialSearch/>
SELECT DISTINCT ?s ?aname ?wd WHERE {
  { ?s osmkey:leisure "fitness_station" } UNION { ?s osmkey:sport ?sp . FILTER(CONTAINS(?sp,"calisthenics")) }
  ?s geo:hasGeometry/geo:asWKT ?g .
  BIND(geof:centroid(?g) AS ?c)
  BIND(geof:latitude(?c) AS ?lat) BIND(geof:longitude(?c) AS ?lon)
  FILTER(?lat > -33.8 && ?lat < 5.3 && ?lon > -74.0 && ?lon < -34.7)
  SERVICE spatialSearch: {
    _:config spatialSearch:algorithm spatialSearch:libspatialjoin ;
             spatialSearch:joinType spatialSearch:within-dist ;
             spatialSearch:left ?g ; spatialSearch:right ?ag ;
             spatialSearch:maxDistance ${AREA_METERS} ; spatialSearch:payload ?aname , ?wd .
    { ?a osmkey:wikidata ?wd . ?a osmkey:name ?aname . ?a geo:hasGeometry/geo:asWKT ?ag . }
  } }`,
  ),
)
const linked = new Map() // código do OpenStreetMap -> [nome da área, item do Wikidata]
for (const [iri, aname, wd] of rows(linkedTsv)) {
  const id = iri.replace('https://www.openstreetmap.org/', '')
  if (/^Q\d+$/.test(wd)) linked.set(id, [...(linked.get(id) ?? []), [plainName(aname), wd]])
}

// b) Itens do Wikidata no Brasil com coordenada, foto e nome em português.
const ITEM = `OPTIONAL { ?item wdt:P31 ?inst } OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label)="pt") }`
const SELECT = `SELECT ?item ?coord ?img ?label (GROUP_CONCAT(DISTINCT STRAFTER(STR(?inst),"entity/");separator=" ") AS ?kinds)`
const nearTsv = await cached('wikidata-brasil.tsv', () =>
  sparql(WIKIDATA, `${SELECT} WHERE { ?item wdt:P17 wd:Q155; wdt:P625 ?coord; wdt:P18 ?img. ${ITEM} } GROUP BY ?item ?coord ?img ?label`),
)
const items = new Map()
const addItems = (tsv) => {
  for (const [iri, coord, img, label, kinds] of rows(tsv)) {
    const m = /Point\((-?[\d.eE-]+) (-?[\d.eE-]+)\)/.exec(coord)
    if (!img || items.has(qid(iri))) continue
    items.set(qid(iri), { qid: qid(iri), lon: m ? Number(m[1]) : null, lat: m ? Number(m[2]) : null, file: fileOf(img), label, kinds: kinds.split(' ').filter(Boolean) })
  }
}
addItems(nearTsv)
// Itens ligados pelo OpenStreetMap que não vieram na busca acima (sem coordenada ou sem país).
const wanted = new Set()
for (const p of places)
  for (const id of p.ids)
    for (const [aname, wd] of linked.get(id) ?? []) if (aname === plainName(p.name) && !items.has(wd)) wanted.add(wd)
if (wanted.size) {
  const values = [...wanted].sort().map((q) => `wd:${q}`).join(' ')
  addItems(
    await cached('wikidata-ligados.tsv', () =>
      sparql(WIKIDATA, `${SELECT} WHERE { VALUES ?item { ${values} } ?item wdt:P18 ?img. OPTIONAL { ?item wdt:P625 ?coord } ${ITEM} } GROUP BY ?item ?coord ?img ?label`),
    ),
  )
}

const grid = new Map()
const CELL = 0.02 // cerca de 2 km
for (const it of items.values()) {
  if (it.lat == null) continue
  const key = `${Math.round(it.lat / CELL)}:${Math.round(it.lon / CELL)}`
  grid.set(key, [...(grid.get(key) ?? []), it])
}
const meters = (p, it) => Math.hypot((p.lng - it.lon) * 111320 * Math.cos((p.lat * Math.PI) / 180), (p.lat - it.lat) * 111320)

const usable = (it, name) =>
  !!it &&
  PHOTO.test(it.file) &&
  !it.kinds.some((k) => WRONG_KINDS.has(k)) &&
  (plainName(it.label) === name || it.kinds.some((k) => PLACE_KINDS.has(k)))

function photoFor(p) {
  const name = plainName(p.name)
  for (const id of p.ids)
    for (const [aname, wd] of linked.get(id) ?? []) if (aname === name && usable(items.get(wd), name)) return items.get(wd)
  if (!p.named) return null
  let best = null
  const i0 = Math.round(p.lat / CELL)
  const j0 = Math.round(p.lng / CELL)
  for (let i = i0 - 1; i <= i0 + 1; i++)
    for (let j = j0 - 1; j <= j0 + 1; j++)
      for (const it of grid.get(`${i}:${j}`) ?? []) {
        const d = meters(p, it)
        if (d <= NAME_METERS && plainName(it.label) === name && usable(it, name) && (!best || d < best.d)) best = { d, it }
      }
  return best?.it ?? null
}

// A pasta da imagem no Wikimedia Commons vem do MD5 do nome do arquivo.
const hash = (file) => createHash('md5').update(file.replaceAll(' ', '_')).digest('hex').slice(0, 2)

const photos = []
const photoIdx = new Map()
const photoOf = {}
const kept = []
for (const p of places) {
  const it = photoFor(p)
  if (it) {
    if (!photoIdx.has(it.qid)) photoIdx.set(it.qid, photos.push([it.file, hash(it.file), it.label || p.name, it.qid]) - 1)
    photoOf[p.row[0]] = photoIdx.get(it.qid)
  }
  if (it || ALL) kept.push(p.row)
}

// Refaz as tabelas de cidades e bairros só com o que sobrou.
const cities = []
const hoods = []
const reindex = (from, to, map) => (i) => {
  if (i < 0) return -1
  if (!map.has(i)) map.set(i, to.push(from[i]) - 1)
  return map.get(i)
}
const city = reindex(base.cities, cities, new Map())
const hood = reindex(base.hoods, hoods, new Map())
const outPlaces = kept.map((row) => {
  const next = [...row]
  next[7] = city(row[7])
  next[8] = hood(row[8])
  return next
})
writeFileSync(OUT, JSON.stringify({ generatedAt: base.generatedAt, cities, hoods, places: outPlaces, photos, photoOf }) + '\n')
console.log(
  `${Object.keys(photoOf).length} de ${places.length} locais têm foto (${photos.length} fotos diferentes). ` +
    `A lista do app ficou com ${outPlaces.length} locais em ${cities.length} cidades.`,
)
