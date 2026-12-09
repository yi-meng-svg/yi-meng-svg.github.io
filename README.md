# 摸鱼台 · 4.2

纯静态的像素风小游戏合集。把整个目录丢到任意静态站点根路径即可运行，不依赖构建工具。

---

## 项目概览

| 项目 | 说明 |
|------|------|
| 类型 | 单页入口 + 多游戏 HTML |
| 技术 | 原生 HTML / CSS / JavaScript，无框架 |
| 存储 | 本机 `localStorage` + 可选 Supabase 云端排行榜 |
| 主题 | 亮 / 暗色 + 7 套按键外观皮肤 |
| 适配 | 移动端优先，部分游戏要求横屏 |

首页 `index.html` 提供分类轮盘：小游戏、挂机（培育番茄）、恶搞、排行榜、风格。

---

## 目录结构

```
.
├── index.html              # 主入口：分类、账号、统计、主题
├── shared.js               # 公共层：暂停、教程、存档、计分、主题、作弊
├── shared.css              # 公共 UI 样式（暂停页、开始页、按钮皮肤）
├── leaderboard.html        # 排行榜页面
├── leaderboard.js          # 排行榜数据与渲染引擎
│
├── stone-sword.html        # 拔出石剑
├── chrome-dino.html        # 谷歌小猫（恐龙跑）
├── red-dog.html            # 红狗上云霄（半成品彩蛋）
├── onion-puzzle.html       # 葱容道（华容道）
├── potato-bowling.html     # 土豆保龄球
├── ocean-tears.html        # 我要摸泪
├── angry-stones.html       # 愤怒的小石
├── earth-dragon.html       # 地龙模拟器
├── dig-diamonds.html       # 挖钻石
│
├── spinning-tomato.html    # 安卓番茄（恶搞）
├── douluo-brother.html     # 十八码斗罗（恶搞）
├── lab-turtle.html         # 制取甲鱼（恶搞）
│
├── tomato-grow.html        # 培育番茄（挂机）
├── sql/farm-rank.sql       # 培育番茄云端排行榜登记
│
└── README.md               # 本说明
```

培育番茄的云端排行榜登记脚本在 `sql/farm-rank.sql`，部署时在 Supabase SQL Editor 执行一次。

---

## 游戏一览

### 小游戏（8 款，另含 1 款隐藏玩法）

| 文件 | 名称 | 说明 | 横屏 |
|------|------|------|------|
| `stone-sword.html` | 拔出石剑 | 八段拔法，失手整段清零，剑会越玩越长 | 否 |
| `chrome-dino.html` | 谷歌小猫 | 经典小恐龙跑酷 | 否 |
| `red-dog.html` | 红狗上云霄 | 隐藏玩法，长按轮盘项可切换 | 否 |
| `onion-puzzle.html` | 葱容道 | 3×3～12×12 华容道，可自定义图 | 否 |
| `potato-bowling.html` | 土豆保龄球 | 用土豆击杀僵尸 | **是** |
| `ocean-tears.html` | 我要摸泪 | 开贝壳找海洋之泪，躲甲鱼与海浪 | 否 |
| `angry-stones.html` | 愤怒的小石 | 操控石头砸扁易拉罐 | **是** |
| `dig-diamonds.html` | 挖钻石 | 像素沙盒挖矿，无尽模式 | **是** |
| `earth-dragon.html` | 地龙模拟器 | 吞丹药、避鳞甲、蜕皮化形 | 否 |

### 恶搞（3 款）

| 文件 | 名称 |
|------|------|
| `spinning-tomato.html` | 安卓番茄 |
| `douluo-brother.html` | 十八码斗罗 |
| `lab-turtle.html` | 制取甲鱼 |

恶搞不进入排行榜计分。

### 挂机

| 文件 | 名称 | 说明 | 横屏 |
|------|------|------|------|
| `tomato-grow.html` | 培育番茄 | 播种浇水除虫，收成进商店卖金币，离线按真实时间生长，每天结算金币与最大单颗 | 否 |

---

## 公共约定（shared.js）

每个计分游戏在页面中引入：

