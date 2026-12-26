import { decorate } from './decorate.js'
import { api, ask, background, backgroundHint, button, choice, dialog, field, h, head, page, show, toast, uploadBackground } from './kit.js'

const API = '/api/ronovi/settings'
page(async function load() {
  const [state, me] = await Promise.all([api(API), api(`/api/ronovi/profile/${window.rovix.id}`)])
  const save = (name, done) => async values => { await api(`${API}/${name}`, values); toast(done); await load() }
  const line = (label, value, action, extra) => h(typeof action === 'string' ? 'a' : 'button', typeof action === 'string' ? { class: 'rx-line', href: action } : { type: 'button', class: 'rx-line', onclick: action },
    h('strong', {}, label, extra), h('span', {}, value), h('i', { class: 'rx-chevron' }))

  function backgroundAndFont() {
    let current = state.background, chosen = state.font
    const preview = h('div', { class: 'rx-cover small' })
    const remove = button('Remove', async () => { await api(`${API}/background/remove`, {}); set(null); toast('Background removed') })
    const set = media => { current = media; preview.replaceChildren(...[background(media), !media && h('p', {}, 'No background')].filter(Boolean)); preview.classList.toggle('plain', !media); remove.hidden = !media }
    set(current)
    const sample = h('strong', { class: 'rx-sample', 'data-font': chosen }, state.displayName)
    const box = dialog('Background and name font', h('div', { class: 'rx-stack' },
      h('h3', {}, 'Background'), preview, h('p', { class: 'rx-hint' }, backgroundHint(state)), h('div', { class: 'rx-buttons' }, button('Upload', () => uploadBackground(state, set), 'primary'), remove),
      h('h3', {}, 'Name font'), sample,
      choice({ label: 'Name font', value: state.font, options: state.fonts.map(value => ({ value, label: value })), disabled: !state.canUseFonts, onchange: async font => {
        try { await api(`${API}/font`, { font }); sample.dataset.font = font; toast('Font saved') } catch (err) { toast(err.message, true) }
      } }), !state.canUseFonts && h('p', { class: 'rx-hint' }, 'Name fonts are an Insane Donator perk.')))
    box.addEventListener('close', () => load())
  }

  show(
    h('a', { class: 'rx-back', href: '/users/profile' }, h('i', { class: 'rx-chevron back' }), 'Back to Profile'),
    h('a', { class: 'rx-edit-head', href: '/my/avatar' }, head({ head: me.picture.head, frame: me.frame }, 'medium'), h('span', {}, 'Edit')),
    h('div', { class: 'rx-lines' },
      line('Display Name', state.displayName, () => ask('Display name', [field('Display name', 'displayName', { maxLength: 20, value: state.displayName })], 'Save', save('display-name', 'Display name changed'))),
      line('Username', `@${state.username}`, () => ask('Username', [
        field('New username', 'username', { maxLength: 20, autocomplete: 'off' }, 'You can do this once every 7 days.'), field('Current password', 'password', { type: 'password', autocomplete: 'current-password' }),
      ], 'Save', save('username', 'Username changed'))),
      line('Bio', state.about || 'Say something…', () => ask('Bio', [field('Bio', 'about', { type: 'textarea', maxLength: 1000, rows: 6, value: state.about, required: false })], 'Save', save('about', 'Bio saved'))),
      line('Status', state.status || 'None', () => ask('Status', [field('Status', 'status', { maxLength: 60, value: state.status, required: false }, 'Shown in the bubble on your profile.')], 'Save', async values => { await api('/api/ronovi/profile/status', values); toast('Status saved'); await load() })),
      line('Edit avatar', '', '/my/avatar')),
    h('div', { class: 'rx-lines' }, line('Profile decorations', '', () => decorate(me, async saved => {
      Object.assign(window.rovix, { frame: saved.frame, plate: saved.plate })
      window.rovix.dressMenu?.()
      await load()
    }), h('b', { class: 'rx-new' }, 'New')),
      line('Background and name font', '', backgroundAndFont)),
  )
})
