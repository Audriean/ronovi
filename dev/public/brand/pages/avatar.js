import { api, ask, background, backgroundHint, button, confirmBox, field, h, link, menu, page, picture, show, toast, uploadBackground, viewer } from './kit.js'

const PARTS = [['all', 'Whole body'], ['head', 'Head'], ['torso', 'Torso'], ['leftArm', 'Left arm'], ['rightArm', 'Right arm'], ['leftLeg', 'Left leg'], ['rightLeg', 'Right leg']]
const COLORS = ['#ffcc99', '#f2c79b', '#eab892', '#d09a72', '#a86f4c', '#7c5237', '#5a3a28', '#f5cd30', '#ffffff', '#a3a2a5', '#635f62', '#1b2a35', '#c4281c', '#a4332f', '#da8541', '#a4bd47', '#4b974b', '#287f47', '#0d69ac', '#2f4a6d', '#6e99ca', '#6b327c', '#e8bac8']
const ACCESSORIES = [8, 41, 42, 43, 44, 45, 46, 47]
const TABS = [
  ['Recent', [['Recently Added', () => true]]],
  ['Avatars', [['My Avatars', 'outfits']]],
  ['Body', [['Skin Color', 'colors'], ['Hair', [41]], ['Heads', [17]], ['Faces', [18]], ['Torsos', [27]], ['Left Arms', [29]], ['Right Arms', [28]], ['Left Legs', [30]], ['Right Legs', [31]]]],
  ['Clothing', [['Shirts', [11]], ['Pants', [12]], ['T-Shirts', [2]], ['3D Clothing', [64, 65, 66, 67, 68, 69, 70, 71, 72]]]],
  ['Accessories', [['All', ACCESSORIES], ['Head', [8]], ['Face', [42]], ['Neck', [43]], ['Shoulder', [44]], ['Front', [45]], ['Back', [46]], ['Waist', [47]]]],
  ['Backgrounds', [['Profile Background', 'background']]],
]

