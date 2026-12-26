// Page scripts build https://<service>.roblox.com URLs at run time. Send those to this server instead.
(() => {
  const local = value => {
    let url
    try { url = new URL(value, location.href) } catch { return value }
    const host = url.hostname.match(/^(?:([a-z0-9-]+)\.)?(?:roblox|rbxcdn)\.com$/i)
    if (!host) return value
    const service = !host[1] || host[1] === 'www' ? '' : '/_h/' + host[1]
    return location.origin + service + url.pathname + url.search
  }
  const nativeFetch = window.fetch
  window.fetch = (input, init) => nativeFetch(input instanceof Request ? new Request(local(input.url), input) : local(input), init)
  const open = XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open = function (method, url, ...rest) { return open.call(this, method, local(url), ...rest) }
  navigator.sendBeacon = () => true
})()
