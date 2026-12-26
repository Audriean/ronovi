import { api, choice, dialog, field, form, h, toast } from '/staff/ui.js'

const root = document.getElementById('ronovi-settings')
const API = '/api/ronovi/settings'
let state

const icon = name => h('span', { class: `icon icon-regular-${name}`, 'aria-hidden': 'true' })
const card = (title, ...content) => h('section', { class: 'rs-card' }, title && h('h3', {}, title), ...content)
const hint = text => h('p', { class: 'rs-hint' }, text)
const text = value => h('p', {}, value)
const row = (label, value, action) => h('div', { class: 'rs-row' }, h('div', { class: 'rs-value' }, h('b', {}, label), value), action)
const when = at => new Date(at).toLocaleString()

async function act(name, body, done) {
  const result = await api(`${API}/${name}`, body ?? {})
  await reload()
  if (done) toast(done)
  return result
}
const guarded = action => async event => {
  const control = event.currentTarget
  control.disabled = true
  try { await action(event) } catch (err) { toast(err.message, true) } finally { control.disabled = false }
}
const button = (label, action, kind = '') => h('button', { type: 'button', class: `rs-btn ${kind}`, onclick: guarded(action) }, label)
const edit = (label, action) => h('button', { type: 'button', class: 'rs-icon-btn', 'aria-label': label, title: label, onclick: action }, icon('pencil-square'))
const go = to => () => { location.href = to }

function ask(title, fields, label, submit) {
  const box = dialog(title, form(fields, async values => { await submit(values); box.close() }, label))
  return box
}
const password = () => field('Current password', 'password', { type: 'password', autocomplete: 'current-password' })
const codeField = () => field('6-digit code', 'code', { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 7 })

function toggle(label, on, name, body = {}, about) {
  const input = h('input', { type: 'checkbox', role: 'switch', checked: on, onchange: guarded(async () => {
    try { await act(name, { ...body, on: input.checked }, 'Saved') } catch (err) { input.checked = on; throw err }
  }) })
  return h('label', { class: 'rs-switch' }, h('span', {}, label, about && hint(about)), input)
}
const select = (label, value, options, change, rest = {}) => h('span', { class: 'rs-select' }, choice({ label, value, options: options.map(([value, label]) => ({ value, label })), onchange: value => Promise.resolve(change(value)).catch(err => toast(err.message, true)), ...rest }))
// Preferences change the page's look, so it loads again to show them.
const prefer = async (name, value) => { await api(`${API}/preference`, { name, value }); location.reload() }
function preference(label, name, about) {
  const input = h('input', { type: 'checkbox', role: 'switch', checked: state.prefs[name], onchange: guarded(async () => {
    try { await prefer(name, input.checked) } catch (err) { input.checked = !input.checked; throw err }
  }) })
  return h('label', { class: 'rs-switch' }, h('span', {}, h('b', {}, label), hint(about)), input)
}
const linkDiscord = go('/auth/discord/link')

