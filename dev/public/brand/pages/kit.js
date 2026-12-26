import { api, choice, confirmBox, dialog, field, form, h, menu, toast } from '/staff/ui.js'
export { api, choice, confirmBox, dialog, field, form, h, menu, toast }

export const root = document.getElementById('rovix-page')
document.body.append(h('div', { id: 'toasts', class: 'toasts', role: 'status' }))

export const show = (...nodes) => root.replaceChildren(...nodes.flat().filter(Boolean))
export async function page(load) {
  try { await load() } catch (err) { show(h('p', { class: 'rx-empty' }, err.message), h('button', { type: 'button', class: 'rx-btn', onclick: () => location.reload() }, 'Try again')) }
}
// Runs a button's action once at a time and shows what went wrong.
export const press = action => async event => {
  const control = event.currentTarget
  control.disabled = true
  try { await action(event) } catch (err) { toast(err.message, true) } finally { control.disabled = false }
}
export const button = (label, action, kind = '') => h('button', { type: 'button', class: `rx-btn ${kind}`, onclick: press(action) }, label)
export const link = (label, href, kind = '') => h('a', { class: `rx-btn ${kind}`, href }, label)
export function ask(title, fields, label, submit) {
  const box = dialog(title, form(fields, async values => { await submit(values); box.close() }, label))
  return box
}
export const number = value => Number(value).toLocaleString('en')
export const date = at => new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
export function ago(at) {
  const minutes = Math.floor((Date.now() - at) / 60000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : date(at)
}
const svg = html => { const node = document.createElement('template'); node.innerHTML = html; return node.content.firstChild }
export const verified = () => svg('<svg class="rx-verified" viewBox="0 0 24 24" role="img" aria-label="Verified"><path fill="#335fff" d="M5.200 2 22 5.200 18.800 22 2 18.800z"/><path fill="none" stroke="#fff" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round" d="m8 12.300 2.900 2.800L16 9.500"/></svg>')

// Pictures stay a moving grey shape until they've loaded.
export function picture(url, className = '') {
  const box = h('span', { class: `rx-picture ${className}` })
  if (url) {
    box.classList.add('loading')
    const image = h('img', { alt: '', onload: () => box.classList.remove('loading'), onerror: () => box.classList.remove('loading') })
    image.src = url
    box.append(image)
  }
  return box
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
// Avatar frames only move on big pictures, because a moving one is about 700 KB.
export const frameImage = (frame, moving) => frame && h('img', { class: 'rx-frame', src: moving && !calm() ? frame.url : frame.still, alt: '' })
export const plateMedia = (plate, className = 'rx-plate') => plate && (calm() ? h('img', { class: className, src: plate.still, alt: '' })
  : h('video', { class: className, src: plate.url, poster: plate.still, autoplay: true, muted: true, loop: true, playsInline: true, 'aria-hidden': 'true' }))
export const head = (person, className = '') => h('span', { class: `rx-head ${className}` }, picture(person.head), frameImage(person.frame, className === 'big'), person.online && h('b', { class: 'rx-online', title: 'Online' }, svg('<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0z"/></svg>')))

const price = item => item.price === undefined ? '' : item.price === null ? 'Off Sale' : item.price === 0 ? 'Free' : [h('span', { class: 'icon icon-regular-robux rx-credits', role: 'img', 'aria-label': 'Credits' }), number(item.price)]
export const label = text => text && h('span', { class: 'rx-label' }, 'LIMITED', text.endsWith('U') && h('b', {}, 'U'))
export const itemCard = item => h('a', { class: 'rx-card', href: `/${item.type === 'Bundle' ? 'bundles' : 'catalog'}/${item.id}/item` },
  h('span', { class: 'rx-card-picture' }, picture(item.picture), label(item.label)), h('strong', {}, item.name), h('small', {}, price(item)))
export const communityCard = community => h('a', { class: 'rx-card', href: `/communities/${community.id}` },
  h('span', { class: 'rx-card-picture' }, communityIcon(community)), h('strong', {}, community.name, community.verified && verified()), h('small', {}, `${number(community.members)} member${community.members === 1 ? '' : 's'}`), community.role && h('small', {}, community.role))
export const communityIcon = community => community.icon ? picture(community.icon) : community.official ? picture('/brand/icon.png') : h('span', { class: 'rx-letter' }, community.name.charAt(0).toUpperCase())

// A row that scrolls sideways, with arrows when there is more to see.
export function row(cards) {
  const strip = h('div', { class: 'rx-strip' }, cards)
  const move = way => () => strip.scrollBy({ left: way * strip.clientWidth * .8, behavior: 'smooth' })
  const back = h('button', { type: 'button', class: 'rx-arrow back', 'aria-label': 'Previous', onclick: move(-1) }), next = h('button', { type: 'button', class: 'rx-arrow', 'aria-label': 'Next', onclick: move(1) })
  const update = () => { back.hidden = strip.scrollLeft < 8; next.hidden = strip.scrollLeft + strip.clientWidth > strip.scrollWidth - 8 }
  strip.addEventListener('scroll', update, { passive: true })
  new ResizeObserver(update).observe(strip)
  return h('div', { class: 'rx-row' }, strip, back, next)
}
export const section = (title, content, href) => h('section', { class: 'rx-section' }, h('h2', {}, href ? h('a', { href }, title, h('i', { class: 'rx-chevron' })) : title), content)

export function background(media) {
  if (!media) return null
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  return media.video ? h('video', { class: 'rx-background', src: media.url, autoplay: !still, muted: true, loop: true, playsInline: true, 'aria-hidden': 'true' }) : h('img', { class: 'rx-background', src: media.url, alt: '' })
}

// The avatar, flat or turning. RCCService draws every side of it the first time somebody asks.
export function viewer(userId) {
  const canvas = h('canvas', { width: 352, height: 352, hidden: true, role: 'img', 'aria-label': 'Avatar, turning. Drag to turn it.' })
  const holder = h('div', { class: 'rx-avatar' }), switcher = h('button', { type: 'button', class: 'rx-3d' }, '3D')
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  let frames = null, angle = 0, timer = 0, last = 0, dragged = false, turn = 0
  const draw = () => {
    const context = canvas.getContext('2d')
    context.clearRect(0, 0, 352, 352)
    context.drawImage(frames[((Math.round(angle) % frames.length) + frames.length) % frames.length], 0, 0, 352, 352)
  }
  const step = now => {
    if (!dragged && !still) angle += (now - last) / 1000 * 5
    last = now
    draw()
    timer = requestAnimationFrame(step)
  }
  const flat = () => {
    turn++
    cancelAnimationFrame(timer)
    canvas.hidden = true
    holder.classList.remove('turning')
    switcher.textContent = '3D'
    switcher.classList.remove('busy')
  }
  async function spin() {
    const mine = ++turn
    switcher.classList.add('busy')
    try {
      let answer
      do answer = await api(`/api/ronovi/avatar/${userId}/spin`); while (answer.waiting && mine === turn)
      if (mine !== turn) return
      if (!answer.url) throw new Error("The 3D view isn't available right now.")
      frames = await Promise.all((await api(answer.url)).map(data => {
        const image = new Image()
        image.src = `data:image/png;base64,${data}`
        return image.decode().then(() => image)
      }))
      if (mine !== turn) return
      angle = 0
      last = performance.now()
      canvas.hidden = false
      holder.classList.add('turning')
      switcher.textContent = '2D'
      step(last)
    } finally { if (mine === turn) switcher.classList.remove('busy') }
  }
  canvas.addEventListener('pointerdown', event => { dragged = true; canvas.setPointerCapture(event.pointerId) })
  canvas.addEventListener('pointermove', event => { if (dragged) angle += event.movementX / 14 })
  for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, () => { dragged = false })
  switcher.addEventListener('click', () => canvas.hidden && !switcher.classList.contains('busy') ? spin().catch(err => { flat(); toast(err.message, true) }) : flat())
  holder.append(canvas)
  let current
  return {
    holder, switcher,
    set(url, waiting = false) {
      if (current?.url === url && url) return
      flat()
      current?.node.remove()
      current = { url, node: picture(url) }
      if (waiting) current.node.classList.add('loading')
      holder.prepend(current.node)
      switcher.hidden = !url
    },
    // Used while a new look is being drawn: the old picture goes away and only the grey shape is left.
    clear() { this.set(null, true) },
  }
}

export function chooseFile(accept, action) {
  const input = h('input', { type: 'file', accept, hidden: true })
  input.addEventListener('change', async () => { if (input.files[0]) await action(input.files[0]) })
  input.click()
}
export const uploadBackground = (settings, done) => chooseFile('image/png,image/jpeg,image/gif,image/webp,image/avif' + (settings.isStaff ? ',video/mp4' : ''), async file => {
  if (file.size > settings.uploadLimit) return toast(`Files can be up to ${settings.uploadLimit / 1048576} MB.`, true)
  toast('Uploading…')
  try { done((await api('/api/ronovi/settings/background', file)).background); toast('Background changed') } catch (err) { toast(err.message, true) }
})
export const backgroundHint = settings => settings.isStaff ? 'PNG, JPG, GIF, WebP or AVIF up to 8 MB. As staff you can also use an MP4 video up to 25 MB.' : 'PNG, JPG, GIF, WebP or AVIF, up to 8 MB. GIFs play on your profile.'
