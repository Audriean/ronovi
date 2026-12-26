import { api, button, choice, confirmBox, credits, dialog, empty, field, form, full, h, menu, section, table, toast } from './ui.js'

const when = at => at ? new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never'
const day = at => new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
const capital = text => text.charAt(0).toUpperCase() + text.slice(1)
const badge = (text, tone = '') => h('span', { class: 'state ' + tone }, text)
const playerLink = (id, name) => h('a', { class: 'link', href: `#players/${id}` }, name)
const TIERS = ['None', 'Donator', 'Fly Donator', 'Sky Donator', 'High Donator', 'Insane Donator', 'Godly Donator']
const face = (user, size = '') => h('span', { class: `face ${size}` }, user.head && h('img', { src: user.head, alt: '' }), user.online && h('i', { title: 'Online' }))
const heading = (title, ...actions) => h('div', { class: 'page-head' }, h('h1', {}, title), h('div', { class: 'row' }, actions))

function ask(title, fields, action, submit) {
  const box = dialog(title, form(fields, async values => { await submit(values); box.close() }, action))
}
const reason = hint => field('Reason', 'reason', { maxLength: 200 }, hint)
// Looks things up while typing, and drops answers that arrive after a newer one.
function searchBox(label, change, value = '') {
  let timer
  const input = h('input', { type: 'search', maxLength: 50, placeholder: label, 'aria-label': label, value, oninput: () => { clearTimeout(timer); timer = setTimeout(() => change(input.value.trim()), 250) } })
  return h('div', { class: 'search' }, input)
}
function live(load, draw) {
  const box = h('div', { class: 'stack' })
  let turn = 0
  const refresh = async () => {
    const mine = ++turn
    box.classList.add('busy')
    try {
      const nodes = draw(await load())
      if (mine === turn) box.replaceChildren(...[nodes].flat().filter(Boolean))
    } catch (err) { if (mine === turn) box.replaceChildren(empty(err.message)) } finally { if (mine === turn) box.classList.remove('busy') }
  }
  refresh()
  return { box, refresh }
}

const activityTable = rows => table(['When', 'Staff', 'Action', 'Player', 'Details'], rows.map(r => [when(r.createdAt), r.staff, capital(r.action), playerLink(r.targetId, r.target), r.details]))
const messageFields = () => [
  field('Subject', 'subject', { maxLength: 256 }),
  field('Message', 'body', { type: 'textarea', maxLength: 10000, rows: 6 }, 'It arrives in their Messages from Rovix.'),
]