function account() {
  const { discord } = state
  return [
    card('Account',
      row('Display Name: ', state.displayName, edit('Change display name', () => ask('Change display name', [
        field('Display name', 'displayName', { maxLength: 20, value: state.displayName }),
      ], 'Save', values => act('display-name', values, 'Display name changed')))),
      row('Username: ', state.username, edit('Change username', () => ask('Change username', [
        field('New username', 'username', { maxLength: 20, autocomplete: 'off' }, 'You can do this once every 7 days.'), password(),
      ], 'Save', values => act('username', values, 'Username changed')))),
      row('Discord: ', discord.name ?? 'None', discord.configured && button(discord.name ? 'Change' : 'Add', linkDiscord))),
    card('Email address', text('No email address yet.'), hint("Rovix can't send email yet, so you can't add one.")),
    card('Discord', discord.name
      ? [h('div', { class: 'rs-discord' }, discord.picture ? h('img', { src: discord.picture, alt: '' }) : h('i', {}), h('b', {}, discord.name)), toggle('Show my Discord username on my profile', discord.shown, 'show-discord')]
      : [text('No Discord account is linked to your Rovix account.'), discord.configured ? button('Link Discord', linkDiscord) : hint("Discord sign-in isn't set up on this server yet.")]),
    card('Login methods',
      h('div', { class: 'rs-callout' }, icon('fingerprint'),
        h('div', {}, h('b', {}, discord.name ? 'Discord login is on' : 'Tired of passwords?'), hint(discord.name ? `Log in with ${discord.name} instead of your password.` : 'Log in with your Discord account instead.')),
        !discord.name && discord.configured && button('Add Discord Login', linkDiscord, 'light')),
      row('Password: ', '********', edit('Change password', () => ask('Change password', [
        password(), field('New password', 'newPassword', { type: 'password', autocomplete: 'new-password', minLength: 8 }, 'At least 8 characters. Your other devices will be logged out.'),
      ], 'Save', values => act('password', values, 'Password changed'))))),
    card('Personal', h('div', { class: 'rs-row' }, h('b', {}, 'Gender (Optional)'), h('div', { class: 'rs-gender' },
      [[2, 'Male', 'icon-male'], [3, 'Female', 'icon-female']].map(([value, label, glyph]) => h('button', {
        type: 'button', 'aria-label': label, 'aria-pressed': String(state.gender === value), onclick: guarded(() => act('gender', { gender: state.gender === value ? 1 : value })),
      }, h('span', { class: glyph + (state.gender === value ? ' selected' : '') })))))),
  ]
}

const turnOff = () => ask('Turn off two-step verification', [password()], 'Turn off', values => act('two-step/off', values, 'Two-step verification is off'))

function discordCodes() {
  ask('Turn on Discord codes', [password()], 'Send code', async values => {
    await api(`${API}/two-step/discord`, values)
    ask('Enter the code from Discord', [codeField()], 'Turn on', code => act('two-step/discord/confirm', code, 'Discord codes are on'))
  })
}
function authenticator() {
  ask('Set up authenticator app', [password()], 'Continue', async values => {
    const { key, link } = await api(`${API}/two-step/app`, values)
    ask('Add Rovix to your app', [
      h('div', { class: 'rs-key' }, h('p', {}, 'Choose "Enter a setup key" in your app and type this key:'), h('code', {}, key.match(/.{4}/g).join(' ')), h('a', { href: link }, 'On your phone? Open it in your app')),
      codeField(),
    ], 'Turn on', code => act('two-step/app/confirm', code, 'Authenticator app is on'))
  })
}

function security() {
  const { twoStep, discord } = state
  const option = (method, title, about, choose, disabled) => h('label', { class: 'rs-option' + (disabled ? ' off' : '') },
    h('span', {}, h('b', {}, title), hint(about)),
    h('input', { type: 'radio', name: 'two-step', checked: twoStep === method, disabled, onclick: event => { event.preventDefault(); if (twoStep !== method) choose() } }))
  const discordNote = !discord.name ? 'Link your Discord account to use this.' : !discord.codes ? "Discord codes aren't available on this server yet." : 'Receive unique security codes in your Discord direct messages.'
  const others = state.sessions.filter(session => !session.current)
  return [
    h('div', { class: 'rs-block' }, h('h3', {}, 'Two-step verification'),
      text('Ask for a code as well as your password when you log in. You can only use one option at a time.')),
    h('div', { class: 'rs-options', role: 'radiogroup', 'aria-label': 'Two-step verification' },
      option('none', 'None', "Don't use two-step verification.", turnOff),
      option('discord', 'Discord', discordNote, discordCodes, !discord.name || !discord.codes)),
    card('Authenticator app', hint('Use a code from an app such as Google Authenticator, Authy or 1Password.'),
      twoStep === 'app' ? [text('Your authenticator app is on.'), button('Turn off', turnOff)] : button('Set up authenticator app', authenticator, 'primary wide')),
    card('Trusted devices', hint('Browsers where you ticked "Trust this device". They skip the code for 2 weeks. Changing your password or two-step settings removes them all.'),
      state.trusted.length ? state.trusted.map(device => row(device.device, h('small', {}, `Until ${when(device.expiresAt)}`), button('Remove', () => act('trusted/remove', { id: device.id })))) : text('No trusted devices.')),
    card('Recent security activity', hint('Logins and changes to your account security.'),
      state.events.length ? state.events.map(e => row(e.event, h('small', {}, `${when(e.createdAt)} · ${e.device} · ip:${e.address}`))) : text('Nothing yet.')),
    card("Devices where you're logged in",
      state.sessions.map(s => row(s.device, h('small', {}, s.current ? 'This device' : s.lastSeen ? `Last used ${when(s.lastSeen)}` : 'Not used recently'), !s.current && button('Log out', () => act('sessions/end', { id: s.id })))),
      others.length > 0 && button('Log out of all other devices', () => act('sessions/end-others', {}, 'Other devices logged out'))),
  ]
}

