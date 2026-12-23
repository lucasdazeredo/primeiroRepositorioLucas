import { useMemo } from 'react'
import capa from '../assets/capa.webp'
import capaPequena from '../assets/capa-960.webp'
import { cityLabel, featureLabel, NO_CITY, type Place } from '../types'
import { onWikiPhotoError, wikiPhotoUrl } from '../wikiPhoto'
import { Icon, Logo } from './Icons'
import { InfoLinks } from './InfoPages'
import { InstallButton, InstallSection } from './Install'

interface Props {
  total: number
  /** Cidades com locais e a contagem de cada uma. */
  cities: [name: string, count: number][]
  /** Até três locais com foto, para mostrar o que o mapa tem. */
  featured: Place[]
  onPickCity(city: string): void
}

const nf = new Intl.NumberFormat('pt-BR')

const PROBLEMS: { title: string; text: string }[] = [
  {
    title: 'A praça existe, a barra não',
    text: 'Muita academia ao ar livre só tem aparelho de alongamento. Você só descobre que falta a barra fixa quando chega lá.',
  },
  {
    title: 'Barra baixa, bamba ou enferrujada',
    text: 'Altura que não deixa esticar o corpo, estrutura solta, piso ruim. Um lugar minimamente adequado é mais raro do que parece.',
  },
  {
    title: 'Ninguém sabe indicar',
    text: 'Os mapas comuns mostram a praça, não o equipamento. A dica acaba vindo de um grupo de mensagens ou de andar pelo bairro procurando.',
  },
]

const STEPS: { title: string; text: string }[] = [
  {
    title: 'Escolha a cidade e o bairro',
    text: 'Veja no mapa ou na lista os locais da sua região. Com a localização ligada, os mais próximos aparecem primeiro.',
  },
  {
    title: 'Saiba o que tem antes de sair de casa',
    text: 'Barra fixa, paralelas, barras baixas, iluminação à noite, bebedouro. Com foto ou vista da rua quando houver.',
  },
  {
    title: 'Chegue lá e treine',
    text: 'Um toque em "Como chegar" abre o caminho no aplicativo de mapas do seu celular.',
  },
]

