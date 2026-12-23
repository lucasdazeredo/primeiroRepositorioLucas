// Regras do cadastro compartilhado. Mudar aqui muda o comportamento do app inteiro:
// o Worker aplica as regras e o app as recebe em /api/me para ajustar as telas.
export const RULES = {
  // Um local novo só é aceito com pelo menos uma foto.
  requirePhoto: true,
  // Locais e fotos só aparecem para todos depois que um administrador aprova.
  // Com false, tudo é publicado na hora.
  requireApproval: true,
  // Enviar locais e fotos exige o e-mail confirmado. Só vale quando o envio de e-mails
  // está ligado (segredo RESEND_API_KEY); administradores e contas do Google não precisam.
  requireVerifiedEmail: true,
  maxPhotosPerUpload: 6,
  maxPhotoBytes: 900_000,
  // Limites por pessoa, por dia (não valem para administradores).
  placesPerDay: 20,
  photosPerDay: 60,
  // Avaliações de qualidade (novas ou alteradas).
  ratingsPerDay: 60,
}

export type Rules = Pick<typeof RULES, 'requirePhoto' | 'requireApproval' | 'maxPhotosPerUpload'>
