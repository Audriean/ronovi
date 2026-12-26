(() => {
  const page = location.pathname.replace(/\/$/, '').toLowerCase()
  const UNAVAILABLE = {
    '/my/avatar': "The avatar editor isn't available yet.",
    '/giftcards': "Gift cards aren't available yet.",
    '/communities/create': "You can't create communities yet.",
    '/groups/create': "You can't create communities yet.",
  }

  function watch(root, update) {
    new MutationObserver(update).observe(root, { childList: true, subtree: true })
    update()
  }

  function note(text) {
    const node = document.createElement('p')
    node.className = 'ronovi-empty'
    node.textContent = text
    return node
  }

  const ICONS = {
    download: '<path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5M4 20h16"/>',
    staff: '<path d="M12 3l7.5 3v5.5c0 4.5-3 7.800-7.5 9.5-4.5-1.700-7.5-5-7.5-9.5V6z"/><path d="M9 12l2.200 2.200L15.200 10"/>',
  }
  // Adds the menu entries the captured page doesn't have, copying the look of the last one it does.
  function addMenuLinks() {
    const menu = document.getElementById('left-navigation-container')
    if (!menu || menu.querySelector('.ronovi-menu-link')) return
    const last = [...menu.querySelectorAll('li')].findLast(item => /\/(communities|groups)/.test(item.querySelector('a')?.getAttribute('href')))
    if (!last) return
    const links = [['Download', '/download', 'download'], ...window.ronoviStaff ? [['Staff panel', '/staff', 'staff']] : []]
    last.after(...links.map(([name, href, icon]) => {
      const item = last.cloneNode(true)
      const link = item.querySelector('a')
      item.classList.add('ronovi-menu-link')
      for (const node of item.querySelectorAll('[id]')) node.removeAttribute('id')
      link.removeAttribute('id')
      link.removeAttribute('aria-current')
      link.href = href
      const words = document.createTreeWalker(link, NodeFilter.SHOW_TEXT)
      let first = true
      while (words.nextNode()) if (words.currentNode.nodeValue.trim()) { words.currentNode.nodeValue = first ? name : ''; first = false }
      const old = link.querySelector('[class*="icon-"], svg')
      const drawing = document.createElement('span')
      drawing.className = 'ronovi-menu-icon'
      drawing.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>`
      old ? old.replaceWith(drawing) : link.prepend(drawing)
      return item
    }))
  }

  // Counts friend requests, the only thing the site can notify a player about so far.
  function addBell(count) {
    const credits = document.getElementById('navbar-robux')
    if (!credits || document.querySelector('.ronovi-bell')) return
    const item = document.createElement('li')
    item.className = 'navbar-icon-item'
    item.innerHTML = '<a class="ronovi-bell" href="/users/friends#!/friend-requests"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7zM10 20a2 2 0 0 0 4 0"/></svg></a>'
    item.firstChild.setAttribute('aria-label', `Friend requests: ${count}`)
    if (count) {
      const badge = document.createElement('b')
      badge.textContent = count > 99 ? '99+' : count
      item.firstChild.append(badge)
    }
    credits.before(item)
  }

  // Rovix has no age checks, so the label would always say the same thing.
  function hideAgeLabel() {
    for (const node of document.querySelectorAll('#left-navigation-container li:first-child span, #left-navigation-container li:first-child div'))
      if (!node.children.length && node.textContent.trim() === 'Unchecked') (node.closest('[class*="badge"], [class*="chip"]') ?? node.parentElement).hidden = true
  }

  // Marketplace creators are Roblox accounts, so they have no profile here.
  function unlinkCreators() {
    for (const link of document.querySelectorAll('a[href^="/users/0/"], a[href^="/groups/0/"], a[href^="/communities/0/"]')) link.removeAttribute('href')
  }

  async function nameCreator(type, id) {
    const res = await fetch(`/_h/catalog/v1/catalog/items/${id}/details?itemType=${type}`)
    if (!res.ok) return
    const { creatorName } = await res.json()
    watch(document.body, () => {
      const label = document.querySelector('.item-details-creator-container .text-label')
      if (label && !label.textContent) label.textContent = `By ${creatorName}`
    })
  }

  async function save(method, path, body) {
    const send = token => fetch(path, { method, headers: { 'content-type': 'application/json', 'x-csrf-token': token }, body: JSON.stringify(body) })
    let res = await send('')
    if (res.status === 403) res = await send(res.headers.get('x-csrf-token') ?? '')
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.errors?.[0]?.message ?? 'Something went wrong. Try again.')
  }

  async function editProfile(content) {
    const form = document.createElement('form')
    form.className = 'ronovi-edit'
    form.innerHTML = `<h1>Edit profile</h1>
      <label>Display name<input class="form-control input-field" name="name" maxlength="20" required></label>
      <label>Bio<textarea class="form-control input-field" name="about" maxlength="1000" rows="6"></textarea></label>
      <p role="alert"></p>
      <div><button class="btn-primary-md" type="submit">Save</button> <a class="btn-control-md" href="/users/profile">Cancel</a></div>`
    content.replaceChildren(form)
    const { name, about } = form.elements
    const alert = form.querySelector('[role=alert]')
    const button = form.querySelector('button')
    button.disabled = true
    try {
      const me = await fetch('/_h/users/v1/users/authenticated').then(res => res.json())
      name.value = me.displayName
      about.value = (await fetch('/_h/users/v1/description').then(res => res.json())).description
      button.disabled = false
      form.addEventListener('submit', async event => {
        event.preventDefault()
        button.disabled = true
        alert.textContent = ''
        try {
          await save('PATCH', `/_h/users/v1/users/${me.id}/display-names`, { newDisplayName: name.value })
          await save('POST', '/_h/users/v1/description', { description: about.value })
          location.href = '/users/profile'
        } catch (err) {
          alert.textContent = err.message
          button.disabled = false
        }
      })
    } catch {
      alert.textContent = "Your profile couldn't load. Refresh to try again."
    }
  }

  function localLinks() {
    for (const link of document.querySelectorAll('a[href^="https://www.roblox.com/"]')) {
      link.href = link.pathname + link.search + link.hash
    }
  }

  async function profileExtras(id) {
    const res = await fetch(`/api/ronovi/profile/${id}`)
    if (!res.ok) return
    const { font, discord, badges } = await res.json()
    const extras = document.createElement('div')
    extras.className = 'ronovi-extras'
    for (const badge of badges) {
      const item = document.createElement('span')
      const image = document.createElement('img')
      image.src = badge.image
      image.alt = ''
      item.append(image, badge.name)
      extras.append(item)
    }
    if (discord) {
      const item = document.createElement('span')
      item.textContent = `Discord: ${discord}`
      extras.append(item)
    }
    watch(document.body, () => {
      const name = document.getElementById('profile-header-title-container-name')
      if (!name) return
      if (name.dataset.font !== font) name.dataset.font = font
      const header = name.closest('.user-profile-header')
      if (extras.hasChildNodes() && header && !extras.isConnected) header.append(extras)
    })
  }

  const profileId = page.match(/^\/users\/(\d+)\/profile$/)?.[1]
  if (profileId) profileExtras(profileId)
  watch(document.body, localLinks)
  watch(document.body, addMenuLinks)
  watch(document.body, hideAgeLabel)
  watch(document.body, unlinkCreators)
  const item = page.match(/^\/(catalog|bundles)\/(\d+)/)
  if (item) nameCreator(item[1] === 'bundles' ? 'bundle' : 'asset', item[2]).catch(() => {})
  if (document.getElementById('header')) fetch('/_h/friends/v1/user/friend-requests/count').then(res => res.ok ? res.json() : null).then(found => {
    if (found) watch(document.body, () => addBell(found.count))
  }).catch(() => {})

  const content = document.getElementById('content')
  if (!content) return

  if (page === '/users/profile/edit') {
    editProfile(content)
  } else if (UNAVAILABLE[page]) {
    content.replaceChildren(note(UNAVAILABLE[page]))
  } else if (page.startsWith('/info/') || page === '/sitemap') {
    content.replaceChildren(note('Nothing here yet.'))
  } else if (page === '/charts') {
    const empty = note('No games yet.')
    watch(content, () => {
      if (!empty.isConnected) content.append(empty)
      empty.hidden = !!content.querySelector('a[href*="/games/"]')
    })
  } else if (page === '/plus') {
    // Plus reports a generic error when there are no plans to sell.
    watch(content, () => {
      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        if (walker.currentNode.nodeValue === 'Something went wrong') walker.currentNode.nodeValue = "Rovix Plus isn't available yet"
      }
    })
  }
})()