```html
<link rel="stylesheet" href="shared.css">
<script>
  window.MT_CFG = {
    id: 'yourgame',   // 唯一 id，与排行榜一致
    name: '游戏名',
    unit: '分',       // 有 unit 才会注册排行榜
    sub: '副指标'
  };
</script>
<script src="shared.js"></script>
```

关键时机：

| 调用 | 时机 |
|------|------|
| `MT.begin()` | 开局，开始计时 |
| `MT.pending(score, sub)` | 结束，弹出「保留成绩」 |
| `MT.foul()` | 判定本局作弊不计分 |
| `MT.pause()` / `MT.resume()` | 与公共暂停页联动 |

可选挂载：

```js
window.MT_GAME = {
  start: function () { /* 真正开局 */ },
  pause: function () {},
  resume: function () {},
  stats: function () { return [['最高分', 12], ['局数', 3]]; },
  tutorial: function () { return ['规则一行', '再一行']; }
};
```

### 暂停页功能

统一开始页与暂停页由 `shared.js` 注入，游戏自身的菜单尽量隐藏。暂停页提供：

- 本游戏记录
- 风格跳转
- **教程**（短按打开教程；**长按 3 秒**切换作弊/调试模式）
- 存档 / 读档（每款 3 个本机位，登录后同步云端）
- 返回主页
- 清空本游戏记录

开启作弊后本局不计分；挖钻石等未接作弊的游戏除外。

### 横屏

土豆保龄球、愤怒的小石、挖钻石会在竖屏时提示旋转。公共层先展示开始页，再提示转屏。

### 主题与皮肤

- 亮 / 暗：`localStorage.mt-theme` = `light` | `dark`
- 按键皮肤：`localStorage.mt-style` = `white` | `dark` | `yellow` | `green` | `blue` | `violet` | 空（初始）

首页与游戏页都会读取同一套键。为减少切换闪烁，首页在 `<head>` 内同步写入 `html.dark`，公共层首次绘制时关闭过渡动画。

---

## 排行榜

- 页面：`leaderboard.html`
- 引擎：`leaderboard.js`（`MTRank`）
- 本机键：`mt-best-{id}`、`mt-best-{id}-x`、`mt-plays-{id}`、`mt-time-{id}`、`mt-last-{id}`、`mt-lb-{id}`
- 云端：Supabase `leaderboard_public` 视图 + RPC（密钥写在 `shared.js` / `leaderboard.js` 的 `CLOUD` 配置中）

只有用户在结算时点「保留成绩」才会写入榜单。

新游戏接入：在 `MT_CFG` 里写好 `unit`，`shared.js` 会自动 `register` 到本机游戏表；或手动：

```js
MTRank.register({
  id: 'yourgame',
  name: '你的游戏',
  unit: '分',
  sub: '波次',
  url: 'your-game.html'
});
```

---

## 账号

首页「账号」使用昵称 + 密码，走 Supabase Auth。登录后成绩与存档可同步到云端。昵称唯一，可换设备登录。

---

## 本地运行

任意静态服务器均可，例如：

```bash
npx serve .
# 或
python3 -m http.server 8080
```

然后浏览器打开对应地址。`file://` 下部分 localStorage / 全屏 API 可能受限，建议用本地 HTTP。

---

## 修改记录（相对 4.2 原版）

- 「挖钻石」并入小游戏分类；「更多」改为「挂机」，加入《培育番茄》（离线生长、每日结算）
- 作弊开关改为：暂停页「教程」**长按 3 秒**
- 统一隐藏各游戏自带左上角 / 角落「返回主页」（公共暂停页已提供）
- 亮暗色首次应用去掉过渡，减少闪一下
- 除 `index.html` 外文件改为英文可读命名（见上表）
- 公共模块与排行榜文件重命名为 `shared.*` / `leaderboard.*`
- 培育番茄云端榜登记见 `sql/farm-rank.sql`

---

## 许可与部署注意

- 纯前端静态资源，部署时注意不要把 Supabase service role 密钥写进前端
- 当前使用的是 publishable key，仅适合公开读榜与用户自有登录流程
