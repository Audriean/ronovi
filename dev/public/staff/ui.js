import { icon } from './icons.js'

export function h(tag, props, ...kids) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue
    if (key === 'class') node.className = value
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else if (key in node && key !== 'list' && key !== 'form') node[key] = value
    else node.setAttribute(key, value)
  }
  node.append(...kids.flat().filter(kid => kid != null && kid !== false))
  return node
}

export const full = n => Number(n || 0).toLocaleString('en')

let csrf = ''
export async function api(path, body) {
  const file = body instanceof Blob
  const send = () => fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': file ? 'application/octet-stream' : 'application/json', 'x-csrf-token': csrf }, body: file ? body : JSON.stringify(body),
  })
  let res
  try {
    res = await send()
    const next = res.headers.get('x-csrf-token')
    if (res.status === 403 && next && next !== csrf) { csrf = next; res = await send() }
  } catch {
    throw new Error("Can't reach Rovix. Check that the server is running, then try again.")
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.errors?.[0]?.message || `Something went wrong (${res.status}).`)
  return data
}

export function toast(text, bad) {
  const node = h('div', { class: 'toast' + (bad ? ' bad' : '') }, text)
  document.querySelector('#toasts').append(node)
  setTimeout(() => node.remove(), 4200)
}

export function button(label, onclick) {
  const node = h('button', { type: 'button', class: 'btn' }, label)
  node.addEventListener('click', async () => {
    node.disabled = true
    try { await onclick() } catch (err) { toast(err.message, true) } finally { node.disabled = false }
  })
  return node
}

// A menu that opens under a button. It sits above dialogs and closes on Escape or a click elsewhere.
function openUnder(anchor, list) {
  const { left, bottom, top, width } = anchor.getBoundingClientRect(), room = innerHeight - bottom - 16
  list.style.minWidth = `${width}px`
  list.showPopover()
  const up = room < Math.min(list.offsetHeight, 200) && top > room
  list.style.maxHeight = `${Math.max(120, up ? top - 16 : room)}px`
  list.style.top = `${up ? Math.max(8, top - 6 - list.offsetHeight) : bottom + 6}px`
  list.style.left = `${Math.max(8, Math.min(left, innerWidth - list.offsetWidth - 8))}px`
}
function moveWith(list, event) {
  const options = [...list.querySelectorAll('button')], at = options.indexOf(document.activeElement)
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: options.length - 1 }[event.key]
  if (to === undefined) return
  event.preventDefault()
  options[(to + options.length) % options.length].focus()
}
let opened = 0
function popover(anchor, list) {
  anchor.setAttribute('aria-expanded', 'false')
  list.popover = 'auto'
  list.id = `choice-${++opened}`
  anchor.popoverTargetElement = list
  anchor.addEventListener('click', event => { event.preventDefault(); if (anchor.getAttribute('aria-expanded') === 'false') openUnder(anchor, list); else list.hidePopover() })
  anchor.addEventListener('keydown', event => { if (/^Arrow(Up|Down)$/.test(event.key)) { event.preventDefault(); openUnder(anchor, list) } })
  list.addEventListener('keydown', event => moveWith(list, event))
  list.addEventListener('toggle', event => {
    const open = event.newState === 'open'
    anchor.setAttribute('aria-expanded', open)
    if (open) (list.querySelector('[aria-selected=true]') ?? list.querySelector('button'))?.focus()
    else if (list.contains(document.activeElement)) anchor.focus()
  })
  const close = event => { if (list.matches(':popover-open') && !list.contains(event.target)) list.hidePopover() }
  addEventListener('scroll', close, { capture: true, passive: true })
}

