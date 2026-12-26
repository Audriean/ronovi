import { ago, api, ask, button, chooseFile, communityIcon, confirmBox, date, field, h, head, menu, number, page, show, toast, verified } from './kit.js'

const id = location.pathname.match(/\/(\d+)/)[1], API = `/api/ronovi/communities/${id}`
let tab = 'wall'
page(async function load() {
  const data = await api(API)
  const act = async (name, body = {}) => { await api(`${API}/${name}`, body); await load() }
  const dots = h('button', { type: 'button', class: 'rx-btn dots', 'aria-label': 'More' }, '•••')
  const own = data.owner?.id === data.me
  const more = menu(dots, [
    ['Copy link', async () => { await navigator.clipboard.writeText(location.href); toast('Link copied') }],
    data.canManage && ['Edit community', () => ask('Edit community', [field('Name', 'name', { maxLength: 50, value: data.name }), field('Description', 'description', { type: 'textarea', maxLength: 1000, rows: 6, value: data.description, required: false })], 'Save', values => act('edit', values))],
    data.canManage && ['Change picture', () => chooseFile('image/png,image/jpeg,image/gif,image/webp', async file => {
      if (file.size > 2097152) return toast('Community pictures can be up to 2 MB.', true)
      try { await api(`${API}/icon`, file); await load() } catch (err) { toast(err.message, true) }
    })],
    data.canManage && ['Post announcement', () => ask('Announcement', [field('Announcement', 'text', { type: 'textarea', maxLength: 500, rows: 4, value: data.announcement?.text ?? '', required: false }, 'Shown at the top of the community. Leave it empty to remove it.')], 'Save', values => act('announce', values))],
    data.joined && !own && ['Leave community', async () => { if (await confirmBox('Leave community', `You can join ${data.name} again whenever you like.`, 'Leave')) await act('leave') }],
  ])

  const post = entry => h('article', { class: 'rx-post' }, h('a', { href: `/users/${entry.author.id}/profile` }, head(entry.author, 'small')),
    h('div', {}, h('header', {}, h('a', { href: `/users/${entry.author.id}/profile` }, entry.author.displayName), entry.author.verified && verified(), h('small', {}, ago(entry.createdAt))), h('p', {}, entry.text)),
    (data.canManage || entry.author.id === data.me) && button('Delete', async () => { if (await confirmBox('Delete post', "This can't be undone.", 'Delete')) await act('delete-post', { id: entry.id }) }, 'quiet'))
  const longer = (list, more, next) => {
    const control = button('Show more', async () => { const { nodes, more } = await next(); list.append(...nodes); control.hidden = !more })
    control.hidden = !more
    return control
  }
  function wall() {
    let last = data.posts.at(-1)?.id
    const list = h('div', {}, data.posts.length ? data.posts.map(post) : h('p', { class: 'rx-empty' }, 'No posts yet.'))
    const write = data.joined && h('form', { class: 'rx-write', onsubmit: async event => {
      event.preventDefault()
      const send = event.submitter
      send.disabled = true
      try { await act('post', { text: event.target.elements.text.value }) } catch (err) { toast(err.message, true); send.disabled = false }
    } }, h('textarea', { class: 'rx-input', name: 'text', maxLength: 500, rows: 2, required: true, placeholder: 'Write something…', 'aria-label': 'Write a post' }), h('button', { class: 'rx-btn primary' }, 'Post'))
    return [write, list, longer(list, data.more, async () => { const next = await api(`${API}/posts?before=${last}`); last = next.posts.at(-1)?.id; return { nodes: next.posts.map(post), more: next.more } })]
  }
  function members() {
    const list = h('div', { class: 'rx-friends' })
    let skip = 0
    const next = async () => {
      const found = await api(`${API}/members?skip=${skip}`)
      skip += found.members.length
      return { more: found.more, nodes: found.members.map(person => h('div', { class: 'rx-friend' }, h('a', { href: `/users/${person.id}/profile` }, head(person, 'medium')), h('div', {}, h('a', { href: `/users/${person.id}/profile` }, h('strong', {}, person.displayName, person.verified && verified()), h('small', {}, `@${person.username}`), h('small', {}, person.role)),
        data.canManage && person.role !== 'Owner' && person.id !== data.me && button('Remove', async () => { if (await confirmBox('Remove member', `${person.displayName} can join again later.`, 'Remove')) await act('remove', { id: person.id }) }, 'quiet')))) }
    }
    const control = longer(list, true, next)
    control.click()
    return [list, control]
  }
  const body = h('div', { class: 'rx-stack' }), tabs = h('nav', { class: 'rx-tabs' })
  const draw = () => {
    tabs.replaceChildren(...[['wall', 'Wall'], ['members', 'Members']].map(([name, label]) => h('button', { type: 'button', 'aria-current': name === tab ? 'page' : null, onclick: () => { tab = name; draw() } }, label)))
    body.replaceChildren(...(tab === 'wall' ? wall() : members()).filter(Boolean))
  }
  draw()
  show(
    h('header', { class: 'rx-community-header' }, h('span', { class: 'rx-icon big' }, communityIcon(data)),
      h('div', { class: 'rx-names' }, h('h1', {}, data.name, data.verified && verified()), h('p', {}, 'By ', data.owner ? h('a', { href: `/users/${data.owner.id}/profile` }, data.owner.displayName) : 'Rovix'), h('p', {}, `${number(data.members)} member${data.members === 1 ? '' : 's'}`)),
      h('div', { class: 'rx-actions' }, !data.joined && button('Join community', () => act('join'), 'primary'), more)),
    data.announcement && h('section', { class: 'rx-panel' }, h('h2', {}, 'Announcement'), h('p', { class: 'rx-text' }, data.announcement.text), h('small', {}, ago(data.announcement.at))),
    h('section', { class: 'rx-panel' }, h('h2', {}, 'About'), h('p', { class: 'rx-text' }, data.description || 'No description yet.'), h('small', {}, `Created ${date(data.createdAt)}`)),
    tabs, body)
})
