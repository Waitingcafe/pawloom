# PawLoom 订单数据集合（后端）

给独立站加的后端：**静态站点照旧，但每一笔用户下的订单都会落到本地数据库**，
可随时导出成《独立站订单信息汇总表》同样的 Excel。

```
pawloom/
├── server.py                # 后端：静态服务 + 订单 API + SQLite + Excel 导出
├── start-server.sh          # 启动脚本
├── assets/js/api.js         # 前端上报通道（下单后自动提交）
├── assets/js/store.js       # placeOrder 里接上上报
├── assets/js/pages.js       # 结账补字段 + 订单追踪改查后台
├── private/admin.html       # 管理台（令牌保护，不进静态目录）
└── data/
    ├── orders.db            # SQLite 订单库
    └── admin-token.txt      # 管理令牌（首次启动自动生成，权限 600）
```

## 启动

```bash
python3 server.py      # 或 bash start-server.sh
```

默认监听 `0.0.0.0:8931`，同时提供站点页面与 API。
已配置开机自启：`~/Library/LaunchAgents/ai.pawloom.orders.plist`
（若未生效，在终端执行一次 `launchctl bootstrap gui/501 ~/Library/LaunchAgents/ai.pawloom.orders.plist`）。

## 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/ping` | 后端探活（前端据此判断要不要上报） |
| POST | `/api/orders` | 下单写入，按订单号幂等去重；同 IP 每分钟限 20 笔 |
| GET | `/api/orders/<order_no>?email=…` | 单笔查询，**邮箱必须匹配**才返回（防越权查单） |
| GET | `/api/admin/orders?token=…` | 订单列表（管理令牌） |
| GET | `/api/admin/stats?token=…` | 概览统计 |
| GET | `/api/admin/export.xlsx?token=…` | 导出 Excel（多维度分表：财务信息 / 客户与物流 / 发货商信息 / 字段说明） |
| GET | `/api/admin/export-flat.xlsx?token=…` | 导出旧版单表（产品级明细，列序沿用原汇总表） |
| GET | `/api/admin/export.csv?token=…` | 导出 CSV |
| POST | `/api/admin/orders/<order_no>` | 改状态 / 运单 / 成本 / 内部备注（写事件留痕） |
| GET | `/admin?token=…` | 管理台页面（无令牌一律 404） |

管理台地址：`http://localhost:8931/admin?token=<data/admin-token.txt 里的令牌>`

## 表结构

### orders（订单主表，一单一行）

| 分组 | 字段 | 用途 |
|---|---|---|
| 标识 | `order_no` 订单号（唯一）、`created_at` UTC 下单时间、`created_at_local` 本地时间、`source` 来源(web/paypal/api) | 对客唯一编号 + 财务对账时区 |
| 客户 | `customer_name` `customer_email` `customer_phone` `company_name` `vat_number` | **补**：电话（物流联系/纠纷核查）、公司名与税号（B2B 与欧盟反向征税） |
| 收货 | `address_line1/2` `city` `state_region` `postcode` `country` `country_code` | 完整收货信息（原有表单只收了城市/州/邮编/国家） |
| 合规 | `marketing_opt_in` `terms_version` `privacy_consent_at` | 营销同意、条款版本（GDPR 举证） |
| 金额 | `currency` `subtotal` `discount_rate` `discount_code` `discount_amount` `discount_expires_at` `shipping_fee` `tax_rate` `tax_amount` `customization_fee` `total_amount` | 与汇总表同义，另补**折扣率/折扣码/折扣期限/税率/税费** |
| 物流 | `shipping_method` `shipping_carrier` `tracking_no` `shipped_at` `delivered_at` `logistics_status` `eta` | **补**：承运商、运单号、发货/签收时间、物流状态 |
| 支付 | `payment_method` `payment_status` `payment_reference` `paid_at` | **补**：付款状态、支付流水、支付时间（区分"方式"与"是否付清"） |
| 财务 | `cost_amount` `payment_fee` `refund_amount` `refund_status` `refund_reason` `net_payout` `settlement_status` | **补**：成本/手续费/退款/实收/结算状态——毛利与对账所需 |
| 运营 | `order_status` `admin_note` `follow_up_status` `risk_flag` `is_new_customer` | **补**：内部备注与客户备注分离、跟进状态、风控标记、新老客 |
| 渠道 | `source_channel` `utm_source/medium/campaign` `referrer` `landing_page` `locale` `device_type` `user_agent` `ip_address` | **补**：投放效果归因与设备分布 |
| 审计 | `raw_json` | 下单原始快照，纠纷与审计用 |

### order_items（商品明细，一单多行）

