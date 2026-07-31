// Testa a conexão com o WordPress e mostra um resumo do site.
// Uso:  WP_USER=... WP_APP_PASSWORD='...' node wordpress/conectar.js

const { WordPressClient } = require('./client')

async function main() {
    const wp = new WordPressClient()

    const site = await wp.infoDoSite()
    console.log('Site:       ', site.name)
    console.log('Descrição:  ', site.description)
    console.log('URL:        ', site.url)

    const eu = await wp.conectar()
    console.log('\nConectado como:', `${eu.name} (${eu.username})`)
    console.log('E-mail:        ', eu.email)
    console.log('Permissões:    ', eu.roles.join(', '))

    console.log('\nConteúdo:')
    for (const endpoint of ['posts', 'pages', 'categories', 'tags', 'media', 'users', 'comments']) {
        const { total } = await wp.request(`wp/v2/${endpoint}`, { params: { per_page: 1 } })
        console.log(`  ${endpoint.padEnd(12)} ${total ?? 0}`)
    }

    const posts = await wp.get('wp/v2/posts', { per_page: 5, orderby: 'date', order: 'desc' })
    console.log('\nÚltimos posts:')
    for (const post of posts) {
        console.log(`  [${post.date.slice(0, 10)}] ${post.title.rendered}`)
        console.log(`     ${post.link}`)
    }
}

main().catch((erro) => {
    console.error('Erro:', erro.message)
    process.exit(1)
})
