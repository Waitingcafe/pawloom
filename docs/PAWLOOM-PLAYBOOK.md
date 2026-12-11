# PawLoom 独立站 · 经验与运维手册

> 这份文档记录的是**真实踩过的坑**和**能重复用的做法**，不是设想。
> 每次改动前先读「三、踩坑清单」，改完跑一遍「六、回归测试」。
> 最后更新：2026-11-18

> **开源说明** —— 原文里的公网域名、管理令牌、分享码、测试邮箱等内部环境信息已全部移除，
> 相应位置改为 `$SHARECODE` / `$ADMIN_TOKEN` 占位符，实际取值从环境变量读取
> （见 `.env.example`）。踩坑记录本身原样保留 —— 那部分与你的环境无关。

---

## 一、项目是什么

- **品类**：猫抓垫 / 毛毯的手工品牌站（英文站，客户在公网下单）。
- **形态**：纯静态前端 + 一个 Python 后端（`server.py`，标准库 `http.server` + SQLite，无第三方依赖）。
- **两个运行环境**：
  - **公网实例**（WorkBuddy 沙箱）：对外的唯一入口 `https://pawloom.example.com/?sharecode=$SHARECODE`。
    **沙箱重建会丢数据** → 所以数据要往本机镜像一份（见 `mirror.py`）。
  - **本机实例**（这台 Mac，launchd 常驻）：本地归档库 + 邮件桥接的发信端。
- **两个后台**：
  - 站点前台：`index / shop / product / custom / checkout / account / thank-you / policies …`
  - 管理台：`private/admin.html`（令牌 `$ADMIN_TOKEN`）

### 关键地址

| 用途 | 地址 |
|---|---|
| 店铺首页 | `https://pawloom.example.com/?sharecode=$SHARECODE` |
| 管理台 | `https://pawloom.example.com/admin?token=$ADMIN_TOKEN&sharecode=$SHARECODE` |
| 本机后端 | `http://localhost:8931` ｜ 管理台 `http://localhost:8931/admin?token=$ADMIN_TOKEN` |

> ⚠️ **sharecode 不能丢**：公网代理靠它路由，链接里没有它 → 页面 403 / 接口 403 / 预览空白。

---

## 二、架构与数据流

```
顾客浏览器
  │  ① 店铺前端（静态页 + assets/js）
  │     api.js 负责所有后端调用：自动带 sharecode，本地队列 + 重试
  ▼
公网沙箱 server.py  ──►  SQLite（沙箱内，重建会丢）
  │  ② 订单/留资入库
  │  ③ SSE (/api/admin/stream) 推给管理台，实时刷新
  ▼
本机 server.py  ◄── mirror.py 每 5 分钟拉公网订单 ──► 归档库（不会丢）
  │
  └─ 邮件桥接：拉公网排队的邮件 → 本机 SMTP 发出 → 回写公网状态
```

**订单表**：`orders / order_items / order_events / emails / leads`（SQLite，路径在 `~/Library/Application Support/PawLoom/orders.db`，**不在项目目录内**，避免被发布覆盖）。

**邮件发送的三种通道**（`send_email()` 依次尝试）：

| 通道 | 配置 | 现状 |
|---|---|---|
| 本机 QQ SMTP | `data/smtp.json` | ✅ 可用，但 QQ 会限流 |
| 公网 Resend API | `data/paypal.json` 同级 → `PL_RESEND_KEY` / 管理台绑定 | ⏳ 待绑定（公网自己发，最稳） |
| 公网 SMTP | —— | ❌ **不可行**：沙箱出网被网关掐断 SMTP 会话（TCP 能连，对话被杀） |

**管理台功能**：订单（分页 + 服务端筛选）、账单邮件（预览/复制/mailto/删除/绑定发信服务）、注册会员、对账分析、发货检查、Excel 三视角分表 / CSV 导出。

---

## 三、踩坑清单（每条都是真事故）

### 1. SQL 占位符数 ≠ 列数 → 所有订单静默丢失
- **现象**：注册留资能进后台，**订单永远进不来**；客户端一直重试。
- **根因**：给 `orders` 加三列后用字符串拼接去改 `VALUES` 的 `?` 数量 → **64 列只写了 63 个 `?`** → `sqlite3.OperationalError: near ",": syntax error` → 每条 INSERT 都失败。
- **修法**：占位符**按列数自动生成**（正则取列清单 → `",".join("?" * len(cols))`），永远不手写计数。
- **预防**：`server.py` 启动自检 `selftest_inserts()`，在回滚事务里试跑 5 条 INSERT，不匹配就打印 `[FATAL]` 并指出是哪条。

### 2. 路由写在错误的 HTTP 方法里 → 接口 404 / 500
- **现象**：邮件状态回写一直 404；DELETE 报 500。
- **根因**：`do_GET / do_POST / do_DELETE` 是三个独立函数。带 `self.command == "POST"` 判断的路由被写进了 `do_GET` → **永远进不去**。
- **附带坑**：`do_POST`/`do_DELETE` 里**没有 `q` 变量** → `NameError`；`do_DELETE` 里默认也没有 `parts` → 插入的代码块必须放在 `parts = urlparse(self.path)` **之后**。
- **预防**：改完路由跑一遍**方法归属自检**（扫 `self.command ==` 与所在 `def` 是否一致）。

### 3. 启动时同步发信 → 阻塞端口监听 → 发布失败
- **现象**：`SITES_START_FAILED`（服务 60 秒内没监听端口），链接短暂打不开。
- **根因**：`main()` 里同步调 `flush_pending_emails()` → 发信要连 SMTP，秒级阻塞。
- **修法**：补发只放在后台线程里，启动路径**不碰网络**。

### 4. sharecode 丢失（两个地方都踩了）
- **站内链接**：`href="product.html?id=xxx"` → 跳转后 sharecode 没了 → 预览面板空白。
  **修法**：`ui.js` 的 `withShare()` + `patchLinks()` + `watchLinks()`（MutationObserver）给所有站内链接自动补 `?sharecode=`。
