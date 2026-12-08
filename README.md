# 摸鱼台 · 2.0

单文件像素小游戏合集。直接把这些文件丢到 GitHub Pages / 任意静态站点根目录即可。

## 目录

| 文件 | 作用 |
|---|---|
| `index.html` | 主页（类目 / 账号 / 统计 / 主题） |
| `rank.html` + `rank.js` | 独立排行榜（全部游戏、5 项指标、本机 + 云端） |
| `mt.js` + `mt.css` | 公共模块：记录、保留成绩、作弊拦截、主题、存档、云同步 |
| `tudou.html` `shihan.html` `teyi.html` `qiuyin.html` `mc.html` `hg.html` `lm.html` `dacong.html` | 8 款可计分游戏 |
| `tomato.html` `brother-B.html` `jiayu.html` | 3 款恶搞页（只联动主题） |
| `mc1.7.html` | 旧版挖钻石（保留入口，不作为主版本） |

## 记录与排行榜

每款游戏记 5 项：最高分、最佳副指标（波次 / 层数 / 局数…）、局数、累计时长、最近一次。
全部存在本机 `localStorage`，**不清旧数据**；有账号并登录时同时写云端。

一局结束后底部出现「保留成绩 / 放弃本局」条：
- 点「保留成绩」才写入排行榜与统计；
- 不点直接走，数据丢弃；
- 本局开过作弊 → 按钮直接禁用，显示「已作弊·不计分」。

## 新游戏接入排行榜（三步）

**第 1 步** 在游戏 HTML 的 `<head>` 里加三行：

```html
<link rel="stylesheet" href="mt.css">
<script>window.MT_CFG={id:'yourgame',name:'你的游戏',unit:'分',sub:'波次'};</script>
<script src="mt.js"></script>
```

`id` 唯一即可，`unit`/`sub` 是单位文案。写了 `unit` 的游戏会自动进注册表，排行榜页面自动出现。

**第 2 步** 在游戏逻辑里接三个钩子：

```js
MT.begin();                 // 每局开始：记时间、清作弊标记
MT.pending(score, subVal);  // 每局结束：弹出「保留成绩」条
MT.cheatAsk(function(){     // 开启作弊入口时：先弹一次提示
  /* 这里才是真正开作弊的代码 */
  MT.foul();                // 标记本局不计分
});
```

**第 3 步（可选）** 想手写更完整的条目：

```js
MTRank.register({id:'yourgame',name:'你的游戏',unit:'分',sub:'波次',url:'yourgame.html'});
```

`rank.js` 暴露的接口：

```js
MTRank.register(g)   // 登记 / 覆盖一款游戏
MTRank.games()       // 全部游戏列表
MTRank.stats(id)     // {best,bestSub,plays,seconds,last,rows}
MTRank.totals()      // {plays,seconds,best}
MTRank.cloud(id)     // 云端 Top10（Promise）
MTRank.mount('#app') // 渲染整页排行榜
```

## 存档

游戏内 `MT_SAVE` 提供三个槽位，槽 1~3 存/读，存档以世界种子为键。数据键 `mt-save-<id>-<slot>`。

## 账号与云端

`index.html` 里的 `账号` 按钮：昵称 + 密码注册/登录，走 Supabase Auth（合成邮箱 `昵称@moyutai.com`），登录后成绩自动同步到 `leaderboard_public`。

云端需要在 Supabase 里先跑 `supabase.sql`，再跑 `supabase-fix1.sql`；两个脚本必须执行，否则写入聚合表会被 RLS 拒绝。

## 主题

亮/暗两套，`localStorage['mt-theme']` 为准，主页与全部游戏双向同步。纯 canvas 游戏用遮罩做夜间压暗，不破坏原有配色。

## 作弊入口（与原版一致）

- 愤怒的小石：长按图鉴
- 我要摸泪：三击暂停文案（双击关）
- 地龙：长按暂停页亮暗切换钮（开始页开、暂停页关）
- 土豆保龄球：三击暂停标题

MC 无作弊。
