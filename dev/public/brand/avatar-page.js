const path = location.pathname.replace(/\/$/, '').toLowerCase()
const load = async url => {
  const res = await fetch(url)
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.errors?.[0]?.message ?? 'Something went wrong. Try again.')
  return res.json()
}
function element(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}
async function pictures(items) {
  const found = new Map()
  for (let i = 0; i < items.length; i += 100) {
    const { data } = await load(`/_h/thumbnails/v1/assets?size=150x150&assetIds=${items.slice(i, i + 100).map(item => item.id)}`)
    for (const picture of data) found.set(picture.targetId, picture.imageUrl ?? '/brand/placeholder-square.png')
  }
  return found
}
function tile(item, images, tag) {
  const node = element(tag, 'ronovi-wear')
  const image = element('img')
  image.src = images.get(item.id) ?? '/brand/placeholder-square.png'
  image.alt = ''
  node.append(image, element('span', '', item.name))
  return node
}

async function profile(id) {
  const { worn } = await load(`/api/ronovi/avatar/${id}`)
  if (!worn.length) return
  const images = await pictures(worn).catch(() => new Map())
  const wearing = element('section', 'ronovi-wearing')
  wearing.append(element('h2', '', 'Currently wearing'), ...worn.map(item => {
    const link = tile(item, images, 'a')
    link.href = `/catalog/${item.id}/item`
    return link
  }))
  const update = () => {
    const content = document.querySelector('.profile-content')
    if (content && !wearing.isConnected) content.before(wearing)
  }
  new MutationObserver(update).observe(document.body, { childList: true, subtree: true })
  update()
}

const PARTS = [['all', 'Whole body'], ['head', 'Head'], ['torso', 'Torso'], ['leftArm', 'Left arm'], ['rightArm', 'Right arm'], ['leftLeg', 'Left leg'], ['rightLeg', 'Right leg']]
const COLORS = ['#fbe3cf', '#f2c79b', '#d9a066', '#a86f3d', '#7a4a2a', '#4a2c1a', '#f5cd30', '#e8792b', '#a4332f', '#e667a8', '#7b4bb3', '#2f4a6d', '#2f7fd6', '#6fc7e8', '#2e8b57', '#8bc34a', '#f4f4f4', '#a3a2a5', '#5a5a60', '#1f1f23']
const GROUPS = [['All', null], ['Accessories', [8, 42, 43, 44, 45, 46, 47]], ['Hair', [41]], ['Clothes', [2, 11, 12, 64, 65, 66, 67, 68, 69, 70, 71, 72]], ['Body', [17, 18, 27, 28, 29, 30, 31]]]
const ACCESSORIES = [8, 41, 42, 43, 44, 45, 46, 47]

