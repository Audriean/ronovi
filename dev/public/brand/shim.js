// Page scripts build https://<service>.roblox.com URLs at run time. Send those to this server instead.
(() => {
  const NOTHING = 'data:application/json,{}'
  const local = value => {
    let url
    try { url = new URL(value, location.href) } catch { return value }
    const host = url.hostname.match(/^(?:([a-z0-9-]+)\.)?(?:roblox|rbxcdn)\.com$/i)
    if (!host) return value
    // Usage reports go nowhere, so they aren't sent at all.
    if (/^(?:ecsv2|metrics)$/i.test(host[1]) && !/thumbnails/.test(url.pathname) || /^\/(?:experience-signals-ingest|beacon-api)\//.test(url.pathname)) return NOTHING
    const service = !host[1] || host[1] === 'www' ? '' : '/_h/' + host[1]
    return location.origin + service + url.pathname + url.search
  }
  const nativeFetch = window.fetch
  window.fetch = (input, init) => local(input?.url ?? input) === NOTHING ? nativeFetch(NOTHING) : nativeFetch(input instanceof Request ? new Request(local(input.url), input) : local(input), init)
  const open = XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open = function (method, url, ...rest) { const to = local(url); return open.call(this, to === NOTHING ? 'GET' : method, to, ...rest) }
  navigator.sendBeacon = () => true
})()