const privacy = () => [
  card('Friends', toggle('Let other players send me friend requests', state.acceptsRequests, 'friend-requests')),
  card('Profile', state.discord.name ? toggle('Show my Discord username on my profile', state.discord.shown, 'show-discord') : text('No Discord account is linked.')),
]
const notifications = () => [card(null, text("Rovix doesn't send notifications yet."))]
const payments = () => [card(null, text('No payment methods. Nothing is for sale on Rovix.'))]
const credits = () => [card('Balance', h('p', { class: 'rs-balance' }, state.credits.toLocaleString()), h('a', { class: 'rs-btn', href: '/transactions' }, 'See transactions'))]

function donator() {
  const { tiers, tier, badges, usernames } = state
  const perks = t => [t.credits && `${t.credits.toLocaleString()} credits`, ...t.perks].filter(Boolean).join(' · ')
  return [
    card('Your tier', text(['Your tier: ', h('b', {}, tier ? tiers[tier - 1].name : 'none')]),
      hint('Donator tiers are given by Rovix staff. Each tier also has the perks of the tiers before it.'),
      h('ul', { class: 'rs-tiers' }, tiers.map((t, i) => h('li', { class: i < tier ? 'has' : '' }, h('img', { src: `/brand/tiers/${t.slug}.png`, alt: '', width: 20, height: 20 }), h('b', {}, t.name), h('span', {}, perks(t)))))),
    card('Badges', hint('Choose which badges show on your profile.'), badges.length ? badges.map(b => toggle(b.name, b.shown, 'badge', { id: b.id })) : text('Your account has no badges yet.')),
    card('Owned usernames', hint('Only you can use these. Switch between them whenever you like.'),
      row('Active: ', state.username),
      usernames.owned.map(name => row(name, null, button('Use', () => act('username/switch', { username: name }, `You're now ${name}`)))),
      hint(`You can own ${usernames.slots === 1 ? '1 username' : `${usernames.slots} usernames`}. High Donators can own 2, Insane and Godly Donators 4.`),
      usernames.owned.length + 1 < usernames.slots && button('Add a username', () => ask('Add a username', [field('Username', 'username', { maxLength: 20, autocomplete: 'off' })], 'Add', values => act('username/add', values, 'Username added')))),
    profileStyle(),
  ]
}

function profileStyle() {
  const names = []
  const preview = (label, kind) => {
    const name = h('strong', { 'data-font': state.font }, state.displayName)
    names.push(name)
    return h('div', { class: `rs-preview ${kind}` }, h('small', {}, label), name, h('small', {}, `@${state.username}`))
  }
  let chosen = state.font
  return card('Profile style', hint('The font of your display name on your profile. An Insane Donator perk.'),
    h('div', { class: 'rs-previews' }, preview('Light mode', 'light'), preview('Dark mode', 'dark')),
    h('b', {}, 'Display name font'),
    select('Display name font', state.font, state.fonts.map(f => [f, f]), value => { chosen = value; for (const name of names) name.dataset.font = value }, { disabled: !state.canUseFonts }),
    state.canUseFonts && button('Save', () => act('font', { font: chosen }, 'Font saved'), 'primary'))
}

