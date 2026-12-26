import { skeleton } from './skeleton.js'

const content = document.getElementById('content')
const kinds = [
  [/^\/home$/, 'home'], [/^\/users\/profile\/edit$/, 'profile-edit'], [/^\/users(\/\d+)?\/profile$/, 'profile'], [/^\/users(\/\d+)?\/friends$/, 'friends'], [/^\/my\/avatar$/, 'avatar'],
  [/^\/(my\/)?(communities|groups)$/, 'communities'], [/^\/(communities|groups)\/create$/, 'community-create'], [/^\/(communities|groups)\/\d+/, 'community'], [/^\/my\/account$/, 'settings'], [/^\/download$/, 'download'],
]
const kindOf = path => kinds.find(([pattern]) => pattern.test(path))?.[1] ?? 'page'
const make = html => {
  const node = document.createElement('div')
  node.className = 'rovix-page rovix-loading'
  node.innerHTML = html
  return node
}

// A click on a link shows the next page's shape at once, instead of the old page until the new one arrives.
let leaving
document.addEventListener('click', event => {
  const link = event.target.closest?.('a[href]')
  if (!content || !link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target && link.target !== '_self' || link.hasAttribute('download')) return
  const url = new URL(link.href, location.href)
  if (url.origin !== location.origin || url.pathname + url.search === location.pathname + location.search || /^\/(staff|auth|media|cdn)(\/|$)/.test(url.pathname)) return
  setTimeout(() => {
    if (event.defaultPrevented || leaving) return
    leaving = make(skeleton(kindOf(url.pathname.replace(/(.)\/$/, '$1'))))
    content.classList.add('rovix-leaving')
    content.append(leaving)
    scrollTo(0, 0)
  }, 60)
})
const stay = () => { leaving?.remove(); leaving = null; content?.classList.remove('rovix-leaving') }
addEventListener('pageshow', event => { if (event.persisted) stay() })

// Pages that still use Roblox's own scripts start empty, so they get a skeleton until something is drawn.
if (content && !content.querySelector('.rovix-page, #ronovi-settings')) {
  const waiting = make(skeleton('page'))
  const filled = () => [...content.children].some(node => node !== waiting && node.offsetHeight > 120)
  if (!filled()) {
    content.prepend(waiting)
    const check = setInterval(() => { if (filled()) stop() }, 100), stop = () => { clearInterval(check); waiting.remove() }
    setTimeout(stop, 8000)
  }
}
