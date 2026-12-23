const GLYPH = (c: string) =>
  `<path d="M2.5 4.5H29.5" stroke="${c}" stroke-width="3.4" stroke-linecap="round" fill="none"/><path d="M6.5 4.5L10 18M25.5 4.5L22 18" stroke="${c}" stroke-width="3" stroke-linecap="round" fill="none"/><path fill-rule="evenodd" fill="${c}" d="M16 12A9.5 9.5 0 0 1 25.5 21.5C25.5 27.2 19.8 32.7 16 37 12.2 32.7 6.5 27.2 6.5 21.5A9.5 9.5 0 0 1 16 12ZM16 17.9A3.6 3.6 0 1 0 16 25.1 3.6 3.6 0 0 0 16 17.9Z"/>`

// Marcador do mapa: gota com contorno branco e uma barra fixa desenhada dentro.
export const pinSvg = (fill: string, glyph: string) =>
  `<svg viewBox="0 0 32 40" width="100%" height="100%" aria-hidden="true"><path d="M16 1.5C8.5 1.5 2.5 7.4 2.5 14.8 2.5 24.6 16 38.5 16 38.5S29.5 24.6 29.5 14.8C29.5 7.4 23.5 1.5 16 1.5Z" fill="${fill}" stroke="#fff" stroke-width="2"/><path d="M9 10.5H23M11.8 10.5V20M20.2 10.5V20" fill="none" stroke="${glyph}" stroke-width="2.5" stroke-linecap="round"/></svg>`

export const PIN_COLORS: Record<'normal' | 'selected' | 'unconfirmed', [fill: string, glyph: string]> = {
  normal: ['#0F3D2E', '#2BD67B'],
  selected: ['#2BD67B', '#0F3D2E'],
  unconfirmed: ['#6B7F75', '#FFFFFF'],
}

export function Pin({ size = 36 }: { size?: number }) {
  return (
    <span
      style={{ display: 'block', width: size, height: Math.round(size * 1.25) }}
      dangerouslySetInnerHTML={{ __html: pinSvg(...PIN_COLORS.normal) }}
    />
  )
}

export function Logo({ size = 28, color = '#0F3D2E' }: { size?: number; color?: string }) {
  return (
    <svg
      width={size}
      height={Math.round(size * 1.1875)}
      viewBox="0 0 32 38"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: GLYPH(color) }}
    />
  )
}

const PATHS = {
  map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2zM10 21h4',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  chevron: 'M9 5l7 7-7 7',
  close: 'M6 6l12 12M18 6L6 18',
  target: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  camera: 'M3 8h4l2-3h6l2 3h4v12H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6',
  pin: 'M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  route: 'M21 3 3 10.5l7.5 3L13.5 21 21 3z',
  alert: 'M12 4 2.5 20h19L12 4zM12 10v4.5M12 17.5h.01',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
