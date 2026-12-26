(() => {
  const TEXT = { app: 'Enter the code from your authenticator app.', discord: 'We sent a code to your Discord direct messages.' }
  const encode = data => btoa(JSON.stringify(data))

  function askCode(method, submit) {
    return new Promise((done, fail) => {
      const box = document.createElement('dialog')
      box.className = 'dialog'
      box.setAttribute('aria-label', 'Two-step verification')
      box.innerHTML = `<header><h2>Two-step verification</h2></header>
        <form class="form"><p></p>
          <label class="field"><span>6-digit code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>
          <label class="rs-check"><input type="checkbox" name="trust">Trust this device for 2 weeks</label>
          <div class="form-error" role="alert"></div>
          <div class="actions"><button class="btn" type="button">Cancel</button><button class="btn primary" type="submit">Continue</button></div>
        </form>`
      const form = box.querySelector('form'), error = box.querySelector('[role=alert]'), send = box.querySelector('[type=submit]')
      let passed = false
      box.querySelector('p').textContent = TEXT[method] ?? TEXT.app
      box.querySelector('[type=button]').onclick = () => box.close()
      box.addEventListener('close', () => {
        box.remove()
        passed ? done() : fail(Object.assign(new Error('Canceled'), { kind: 'abandoned' }))
      })
      form.addEventListener('submit', async event => {
        event.preventDefault()
        send.disabled = true
        error.textContent = ''
        try {
          await submit(encode({ code: form.elements.code.value, trust: form.elements.trust.checked }))
          passed = true
          box.close()
        } catch (err) {
          error.textContent = err.message
          form.elements.code.select()
        } finally {
          send.disabled = false
        }
      })
      document.body.append(box)
      box.showModal()
    })
  }

  // The login page hands its code step to this service.
  window.Roblox = { AccountIntegrityChallengeService: { Generic: {
    interceptChallenge: ({ retryRequest, challengeId, challengeMetadataJsonBase64 }) =>
      askCode(JSON.parse(atob(challengeMetadataJsonBase64)).method, metadata => retryRequest(challengeId, metadata)),
  } } }

  const params = new URLSearchParams(location.search)
  if (!params.has('code')) return
  let csrf = ''
  askCode('app', async metadata => {
    const send = () => fetch('/v2/login', { method: 'POST', body: '{}', headers: {
      'content-type': 'application/json', 'x-csrf-token': csrf, 'rblx-challenge-type': 'twostepverification', 'rblx-challenge-metadata': metadata,
    } })
    let res = await send()
    if (res.status === 403 && res.headers.get('x-csrf-token')) { csrf = res.headers.get('x-csrf-token'); res = await send() }
    if (!res.ok) throw new Error((await res.json()).errors?.[0]?.message)
  }).then(() => {
    const to = params.get('returnUrl') ?? ''
    location.href = /^\/(?![/\\])/.test(to) ? to : '/home'
  }, () => history.replaceState(null, '', '/'))
})()
