import { api, button, confirmBox, credits, dialog, empty, field, form, full, h, section, table, toast } from './ui.js'

const when = at => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const capital = text => text.charAt(0).toUpperCase() + text.slice(1)
const stat = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, full(value)))
const badge = (text, tone = '') => h('span', { class: 'state ' + tone }, text)
const activityTable = rows => table(['When', 'Staff', 'Action', 'Player', 'Details'], rows.map(r => [when(r.createdAt), r.staff, capital(r.action), r.target, r.details]))
const noActivity = () => empty('No activity yet.')

function ask(title, fields, action, submit) {
  const box = dialog(title, form(fields, async values => { await submit(values); box.close() }, action))
}

const messageFields = () => [
  field('Subject', 'subject', { maxLength: 256 }),
  field('Message', 'body', { type: 'textarea', maxLength: 10000, rows: 6 }, 'It arrives in their Messages from Rovix.'),
]
const announce = () => ask('Message everyone', messageFields(), 'Send to everyone', async values => {
  const { sent } = await api('/api/staff/announcement', values)
  toast(`Sent to ${sent.toLocaleString()} player${sent === 1 ? '' : 's'}`)
})

async function overview() {
  const o = await api('/api/staff/overview')
  return [
    h('div', { class: 'staff-bar' }, button('Message everyone', announce)),
    h('dl', { class: 'facts stats' }, stat('Players', o.players), stat('New today', o.newToday), stat('Discord linked', o.discordLinked), stat('Staff', o.staff), stat('Active bans', o.activeBans)),
    section('Latest activity', o.recent.length ? activityTable(o.recent) : noActivity(), o.recent.length > 0 && '#activity'),
  ]
}

async function players() {
  const list = h('div', { class: 'people' })
  let query = ''
  const load = async () => {
    const { players } = await api('/api/staff/players?q=' + encodeURIComponent(query))
    list.replaceChildren(...players.length ? players.map(card) : [empty('No players found.')])
  }
  const act = async (user, operation, values, done) => {
    await api(`/api/staff/players/${user.id}/${operation}`, values)
    toast(done)
    await load()
  }

  function manage(user) {
    const item = (label, action) => button(label, async () => { box.close(); await action() })
    const box = dialog(user.username, h('div', { class: 'staff-actions' },
      item('Give or take credits', () => ask('Change credits', [
        field('Amount', 'amount', { type: 'number', step: 1 }, 'Use a negative number to take credits away.'),
        field('Reason', 'reason', { maxLength: 200 }, 'Shown in their transactions.'),
      ], 'Change credits', v => act(user, 'credits', v, 'Balance updated'))),
      item('Change name', () => ask('Change name', [
        field('Username', 'username', { maxLength: 20, value: user.username }),
        field('Display name', 'displayName', { maxLength: 20, value: user.displayName }),
      ], 'Save', v => act(user, 'rename', v, 'Name changed'))),
      item(user.verified ? 'Remove verified badge' : 'Give verified badge', () => act(user, 'verified', { on: !user.verified }, 'Badge updated')),
      item('Donator tier', () => ask('Donator tier', [
        field('Tier', 'tier', { options: ['None', 'Donator', 'Fly Donator', 'Sky Donator', 'High Donator', 'Insane Donator', 'Godly Donator'].map((label, value) => ({ value, label })) }, `Now: ${user.tier || 'none'}. Reaching a tier for the first time also gives its credits.`),
      ], 'Save', v => act(user, 'tier', v, 'Tier updated'))),
      item('Send message', () => ask(`Message ${user.username}`, messageFields(), 'Send', v => act(user, 'message', v, 'Message sent'))),
      user.twoStep !== 'none' && item('Reset two-step', () => ask('Reset two-step', [
        field('Reason', 'reason', { maxLength: 200 }, 'Only do this after checking it is really them.'),
      ], 'Reset', v => act(user, 'reset-two-step', v, 'Two-step reset'))),
      user.ban
        ? item('Lift ban', () => act(user, 'lift-ban', {}, 'Ban lifted'))
        : item('Warn or ban', () => ask(`Warn or ban ${user.username}`, [
          field('Action', 'kind', { options: [{ value: 'Warning', label: 'Warning' }, { value: 'Ban', label: 'Ban for a number of days' }, { value: 'Terminate', label: 'Close account permanently' }] }),
          field('Ban length in days', 'days', { type: 'number', min: 1, max: 3650, value: 1 }, 'Only used for a timed ban.'),
          field('Reason', 'reason', { maxLength: 200 }, 'The player sees this when a ban stops them logging in.'),
        ], 'Apply', v => act(user, 'moderate', v, 'Action applied'))),
      item(user.isStaff ? 'Remove staff access' : 'Make staff', async () => {
        const text = user.isStaff ? `${user.username} will no longer be able to open this panel.` : `${user.username} will be able to ban players, change credits and make other people staff.`
        if (await confirmBox(user.isStaff ? 'Remove staff access' : 'Make staff', text, user.isStaff ? 'Remove access' : 'Make staff')) await act(user, 'staff', { on: !user.isStaff }, 'Staff access updated')
      })))
  }

  const card = user => h('div', { class: 'person' },
    h('span', { class: 'person-name' }, h('b', {}, user.displayName), h('small', {}, `@${user.username} · member ${user.id}${user.discordName ? ` · Discord ${user.discordName}` : ''}`)),
    credits(user.credits),
    user.verified && badge('Verified', 'good'), user.isStaff && badge('Staff', 'blue'),
    user.ban && badge(user.ban.expiresAt ? `Banned until ${when(user.ban.expiresAt)}` : 'Closed', 'bad'),
    button('Manage', () => manage(user)))

  await load()
  const search = h('form', { class: 'search inline', role: 'search', onsubmit: event => {
    event.preventDefault()
    query = event.currentTarget.elements.q.value.trim()
    load().catch(err => toast(err.message, true))
  } }, h('input', { name: 'q', type: 'search', maxLength: 50, placeholder: 'Search players', 'aria-label': 'Search by username, Discord name or member number' }))
  return [h('div', { class: 'staff-bar' }, search), list]
}

async function activity() {
  const rows = (await api('/api/staff/activity')).activity
  return [rows.length ? activityTable(rows) : noActivity()]
}

const TABS = [['', 'Overview', overview], ['players', 'Players', players], ['activity', 'Activity', activity]]
const body = document.querySelector('.staff-body')
const nav = document.querySelector('.tabs')
let latest = 0

async function show() {
  const turn = ++latest
  const tab = TABS.find(t => t[0] === location.hash.slice(1)) ?? TABS[0]
  nav.replaceChildren(...TABS.map(t => h('a', { href: '#' + t[0], 'aria-current': t === tab ? 'page' : null }, t[1])))
  document.title = `${tab[1]} · Rovix staff`
  body.classList.add('busy')
  let content
  try { content = await tab[2]() } catch (err) { content = [empty(err.message)] }
  if (turn !== latest) return
  body.classList.remove('busy')
  body.replaceChildren(...content)
}
addEventListener('hashchange', show)
show()
