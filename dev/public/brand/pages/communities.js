import { api, communityIcon, h, link, number, page, show, verified } from './kit.js'

const card = community => h('a', { class: 'rx-community', href: `/communities/${community.id}` }, h('span', { class: 'rx-icon' }, communityIcon(community)),
  h('div', {}, h('strong', {}, community.name, community.verified && verified()), h('small', {}, `${number(community.members)} member${community.members === 1 ? '' : 's'}${community.role ? ` · ${community.role}` : ''}`), h('p', {}, community.description)))
const grid = list => h('div', { class: 'rx-communities' }, list.map(card))

page(async () => {
  const data = await api('/api/ronovi/communities')
  const mine = new Set(data.mine.map(community => community.id)), results = h('div', {})
  const draw = (found, query) => {
    const others = query ? found : found.filter(community => !mine.has(community.id))
    results.replaceChildren(...[h('h2', {}, query ? 'Results' : 'Discover'), others.length ? grid(others) : h('p', { class: 'rx-empty' }, query ? 'No communities match that.' : 'No other communities yet. Create the first one!')])
  }
  draw(data.found, '')
  let timer
  const search = h('input', { class: 'rx-input wide', type: 'search', maxLength: 50, placeholder: 'Search communities', 'aria-label': 'Search communities', oninput: () => {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      const query = search.value.trim(), found = await api('/api/ronovi/communities?q=' + encodeURIComponent(query)).catch(() => null)
      if (found && query === search.value.trim()) draw(found.found, query)
    }, 250)
  } })
  show(h('div', { class: 'rx-title' }, h('h1', {}, 'Communities'), link('Create community', '/communities/create', 'primary')), search,
    h('h2', {}, 'My communities'), data.mine.length ? grid(data.mine) : h('p', { class: 'rx-empty' }, "You haven't joined any communities."), results)
})
