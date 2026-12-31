# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-31 · 设计契约已定：酒红 #6B1226 场 + 近黑 #17100F 屏幕工作台 + 金色 #FFC53D 强调；字面 Sora / Albert Sans / JetBrains Mono；母题「重叠窗」（两条白色时间条 + 一条金色竖带）；唯一工具 tool_specs id = merge-dual-subtitles（输入 original、translation、video、offset、format、order、previewS — why: 后续搭建阶段必须沿用同一套 token、字面与 tool_specs id，否则契约与实装会对不上；云端翻译与批量属于付费档，不在本版工具里。 (from run_ad8fedd8-48c)

## Open issues
- 2026-12-31 · Source defect (not fixed in the read-only live audit): backend/pay.mjs handleCheckout applies the intro offer with discounts:[{coupon: ds-pro-intro-<mode>}] and creates that coupon without any first-time-buyer restrictio — why: Rules: intro offer must be first-time customers only; live audit found coupon valid amount_off 700 usd duration once with 0 promotion codes, and backend/pay.mjs lines 92-125 pass the coupon directly to checkout/sessions. (from run_0adbf547-c98)
- 2026-12-31 · 设计阶段的首页首屏图未出：render_draft 报 owner_browser_unavailable（本工作区浏览器不可用），草稿已写出但无渲染图，后续搭建阶段不要把它当作已核对的画面，也不要为此重试 browse/render_draft。 — why: 本轮 render_draft 明确返回 owner_browser_unavailable，属于平台侧阻塞而非契约缺陷；契约已通过 check_design。 (from run_ad8fedd8-48c)

## Lessons
- 2026-12-31 · The homepage names the primary keyword about once per hundred visible words (1–3%), spread across natural sentences and never twice in one sentence. — why: QA sent it back on / (from copy agent)