沿用汇总表的"产品级"粒度：`product_name`（玩具名称）、`spec_size`/`spec_color`（规格/颜色）、
`quantity`（数量）、`unit_price`（售价）、`item_subtotal`（金额＝数量×售价）、
另补 `sku`、`item_discount`（行折扣）、`customization_fee`（定制费）、`item_total`（行实付）、
`cost_unit_price`（行成本）、`is_custom` + `custom_config`（定制配置：尺寸/织法/图案/刺绣/上传稿）。

### order_events（事件流水）

`created` / `status_changed` / `note` / `refund`，记录 from→to、操作人、时间，用于对账与纠纷追溯。

## 导出模板

多 Sheet 导出的结构与桌面上的模板文件一致：
`~/Desktop/独立站订单信息汇总表_多维度分表.xlsx`（财务信息 / 客户与物流 / 发货商信息 / 字段说明）。

## 与《独立站订单信息汇总表》的对应

导出仍是**产品级明细**（一行一个商品，订单级字段重复），沿用原表列序：
序号 / 玩具名称 / 规格·颜色 / 数量 / 售价 / 金额 / 折扣 / 折扣期限 / 邮费 / 定制费 /
下单人姓名 / 下单人邮箱 / 付款方式 / 备注，并在其后补上：
订单号 / 下单时间 / SKU / 折扣码 / 税费 / 应付总额 / 付款状态 / 订单状态 / 物流方式 /
承运商 / 运单号 / 物流状态 / 电话 / 收货地址 / 国家 / 内部备注 / 来源渠道 / 成本 / 毛利 / 实收。

> 注意：原表 `金额` 列的语义是**小计**（数量×售价，折扣未计入），
> 导出保留这个语义，`应付总额` 另起一列，避免对账时重复扣减。

## 还可以补、目前没有自动采集的

这些字段已在表里留位，但站点目前拿不到，需要你决定是否采集：

| 字段 | 现状 | 建议 |
|---|---|---|
| `customer_phone` | 已采集（结账页"Phone (optional)"），之前表单收了但没入库 | 保持 |
| `company_name` / `vat_number` | 已新增为选填字段 | B2B/欧盟客户建议改为按国家条件显示 |
| `cost_amount` / `payment_fee` / `net_payout` | 只有管理台手填 | 可接真实支付后由 webhook 自动回写 |
| `shipping_carrier` / `tracking_no` | 只有管理台手填 | 发货后由物流 webhook 自动回写 |
| `discount_expires_at` | 站点折扣码目前没有有效期配置 | 在 `data.js` 的 `PL.discounts` 里加 `expires` 字段即可自动带出 |
| `is_new_customer` | 未采集 | 后端可按邮箱历史订单数自动判定 |
| 真实支付 | 卡号字段仅前端收集（demo），PayPal 为 sandbox | 接正式 PayPal/Stripe 后写 `payment_status` 与 `payment_reference` |
| 邮件通知 | 无 | 可加 SMTP：新订单提醒 + 订单追踪链接 |

---

## 管理窗口（给管理人员）

地址：`http://localhost:8931/admin?token=<令牌>`

### 两种令牌

| 令牌 | 文件 | 权限 | 用途 |
|---|---|---|---|
| 主令牌 | `data/admin-token.txt` | 读 + 改 + 删 | 店主 / 运营负责人 |
| 只读令牌 | `data/view-token.txt` | 读 + 导出（不能改、不能删） | 分发给财务、物流、仓库等需要看数/导数的同事 |

只读令牌下界面会自动隐藏编辑控件并提示"只读模式"，误操作改不动数据。

### 实时更新

客户在结账页点击提交 → 订单**立即**写入 SQLite → 服务端版本号自增 → 通过
**SSE（Server-Sent Events）** 推送 → 管理窗口在 2 秒内自动刷新并弹出"有新订单"提示，
不需要任何人手动点刷新。SSE 断线时自动降级为 8 秒轮询，界面右上角会显示当前连接状态
（实时已连接 / 实时已断开，改为轮询）。

### 采集时机

订单在下单**点击提交的那一刻**入库，不是等付款成功——所以财务看到的订单量与站点
实际下单量一致，付款状态作为字段单独跟踪（`付款状态`）。

### 不丢单

若提交瞬间后端不可达，订单会先存入浏览器本地队列（`pl_pending_orders`），
下次打开页面自动补传，页面上的提示不会中断用户的下单流程。

### 窗口能做什么

