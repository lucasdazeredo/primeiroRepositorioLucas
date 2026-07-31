# primeiroRepositorioLucas
Primeiro contato com o Github - DH

## Conexão com o WordPress (REST API)

Cliente em Node.js para acessar a REST API do site `co.umabrevehistoria.com`.
Não precisa de dependências externas — usa o `fetch` nativo do Node 18+.

### Configuração

As credenciais ficam em variáveis de ambiente, nunca no código:

```bash
cp .env.example .env   # depois preencha WP_USER e WP_APP_PASSWORD
```

A senha é uma **Application Password** do WordPress (Usuários → Perfil →
Senhas de aplicativo), não a senha de login normal.

### Testar a conexão

```bash
WP_USER='seu-usuario' WP_APP_PASSWORD='xxxx xxxx xxxx xxxx xxxx xxxx' \
  node wordpress/conectar.js
```

Saída esperada: dados do site, o usuário autenticado, a contagem de conteúdo e
os últimos posts publicados.

### Usar em outro script

```js
const { WordPressClient } = require('./wordpress/client')

const wp = new WordPressClient() // lê WP_BASE_URL, WP_USER e WP_APP_PASSWORD

// ler
const posts = await wp.get('wp/v2/posts', { per_page: 5, status: 'publish' })
const todosOsPosts = await wp.todos('wp/v2/posts') // percorre todas as páginas

// criar (rascunho)
const novo = await wp.post('wp/v2/posts', {
    title: 'Título do post',
    content: '<p>Conteúdo</p>',
    status: 'draft',
})

// atualizar / apagar
await wp.put(`wp/v2/posts/${novo.id}`, { status: 'publish' })
await wp.delete(`wp/v2/posts/${novo.id}`)
```

O método `wp.request()` devolve também os cabeçalhos de paginação:

```js
const { dados, total, totalPaginas } = await wp.request('wp/v2/posts', {
    params: { per_page: 10 },
})
```
