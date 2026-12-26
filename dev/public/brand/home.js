// Draws Home: a greeting, the player's friends, and placeholder games until the site has real ones.
(async () => {
  const content = document.getElementById('content')
  if (!content || location.pathname.replace(/\/$/, '').toLowerCase() !== '/home') return

  const PICTURE = '/brand/placeholder-square.png'
  const ROWS = [['Trending', 5], ['Continue', 2]]
  const COLORS = ['#7a1f24', '#1f4d3a', '#24406b', '#7a5a1c', '#51306b']

  function element(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }
  function picture() {
    const image = element('img')
    image.src = PICTURE
    image.alt = ''
    return image
  }
  function heading(title, href) {
    const row = element('div', 'ronovi-home-heading')
    row.append(element('h2', '', title))
    if (href) {
      const link = element('a', '', 'See All →')
      link.href = href
      row.append(link)
    }
    return row
  }
  function person(name, href, image, badge) {
    const link = element('a', 'ronovi-home-person')
    link.href = href
    const circle = element('span', 'ronovi-home-circle')
    circle.append(image)
    if (badge) circle.append(element('b', '', badge > 99 ? '99+' : badge))
    link.append(circle, element('span', 'ronovi-home-name', name))
    return link
  }
  function games(title, count, offset) {
    const section = element('section')
    const row = element('div', 'ronovi-home-games')
    for (let i = 0; i < count; i++) {
      const tile = element('div', 'ronovi-home-game')
      const art = element('div', 'ronovi-home-art')
      art.style.backgroundColor = COLORS[(i + offset) % COLORS.length]
      tile.append(art, element('strong', '', 'Coming soon'), element('small', '', '👍 --   👤 0'))
      row.append(tile)
    }
    section.append(heading(title, null), row)
    return section
  }

  const json = path => fetch(path).then(res => res.ok ? res.json() : null).catch(() => null)
  const me = await json('/_h/users/v1/users/authenticated')
  if (!me) return
  const [friends, requests] = await Promise.all([
    json(`/_h/friends/v1/users/${me.id}/friends`), json('/_h/friends/v1/user/friend-requests/count'),
  ])
  const list = friends?.data ?? []

  const home = element('div', 'ronovi-home')
  const hello = element('div', 'ronovi-home-hello')
  const portrait = element('a', 'ronovi-home-circle')
  portrait.href = '/users/profile'
  portrait.setAttribute('aria-label', 'Your profile')
  const faces = new Map([me, ...list.slice(0, 12)].map(player => [player.id, picture()]))
  json(`/_h/thumbnails/v1/users/avatar-headshot?userIds=${[...faces.keys()]}&size=150x150`).then(found => {
    for (const { targetId, imageUrl } of found?.data ?? []) if (faces.has(targetId)) faces.get(targetId).src = imageUrl
  })
  portrait.append(faces.get(me.id))
  hello.append(portrait, element('h1', '', `Hello, ${me.displayName}`))

  const people = element('div', 'ronovi-home-people')
  people.append(person('Add Friends', '/search/users', element('span', 'ronovi-home-plus', '+'), requests?.count))
  for (const friend of list.slice(0, 12)) people.append(person(friend.displayName, `/users/${friend.id}/profile`, faces.get(friend.id)))
  const circle = element('section')
  circle.append(heading(`Friends (${list.length})`, '/users/friends'), people)

  home.append(hello, circle, ...ROWS.map(([title, count], i) => games(title, count, i * 2)))
  content.classList.add('ronovi-has-home')
  // The captured page clears this element when its own script starts, which can be before or after this one.
  const place = () => { if (home.parentElement !== content) content.prepend(home) }
  new MutationObserver(place).observe(content, { childList: true })
  place()
})()