let group = null
function preferences() {
  const dark = document.body.classList.contains('dark-theme')
  const current = state.themes.find(t => t.key === state.theme)
  group ??= current.group ?? 'Dynamic'
  const swatch = t => h('button', { type: 'button', class: 'rs-theme', 'aria-pressed': String(t.key === state.theme), onclick: guarded(async () => {
    await act('theme', { theme: t.key })
    document.body.classList.replace(`theme-${current.key}`, `theme-${t.key}`)
  }) }, h('span', { style: `background:${dark ? t.dark : t.light}` }), t.name)
  return [
    h('section', { class: 'rs-card rs-split' }, h('div', {}, h('h3', {}, 'Mode'), hint("Your other devices won't be affected.")),
      select('Mode', state.mode, [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], async mode => { await api(`${API}/mode`, { mode }); location.reload() })),
    card(null, preference('Hide the left menu', 'hideMenu', 'Gives pages more room on a computer. Open the menu with the button at the top left.')),
    card('Icons', hint('How the icons in the menu look.'), h('div', { class: 'rs-icons', role: 'radiogroup', 'aria-label': 'Icons' }, state.icons.map(name => {
      const sample = h('span', { 'aria-hidden': 'true' })
      sample.innerHTML = ['home', 'friends', 'inventory', 'messages'].map(icon => window.rovixIcon(icon, name === 'default' ? 'outline' : name)).join('')
      return h('button', { type: 'button', role: 'radio', 'aria-checked': String(state.prefs.icons === name), onclick: guarded(() => prefer('icons', name)) }, sample, { default: 'Default', filled: 'Filled', outline: 'Outline', thin: 'Thin', 'two-tone': 'Two-tone' }[name])
    }))),
    card('App theme', hint('Pick a theme to customize your experience.'), h('div', { class: 'rs-themes' }, swatch(state.themes[0])),
      h('h3', {}, 'More themes'),
      h('div', { class: 'rs-groups' }, ['Dynamic', 'Calm', 'Special'].map(name => h('button', { type: 'button', 'aria-pressed': String(name === group), onclick: () => { group = name; draw() } }, name))),
      h('div', { class: 'rs-themes' }, state.themes.filter(t => t.group === group).map(swatch))),
    card(null, preference('Christmas Theme', 'christmas', 'Lights and the Christmas logo.'), preference('Snow', 'snow', 'Falling snow on every page.')),
  ]
}

const TABS = [
  ['info', 'Account info', account], ['security', 'Security', security], ['privacy', 'Privacy & content maturity', privacy], ['notifications', 'Notifications', notifications],
  ['billing', 'Payment methods', payments], ['robux', 'Credits', credits], ['donator', 'Badges & Donators', donator], ['browser-preferences', 'Browser preferences', preferences],
]
const NOTICES = {
  linked: ['Your Discord account is linked.'],
  off: ["Discord sign-in isn't set up on this server yet.", true],
  canceled: ['Discord sign-in was canceled.', true],
  expired: ['That Discord sign-in expired. Try again.', true],
  secret: ["Discord rejected this site's client secret. The site owner needs to update it.", true],
  busy: ["Discord isn't answering right now. Try again in a minute.", true],
  failed: ["Discord didn't confirm your account. Try again.", true],
  taken: ['That Discord account is already linked to another Rovix account.', true],
  locked: ['Turn off Discord codes before changing your Discord account.', true],
}

function draw() {
  const [key, title, render] = TABS.find(([name]) => location.hash.replace(/^#!?\//, '').split('?')[0] === name) ?? TABS[0]
  const nav = h('nav', { class: 'rs-nav', 'aria-label': 'Settings' }, TABS.map(([name, label]) => h('a', { href: `#!/${name}`, 'aria-current': name === key ? 'page' : null }, label)))
  root.replaceChildren(h('h1', {}, 'Settings'), h('div', { class: 'rs-layout' }, nav, h('div', { class: 'rs-panel' }, h('h2', {}, title), ...render())))
}
async function reload() {
  state = await api(API)
  draw()
}

document.body.append(h('div', { id: 'toasts', class: 'toasts', role: 'status' }))
addEventListener('hashchange', draw)
try {
  await reload()
  const url = new URL(location.href), notice = NOTICES[url.searchParams.get('discord')]
  if (notice) {
    toast(...notice)
    url.searchParams.delete('discord')
    history.replaceState(null, '', url)
  }
} catch (err) {
  root.replaceChildren(h('h1', {}, 'Settings'), text(err.message))
}
