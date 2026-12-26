import { h, show } from './kit.js'
show(h('p', { class: 'rx-empty' }, location.pathname === '/giftcards' ? "Gift cards aren't available yet." : 'Nothing here yet.'))
