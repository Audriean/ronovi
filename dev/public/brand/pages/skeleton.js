// The grey shapes shown while a page or a list loads. The server puts them in the page, and leave.js shows them when a link is clicked.
const bar = (width, height = 16) => `<i style="width:${width};height:${height}px"></i>`
const box = (height, extra = '') => `<i class="${extra}" style="height:${height}px"></i>`
const many = (count, html) => html.repeat(count)
const cards = count => `<div class="skel-cards">${many(count, `<div>${'<i class="skel-square"></i>'}${bar('80%', 14)}</div>`)}</div>`
const people = count => `<div class="skel-people">${many(count, `<div><i class="skel-circle"></i>${bar('70%', 12)}</div>`)}</div>`

const shapes = {
  home: () => `<div class="skel-row"><i class="skel-circle big"></i>${bar('260px', 32)}</div>${bar('140px', 22)}${people(7)}${bar('120px', 22)}${cards(6)}`,
  profile: () => `${box(300, 'skel-round')}<div class="skel-row"><i class="skel-circle big"></i><div class="skel-stack">${bar('200px', 28)}${bar('110px')}</div></div><div class="skel-row">${many(3, bar('110px', 32))}</div>${bar('180px', 22)}${cards(6)}`,
  avatar: () => `${bar('200px', 32)}<div class="skel-split"><div>${box(352, 'skel-round')}${bar('60%')}</div><div>${box(48)}${cards(12)}</div></div>`,
  friends: () => `${bar('200px', 32)}${box(40)}<div class="skel-tiles">${many(6, box(118))}</div>`,
  communities: () => `${bar('220px', 32)}${box(40, 'skel-round')}<div class="skel-tiles">${many(6, box(118))}</div>`,
  community: () => `<div class="skel-row"><i class="skel-square big"></i><div class="skel-stack">${bar('260px', 28)}${bar('140px')}</div></div>${box(90, 'skel-round')}${many(3, box(76, 'skel-round'))}`,
  settings: () => `${bar('160px', 32)}<div class="skel-split narrow"><div>${box(280)}</div><div>${many(3, box(150, 'skel-round'))}</div></div>`,
  download: () => `${box(300, 'skel-round')}<div class="skel-tiles four">${many(4, box(230, 'skel-round'))}</div>`,
  form: () => `${bar('220px', 32)}${box(260, 'skel-round')}`,
  page: () => `${bar('240px', 32)}${box(44, 'skel-round')}${cards(12)}`,
  cards: () => cards(6),
}
const same = { 'profile-edit': 'form', 'community-create': 'form', note: 'form' }
export const skeleton = name => `<div class="skel" role="status" aria-label="Loading">${(shapes[same[name] ?? name] ?? shapes.page)()}</div>`
