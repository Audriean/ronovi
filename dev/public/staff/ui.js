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
  const send = () => fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify(body),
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

export function field(label, name, { type = 'text', options, ...rest } = {}, hint) {
  const control = options
    ? h('select', { name, ...rest }, options.map(o => h('option', { value: o.value }, o.label)))
    : h(type === 'textarea' ? 'textarea' : 'input', { name, ...type !== 'textarea' && { type }, required: true, ...rest })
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
