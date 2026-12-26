import { api, ask, background, button, communityCard, date, field, h, head, itemCard, link, menu, number, page, plateMedia, row, section, show, toast, verified, viewer } from './kit.js'
import { playEffect } from './effects.js'
import { skeleton } from './skeleton.js'

const id = location.pathname.match(/\/users\/(\d+)\//)?.[1]
const friend = action => api(`/_h/friends/v1/users/${id}/${action}`, {})

let effect = null
// The effect covers the whole page. It keeps playing when the profile reloads after a change.
function playOver(next) {
  if (effect?.id === next?.id) return
  effect?.stop()
  effect?.box.remove()
  effect = null
  if (!next) return
  const box = h('div', { class: 'rx-page-effect' })
  document.getElementById('container-main').append(box)
  effect = { id: next.id, box, stop: playEffect(next, box) }
}

page(async function load() {
  const user = await api(`/api/ronovi/profile/${id}`)
  const avatar = viewer(user.id)
  avatar.set(user.picture.url, user.picture.waiting)
  // A look that's still being drawn appears here by itself.
  if (user.own && user.picture.waiting) api('/api/ronovi/avatar/picture').then(found => avatar.set(found.picture.url), () => {})
  const again = action => async () => { await action(); await load() }

  const bubble = (user.own || user.status) && h(user.own ? 'button' : 'span', { class: 'rx-status', ...user.own && { type: 'button', title: 'Change your status', onclick: () => ask('Your status', [field('Status', 'status', { maxLength: 60, value: user.status, required: false }, 'Leave it empty to remove it.')], 'Save', reload(values => api('/api/ronovi/profile/status', values))) } }, user.status || '…')
  function reload(action) { return async values => { await action(values); await load() } }

  const dots = h('button', { type: 'button', class: 'rx-btn dots', 'aria-label': 'More' }, '•••')
  const copy = ['Copy profile link', async () => { await navigator.clipboard.writeText(location.href); toast('Link copied') }]
  const more = menu(dots, user.own ? [copy, ['Settings', () => { location.href = '/my/account' }]] : [
    copy, [user.following ? 'Unfollow' : 'Follow', again(() => friend(user.following ? 'unfollow' : 'follow'))],
    window.rovix.staff && ['Open in staff panel', () => { location.href = `/staff#players/${user.id}` }],
  ])
  const actions = user.own ? [link('Edit profile', '/users/profile/edit'), link('Edit avatar', '/my/avatar')] : {
    Friends: [button('Unfriend', again(() => friend('unfriend')))],
    RequestSent: [button('Request sent', () => {}, 'off')],
    RequestReceived: [button('Accept', again(() => friend('accept-friend-request')), 'primary'), button('Ignore', again(() => friend('decline-friend-request')))],
    NotFriends: [button('Add friend', again(() => friend('request-friendship')), 'primary')],
  }[user.friendship]

  const rap = h('span', { class: 'rx-pill', hidden: true, title: 'Recent average price of their limited items' })
  const pill = (count, one, many, list) => h('a', { class: 'rx-pill' + (count ? '' : ' none'), href: `/users/${user.id}/friends#${list}` }, `${number(count)} ${count === 1 ? one : many}`)
  const about = h('p', { class: 'rx-about' }, user.about || (user.own ? 'No bio yet' : 'No bio'))
  const facts = h('div', { class: 'rx-facts', hidden: true }, h('p', {}, `Joined ${date(user.joined)}`))
  const expand = h('button', { type: 'button', class: 'rx-more', 'aria-expanded': 'false', onclick: () => {
    const open = expand.getAttribute('aria-expanded') === 'false'
    expand.setAttribute('aria-expanded', open)
    expand.textContent = open ? 'less' : 'more'
    about.classList.toggle('open', open)
    facts.hidden = !open
  } }, 'more')

  const items = h('div', { class: 'rx-items' })
  items.innerHTML = skeleton('cards')
  const wide = h('div', { class: 'rx-cover' }, background(user.background), avatar.holder, avatar.switcher)
  wide.classList.toggle('plain', !user.background)
  show(
    wide,
    h('header', { class: 'rx-header' },
      h('div', { class: 'rx-portrait' }, bubble, head({ head: user.picture.head, frame: user.frame, online: user.online }, 'big')),
      h('div', { class: 'rx-names' }, h('div', { class: user.plate ? 'rx-plated' : '' }, plateMedia(user.plate), h('h1', { 'data-font': user.font }, user.displayName, user.verified && verified()), h('p', {}, `@${user.username}`))),
      h('div', { class: 'rx-actions' }, actions, more)),
    h('div', { class: 'rx-pills' }, pill(user.counts.friends, 'Friend', 'Friends', 'friends'), pill(user.counts.followers, 'Follower', 'Followers', 'followers'), pill(user.counts.following, 'Following', 'Following', 'followings'), rap),
    about, facts, expand,
    (user.badges.length > 0 || user.discord) && h('div', { class: 'rx-badges' }, user.badges.map(badge => h('span', {}, h('img', { src: badge.image, alt: '' }), badge.name)),
      user.discord && h('span', { title: 'Discord' }, user.discord.picture && h('img', { class: 'round', src: user.discord.picture, alt: '' }), `Discord: ${user.discord.name}`)),
    items,
  )
  playOver(user.effect)
  const friends = section(`Friends (${user.counts.friends})`, user.friends.length ? row(user.friends.map(person => h('a', { class: 'rx-person', href: `/users/${person.id}/profile` }, head(person), h('span', {}, person.displayName)))) : h('p', { class: 'rx-empty' }, 'No friends yet.'), `/users/${user.id}/friends`)
  const communities = user.communities.length > 0 && section('Communities', row(user.communities.map(communityCard)), user.own && '/communities')
  const found = await api(`/api/ronovi/profile/${id}/items`).catch(() => null)
  if (found?.rap) { rap.textContent = `${number(found.rap)} RAP`; rap.hidden = false }
  const list = (title, entries, href) => entries?.length > 0 && section(title, row(entries.map(itemCard)), href)
  items.replaceChildren(...[
    found ? list('Currently Wearing', found.worn) : h('p', { class: 'rx-empty' }, "Items couldn't load. Refresh to try again."),
    list('Favorites', found?.favorites, `/users/${user.id}/favorites`), friends, list('Collections', found?.collections, `/users/${user.id}/inventory`), communities,
  ].filter(Boolean))
})