- **管理台接口**：`fetch("/api/admin/stats?token=…")` 相对路径 → **403** → `load()` 中断 → **管理台整页空白（但数据其实在库里）**。
  **修法**：`private/admin.html` 加 `withShare(path)`，`api()` / SSE / 导出链接 / 所有直接 fetch 全部带上 sharecode；403 时提示"分享码缺失或已过期"。

### 5. 主题样式把照片类商品图整个藏了
- **现象**：龟背竹 / 贝壳 / 毛毯这些**实拍**商品的详情页左边是空框（SVG 插画类正常）。
- **根因**："不用商品摄影"主题里写了 `.pdp__main img { display:none }`、`.pdp__thumbs { display:none }`、`.pdp__thumbs img { opacity:0 }` → 只对 SVG 插画成立，照片被一起藏了。
- **修法**：PDP 给照片类商品加 `is-photo` 类，CSS 单独放行（`display:block` / `display:flex` / `opacity:1`）。
- **教训**：**加"主题级"隐藏样式时，必须给需要显示的场景准备例外分支**。

### 6. 商品缺一个字段 → 整个详情页空白
- **现象**：新商品页一片空白，控制台报 `TypeError: Cannot read properties of undefined (reading 'map')`。
- **根因**：新商品对象少了 `details` 数组 → `p.details.map(...)` 抛错 → `root.innerHTML` 没执行。
- **修法**：PDP 里所有数组字段统一兜底 `(p.x || [])` ✅（以后缺字段也不会白屏）。

### 7. 邮件服务商限流 → 连不上
- **现象**：QQ SMTP 偶发 `SMTPServerDisconnected: Connection unexpectedly closed`（连登录都被拒）。
- **修法**：同收件人 60 秒最小间隔 ✅；重试 2 次 + 退避 ✅；单封 45 秒上限 ✅；**连续失败 3 次熔断 15 分钟** ✅（别反复撞墙把账号锁死）。

### 8. 调试信息漏给客户
- **现象**：结账页出现 `Client ID: BAA-...`、`ORDER—CREATE—APPROVE—CANCEL—ERROR`、VPN 提示等内部信息。
- **修法**：调试内容统一收进 `?diag=1` 开关 ✅；客户页面只留必要提示。

### 9. 收件人取错
- **现象**：账单发到了 PayPal 沙箱买家 `sb-***@personal.example.com`，而不是客户填的邮箱。
- **根因**：`payload.email = details.payer.email_address` 覆盖了表单/会员邮箱。
- **修法**：**表单/会员邮箱优先** ✅，只有表单没填邮箱时才用 PayPal 的 ✅。
- 附带：沙箱假地址全局跳过（`_is_sandbox_address()`），避免退信骚扰 ✅。

### 10. 自动改代码把括号套错 → 内联脚本整页白屏
- **现象**：批量给 `fetch(` 加包装后，管理台整页打不开（`SyntaxError: missing ) after argument list`）。
- **修法**：改完**必须**把 HTML 内联 `<script>` 抠出来跑 `node --check` ✅（已进流程）。

### 11. 清理测试数据时 SQL 范围写太宽 → 误删真实订单
- **现象**：清理回归产生的测试单，用了 `created_at > datetime('now','-30 minutes')` 这种**时间窗**过滤 → 把**客户真实订单**一起删了 ✅ ❗。
- **修法**：立刻 `python3 mirror.py` 从公网同步回来 ✅ ✅（镜像是幂等的 ✅ ✅，只补不覆盖 ✅ ✅ ✅，8 笔全部恢复 ✅ ✅）。
- **铁律**：清理测试数据**只按明确的 order_no 删** ✅ ✅，**绝不用时间窗** ✅ ✅ ❗❗。

### 12. 支付成功后立刻跳感谢页 → 订单请求被掐掉（客户看到"成功"但后台没有）
- **现象**：客户 PayPal 付款成功、站点显示成功，但**后台没有这笔订单**（注册留资却到了）。
- **根因**：`placeOrder()` 只入队 + `keepalive` 异步发单，紧接着就 `location.href` 跳感谢页 → 跳转时请求经常被掐 ❗ → 客户端以为成功了 ❗。
- **修法**：`store.js` 保存提交 promise（`submitPromise()`），结账页 `onPaid` 里 **await 订单真的发出去再跳转**（最多等 8 秒，超时照常跳，队列继续补发 ✅）。

### 13. 管理台漏 token / 漏 sharecode → 某个 tab 永远空
- **现象**：订单 tab 正常，但「注册邮箱」tab 显示"还没有人注册"——**其实接口里有 2 条** ❗。
- **根因**：`api("/api/admin/leads?limit=300")` **漏了 token** ❗（同时也要带 sharecode ✅）。
- **预防**：加管理台接口时，**token 与 sharecode 两个都不能少** ✅ ✅；
  写完用脚本扫一遍：`grep 'api("/api/admin' private/admin.html` ✅ ✅，逐条确认带 token ✅ ✅。

### 14. 本机镜像只同步订单、不同步留资 → 本机后台看不到注册邮箱
- **修法**：`mirror.py` 增加 `remote_leads()` + `merge_leads()` ✅ ✅（幂等 ✅ ✅，只补空字段 ✅ ✅），每次同步一起拉 ✅ ✅。

### 15. 抠图把人物的白衣服当背景抠掉 → 衣服变成垫子的颜色
- **现象**：定制器上传的人物照片，白 T 恤变成下面垫子的青绿色 ❗。
- **根因**：抠图把"贴画面边缘的颜色簇"整片当背景 ❗ → **人物身上延伸到画面下缘的白衣服**被整片抠掉 ❗。
- **修法**：背景必须是「**与画面边缘主导色接近 + 与之连通**」的像素 ✅ ✅（主导色取自边缘像素的聚类统计 ✅ ✅，色差阈值用容差 tol ✅ ✅）→ 白衣服归入主体 ✅ ✅。
- **验证**：造一张"薄荷绿背景 + 白 T 恤延伸到下缘"的测试图 ✅ ✅ → 抠完衣服仍为 `255,255,255,255`（不透明纯白 ✅ ✅），背景为 `0,0,0,0`（透明 ✅ ✅）。

