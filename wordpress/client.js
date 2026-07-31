// Cliente simples para a REST API do WordPress.
// As credenciais vêm de variáveis de ambiente (veja .env.example).

const DEFAULT_BASE_URL = 'https://co.umabrevehistoria.com'

class WordPressClient {
    constructor({ baseUrl, user, password } = {}) {
        this.baseUrl = (baseUrl || process.env.WP_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '')
        this.user = user || process.env.WP_USER
        this.password = password || process.env.WP_APP_PASSWORD

        if (!this.user || !this.password) {
            throw new Error('Defina WP_USER e WP_APP_PASSWORD no ambiente (veja .env.example)')
        }
    }

    get authHeader() {
        // A senha de aplicativo do WordPress funciona com os espaços, mas removê-los também é aceito.
        const token = Buffer.from(`${this.user}:${this.password}`).toString('base64')
        return `Basic ${token}`
    }

    // Monta a URL de um endpoint: rota('wp/v2/posts', { per_page: 5 })
    rota(endpoint, params = {}) {
        const url = new URL(`${this.baseUrl}/wp-json/${endpoint.replace(/^\/+/, '')}`)
        for (const [chave, valor] of Object.entries(params)) {
            if (valor !== undefined && valor !== null) url.searchParams.set(chave, valor)
        }
        return url
    }

    async request(endpoint, { method = 'GET', params = {}, body } = {}) {
        const resposta = await fetch(this.rota(endpoint, params), {
            method,
            headers: {
                Authorization: this.authHeader,
                Accept: 'application/json',
                ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
        })

        const texto = await resposta.text()
        let dados = null
        try {
            dados = texto ? JSON.parse(texto) : null
        } catch {
            throw new Error(`Resposta não é JSON (HTTP ${resposta.status}): ${texto.slice(0, 200)}`)
        }

        if (!resposta.ok) {
            const detalhe = dados?.message || resposta.statusText
            throw new Error(`${method} ${endpoint} falhou (HTTP ${resposta.status}): ${detalhe}`)
        }

        return {
            dados,
            total: Number(resposta.headers.get('x-wp-total')) || null,
            totalPaginas: Number(resposta.headers.get('x-wp-totalpages')) || null,
        }
    }

    get(endpoint, params) {
        return this.request(endpoint, { params }).then((r) => r.dados)
    }

    post(endpoint, body, params) {
        return this.request(endpoint, { method: 'POST', body, params }).then((r) => r.dados)
    }

    put(endpoint, body, params) {
        return this.request(endpoint, { method: 'PUT', body, params }).then((r) => r.dados)
    }

    delete(endpoint, params) {
        return this.request(endpoint, { method: 'DELETE', params }).then((r) => r.dados)
    }

    // Confirma que as credenciais funcionam e devolve o usuário autenticado.
    async conectar() {
        return this.get('wp/v2/users/me', { context: 'edit' })
    }

    async infoDoSite() {
        const resposta = await fetch(`${this.baseUrl}/wp-json/`, { headers: { Accept: 'application/json' } })
        if (!resposta.ok) throw new Error(`Não foi possível ler /wp-json/ (HTTP ${resposta.status})`)
        return resposta.json()
    }

    // Percorre todas as páginas de uma coleção (posts, pages, media...).
    async todos(endpoint, params = {}, porPagina = 100) {
        const itens = []
        let pagina = 1
        while (true) {
            const { dados, totalPaginas } = await this.request(endpoint, {
                params: { ...params, per_page: porPagina, page: pagina },
            })
            itens.push(...dados)
            if (!totalPaginas || pagina >= totalPaginas) break
            pagina += 1
        }
        return itens
    }
}

module.exports = { WordPressClient }
