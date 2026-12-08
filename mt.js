/* ===== 摸鱼台公共模块（mt.js）=====
   每个游戏只需：<link rel="stylesheet" href="mt.css"><script src="mt.js"></script>
   并在 cfg 里声明 id / name / unit / sub，然后在开局、结束、作弊处调对应方法。 */
(function () {
  var C = window.MT_CFG || {}, ID = C.id || 'game', NAME = C.name || '游戏',
      UNIT = C.unit || '分', SUB = C.sub || '最佳';

  var K = {
    lb: 'mt-lb-' + ID, best: 'mt-best-' + ID, bestX: 'mt-best-' + ID + '-x',
    plays: 'mt-plays-' + ID, time: 'mt-time-' + ID, last: 'mt-last-' + ID,
    save: 'mt-save-' + ID + '-', theme: 'mt-theme', auth: 'mt-auth'
  };
  var CLOUD = { url: 'https://ndszejdubtatdufpcnwh.supabase.co', key: 'sb_publishable_yu-ZemD1-BOUekXNVxMKHw_sn54Qmrd' };

  function G(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function S(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) {} }
  function J(k, d) { try { var v = JSON.parse(G(k, 'null')); return v == null ? d : v; } catch (e) { return d; } }
  function num(k) { return +G(k, '0') || 0; }
  function fmtTs(t) {
    if (!t) return '—';
    var d = new Date(t), p = function (v) { return (v < 10 ? '0' : '') + v; };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function fmtDur(s) {
    if (!s) return '—';
    if (s < 60) return s + ' 秒';
    var m = Math.floor(s / 60); if (m < 60) return m + ' 分';
    return Math.floor(m / 60) + ' 时 ' + (m % 60) + ' 分';
  }

  /* ---------- 云 ---------- */
  function token() { var t = J(K.auth, null); return t && t.access_token ? t : null; }
  function rpc(name, body) {
    var t = token(); if (!t) return Promise.resolve(null);
    return fetch(CLOUD.url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: CLOUD.key, Authorization: 'Bearer ' + t.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function cloudBoard() {
    var q = '/rest/v1/leaderboard_public?select=*&game_id=eq.' + encodeURIComponent(ID) + '&order=best.desc&limit=10';
    return fetch(CLOUD.url + q, { headers: { apikey: CLOUD.key } })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  /* ---------- 主题 ---------- */
  function themeNow() { return G(K.theme, 'light') === 'dark' ? 'dark' : 'light'; }
  function paint(t) {
    var b = document.body;
    b.classList.toggle('mt-dark', t === 'dark');
    b.classList.toggle('mt-light', t !== 'dark');
    b.classList.toggle('dark', t === 'dark');
    var veil = document.getElementById('mtVeil');
    if (veil) veil.style.opacity = t === 'dark' ? '1' : '0';
    var btn = document.getElementById('mtThemeChip');
    if (btn) btn.textContent = t === 'dark' ? '☀️' : '🌙';
    var tb = document.getElementById('mtThemeTab');
    if (tb) tb.textContent = t === 'dark' ? '☀️ 亮色' : '🌙 暗色';
    try { if (window.MT_ONTHEME) window.MT_ONTHEME(t); } catch (e) {}
  }
  function setTheme(t) {
    t = t === 'dark' ? 'dark' : 'light';
    S(K.theme, t); paint(t);
    if (window.MT_onThemeChange) { try { window.MT_onThemeChange(t); } catch (e) {} }
  }

  /* ---------- 状态 ---------- */
  var st = { t0: 0, foul: false, asked: false, pending: null };

  function begin() { st.t0 = Date.now(); st.foul = false; st.asked = false; }
  function foul() { st.foul = true; }
  function cheatAsk(cb) {
    if (st.asked) { cb(); return; }
    var ok = window.confirm('开启作弊后，本局成绩不计入排行榜和记录。确定开启？');
    st.asked = true;
    if (ok) { cb(); }
    else { try { if (window.MT_cheatCancel) window.MT_cheatCancel(); } catch (e) {} }
  }

  /* ---------- 提交 ---------- */
  function rows() { var a = J(K.lb, []); return a && a.length ? a : []; }
  function commit(score, sub) {
    score = Math.round(score || 0);
    var a = rows(), now = Date.now(), x = (sub === undefined || sub === null || isNaN(sub)) ? null : Math.round(sub),
        secs = st.t0 ? Math.round((now - st.t0) / 1000) : 0;
    if (secs < 0 || secs > 36000) secs = 0;
    a.push({ s: score, e: x, t: now });
    a.sort(function (p, q) { return q.s - p.s || q.t - p.t; });
    if (a.length > 20) a.length = 20;
    S(K.lb, JSON.stringify(a));
    if (score > num(K.best)) S(K.best, score);
    if (x !== null && x > num(K.bestX)) S(K.bestX, x);
    S(K.plays, num(K.plays) + 1);
    S(K.last, now);
    if (secs) S(K.time, num(K.time) + secs);
    st.t0 = 0;
    if (token()) rpc('submit_score', { p_game: ID, p_score: score, p_sub: x, p_secs: secs || null, p_meta: {} });
    paintNum();
  }

  /* ---------- 结束条 ---------- */
  function pending(score, sub) {
    st.pending = { s: Math.round(score || 0), e: (sub === undefined || sub === null) ? null : Math.round(sub) };
    var bar = document.getElementById('mtEnd');
    if (!bar) buildEnd();
    bar = document.getElementById('mtEnd');
    var subTxt = (sub === undefined || sub === null) ? '' : ' · ' + SUB + ' ' + Math.round(sub);
    document.getElementById('mtEndScore').textContent = st.pending.s + ' ' + UNIT + subTxt;
    var keep = document.getElementById('mtKeep');
    if (st.foul) {
      keep.disabled = true;
      keep.textContent = '已作弊·不计分';
      document.getElementById('mtEndTip').textContent = '本局使用过作弊模式，成绩不会进入排行榜，也不会记入统计。';
    } else {
      keep.disabled = false;
      keep.textContent = '保留成绩';
      document.getElementById('mtEndTip').textContent = '保留后本局才计入排行榜与记录；不保留则本次数据丢弃。';
    }
    bar.classList.add('on');
  }
  function buildEnd() {
    var root = topRoot();
    var d = document.createElement('div');
    d.id = 'mtEnd'; d.className = 'mt-end';
    d.innerHTML = '<div class="r1"><b id="mtEndScore">0</b><span>本局</span></div>' +
      '<div class="r2" id="mtEndTip"></div>' +
      '<div class="r3"><button class="keep" id="mtKeep">保留成绩</button>' +
      '<button id="mtDrop">放弃本局</button></div>';
    root.appendChild(d);
    d.querySelector('#mtKeep').addEventListener('click', function () {
      if (st.pending && !st.foul) commit(st.pending.s, st.pending.e);
      st.pending = null; d.classList.remove('on');
    });
    d.querySelector('#mtDrop').addEventListener('click', function () {
      st.pending = null; st.t0 = 0; d.classList.remove('on');
    });
  }

  /* ---------- 存档 ---------- */
  function saveUI(kind) {
    var sv = window.MT_SAVE;
    if (!sv) { alert('这个游戏还没有做存档支持。'); return; }
    var box = document.getElementById('mtSaveBar');
    if (!box) buildSave();
    box = document.getElementById('mtSaveBar');
    applySaveMode(box, kind || 'save');
    box.classList.add('on');
  }
  function buildSave() {
    var d = document.createElement('div');
    d.id = 'mtSaveBar'; d.className = 'mt-savebar';
    d.innerHTML = '<h4 id="mtSaveTitle">存档</h4><p id="mtSaveTip"></p><div class="sl" id="mtSaveList"></div>' +
      '<div class="mt-btns"><button class="mt-b" id="mtSaveClose">关 闭</button></div>';
    uiRoot().appendChild(d);
    d.querySelector('#mtSaveClose').addEventListener('click', function () { d.classList.remove('on'); });
  }
  function slotMeta(i) {
    var o = J(K.save + i, null);
    if (!o) return '空档';
    var d = new Date(o.t || 0), p = function (v) { return (v < 10 ? '0' : '') + v; };
    return p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) +
      (o.label ? ' · ' + o.label : '');
  }
  function applySaveMode(box, mode) {
    var isSave = mode === 'save';
    box.querySelector('#mtSaveTitle').textContent = isSave ? '存档' : '读档';
    box.querySelector('#mtSaveTip').textContent = isSave
      ? '选一个档位保存当前进度（世界种子方式，读档时按种子重建）。'
      : '选一个档位读取。读档会覆盖当前进度。';
    var list = box.querySelector('#mtSaveList'); list.innerHTML = '';
    for (var i = 1; i <= 3; i++) (function (slot) {
      var b = document.createElement('button');
      b.innerHTML = '档位 ' + slot + '<small>' + slotMeta(slot) + '</small>';
      b.addEventListener('click', function () {
        if (isSave) doSave(slot); else doLoad(slot);
        box.classList.remove('on');
      });
      list.appendChild(b);
    })(i);
  }
  function doSave(slot) {
    var sv = window.MT_SAVE, data = null;
    try { data = sv.get(); } catch (e) { data = null; }
    if (!data) { alert('当前没有可保存的进度。'); return; }
    var rec = { t: Date.now(), seed: String(data.seed == null ? '' : data.seed), label: data.label || '', payload: data.payload || {} };
    S(K.save + slot, JSON.stringify(rec));
    if (token()) rpc('save_put', { p_game: ID, p_slot: slot, p_seed: rec.seed, p_payload: rec.payload, p_device: 'web', p_client_ts: null });
    alert('已保存到档位 ' + slot + '。');
  }
  function doLoad(slot) {
    var rec = J(K.save + slot, null);
    if (!rec) { alert('档位 ' + slot + ' 是空的。'); return; }
    var sv = window.MT_SAVE;
    if (!sv || !sv.set) { alert('这个游戏还没有做读档支持。'); return; }
    try { sv.set(rec); alert('已读取档位 ' + slot + '。'); }
    catch (e) { alert('读档失败：' + e.message); }
  }

  /* ---------- 面板 ---------- */
  var tab = 0;
  var TABS = ['最高' + UNIT, '最佳' + SUB, '局数', '累计时长', '最近'];
  function metric(i) {
    return [num(K.best), num(K.bestX), num(K.plays), num(K.time), num(K.last)][i];
  }
  function show(i) {
    tab = i;
    document.querySelectorAll('.mt-tab').forEach(function (b, j) { b.classList.toggle('on', j === i); });
    var big = document.getElementById('mtBig');
    var v = metric(i);
    big.querySelector('span').textContent = TABS[i];
    big.querySelector('b').textContent = i === 2 ? v + ' 局' : (i === 3 ? fmtDur(v) : (i === 4 ? fmtTs(v) : v));
    paintList();
  }
  function paintNum() {
    if (document.getElementById('mtBig')) show(tab);
  }
  function paintList() {
    var ol = document.getElementById('mtList'), cnt = document.getElementById('mtCnt');
    if (!ol) return;
    var a = rows().slice(0, 10), me = token();
    function render(list, more) {
      var html = list.map(function (r, i) {
        return '<li><i>' + (i + 1) + '</i><b>' + r.s + '</b><span>' + (r.e == null ? '' : SUB + ' ' + r.e) +
          '</span><em>' + fmtTs(r.t) + '</em></li>';
      }).join('');
      if (!html) html = '<li class="mt-empty">还没有记录，先玩一局吧</li>';
      if (cnt) cnt.textContent = list.length;
      ol.innerHTML = html;
    }
    render(a);
    if (me) {
      cloudBoard().then(function (b) {
        if (!b || !b.length) return;
        var list = b.map(function (r) { return { s: r.best, e: r.best_sub, t: r.last_at ? Date.parse(r.last_at) : 0, nick: r.nickname }; });
        var meRow = b.filter(function (r) { return r.nickname === (me.nickname || ''); })[0];
        var html = list.slice(0, 10).map(function (r, i) {
          return '<li><i>' + (i + 1) + '</i><b>' + r.s + '</b><span>' + (r.nick || '') + (r.e == null ? '' : ' · ' + SUB + ' ' + r.e) +
            '</span><em>' + fmtTs(r.t) + '</em></li>';
        }).join('');
        if (html) { if (cnt) cnt.textContent = list.length; ol.innerHTML = html; }
      });
    }
  }
  function openPanel() {
    buildPanel();
    document.getElementById('mtOv').classList.add('on');
    show(tab);
  }
  function buildPanel() {
    if (document.getElementById('mtOv')) return;
    var ov = document.createElement('div');
    ov.id = 'mtOv'; ov.className = 'mt-ov';
    ov.innerHTML = '<div class="mt-panel">' +
      '<div class="mt-hd"><b>' + NAME + ' · 记录</b><em id="mtWho"></em></div>' +
      '<div class="mt-tabs">' + TABS.map(function (t, i) { return '<button class="mt-tab' + (i === 0 ? ' on' : '') + '">' + t + '</button>'; }).join('') + '</div>' +
      '<div class="mt-big" id="mtBig"><span></span><b>0</b></div>' +
      '<div class="mt-grid" id="mtGrid"></div>' +
      '<div class="mt-lbl"><span>排行榜</span><em id="mtCnt">0</em></div>' +
      '<ol class="mt-list" id="mtList"></ol>' +
      '<div class="mt-btns"><button class="mt-b" id="mtThemeTab">🌙 暗色</button><button class="mt-b ghost" id="mtClose">关 闭</button></div>' +
      '<div class="mt-btns"><button class="mt-b ghost" id="mtWipe">清空本机记录</button></div>' +
      '</div>';
    topRoot().appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) ov.classList.remove('on'); });
    ov.querySelectorAll('.mt-tab').forEach(function (b, i) { b.addEventListener('click', function () { show(i); }); });
    ov.querySelector('#mtClose').addEventListener('click', function () { ov.classList.remove('on'); });
    ov.querySelector('#mtThemeTab').addEventListener('click', function () { setTheme(themeNow() === 'dark' ? 'light' : 'dark'); });
    ov.querySelector('#mtWipe').addEventListener('click', function () {
      if (!confirm('清空《' + NAME + '》在本机的排行榜和记录？云端的不会删。')) return;
      [K.lb, K.best, K.bestX, K.plays, K.time, K.last].forEach(function (k) { S(k, k === K.lb ? '[]' : '0'); });
      show(tab);
    });
    var t = token();
    if (t && t.nickname) document.getElementById('mtWho').textContent = t.nickname;
  }
  function paintGrid() {
    var g = document.getElementById('mtGrid');
    if (!g) return;
    g.innerHTML = [
      [UNIT + ' 最高', num(K.best)], [SUB + ' 最佳', num(K.bestX)],
      ['局数', num(K.plays)], ['累计时长', fmtDur(num(K.time))]
    ].map(function (p) { return '<div class="mt-cell"><span>' + p[0] + '</span><b>' + p[1] + '</b></div>'; }).join('');
  }

  /* ---------- UI 注入 ---------- */
  function topRoot() {
    var r = document.getElementById('mtTop');
    if (r) return r;
    r = document.createElement('div');
    r.id = 'mtTop';
    r.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:900';
    document.body.appendChild(r);
    return r;
  }
  function uiRoot() {
    var r = document.getElementById('mtRoot');
    if (r) return r;
    var host = document.body;
    var rot = document.querySelector('#rot');
    if (rot && /rotate|matrix/.test(getComputedStyle(rot).transform || '')) host = rot;
    var box = document.createElement('div');
    box.id = 'mtRoot';
    if (host === document.body) { box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:100'; }
    else { box.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:100'; }
    host.appendChild(box);
    return box;
  }
  function buildChips() {
    var root = uiRoot();
    var bar = document.createElement('div');
    bar.className = 'mt-chips'; bar.style.pointerEvents = 'auto';
    bar.innerHTML = '<button class="mt-chip" id="mtRankChip">🏆 榜</button>' +
      (C.noThemeChip ? '' : '<button class="mt-chip" id="mtThemeChip">🌙</button>');
    root.appendChild(bar);
    bar.querySelector('#mtRankChip').addEventListener('click', openPanel);
    if (!C.noThemeChip) bar.querySelector('#mtThemeChip').addEventListener('click', function () { setTheme(themeNow() === 'dark' ? 'light' : 'dark'); });
  }

  function init() {
    paint(themeNow());
    var veil = document.createElement('div');
    veil.id = 'mtVeil';
    veil.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2;background:rgba(2,6,10,.58);' +
      'mix-blend-mode:multiply;opacity:' + (themeNow() === 'dark' ? 1 : 0) + ';transition:opacity .25s';
    document.body.appendChild(veil);
    paint(themeNow());
    if (!C.noChips) buildChips();
    buildEnd();
    var b = document.getElementById('mtBig');
    if (b) paintGrid();
    /* 自动登记进排行榜（cfg 里有 unit 才算计分游戏） */
    if (C.unit) {
      try {
        var reg = JSON.parse(localStorage.getItem('mt-games') || '[]');
        if (!(reg instanceof Array)) reg = [];
        reg = reg.filter(function (x) { return x && x.id !== ID; });
        reg.push({ id: ID, name: NAME, unit: UNIT, sub: SUB, url: (location.pathname.split('/').pop() || '') });
        localStorage.setItem('mt-games', JSON.stringify(reg));
      } catch (e) {}
    }
    try {
      window.addEventListener('storage', function (e) {
        if (e.key === K.theme) paint(e.newValue === 'dark' ? 'dark' : 'light');
        if (e.key === K.auth) { var t = token(); if (document.getElementById('mtWho')) document.getElementById('mtWho').textContent = t ? (t.nickname || '') : ''; }
      });
    } catch (e) {}
  }

  window.MT = {
    cfg: C, begin: begin, foul: foul, cheatAsk: cheatAsk, pending: pending,
    commit: commit, open: openPanel, close: function () { var o = document.getElementById('mtOv'); if (o) o.classList.remove('on'); },
    theme: themeNow, setTheme: setTheme, saveUI: saveUI,
    best: function () { return num(K.best); }, plays: function () { return num(K.plays); },
    total: function () { return num(K.time); }, last: function () { return num(K.last); },
    rows: rows, isLogged: function () { return !!token(); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
