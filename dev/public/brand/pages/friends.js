import { api, button, h, head, link, page, root, show, verified } from './kit.js'
import { skeleton } from './skeleton.js'

const id = location.pathname.match(/\/users\/(\d+)\//)?.[1] ?? window.rovix.id
const own = Number(id) === window.rovix.id
const TABS = [['friends', 'Friends'], ['followings', 'Following'], ['followers', 'Followers'], ...own ? [['requests', 'Requests']] : []]
const EMPTY = { friends: 'No friends yet.', followings: 'Not following anyone yet.', followers: 'No followers yet.', requests: 'No friend requests.' }
const friend = (person, action) => api(`/_h/friends/v1/users/${person.id}/${action}`, {})
let latest = 0

const load = () => page(async () => {
  const turn = ++latest
  const wanted = location.hash.replace(/^#(!\/)?/, '').replace('friend-requests', 'requests').replace('following', 'followings').replace('followingss', 'followings')
  const [kind, title] = TABS.find(([name]) => name === wanted) ?? TABS[0]
  root.innerHTML = skeleton('friends')
  const data = await api(`/api/ronovi/friends?id=${id}&list=${kind}`)
  if (turn !== latest) return
  const card = person => h('div', { class: 'rx-friend' }, h('a', { href: `/users/${person.id}/profile` }, head(person, 'medium')),
    h('div', {}, h('a', { href: `/users/${person.id}/profile` }, h('strong', {}, person.displayName, person.verified && verified()), h('small', {}, `@${person.username}`), h('small', {}, person.online ? 'Online' : 'Offline')),
      kind === 'requests' && h('div', { class: 'rx-buttons' }, button('Accept', async () => { await friend(person, 'accept-friend-request'); await load() }, 'primary'), button('Ignore', async () => { await friend(person, 'decline-friend-request'); await load() }))))
  const list = h('div', { class: 'rx-friends' }), heading = h('h2', {})
  const draw = query => {
    const people = data.people.filter(person => `${person.displayName} ${person.username}`.toLowerCase().includes(query.toLowerCase()))
    heading.textContent = `${title} (${people.length})`
    list.replaceChildren(...people.length ? people.map(card) : [h('p', { class: 'rx-empty' }, query ? 'Nobody matches that.' : EMPTY[kind])])
  }
  draw('')
  show(
    h('div', { class: 'rx-title' }, h('h1', {}, data.own ? 'My Friends' : `${data.name}'s Friends`), data.own && link('Find people', '/search/users', 'primary')),
    h('nav', { class: 'rx-tabs' }, TABS.map(([name, label]) => h('a', { href: `#${name}`, 'aria-current': name === kind ? 'page' : null }, label, name === 'requests' && data.requests > 0 && h('b', {}, data.requests)))),
    h('div', { class: 'rx-title' }, heading, h('input', { class: 'rx-input', type: 'search', placeholder: `Search ${title}`, 'aria-label': `Search ${title}`, oninput: event => draw(event.target.value.trim()) })), list)
})
addEventListener('hashchange', load)
load()