export function choice({ name = '', label, value, options, onchange, disabled = false }) {
  const input = h('input', { type: 'hidden', name })
  const text = h('span', {})
  const anchor = h('button', { type: 'button', class: 'choice', role: 'combobox', 'aria-haspopup': 'listbox', 'aria-label': label, disabled }, text, h('i', { class: 'choice-arrow', 'aria-hidden': 'true' }))
  const buttons = options.map(option => h('button', { type: 'button', role: 'option', onclick: () => { list.hidePopover(); if (input.value !== String(option.value)) { pick(option); onchange?.(option.value) } } }, option.label))
  const list = h('div', { class: 'choice-list', role: 'listbox', 'aria-label': label }, buttons)
  function pick(option) {
    input.value = option.value
    text.textContent = option.label
    buttons.forEach((button, i) => button.setAttribute('aria-selected', options[i] === option))
  }
  pick(options.find(option => String(option.value) === String(value)) ?? options[0])
  popover(anchor, list)
  return h('span', { class: 'choice-box' }, input, anchor, list)
}

export function menu(anchor, items) {
  const list = h('div', { class: 'choice-list', role: 'menu' }, items.filter(Boolean).map(([label, action]) => h('button', { type: 'button', role: 'menuitem', onclick: async () => {
    list.hidePopover()
    try { await action() } catch (err) { toast(err.message, true) }
  } }, label)))
  anchor.setAttribute('aria-haspopup', 'menu')
  popover(anchor, list)
  return h('span', { class: 'choice-box' }, anchor, list)
}

export function field(label, name, { type = 'text', options, ...rest } = {}, hint) {
  if (options) return h('div', { class: 'field' }, h('span', {}, label), choice({ name, label, options, ...rest }), hint && h('small', {}, hint))
  const control = h(type === 'textarea' ? 'textarea' : 'input', { name, ...type !== 'textarea' && { type }, required: true, ...rest })
  return h('label', { class: 'field' }, h('span', {}, label), control, hint && h('small', {}, hint))
}

export function form(fields, submit, label) {
  const error = h('div', { class: 'form-error', role: 'alert' })
  const save = h('button', { type: 'submit', class: 'btn primary' }, label)
  const node = h('form', { class: 'form' }, fields, error, save)
  node.addEventListener('submit', async event => {
    event.preventDefault()
    save.disabled = true
    error.textContent = ''
    try { await submit(Object.fromEntries(new FormData(node))) } catch (err) { error.textContent = err.message } finally { save.disabled = false }
  })
  return node
}

export function dialog(title, ...body) {
  const node = h('dialog', { class: 'dialog', 'aria-label': title })
  node.append(h('header', {}, h('h2', {}, title), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', onclick: () => node.close() }, icon('close'))), ...body.flat().filter(Boolean))
  node.addEventListener('close', () => node.remove())
  node.addEventListener('click', event => { if (event.target === node) node.close() })
  document.body.append(node)
  node.showModal()
  return node
}

export function confirmBox(title, text, action) {
  return new Promise(done => {
    let ok = false
    const node = dialog(title, h('p', { class: 'dialog-body' }, text), h('div', { class: 'actions end' },
      h('button', { type: 'button', class: 'btn', onclick: () => node.close() }, 'Cancel'),
      h('button', { type: 'button', class: 'btn primary', onclick: () => { ok = true; node.close() } }, action)))
    node.addEventListener('close', () => done(ok))
  })
}

export const credits = n => h('span', { class: 'credits', title: 'Credits' }, icon('credits'), full(n))

export function section(title, content, more) {
  return h('section', { class: 'section' }, h('div', { class: 'section-head' }, h('h2', {}, title), more && h('a', { class: 'see-all', href: more }, 'See all')), content)
}
export const empty = text => h('p', { class: 'empty' }, text)

export const table = (columns, rows) => h('div', { class: 'table-wrap' }, h('table', {},
  h('thead', {}, h('tr', {}, columns.map(c => h('th', { scope: 'col' }, c)))),
  h('tbody', {}, rows.map(row => h('tr', {}, row.map(cell => h('td', {}, cell)))))))
