const TAU = Math.PI * 2
const SVG_NS = 'http://www.w3.org/2000/svg'

export function isHolidaySeason(date = new Date()) {
  const month = date.getMonth()
  const day = date.getDate()
  return (month === 11 && day >= 15) || (month === 0 && day <= 15)
}

export function flakeCount(width, height) {
  if (!(width > 0 && height > 0)) return 0
  return Math.min(64, Math.max(14, Math.round((width * height) / 24000)))
}

export function parseColor(value) {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  const hex = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (hex) {
    const digits = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1]
    return {
      r: parseInt(digits.slice(0, 2), 16),
      g: parseInt(digits.slice(2, 4), 16),
      b: parseInt(digits.slice(4, 6), 16),
    }
  }
  const rgb = raw.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i)
  if (!rgb) return null
  const channels = rgb.slice(1, 4).map(Number)
  if (channels.some((channel) => channel < 0 || channel > 255)) return null
  return { r: channels[0], g: channels[1], b: channels[2] }
}

function createSnow(layer) {
  const doc = layer.ownerDocument
  const win = doc.defaultView
  const canvas = doc.createElement('canvas')
  canvas.className = 'holiday-snow'
  canvas.setAttribute('aria-hidden', 'true')
  layer.prepend(canvas)

  const ctx = canvas.getContext('2d')
  const reduceQuery = win.matchMedia('(prefers-reduced-motion: reduce)')
  let reduced = reduceQuery.matches
  let flakes = []
  let width = 1
  let height = 1
  let dpr = 1
  let raf = 0
  let running = false
  let last = 0
  let time = 0
  let tone = { r: 238, g: 243, b: 248 }
  if (!ctx) return { resize: () => {} }

  function readTone() {
    const raw = win.getComputedStyle(layer).getPropertyValue('--holiday-snow')
    tone = parseColor(raw) || parseColor('#eef3f8')
  }

  function seedFlakes() {
    const count = flakeCount(width, height)
    flakes = []
    for (let i = 0; i < count; i += 1) {
      const star = i % 11 === 0
      flakes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: star ? 1.5 + Math.random() * 1 : 0.55 + Math.random() * 1.35,
        vy: 8 + Math.random() * 24,
        sway: 8 + Math.random() * 24,
        freq: 0.12 + Math.random() * 0.34,
        phase: Math.random() * TAU,
        alpha: 0.18 + Math.random() * 0.4,
        star,
      })
    }
  }

  function paint(t) {
    ctx.clearRect(0, 0, width, height)
    const ink = `rgb(${tone.r}, ${tone.g}, ${tone.b})`
    ctx.fillStyle = ink
    ctx.strokeStyle = ink
    for (const flake of flakes) {
      ctx.globalAlpha = flake.alpha * (0.78 + 0.22 * Math.sin(t * 0.75 + flake.phase))
      if (flake.star) {
        ctx.lineWidth = Math.max(0.6, flake.r * 0.75)
        ctx.beginPath()
        for (let arm = 0; arm < 3; arm += 1) {
          const angle = flake.phase + (arm * Math.PI) / 3
          const dx = Math.cos(angle) * flake.r * 2.4
          const dy = Math.sin(angle) * flake.r * 2.4
          ctx.moveTo(flake.x - dx, flake.y - dy)
          ctx.lineTo(flake.x + dx, flake.y + dy)
        }
        ctx.stroke()
      } else {
        ctx.beginPath()
        ctx.arc(flake.x, flake.y, flake.r, 0, TAU)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }

  function step(dt, t) {
    for (const flake of flakes) {
      flake.y += flake.vy * dt
      flake.x += Math.sin(t * flake.freq + flake.phase) * flake.sway * dt
      if (flake.y - flake.r > height) {
        flake.y = -flake.r * 2
        flake.x = Math.random() * width
      }
      if (flake.x < -12) flake.x = width + 12
      if (flake.x > width + 12) flake.x = -12
    }
  }

  function frame(now) {
    if (!running) return
    raf = win.requestAnimationFrame(frame)
    if (now - last < 1000 / 30) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    time += dt
    step(dt, time)
    paint(time)
  }

  function stop() {
    running = false
    if (raf) win.cancelAnimationFrame(raf)
    raf = 0
  }

  function start() {
    if (running || reduced || doc.visibilityState === 'hidden') return
    running = true
    last = win.performance.now()
    raf = win.requestAnimationFrame(frame)
  }

  function resize(nextWidth, nextHeight) {
    width = Math.max(1, nextWidth)
    height = Math.max(1, nextHeight)
    dpr = Math.min(2, win.devicePixelRatio || 1)
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    readTone()
    seedFlakes()
    if (reduced) paint(time)
    else start()
  }

  function onVisibility() {
    if (doc.visibilityState === 'hidden') stop()
    else start()
  }

  function onMotionChange() {
    reduced = reduceQuery.matches
    if (reduced) {
      stop()
      paint(time)
    } else {
      start()
    }
  }

  doc.addEventListener('visibilitychange', onVisibility)
  if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', onMotionChange)
  else reduceQuery.addListener(onMotionChange)

  return { resize }
}

function createGarland(layer) {
  const doc = layer.ownerDocument
  const svg = doc.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('class', 'holiday-garland')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  layer.append(svg)
  let renderedWidth = -1

  function add(tag, attrs) {
    const element = doc.createElementNS(SVG_NS, tag)
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value)
    svg.append(element)
    return element
  }

  function resize(nextWidth) {
    const width = Math.max(1, Math.ceil(nextWidth))
    if (width === renderedWidth) return
    renderedWidth = width
    const height = 22
    const span = width < 520 ? 96 : 120
    const edge = Math.ceil(width / span) * span
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
    svg.replaceChildren()

    let path = 'M0 2'
    for (let x = 0; x < edge; x += span) path += ` Q${x + span / 2} ${height - 3} ${x + span} 2`
    add('path', { class: 'holiday-cord', d: path })

    let bulb = 0
    for (let x = 0; x < edge; x += span) {
      for (const t of [0.2, 0.4, 0.6, 0.8]) {
        const px = (1 - t) * (1 - t) * x + 2 * (1 - t) * t * (x + span / 2) + t * t * (x + span)
        const py = (1 - t) * (1 - t) * 2 + 2 * (1 - t) * t * (height - 3) + t * t * 2
        if (px > width + 4) continue
        const dot = add('circle', {
          class: `holiday-bulb ${bulb % 2 === 0 ? 'is-gold' : 'is-ice'}`,
          cx: px.toFixed(1),
          cy: py.toFixed(1),
          r: '2.1',
        })
        dot.style.animationDelay = `${(-(bulb * 0.37) % 4.2).toFixed(2)}s`
        bulb += 1
      }
    }
  }

  return { resize }
}

function boot() {
  if (typeof document === 'undefined' || !document.body) return
  if (document.querySelector('[data-holiday="newyear"]')) return
  if (!isHolidaySeason(new Date())) return

  const layer = document.createElement('div')
  layer.className = 'holiday-layer'
  layer.dataset.holiday = 'newyear'
  layer.setAttribute('aria-hidden', 'true')
  document.body.append(layer)

  const snow = createSnow(layer)
  const garland = createGarland(layer)
  let queued = 0

  function resize() {
    snow.resize(window.innerWidth, window.innerHeight)
    garland.resize(window.innerWidth)
  }

  window.addEventListener('resize', () => {
    if (queued) return
    queued = window.requestAnimationFrame(() => {
      queued = 0
      resize()
    })
  }, { passive: true })

  resize()
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true })
  else boot()
}
