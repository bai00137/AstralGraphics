/* global window,document,localStorage,matchMedia,URL,Blob,DOMParser */
;(() => {
  const { list, schema, fresh, pattern, frame } = window.graphics
  const $ = (id) => document.getElementById(id)
  const narrow = matchMedia('(max-width:960px)'),
    motion = window.motion
  const click = (id, fn) => ($(id).onclick = fn)
  const read = (key) => {
    try {
      return JSON.parse(localStorage.getItem('ag3-' + key)) || []
    } catch {
      return []
    }
  }
  const write = (key, data) => {
    try {
      localStorage.setItem('ag3-' + key, JSON.stringify(data))
    } catch {
      info('浏览器存储不可用，请另存 JSON')
    }
  }
  const favorites = read('stars'),
    recent = read('recent'),
    presets = read('presets')
  let layers = [fresh(0)],
    index = 0,
    editing = false,
    mode = 0,
    tab = 0,
    filter = 0,
    search = '',
    space = false,
    hand = false
  const active = () => layers[index],
    board = $('board'),
    art = $('art')
  const info = (s) => ($('status').textContent = s)
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
  let states = [],
    future = []
  const snapshot = () => JSON.stringify({ layers, index })
  function before() {
    const s = snapshot()
    if (states.at(-1) !== s) states.push(s)
    if (states.length > 70) states.shift()
    future.length = 0
  }
  function history(from, to) {
    if (!from.length) return
    to.push(snapshot())
    ;({ layers, index } = JSON.parse(from.pop()))
    refresh()
  }
  const pressed = (el, value) => el.setAttribute('aria-pressed', value)
  const group = (id, value) => [...$(id).children].forEach((b, i) => pressed(b, i === value))
  function remember(k) {
    if (recent.includes(k)) recent.splice(recent.indexOf(k), 1)
    recent.unshift(k)
    write('recent', recent)
  }
  // Atlas navigation switches independent working sets. No edits or undo entries cross plates.
  const sessions = new Map()
  // The tab owns the draft even if its selected layer changes generator.
  let plate = 0
  function browse(k, dir = Math.sign(k - plate)) {
    if (editing || k === plate) return
    motion.stop()
    const old = art.firstElementChild
    sessions.set(plate, { layers, index, states, future })
    plate = k
    ;({ layers, index, states, future } = sessions.get(k) ?? {
      layers: [fresh(k)],
      index: 0,
      states: [],
      future: [],
    })
    sessions.delete(k)
    remember(k)
    paint()
    motion.turn(old, active(), index, dir)
  }
  function step(dir) {
    browse((plate + dir + list.length) % list.length, dir)
  }
  function choose(k, add = false) {
    if (!add && active().locked) {
      if (editing) return info('请先解锁当前图层')
      add = true
    }
    const old = lib.querySelector('.on')?.getBoundingClientRect()
    before()
    if (add) {
      index = layers.length
      layers.push(fresh(k))
    } else if (active().k !== k) layers[index] = fresh(k)
    remember(k)
    refresh()
    const selected = lib.querySelector('.on')
    if (old && selected && motion.full && !narrow.matches) {
      const mark = document.createElement('span')
      mark.className = 'indicator'
      selected.append(mark)
      const slide = motion.play(
        mark,
        [
          { translate: '0 ' + (old.y - selected.getBoundingClientRect().y) + 'px' },
          { translate: '0 0' },
        ],
        220,
      )
      slide.finished.then(
        () => mark.remove(),
        () => mark.remove(),
      )
    }
    motion.fade(board)
  }
  function scene() {
    return layers.map((l, i) => (l.visible ? pattern(l, i) : '')).join('')
  }
  function guides(l) {
    const r = l.r / 2.5
    return `<g class="guides" transform="translate(${l.x / 2.5} ${l.y / 2.5})" fill="none" stroke="var(--blue)" stroke-width="1.3">
 <path d="M-320 0H320M0 -320V320" opacity=".42"/>
 <g transform="rotate(${l.angle})"><circle r="${r}" stroke-dasharray="4 4"/><path d="M0 0H${r}M0 0V-${r}"/>
 <g fill="var(--pane)"><circle cx="${r}" r="6"/><rect x="-6" y="-${r + 6}" width="12" height="12"/><circle r="6"/></g>
 <g fill="transparent" stroke="none"><circle data-drag="r" cx="${r}" r="18"/><circle data-drag="angle" cy="-${r}" r="18"/><circle data-drag="xy" r="20"/></g></g>
 <text x="10" y="-12" fill="var(--blue)" stroke="none" font-size="14" font-family="Consolas">R ${l.r} px · ${l.angle}°</text></g>`
  }
  function paint() {
    const l = active(),
      k = l.k,
      p = list[k]
    const content = scene()
    const svg =
      (mode === 0 ? '<g class="decoration">' + frame(plate) + '</g>' : '') +
      `<g opacity="${mode === 1 ? 0.5 : 1}">${content}</g>` +
      (mode === 1 && l.visible ? guides(l) : '')
    $('undo').disabled = !states.length
    $('redo').disabled = !future.length
    if (!editing) {
      $('folio').textContent = `Plate 0${plate + 1}\u3000 /\u3000 ${p[1]}`
      $('name').textContent = plate === k ? p[0] : list[plate][0] + ' · ' + p[0]
      $('note').textContent =
        mode === 1
          ? `数量 ${l.n}，半径 ${l.r} px，旋转 ${l.angle}°。拖动改变半径，滚轮调整数量。`
          : p[3]
      art.innerHTML = `<svg viewBox="-370 -320 740 640">${svg}</svg>`
      $('count').textContent = `0${plate + 1} / 08`
      group('plates', plate)
      pressed($('inspect'), mode === 1)
      return
    }
    board.innerHTML = svg
    $('caption').innerHTML = `<small>0${plate + 1}</small>${p[0]}<i>${p[1]}</i>`
    group('modes', mode)
    group('tabs', tab)
    info(
      l.locked
        ? '图层已锁定'
        : !l.visible
          ? '图层已隐藏'
          : mode === 1
            ? '拖动圆心、圆周与方形手柄 · Shift 吸附'
            : '空格平移\u3000滚轮缩放\u3000Tab 专注',
    )
  }
  function refresh() {
    paint()
    if (editing) {
      library()
      params()
    }
  }
  function changeMode(m) {
    if (m === mode) return
    mode = m
    motion.view(editing ? board : art, m, paint)
  }
  $('plates').innerHTML = list.map((p, k) => `<button>0${k + 1}\u3000${p[0]}</button>`).join('')
  function bind(id, fn) {
    ;[...$(id).children].forEach((b, i) => (b.onclick = () => fn(i)))
  }
  bind('plates', (k) => browse(k))
  bind('tabs', (i) => {
    tab = i
    group('tabs', tab)
    library()
  })
  bind('modes', changeMode)
  click('next', () => step(1))
  click('prev', () => step(-1))
  click('inspect', () => changeMode(mode === 1 ? 0 : 1))
  let zoom = 1,
    panX = 0,
    panY = 0
  function view() {
    board.style.transform = `translate(${panX}px,${panY}px) scale(${zoom})`
    $('fit').textContent = Math.round(zoom * 100) + '%'
  }
  function fit() {
    zoom = 1
    panX = panY = 0
    view()
  }
  function panels(left, right) {
    if (previous && (left || right)) {
      previous = null
      $('focus').textContent = '专注'
      pressed($('focus'), false)
    }
    $('left').hidden = !left
    $('right').hidden = !right
    pressed($('tree'), left)
    pressed($('panel'), right)
  }
  function layout() {
    previous = null
    $('focus').textContent = '专注'
    pressed($('focus'), false)
    panels(!narrow.matches, !narrow.matches)
    fit()
  }
  narrow.onchange = layout
  click('start', () =>
    motion.shift(true, () => {
      art.replaceChildren()
      editing = true
      $('atlas').hidden = true
      $('studio').hidden = false
      layout()
      remember(active().k)
      refresh()
    }),
  )
  click('back', () =>
    motion.shift(false, () => {
      board.replaceChildren()
      editing = false
      $('studio').hidden = true
      $('atlas').hidden = false
      if (mode === 2) mode = 0
      paint()
    }),
  )
  click('tree', () => panels($('left').hidden, !narrow.matches && !$('right').hidden))
  click('panel', () => panels(!narrow.matches && !$('left').hidden, $('right').hidden))
  let previous = null
  function focus() {
    const box = motion.rect(board)
    const leaving = !previous
    const sides =
      leaving && motion.full
        ? [...document.querySelectorAll('#workspace > aside:not([hidden])')].map(motion.overlay)
        : []
    if (previous) {
      panels(...previous)
      previous = null
    } else {
      previous = [$('left').hidden ? false : true, !$('right').hidden]
      panels(false, false)
    }
    $('focus').textContent = previous ? '退出专注' : '专注'
    pressed($('focus'), !!previous)
    if (!motion.full) {
      motion.fade(board)
      return
    }
    const after = motion.rect(board)
    motion.play(board, [{ translate: box.x - after.x + 'px 0' }, { translate: '0 0' }], 320)
    const nodes = leaving ? sides : document.querySelectorAll('aside:not([hidden])')
    nodes.forEach((el) => {
      const frames = [
        { translate: (motion.rect(el).x < 20 ? '-' : '') + '100% 0', opacity: 0 },
        { translate: '0 0', opacity: 1 },
      ]
      const a = motion.play(el, leaving ? frames.reverse() : frames, 320)
      if (leaving)
        a.finished.then(
          () => el.remove(),
          () => el.remove(),
        )
    })
  }
  click('focus', focus)
  click('theme', () => {
    if (motion.full) document.body.classList.add('theme-shift')
    document.body.classList.toggle('dark')
    window.setTimeout(() => document.body.classList.remove('theme-shift'), 360)
  })
  click('undo', () => history(states, future))
  click('redo', () => history(future, states))
  click('fit', fit)
  click('hand', () => {
    hand = !hand
    pressed($('hand'), hand)
  })
  const scale = (f) => {
    zoom = clamp(zoom * f, 0.25, 6)
    view()
  }
  click('minus', () => scale(1 / 1.2))
  click('plus', () => scale(1.2))
  $('bg').onchange = () => {
    const i = $('bg').selectedIndex
    board.classList.toggle('check', i === 1)
    board.style.backgroundColor = ['transparent', 'transparent', '#fff', '#191d23'][i]
  }
  const lib = $('library'),
    fields = $('params')
  const icon = (k, id) =>
    `<svg viewBox="-280 -280 560 560" aria-hidden="true">${pattern({ ...fresh(k), n: [18, 9, 7, 5, 30, 6, 5, 24][k], weight: 10, ...(k === 0 ? { v: 20 } : {}) }, 'mini' + id)}</svg>`
  function catalog() {
    const ids = (filter === 2 ? recent : list.map((_, i) => i)).filter(
      (i) =>
        (filter !== 1 || favorites.includes(i)) &&
        list[i].join(' ').toLowerCase().includes(search.toLowerCase()),
    )
    $('items').innerHTML =
      (filter === 2 ? ['最近使用'] : ['基础几何', '阵列与纹理', '工业装饰', '地形与空间'])
        .map((g) => {
          const a = ids.filter((i) => filter === 2 || list[i][4] === g)
          return a.length
            ? `<h3>${g}</h3>` +
                a
                  .map(
                    (i) =>
                      `<div class="row ${active().k === i ? 'on' : ''}"><button class="item" data-pick="${i}">${icon(i, i)}${list[i][0]}</button><button class="star" aria-label="收藏${list[i][0]}" data-star="${i}">${favorites.includes(i) ? '★' : '☆'}</button></div>`,
                  )
                  .join('')
            : ''
        })
        .join('') || '<p>暂无图形</p>'
  }
  function library() {
    if (tab === 0) {
      lib.innerHTML =
        '<input id="search" placeholder="搜索图形…" aria-label="搜索图形"><div class="tabs" id="filters"><button>全部</button><button>收藏</button><button>最近</button></div><div id="items"></div>'
      $('search').value = search
      $('search').oninput = (e) => {
        search = e.target.value
        catalog()
      }
      group('filters', filter)
      bind('filters', (i) => {
        filter = i
        group('filters', i)
        catalog()
      })
      catalog()
    } else if (tab === 1) {
      lib.innerHTML =
        `<div class="line"><button data-op="new">＋ 新建</button><button data-op="copy">复制</button><button data-op="del">删除</button></div>` +
        layers
          .map(
            (l, i) =>
              `<div class="row ${i === index ? 'on' : ''}"><button class="item" data-layer="${i}">${i + 1}\u3000${list[l.k][0]}</button><button data-eye="${i}">${l.visible ? '隐藏' : '显示'}</button><button data-lock="${i}">${l.locked ? '解锁' : '锁定'}</button></div>`,
          )
          .reverse()
          .join('') +
        `<div class="line"><button data-op="up">↑ 上移</button><button data-op="down">↓ 下移</button></div><label>混合模式 <select id="blend"><option value="normal">正常</option><option value="multiply">正片叠底</option><option value="screen">滤色</option><option value="difference">差值</option></select></label>`
      $('blend').value = active().blend
      $('blend').disabled = active().locked
      $('blend').onchange = (e) => {
        before()
        active().blend = e.target.value
        paint()
      }
    } else
      lib.innerHTML =
        presets
          .map(
            (l, i) =>
              `<div class="row"><button class="item" data-use="${i}">${icon(l.k, i)}${list[l.k][0]} · ${i + 1}</button><button data-remove="${i}">删除</button></div>`,
          )
          .join('') || '<p>调整参数后，点击「保存预设」。</p>'
  }
  lib.onclick = (e) => {
    const d = e.target.closest('button')?.dataset
    if (!d) return
    if ('pick' in d) {
      choose(+d.pick)
      if (narrow.matches) panels(false, false)
      return
    }
    if ('star' in d) {
      const i = +d.star
      if (favorites.includes(i)) favorites.splice(favorites.indexOf(i), 1)
      else favorites.push(i)
      write('stars', favorites)
      catalog()
      if (motion.full)
        motion.play(
          lib.querySelector('[data-star="' + i + '"]'),
          [{ scale: '1' }, { scale: '1.38' }, { scale: '1' }],
          200,
        )
      return
    }
    if ('layer' in d) {
      index = +d.layer
      refresh()
      return
    }
    if ('remove' in d) {
      presets.splice(+d.remove, 1)
      write('presets', presets)
      library()
      return
    }
    if ('lock' in d || 'eye' in d) {
      before()
      const l = layers[+(d.lock ?? d.eye)]
      if ('lock' in d) l.locked = !l.locked
      else l.visible = !l.visible
      refresh()
      return
    }
    if (d.op === 'new') {
      choose(0, true)
      tab = 0
      refresh()
      return
    }
    if (active().locked) return
    if ('use' in d) {
      before()
      layers[index] = validate(presets[+d.use])
      refresh()
      return
    }
    if (!d.op) return
    if (d.op === 'del' && layers.length === 1) return info('至少保留一个图层')
    before()
    if (d.op === 'copy') {
      layers.splice(index + 1, 0, { ...active() })
      index++
    }
    if (d.op === 'del' && layers.length > 1) {
      layers.splice(index, 1)
      index = Math.max(0, index - 1)
    }
    if (['up', 'down'].includes(d.op)) {
      const j = clamp(index + (d.op === 'up' ? 1 : -1), 0, layers.length - 1)
      if (!layers[j].locked) {
        ;[layers[j], layers[index]] = [layers[index], layers[j]]
        index = j
      }
    }
    refresh()
  }
  click('preset', () => {
    presets.push({ ...active(), locked: false, visible: true })
    write('presets', presets)
    tab = 2
    refresh()
    if (narrow.matches) panels(true, false)
  })
  click('reset', () => {
    if (!active().locked) {
      before()
      layers[index] = fresh(active().k)
      refresh()
    }
  })
  const openGroups = new Set(['基础图形', '排列', '外观'])
  function params() {
    const l = active(),
      s = schema(l.k)
    const sliders = (...keys) =>
      keys
        .map((key) => {
          const [title, min, max, step, , unit = ''] = s[key]
          const attrs = `data-key="${key}" min="${min}" max="${max}" step="${step}" value="${l[key]}" aria-label="${title}"`
          return `<div class="field"><button data-default="${key}" title="恢复默认值">${title} ↺</button><div class="space"></div>${key === 'seed' ? '<button id="dice" title="随机种子">⚄</button>' : ''}<input type="number" ${attrs}><small>${unit}</small></div><input type="range" ${attrs}>`
        })
        .join('')
    const section = (title, text) =>
      `<details ${openGroups.has(title) ? 'open' : ''}><summary>${title}</summary>${text}</details>`
    const check = (key, title) =>
      `<label>${title}<input type="checkbox" data-key="${key}" ${l[key] ? 'checked' : ''}></label>`
    const color = (key, title) =>
      `<label>${title}<span id="${key}Code">${l[key]}</span><input type="color" data-key="${key}" value="${l[key]}"></label>`
    fields.innerHTML =
      (l.k === 0
        ? section(
            '基础图形',
            `<label>图形类型<select data-key="shape">${['叶片', '圆点', '矩形', ...(l.custom ? ['自定义'] : [])].map((x) => `<option ${x === l.shape ? 'selected' : ''}>${x}</option>`).join('')}</select></label><button id="importSvg" class="outline">导入 SVG</button>`,
          )
        : '') +
      section('排列', sliders('n', 'r', 'angle', 'v', 'growth')) +
      section('位置', sliders('x', 'y')) +
      section(
        '外观',
        color('color', l.k === 0 || l.k === 5 ? '填充' : '线条') +
          check('stroke', '自定义描边') +
          color('edge', '描边色') +
          sliders('weight', 'opacity'),
      ) +
      section('变化', sliders('seed', 'jitter')) +
      section(
        '印刷效果',
        check('dots', '半调网点') + check('offset', '套印偏移') + check('grain', '纸张纹理'),
      )
    fields.querySelectorAll('details').forEach(
      (el) =>
        (el.ontoggle = () => {
          if (el.isConnected) openGroups[el.open ? 'add' : 'delete'](el.firstChild.textContent)
        }),
    )
    fields.querySelectorAll('input,select,button').forEach((el) => (el.disabled = l.locked))
    if ($('importSvg')) click('importSvg', () => $('vector').click())
    click('dice', () => {
      before()
      l.seed = 1 + Math.floor(Math.random() * 9999)
      sync('seed')
      paint()
    })
  }
  function sync(key) {
    fields.querySelectorAll('[data-key="' + key + '"]').forEach((el) => (el.value = active()[key]))
  }
  function set(key, value) {
    const l = active(),
      [, min, max, step] = schema(l.k)[key]
    l[key] = +clamp(min + Math.round((value - min) / step) * step, min, max).toFixed(3)
  }
  fields.addEventListener('click', (e) => {
    const summary = e.target.closest('summary')
    if (!summary || !motion.full) return
    const el = summary.parentElement
    e.preventDefault()
    const start = el.offsetHeight,
      opening = !el.open
    if (el.getAnimations().length) return
    el.open = opening
    const end = el.offsetHeight
    el.open = true
    const a = motion.play(
      el,
      [
        { height: start + 'px', overflow: 'hidden' },
        { height: end + 'px', overflow: 'hidden' },
      ],
      240,
    )
    a.finished.then(
      () => (el.open = opening),
      () => (el.open = opening),
    )
  })
  fields.onclick = (e) => {
    const k = e.target.dataset.default
    if (k) {
      before()
      active()[k] = schema(active().k)[k][4]
      if (k === 'n' && !active().k) {
        active().v = 7.5
        sync('v')
      }
      sync(k)
      paint()
    }
  }
  fields.ondblclick = (e) => {
    if (e.target.type === 'number') e.target.select()
  }
  fields.oninput = (e) => {
    const el = e.target,
      k = el.dataset.key,
      l = active()
    if (!k || l.locked) return
    if (el.type === 'number' && !el.value) return
    if (!el.dataset.busy) {
      before()
      el.dataset.busy = '1'
    }
    if (k in schema(l.k)) {
      set(k, +el.value)
      if (k === 'n' && l.k === 0) {
        l.v = +(360 / l.n).toFixed(3)
        sync('v')
      }
      if (el.type === 'range') sync(k)
      else fields.querySelector('input[type=range][data-key="' + k + '"]').value = l[k]
    } else {
      l[k] = el.type === 'checkbox' ? el.checked : el.value
      if (el.type === 'color') $(k + 'Code').textContent = el.value
    }
    paint()
  }
  fields.onchange = (e) => {
    delete e.target.dataset.busy
    if (e.target.type === 'number') sync(e.target.dataset.key)
  }
  fields.onfocusout = (e) => {
    if (e.target.type === 'number') sync(e.target.dataset.key)
  }
  function gestures(surface, isAtlas) {
    let drag
    surface.onpointerdown = (e) => {
      if (e.button > 1) return
      motion.stop()
      if (isAtlas && e.pointerType === 'touch') {
        drag = { kind: 'swipe', id: e.pointerId, x: e.clientX, y: e.clientY }
        surface.setPointerCapture(e.pointerId)
        return
      }
      if (!isAtlas) document.activeElement.blur()
      const kind =
        !isAtlas && (hand || space || e.button === 1)
          ? 'pan'
          : isAtlas
            ? 'r'
            : e.target.dataset.drag
      if (!kind || (kind !== 'pan' && (active().locked || mode === 2))) return
      const rect = (isAtlas ? art.querySelector('svg') : board).getBoundingClientRect(),
        l = active()
      const ratio = 2.5 * Math.max((isAtlas ? 740 : 640) / rect.width, 640 / rect.height)
      drag = {
        kind,
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        px: panX,
        py: panY,
        l: { ...l },
        ratio,
        cx: rect.x + rect.width / 2 + l.x / ratio,
        cy: rect.y + rect.height / 2 + l.y / ratio,
      }
      surface.setPointerCapture(e.pointerId)
      if (kind !== 'pan') before()
    }
    surface.onpointermove = (e) => {
      if (!drag || drag.kind === 'swipe' || e.pointerId !== drag.id) return
      const { kind, x, y, ratio, l, cx, cy, px, py } = drag,
        dx = e.clientX - x,
        dy = e.clientY - y
      if (kind === 'pan') {
        panX = px + dx
        panY = py + dy
        view()
        return
      }
      if (kind === 'r') {
        const value =
          l.r + ratio * (Math.hypot(e.clientX - cx, e.clientY - cy) - Math.hypot(x - cx, y - cy))
        set('r', e.shiftKey ? Math.round(value / 10) * 10 : value)
      }
      if (kind === 'xy') {
        for (const [key, d] of [
          ['x', dx],
          ['y', dy],
        ]) {
          const v = l[key] + d * ratio
          set(key, e.shiftKey ? Math.round(v / 10) * 10 : Math.abs(v) < 6 ? 0 : v)
        }
      }
      if (kind === 'angle') {
        const a = (Math.atan2(e.clientX - cx, cy - e.clientY) * 180) / Math.PI
        set('angle', e.shiftKey ? Math.round(a / 15) * 15 : a)
      }
      if (!isAtlas) ['x', 'y', 'r', 'angle'].forEach(sync)
      paint()
    }
    surface.onpointerup = (e) => {
      if (drag?.kind === 'swipe' && drag.id === e.pointerId) {
        const dx = e.clientX - drag.x,
          dy = e.clientY - drag.y
        if (Math.abs(dx) > 45 && Math.abs(dx) > 1.5 * Math.abs(dy)) step(dx < 0 ? 1 : -1)
      }
      drag = null
    }

    surface.onpointercancel = surface.onlostpointercapture = () => (drag = null)
    surface.onwheel = (e) => {
      e.preventDefault()
      if (isAtlas) {
        if (active().locked) return
        before()
        const l = active()
        set('n', l.n + (e.deltaY < 0 ? 1 : -1))
        if (!l.k) l.v = +(360 / l.n).toFixed(3)
        paint()
      } else scale(e.deltaY < 0 ? 1.1 : 1 / 1.1)
    }
  }
  gestures(art, true)
  gestures($('viewport'), false)
  $('stage').addEventListener('pointerdown', (e) => {
    if (narrow.matches && $('viewport').contains(e.target)) panels(false, false)
  })
  document.onkeydown = (e) => {
    if ($('export').open) return
    if (!editing) {
      if (
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.target.matches('select,input,textarea') &&
        ['ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault()
        step(e.key === 'ArrowRight' ? 1 : -1)
      }
      return
    }
    if (e.key === 'Escape') {
      if (previous) focus()
      else if (narrow.matches) panels(false, false)
      return
    }
    if (e.target.matches('input,select,textarea,[contenteditable]')) return
    if (e.key === 'Tab' && !e.shiftKey && e.target === document.body) {
      e.preventDefault()
      focus()
      $('focus').focus()
    } else if (e.key === 'Tab' && !e.shiftKey && e.target === $('focus') && previous) {
      e.preventDefault()
      focus()
      $('back').focus()
    }
    if (e.code === 'Space' && (e.target === document.body || e.target === board)) {
      space = true
      e.preventDefault()
    }
    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase()
      if (['z', 'y', 's'].includes(key)) {
        e.preventDefault()
        $(key === 's' ? 'save' : key === 'y' || e.shiftKey ? 'redo' : 'undo').click()
      }
    }
  }
  document.onkeyup = (e) => {
    if (e.code === 'Space') space = false
  }
  window.onblur = () => (space = false)
  function customPath(d, box) {
    if (
      typeof d !== 'string' ||
      !d ||
      d.length > 50000 ||
      !/^[Mm][0-9MmLlHhVvCcSsQqTtAaZzEe., +\r\n\t-]+$/.test(d) ||
      !Array.isArray(box) ||
      box.length !== 4 ||
      !box.every((x) => Number.isFinite(x) && Math.abs(x) < 1e7) ||
      Math.min(box[2], box[3]) < 0.001
    )
      throw Error()
    const [x, y, w, h] = box
    return `<path transform="scale(${90 / Math.max(w, h)}) translate(${-x - w / 2} ${-y - h / 2})" d="${d}"/>`
  }
  $('vector').onchange = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      const xml = new DOMParser().parseFromString(await file.text(), 'image/svg+xml')
      const paths = xml.querySelectorAll('path')
      if (
        xml.querySelector(
          'parsererror, [transform], rect, circle, ellipse, polygon, polyline, line, use, text, image',
        ) ||
        !paths.length
      )
        throw Error()
      const box = xml.documentElement
        .getAttribute('viewBox')
        .trim()
        .split(/[\s,]+/)
        .map(Number)
      const d = [...paths].map((p) => p.getAttribute('d')).join(' ')
      const custom = customPath(d, box)
      if (active().locked || active().k !== 0) return
      before()
      Object.assign(active(), { custom, d, box, shape: '自定义' })
      refresh()
    } catch {
      window.alert('请选择带 viewBox 的路径 SVG。请先将图形转为路径并展开变换。')
    }
  }
  function validate(src) {
    if (!Number.isInteger(src.k) || !list[src.k]) throw Error()
    const l = fresh(src.k)
    for (const [key, [, min, max]] of Object.entries(schema(src.k))) {
      if (!Number.isFinite(src[key]) || src[key] < min || src[key] > max) throw Error()
      l[key] = src[key]
    }
    if (!Number.isInteger(l.n) || !Number.isInteger(l.seed)) throw Error()
    for (const key of ['color', 'edge']) {
      if (!/^#[0-9a-f]{6}$/i.test(src[key])) throw Error()
      l[key] = String(src[key])
    }
    for (const key of Object.keys(l)) if (typeof l[key] === 'boolean') l[key] = src[key] === true
    if (
      !['normal', 'multiply', 'screen', 'difference'].includes(src.blend) ||
      !['叶片', '圆点', '矩形', '自定义'].includes(src.shape)
    )
      throw Error()
    l.shape = src.shape
    l.blend = src.blend
    if (src.d) {
      l.custom = customPath(src.d, src.box)
      l.d = src.d
      l.box = src.box
    }
    if (l.shape === '自定义' && !l.custom) throw Error()
    return l
  }
  $('json').onchange = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      const data = JSON.parse(await file.text())
      if (
        data.version !== 1 ||
        !Array.isArray(data.layers) ||
        !data.layers.length ||
        !Number.isInteger(data.index) ||
        !data.layers[data.index]
      )
        throw Error()
      const result = data.layers.map(validate)
      before()
      layers = result
      index = data.index
      fit()
      refresh()
      info('工程已恢复')
    } catch {
      window.alert('无法读取工程，请使用本原型导出的 JSON。')
    }
  }
  click('load', () => $('json').click())
  function download(blob, ext) {
    const url = URL.createObjectURL(blob),
      a = document.createElement('a')
    a.href = url
    a.download = 'AstralGraphics-' + (active().k + 1) + '.' + ext
    a.click()
    motion.cue('save')
    window.setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  function save() {
    download(
      new Blob([JSON.stringify({ version: 1, layers, index }, null, 2)], {
        type: 'application/json',
      }),
      'json',
    )
  }
  click('save', save)
  let url, w, h, blob
  function preview() {
    const json = $('format').value === 'JSON'
    $('size').hidden = json
    w = +$('width').value * +$('scale').value
    h = +$('height').value * +$('scale').value
    const valid = [w, h].every((n) => Number.isInteger(n) && n > 0 && n <= 8192)
    $('download').disabled = !json && !valid
    $('result').textContent = json
      ? '保存所有图层与参数'
      : valid
        ? `${w} × ${h} px · 透明背景，等比居中`
        : '每边应为 1 至 8192 整数像素'
    if (!valid) {
      if (!json) return
      w = h = 1600
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="-320 -320 640 640"><g style="isolation:isolate">${scene()}</g></svg>`
    blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    if (url) URL.revokeObjectURL(url)
    url = URL.createObjectURL(blob)
    $('preview').src = url
  }
  $('export').oninput = preview
  click('output', () => {
    preview()
    $('export').showModal()
    if (motion.full)
      motion.play(
        $('preview'),
        [
          { opacity: 0, scale: '.8' },
          { opacity: 1, scale: '1' },
        ],
        280,
      )
    else motion.fade($('preview'))
  })
  click('closeExport', () => $('export').close())
  click('download', async () => {
    try {
      if ($('format').value === 'JSON') save()
      else if ($('format').value === 'SVG') download(blob, 'svg')
      else {
        const img = $('preview')
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        canvas.getContext('2d').drawImage(img, 0, 0, w, h)
        const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (!png) throw Error()
        download(png, 'png')
      }
      $('export').close()
    } catch {
      $('result').textContent = '导出失败，请尝试更小的尺寸'
    }
  })
  paint()
})()
