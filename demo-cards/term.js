// 终端演示：CLIP = { title, dur, lines: [[秒, 文本, 类型, 标注id?]], notes: [[秒, id, 大字, 小字]] }
// 类型：cmd 命令行 / sys 系统 / user 玩家 / moss Moss 说话 / tool 工具调用 / done 工具结束 / stop 打断 / state 状态
const C = window.CLIP
document.body.insertAdjacentHTML('beforeend', `
<div class="win term" id="tw"><div class="bar"><span class="dot d1"></span><span class="dot d2"></span><span class="dot d3"></span><span class="name">bridge — node server.mjs</span></div><div class="tb mono" id="tb"></div></div>
<div id="notes"></div><div class="title" id="ttl">${C.title}</div>`)
const tb = document.getElementById('tb'), notesEl = document.getElementById('notes')
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const lines = C.lines.map(([t, txt, k, id]) => {
  const d = document.createElement('div'); d.className = 'ln ' + k
  let m = txt.match(/^(\d\d:\d\d:\d\d) (.*)$/)
  let body = m ? m[2] : txt, ts = m ? `<span class="ts">${m[1]}</span>` : ''
  if (k === 'cmd') body = `<span class="pr">bridge %</span> ${esc(body)}`
  else if (k === 'user' || k === 'moss') { const [a, ...b] = body.split('： '); body = `<span class="who">${esc(a)}：</span>${esc(b.join('： '))}` }
  else if (k === 'tool' || k === 'done') { body = esc(body).replace(/(build_hut|fight_monster|follow_player|get_food|collect_wood)/, '<span class="fn">$1</span>').replace(/(async_effect|sync)$/, '<span class="md">$1</span>') }
  else body = esc(body)
  d.innerHTML = ts + `<span class="tx">${body}</span>`
  tb.appendChild(d); return { t, d, id, k, txt: body }
})
const notes = (C.notes || []).map(([t, id, big, small]) => {
  const n = document.createElement('div'); n.className = 'note'; n.innerHTML = `<div class="nb">${big}</div>${small ? `<div class="ns">${small}</div>` : ''}`
  notesEl.appendChild(n); return { t, id, n }
})
const cl = (x) => Math.max(0, Math.min(1, x)), ease = (x) => 1 - Math.pow(1 - cl(x), 3)
window.DUR = (window.OPT && window.OPT.dur) || C.dur
window.render = (t) => {
  const tt = document.getElementById('ttl'); tt.style.opacity = ease(t / 0.5)
  let shown = 0
  for (const L of lines) {
    const k = ease((t - L.t) / 0.25)
    L.d.style.display = t >= L.t ? '' : 'none'
    L.d.style.opacity = k; L.d.style.transform = `translateY(${(1 - k) * 10}px)`
    const cur = notes.filter((N) => t >= N.t).pop()
    L.d.classList.toggle('hl', !!L.id && !!cur && cur.id === L.id && t >= L.t)
    if (t >= L.t) shown++
  }
  // 超出窗口高度时向上滚
  for (const L of lines) { if (tb.scrollHeight <= tb.clientHeight) break; if (L.d.style.display !== 'none') L.d.style.display = 'none' }
  // 光标
  document.getElementById('cur')?.remove()
  const last = lines.filter((L) => t >= L.t).pop()
  const cur = document.createElement('span'); cur.id = 'cur'; cur.style.opacity = Math.floor(t * 2) % 2 ? 0 : 1
  ;(last ? last.d.querySelector('.tx') : tb).appendChild(cur)
  let y = 0
  for (const N of notes) {
    const k = ease((t - N.t) / 0.45)
    N.n.style.display = t >= N.t ? '' : 'none'
    N.n.style.opacity = k; N.n.style.transform = `translateX(${(1 - k) * 40}px)`
    N.n.classList.toggle('old', notes.some((M) => M.t > N.t && t >= M.t))
  }
}
window.render(0)
