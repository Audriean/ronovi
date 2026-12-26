// The Christmas look. Set this to false to go back to the usual one.
export const christmas = true

const HEAD = '<link rel="stylesheet" href="/brand/christmas/christmas.css"><script src="/brand/christmas/snow.js" defer></script></head>'

export const festive = html => christmas ? (typeof html === 'string' ? html : new TextDecoder().decode(html))
  .replaceAll('/brand/wordmark.png', '/brand/christmas/wordmark.png')
  .replaceAll('/brand/favicon.png', '/brand/christmas/icon.png')
  .replaceAll('/brand/app-icon.png', '/brand/christmas/app-icon.png')
  .replace('</head>', () => HEAD) : html
