(() => {
  const page = location.pathname.replace(/\/$/, '').toLowerCase()
  const site = window.rovix ?? {}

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

  const ICONS = { house: 'home', person: 'profile', 'roblox-plus': 'plus', 'speech-bubble-align-center': 'messages', 'two-people': 'friends', 'person-standing': 'avatar', backpack: 'inventory', 'hand-two-arrows-horizontal': 'trade', 'three-people': 'communities' }
  const style = document.body.className.match(/rovix-icons-([a-z-]+)/)?.[1] ?? 'default'
  const draw = (node, name) => { node.dataset.rovixIcon = name; node.innerHTML = window.rovixIcon(name, style) }

  // The menu comes from the captured page. This adds the entries it doesn't have, the chosen icons and the player's background.
  function dressMenu() {
    const menu = document.getElementById('left-navigation-container')
    if (!menu) return
    if (style !== 'default') for (const icon of menu.querySelectorAll('.icon:not([data-rovix-icon])')) {
      const name = ICONS[[...icon.classList].find(name => name.startsWith('icon-regular-'))?.slice(13)]
      if (name) draw(icon, name)
    }
    const profile = menu.querySelector('li:first-child > a[href*="/users/profile"]')
    // A nameplate goes before the background when the player has both.
    const behind = site.plate ? { url: site.plate.url, still: site.plate.still, video: true, kind: 'plate' } : site.background && { ...site.background, kind: 'background' }
    const old = profile?.querySelector('.rovix-menu-background')
    if (profile && old?.getAttribute('src') !== behind?.url && old?.dataset.url !== behind?.url) {
      old?.remove()
      profile.classList.remove('rovix-has-background', 'rovix-has-plate')
      if (behind) {
        const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, moves = behind.video && !(calm && behind.still), media = document.createElement(moves ? 'video' : 'img')
        if (moves) Object.assign(media, { muted: true, loop: true, autoplay: !calm, playsInline: true, poster: behind.still ?? '' })
        else media.alt = ''
        media.src = moves ? behind.url : behind.still ?? behind.url
        media.dataset.url = behind.url
        media.className = 'rovix-menu-background'
        profile.classList.add(`rovix-has-${behind.kind}`)
        profile.prepend(media)
      }
    }
    const face = profile?.querySelector('.thumbnail-2d-container')?.parentElement
    if (face && face.querySelector('.rovix-menu-frame')?.getAttribute('src') !== site.frame?.still) {
      face.querySelector('.rovix-menu-frame')?.remove()
      if (site.frame) face.append(Object.assign(document.createElement('img'), { className: 'rovix-menu-frame', src: site.frame.still, alt: '' }))
    }
    if (menu.querySelector('.ronovi-menu-link')) return
    const last = [...menu.querySelectorAll('li')].findLast(item => /\/(communities|groups)/.test(item.querySelector('a')?.getAttribute('href')))
    if (!last) return
    const links = [['Download', '/download', 'download'], ...site.staff ? [['Staff panel', '/staff', 'staff']] : []]
    last.after(...links.map(([name, href, icon]) => {
      const item = last.cloneNode(true), link = item.querySelector('a')
      item.classList.add('ronovi-menu-link')
      for (const node of [link, ...item.querySelectorAll('[id]')]) node.removeAttribute('id')
      link.href = href
      // The copied entry can be the highlighted one.
      link.classList.toggle('bg-shift-200', page === href)
      page === href ? link.setAttribute('aria-current', 'page') : link.removeAttribute('aria-current')
      const words = document.createTreeWalker(link, NodeFilter.SHOW_TEXT)
      let first = true
      while (words.nextNode()) if (words.currentNode.nodeValue.trim()) { words.currentNode.nodeValue = first ? name : ''; first = false }
      const drawing = document.createElement('span')
      drawing.className = 'ronovi-menu-icon'
      draw(drawing, icon)
      const old = link.querySelector('.icon, svg')
      old ? old.replaceWith(drawing) : link.prepend(drawing)
      return item
    }))
  }

  // A message from staff, shown on every page until the player closes it.
  function addNotice() {
    const content = document.getElementById('content')
    let closed
    try { closed = localStorage.getItem('rovix-notice') } catch {}
    if (!content || !site.notice || closed === site.notice) return
    const bar = document.createElement('div'), close = document.createElement('button'), text = document.createElement('p')
    bar.className = 'rovix-notice'
    text.textContent = site.notice
    close.type = 'button'
    close.setAttribute('aria-label', 'Close')
    close.textContent = '\u00d7'
    close.addEventListener('click', () => { bar.remove(); try { localStorage.setItem('rovix-notice', site.notice) } catch {} })
    bar.append(text, close)
    content.before(bar)
  }

  // Counts friend requests, the only thing the site can notify a player about so far.
  function addBell(count) {
    const credits = document.getElementById('navbar-robux')
    if (!credits || document.querySelector('.ronovi-bell')) return
    const item = document.createElement('li')
    item.className = 'navbar-icon-item'
    item.innerHTML = '<a class="ronovi-bell" href="/users/friends#requests"></a>'
    item.firstChild.innerHTML = window.rovixIcon('bell', style === 'default' ? 'outline' : style)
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

  function localLinks() {
    for (const link of document.querySelectorAll('a[href^="https://www.roblox.com/"]')) {
      link.href = link.pathname + link.search + link.hash
    }
  }

  addNotice()
  watch(document.body, localLinks)
  site.dressMenu = dressMenu
  watch(document.body, dressMenu)
  watch(document.body, hideAgeLabel)
  watch(document.body, unlinkCreators)
  const item = page.match(/^\/(catalog|bundles)\/(\d+)/)
  if (item) nameCreator(item[1] === 'bundles' ? 'bundle' : 'asset', item[2]).catch(() => {})
  if (document.getElementById('header')) fetch('/_h/friends/v1/user/friend-requests/count').then(res => res.ok ? res.json() : null).then(found => {
    if (found) watch(document.body, () => addBell(found.count))
  }).catch(() => {})

  const content = document.getElementById('content')
  if (!content) return

  if (page === '/charts') {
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