- 统计卡：订单数 / 营收 / 运费 / 税费 / 折扣让利 / 定制费 / 件数 / 在产订单
- 筛选：订单状态、关键词（订单号/邮箱/姓名/电话）、下单日期区间
- 点订单号 → 右侧抽屉展开：客户与收货、金额构成、商品明细、支付与物流、处理流水
- 行内处理：改订单状态、物流状态、填运单号、填商品成本（毛利自动算）
- 删除误单/测试单（主令牌，确认后不可恢复）
- 导出：① 三视角分表 Excel（财务信息/客户与物流/发货商信息/字段说明）
  ② 单表产品级明细 Excel（列序沿用原《独立站订单信息汇总表》）
  ③ CSV（便于导入其他系统）

---

## 公网部署（生产环境）

| 用途 | 链接 |
|---|---|
| 独立站（客户访问） | `https://pawloom.example.com/?sharecode=$SHARECODE` |
| 站点内管理入口（页脚 Studio → Staff） | `https://pawloom.example.com/admin.html?sharecode=$SHARECODE` |
| 管理台（主令牌，可改可删） | `https://pawloom.example.com/admin?token=<主令牌>&sharecode=$SHARECODE` |
| 管理台（只读令牌，可看可导） | `https://pawloom.example.com/admin?token=<只读令牌>&sharecode=$SHARECODE` |

**必须带 `sharecode`**：托管层对首次访问下发 HttpOnly Cookie（`__wb_rsc`），之后的同源请求（页面、下单、API、导出）都靠它放行。
访客从 `?sharecode=` 链接进入后正常浏览与结账即可，不必知道任何其他参数。

**两个实例的分工**：

| 实例 | 地址 | 数据库 | 用途 |
|---|---|---|---|
| 公网（生产） | `pawloom.example.com` | 沙箱内 `data/orders.db` | 客户真实下单，**唯一生产库** |
| 本机（开发） | `localhost:8931` | `~/pawloom/data/orders.db` | 改代码自测；与生产库**互相独立**，不要把本机数据当经营数据 |

**沙箱持久性提醒**：沙箱重建（每次重新发布可能重建）会让订单历史消失。
两个保险：① 每次发布前在管理台导出一份 Excel 存档；② 定期把管理台导出留档。
需要真正的长期留存，可把本机实例作为归档镜像（定时从公网拉取合并），随时可以做。

**重新发布**：在 WorkBuddy 里对同一目录再次发布（复用同一 appId，域名不变）。
发布前请先在管理台导出一份数据。

---

## 归档镜像（本机 ← 公网）

`mirror.py`：定期把公网订单拉回本机库，沙箱重建也不怕丢历史。

```bash
python3 mirror.py              # 手动同步一次
python3 mirror.py --loop      # 常驻循环（默认 30 分钟）
```

**已内置进后端**：`server.py` 启动时会起一个守护线程（`pawloom-mirror`），
本机服务一跑就自动同步，**不需要额外再开一个进程**。间隔见 `data/mirror.json`
的 `interval_minutes`（默认 30）。

### 配置（data/mirror.json）

```json
{"base": "https://pawloom.example.com", "sharecode": "$SHARECODE",
 "interval_minutes": 30, "enabled": true}
```

令牌直接复用本机的 `data/admin-token.txt`（与公网同一套，无需另存）。

### 合并规则

| 情况 | 行为 |
|---|---|
| 公网有新订单 | 完整写入本机库（含明细与事件流水） |
| 本机已有该订单 | **只补空字段**（运单号、成本、付款状态等），**绝不覆盖本机的人工修改** |
| 重复同步 | 幂等，不产生重复行 |

日志：`data/mirror.log`（每次同步一行：公网笔数 / 新增 / 补齐 / 未变）。

### 两个库的定位

| 库 | 路径 | 定位 |
|---|---|---|
| 公网（生产） | 沙箱内 `data/orders.db` | 客户实时下单、实时看板、对外导出 |
| 本机（归档） | `~/pawloom/data/orders.db` | 不会被沙箱重建带走的存档；可离线分析 |

需要合并成一份总表时：以公网为准（它有最新状态），本机存档用于兜底与本地分析。

---

## 发布前后必做（重要）

**每次发布前先跑一次镜像同步**，把公网已收集的订单拉到本机存档：

```bash
python3 mirror.py
```

原因：实测确认**每次发布都会重建沙箱文件系统**（`/api/ping` 的 `instance_first_seen` 每次都变），
沙箱里的 `data/orders.db` 会随之清空。本机存档 `~/Library/Application Support/PawLoom/orders.db`
是唯一持久副本（已移出项目目录，避免发布时被上传覆盖）。
镜像间隔已调到 **5 分钟**，把"发布前没来得及同步"的窗口压到最小。

数据库路径解析顺序：`PL_DB_PATH` → 项目 `data/orders.db`（沙箱用）→ `~/.local/share/PawLoom/orders.db`。
本机由 launchd 启动，需要把 `PL_DB_PATH` 指到项目目录之外。
