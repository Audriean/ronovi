// The Christmas look. Set this to false to turn it off for everyone. Players can turn it off for themselves in Settings.
export const christmas = true

export function festive(html, { christmas: theme = true, snow = true } = {}) {
  if (!christmas || !(theme || snow)) return html
  let page = typeof html === 'string' ? html : new TextDecoder().decode(html)
  if (theme) page = page.replaceAll('/brand/wordmark.png', '/brand/christmas/wordmark.png').replaceAll('/brand/favicon.png', '/brand/christmas/icon.png').replaceAll('/brand/app-icon.png', '/brand/christmas/app-icon.png')
  return page.replace('</head>', () => (theme ? '<link rel="stylesheet" href="/brand/christmas/christmas.css">' : '<link rel="stylesheet" href="/brand/christmas/snow.css">')
    + `<script src="/brand/christmas/snow.js" data-lights="${theme}" data-snow="${snow}" defer></script></head>`)
}
