(() => {
  const MARK = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.300 4.400A19.800 19.800 0 0 0 15.400 2.900a14 14 0 0 0-.6 1.300 18.300 18.300 0 0 0-5.500 0A14 14 0 0 0 8.600 2.900a19.700 19.700 0 0 0-4.900 1.500C.5 9-.3 13.600.1 18.100a19.900 19.900 0 0 0 6 3 14.800 14.800 0 0 0 1.300-2.100 12.900 12.900 0 0 1-2-1l.5-.4a14.200 14.200 0 0 0 12.200 0l.5.4a12.900 12.900 0 0 1-2 1 14.800 14.800 0 0 0 1.300 2.100 19.800 19.800 0 0 0 6-3c.5-5.200-.8-9.700-3.600-13.700ZM8 15.300c-1.200 0-2.200-1.100-2.200-2.400S6.800 10.500 8 10.500s2.200 1.100 2.200 2.400-1 2.400-2.200 2.400Zm8 0c-1.200 0-2.200-1.100-2.200-2.400s1-2.400 2.200-2.400 2.200 1.100 2.200 2.400-1 2.400-2.200 2.400Z"/></svg>'
  const NOTICES = {
    off: ["Discord sign-in isn't set up on this server yet.", true],
    canceled: ['Discord sign-in was canceled.', true],
    expired: ['That Discord sign-in expired. Try again.', true],
    failed: ["Discord didn't confirm your account. Try again.", true],
    secret: ["Discord rejected this site's client secret. The site owner needs to update it.", true],
    busy: ["Discord isn't answering right now. Try again in a minute.", true],
    banned: ['This account is banned. Log in with your password to see the reason.', true],
    new: ["That Discord account isn't linked yet. Finish signing up, or log in with your password and link it in Settings."],
  }
  const params = new URLSearchParams(location.search)

  function element(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text) node.textContent = text
    return node
  }
  function connect(label, mode) {
    const link = element('a', 'ryzon-discord-btn')
    link.href = '/auth/discord/' + mode
    link.innerHTML = MARK
    link.append(label)
    return link
  }
  function account(name, mode) {
    const row = element('div', 'ronovi-discord-linked')
    row.innerHTML = MARK
    const change = element('a', '', 'Change')
    change.href = '/auth/discord/' + mode
    row.append(element('span', '', name), change)
    return row
  }
  function notice() {
    const [text, bad] = NOTICES[params.get('discord')] ?? []
    return text ? [element('p', 'ronovi-discord-note' + (bad ? ' bad' : ''), text)] : []
  }

  async function auth(form, status) {
    const box = element('div', 'ryzon-discord-verify')
    form.prepend(box)
    let first = true
    const draw = () => {
      const signup = document.body.classList.contains('signup')
      const notes = first ? notice() : []
      if (!status.configured && !notes.length) notes.push(element('p', 'ronovi-discord-note', NOTICES.off[0]))
      const main = signup && status.pending ? account(`Verified as ${status.pending}`, 'signup')
        : status.configured ? connect(signup ? 'Verify with Discord' : 'Log in with Discord', signup ? 'signup' : 'login') : null
      box.replaceChildren(...notes, ...main ? [main] : [])
    }
    draw()
    new MutationObserver(() => { first = false; draw() }).observe(document.body, { attributes: true, attributeFilter: ['class'] })
  }

  const form = document.getElementById('form')
  if (form) fetch('/api/ronovi/discord').then(res => res.json()).then(status => auth(form, status))
})()
