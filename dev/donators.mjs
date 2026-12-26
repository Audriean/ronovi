export const TIERS = [
  { name: 'Donator', slug: 'donator', credits: 1000, perks: [] },
  { name: 'Fly Donator', slug: 'fly', credits: 500, perks: ['2-character usernames'] },
  { name: 'Sky Donator', slug: 'sky', credits: 1000, perks: ['1-character usernames'] },
  { name: 'High Donator', slug: 'high', credits: 1500, perks: ['Own 2 usernames and switch between them'] },
  { name: 'Insane Donator', slug: 'insane', credits: 0, perks: ['Own 4 usernames and switch between them', 'Custom font for your name'] },
  { name: 'Godly Donator', slug: 'godly', credits: 0, perks: ['Verified badge'] },
]
export const FONT_TIER = 5, VERIFIED_TIER = 6
export const FONTS = ['Default', 'Serif', 'Monospace', 'Handwriting', 'Condensed']

export const usernameSlots = tier => tier >= 5 ? 4 : tier >= 4 ? 2 : 1
export const shortestUsername = tier => tier >= 3 ? 1 : tier >= 2 ? 2 : 3
export const nameFont = user => user.tier >= FONT_TIER && FONTS.includes(user.nameFont) ? user.nameFont : 'Default'

export function badgesOf(user) {
  const hidden = JSON.parse(user.hiddenBadges)
  const badges = []
  if (user.isStaff) badges.push({ id: 'staff', name: 'Ronovi staff', image: '/brand/mark.png' })
  if (user.tier) {
    const { name, slug } = TIERS[user.tier - 1]
    badges.push({ id: 'donator', name, image: `/brand/tiers/${slug}.png` })
  }
  return badges.map(badge => ({ ...badge, shown: !hidden.includes(badge.id) }))
}