/* Dashboard */
function signupChart(days) {
  const top = Math.max(4, ...days.map(d => d.count)), step = Math.ceil(top / 4), max = step * 4
  const name = d => new Date(d.day + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const tip = h('div', { class: 'chart-tip', hidden: true })
  const bars = days.map((d, i) => {
    const text = `${name(d)}: ${d.count} sign-up${d.count === 1 ? '' : 's'}`
    const show = () => { tip.textContent = text; tip.style.left = `${(i + .5) / days.length * 100}%`; tip.hidden = false }
    return h('div', { class: 'chart-day', tabIndex: 0, role: 'img', 'aria-label': text, onpointerenter: show, onfocus: show, onpointerleave: () => { tip.hidden = true }, onblur: () => { tip.hidden = true } },
      h('div', { class: 'chart-track' }, d.count > 0 && h('i', { style: `height:${d.count / max * 100}%` })), h('small', {}, i % 2 === 1 ? name(d) : ''))
  })
  return h('div', { class: 'chart' }, h('div', { class: 'chart-scale', 'aria-hidden': 'true' }, [4, 3, 2, 1, 0].map(n => h('small', {}, full(n * step)))), h('div', { class: 'chart-plot' }, bars, tip))
}
function rendererState(r) {
  if (!r.configured) return ['Off', 'bad', 'RENDER_KEY is not set on the site.']
  return r.connected ? ['Connected', 'good', `Last drawing took ${r.seconds.toFixed(1)} s`] : ['Not connected', 'bad', r.seen ? `Last seen ${when(r.seen)}` : 'It has never connected.']
}
const stat = (label, value, href) => h(href ? 'a' : 'div', { class: 'stat', ...href && { href } }, h('span', {}, label), h('strong', {}, full(value)))

async function dashboard() {
  const o = await api('/api/staff/overview'), [state, tone, note] = rendererState(o.renderer)
  return [
    heading('Dashboard'),
    h('div', { class: 'stats' }, stat('Players', o.players, '#players'), stat('Online now', o.online), stat('New today', o.newToday), stat('Active bans', o.activeBans, '#moderation'), stat('Discord linked', o.discordLinked),
      stat('Staff', o.staff), stat('Communities', o.communities, '#communities'), stat('Credits held by players', o.credits), stat('Items owned', o.items)),
    h('div', { class: 'split' },
      h('section', { class: 'card' }, h('h2', {}, 'Sign-ups, last 14 days'), signupChart(o.signups)),
      h('section', { class: 'card' }, h('h2', {}, 'Avatar program'), badge(state, tone), h('p', { class: 'soft' }, note), h('p', {}, `${full(o.renderer.drawn)} drawn, ${full(o.renderer.waiting)} waiting, ${full(o.renderer.failed)} failed`), h('a', { class: 'see-all', href: '#avatars' }, 'Open avatars'))),
    section('Newest players', h('div', { class: 'people' }, o.newest.map(personRow)), '#players'),
    section('Latest activity', o.recent.length ? activityTable(o.recent) : empty('No activity yet.'), '#activity'),
  ]
}

/* Players */
const tags = user => [user.verified && badge('Verified', 'good'), user.isStaff && badge('Staff', 'blue'), user.tier > 0 && badge(TIERS[user.tier]), user.ban && badge(user.ban.expiresAt ? `Banned until ${when(user.ban.expiresAt)}` : 'Closed', 'bad')]
const personRow = user => h('a', { class: 'person', href: `#players/${user.id}` }, face(user),
  h('span', { class: 'person-name' }, h('b', {}, user.displayName), h('small', {}, `@${user.username} · member ${user.id}${user.discordName ? ` · Discord ${user.discordName}` : ''}`)), h('span', { class: 'row' }, tags(user)), credits(user.credits))

const filters = { q: '', filter: 'all', order: 'newest', skip: 0 }
async function players() {
  const list = live(() => api('/api/staff/players?' + new URLSearchParams(filters)), data => [
    h('p', { class: 'soft' }, `${full(data.total)} player${data.total === 1 ? '' : 's'}`),
    data.players.length ? h('div', { class: 'people' }, data.players.map(personRow)) : empty('No players found.'),
    data.total > data.page && h('div', { class: 'row' }, filters.skip > 0 && button('Previous', () => change({ skip: filters.skip - data.page })), filters.skip + data.page < data.total && button('Next', () => change({ skip: filters.skip + data.page }))),
  ])
  const change = values => { Object.assign(filters, { skip: 0 }, values); return list.refresh() }
  return [heading('Players'), h('div', { class: 'filters' }, searchBox('Name, Discord or member number', q => change({ q }), filters.q),
    choice({ label: 'Show', value: filters.filter, options: [['all', 'All players'], ['staff', 'Staff'], ['verified', 'Verified'], ['donators', 'Donators'], ['banned', 'Banned'], ['discord', 'Discord linked']].map(([value, label]) => ({ value, label })), onchange: filter => change({ filter }) }),
    choice({ label: 'Order', value: filters.order, options: [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['credits', 'Most credits'], ['name', 'Name A to Z']].map(([value, label]) => ({ value, label })), onchange: order => change({ order }) })), list.box]
}

let playerTab = 'Moderation'
async function player(id) {
  const user = await api(`/api/staff/players/${id}`)
  const act = async (operation, values = {}, done = 'Done') => { await api(`/api/staff/players/${id}/${operation}`, values); toast(done); await show() }
  const more = h('button', { type: 'button', class: 'btn' }, 'More')
  const moderate = () => ask(`Warn or ban ${user.username}`, [
    field('Action', 'kind', { options: [{ value: 'Warning', label: 'Warning' }, { value: 'Ban', label: 'Ban for a number of days' }, { value: 'Terminate', label: 'Close account permanently' }] }),
    field('Ban length in days', 'days', { type: 'number', min: 1, max: 3650, value: 1 }, 'Only used for a timed ban.'), reason('The player sees this when a ban stops them logging in.'),
  ], 'Apply', values => act('moderate', values, 'Action applied'))
  const actions = [
    button('Credits', () => ask('Change credits', [field('Amount', 'amount', { type: 'number', step: 1 }, 'Use a negative number to take credits away.'), reason('Shown in their transactions.')], 'Change credits', values => act('credits', values, 'Balance updated'))),
    button('Message', () => ask(`Message ${user.username}`, messageFields(), 'Send', values => act('message', values, 'Message sent'))),
    button('Give item', () => ask('Give item', [field('Item number', 'id', { inputMode: 'numeric', pattern: '\\d+' }, 'The number in its marketplace address.'), field('Kind', 'type', { options: [{ value: 'Asset', label: 'Item' }, { value: 'Bundle', label: 'Bundle' }] })], 'Give', values => act('give-item', values, 'Item given'))),
    user.ban ? button('Lift ban', () => act('lift-ban', {}, 'Ban lifted')) : button('Warn or ban', moderate),
    menu(more, [
      ['Change name', () => ask('Change name', [field('Username', 'username', { maxLength: 20, value: user.username }), field('Display name', 'displayName', { maxLength: 20, value: user.displayName })], 'Save', values => act('rename', values, 'Name changed'))],
      [user.verified ? 'Remove verified badge' : 'Give verified badge', () => act('verified', { on: !user.verified }, 'Badge updated')],
      ['Donator tier', () => ask('Donator tier', [field('Tier', 'tier', { value: user.tier, options: TIERS.map((label, value) => ({ value, label })) }, 'Reaching a tier for the first time also gives its credits.')], 'Save', values => act('tier', values, 'Tier updated'))],
      ['Redraw avatar', () => act('redraw', {}, 'Avatar will be drawn again')],
      user.background && ['Remove background', () => act('remove-background', {}, 'Background removed')],
      ['Clear bio, status and background', () => ask('Clear profile', [reason('Only staff see this.')], 'Clear', values => act('clear-profile', values, 'Profile cleared'))],
      user.twoStep !== 'none' && ['Reset two-step', () => ask('Reset two-step', [reason('Only do this after checking it is really them.')], 'Reset', values => act('reset-two-step', values, 'Two-step reset'))],
      ['Log out everywhere', async () => { if (await confirmBox('Log out everywhere', `${user.username} will have to log in again on every device.`, 'Log out')) await act('end-sessions', {}, 'Logged out everywhere') }],
      [user.isStaff ? 'Remove staff access' : 'Make staff', async () => {
        const text = user.isStaff ? `${user.username} will no longer be able to open this panel.` : `${user.username} will be able to ban players, change credits and make other people staff.`
        if (await confirmBox(user.isStaff ? 'Remove staff access' : 'Make staff', text, user.isStaff ? 'Remove access' : 'Make staff')) await act('staff', { on: !user.isStaff }, 'Staff access updated')
      }],
    ]),
  ]
  const fact = (label, value) => h('div', {}, h('dt', {}, label), h('dd', {}, value))
  const views = {
    Moderation: () => user.moderations.length ? table(['When', 'Action', 'Until', 'Status', 'Reason'], user.moderations.map(m => [when(m.createdAt), m.kind, m.kind === 'Warning' ? '' : m.expiresAt ? when(m.expiresAt) : 'Forever', m.liftedAt ? 'Lifted' : m.kind === 'Warning' ? '' : m.expiresAt && m.expiresAt < Date.now() ? 'Ended' : 'Active', m.reason])) : empty('No warnings or bans.'),
    Inventory: () => user.inventory.length ? h('div', { class: 'list' }, user.inventory.map(item => h('div', {}, h('span', {}, h('a', { class: 'link', href: `/${item.type === 'Bundle' ? 'bundles' : 'catalog'}/${item.id}/item` }, item.name), h('small', {}, `${item.type === 'Bundle' ? 'Bundle' : 'Item'} ${item.id} · ${day(item.createdAt)}`)),
      button('Take', async () => { if (await confirmBox('Take item', `Take ${item.name} from ${user.username}? Credits aren't returned.`, 'Take')) await act('take-item', { type: item.type, id: item.id }, 'Item taken') })))) : empty('No items.'),
    Transactions: () => user.transactions.length ? table(['When', 'Amount', 'Kind', 'Description'], user.transactions.map(t => [when(t.createdAt), full(t.amount), t.kind, t.description])) : empty('No transactions.'),
    Communities: () => user.communities.length ? table(['Community', 'Members', 'Role'], user.communities.map(c => [h('a', { class: 'link', href: `/communities/${c.id}` }, c.name), full(c.members), c.role])) : empty('Not in any community.'),
    'Staff history': () => user.history.length ? table(['When', 'Staff', 'Action', 'Details'], user.history.map(a => [when(a.createdAt), a.staff, capital(a.action), a.details])) : empty('No staff actions.'),
  }
  const view = h('div', { class: 'stack' }), tabs = h('nav', { class: 'tabs' })
  const draw = () => {
    tabs.replaceChildren(...Object.keys(views).map(name => h('button', { type: 'button', 'aria-current': name === playerTab ? 'page' : null, onclick: () => { playerTab = name; draw() } }, name)))
    view.replaceChildren(views[playerTab]())
  }
  draw()
  return [
    h('a', { class: 'see-all', href: '#players' }, 'All players'),
    h('div', { class: 'profile' }, face(user, 'large'), h('div', { class: 'person-name' }, h('h1', {}, user.displayName), h('small', {}, `@${user.username} · member ${user.id}`), h('span', { class: 'row' }, tags(user))), h('a', { class: 'btn', href: `/users/${user.id}/profile` }, 'View profile')),
    h('div', { class: 'row' }, actions),
    h('dl', { class: 'facts' }, fact('Credits', full(user.credits)), fact('Joined', day(user.createdAt)), fact('Last seen', user.online ? 'Online now' : when(user.lastSeen)), fact('Devices logged in', full(user.sessions)), fact('Friends', full(user.friends)), fact('Items', full(user.items)),
      fact('Discord', user.discordName ?? 'Not linked'), fact('Two-step', { none: 'Off', discord: 'Discord', app: 'Authenticator app' }[user.twoStep] ?? user.twoStep)),
    (user.status || user.about) && h('section', { class: 'card' }, user.status && h('p', {}, h('b', {}, 'Status: '), user.status), user.about && h('p', { class: 'text' }, user.about)),
    tabs, view,
  ]
}

/* Everything else */
async function moderation() {
  const { records } = await api('/api/staff/moderation'), box = h('div', {})
  const draw = active => { const rows = records.filter(r => !active || r.active); box.replaceChildren(rows.length ? table(['When', 'Player', 'Action', 'Until', 'Status', 'Reason'], rows.map(r => [when(r.createdAt), playerLink(r.userId, r.username), r.kind, r.kind === 'Warning' ? '' : r.expiresAt ? when(r.expiresAt) : 'Forever', r.active ? badge('Active', 'bad') : r.liftedAt ? 'Lifted' : '', r.reason])) : empty(active ? 'Nobody is banned.' : 'No warnings or bans yet.')) }
  draw(false)
  return [heading('Moderation'), h('div', { class: 'filters' }, choice({ label: 'Show', value: 'all', options: [{ value: 'all', label: 'All warnings and bans' }, { value: 'active', label: 'Active bans' }], onchange: value => draw(value === 'active') })), box]
}

async function communities() {
  let q = '', posted = ''
  const run = async (path, body, done, list) => { await api('/api/staff/' + path, body); toast(done); await list.refresh() }
  const list = live(() => api('/api/staff/communities?q=' + encodeURIComponent(q)), data => data.communities.length ? h('div', { class: 'list' }, data.communities.map(c => h('div', {},
    h('span', {}, h('a', { class: 'link', href: `/communities/${c.id}` }, c.name), h('small', {}, `${full(c.members)} member${c.members === 1 ? '' : 's'} · ${c.owner ? `owned by ${c.owner}` : 'run by staff'} · ${day(c.createdAt)}`)), c.verified && badge('Verified', 'good'),
    button(c.verified ? 'Remove badge' : 'Verify', () => run('communities/verify', { id: c.id, on: !c.verified }, 'Badge updated', list)),
    !c.official && button('Delete', () => ask(`Delete ${c.name}`, [reason('Its posts and members go with it.')], 'Delete', values => run('communities/delete', { id: c.id, ...values }, 'Community deleted', list)))))) : empty('No communities found.'))
  const posts = live(() => api('/api/staff/posts?q=' + encodeURIComponent(posted)), data => data.posts.length ? h('div', { class: 'list' }, data.posts.map(p => h('div', {},
    h('span', {}, h('span', { class: 'text' }, p.text), h('small', {}, playerLink(p.userId, p.username), ` in ${p.community} · ${when(p.createdAt)}`)), button('Delete', async () => { if (await confirmBox('Delete post', "This can't be undone.", 'Delete')) await run('posts/delete', { id: p.id }, 'Post deleted', posts) })))) : empty('No posts found.'))
  return [heading('Communities'), h('p', { class: 'soft' }, 'To edit one, open it: staff can change every community.'), h('div', { class: 'filters' }, searchBox('Search communities', value => { q = value; list.refresh() })), list.box,
    section('Latest posts', h('div', { class: 'stack' }, h('div', { class: 'filters' }, searchBox('Search posts', value => { posted = value; posts.refresh() })), posts.box))]
}

async function messages() {
  return [heading('Messages'), h('section', { class: 'card narrow' }, h('h2', {}, 'Message everyone'), form(messageFields(), async values => {
    if (!await confirmBox('Message everyone', 'Every player gets this in their Messages.', 'Send')) return
    const { sent } = await api('/api/staff/announcement', values)
    toast(`Sent to ${full(sent)} player${sent === 1 ? '' : 's'}`)
    await show()
  }, 'Send to everyone')), h('p', { class: 'soft' }, 'To message one player, open them under Players.')]
}

async function backgrounds() {
  const { backgrounds } = await api('/api/staff/backgrounds')
  return [heading('Backgrounds'), backgrounds.length ? h('div', { class: 'tiles' }, backgrounds.map(b => h('figure', {}, b.video ? h('video', { src: b.url, muted: true, loop: true, playsInline: true, preload: 'metadata', controls: true }) : h('img', { src: b.url, alt: `Background of ${b.username}`, loading: 'lazy' }),
    h('figcaption', {}, h('span', {}, playerLink(b.userId, b.username), h('small', {}, `${b.type.split('/')[1].toUpperCase()} · ${(b.size / 1048576).toFixed(1)} MB`)), button('Remove', async () => { await api(`/api/staff/players/${b.userId}/remove-background`, {}); toast('Background removed'); await show() }))))) : empty('Nobody has a background yet.')]
}

async function avatars() {
  const r = await api('/api/staff/avatars'), [state, tone, note] = rendererState(r)
  return [heading('Avatars', button('Refresh', show), r.failed > 0 && button('Try failed ones again', async () => { const { changed } = await api('/api/staff/avatars/retry', {}); toast(`${changed} will be tried again`); await show() })),
    h('section', { class: 'card' }, h('h2', {}, 'Avatar program'), badge(state, tone), h('p', { class: 'soft' }, note)),
    h('div', { class: 'stats' }, stat('Drawn', r.drawn), stat('Waiting', r.waiting), stat('Failed', r.failed)),
    section('Not drawn yet', r.stuck.length ? table(['Player', 'Tries', 'Since'], r.stuck.map(u => [playerLink(u.id, u.username), full(u.tries), when(u.createdAt)])) : empty('Every avatar is drawn.'))]
}

async function site() {
  const [{ links }, { notice }] = await Promise.all([api('/api/staff/downloads'), api('/api/staff/overview')])
  return [heading('Site'),
    h('section', { class: 'card narrow' }, h('h2', {}, 'Notice'), form([field('Text', 'text', { type: 'textarea', maxLength: 200, rows: 3, value: notice, required: false }, 'Shown in a bar on top of every page. Leave it empty to remove it.')], async values => { await api('/api/staff/notice', values); toast('Notice saved') }, 'Save notice')),
    h('section', { class: 'card narrow' }, h('h2', {}, 'Downloads'), form([['windows', 'Windows'], ['android', 'Android'], ['ios', 'iOS'], ['studio', 'Studio']].map(([key, label]) => field(label, key, { type: 'url', maxLength: 500, value: links[key], placeholder: 'https://', required: false })), async values => { await api('/api/staff/downloads', values); toast('Links saved') }, 'Save links'), h('p', { class: 'soft' }, 'A download without a link says "Coming soon".'))]
}

async function activity() {
  const query = { q: '', action: '' }
  const { actions } = await api('/api/staff/activity')
  const list = live(() => api('/api/staff/activity?' + new URLSearchParams(query)), data => data.activity.length ? activityTable(data.activity) : empty('No activity found.'))
  return [heading('Activity'), h('div', { class: 'filters' }, searchBox('Search staff, player or details', q => { query.q = q; list.refresh() }),
    choice({ label: 'Action', value: '', options: [{ value: '', label: 'Every action' }, ...actions.map(value => ({ value, label: capital(value) }))], onchange: action => { query.action = action; list.refresh() } })), list.box]
}

const PAGES = [['', 'Dashboard', dashboard], ['players', 'Players', players], ['moderation', 'Moderation', moderation], ['communities', 'Communities', communities], ['messages', 'Messages', messages], ['backgrounds', 'Backgrounds', backgrounds], ['avatars', 'Avatars', avatars], ['site', 'Site', site], ['activity', 'Activity', activity]]
const body = document.querySelector('.staff-body'), side = document.querySelector('.side')
let latest = 0, shown

async function show() {
  const turn = ++latest, [name, id] = location.hash.slice(1).split('/'), here = PAGES.find(page => page[0] === name) ?? PAGES[0]
  side.replaceChildren(...PAGES.map(page => h('a', { href: '#' + page[0], 'aria-current': page === here ? 'page' : null }, page[1])))
  document.title = `${here[1]} · Rovix staff`
  // The same page keeps its content while it refreshes. A different one shows its shape first.
  if (shown === location.hash) body.classList.add('busy')
  else body.replaceChildren(h('div', { class: 'skel', role: 'status', 'aria-label': 'Loading' }, h('i', { class: 'title' }), h('i', { class: 'wide' }), h('i', {}), h('i', {}), h('i', {})))
  let content
  try { content = name === 'players' && /^\d+$/.test(id) ? await player(id) : await here[2]() } catch (err) { content = [empty(err.message)] }
  if (turn !== latest) return
  shown = location.hash
  body.classList.remove('busy')
  body.replaceChildren(...content.filter(Boolean))
}
addEventListener('hashchange', () => { scrollTo(0, 0); show() })
show()
