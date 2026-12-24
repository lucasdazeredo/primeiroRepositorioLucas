// Foto do lugar onde o local fica (praça, parque ou praia), a mesma imagem que a Wikipédia
// usa para ele. As imagens ficam no Wikimedia Commons e têm licença livre; o autor e a
// licença de cada uma são consultados no próprio Commons e exibidos junto da foto.
// Quais locais têm foto é decidido por scripts/atualizar-fotos.mjs.
import type { WikiPhoto } from './types'

const underscored = (file: string) => encodeURIComponent(file.replaceAll(' ', '_'))

// Endereço direto da miniatura. Só as larguras padrão do Wikimedia são aceitas.
export function wikiPhotoUrl(photo: WikiPhoto, width: 330 | 960) {
  const name = underscored(photo.file)
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${photo.dir[0]}/${photo.dir}/${name}/${width}px-${name}`
}

// Alternativa quando a miniatura direta não existe (imagem menor que a largura pedida).
export const wikiPhotoFallbackUrl = (photo: WikiPhoto, width: number) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${underscored(photo.file)}?width=${width}`

// Página da foto no Wikimedia Commons, com autor, licença e descrição.
export const wikiPhotoPage = (photo: WikiPhoto) => `https://commons.wikimedia.org/wiki/File:${underscored(photo.file)}`

// Troca a miniatura direta pela alternativa uma única vez.
export function onWikiPhotoError(photo: WikiPhoto, width: number) {
  return (e: { currentTarget: HTMLImageElement }) => {
    const img = e.currentTarget
    if (img.dataset.fallback) return
    img.dataset.fallback = '1'
    img.src = wikiPhotoFallbackUrl(photo, width)
  }
}

export interface WikiCredit {
  author: string
  license: string
  licenseUrl: string
}

// Texto simples de um trecho de HTML (o Commons devolve o autor com links e formatação).
export const text = (html: string | undefined) =>
  new DOMParser().parseFromString(html ?? '', 'text/html').body.textContent?.replace(/\s+/g, ' ').trim() ?? ''

const credits = new Map<string, Promise<WikiCredit | null>>()

// Autor e licença da foto, como estão registrados no Wikimedia Commons. Devolve null se a
// consulta falhar; nesse caso o app mostra só o link para a página da foto.
export function wikiPhotoCredit(photo: WikiPhoto): Promise<WikiCredit | null> {
  let credit = credits.get(photo.file)
  if (!credit) {
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      origin: '*',
      prop: 'imageinfo',
      iiprop: 'extmetadata',
      iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl',
      titles: `File:${photo.file}`,
    })
    credit = fetch(`https://commons.wikimedia.org/w/api.php?${params}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data) => {
        type Meta = Record<string, { value?: string } | undefined>
        const pages = Object.values((data?.query?.pages ?? {}) as Record<string, { imageinfo?: { extmetadata?: Meta }[] }>)
        const meta = pages[0]?.imageinfo?.[0]?.extmetadata
        if (!meta) return null
        return {
          author: text(meta.Artist?.value).slice(0, 80),
          license: text(meta.LicenseShortName?.value),
          licenseUrl: /^https?:\/\//.test(meta.LicenseUrl?.value ?? '') ? meta.LicenseUrl!.value!.replace(/^http:/, 'https:') : '',
        }
      })
      .catch(() => {
        credits.delete(photo.file) // tenta de novo na próxima vez
        return null
      })
    credits.set(photo.file, credit)
  }
  return credit
}
