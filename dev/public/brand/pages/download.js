import { api, h, page, show } from './kit.js'

const ICONS = {
  windows: '<path d="M3 5.500 10.500 4.400v7H3zM11.700 4.200 21 3v8.400h-9.300zM3 12.600h7.500v7L3 18.500zM11.700 12.600H21V21l-9.300-1.200z"/>',
  android: '<path d="M4 17a8 8 0 0 1 16 0zM6.500 5.500 8.300 8.600l-.900.500-1.800-3.100zM17.500 5.500l-1.800 3.100.900.500 1.800-3.100z"/><g fill="var(--color-surface-100)"><circle cx="8.700" cy="13.500" r="1"/><circle cx="15.300" cy="13.500" r="1"/></g>',
  ios: '<path d="M16.700 12.600c0-2.200 1.800-3.200 1.900-3.300-1-1.500-2.600-1.700-3.200-1.700-1.400-.100-2.700.800-3.300.800-.700 0-1.700-.800-2.800-.800-1.500 0-2.800.900-3.600 2.100-1.500 2.700-.400 6.600 1.100 8.700.700 1.100 1.600 2.200 2.700 2.200 1.100 0 1.500-.700 2.800-.700s1.700.700 2.800.700c1.200 0 1.900-1.100 2.600-2.100.800-1.200 1.200-2.400 1.200-2.400s-2.200-.900-2.200-3.500zM14.600 6.200c.600-.700 1-1.700.900-2.700-.900 0-1.900.600-2.600 1.300-.500.600-1 1.600-.900 2.600 1 .1 2-.500 2.600-1.200z"/>',
  studio: '<path d="m12 2.500 8.500 4.700v9.600L12 21.500l-8.500-4.700V7.200z"/><path d="m3.800 7.400 8.200 4.500 8.200-4.500M12 12v9" fill="none" stroke="var(--color-surface-100)" stroke-width="1.300"/>',
}
const CARDS = [['windows', 'Windows', 'The app for your computer.'], ['android', 'Android', 'For phones and tablets.'], ['ios', 'iOS', 'For iPhone and iPad.'], ['studio', 'Studio', 'Make your own games on Windows.']]

page(async () => {
  const { links } = await api('/api/ronovi/downloads')
  const agent = navigator.userAgent, mine = /android/i.test(agent) ? 'android' : /iphone|ipad/i.test(agent) ? 'ios' : 'windows'
  const card = ([key, name, about]) => {
    const drawing = h('span', { class: 'rx-platform', 'aria-hidden': 'true' })
    drawing.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor">${ICONS[key]}</svg>`
    return h('article', { class: 'rx-download' }, drawing, h('h2', {}, name), h('p', {}, about),
      links[key] ? h('a', { class: `rx-btn ${key === mine ? 'primary' : ''}`, href: links[key], rel: 'noopener' }, 'Download') : h('span', { class: 'rx-btn off' }, 'Coming soon'))
  }
  show(h('header', { class: 'rx-download-hero' }, h('h1', {}, 'Download Rovix'), h('p', {}, 'Play on your computer or your phone.')), h('div', { class: 'rx-downloads' }, CARDS.map(card)))
})
