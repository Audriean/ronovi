import { api, field, form, h, show } from './kit.js'

show(h('a', { class: 'rx-back', href: '/communities' }, h('i', { class: 'rx-chevron back' }), 'Communities'), h('h1', {}, 'Create a community'),
  h('div', { class: 'rx-panel dialog-like' }, form([
    field('Name', 'name', { maxLength: 50, minLength: 3 }, '3 to 50 characters.'),
    field('Description', 'description', { type: 'textarea', maxLength: 1000, rows: 6, required: false }, 'You can change this and add a picture later.'),
  ], async values => { location.href = `/communities/${(await api('/api/ronovi/communities', values)).id}` }, 'Create')))