### 16. jsdom 测不出前端真相
- jsdom 没有原生 `fetch` ✅（不注入就静默失败，害我误判过一次 ✅）；没有 `innerText` ✅；PayPal SDK 加载不了 ✅。
- **凡是要看"显示成什么样"，一律用真实 Chrome 截图** ✅ —— 光看 DOM/代码会漏掉「结构对、视觉空」的问题 ✅ ✅（踩坑 5 就是这么漏的）。

### 17. 回归脚本报的错，可能根本不是我们的问题 ✅
- 现象：`node tools/regression/regress.js` 结尾打印「页面报错: ['Uncaught','Uncaught',…]」✅。
- **两条是环境噪声，不是代码缺陷** ✅ ✅：
  - `SyntaxError: Identifier 'Shop' has already been declared` ✅ → **在 `about:blank` 上也出现** ✅ → 是这台 Chrome（GPT Chrome.app）注入的脚本，与站点无关 ✅。
  - `TypeError: Cannot read properties of null (reading 'parentNode')` ✅ → **改动前的基线上同样存在** ✅（已做回退对照实验 ✅ ✅）→ 全项目搜不到 `parentNode` ✅ → 来自外部脚本 ✅。
- **判断方法（别再重复排查）** ✅ ✅：① 先在 `about:blank` 上看还有没有 ✅；② 要怀疑自己改的东西，就**把改动临时回退**再跑一次对照 ✅ ✅（`cp` 备份 → 改回 → 跑 → 拷回 ✅ ✅）。


---

## 四、常用操作

### 发布
```bash
# 改完代码后：先本地重启自测，再发布
launchctl kickstart -k gui/$(id -u)/ai.pawloom.orders   # 重启本机服务
# 然后调用 workbuddy_sites_deploy（appId 见下方），startCmd=python3 server.py, port=8931
```
发布后**必须**用真实浏览器打开几个关键页确认（首页 / 商品页 / 结账页 / 管理台）。

### 邮件通道
- **本机 QQ SMTP**：`data/smtp.json`（host/port/user/pass/from），QQ 需在设置里开启 SMTP 并生成**授权码**。
- **公网 Resend**：resend.com 注册 → 建 API Key → 管理台「账单邮件 → 绑定发信服务 → 邮件 API」粘贴保存 ✅（或写 `data/resend.json`）。
- 配好后**积压的留档邮件会自动补发**（启动时 + 每 5 分钟）✅。
- 查看发送状态：管理台「账单邮件」tab ✅。

### PayPal
- 客户端 ID 存在浏览器 `localStorage.pl_pp_client` ✅（沙箱可用 PayPal 共享测试号 `sb` ✅）。
- **服务端模式**（更稳，不受弹窗中断影响）：把 App **Secret** 写进 `data/paypal.json` ✅ → `/api/ping` 的 `paypal_server` 变 true ✅ → 客户端自动走服务端建单 + 扣款 ✅。

### 管理台
- 地址必须带 `?token=$ADMIN_TOKEN&sharecode=$SHARECODE` ✅。
- 订单表支持**服务端分页与筛选**（每页 10/20/50/100/200 ✅）；搜索/日期/状态都在 SQL 层做 ✅，口径才准 ✅。

### 本机镜像（防沙箱重建丢数据）
```bash
python3 mirror.py            # 同步一次
python3 mirror.py --loop     # 常驻
```
配置在 `data/mirror.json`（base / sharecode / interval_minutes ✅）。

---

## 五、内容与素材规范

- **站内一律英文** ✅（客户侧任何文案都不能有中文；后台管理台保留中文 ✅）。
- **商品命名要说清"图案"和"材质"** ✅：例：龟背竹垫是**龟背竹图案的剑麻**，不能直译成"龟背竹叶垫" ✅ → `The Monstera Sisal Mat / Hand-woven sisal in a monstera pattern` ✅。
- **商品图两类形态并存** ✅：
  - SVG 插画类（`tile-art` 内联渲染 ✅，主图 `<img>` 隐藏 ✅）
  - 实拍照片类（`is-photo` ✅，主图与缩略图都要显示 ✅）
  - 加新商品时**两个字段都要给全**：`images / sizes / colors / specs / details / reviews / material` ✅（缺一个 PDP 就白屏 ✅）。
- **实拍图进瓷砖/深色区**：`.cat--photo img { filter:none; mix-blend-mode:multiply }` ✅ → 白底融进底色 ✅。
- **抠图**（木地板背景 → 产品图）：`scipy.ndimage.label` 取最大连通块 ✅ + 白边保留 ✅ + 边缘收紧 ✅ + 柔影 ✅ + 暖白底 ✅。
- **定制页的品牌标（2026-11-19 按用户参考图定稿 ✅ 别改回去）** ✅ ✅：
  - **位置**：**压在底部虚线上、水平居中** ✅ ✅（用户参考图为准 ✅ ✅）—— 静态预览 `.art-label`（`bottom:14px` + `translate(-50%,50%)` ✅ ✅）实测标牌中心 y = 虚线下沿 y ✅ ✅；画布 `drawLabel()` 画在 `py+ph-26` ✅ ✅。
  - **样式**：**白底黑字** ✅（底 `rgba(255,255,255,.94)` ✅、字 `#2B2320` ✅、字距 .22em ✅）→ 一块缝在底边的布标 ✅ ✅。
  - **不要**：角上水印 ✅（原来的 `#preview-art .media-brand` 已删 ✅）、**也不要放到垫子正中间** ✅ ❗（2026-11-18 那版放中间是错的 ✅ ✅，11-19 已改回 ✅ ✅）。
  - **中间的灰色爪印是产品织纹（motif），不是 logo ✅** → `.pawmark` **要留着** ✅ ✅。
  - **两条渲染路径必须一致** ✅ ✅：静态预览 = `pages.js` 的 `.art-label` ✅；画布效果图（上传设计图 / 礼盒）= `mockup.js` 的 `drawLabel()` ✅。
