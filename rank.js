/* ===== 摸鱼台·排行榜引擎（rank.js）=====
 *
 * 一、这个文件负责什么
 *   - 所有游戏共用的一张「游戏注册表」：谁有分数、单位是什么、副指标叫什么
 *   - 每款游戏的排行榜数据读取（本机 localStorage + 云端 leaderboard_public）
 *   - 整个排行榜页面的渲染（游戏切换 / 5 项指标 / Top10 / 统计总览）
 *
 * 二、新游戏怎么接进排行榜（接口模板，照着做就行）
 *   第 1 步：游戏页面 <head> 里加三行
 *       <link rel="stylesheet" href="mt.css">
 *       <script>window.MT_CFG={id:'yourgame',name:'你的游戏',unit:'分',sub:'波次'};</script>
 *       <script src="mt.js"></script>
 *     只要 cfg 里写了 unit，mt.js 载入时会自动把这款游戏注册进排行榜，什么都不用改。
 *   第 2 步：在游戏的三个时机调用
 *       MT.begin()              开局（记录开始时间）
 *       MT.pending(分, 副指标)   结束（弹出「保留成绩」，用户点保留才入榜）
 *       MT.cheatAsk(cb) + MT.foul()  作弊入口（提示一次，开了就不计分）
 *   第 3 步：可选，手工登记（不想依赖 mt.js 时）
 *       MTRank.register({id:'yourgame',name:'你的游戏',unit:'分',sub:'波次',url:'yourgame.html'});
 *
 * 三、对外接口
 *   MTRank.register(game)     登记 / 覆盖一款游戏，返回登记后的对象
 *   MTRank.games()            当前全部游戏（默认 8 款 + 已注册的）
 *   MTRank.stats(id)          单款游戏的记录：best/bestSub/plays/seconds/last/rows
 *   MTRank.totals()           全部游戏汇总：plays/seconds/best
 *   MTRank.cloud(id)          云端该游戏 Top10（返回 Promise）
 *   MTRank.mount('#app')      在指定容器里渲染排行榜页面
 */
