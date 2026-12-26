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

  function addStaffLink() {
    const list = document.querySelector('ul.rbx-navbar')
    if (!list || list.querySelector('.ronovi-staff-link')) return
    const item = list.lastElementChild?.cloneNode(true)
    const link = item?.querySelector('a')
    if (!link) return
    item.classList.add('ronovi-staff-link')
    link.removeAttribute('id')
    link.href = '/staff'
    link.textContent = 'Staff'
    list.append(item)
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
  if (window.ronoviStaff) watch(document.body, addStaffLink)

  const content = document.getElementById('content')
  if (!content) return

  if (page === '/users/profile/edit') {
    editProfile(content)
  } else if (UNAVAILABLE[page]) {
    content.replaceChildren(note(UNAVAILABLE[page]))
  } else if (page.startsWith('/info/') || page === '/sitemap') {
    content.replaceChildren(note('Nothing here yet.'))
  } else if (page === '/home' || page === '/charts') {
    const empty = note('No games yet.')
    watch(content, () => {
      // Home clears the whole container on its first render.
      if (!empty.isConnected) (document.getElementById('HomeContainer') ?? content).append(empty)
      empty.hidden = !!content.querySelector('a[href*="/games/"]')
    })
  } else if (page === '/plus') {
    // Plus reports a generic error when there are no plans to sell.
    watch(content, () => {
      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        if (walker.currentNode.nodeValue === 'Something went wrong') walker.currentNode.nodeValue = "Ronovi Plus isn't available yet"
      }
    })
  }
})()
