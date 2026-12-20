const GLYPH = (c: string) =>
  `<path d="M2.5 4.5H29.5" stroke="${c}" stroke-width="3.4" stroke-linecap="round" fill="none"/><path d="M6.5 4.5L10 18M25.5 4.5L22 18" stroke="${c}" stroke-width="3" stroke-linecap="round" fill="none"/><path fill-rule="evenodd" fill="${c}" d="M16 12A9.5 9.5 0 0 1 25.5 21.5C25.5 27.2 19.8 32.7 16 37 12.2 32.7 6.5 27.2 6.5 21.5A9.5 9.5 0 0 1 16 12ZM16 17.9A3.6 3.6 0 1 0 16 25.1 3.6 3.6 0 0 0 16 17.9Z"/>`

export const pinSvg = (color: string) =>
  `<svg viewBox="0 0 32 38" width="100%" height="100%" aria-hidden="true"><circle cx="16" cy="21.5" r="4.5" fill="#fff"/>${GLYPH(color)}</svg>`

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
  close: 'M6 6l12 12M18 6L6 18',
  target: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  camera: 'M3 8h4l2-3h6l2 3h4v12H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6',
} as const

export function Icon({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
