import { api, dialog, frameImage, h, picture, plateMedia, toast } from './kit.js'
import { playEffect } from './effects.js'
import { effect, EFFECTS, frame, FRAMES, plate, PLATES } from '../decorations.js'

const COLORS = { red: '#e5121d', orange: '#f5821f', yellow: '#ffd400', green: '#4fbf4a', teal: '#25c2b0', sky: '#4cc4ff', blue: '#3f77f5', purple: '#8f2fe8', pink: '#ff4fb0', white: '#ffffff', black: '#17181c' }
const KINDS = {
  frame: { title: 'Avatar Frames', one: 'avatar frames', find: frame, all: FRAMES.map(([id, name, group]) => ({ id, name, words: `${name} ${group}` })) },
  plate: { title: 'Nameplates', one: 'nameplates', find: plate, all: PLATES.map(([id, name, color]) => ({ id, name, words: name, color })) },
  effect: { title: 'Profile Effects', one: 'profile effects', find: effect, all: EFFECTS.map(([id, name]) => ({ id, name, words: name })) },
}

// The window for picking an avatar frame, a nameplate and a profile effect. Nothing is kept until Save.
export function decorate(me, done) {
  const wearing = { frame: me.frame?.id ?? null, plate: me.plate?.id ?? null, effect: me.effect?.id ?? null }, chosen = { ...wearing }
  let kind = 'frame', color = null, moving = false, stop = null

  const portrait = h('span', { class: 'rx-head' }), chip = h('span', { class: 'rx-chip' }), backdrop = h('div', { class: 'rx-decor-effect' })
  const preview = h('div', { class: 'rx-decor-preview' }, portrait, chip)
  const show = {
    frame() { portrait.replaceChildren(...[picture(me.picture.head), frameImage(frame(chosen.frame), true)].filter(Boolean)) },
    plate() { chip.replaceChildren(...[plateMedia(plate(chosen.plate)), h('b', {}, me.displayName)].filter(Boolean)) },
    effect() { stop?.(); stop = chosen.effect ? playEffect(effect(chosen.effect), backdrop) : null },
  }

  const fold = h('button', { type: 'button', class: 'rx-decor-fold', 'aria-expanded': 'true', 'aria-label': 'Preview', onclick: () => {
    const open = fold.getAttribute('aria-expanded') === 'false'
    fold.setAttribute('aria-expanded', open)
    preview.hidden = backdrop.hidden = !open
  } }, h('i', { class: 'rx-chevron' }))
  const tabs = h('div', { class: 'rx-tabs', role: 'tablist' }, Object.entries(KINDS).map(([name, { title, all }]) => h('button', { type: 'button', role: 'tab', 'data-kind': name, onclick: () => open(name) }, title, h('small', {}, all.length))))
  const search = h('input', { type: 'search', class: 'rx-input', maxLength: 50, oninput: () => list() })
  const animated = h('button', { type: 'button', class: 'rx-decor-animated', 'aria-pressed': 'false', title: 'Play every frame in the list', onclick: () => { moving = !moving; animated.setAttribute('aria-pressed', moving); list() } }, 'Animated')
  const used = new Set(PLATES.map(entry => entry[2]))
  const colors = h('div', { class: 'rx-decor-colors', role: 'group', 'aria-label': 'Color' }, [null, ...Object.keys(COLORS).filter(name => used.has(name))].map(name =>
    h('button', { type: 'button', 'data-color': name ?? 'all', 'aria-label': name ? name[0].toUpperCase() + name.slice(1) : 'All colors', title: name ?? 'All colors', style: name && `background:${COLORS[name]}`, onclick: () => { color = name; list() } })))
  const count = h('p', { class: 'rx-hint', role: 'status' }), grid = h('div')
  const save = h('button', { type: 'button', class: 'rx-btn primary', onclick: async () => {
    save.disabled = true
    try {
      const saved = await api('/api/ronovi/settings/decorations', chosen)
      box.close()
      toast('Profile decorations saved')
      done(saved)
    } catch (err) { toast(err.message, true); save.disabled = false }
  } }, 'Save')

  function pick(id) {
    chosen[kind] = id
    show[kind]()
    for (const tile of grid.querySelectorAll('button')) tile.setAttribute('aria-pressed', (tile.dataset.id || null) === id)
    changed()
  }
  const changed = () => { save.disabled = Object.keys(wearing).every(name => wearing[name] === chosen[name]) }

  const lazy = (src, className) => h('img', { loading: 'lazy', alt: '', class: className, src })
  const looks = {
    frame(item) {
      const { url, still } = frame(item.id), image = lazy(moving ? url : still, 'rx-frame')
      return { node: h('span', { class: 'rx-head' }, picture(me.picture.head), image), hover: on => { if (!moving) image.src = on ? url : still } }
    },
    plate: item => ({ node: [lazy(plate(item.id).still), h('b', {}, me.displayName)] }),
    effect: item => ({ node: lazy(effect(item.id).thumbnail) }),
  }
  function tile(item) {
    const { node, hover } = item ? looks[kind](item) : { node: h('i', { class: 'rx-none' }) }
    return h('button', { type: 'button', 'data-id': item?.id ?? '', 'aria-pressed': chosen[kind] === (item?.id ?? null), title: item?.name ?? 'None', onclick: () => pick(item?.id ?? null), onpointerenter: hover && (() => hover(true)), onpointerleave: hover && (() => hover(false)) },
      h('span', { class: 'rx-decor-art' }, node, item && wearing[kind] === item.id && h('em', {}, 'Wearing')), h('span', { class: 'rx-decor-name' }, item?.name ?? 'None'))
  }
  function list() {
    const { all, one } = KINDS[kind], text = search.value.trim().toLowerCase()
    const found = all.filter(item => item.words.toLowerCase().includes(text) && (kind !== 'plate' || !color || item.color === color)), everything = found.length === all.length
    count.textContent = everything ? `${all.length} ${one}` : found.length ? `${found.length} result${found.length === 1 ? '' : 's'}` : 'Nothing found. Try another word or color.'
    grid.className = `rx-decor-grid ${kind}s`
    grid.replaceChildren(...[everything && tile(null), ...found.map(tile)].filter(Boolean))
    grid.scrollTop = 0
    for (const dot of colors.children) dot.setAttribute('aria-pressed', dot.dataset.color === (color ?? 'all'))
  }
  function open(name) {
    kind = name
    search.value = ''
    search.placeholder = `Search ${KINDS[kind].one}`
    search.setAttribute('aria-label', search.placeholder)
    animated.hidden = kind !== 'frame'
    colors.hidden = kind !== 'plate'
    for (const tab of tabs.children) tab.setAttribute('aria-selected', tab.dataset.kind === kind)
    list()
  }

  const box = dialog('Profile decorations', backdrop, h('p', { class: 'rx-decor-about' }, 'Stand out with an avatar frame, a nameplate and a profile effect.'), preview, fold, tabs,
    h('div', { class: 'rx-decor-tools' }, search, animated, colors), count, grid,
    h('div', { class: 'rx-buttons' }, save, h('button', { type: 'button', class: 'rx-btn', onclick: () => box.close() }, 'Cancel')))
  box.classList.add('rx-decor')
  box.addEventListener('close', () => stop?.())
  for (const draw of Object.values(show)) draw()
  open('frame')
  changed()
}