async function editor(content) {
  const page = element('div', 'ronovi-avatar-page')
  const stage = element('div', 'ronovi-avatar-stage')
  const side = element('div', 'ronovi-avatar-side')
  const status = element('p', 'ronovi-avatar-status')
  status.setAttribute('role', 'status')
  page.append(element('h1', '', 'Avatar'), stage, side)
  content.replaceChildren(page)
  let data, images
  try {
    data = await load('/api/ronovi/avatar')
    images = await pictures(data.owned).catch(() => new Map())
  } catch (err) { side.append(element('p', '', err.message)); return }
  const picture = element('img')
  picture.alt = 'Your avatar'
  stage.append(picture)

  // RCCService draws the new look on another machine, so ask until it's there.
  let latest = 0
  async function show(state, saved) {
    const turn = ++latest, until = Date.now() + 90000
    for (;;) {
      picture.src = state.url
      const names = data.owned.filter(item => state.missing.includes(item.id)).map(item => item.name)
      status.textContent = [saved ? 'Saved.' : '', state.waiting ? 'Drawing your avatar…' : '', names.length ? `Can't be drawn yet: ${names.join(', ')}.` : ''].filter(Boolean).join(' ')
      if (!state.waiting) return
      if (Date.now() > until) { status.textContent = "Your avatar is saved. The new picture will show up when it's drawn."; return }
      await new Promise(done => setTimeout(done, 2000))
      const fresh = await load('/api/ronovi/avatar').catch(() => null)
      if (turn !== latest) return
      if (fresh) state = fresh.picture
    }
  }
  show(data.picture)

  // Saves run one at a time, and only the newest change waits its turn.
  let saving = false, waiting = false, csrf = ''
  async function save() {
    if (saving) { waiting = true; return }
    saving = true
    latest++
    status.textContent = 'Saving…'
    const send = () => fetch('/api/ronovi/avatar', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ colors: data.colors, worn: data.worn.map(item => item.id) }) })
    try {
      let res = await send()
      if (res.status === 403 && res.headers.get('x-csrf-token')) { csrf = res.headers.get('x-csrf-token'); res = await send() }
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.errors?.[0]?.message ?? "Your avatar couldn't be saved. Try again.")
      if (!waiting) show((await res.json()).picture, true)
    } catch (err) { status.textContent = err.message }
    saving = false
    if (waiting) { waiting = false; save() }
  }
  let part = 'all', group = null
  const row = (label, options, choose) => {
    const list = element('div', 'ronovi-avatar-tabs')
    list.setAttribute('role', 'group')
    list.setAttribute('aria-label', label)
    options.forEach(([value, name], i) => {
      const button = element('button', '', name)
      button.type = 'button'
      button.setAttribute('aria-pressed', i === 0)
      button.addEventListener('click', () => {
        for (const other of list.children) other.setAttribute('aria-pressed', other === button)
        choose(value)
      })
      list.append(button)
    })
    return list
  }
  const swatches = element('div', 'ronovi-avatar-colors')
  const paint = color => { for (const name of part === 'all' ? PARTS.slice(1).map(([key]) => key) : [part]) data.colors[name] = color; save() }
  for (const color of COLORS) {
    const button = element('button')
    button.type = 'button'
    button.style.backgroundColor = color
    button.setAttribute('aria-label', `Color ${color}`)
    button.addEventListener('click', () => paint(color))
    swatches.append(button)
  }
  const custom = element('input')
  custom.type = 'color'
  custom.setAttribute('aria-label', 'Custom color')
  custom.addEventListener('change', () => paint(custom.value))
  swatches.append(custom)

  const grid = element('div', 'ronovi-wear-grid')
  function draw() {
    const items = data.owned.filter(item => !group || group.includes(item.assetType))
    grid.replaceChildren(...items.map(item => {
      const button = tile(item, images, 'button')
      const worn = data.worn.some(other => other.id === item.id)
      button.type = 'button'
      button.setAttribute('aria-pressed', worn)
      button.addEventListener('click', () => {
        if (worn) data.worn = data.worn.filter(other => other.id !== item.id)
        else if (ACCESSORIES.includes(item.assetType)) {
          if (data.worn.filter(other => ACCESSORIES.includes(other.assetType)).length >= 10) { status.textContent = 'You can wear up to 10 accessories.'; return }
          data.worn = [...data.worn, item]
        } else data.worn = [...data.worn.filter(other => other.assetType !== item.assetType), item]
        draw()
        save()
      })
      return button
    }))
    if (!items.length) {
      const empty = element('p', '', "You don't own anything here yet. ")
      const link = element('a', '', 'Open the marketplace')
      link.href = '/catalog'
      empty.append(link)
      grid.append(empty)
    }
  }
  side.append(status, element('h2', '', 'Body colors'), row('Body part', PARTS, value => { part = value }), swatches,
    element('h2', '', 'Your items'), row('Item type', GROUPS.map(([name, types]) => [types, name]), value => { group = value; draw() }), grid)
  draw()
}

const content = document.getElementById('content'), id = path.match(/^\/users\/(\d+)\/profile$/)?.[1]
if (id) profile(id).catch(err => console.warn('avatar', err))
else if (path === '/my/avatar' && content) editor(content)