(function () {
  var KREG = 'mt-games', KTHEME = 'mt-theme', KAUTH = 'mt-auth';
  var CLOUD = { url: 'https://ndszejdubtatdufpcnwh.supabase.co', key: 'sb_publishable_yu-ZemD1-BOUekXNVxMKHw_sn54Qmrd' };

  /* ---- 内置 8 款（新游戏不需要改这里，register 会自动追加）---- */
  var BUILTIN = [
    { id: 'tudou', name: '土豆保龄球', unit: '分', sub: '波次', url: 'tudou.html' },
    { id: 'shihan', name: '愤怒的小石', unit: '分', sub: '波次', url: 'shihan.html' },
    { id: 'teyi', name: '我要摸泪', unit: '分', sub: '开壳', url: 'teyi.html' },
    { id: 'qiuyin', name: '地龙模拟器', unit: '分', sub: '丹心', url: 'qiuyin.html' },
    { id: 'mc', name: '挖钻石', unit: '分', sub: '钻石', url: 'mc.html' },
    { id: 'hg', name: '红狗上云端', unit: '层', sub: '最高层', url: 'hg.html' },
    { id: 'lm', name: '谷歌小猫', unit: '分', sub: '距离', url: 'lm.html' },
    { id: 'dacong', name: '葱容道', unit: '秒', sub: '步数', url: 'dacong.html' },
    { id: 'shijian', name: '拔出石剑', unit: '分', sub: '回退', url: 'shijian.html' }
  ];

  function G(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function S(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function J(k, d) { try { var v = JSON.parse(G(k, 'null')); return v == null ? d : v; } catch (e) { return d; } }
  function num(k) { return +G(k, '0') || 0; }

  function registry() {
    var extra = J(KREG, []), out = [], seen = {};
    var list = (extra && extra.length ? extra.concat(BUILTIN) : BUILTIN);
    list.forEach(function (g) {
      if (!g || !g.id || seen[g.id]) return;
      seen[g.id] = 1;
      out.push({ id: g.id, name: g.name || g.id, unit: g.unit || '分', sub: g.sub || '最佳', url: g.url || '' });
    });
    return out;
  }

  function register(g) {
    if (!g || !g.id) throw new Error('MTRank.register 需要 {id, name, unit, sub, url}');
    var rec = { id: g.id, name: g.name || g.id, unit: g.unit || '分', sub: g.sub || '最佳', url: g.url || '' };
    var all = J(KREG, []);
    if (!all || !all.length) all = [];
    all = all.filter(function (x) { return x && x.id !== rec.id; });
    all.push(rec);
    S(KREG, JSON.stringify(all));
    return rec;
  }

  function stats(id) {
    return {
      id: id,
      best: num('mt-best-' + id),
      bestSub: num('mt-best-' + id + '-x'),
      plays: num('mt-plays-' + id),
      seconds: num('mt-time-' + id),
      last: num('mt-last-' + id),
      rows: (J('mt-lb-' + id, []) || [])
    };
  }

  function totals() {
    var t = { plays: 0, seconds: 0, games: 0, rows: 0 };
    registry().forEach(function (g) {
      var s = stats(g.id);
      t.plays += s.plays; t.seconds += s.seconds; t.rows += s.rows.length;
      if (s.plays) t.games++;
    });
    return t;
  }

  function token() { var a = J(KAUTH, null); return a && a.access_token ? a : null; }

  function cloud(id) {
    var q = CLOUD.url + '/rest/v1/leaderboard_public?select=*&game_id=eq.' + encodeURIComponent(id) + '&order=best.desc&limit=10';
    var ctl = ('AbortController' in window) ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 6000);
    return fetch(q, { headers: { apikey: CLOUD.key }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { clearTimeout(timer); return r.ok ? r.json() : 'ERR'; })
      .catch(function () { clearTimeout(timer); return 'ERR'; });
  }

  function fmtTime(ts) {
    if (!ts) return '—';
    var d = new Date(ts), p = function (v) { return (v < 10 ? '0' : '') + v; };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function fmtDur(s) {
    if (!s) return '—';
    if (s < 60) return s + ' 秒';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' 分';
    return Math.floor(m / 60) + ' 时 ' + (m % 60) + ' 分';
  }

  /* ---------------- 页面渲染 ---------------- */
  var cur = 0, metric = 0, src = 'local', cloudCache = {};

  function theme() { return G(KTHEME, 'light') === 'dark' ? 'dark' : 'light'; }
  function applyTheme(t) {
    document.body.classList.toggle('dark', t === 'dark');
    S(KTHEME, t);
    var b = document.getElementById('rkTheme');
    if (b) b.textContent = t === 'dark' ? '☀️' : '🌙';
  }

  function mount(sel) {
    var root = typeof sel === 'string' ? document.querySelector(sel) : sel;
    if (!root) return;
    root.innerHTML =
      '<div class="rk-wrap">' +
      '<header class="rk-bar"><button type="button" class="rk-back" id="rkBack">← 主页</button>' +
      '<b>排行榜</b><button type="button" class="rk-theme" id="rkTheme">🌙</button></header>' +
      '<div class="rk-games" id="rkGames"></div>' +
      '<div class="rk-card">' +
      '<div class="rk-head"><b id="rkGName">—</b><span id="rkBadge">本机记录</span></div>' +
      '<div class="rk-src"><button type="button" id="rkSrcLocal" class="on">本机记录</button><button type="button" id="rkSrcCloud">云端榜</button></div>' +
      '<div class="rk-metrics" id="rkMetrics"></div>' +
      '<div class="rk-big"><span id="rkLbl">最高</span><b id="rkVal">—</b><em id="rkNote"></em></div>' +
      '<ol class="rk-list" id="rkList"></ol>' +
      '<a class="rk-go" id="rkGo" href="#">去玩这一款</a>' +
      '</div>' +
      '<div class="rk-sum" id="rkSum"></div>' +
      '</div>';

    root.querySelector('#rkBack').addEventListener('click', function () { location.href = 'index.html'; });
    root.querySelector('#rkTheme').addEventListener('click', function () { applyTheme(theme() === 'dark' ? 'light' : 'dark'); });
    root.querySelector('#rkSrcLocal').addEventListener('click', function () { src = 'local'; paint(root); });
    root.querySelector('#rkSrcCloud').addEventListener('click', function () { src = 'cloud'; paint(root); });

    var gs = registry(), box = root.querySelector('#rkGames');
    gs.forEach(function (g, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'rk-g' + (i === cur ? ' on' : '');
      b.textContent = g.name;
      b.addEventListener('click', function () { cur = i; metric = 0; paint(root); });
      box.appendChild(b);
    });
    applyTheme(theme());
    paint(root);
  }

  function paint(root) {
    var gs = registry(), g = gs[cur] || gs[0];
    if (!g) { root.querySelector('#rkList').innerHTML = '<li class="empty">还没有游戏登记</li>'; return; }
    root.querySelectorAll('.rk-g').forEach(function (b, i) { b.classList.toggle('on', i === cur); });
    root.querySelector('#rkGName').textContent = g.name;
    root.querySelector('#rkGo').href = g.url || '#';

    var s = stats(g.id);
    var TABS = [
      ['最高' + g.unit, s.best, ''],
      ['最佳' + g.sub, s.bestSub, ''],
      ['局数', s.plays + ' 局', ''],
      ['累计时长', fmtDur(s.seconds), ''],
      ['最近记录', fmtTime(s.last), '']
    ];
    var mbox = root.querySelector('#rkMetrics');
    mbox.innerHTML = '';
    TABS.forEach(function (t, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'rk-m' + (i === metric ? ' on' : '');
      b.textContent = t[0];
      b.addEventListener('click', function () { metric = i; paint(root); });
      mbox.appendChild(b);
    });

    root.querySelector('#rkLbl').textContent = TABS[metric][0];
    root.querySelector('#rkVal').textContent = TABS[metric][1];
    root.querySelector('#rkNote').textContent = s.plays
      ? ('共 ' + s.plays + ' 局 · 累计 ' + fmtDur(s.seconds) + ' · 上次 ' + fmtTime(s.last))
      : '这台设备还没有记录';

    var list = root.querySelector('#rkList');
    root.querySelector('#rkSrcLocal').classList.toggle('on', src === 'local');
    root.querySelector('#rkSrcCloud').classList.toggle('on', src === 'cloud');
    root.querySelector('#rkBadge').textContent = src === 'cloud' ? '云端榜' : '本机记录';
    root.querySelector('#rkNote').textContent = src === 'cloud'
      ? '所有登录账号上传过的成绩'
      : (s.plays ? ('共 ' + s.plays + ' 局 · 累计 ' + fmtDur(s.seconds) + ' · 上次 ' + fmtTime(s.last)) : '这台设备还没有记录 · 换「云端榜」看所有人');

    if (src === 'local') {
      var localRows = s.rows.map(function (r) { return { s: r.s, e: r.e, t: r.t }; });
      if (!localRows.length) list.innerHTML = '<li class="empty">这台设备还没有上榜记录<br>玩一局并点「保留成绩」就会出现</li>';
      else list.innerHTML = localRows.slice(0, 10).map(function (r, i) {
        return '<li><i>' + (i + 1) + '</i><b>' + r.s + '</b><span>' + (r.e == null ? '' : g.sub + ' ' + r.e) + '</span><em>' + fmtTime(r.t) + '</em></li>';
      }).join('');
    } else {
      list.innerHTML = '<li class="empty">正在读取云端…</li>';
      if (!cloudCache[g.id]) cloudCache[g.id] = cloud(g.id);
      cloudCache[g.id].then(function (b) {
        if (src !== 'cloud') return;
        if (b === 'ERR') {
          list.innerHTML = '<li class="empty">连不上云端<br>网络恢复后重新打开排行榜试试</li>';
          return;
        }
        if (!b || !b.length) {
          list.innerHTML = '<li class="empty">云端还没有这一款的成绩<br>登录账号并「保留成绩」后才会出现在这里</li>';
          return;
        }
        list.innerHTML = b.map(function (r, i) {
          return '<li><i>' + (i + 1) + '</i><b>' + r.best + '</b><span>' + (r.nickname || '') +
            (r.best_sub == null ? '' : ' · ' + g.sub + ' ' + r.best_sub) + '</span><em>' + fmtTime(r.last_at ? Date.parse(r.last_at) : 0) + '</em></li>';
        }).join('');
      });
    }

    var t = totals();
    root.querySelector('#rkSum').innerHTML =
      '<span>总局数 <b>' + t.plays + '</b></span><span>总时长 <b>' + fmtDur(t.seconds) + '</b></span>' +
      '<span>玩过<b>' + t.games + ' 款</b></span>';
  }

  window.MTRank = {
    register: register, games: registry, stats: stats, totals: totals,
    cloud: cloud, mount: mount, fmtDur: fmtDur, fmtTime: fmtTime
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto);
  else auto();
  function auto() {
    if (document.getElementById('rankApp')) mount('#rankApp');
  }
})();