export default function Landing({ total, cities, featured, onPickCity }: Props) {
  const named = useMemo(() => cities.filter(([name]) => name !== NO_CITY), [cities])
  const top = useMemo(() => [...named].sort((a, b) => b[1] - a[1]).slice(0, 10), [named])

  return (
    <div className="lp">
      <header className="lp-top">
        <div className="lp-wrap lp-top-row">
          <a className="lp-brand" href="#/" aria-label="Onde Tem Barra">
            <Logo size={22} />
            <span className="wordmark">onde tem barra</span>
          </a>
          <nav className="lp-nav" aria-label="Principal">
            <a href="#/lista">Cidades</a>
            <a href="#/novo">Adicionar local</a>
            <a href="#/sobre">Sobre</a>
            <a href="#/conta">Entrar</a>
            <a className="btn btn-dark lp-top-cta" href="#/mapa">
              Abrir o mapa
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-wrap">
            <div className="lp-hero-box">
              <div className="lp-hero-text">
                <h1>Achar uma barra boa para treinar não devia ser tão difícil.</h1>
                <p className="lp-lead">
                  Barras, paralelas e praças com equipamento em cidades do Brasil, separadas por cidade e
                  bairro, mostrando o que cada lugar tem de verdade.
                </p>
                <div className="lp-actions">
                  <a className="btn btn-primary big" href="#/mapa">
                    <Icon name="map" size={20} /> Abrir o mapa
                  </a>
                  <InstallButton />
                  {named.length > 0 && (
                    <select
                      className="lp-city"
                      aria-label="Escolha sua cidade"
                      value=""
                      onChange={(e) => e.target.value && onPickCity(e.target.value)}
                    >
                      <option value="">Escolha sua cidade</option>
                      {named.map(([name, n]) => (
                        <option key={name} value={name}>
                          {name} ({n})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
              <div className="lp-hero-photo">
                <img
                  src={capa}
                  srcSet={`${capaPequena} 960w, ${capa} 1600w`}
                  sizes="(max-width: 860px) 100vw, 55vw"
                  alt="Homem fazendo barra fixa em uma praça arborizada"
                  width={1600}
                  height={1067}
                />
              </div>
            </div>
            {total > 0 && named.length > 0 && (
              <dl className="lp-stats">
                <div>
                  <dt>{nf.format(total)}</dt>
                  <dd>{total === 1 ? 'local no mapa' : 'locais no mapa'}</dd>
                </div>
                <div>
                  <dt>{nf.format(named.length)}</dt>
                  <dd>{named.length === 1 ? 'cidade' : 'cidades'}</dd>
                </div>
                <div>
                  <dt>Grátis</dt>
                  <dd>e sem cadastro para consultar</dd>
                </div>
              </dl>
            )}
          </div>
        </section>

        {featured.length === 3 && (
          <section className="lp-section">
            <div className="lp-wrap">
              <div className="lp-head">
                <h2>Alguns lugares que já estão no mapa</h2>
                <a className="lp-more" href="#/mapa">
                  Ver no mapa <Icon name="arrow" size={18} />
                </a>
              </div>
              <ul className="lp-places">
                {featured.map((p) => (
                  <li key={p.id}>
                    <a href={`#/local/${p.id}`}>
                      {p.photos[0] ? (
                        <img src={p.photos[0]} alt="" loading="lazy" />
                      ) : (
                        p.wikiPhoto && (
                          <img
                            src={wikiPhotoUrl(p.wikiPhoto, 960)}
                            alt=""
                            title={`Foto de ${p.wikiPhoto.title} (Wikimedia Commons)`}
                            loading="lazy"
                            onError={onWikiPhotoError(p.wikiPhoto, 960)}
                          />
                        )
                      )}
                      <h3>{p.name}</h3>
                      <p>{p.neighborhood ? `${p.neighborhood} · ${cityLabel(p)}` : cityLabel(p)}</p>
                      {p.features.length > 0 && <p>{p.features.slice(0, 3).map(featureLabel).join(' · ')}</p>}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <section className="lp-section">
          <div className="lp-wrap lp-split">
            <div>
              <h2>Quem treina na rua conhece o problema.</h2>
              <p className="lp-sub">
                Calistenia só precisa do peso do corpo e de uma barra. Nas cidades, o difícil é achar a barra.
              </p>
            </div>
            <ul className="lp-dots">
              {PROBLEMS.map((p) => (
                <li key={p.title}>
                  <div>
                    <h3>{p.title}</h3>
                    <p>{p.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="lp-section">
          <div className="lp-wrap">
            <h2>Como o Onde Tem Barra ajuda</h2>
            <ol className="lp-steps">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <span className="lp-step-n">{i + 1}</span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {top.length > 1 && (
          <section className="lp-band">
            <h2>Comece pela sua cidade</h2>
            <ul className="lp-cities">
              {top.map(([name, n]) => (
                <li key={name}>
                  <button onClick={() => onPickCity(name)}>
                    {name} <b>{nf.format(n)}</b>
                  </button>
                </li>
              ))}
            </ul>
            <a className="lp-more" href="#/lista">
              Ver todas as cidades <Icon name="arrow" size={18} />
            </a>
          </section>
        )}

        <InstallSection />

        <section className="lp-section lp-cta">
          <div className="lp-wrap">
            <h2>Conhece um lugar que não está no mapa?</h2>
            <p className="lp-sub">
              Crie sua conta e adicione com foto, endereço e o que tem lá. Depois de uma conferência rápida,
              o local aparece no mapa para todo mundo.
            </p>
            <a className="btn btn-dark big" href="#/novo">
              <Icon name="plus" size={20} /> Adicionar local
            </a>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-row">
          <span className="lp-brand">
            <Logo size={19} />
            <span className="wordmark">onde tem barra</span>
          </span>
          <InfoLinks />
        </div>
        <div className="lp-wrap">
          <p className="lp-foot-note">
            Mapas e parte dos locais:{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              colaboradores do OpenStreetMap
            </a>
            . Foto da capa: Ketut Subiyanto, no Pexels.
          </p>
        </div>
      </footer>
    </div>
  )
}
