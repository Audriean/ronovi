(() => {
  const wanted = document.currentScript.dataset
  const COLORS = ['#e5383b', '#f2b134', '#2f9e5b', '#4a90d9']
  const still = matchMedia('(prefers-reduced-motion: reduce)')

  function lights() {
    const bar = document.querySelector('.rbx-header, header.top')
    if (!bar) return
    const box = document.createElement('div')
    box.className = 'christmas-lights'
    box.setAttribute('aria-hidden', 'true')
    const STEP = 48
    const draw = () => {
      box.style.top = Math.max(0, bar.getBoundingClientRect().bottom) + 'px'
      const count = Math.ceil(innerWidth / STEP)
      if (box.dataset.count === String(count)) return
      box.dataset.count = count
      let wire = 'M0 0', bulbs = ''
      for (let i = 0; i < count; i++) {
        wire += ` q${STEP / 2} 8 ${STEP} 0`
        bulbs += `<circle cx="${i * STEP + STEP / 2}" cy="6" r="3" fill="${COLORS[i % COLORS.length]}"/>`
      }
      box.innerHTML = `<svg width="${count * STEP}" height="11"><path d="${wire}"/>${bulbs}</svg>`
    }
    draw()
    document.body.append(box)
    addEventListener('resize', draw)
  }

  function snow() {
    const canvas = document.createElement('canvas')
    canvas.className = 'christmas-snow'
    canvas.setAttribute('aria-hidden', 'true')
    // On the login page the snow falls behind the form.
    const backdrop = document.querySelector('.backdrop')
    ;(backdrop ?? document.body).append(canvas)
    const context = canvas.getContext('2d')
    let flakes = [], last = 0, frame = 0

    function resize() {
      const scale = Math.min(devicePixelRatio || 1, 2)
      canvas.width = innerWidth * scale
      canvas.height = innerHeight * scale
      context.scale(scale, scale)
      flakes = Array.from({ length: Math.min(90, Math.round(innerWidth / 14)) }, () => ({
        x: Math.random() * innerWidth, y: Math.random() * innerHeight, size: 1 + Math.random() * 2.2,
        speed: 18 + Math.random() * 32, sway: Math.random() * Math.PI * 2,
      }))
    }
    function draw(now) {
      frame = 0
      const seconds = Math.min((now - last) / 1000, .1)
      last = now
      // White snow can't be seen on the light theme's white pages.
      const dark = backdrop || !document.querySelector('.light-theme')
      context.clearRect(0, 0, innerWidth, innerHeight)
      context.fillStyle = dark ? 'rgb(255 255 255 / .75)' : 'rgb(120 160 205 / .5)'
      for (const flake of flakes) {
        flake.y += flake.speed * seconds
        flake.sway += seconds
        if (flake.y > innerHeight + 5) { flake.y = -5; flake.x = Math.random() * innerWidth }
        context.beginPath()
        context.arc(flake.x + Math.sin(flake.sway) * 12, flake.y, flake.size, 0, Math.PI * 2)
        context.fill()
      }
      play()
    }
    function play() {
      if (!frame && !document.hidden && !still.matches) frame = requestAnimationFrame(draw)
      canvas.hidden = still.matches
    }
    resize()
    play()
    addEventListener('resize', resize)
    document.addEventListener('visibilitychange', play)
    still.addEventListener('change', play)
  }

  if (wanted.lights === 'true') lights()
  if (wanted.snow === 'true') snow()
})()