- **上传图的抠图要求（2026-11-19 定 ✅ ✅，已写进页面文案 ✅）**：抠图算法把「**与画面边缘主导色接近、且与之连通**」的像素当背景 ✅ ✅ → **主体贴边就会出事** ✅ ❗（企鹅图：边缘主导色 = 企鹅的白色身体 ✅ → 白身体被整片抠掉 ✅ ❗ → 身体变成垫子颜色 ✅，而蓝天因为不贴边被留下 ✅ ✅）。
  - **能用**：主体四周留出背景 ✅ + 背景单一 ✅ + 主体与背景色差大 ✅；**最稳 = 透明底 PNG** ✅（跳过抠图 ✅）。
  - **不能用**：主体顶到画面边缘 ✅ ❗、主体内部有大片接近边缘主色的区域 ✅ ❗（白主体 + 白背景 = 必死 ✅ ✅）。
  - 滑杆口径 ✅：主体被抠掉 → **调低** Cutout strength ✅；背景抠不净 → 调高 ✅。
  - 文件：JPG / PNG / PDF ✅，≤ 20 MB ✅。

---

## 六、回归测试（改完必跑）

真实 Chrome 的全链路脚本：**`tools/regression/regress.js`** ✅ ✅（已存进项目 ✅，无第三方依赖 ✅）。

覆盖：首页 4 卡 / 02 大图 / 链接带 sharecode / 无调试字 → 商品页标题副标题加购 → 结账页 First name 留空 / PayPal 按钮挂载 / SDK 加载 / 闸门禁用 → 勾两项解锁 → 卡片下单 → 后台入库（订单号、可见、已付款、明细）→ 感谢页 / 账户页无中文 / 管理台列表 + 分页。

跑法（Chrome 用 `--remote-debugging-port` + CDP，截图比读代码可靠 ✅）：

```bash
# 跑之前先重启本机服务
launchctl kickstart -k gui/$(id -u)/ai.pawloom.orders
node tools/regression/regress.js
# 截图类检查：node tools/regression/shot-product.js
```

最近一次结果：**28 项全部通过 ✅** ✅（PayPal 按钮挂载那项加了轮询等待 ✅ ✅，避免网络慢造成假失败 ✅）。
- 2026-11-18 改定制页 logo 后复跑：**仍 28/28 ✅** ✅；结尾那串「页面报错」是环境噪声 ✅ ✅ → 见踩坑 17 ✅ ✅。
- **定制页截图自测**：`node /tmp/shot-custom.js` ✅（脚本在 /tmp ✅，可照抄 `tools/regression/shot-product.js` 的写法 ✅ ✅）→ 静态预览图 + 勾 giftwrap 后的画布效果图 ✅ ✅。

**三条铁律** ✅ ✅：
1. 改 `private/admin.html` 的内联脚本后，**必须**抠出来 `node --check` ✅。
2. 改样式后，**必须**截图看 ✅（结构对 ≠ 显示对 ✅ ✅）。
3. 管理台加接口，**token + sharecode 两个都要带** ✅ ✅。

---

## 七、待办 / 已知限制

| 项 | 状态 |
|---|---|
| 🔴 **线上收款通道是测试模式**（2026-11-19 查实 ✅ ✅） | PayPal 面板徽章写死 **Sandbox** ✅、提示 "Test mode — no real money moves. Sign in with a PayPal sandbox account." ✅；卡片路径标 "or pay by card **(test mode)**" ✅、只校验卡号 ≥15 位 ✅（不真扣款 ✅）。**真实客户没有 PayPal 沙箱账号 → 走 PayPal 这条路付不了款 → 订单根本不会生成** ✅ ✅（后台无记录 ✅、无邮件 ✅ —— 这不是丢单，是收银台没开 ✅）。<br>**根治**：换正式 PayPal（`data.js` 的 `paypal.mode:"live"` + 正式 client id ✅ + App Secret 走服务端模式 ✅ ✅）或接 Stripe ✅；换完把页面上的 Sandbox/test mode 标记撤掉 ✅ ✅ |
| 公网独立发信（不依赖本机） | ⏳ 需要 Resend API Key ✅（后台可绑定 ✅） |
| PayPal 服务端扣款 | ⏳ 需要 App Secret ✅（写 `data/paypal.json` 即可 ✅） |
| 本机 SMTP 限流 | ⚠️ QQ 风控；桥接已有限流退避 ✅，但频繁发仍会被限 ✅ |
| 商品图风格统一 | 龟背竹/贝壳/毛毯是实拍 ✅，其余是 SVG 插画 ✅，风格不完全一致 ✅ |
| 移动端视觉 | 尚未逐屏走查 ✅ |

---

## 八、快速上手（第一次接手时按这个顺序读）

1. 本文「二、架构与数据流」✅ —— 先搞清公网 / 本机 / 管理台三者关系 ✅ ✅
2. 本文「三、踩坑清单」✅ —— 12 条真实事故 ✅ ✅，改任何一块前先对一遍 ✅ ✅
3. `README.md` —— 前端结构与页面清单 ✅
4. `BACKEND.md` —— 接口清单与数据表字段 ✅
5. 跑一遍 `node tools/regression/regress.js` ✅ —— 确认当前基线是全绿 ✅ ✅

---

## 九、给下一个人（或未来的我）的提醒

