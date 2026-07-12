# 权威金融数据源接入指南

> 目标：把「汇率 / 债券 / 黄金 / 股市 / 大宗商品 / 宏观 GDP·CPI·PPI」等核心金融标的的**真实、权威、实时**数据接进 `global-financial-flows.html` 看板。
> 本文档整理三家数据源的真实入口、鉴权方式与免费申请步骤，并说明本项目当前的接入状态。

---

## 一、总览（先看清门槛）

| 数据源 | 覆盖标的 | 接口/协议 | 鉴权 | 费用 | 能否直接塞进静态 HTML |
|---|---|---|---|---|---|
| **国家统计局** `data.stats.gov.cn` | GDP / CPI / PPI 等宏观 | REST `easyquery.htm`（公开） | 无需密钥 | 免费 | ❌ 前端有 CORS + 反爬 WAF，需本地代理中转 |
| **金十数据 MCP** `mcp.jin10.com` | 黄金(XAUUSD)/外汇/期货/原油/股市/快讯/日历 | **MCP 协议** | MCP Token（登录申请） | 有免费档 | ❌ MCP 需 Client/后端中转，不是前端能直连的 REST |
| **金十开放平台** `open.jin10.com` | 行情/快讯/日历/参考 | REST（SDK: Py/Go/Java/Node） | API key（账户 key） | 行情/快讯多需**联系客服购买** | ❌ 需 key + 后端中转（key 放前端会泄露） |
| **新华财经 EDB** `edb.shinnytech.com` | 宏观/行业经济指标库 | REST（JWT Bearer） | 专业版 Token | **付费商业库** | ❌ 需购买 + JWT + 后端中转 |

**结论**：你这个看板是单文件静态 HTML，纯前端直接实时拉这几家都有硬性天花板——跨域(CORS)、反爬(WAF)、Token 安全。可行的现实路径只有两条：
1. **架轻量本地代理**做中转（本项目对 NBS 已规划 `nbs-proxy.js`；金十/新华等你给 Token 后我接同样的中转层）。
2. 暂时无法实时取数的标的，**内联最新官方/权威快照 + 标注来源与更新时间**，等凭证到位再换实时。

---

## 二、金十数据 MCP Token（推荐，覆盖黄金/外汇/期货/股市/快讯/日历）

> 这是离你「黄金/债券/股市/大宗商品实时行情」目标最近的一扇门。MCP 原生适配大模型 AI 调用。

### 免费申请步骤
1. **注册金十帐号**：访问 `https://www.jin10.com` → 右上角「注册」→ 填用户名/手机号/验证码/密码。
2. **进入 MCP 开放平台**：打开 `https://mcp.jin10.com/app` → 点首页「立即体验」。
3. **登录并激活**：用刚注册的帐号登录 → 页面出现「激活」按钮，点击 → 变成「管理 TOKEN」。
4. **复制 Token**：在「管理 TOKEN」里一键复制你的 MCP Token（形如 `sk-xxxx` 的 Bearer Token）。

### 接入配置（给 AI / 后端用，不是给 HTML 用）
```json
{
  "mcpServers": {
    "jin10": {
      "type": "http",
      "url": "https://mcp.jin10.com/mcp",
      "headers": { "Authorization": "Bearer 你的MCP_TOKEN" }
    }
  }
}
```

### 可用工具（接好后可拿到的数据）
- `get_quote` / `get_kline`：指定品种实时行情与涨跌幅（如黄金 `XAUUSD`、外汇、原油、国际期货），以及分钟级 K 线。
- `list_flash` / `search_flash`：7×24 财经快讯。
- `list_calendar`：宏观数据日历 / 事件日历（含预期值与星级）。

### ⚠️ 注意
MCP 是给 AI Agent / 后端用的协议，**不能直接 `fetch` 进静态 HTML**。正确姿势：用 WorkBuddy（或你自己的后端）作为 MCP Client 拉数 → 中转给看板。拿到 Token 后告诉我，我接好转发层。

---

## 三、金十开放平台 API key（REST 行情/快讯/日历）

> 入口 `https://open.jin10.com`，提供 Python / Go / Java / C++ / Node SDK。适合做后端定时拉取再中转给前端。

- **申请**：注册金十帐号 → 开放平台申请账户 key（代码里 `sk = '你的key'`）。
- **产品**：行情（商品/外汇/加密货币）、快讯（5 类）、日历（宏观/期货/港股/美股/A股）、参考（文章）。
- **费用**：上述产品「商业用途」标注「联系客服购买」，免费档覆盖有限。如需稳定接入黄金/股市，建议联系客服开通对应产品。

