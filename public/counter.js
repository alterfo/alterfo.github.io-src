(() => {
  const hosts = new Set([
    'alterfo.ru',
    'www.alterfo.ru',
    'oleg-sidorkin.ru',
    'www.oleg-sidorkin.ru',
    'alterfo.github.io',
  ])
  if (!hosts.has(location.hostname)) return
  if (navigator.webdriver || navigator.userAgent.includes('HeadlessChrome')) return
  const script = document.createElement('script')
  script.src = 'https://cdn.counter.dev/script.js'
  script.dataset.id = 'b292b0a3-43f3-49c9-90ba-db813d31d8e2'
  script.dataset.utcoffset = '3'
  document.head.append(script)

  window.__counterTrack = (page) => {
    if (typeof page !== 'string' || !page.startsWith('/funnel/')) return
    const payload = new URLSearchParams({ id: script.dataset.id, page, utcoffset: script.dataset.utcoffset })
    if (navigator.sendBeacon) navigator.sendBeacon('https://t.counter.dev/trackpage', payload)
    else fetch('https://t.counter.dev/trackpage', { method: 'POST', body: payload, keepalive: true })
  }
})()
