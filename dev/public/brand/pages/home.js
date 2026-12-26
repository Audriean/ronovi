import { api, h, head, page, show } from './kit.js'

// Games don't exist on Rovix yet, so these rows hold their place.
const COLORS = ['#7a1f24', '#1f4d3a', '#24406b', '#7a5a1c', '#51306b']
const games = (title, count, offset) => h('section', {}, h('div', { class: 'ronovi-home-heading' }, h('h2', {}, title)),
  h('div', { class: 'ronovi-home-games' }, Array.from({ length: count }, (_, i) => h('div', { class: 'ronovi-home-game' }, h('div', { class: 'ronovi-home-art', style: `background-color:${COLORS[(i + offset) % COLORS.length]}` }), h('strong', {}, 'Coming soon'), h('small', {}, '👍 --   👤 0')))))

page(async () => {
  const [me, friends] = await Promise.all([api(`/api/ronovi/profile/${window.rovix.id}`), api('/api/ronovi/friends')])
  show(h('div', { class: 'ronovi-home' },
    h('div', { class: 'ronovi-home-hello' }, h('a', { href: '/users/profile', 'aria-label': 'Your profile' }, head({ head: me.picture.head, frame: me.frame }, 'big')), h('h1', {}, `Hello, ${me.displayName}`)),
    h('section', {}, h('div', { class: 'ronovi-home-heading' }, h('h2', {}, `Friends (${friends.counts.friends})`), h('a', { href: '/users/friends' }, 'See All →')),
      h('div', { class: 'ronovi-home-people' },
        h('a', { class: 'rx-person', href: '/users/friends' }, h('span', { class: 'rx-head plus' }, '+', friends.requests > 0 && h('b', {}, friends.requests > 99 ? '99+' : friends.requests)), h('span', {}, 'Add Friends')),
        friends.people.slice(0, 12).map(person => h('a', { class: 'rx-person', href: `/users/${person.id}/profile` }, head(person), h('span', {}, person.displayName))))),
    games('Trending', 5, 0), games('Continue', 2, 2)))
})
