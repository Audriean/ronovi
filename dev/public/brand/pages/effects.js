import { h } from '/staff/ui.js'

// Plays a profile effect inside `box`. Returns a function that stops it.
// Each layer is an animated picture with its own start, length and pause. A new address for the same file makes the browser play it from the beginning.
export function playEffect(effect, box) {
  const stage = h('div', { class: 'rx-effect-stage', 'aria-hidden': 'true' }), timers = new Set(), addresses = new Map(), loading = new AbortController()
  let stopped = false
  box.append(stage)
  const stop = () => {
    stopped = true
    loading.abort()
    for (const timer of timers) clearTimeout(timer)
    for (const address of addresses.values()) URL.revokeObjectURL(address)
    stage.remove()
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    stage.append(h('img', { src: effect.still, alt: '' }))
    return stop
  }
  const later = (action, ms) => {
    const timer = setTimeout(() => { timers.delete(timer); action() }, ms)
    timers.add(timer)
  }
  const load = async layer => {
    const res = await fetch(layer.url, { signal: loading.signal })
    if (!res.ok) throw new Error(`Effect layer: ${res.status}`)
    return { layer, file: await res.blob() }
  }
  // The layers start together, so all of them load first.
  Promise.all(effect.layers.map(load)).then(ready => {
    if (stopped) return
    for (const { layer, file } of ready) {
      const image = h('img', { alt: '', hidden: true })
      image.style.zIndex = layer.order
      stage.append(image)
      const hide = () => { image.hidden = true }
      const show = () => {
        if (addresses.has(image)) URL.revokeObjectURL(addresses.get(image))
        const address = URL.createObjectURL(file)
        addresses.set(image, address)
        image.src = address
        image.hidden = false
        if (layer.repeats && !layer.pause) return
        later(hide, layer.length)
        if (layer.repeats) later(show, layer.length + layer.pause)
      }
      later(show, layer.start)
    }
  }).catch(err => { if (!stopped) { console.warn(err); stop() } })
  return stop
}