page(async () => {
  const [data, settings] = await Promise.all([api('/api/ronovi/avatar'), api('/api/ronovi/settings')])
  const images = new Map()
  const loadImages = async ids => {
    const wanted = ids.filter(id => !images.has(id))
    for (let i = 0; i < wanted.length; i += 100) {
      const { data: found } = await api(`/_h/thumbnails/v1/assets?size=150x150&assetIds=${wanted.slice(i, i + 100)}`)
      for (const entry of found) images.set(entry.targetId, entry.imageUrl)
    }
  }
  await loadImages(data.owned.map(item => item.id)).catch(() => {})

  const avatar = viewer(window.rovix.id), status = h('p', { class: 'rx-hint', role: 'status' })
  avatar.set(data.picture.url)
  // The old picture goes away as soon as something changes, and the new one appears the moment it's drawn.
  let latest = 0
  async function watch(state) {
    const turn = ++latest, started = Date.now()
    if (state.waiting) avatar.clear()
    while (state.waiting && Date.now() - started < 60000) {
      const answer = await api(`/api/ronovi/avatar/picture?look=${state.id}`).catch(() => null)
      if (turn !== latest) return
      if (answer) state = answer.picture
      else await new Promise(done => setTimeout(done, 2000))
      if (turn !== latest) return
    }
    avatar.set(state.url)
    const names = data.worn.filter(item => state.missing.includes(item.id)).map(item => item.name)
    status.textContent = state.waiting ? "Saved. The new picture will show up when it's drawn." : state.failed ? "Your avatar is saved, but it couldn't be drawn. Try Redraw." : names.length ? `Can't be drawn: ${names.join(', ')}` : ''
  }

  // Saves run one at a time, and only the newest change waits its turn.
  let saving = false, waiting = false
  async function save() {
    latest++
    avatar.clear()
    status.textContent = ''
    if (saving) { waiting = true; return }
    saving = true
    try {
      const answer = await api('/api/ronovi/avatar', { colors: data.colors, worn: data.worn.map(item => item.id) })
      if (!waiting) watch(answer.picture)
    } catch (err) { toast(err.message, true); if (!waiting) api('/api/ronovi/avatar').then(fresh => watch(fresh.picture), () => {}) }
    saving = false
    if (waiting) { waiting = false; save() }
  }
  const isWorn = item => data.worn.some(other => other.id === item.id)
  function toggle(item) {
    if (isWorn(item)) data.worn = data.worn.filter(other => other.id !== item.id)
    else if (ACCESSORIES.includes(item.assetType)) {
      if (data.worn.filter(other => ACCESSORIES.includes(other.assetType)).length >= 10) return toast('You can wear up to 10 accessories.', true)
      data.worn = [...data.worn, item]
    } else data.worn = [...data.worn.filter(other => other.assetType !== item.assetType), item]
    draw()
    save()
  }

  let tab = TABS[0], group = TABS[0][1][0], part = 'all'
  const panel = h('div', { class: 'rx-editor-panel' }), wearing = h('div', { class: 'rx-wearing' }), crumbs = h('p', { class: 'rx-crumbs' })
  const tile = item => h('button', { type: 'button', class: 'rx-tile', 'aria-pressed': String(isWorn(item)), onclick: () => toggle(item) }, h('span', { class: 'rx-card-picture' }, picture(images.get(item.id))), h('strong', {}, item.name))
  function colors() {
    const paint = color => { for (const name of part === 'all' ? PARTS.slice(1).map(([key]) => key) : [part]) data.colors[name] = color; save(); draw() }
    const current = data.colors[part === 'all' ? 'head' : part]
    return [h('div', { class: 'rx-chips' }, PARTS.map(([key, name]) => h('button', { type: 'button', 'aria-pressed': String(key === part), onclick: () => { part = key; draw() } }, name))),
      h('div', { class: 'rx-colors' }, COLORS.map(color => h('button', { type: 'button', style: `background:${color}`, 'aria-label': `Color ${color}`, 'aria-pressed': String(color === current), onclick: () => paint(color) })),
        h('input', { type: 'color', value: current, 'aria-label': 'Custom color', title: 'Custom color', onchange: event => paint(event.target.value) }))]
  }
  function outfits() {
    const change = async (path, body = {}) => { data.outfits = (await api(`/api/ronovi/avatar/outfits${path}`, body)).outfits; draw() }
    return [button('Save this avatar', () => ask('Save avatar', [field('Name', 'name', { maxLength: 30 })], 'Save', values => change('', values)), 'primary'),
      data.outfits.length ? h('div', { class: 'rx-tiles' }, data.outfits.map(outfit => h('div', { class: 'rx-tile' }, h('button', { type: 'button', class: 'rx-card-picture', 'aria-label': `Wear ${outfit.name}`, onclick: async () => {
        avatar.clear()
        latest++
        try {
          const answer = await api(`/api/ronovi/avatar/outfits/${outfit.id}/wear`, {})
          Object.assign(data, { colors: answer.colors, worn: answer.worn })
          draw()
          watch(answer.picture)
        } catch (err) { toast(err.message, true); avatar.set(data.picture.url) }
      } }, picture(outfit.url)), h('strong', {}, outfit.name), button('Delete', async () => { if (await confirmBox('Delete avatar', `Delete "${outfit.name}"?`, 'Delete')) await change(`/${outfit.id}/delete`) }, 'quiet')))) : h('p', { class: 'rx-empty' }, 'Save how you look now, and switch back to it whenever you like.')]
  }
  function backgrounds() {
    const preview = h('div', { class: 'rx-cover small' + (settings.background ? '' : ' plain') }, background(settings.background) ?? h('p', {}, 'No background'))
    return [preview, h('p', { class: 'rx-hint' }, backgroundHint(settings)), h('div', { class: 'rx-buttons' },
      button('Upload', () => uploadBackground(settings, media => { settings.background = media; draw() }), 'primary'),
      settings.background && button('Remove', async () => { await api('/api/ronovi/settings/background/remove', {}); settings.background = null; draw() }))]
  }
  const panels = { colors, outfits, background: backgrounds }
  function draw() {
    const [name, what] = group
    crumbs.replaceChildren(tab[0], h('i', { class: 'rx-chevron' }), name)
    for (const [i, control] of tabs.entries()) control.setAttribute('aria-current', String(TABS[i] === tab))
    if (typeof what === 'string') panel.replaceChildren(...panels[what]().filter(Boolean))
    else {
      const found = data.owned.filter(item => typeof what === 'function' ? what(item) : what.includes(item.assetType))
      panel.replaceChildren(found.length ? h('div', { class: 'rx-tiles' }, found.map(tile)) : h('p', { class: 'rx-empty' }, "You don't own anything here yet. ", h('a', { href: '/catalog' }, 'Open the marketplace')))
    }
    wearing.replaceChildren(...data.worn.length ? data.worn.map(item => h('button', { type: 'button', title: `Take off ${item.name}`, 'aria-label': `Take off ${item.name}`, onclick: () => toggle(item) }, picture(images.get(item.id)))) : [h('p', { class: 'rx-hint' }, 'Nothing')])
  }
  const tabs = TABS.map(entry => h('button', { type: 'button', class: 'rx-tab' }, entry[0], h('i', { class: 'choice-arrow' })))
  const bar = h('nav', { class: 'rx-editor-tabs', 'aria-label': 'Item types' }, TABS.map((entry, i) => entry[1].length > 1
    ? menu(tabs[i], entry[1].map(option => [option[0], () => { tab = entry; group = option; draw() }]))
    : (tabs[i].addEventListener('click', () => { tab = entry; group = entry[1][0]; draw() }), tabs[i])))
  for (const [i, entry] of TABS.entries()) if (entry[1].length < 2) tabs[i].querySelector('i').remove()
  draw()
  show(
    h('div', { class: 'rx-title' }, h('h1', {}, 'Avatar Editor'), h('div', { class: 'rx-get-more' }, h('span', {}, 'Explore the marketplace to find more clothes!'), link('Get More', '/catalog', 'primary'))),
    h('div', { class: 'rx-editor' },
      h('aside', {}, h('div', { class: 'rx-stage' }, avatar.holder, avatar.switcher), status, h('h2', {}, 'Currently Wearing'), wearing,
        h('p', { class: 'rx-redraw' }, "Avatar isn't loading correctly? ", h('button', { type: 'button', onclick: async event => {
          event.currentTarget.disabled = true
          const control = event.currentTarget
          try { watch((await api('/api/ronovi/avatar/redraw', {})).picture) } catch (err) { toast(err.message, true) } finally { setTimeout(() => { control.disabled = false }, 5000) }
        } }, 'Redraw'))),
      h('div', {}, bar, crumbs, panel)))
  watch(data.picture)
})