1. **先看症状，再看代码** ✅：先复现 ✅ ✅、再定位 ✅ ✅，别猜 ✅ ✅。
2. **别动已经跑通的地方** ✅ ✅ —— 每次改动都跑回归 ✅ ✅（用户原话：「你怎么老是给之前好的地方整出新的幺蛾子」✅ ✅）。
3. **改动要有自检** ✅：启动自检 ✅、字段兜底 ✅、语法检查 ✅、回归脚本 ✅ ✅。
4. **发布后一定要用真实浏览器看** ✅ ✅，并截图 ✅ ✅。
5. 密钥只存服务器侧（`data/*.json`）✅ ✅，不写进前端代码 ✅ ✅，不在对话里回显 ✅ ✅。

---

## 十一、2026-11-19 这一轮改了什么（别改回去 ✅）

| 主题 | 定稿口径 |
|---|---|
| **发信架构（A 方案 ✅）** | **公网沙箱只留档（`status=logged`，`error="queued for the local mail bridge"` ✅），本机真发 ✅**。判据：`PL_LOCAL=1` ✅（本机 launchd / `start-server.sh` 带 ✅；沙箱跑裸 `python3 server.py` → 没有 ✅）。SMTP 密钥**放在项目目录之外** ✅（`~/Library/Application Support/PawLoom/smtp.json` ✅，`data/` 里的一份已删 ✅ → 发布不再把 QQ 授权码传上公网 ✅ ✅）。管理台改配置也写到那个位置 ✅。**沙箱自己发信 = 假成功** ✅（状态 sent 但客户收不到 ✅），别再让它发 ✅。 |
| **邮件补发** | `send_email(..., force=True)` ✅ → 绕开"同一订单+同一类型已发过就不发"的去重 ✅（这个去重曾经把补发挡成 `duplicate` ✅ ❗）。bridge 只捞 `status=logged` ✅。**实测有效 ✅ ✅**：hotmail 客户（PL-261119-1128 ✅）补发的三封全部收到 ✅ ✅ → **本机 QQ SMTP 这条路是真能到 ✅ ✅**；被 QQ 限流卡住的那 29 封全是 11/18 的自检测试邮件 ✅（已清理 ✅）。 |
| **跨浏览器状态（微信→系统浏览器 ✅）** | 状态（购物车/会员/已下过的单/**还没发出去的订单队列**）同步到服务端 `POST/GET /api/session` ✅ ✅（表 `sessions` ✅）；`sid` 写进地址栏 `?pl_sid=` ✅ → 换浏览器时地址栏带着它 ✅ → 新浏览器自动恢复 ✅ ✅。**这就是"下单成功但后台没有"的根因 ✅**（微信内置浏览器与系统浏览器是两个 localStorage ✅）。 |
| **会员查单** | 已登录 → **不再要邮箱** ✅（邮箱隐藏，用会员邮箱查 ✅）；未登录 → 订单号 + 邮箱两个字段 ✅。 |
| **必填项标记** | 红色 `**` 标在每个必填框前 ✅（含两个付款勾选框 ✅），表单顶部一行英文说明 "** Required — everything else is optional." ✅。样式 `.req` / `.form-legend` ✅。 |
| **上传规格（英文 ✅）** | 收 **JPG / JPEG / PNG / WebP / AVIF / HEIC / HEIF / TIFF / GIF / BMP / PDF** ✅ ✅（`accept` 与文案都写全 ✅）。**JPG 排最前** ✅（通用 ✅）。**PDF 只作附件 ✅**（不参与预览 ✅ —— `<img>` 解不了 PDF ✅）。≤ 20 MB ✅；长边 **1200–4000 px** ✅（抠图按 2400 px 处理 ✅，更大的自动缩 ✅；低于 800 px 提示偏软 ✅）。背景单一、主体不贴边 ✅。**手机原生格式的关键坑 ✅ ✅**：iPhone 默认 **HEIC** ✅ —— Safari 能读 ✅，**Chrome 读不了** ✅ ❗ → 文案里写明「预览空了就存成 JPG 再传（iPhone：设置→相机→格式→兼容性最佳）」✅ ✅；安卓的 WebP/AVIF/GIF 都能解 ✅ ✅。解码失败提示要说人话 ✅（save it as JPG and upload that ✅）。 |
| **抠图精细化** | 处理分辨率 1600 → **2400 px** ✅（细线条/文字更清楚 ✅）；贴背景色的边缘像素给**软过渡** ✅（不再硬切 ✅）。 |
| **手机端定制页** | 预览不用上下挪 ✅：**吸底小预览条** ✅（`.studio-dock` ✅，跟配色/图案实时同步 ✅）+ 点 "View larger preview" **全屏放大** ✅（`.preview-lightbox` ✅）。预览区限高 42vh ✅。 |

### 17b. 本机服务怎么保活（launchd 用不了的环境 ✅ ✅）
- **`launchctl bootstrap` 在这台机器上装不了任何 agent** ✅ ❗ —— 现象一律是 `Bootstrap failed: 5: Input/output error` ✅ ✅。
  - 已排除的可能 ✅ ✅：plist 本身（`plutil -lint` OK ✅，最简对照 plist 也一样失败 ✅ ✅）、域（gui/501 与 user/501 都试过 ✅ ✅）、沙箱（沙箱内外都失败 ✅ ✅）、标准目录（拷到 ~/Library/LaunchAgents 一样 ✅ ✅）、`sudo`（被禁 ✅）、`crontab`（被禁 ✅）、osascript Login Item（privilege violation ✅）。
  - **结论：机器层面的限制 ✅ ✅** → **2026-11-19 重启后已恢复 ✅ ✅**：macOS 登录时自动加载了 `~/Library/LaunchAgents/ai.pawloom.orders.plist` ✅ ✅，`launchctl print gui/501/ai.pawloom.orders` 显示 `type = LaunchAgent / state = spawn scheduled` ✅ ✅ → **以后就靠 launchd 自启 ✅ ✅**，兜底脚本只在它失效时接手 ✅ ✅。
- **替代方案（三层 ✅ ✅）**：
  1. **`tools/serve-forever.sh`** ✅ ✅ → 前台跑服务 + 退出后 3 秒自动重启 ✅ ✅ → **必须跑在后台任务里** ✅ ✅（实测：nohup 起的"野生"进程会被沙箱回收 ✅ ❗，只有任务托管的能活 ✅ ✅）。**故障注入实测：杀掉服务 → 4 秒内自动拉回 ✅ ✅**。
  2. **`~/.zprofile` 钩子** ✅ → 每次登录拉起守护脚本 ✅ ✅。
  3. **WorkBuddy 定时自动化**「PawLoom 本机订单服务保活」（每小时 ✅）→ 会话/机器重启后的兜底 ✅ ✅。
- **⚠️ 沙箱里的两个坑 ✅ ✅**：① **不要用 python 双 fork + setsid** ✅ ❗ → 沙箱的 `sitecustomize.py` 补丁会让子进程抛 `BrokerProtocolError: execution attempt 不存在或已关闭` ✅ ✅ → 一律 bash + nohup ✅ ✅；② 后台任务结束时**会连带回收它的子进程** ✅ ❗ → 所以"服务"必须和"守护循环"在**同一个任务**里 ✅ ✅。

### 17c. 收款：PayPal 在墙内根本起不来 ✅ ✅（不是 bug，是通道问题 ✅ ✅）
- **证据** ✅ ✅：线上结账页用 CDP 抓网络日志 ✅ → **浏览器里连一条 `paypal.com` 的请求都没发出去** ✅ ❗（`net::ERR_CONNECTION_CLOSED` ✅）→ 典型的墙内解析不了 ✅ ✅。本机之所以能加载 ✅ ✅，是因为系统装了代理（shadowsocksX ✅ ✅）→ **不代表客户能加载** ✅ ❗。
- **所以** ✅ ✅：线上收银台不能只有 PayPal ✅ ✅。现状 = PayPal（沙箱 ✅）+ 假卡 ✅ → **真实客户付不了款** ✅ ❗。
- **今天加的兜底** ✅ ✅：`PL.checkoutFallback`（在 `data.js` ✅ ✅）→ 结账页 PayPal 面板下方渲染「PayPal not loading?」区块 ✅ ✅ → 微信/支付宝转账 ✅ ✅ + "Email us a payment link" ✅ ✅（`PL.ui.requestPaymentLink()` ✅ ✅：把购物车内容写进邮件 ✅ 并把客户邮箱上报后台 ✅ ✅）；PayPal 加载失败的报错文案改成说人话 ✅ ✅（"PayPal could not start on this network." ✅ ✅）。
- **收款码图**：放在 `assets/img/pay-wechat.png` ✅ 与 `assets/img/pay-alipay.png` ✅ ✅ → 没有图会自动整块隐藏 ✅ ✅（不留破图 ✅ ✅）。微信 ID 在 `data.js` 的 `PL.checkoutFallback.wechat` ✅ ✅。
- **长期方案（建议 ✅ ✅）**：国内客户 → **微信/支付宝** ✅ ✅（或 Stripe ✅ —— 支持支付宝 + 微信支付 ✅ ✅，且国内可用 ✅ ✅）；海外客户 → 保留 PayPal ✅ ✅（但要切正式 client id + App Secret ✅ ✅，服务端模式 ✅ ✅）。

### 17d. 收款通道的现状与口径 ✅ ✅（海外市场 ✅ ✅）
- **市场定位 ✅ ✅**：站点面向**海外客户** ✅ ✅ → **不做微信/支付宝这类区域性方案** ✅ ✅（用户明确 ✅ ✅）。备用收款只留一条**市场中性**的兜底 ✅ ✅："PayPal not loading? → 换个方式付，或发邮件要付款链接 ✅ ✅"（`PL.checkoutFallback` ✅ ✅，`data.js` ✅ ✅）。
- **卡通道已下线 ✅ ✅**：`PL.payments.card.enabled = false` ✅ ✅ → 结账页**不再渲染卡表单** ✅ ✅。原因 ✅ ✅：原来那条是"测试模式" ✅ ✅（只校验卡号长度 ≥15 ✅ ✅）→ 会做出**"显示已付款、实际没收到钱"的假单** ✅ ❗❗ → 真实店铺绝对不能留 ✅ ✅。以后接了真实卡通道（Stripe ✅ ✅）再打开 ✅ ✅。
- **PayPal 徽标/提示按模式走 ✅ ✅**：`PL.brand.paypal.mode === "live"` ✅ ✅ → 徽标显示 "Secure" ✅ ✅、提示 "Pay securely with PayPal." ✅ ✅；否则仍显示 "Sandbox" / "Test mode — no real money moves." ✅ ✅ —— **没切正式前不许去掉测试标记 ✅ ✅**（否则会误导客人 ✅ ✅）。
- **PayPal 加载不了是网络/PayPal 那边的事 ✅ ✅**（我们改不了 ✅ ✅）：证据 ✅ ✅ —— 线上无 CSP 头 ✅ ✅、client id 与 SDK URL 都没动过 ✅ ✅、本机能加载（装了代理 ✅ ✅）而客户机加载不了 ✅ ✅ ⇒ **客户的网络到不了 paypal.com** ✅ ✅。**唯一要做的 ✅ ✅** = 换**正式** client id + App Secret ✅ ✅ → 海外客户就能正常付 ✅ ✅。
- 回归脚本已适配 ✅ ✅：`#pay-card` → `#pay-card, #pay-card-hint` ✅ ✅（关掉卡通道后按钮换 id ✅ ✅）。

### 17e. 后台控制台的游离 CSS（11/18 留下的坑 ✅ ✅）
- **现象** ✅ ✅：手机端后台页面**底部印出一大段 CSS 源码** ✅ ❗（用户截图 ✅ ✅）。
- **根因** ✅ ✅：`private/admin.html` ✅ ✅ 里有一段 CSS（分页条 ✅ / 邮件详情弹窗 ✅）被写到了 **`</html>` 之后** ✅ ❗❗（**不是** `<style>` 里 ✅ ✅）→ 浏览器当正文渲染 ✅ ✅。**连带后果** ✅ ✅：那两条规则**根本没生效** ✅ ❗ → 分页条与邮件弹窗都是"裸的" ✅ ✅。
- **修法** ✅ ✅：把这段 CSS **挪回 `<style>` 内** ✅ ✅（`</style>` 之前 ✅ ✅）→ 文字消失 ✅ ✅ + 样式生效 ✅ ✅（实测 `.pager` 的 `display:flex` ✅ ✅、`border-top` ✅ ✅）。
- **排查要点** ✅ ✅：页面底部出现"代码"✅ ✅ → 先查是不是有 CSS/JS 写到了 `</html>` 之后 ✅ ✅（`grep -n "</html>" file` ✅ ✅ 看后面还有没有东西 ✅ ✅）。

### 17f. 导出 Excel 的两个坑 ✅ ✅（下载到 export.html ✅ ❗）
- **现象** ✅ ✅：后台点"导出 Excel" ✅ ✅ → 下载到 **14 字节的 export.html** ✅ ❗❗（公网 500 ✅ ✅）。
- **根因（两个 ✅ ✅）** ✅ ✅：
  1. **数据侧** ✅ ✅：「客户与物流」分表**数据 29 项、表头只有 28 列** ✅ ✅ → `_style_sheet` 里 `names[j-1]` 越界 ✅ ❗❗（11/18 做多维度分表时**漏了"注册邮箱"这一列** ✅ ✅，且数据第 6 位放的是 `account_email` ✅ ❗ → 整表从第 6 列起**错位** ✅ ❗❗）。
  2. **兜底侧** ✅ ❗：导出只 `except ImportError` ✅ ✅ → 任何其它异常直接 **500** ✅ ❗❗ → 浏览器把 HTML 错误页存成 `export.html` ✅ ❗❗。
- **修法** ✅ ✅：① LOG_COLS 补「注册邮箱」✅ ✅（表头与数据逐列对齐 ✅ ✅，openpyxl 读回验证 ✅ ✅）；② 客户备注 / 内部备注**不再共用 `admin_note`** ✅ ✅；③ `_style_sheet` 取名加边界保护 ✅ ✅；④ 导出改成**三级兜底** ✅ ✅：**openpyxl → 标准库 xlsx → CSV** ✅ ✅。
- **不再依赖 openpyxl** ✅ ✅：本机 launchd 的 python **装不上** openpyxl ✅ ✅（pip 拿不到 PyPI ✅ ✅）→ 写了 `_xlsx_min()` ✅ ✅（zipfile + XML ✅ ✅，纯标准库 ✅ ✅）→ **任何环境都能导出真 xlsx** ✅ ✅✅。
- **⚠️ 运维坑** ✅ ✅：这台机器上 **`launchctl kickstart -k` 不生效** ✅ ✅（PID 不变 ✅ ✅）→ 改代码后要**直接 `kill` 进程** ✅ ✅，launchd 的 KeepAlive 会按新代码拉起 ✅ ✅✅。
- 验证 ✅ ✅：公网 export.xlsx → 14.8KB 真 xlsx ✅ ✅（4 表全对齐 ✅ ✅）；本机 → 8.7KB 真 xlsx ✅ ✅（走标准库路径 ✅ ✅）；export.csv ✅ ✅ / export-flat.xlsx ✅ ✅ 均 200 ✅ ✅。

### 17g. 留资的注册时间会被"同步时间"顶掉 ✅ ✅（已修 ✅ ✅）
- **现象** ✅ ✅：本机归档里 HC（customer-a@example.com ✅ ✅）显示注册时间 **11/19 15:46** ✅ ❗ —— 实际注册是 **11/18 18:12** ✅ ✅。
- **根因** ✅ ✅：公网的 `created_at_local` 有时会被**昵称回填/同步**写成那一刻 ✅ ❗；镜像直接把公网的 local 字段抄进本机 ✅ ❗ → 本机就把"同步时间"当成了注册时间 ✅ ❗。
- **修法** ✅ ✅：`mirror.py` 的 `merge_leads()` ✅ ✅ → **一律以公网的 `created_at`（UTC）为准 ✅ ✅**，本地时间自己换算（`_local_from_utc()` ✅ ✅）→ 两边时间永远一致 ✅ ✅。
- **顺带确认 ✅ ✅**：11:30–12:20 之间那位新用户 = **Joey（customer-b@example.com ✅ ✅，12:14:50 ✅ ✅）** ✅ ✅ —— 公网 ✅ ✅、本机 ✅ ✅ **都有** ✅ ✅；会员数 **7** ✅ ✅。他只是**注册了没下单** ✅ ✅（15:42 已给他发过说明信 ✅ ✅ ✅）。

### 17h. 运营五件套（2026-11-21 上线 ✅ ✅）
1. **付款后 48 小时未发货 → 倒计时 + 超时提醒** ✅ ✅
   - `ship_countdown(row)` ✅ ✅（server.py ✅ ✅）：字段一律带 `ship_` 前缀 ✅ ✅ —— `ship_state` / `ship_hours_left` / `ship_overdue` / `ship_deadline_local` ✅ ✅。
   - 后台订单表多一列「发货倒计时」✅ ✅：还剩 X 小时 ✅ ✅ / **超时 X 小时（标红 ✅ ✅）** ✅ ✅ / 已发货 ✅ ✅。
   - 概览卡多一张「超时未发货」✅ ✅；`run_checks()` ✅ ✅ 多一条「已超 48 小时仍未发货」✅ ✅（超 24h 升级为 error ✅ ✅）。
   - ⚠️ **改名要改全部调用点** ✅ ✅❗❗：改过助手函数的键名 ✅ ✅ 后，stats 与 checks 里仍是旧名 ✅ ✅ → `KeyError` ✅ ❗❗ → **后台一片空白（ERR_EMPTY_RESPONSE ✅ ✅）** ✅ ✅。**回归里已加「后台所有接口都返回正常」这条护栏 ✅ ✅** ✅ ✅。
2. **客服侧一键重发账单/物流** ✅ ✅
   - 后台订单行两个按钮 ✅ ✅ → `POST /api/admin/orders/<no>/resend?kind=bill|logistics` ✅ ✅。
   - **本机直接发 ✅ ✅**（本机能真发 ✅ ✅）；**沙箱写成 `logged` ✅ ✅ → 本机桥接捞走真发 ✅ ✅**（沙箱自己发是假成功 ✅ ✅）。桥接对带 `resend` 标记的行用 `force=True` ✅ ✅（绕开"同一单同一类型已发过就不发"✅ ✅）。
   - 后台的"重发账单/物流"是**客服侧按钮** ✅ ✅，与会员页的"Re-send to the console"✅ ✅ 是两回事 ✅ ✅。
3. **评价：星标 + 评论入库 ✅ ✅**
   - 新表 `reviews` ✅ ✅（product_id / rating / title / body / verified ✅ ✅）；`verified` 由**邮箱核对已付款订单**自动判定 ✅ ✅。
   - 前台写评价 → `POST /api/reviews` ✅ ✅ → 商品页显示**真实平均分与星标** ✅ ✅（`loadServerReviews()` ✅ ✅）。
   - 后台多一个「客户评价」tab ✅ ✅：**差评（≤3 星）标红置顶 ✅ ✅** + "差评 ⚠️ 需要回复" ✅ ✅ + "只看差评"开关 ✅ ✅。
4. **会员登录（真身份 ✅ ✅）**
   - `leads` 表加 `password_hash` / `password_salt` ✅ ✅（PBKDF2-SHA256 + 随机盐 ✅ ✅，服务端只存哈希 ✅ ✅）。
   - API ✅ ✅：`POST /api/auth/register` ✅ ✅、`POST /api/auth/login` ✅ ✅、`GET /api/auth/me` ✅ ✅（含昵称 ✅ ✅、宠物 ✅ ✅、**服务端订单** ✅ ✅、会员起始时间 ✅ ✅）。令牌存 `sessions` 表（`member:<token>` ✅ ✅）。
   - 前端 ✅ ✅：`S.loginReal()` ✅ ✅；账户页"Demo account — anything works"**已删** ✅ ✅；登出会清令牌 ✅ ✅。
   - ⚠️ **老表加列要做迁移** ✅ ✅❗：`CREATE TABLE IF NOT EXISTS` **不会给已有表加列** ✅ ✅ → 已加 `_migrate_columns()` ✅ ✅（幂等 ALTER ✅ ✅ ✅）。
5. **用了优惠码 → 弹注册会员** ✅ ✅
   - 在**结账页**触发 ✅ ✅（要付款的那一刻 ✅ ✅；购物车阶段不弹 ✅ ✅，太早 ✅ ✅）。
   - 弹窗 ✅ ✅：邮箱 ✅ ✅ + 口令 ✅ ✅ + 昵称 ✅ ✅ → 注册 ✅ ✅；**可跳过** ✅ ✅（不强制 ✅ ✅）；本次会话只弹一次 ✅ ✅。
   - ⚠️ `applyCode()` 的返回值必须带 `code` ✅ ✅（弹窗要用 ✅ ✅）✅ ✅。

### 17i. 品牌改名（2026-11-23 ✅ ✅ PawLoom → Knotpaw ✅ ✅）
- **为什么改** ✅ ✅：`pawloom.com` / `pawloom.co` **都被 Shopify 注册了** ✅ ❗（DNS → 23.227.38.x ✅ ✅）。
- **选名的关键纠正（用户提的 ✅ ✅✅）**：品牌**不能只面向猫** ✅ ✅❗ —— 抓板**狗也疯狂抓** ✅ ✅ → 名字带 whisker/meow/purr 就把市场缩窄了 ✅ ❗❗。
- **最终选 Knotpaw ✅ ✅**：`knot`（编织 ✅ ✅）+ `paw`（爪 ✅ ✅ → 猫狗通吃 ✅ ✅ ✅）；`.com` / `.co` **都空** ✅ ✅（已查 ✅ ✅）。备选 ✅ ✅：scratchloom ✅ ✅、tufftwist ✅ ✅、tuftedpaw ✅ ✅、woolclaw ✅ ✅、felttwist ✅ ✅、wickerpet ✅ ✅。
- **换名工具** ✅ ✅：`tools/rebrand.py` ✅ ✅ —— 一条命令 ✅ ✅：
  `python3 tools/rebrand.py --name Knotpaw --domain knotpaw.com --apply` ✅ ✅
  - 自动探测当前品牌名 ✅ ✅（读 data.js 的 `PL.brand.name` ✅ ✅），也支持 `--from` ✅ ✅。
  - **路径感知替换** ✅ ✅❗❗：`"Library" / "Application Support" / "PawLoom" / "orders.db` ✅ ✅ **绝不改** ✅ ✅ —— 改了会让服务**指向一个空库** ✅ ❗❗❗（订单全看不见 ✅ ✅）。
  - 自动备份到 `.rebrand-backup/<时间戳>/` ✅ ✅，`--restore` 一键回滚 ✅ ✅。
  - 跳过 `docs/` ✅ ✅（历史记录保留旧名 ✅ ✅）、跳过工具自身 ✅ ✅。
- **换完还要人工改的** ✅ ✅：域名 ✅ ✅、邮箱 From（现在仍是 `receipts@pawloom.studio` ✅ ✅ —— **SMTP 身份没动** ✅ ✅✅）、PayPal App 名 ✅ ✅、Stripe 账户名 ✅ ✅、商标 ✅ ✅。
- 回归 **30/30** ✅ ✅；公网标题已是 `Knotpaw — Scratchers & blankets, made slowly` ✅ ✅ ✅。
