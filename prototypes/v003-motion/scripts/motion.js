/* global document,window,matchMedia,localStorage */
window.motion = (() => {
  const $ = (id) => document.getElementById(id)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const menus = [...document.querySelectorAll('.motion-picker')]
  const running = new Set()
  let level = 'full'
  const options = { sound: false }
  const toggles = document.querySelectorAll('.sound-toggle')
  const audio = window.atlasSound
  const supported = !!(window.AudioContext || window.webkitAudioContext)
  let revision = 0
  function showSound(message) {
    for (const button of toggles) {
      button.setAttribute('aria-pressed', String(options.sound))
      button.title = message || (options.sound ? '关闭音效' : '开启音效')
    }
  }
  function setSound(enabled, message) {
    revision++
    options.sound = enabled
    if (!enabled) audio.mute()
    showSound(message)
    try {
      localStorage.setItem('ag3-sound', enabled ? 'on' : 'off')
    } catch {
      /* session only */
    }
  }
  async function cue(kind) {
    if (!options.sound) return
    const current = revision
    const ready = await audio.enable()
    if (current !== revision) return
    if (ready) audio.play(kind)
    else setSound(false, '音效启动失败，点击重试')
  }
  try {
    options.sound = supported && localStorage.getItem('ag3-sound') === 'on'
  } catch {
    /* default to silent */
  }
  for (const button of toggles) {
    button.innerHTML = `<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"
      stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <path d="M3 9h4l5-4v14l-5-4H3Z"/>
      <path class="silent" d="m16 10 5 5m0-5-5 5"/>
      <path class="audible" d="M16 9q3 3 0 6m3-9q6 6 0 12"/>
    </svg>`
    button.disabled = !supported
    button.onclick = () => {
      setSound(!options.sound)
      if (options.sound) cue('on')
    }
  }
  showSound(supported ? '' : '浏览器不支持音效')
  function stop() {
    $('board').classList.remove('flying')
    for (const a of running) a.cancel()
    running.clear()
    document.querySelectorAll('.outgoing,.ghost').forEach((el) => el.remove())
  }
  function update() {
    stop()
    level = reduced.matches ? 'off' : menus[0].value
    document.body.dataset.motion = level
    for (const menu of menus) {
      menu.disabled = reduced.matches
      menu.title = reduced.matches ? '系统已开启减少动态' : '动效强度'
      if (reduced.matches) menu.value = 'off'
    }
    $('motionHint').textContent = reduced.matches ? '系统减少动态' : ''
  }
  function restore() {
    let v
    try {
      v = localStorage.getItem('ag3-motion')
    } catch {
      v = 'full'
    }
    menus.forEach((m) => (m.value = ['light', 'off'].includes(v) ? v : 'full'))
    update()
  }
  menus.forEach(
    (m) =>
      (m.onchange = () => {
        for (const other of menus) other.value = m.value
        try {
          localStorage.setItem('ag3-motion', m.value)
        } catch {
          /* session only */
        }
        update()
      }),
  )
  reduced.onchange = restore
  restore()
  function play(el, frames, duration, delay = 0, easing = 'cubic-bezier(.22,.78,.2,1)') {
    if (!el || level === 'off') return
    const a = el.animate(frames, { duration, delay, easing, fill: 'backwards' })
    running.add(a)
    a.onfinish = a.oncancel = () => running.delete(a)
    return a
  }
  const fade = (el, time = 160, delay = 0) =>
    play(el, [{ opacity: 0 }, { opacity: 1 }], time, delay)
  function title(el, delay, reverse = false) {
    const frames = [
      { opacity: 0, transform: 'translateY(.38em)', filter: 'blur(.10em)' },
      { opacity: 1, transform: 'translateY(0)', filter: 'blur(0)' },
    ]
    play(
      el,
      reverse ? frames.reverse() : frames,
      reverse ? 175 : 350,
      delay,
      reverse ? 'ease-in' : 'cubic-bezier(.22,1,.36,1)',
    )
  }
  function trace(el, duration, delay, dir = 1) {
    const length = Math.ceil(el.getTotalLength()) || 1
    play(
      el,
      [
        { strokeDasharray: length, strokeDashoffset: dir * length, opacity: 0 },
        { strokeDasharray: length, strokeDashoffset: 0, opacity: 1 },
      ],
      duration,
      delay,
    )
  }
  function reveal(svg, l, index, dir = 1) {
    const parts = svg.querySelector('#g' + index)?.children
    if (!parts) return
    const k = l.k
    Array.from(parts).forEach((g, i) => {
      const rank = dir < 0 ? parts.length - 1 - i : i
      const delay = 125 + (rank * 227) / parts.length
      const shape = g.firstElementChild
      if ([1, 2, 3, 6, 7].includes(k)) {
        trace(shape, 245, delay, dir)
        if (k === 3) play(shape, [{ scale: '.62' }, { scale: '1' }], 240, delay)
      } else if (k === 5) {
        // One wave per row keeps high density dot fields responsive.
        g.style.transformBox = 'fill-box'
        g.style.transformOrigin = 'center'
        play(
          g,
          [
            { opacity: 0, scale: '.45' },
            { opacity: 1, scale: '1' },
          ],
          220,
          delay,
        )
      } else if (k === 4) {
        play(
          g,
          [
            { opacity: 0, scale: '1.13' },
            { opacity: 1, scale: '1' },
          ],
          205,
          delay,
        )
      } else {
        play(
          g,
          [
            { rotate: -dir * 32 + 'deg', opacity: 0, scale: '.78' },
            { rotate: '0deg', opacity: 1, scale: '1' },
          ],
          245,
          delay,
        )
      }
    })
  }
  // The outgoing SVG shares the page with the next one for a fraction of a second.
  function retire(old, dir) {
    if (!old) return
    const copy = old.outerHTML
      .replace(/id="([^"]+)"/g, 'id="out-$1"')
      .replace(/(url\(#|href="#)/g, '$1out-')
    $('art').insertAdjacentHTML('beforeend', copy)
    const ghost = $('art').lastElementChild
    ghost.classList.add('outgoing')
    ghost.setAttribute('aria-hidden', 'true')
    const a = play(
      ghost,
      [
        { opacity: 1 },
        { opacity: 0.21, offset: 0.55 },
        { opacity: 0, scale: '.88', rotate: -dir * 9 + 'deg' },
      ],
      235,
    )
    a.finished.then(
      () => ghost.remove(),
      () => ghost.remove(),
    )
  }
  function turn(old, l, index, dir) {
    cue('turn')
    const svg = $('art').firstElementChild
    if (level !== 'full') {
      fade(svg)
      return
    }
    retire(old, dir)
    fade(svg, 145, 78)
    play(
      $('count'),
      [
        { opacity: 0, translate: '0 ' + dir * 14 + 'px' },
        { opacity: 1, translate: '0 0' },
      ],
      245,
    )
    ;['folio', 'name', 'note'].forEach((id, i) => title($(id), 82 + i * 69))
    const frame = svg.querySelector('.decoration')
    if (frame) frame.querySelectorAll('path').forEach((p) => trace(p, 265, 100, dir))
    if (frame)
      play(
        frame,
        [
          { rotate: dir * 12 + 'deg', scale: '.92', opacity: 0.1 },
          { rotate: '0deg', scale: '1', opacity: 1 },
        ],
        360,
        90,
      )
    reveal(svg, l, index, dir)
  }
  function rect(el) {
    return el.getBoundingClientRect()
  }
  function fly(el, from, to, delay = 0) {
    if (!from?.width || !to?.width) return
    const x = from.x + from.width / 2 - to.x - to.width / 2,
      y = from.y + from.height / 2 - to.y - to.height / 2
    const s =
      Math.min(from.width / 740, from.height / 640) / Math.min(to.width / 740, to.height / 640)
    play(
      el,
      [
        { translate: `${x}px ${y}px`, scale: String(s) },
        { translate: '0 0', scale: '1' },
      ],
      505,
      delay,
      'cubic-bezier(.65,0,.19,1)',
    )
  }
  function overlay(el) {
    const box = rect(el),
      clone = el.cloneNode(true)
    clone.classList.add('ghost')
    clone.inert = true
    // Copy typography and ID-based layout rules before removing duplicate IDs.
    const originals = [el, ...el.querySelectorAll('*')]
    ;[clone, ...clone.querySelectorAll('*')].forEach((node, i) => {
      if (node.namespaceURI !== 'http://www.w3.org/1999/xhtml') return
      const style = window.getComputedStyle(originals[i])
      for (const key of [
        'font',
        'display',
        'padding',
        'margin',
        'height',
        'width',
        'overflow',
        'letterSpacing',
        'lineHeight',
        'gap',
        'alignItems',
        'border',
        'backgroundColor',
        'color',
        'flex',
        'maxWidth',
        'minHeight',
      ]) {
        node.style[key] = style[key]
      }
    })
    clone.removeAttribute('id')
    clone.querySelectorAll('[id]').forEach((c) => c.removeAttribute('id'))
    Object.assign(clone.style, {
      position: 'fixed',
      top: box.top + 'px',
      left: box.left + 'px',
      width: box.width + 'px',
      height: box.height + 'px',
      pointerEvents: 'none',
      margin: 0,
      zIndex: 6,
    })
    document.body.append(clone)
    ;[clone, ...clone.querySelectorAll('*')].forEach((node, i) => {
      if (originals[i].scrollTop) node.scrollTop = originals[i].scrollTop
    })
    return clone
  }
  function removeAfter(a, el) {
    a.finished.then(
      () => el.remove(),
      () => el.remove(),
    )
  }
  function shift(entering, swap) {
    cue(entering ? 'enter' : 'back')
    stop()
    const art = $('art'),
      board = $('board'),
      source = entering ? art.firstElementChild : board
    const from = rect(source)
    const number = entering ? $('count') : $('caption').querySelector('small')
    const numBox = rect(number)
    const full = level === 'full'
    if (full) {
      if (entering) {
        const lead = overlay(document.querySelector('.ap-lead'))
        lead.querySelectorAll('h1 > *').forEach((el, i) => title(el, i * 42, true))
        removeAfter(play(lead, [{ opacity: 1 }, { opacity: 0 }], 245, 65), lead)
      } else {
        document.querySelectorAll('#workspace > aside:not([hidden])').forEach((side) => {
          const ghost = overlay(side)
          removeAfter(
            play(
              ghost,
              [
                { opacity: 1 },
                { opacity: 0, translate: (side.id === 'left' ? '-' : '') + '80px 0' },
              ],
              215,
            ),
            ghost,
          )
        })
      }
    }
    swap()
    const dest = entering ? board : art.firstElementChild
    if (!full) {
      fade(dest)
      return
    }
    const target = rect(dest)
    // Board uses a square viewBox. Normalize both bounds to their rendered SVG units.
    const normalized = (r, isBoard) => {
      const side = Math.min(r.width * (isBoard ? 1 : 640 / 740), r.height)
      return {
        width: side,
        height: side,
        x: r.x + (r.width - side) / 2,
        y: r.y + (r.height - side) / 2,
      }
    }
    fly(dest, normalized(from, !entering), normalized(target, entering), 95)
    if (entering) {
      board.classList.add('flying')
      window.setTimeout(() => board.classList.remove('flying'), 660)
      document.querySelectorAll('aside').forEach((el) =>
        play(
          el,
          [
            { clipPath: 'inset(50% 0)', opacity: 0 },
            { clipPath: 'inset(0)', opacity: 1 },
          ],
          290,
          288,
        ),
      )
      document.querySelectorAll('#params details,#library .row').forEach((el, i) =>
        play(
          el,
          [
            { opacity: 0, translate: '0 7px' },
            { opacity: 1, translate: '0 0' },
          ],
          175,
          430 + (i % 8) * 19,
        ),
      )
      fade($('studio').querySelector('header'), 220, 160)
    } else {
      document.querySelectorAll('.ap-lead h1 > *').forEach((el, i) => title(el, 235 + 70 * i))
      fade(document.querySelector('.ap-lead [aria-live]'), 260, 390)
      fade(document.querySelector('.ap-controls'), 225, 435)
    }
    const next = entering ? $('caption').querySelector('small') : $('count')
    if (numBox.width && rect(next).width) fly(next, numBox, rect(next), 100)
  }
  function view(svg, m, draw) {
    stop()
    const prev = svg.querySelector('.decoration')
    draw()
    if (level !== 'full') {
      fade(svg)
      return
    }
    if (prev && m !== 0) {
      const target = svg.id === 'art' ? svg.firstElementChild : svg
      target.prepend(prev)
      removeAfter(play(prev, [{ opacity: 1 }, { opacity: 0 }], 300), prev)
    }
    if (m === 1) {
      svg.querySelectorAll('.guides path').forEach((p) => trace(p, 430, 0))
      svg.querySelectorAll('.guides rect,.guides circle').forEach((c) => fade(c, 210, 205))
    } else fade(svg.querySelector('.decoration') || svg, 300)
  }
  return {
    stop,
    play,
    fade,
    turn,
    shift,
    view,
    rect,
    overlay,
    options,
    cue,
    get full() {
      return level === 'full'
    },
  }
})()
