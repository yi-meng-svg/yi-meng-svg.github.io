/* =============================================================================
 * 摸鱼台 · 公共模块（shared.js）
 *
 * 每个游戏页面引入：
 *   <link rel="stylesheet" href="shared.css">
 *   <script>window.MT_CFG = { id, name, unit, sub };</script>
 *   <script src="shared.js"></script>
 *
 * 然后在开局 / 结束 / 作弊处调用 MT.begin / MT.pending / MT.foul。
 *
 * 作弊：暂停页「教程」长按 3 秒切换；开启后本局不计分。
 * ============================================================================= */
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
  var _themeFirst = true;
  function paint(t) {
    var b = document.body;
    var root = document.documentElement;
    b.classList.toggle('mt-dark', t === 'dark');
    b.classList.toggle('mt-light', t !== 'dark');
    b.classList.toggle('dark', t === 'dark');
    root.classList.toggle('dark', t === 'dark');
    var veil = document.getElementById('mtVeil');
    if (veil) {
      if (_themeFirst) {
        veil.style.transition = 'none';
        veil.style.opacity = t === 'dark' ? '1' : '0';
        // force reflow then restore transition
        void veil.offsetWidth;
        veil.style.transition = 'opacity .25s';
      } else {
        veil.style.opacity = t === 'dark' ? '1' : '0';
      }
    }
    var btn = document.getElementById('mtThemeChip');
    if (btn) btn.textContent = t === 'dark' ? '☀️' : '🌙';
    var tb = document.getElementById('mtThemeTab');
    if (tb) tb.textContent = t === 'dark' ? '☀️ 亮色' : '🌙 暗色';
    _themeFirst = false;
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
    if (x !== null) {
      var bx0 = G(K.bestX, '');
      if (bx0 === '') S(K.bestX, x);
      else if (C.lowerBetter ? x < (+bx0 || 0) : x > (+bx0 || 0)) S(K.bestX, x);
    }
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
    if(pauseOv) pauseOv.style.display='none';
    var sv = window.MT_SAVE;
    if (!sv) { alert('这个游戏还没有做存档支持。'); return; }
    var box = document.getElementById('mtSaveBar');
    if (!box) buildSave();
    box = document.getElementById('mtSaveBar');
    box.style.zIndex = '999'; box.style.pointerEvents = 'auto';
    try { document.body.appendChild(box); } catch (e) {}
    applySaveMode(box, kind || 'save');
    box.classList.add('on');
  }
  function buildSave() {
    var d = document.createElement('div');
    d.id = 'mtSaveBar'; d.className = 'mt-savebar';
    d.innerHTML = '<h4 id="mtSaveTitle">存档</h4><p id="mtSaveTip"></p><div class="sl" id="mtSaveList"></div>' +
      '<div class="mt-btns"><button class="mt-b" id="mtSaveClose">关 闭</button></div>';
    topRoot().appendChild(d);
    d.querySelector('#mtSaveClose').addEventListener('click', function () { d.classList.remove('on'); if(pauseOv) pauseOv.style.display=''; });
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
      ? '把当前进度存进档位，下次从这里接着玩。'
      : '选一个档位读取，当前进度会被覆盖。';
    var list = box.querySelector('#mtSaveList'); list.innerHTML = '';
    for (var i = 1; i <= 3; i++) (function (slot) {
      var b = document.createElement('button');
      b.innerHTML = '档位 ' + slot + '<small>' + slotMeta(slot) + '</small>';
      b.addEventListener('click', function () {
        if (isSave) doSave(slot); else doLoad(slot);
        box.classList.remove('on'); if(pauseOv) pauseOv.style.display='';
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
    cloudBoard().then(function (b) {
      if (!b || !b.length) return;
      var list = b.map(function (r) { return { s: r.best, e: r.best_sub, t: r.last_at ? Date.parse(r.last_at) : 0, nick: r.nickname }; });
      var meRow = me ? b.filter(function (r) { return r.nickname === (me.nickname || ''); })[0] : null;
        var html = list.slice(0, 10).map(function (r, i) {
          return '<li><i>' + (i + 1) + '</i><b>' + r.s + '</b><span>' + (r.nick || '') + (r.e == null ? '' : ' · ' + SUB + ' ' + r.e) +
            '</span><em>' + fmtTs(r.t) + '</em></li>';
        }).join('');
      if (html) { if (cnt) cnt.textContent = list.length; ol.innerHTML = html; }
    });
  }
  function openPanel() {
    buildPanel();
    document.getElementById('mtOv').classList.add('on');
    show(tab);
  }
  function buildPanel() {
    if (document.getElementById('mtOv')) return;
    var ov = document.createElement('div');
    ov.id = 'mtOv'; ov.className = 'mt-ov'; ov.style.zIndex = '990';
    ov.innerHTML = '<div class="mt-panel">' +
      '<div class="mt-hd"><b>' + NAME + ' · 记录</b><em id="mtWho"></em></div>' +
      '<div class="mt-tabs">' + TABS.map(function (t, i) { return '<button class="mt-tab' + (i === 0 ? ' on' : '') + '">' + t + '</button>'; }).join('') + '</div>' +
      '<div class="mt-big" id="mtBig"><span></span><b>0</b></div>' +
      '<div class="mt-grid" id="mtGrid"></div>' +
      '<div class="mt-lbl"><span>排行榜</span><em id="mtCnt">0</em></div>' +
      '<ol class="mt-list" id="mtList"></ol>' +
      '<div class="mt-btns"><button class="mt-b" id="mtStyleTab">🎨 风格</button><button class="mt-b ghost" id="mtClose">关 闭</button></div>' +
      '<div class="mt-btns"><button class="mt-b ghost" id="mtWipe">清空本机记录</button></div>' +
      '</div>';
    topRoot().appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) ov.classList.remove('on'); });
    ov.querySelectorAll('.mt-tab').forEach(function (b, i) { b.addEventListener('click', function () { show(i); }); });
    ov.querySelector('#mtClose').addEventListener('click', function () { ov.classList.remove('on'); });
    ov.querySelector('#mtStyleTab').addEventListener('click', function () { location.href = 'index.html#style'; });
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
    /* 公共层始终挂在 body：横屏游戏先看正常的开始页，再提示转屏 */
    var host = document.body;
    var box = document.createElement('div');
    box.id = 'mtRoot';
    if (host === document.body) { box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:100'; }
    else { box.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:100'; }
    host.appendChild(box);
    return box;
  }


  /* 把所有游戏按钮收进同一套画风：形状/描边/投影/字重统一，颜色仍用各游戏自己的 */
  function unifyButtons(){
    function tag(el){
      if(!el||el.id==='mtPauseBtn')return;
      if(el.tagName==='BUTTON') el.classList.add('mt-ub');
      else if(el.tagName==='A'&&(el.classList.contains('back')||el.closest('.backbar'))) el.classList.add('mt-ub');
    }
    document.querySelectorAll('button,a.back,.backbar a').forEach(tag);
    try{
      var mo=new MutationObserver(function(ms){
        ms.forEach(function(m){ m.addedNodes&&m.addedNodes.forEach(function(n){
          if(n.nodeType!==1)return;
          if(n.tagName==='BUTTON'||n.tagName==='A') tag(n);
          if(n.querySelectorAll) n.querySelectorAll('button,a.back,.backbar a').forEach(tag);
        }); });
      });
      mo.observe(document.body,{childList:true,subtree:true});
    }catch(e){}
  }


  /* ---------- 全局按键风格（亮/暗之外的两套皮肤） ---------- */
  var STYLE_KEY='mt-style', SKINS=['white','dark','blue','yellow','green','violet'];
  function styleNow(){ try{ return localStorage.getItem(STYLE_KEY)||''; }catch(e){ return ''; } }
  function applySkin(v){
    v=SKINS.indexOf(v)>=0?v:'';
    SKINS.forEach(function(k){ document.body.classList.toggle('sk-'+k,k===v); });
  }
  function setSkin(v){ v=SKINS.indexOf(v)>=0?v:''; try{ localStorage.setItem(STYLE_KEY,v); }catch(e){} applySkin(v); }

  function init() {
    paint(themeNow());
    applySkin(styleNow());
    var veil = document.createElement('div');
    veil.id = 'mtVeil';
    veil.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2;background:rgba(2,6,10,.58);' +
      'mix-blend-mode:multiply;opacity:' + (themeNow() === 'dark' ? 1 : 0) + ';transition:opacity .25s';
    document.body.appendChild(veil);
    paint(themeNow());
    if (C.unit) {
      addPauseButton();
      ['pause','pauseBtn'].forEach(function(id){ var pb=document.getElementById(id); if(pb) pb.style.display='none'; });
      hideOwnStart();
      hideNativeNav();
      if(C.autoStart!==false) showStart();
    }
    buildEnd();
    unifyButtons();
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


  /* ---------- 通用暂停块 / 教程 / 通用暂停页 ---------- */
  function cheatKey(){ return 'mt-cheat-' + ID; }
  function cheatOn(){ return G(cheatKey(), '0') === '1'; }

  function pxHTML(){
    return '<div class="mt-px">'+
      '<button type="button" data-px="rank" class="mt-pxb">🏆 本游戏记录</button>'+
      '<button type="button" data-px="style" class="mt-pxb">🎨 风格</button>'+
      '<button type="button" data-px="tut" class="mt-pxb">教程</button>'+
      '<button type="button" data-px="save" class="mt-pxb">存档</button>'+
      '<button type="button" data-px="load" class="mt-pxb">读档</button>'+
      '<button type="button" data-px="home" class="mt-pxb">返回主页</button>'+
      '<div class="mt-pxw" data-px="wipe">清空本游戏记录</div>'+
      '</div>';
  }
  function bindPX(box, onDone){
    if(!box || box.dataset.pxBound) return;
    box.dataset.pxBound='1';
    box.querySelectorAll('[data-px]').forEach(function(b){
      if(b.dataset.px!=='tut'&&b.dataset.px!=='wipe') return;
    });
    box.querySelectorAll('.mt-pxb').forEach(function(b){
      var k=b.dataset.px;
      if(k==='home'){ b.addEventListener('click',function(){ location.href='index.html'; }); return; }
      if(k==='rank'){ b.addEventListener('click',function(){ if(onDone)onDone(); openPanel(); }); return; }
      if(k==='style'){ b.addEventListener('click',function(){ location.href='index.html#style'; }); return; }
      if(k==='save'||k==='load'){ b.addEventListener('click',function(){ saveUI(k); }); return; }
      if(k==='tut'){
        var timer=0,fired=false,sx=0,sy=0;
        b.style.touchAction='none';
        b.addEventListener('contextmenu',function(e){ e.preventDefault(); });
        b.addEventListener('pointerdown',function(e){
          fired=false; sx=e.clientX||0; sy=e.clientY||0;
          clearTimeout(timer);
          timer=setTimeout(function(){ timer=0; fired=true; toggleCheat(); },3000);
        });
        b.addEventListener('pointermove',function(e){
          if(timer && (Math.abs((e.clientX||0)-sx)>16 || Math.abs((e.clientY||0)-sy)>16)){ clearTimeout(timer); timer=0; }
        });
        var cancel=function(){ clearTimeout(timer); timer=0; };
        b.addEventListener('pointerup',function(e){ cancel(); if(!fired){ e.preventDefault(); showTutorial(); } });
        b.addEventListener('pointercancel',cancel);
      }
    });
    var w=box.querySelector('[data-px="wipe"]');
    if(w) w.addEventListener('click',function(){
      if(!confirm('清空《'+NAME+'》在本机的排行榜和记录？云端记录不会删除。'))return;
      [K.lb,K.best,K.bestX,K.plays,K.time,K.last].forEach(function(k){ S(k,k===K.lb?'[]':'0'); });
      paintNum();
    });
  }
  function toggleCheat(){
    var v=!cheatOn();
    S(cheatKey(),v?'1':'0');
    try{ if(window.MT_CHEAT_TOGGLE) window.MT_CHEAT_TOGGLE(v); }catch(e){}
    if(v && window.MT&&MT.foul) foul();
    try{ refreshExtra(); }catch(e){}
    var msg=v?'已开启调试：本局不计分':'已关闭调试';
    say2(msg);
  }
  function say2(txt){
    var d=document.createElement('div');
    d.style.cssText='position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:980;background:#111;color:#fff;padding:6px 10px;border-radius:8px;font:800 12px/1.4 inherit;pointer-events:none';
    d.textContent=txt; document.body.appendChild(d);
    setTimeout(function(){ d.style.opacity='0'; d.style.transition='opacity .3s'; },1200);
    setTimeout(function(){ d.remove(); },1600);
  }
  function tutArr(){
    var t=window.MT_TUTORIAL||C.tut||null;
    if(typeof t==='string') return [{h:'玩法',p:t}];
    return t;
  }
  function showTutorial(){
    var old=document.getElementById('mtTut'); if(old) old.remove();
    var arr=tutArr();
    var body=arr&&arr.length?arr.map(function(x,i){
      return '<div class="mt-tutrow"><b>'+(x.h?(''+(i+1)+'. '+x.h):(''+(i+1)))+'</b><p>'+x.p+'</p></div>';
    }).join(''):'<div class="mt-tutrow"><p>这款的教程还在整理，先照着上面的暂停信息玩。</p></div>';
    var ov=document.createElement('div'); ov.id='mtTut'; ov.className='mt-ov on';
    ov.style.zIndex='990';
    ov.innerHTML='<div class="mt-panel mt-tutpanel"><div class="mt-hd"><b>'+NAME+' · 教程</b></div>'+
      '<div class="mt-tutlist">'+body+'</div>'+
      '<div class="mt-btns"><button class="mt-b" id="mtTutClose">看完了</button></div></div>';
    topRoot().appendChild(ov);
    ov.style.pointerEvents='auto';
    ov.addEventListener('click',function(e){ if(e.target===ov) ov.remove(); });
    ov.querySelector('#mtTutClose').addEventListener('click',function(){ ov.remove(); });
  }


  /* 是否手机/平板浏览器：用于决定横屏游戏是否做 CSS 旋转适配 */
  function isMobileUA(){
    try {
      var ua = navigator.userAgent || '';
      if (/Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i.test(ua)) return true;
      // iPadOS 13+ 可能伪装成 Mac，用触控点数辅助判断
      if (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1) return true;
      if ((navigator.maxTouchPoints || 0) > 1 && window.matchMedia && matchMedia('(pointer:coarse)').matches) {
        // 粗指针 + 多点触控，且视口偏窄，当作移动设备
        if (Math.min(screen.width || 0, screen.height || 0) <= 920) return true;
      }
    } catch (e) {}
    return false;
  }
  /**
   * 横屏游戏策略（不再调用 orientation.lock，多数手机浏览器不支持或会失败）：
   * - 手机：不做系统转屏提示/锁屏；由游戏自己用 CSS 把画面转成「手机竖着、内容横着」
   * - 电脑：完全不干预，按窗口自然方向显示
   */
  function landscapeOn(){
    if (!(window.MT_GAME && MT_GAME.landscape)) return;
    // 旧版强制转屏遮罩若还在，直接移除
    var old = document.getElementById('mtRotOv');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    // 电脑 / 手机都不再弹「请横过来」；手机依赖各游戏 #rot 的 CSS 旋转
    // 若游戏需要，可读取 MT.isMobile()
  }
  function askLandscape(){
    /* 保留空实现，避免旧代码调用报错；不再 requestFullscreen / orientation.lock */
  }
  function hideNativeNav(){
    // 统一隐藏游戏自带的「返回主页」入口（公共暂停页已有返回）
    var ids = ['backBtn','back','home','homeBtn','homeBtn2','homeBtn3','pHome','mtStartHome'];
    ids.forEach(function(id){
      var e = document.getElementById(id);
      if (e) {
        e.style.display = 'none';
        e.setAttribute('aria-hidden', 'true');
        e.tabIndex = -1;
      }
    });
    var list = document.querySelectorAll('a,button');
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.closest('#mtTop') || e.closest('#mtRoot') || e.closest('.mt-ov') || e.closest('#mtPause')) continue;
      // 公共暂停里的返回主页保留
      if (e.getAttribute('data-px') === 'home') continue;
      var s = (e.textContent || '').replace(/\s+/g, '');
      if (/^(←)?(返回|主页|返回主页|←主页)$/.test(s) || s === '←主页' || s === '←返回主页') {
        e.style.display = 'none';
        e.setAttribute('aria-hidden', 'true');
      }
    }
    // 画布按钮：若游戏暴露了 HOME 矩形，挪出屏幕
    try {
      if (window.HOME && typeof window.HOME === 'object') {
        window.HOME.x = -9999; window.HOME.y = -9999; window.HOME.w = 0; window.HOME.h = 0;
      }
      if (typeof window.homeRect === 'function') {
        window.homeRect = function () { return { x: -9999, y: -9999, w: 0, h: 0 }; };
      }
    } catch (err) {}
  }
  function hideOwnStart(){
    ['startOv','start','startBox','menuOv','readyOv'].forEach(function(id){
      var e=document.getElementById(id);
      if(!e) return;
      e.classList.remove('show','on');
      e.style.display='none';
    });
  }
  function startGame(){
    var done=false;
    try{ if(window.MT_GAME&&MT_GAME.start){ MT_GAME.start(); done=true; } }catch(e){}
    if(!done){
      var ids=['go','goBtn','startBtn','goBtn','again'];
      for(var i=0;i<ids.length;i++){
        var b=document.getElementById(ids[i]);
        if(b){ b.click(); done=true; break; }
      }
    }
    hideOwnStart();
    hideNativeNav();
    landscapeOn();
    window.dispatchEvent(new CustomEvent('mtstart'));
  }
  function showStart(){
    if(document.getElementById('mtStart'))return;
    var ov=document.createElement('div'); ov.id='mtStart'; ov.className='mt-ov on'; ov.style.zIndex='920';
    ov.innerHTML='<div class="mt-panel mt-startpanel">'+
      '<div class="mt-hd"><b>'+NAME+'</b><em>'+(C.cat||'小游戏')+'</em></div>'+
      '<p class="mt-startdesc">'+(C.desc||'')+'</p>'+
      '<div class="mt-px" style="margin-bottom:8px"><button type="button" class="mt-pxb" id="mtStartTut">教程</button>'+
      '<button type="button" class="mt-pxb" id="mtStartHome">返回主页</button></div>'+
      '<div class="mt-btns"><button class="mt-b" id="mtStartGo">开始游戏</button></div>'+
      '</div>';
    topRoot().appendChild(ov); ov.style.pointerEvents='auto';
    ov.querySelector('#mtStartGo').addEventListener('click',function(){ ov.remove(); startGame(); });
    ov.querySelector('#mtStartTut').addEventListener('click',showTutorial);
    ov.querySelector('#mtStartHome').addEventListener('click',function(){ location.href='index.html'; });
    ov.addEventListener('click',function(e){ if(e.target===ov){} });
  }

  var pauseOv=null;
  function buildPauseOverlay(){
    pauseOv=document.createElement('div'); pauseOv.id='mtPauseOv'; pauseOv.className='mt-ov';
    pauseOv.innerHTML='<div class="mt-panel"><div class="mt-hd"><b>'+NAME+'</b><em>暂停</em></div>'+
      '<div class="mt-grid" id="mtPauseGrid"></div>'+
      '<div id="mtPauseExtra"></div>'+
      '<div class="mt-pxwrap" id="mtPausePX"></div>'+
      '<div class="mt-btns"><button class="mt-b" id="mtResume">继续游戏</button></div></div>';
    topRoot().appendChild(pauseOv);
    pauseOv.style.pointerEvents='auto';
    pauseOv.querySelector('#mtPausePX').innerHTML=pxHTML();
    bindPX(pauseOv.querySelector('#mtPausePX'), function(){ closePause(); });
    pauseOv.querySelector('#mtResume').addEventListener('click',function(){ closePause(); });
  }
  var GAME_PAUSED=false;
  function refreshExtra(){
    if(!pauseOv) return;
    var ex=pauseOv.querySelector('#mtPauseExtra'); if(!ex) return;
    var exHTML='';
    try{ if(window.MT_GAME&&MT_GAME.extraHTML) exHTML=MT_GAME.extraHTML()||''; }catch(e){}
    ex.innerHTML=exHTML;
    if(exHTML){ try{ if(window.MT_GAME&&MT_GAME.bindExtra) MT_GAME.bindExtra(ex); }catch(e){} }
  }
  function openPause(){
    if(!pauseOv) buildPauseOverlay();
    var grid=pauseOv.querySelector('#mtPauseGrid');
    var rows=null;
    try{ if(window.MT_GAME&&MT_GAME.stats) rows=MT_GAME.stats(); }catch(e){}
    if(!rows||!rows.length){
      rows=[['最高'+UNIT,num(K.best)],['最佳'+SUB,num(K.bestX)],['局数',num(K.plays)]];
    }
    grid.innerHTML=rows.map(function(p){ return '<div class="mt-cell"><span>'+p[0]+'</span><b>'+p[1]+'</b></div>'; }).join('');
    refreshExtra();
    pauseOv.classList.add('on');
    GAME_PAUSED=true;
    try{ if(window.MT_GAME&&MT_GAME.pause) MT_GAME.pause(); }catch(e){}
    window.dispatchEvent(new CustomEvent('mtpause',{detail:true}));
  }
  function closePause(){
    if(pauseOv) pauseOv.classList.remove('on');
    if(!GAME_PAUSED) return;
    GAME_PAUSED=false;
    try{ if(window.MT_GAME&&MT_GAME.resume) MT_GAME.resume(); }catch(e){}
    window.dispatchEvent(new CustomEvent('mtpause',{detail:false}));
  }
  function addPauseButton(){
    if(document.getElementById('mtPauseBtn'))return;
    var b=document.createElement('button');
    b.id='mtPauseBtn'; b.type='button'; b.textContent='❚❚'; b.setAttribute('aria-label','暂停');
    document.body.appendChild(b);
    b.addEventListener('click',function(){ if(GAME_PAUSED) closePause(); else openPause(); });
  }

  window.MT = {
    cfg: C, begin: begin, foul: foul, cheatAsk: cheatAsk, pending: pending,
    commit: commit, open: openPanel, close: function () { var o = document.getElementById('mtOv'); if (o) o.classList.remove('on'); },
    theme: themeNow, setTheme: setTheme, saveUI: saveUI,
    pause: openPause, resume: closePause, tutorial: showTutorial,
    addPauseButton: addPauseButton, cheat: cheatOn, toggleCheat: toggleCheat,
    isMobile: isMobileUA,
    paused: function(){ return GAME_PAUSED; },
    setSkin: setSkin, skin: styleNow,
    rpcAnon: function(name,body){
      return fetch(CLOUD.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:CLOUD.key,'Content-Type':'application/json'},body:JSON.stringify(body||{})})
        .then(function(r){return r.ok?r.json():null;}).catch(function(){return null;});
    },
    best: function () { return num(K.best); }, plays: function () { return num(K.plays); },
    total: function () { return num(K.time); }, last: function () { return num(K.last); },
    rows: rows, isLogged: function () { return !!token(); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