---

## 三·补充、金十开放数据 API（REST 快讯流，open-data-api.jin10.com）

> 用户 2026-07-12 提供，官方文档 `https://open.jin10.com/document?anchor=flash-10100-...` 已确认全部细节。

- **端点**：`https://open-data-api.jin10.com/data-api/flash?category=1`（GET，返回 JSON）
- **category 参数**：`1`=市场快讯(主站) / `2`=期货快讯 / `3`=美港快讯 / `4`=A股快讯 / `5`=商品外汇快讯（可逗号多值，如 `1,5`）
- **其它参数**（GET query）：`last_id`(翻页，返回小于此id) / `contain`(仅含关键词，逗号分隔) / `filter`(排除关键词) / `classify`(分类ID过滤) / `language`(传 `traditional` 转繁体)
- **返回结构**：`data[]` 每项含 `id` / `time`(北京时间) / `data.content`(可能含 HTML 标签) / `data.pic`(需保存到本地，勿直链分发) / `important`(1=重要) / `classify`(分类ID数组)
- **配套分类接口**：`https://open-data-api.jin10.com/data-api/flash/classify`（返回分类树，如 贵金属→黄金，用于 `classify` 过滤，可做成「只看黄金快讯」）
- **定位**：实时财经**快讯 / 新闻流**（文本 + 时间），**非行情报价数字**。适合做看板「实时财经快讯」板块。
- **鉴权要求**：✅ **已确认需 `secret-key` Header（金十开放平台账户 key，必须）**。因此**不能前端直连**（key 放前端会泄露），必须后端中转。
- **状态**：2026-07-12 沙箱双通道实测 502（疑为出口网络拦截该域名）；官方文档已确认需 `secret-key` 鉴权——裸 URL 即使网络通也**不能**直连。
- **本项目解法**：`jin10-flash-proxy.js` 本地中转，前端改调 `http://localhost:8788/jin10/flash?category=1`；key 存于 `JIN10_SECRET_KEY` 环境变量（绝不进前端代码 / 不入库）。代理已冒烟通过（路由、缺 key 提示、CORS 均正常）。

---

## 四、新华财经 EDB（宏观/行业经济指标库）

> 接口 `https://edb.shinnytech.com/data/`，JWT（`Authorization: Bearer <token>`）鉴权。

- **权限**：需**购买专业版**后，通过 token 服务换取 JWT 再调用 `index_table` / `index_data` 等业务接口。
- **费用**：付费商业库，**目前无公开免费档**（搜索未发现免费试用入口）。
- **购买**：前往 `https://www.shinnytech.com/` 用户中心购买专业版。
- **数据维度**：宏观/经济指标目录检索 + 按指标 ID / 时间区间拉取序列，适合研究、因子、BI 看板。

---

## 五、国家统计局（本项目已规划 NBS 代理）

- **入口**：`https://data.stats.gov.cn/easyquery.htm`（公开、免密钥）。
- **痛点**：① 前端跨域(CORS)被拦；② 有反爬 WAF（本项目从服务器实测返回 403）。
- **本项目解法**：`nbs-proxy.js` 本地 Node 中转，前端改为 `fetch('http://localhost:8787/nbs?zb=A010101&db=hgjd&range=LAST6')`，绕过 CORS/WAF；代理挂掉时看板自动回退内联快照。
- **常用指标码**（zb）：
  - `A010101` 国内生产总值_当季值（亿元）
  - `A010102` 国内生产总值_累计值
  - `A020101` 居民消费价格指数 CPI（上年同月=100）
  - `A030101` 工业生产者出厂价格指数 PPI（上年同月=100）
  - 时间码：`2024A`=2024Q1，`2024B`=Q2…；范围快捷值 `LAST6`/`LAST12`（最近 6/12 期）

---

## 六、本项目当前接入状态

| 标的 | 数据源 | 状态 |
|---|---|---|
| 汇率 | Frankfurter(ECB) | ✅ 已接，实时，CORS 友好 |
| 宏观 GDP/CPI/PPI | 国家统计局 | 🔧 `nbs-proxy.js` 已写，待接看板 |
| 黄金 / 债券 / 股市 / 大宗商品 | 金十 MCP / 开放平台 | ⏳ 待你提供 Token，再接后端中转 |
| 同上（过渡） | 权威快照 | 先内联最新官方数据 + 标注时间，待实时补位 |

**下一步**：你拿到金十 MCP Token（或开放平台 key）后告诉我，我把它接成和 NBS 代理同构的中转层，看板即可实时显示黄金/债券/股市/大宗。
