import { useRef } from 'react'

// No Android, um campo de arquivo com "multiple" abre só a galeria.
// Por isso há dois campos: um que abre a câmera e outro que abre a galeria.
export function usePhotoInputs(onFiles: (files: FileList | null) => void) {
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    onFiles(e.target.files)
    e.target.value = ''
  }
  const inputs = (
    <>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={handle} data-photo="camera" />
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={handle} data-photo="gallery" />
    </>
  )
  return {
    inputs,
    openCamera: () => camera.current?.click(),
    openGallery: () => gallery.current?.click(),
  }
}
