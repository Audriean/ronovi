// Draws a player's avatar in 3D.
import * as THREE from '/brand/three/three.module.min.js'

// Center and size of each body part in studs. The figure faces +z, so its left side is +x.
const BODY = {
  torso: [[0, 0, 0], [2, 2, 1]], leftArm: [[1.5, 0, 0], [1, 2, 1]], rightArm: [[-1.5, 0, 0], [1, 2, 1]],
  leftLeg: [[0.5, -2, 0], [1, 2, 1]], rightLeg: [[-0.5, -2, 0], [1, 2, 1]],
}

function roundedBox([width, height, depth], radius = 0.06) {
  const x = width / 2 - radius, y = height / 2 - radius, shape = new THREE.Shape()
  shape.moveTo(-x, -y - radius).lineTo(x, -y - radius).quadraticCurveTo(x + radius, -y - radius, x + radius, -y)
    .lineTo(x + radius, y).quadraticCurveTo(x + radius, y + radius, x, y + radius)
    .lineTo(-x, y + radius).quadraticCurveTo(-x - radius, y + radius, -x - radius, y)
    .lineTo(-x - radius, -y).quadraticCurveTo(-x - radius, -y - radius, -x, -y - radius)
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: depth - radius * 2, bevelSize: 0, bevelThickness: radius, bevelSegments: 2, curveSegments: 4 })
  return geometry.center()
}

function headGeometry() {
  const points = [[0, -0.6], [0.45, -0.6], [0.56, -0.56], [0.6, -0.45], [0.6, 0.45], [0.56, 0.56], [0.45, 0.6], [0, 0.6]]
  return new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 40)
}

function faceTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const draw = canvas.getContext('2d')
  draw.fillStyle = draw.strokeStyle = '#1b1b1b'
  for (const x of [88, 168]) { draw.beginPath(); draw.ellipse(x, 96, 13, 23, 0, 0, Math.PI * 2); draw.fill() }
  draw.lineWidth = 11
  draw.lineCap = 'round'
  draw.beginPath(); draw.arc(128, 122, 62, Math.PI * 0.18, Math.PI * 0.82); draw.stroke()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function createAvatar(holder, { sway = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const canvas = renderer.domElement
  canvas.className = 'ronovi-avatar-canvas'
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', 'Avatar')
  holder.append(canvas)

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100), figure = new THREE.Group()
  scene.add(figure, new THREE.HemisphereLight('#ffffff', '#8a8a99', 2.4))
  const sun = new THREE.DirectionalLight('#ffffff', 1.8)
  sun.position.set(3, 6, 6)
  scene.add(sun)

  const materials = {}
  const add = (part, geometry, [x, y, z]) => {
    materials[part] = new THREE.MeshStandardMaterial({ roughness: 0.75 })
    const mesh = new THREE.Mesh(geometry, materials[part])
    mesh.position.set(x, y, z)
    figure.add(mesh)
  }
  for (const [part, [center, size]] of Object.entries(BODY)) add(part, roundedBox(size.map(length => length - 0.01)), center)
  add('head', headGeometry(), [0, 1.6, 0])
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.607, 0.607, 1.1, 24, 1, true, -Math.PI / 3.4, Math.PI / 1.7), new THREE.MeshBasicMaterial({ map: faceTexture(), transparent: true }))
  face.position.set(0, 1.6, 0)
  figure.add(face)

  let angle = -0.45, tilt = 0.12, swaying = sway, stopped = false, drag = null
  function render() {
    const distance = 13.5 / Math.min(1, camera.aspect * 1.15)
    camera.position.set(Math.sin(-angle) * Math.cos(tilt) * distance, Math.sin(tilt) * distance - 0.3, Math.cos(angle) * Math.cos(tilt) * distance)
    camera.lookAt(0, -0.3, 0)
    renderer.render(scene, camera)
  }
  const sizes = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = holder
    if (!width || !height) return
    renderer.setSize(width, height)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    render()
  })
  sizes.observe(holder)

  function frame(now) {
    if (stopped) return
    if (swaying) { angle = Math.sin(now / 1800) * 0.5; render() }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  canvas.addEventListener('pointerdown', event => { swaying = false; drag = [event.clientX, event.clientY]; canvas.setPointerCapture(event.pointerId) })
  canvas.addEventListener('pointermove', event => {
    if (!drag) return
    angle -= (event.clientX - drag[0]) * 0.01
    tilt = Math.min(Math.max(tilt + (event.clientY - drag[1]) * 0.008, -0.6), 0.9)
    drag = [event.clientX, event.clientY]
    render()
  })
  for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, () => { drag = null })

  return {
    show({ colors }) {
      for (const [part, material] of Object.entries(materials)) material.color.set(colors[part])
      render()
    },
    dispose() { stopped = true; sizes.disconnect(); renderer.dispose(); canvas.remove() },
  }
}
