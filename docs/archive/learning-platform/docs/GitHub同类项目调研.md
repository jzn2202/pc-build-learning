# 装机配置学习 · GitHub 同类项目调研

调研日期 2026-12-18（北京时间） · 对照[项目功能总览](项目功能总览.md)与[开发需求文档](开发需求文档.md) 1.1 版

**最值得先读的两个中文项目是[装机工作台](https://github.com/17timg-bit/pc-build-workbench)和[装机助手](https://github.com/ha908398832-design/diy-pc-builder)。** 前者展示了从预算和用途得到可编辑方案的过程，后者展示了怎样组织同芯片的多个型号、检查兼容性并解释错误。结合教学项目的练习设计，可以让学习者先作选择，再查证、改错并解释取舍。

本次通过 GitHub 仓库搜索、GitHub API 和网页检索，使用“装机 兼容性”“电脑装机 配置”“PC builder compatibility”“PC building educational”“PC building quiz”“PC part dataset”等关键词。检查了候选仓库的源码、数据样本、测试文件或许可说明。以下选取九个各有用途的仓库。源码链接固定到查看时的提交。表中日期为默认分支最近提交日期（UTC），不代表资料核实日期。未运行第三方程序或测试，未向本项目导入代码、数据和素材。下文保留调研时的建议。已在 1.2 版采纳的内容及对应验收项见[开发需求文档](开发需求文档.md)开篇的设计决策表。可旋转整机外观预览列入后续备选。

## 一、先看哪些仓库

| 仓库与最近提交 | 对应模块 | 可借鉴之处 | 需要保留的边界 |
| --- | --- | --- | --- |
| [17timg-bit/pc-build-workbench](https://github.com/17timg-bit/pc-build-workbench) · 2026-12-08 | 场景专题、硬件百科、工作台 | [按预算生成候选](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/site/js/recommend.js)、[区分精确报价和估价](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/tests/prices.test.js)、[检查核显输出](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/site/js/domain.js) | 自定义评分和样本价格不能代替场景实测与有效报价。[目录授权](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/CATALOG-LICENSE.md)单独说明，未见站点代码通用许可 |
| [ha908398832-design/diy-pc-builder](https://github.com/ha908398832-design/diy-pc-builder) · 2026-10-14 | 硬件百科、工作台、数据管理 | [芯片分组](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/src/core/grouping.js)、[候选代入检查](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/src/core/rules.js)、[兼容测试](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/tests/compat.test.mjs)、[分类导入模板](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/csv-templates/README.md) | [MIT 适用于代码和文档](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/LICENSE)。数据另见 [第三方来源声明](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/NOTICE.md)，有估算字段 |
| [vabxsen/Nexrig](https://github.com/vabxsen/Nexrig) · 2026-07-12 | 工作台、候选筛选 | [按当前品类过滤](https://github.com/vabxsen/Nexrig/blob/85d4cd92848b4fae710c99e0a1a0b1fe75a9899c/src/engine/filter.ts)、[单列不完整资料](https://github.com/vabxsen/Nexrig/blob/85d4cd92848b4fae710c99e0a1a0b1fe75a9899c/src/engine/rules/incompleteData.ts)、[规则测试](https://github.com/vabxsen/Nexrig/blob/85d4cd92848b4fae710c99e0a1a0b1fe75a9899c/src/engine/engine.test.ts) | [MIT](https://github.com/vabxsen/Nexrig/blob/85d4cd92848b4fae710c99e0a1a0b1fe75a9899c/LICENSE)。借用筛选思路，保留自己的五类诊断状态与证据要求 |
| [georgederick/pc-builder](https://github.com/georgederick/pc-builder) · 2026-11-15 | 预设方案、功耗工具、报告 | [遍历预设整机做检查](https://github.com/georgederick/pc-builder/blob/15b712f0a927e7d376014de2600c67618550367f/scripts/verify.ts)、[打印视图](https://github.com/georgederick/pc-builder/blob/15b712f0a927e7d376014de2600c67618550367f/src/pages/PrintView.tsx)、[分项功耗](https://github.com/georgederick/pc-builder/blob/15b712f0a927e7d376014de2600c67618550367f/src/lib/power.ts) | [MIT](https://github.com/georgederick/pc-builder/blob/15b712f0a927e7d376014de2600c67618550367f/LICENSE)。固定功耗系数是该项目的估算假设，不能直接作为本项目的产品证据 |
| [Darshil-Shelat/Virtual-Lab-PC-Assembly](https://github.com/Darshil-Shelat/Virtual-Lab-PC-Assembly) · 2026-05-17 | 系统课程、实战、测验 | [装配顺序、位置反馈、答题和进度](https://github.com/Darshil-Shelat/Virtual-Lab-PC-Assembly/blob/dd30b6decf5213e5e9dfb9fc8c14c188ca01cd4f/src/App.tsx) | 未见明确仓库许可。可借鉴教学顺序和错误分类，素材和题目自行创作 |
| [solcat1007/pc-build-expert](https://github.com/solcat1007/pc-build-expert) · 2026-12-14 | 故障练习、诊断解释 | 将[知识库](https://github.com/solcat1007/pc-build-expert/blob/dc44ae357469cc43237fcd2739a0e7f7a954f8d1/kb.json)与[推理过程](https://github.com/solcat1007/pc-build-expert/blob/dc44ae357469cc43237fcd2739a0e7f7a954f8d1/engine.js)分开，展示判断依据 | [作者说明](https://github.com/solcat1007/pc-build-expert/blob/dc44ae357469cc43237fcd2739a0e7f7a954f8d1/README.md)案例由规则派生。未见明确仓库许可。案例量和置信度不能当作真实故障统计 |
| [ZyangCHN/NeoBuild](https://github.com/ZyangCHN/NeoBuild) · 2026-04-25 | 配置管理、导入 | [复制方案和汇总费用](https://github.com/ZyangCHN/NeoBuild/blob/de72f58b0704a94263a2c9f186caaef1fa9f21c7/src/lib/store.ts)、[确认导入前先预览](https://github.com/ZyangCHN/NeoBuild/blob/de72f58b0704a94263a2c9f186caaef1fa9f21c7/src/components/build/ImportDialog.tsx) | 未见明确仓库许可。此处导入对象是分享链接，不能代替 R11 的离线中文配置文本解析 |
| [buildcores/buildcores-open-db](https://github.com/buildcores/buildcores-open-db) · 2026-12-17 | 硬件百科、资料维护 | [稳定记录 ID、厂商料号和渠道标识](https://github.com/buildcores/buildcores-open-db/blob/7c3957f65455f6b6cbdaff3e1d40814add60c616/docs/DATA_MODEL.md)、[分类数据校验与维护流程](https://github.com/buildcores/buildcores-open-db/blob/7c3957f65455f6b6cbdaff3e1d40814add60c616/README.md) | [当前许可说明](https://github.com/buildcores/buildcores-open-db/blob/7c3957f65455f6b6cbdaff3e1d40814add60c616/NOTICE.md)列明 OpenDB 数据适用 CC BY-NC-SA 4.0，第三方图片、手册等单独处理。不能提供本地实时行情 |
| [iBlessi/pc-builder-parts](https://github.com/iBlessi/pc-builder-parts) · 2026-10-01 | 数据包、证据修订 | [版本元数据与纠错记录](https://github.com/iBlessi/pc-builder-parts/blob/bf3a2c62b9fd1354c6e4425d35ad0d327d9f6304/pc-builder-parts.json)，保留内存标称档案更正和价格移除理由 | [CC BY 4.0](https://github.com/iBlessi/pc-builder-parts/blob/bf3a2c62b9fd1354c6e4425d35ad0d327d9f6304/LICENSE)。适合学习数据变更记录，不能当作中国大陆报价库 |

## 二、最有价值的设计细节

### 1. 推荐方案时，解释为什么预算不够

[装机工作台的推荐函数](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/site/js/recommend.js#L33-L89)先按用途生成候选，再做兼容检查、核算成本并筛选预算内组合。没有预算内候选时，单独返回搜索范围内成本最低的候选。[配套测试](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/tests/domain.test.js)覆盖预算、外设和核显等情形。

**用于 R09、R10**　把“满足要求的方案”“仍缺资料的方案”“预算外参考”分开。若用户锁定旧显卡、预算还包含显示器，缺口要列明显示器费用和哪些配件必须连带更换。参考方案不能自行改动已锁定配件。保留用户手动修改和重新检查的机会。

### 2. 让学生能选错，又能知道这一件带来了什么问题

[装机助手](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/src/core/rules.js)会把候选代入当前配置，筛出与该类别相关的结果。[NexRig](https://github.com/vabxsen/Nexrig/blob/85d4cd92848b4fae710c99e0a1a0b1fe75a9899c/src/engine/filter.ts)也把候选相关冲突和原先就存在的无关冲突分开。

**用于 R04、R10、R13**　候选列表回答“换这件会怎样”，整机报告回答“现在还剩哪些问题”。例如内存代际已经冲突，选机箱时仍应能比较显卡净空。更换机箱后，原有内存问题保留在整机报告中。学习者可以故意选错，再回到课程查原因。两处复用同一套规则。

### 3. 型号数量与可用于判断的字段要分别统计

对装机助手提交 `45f0e29` 下的八个分类 JSON 分别统计数组长度，合计 **716 条**。检查每条记录的 `estimated` 数组，得到下表。

| 文件 | 记录数 | 明确标为估算的字段 | 涉及记录数 | 对应风险 |
| --- | ---: | --- | ---: | --- |
| [显卡](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/data/gpu.json) | 261 | thicknessSlots | 191 | D06、D07 不能仅据此认定相邻槽位不受遮挡 |
| [主板](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/data/motherboard.json) | 130 | m2Slots | 49 | D05 不能仅据此认定第二块 M.2 盘一定可用 |

统计的是仓库中的自标记，未被标记的字段也没有在本次调研中逐一验证。[该项目的 BIOS 参考表](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/src/core/rules-data.js#L34-L50)主要按芯片组和处理器代际提示风险。我们的 D01 应继续要求具体主板修订版、支持表和当前固件信息。对于只给出显卡芯片名的报价，可先展示板卡候选和长度范围，确认成品型号前保留待查项。

### 4. 行情和规格分开，估价不能覆盖缺价

[价格测试](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/tests/prices.test.js#L37-L61)区分了相同厂商料号、相近型号、手工零价和缺价。[目录清单](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/site/data/catalog-meta.json)记录引用的 OpenDB 版本，[说明文件](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/CATALOG-LICENSE.md)单独说明本机整理的人民币报价。两个仓库有上下游关系，同一条规格不能据此算成两份独立证据。

**用于 R07、R08、R14**　优先将外部数据用于发现型号和定位厂商页面。正式库按字段核实，记录来源版本、原值、估算或实测、适用条件和核实日。相似型号只能提供查价线索，组合优惠还需核对成员、数量、时间和资格。更新时保留原报告，按需复评。

### 5. 用真实的装机决定串起学习和练习

[Virtual Lab 的交互实现](https://github.com/Darshil-Shelat/Virtual-Lab-PC-Assembly/blob/dd30b6decf5213e5e9dfb9fc8c14c188ca01cd4f/src/App.tsx#L410-L480)记录步骤、已安装部件、尝试和错误次数，对顺序和位置问题分别反馈。[故障规则样例](https://github.com/solcat1007/pc-build-expert/blob/dc44ae357469cc43237fcd2739a0e7f7a954f8d1/kb.json)可用于研究“现象、条件、结论、解释”的组织方式。

**用于 R03～R06、R13**　先做一节“第二块硬盘装在哪里”。给出教学主板布局和一条端口互斥说明，让学习者预测结果、选槽位、查看冲突、定位手册依据、调整布局，再换一份配置复练。课程与工作台共享同一份练习草稿，记录误判原因。首版用已有的交互图解就能完成这项训练。

## 三、后续开发时的使用顺序

| 现有阶段 | 建议先验证什么 | 可观察的结果 |
| --- | --- | --- |
| 阶段 2 首次完整学习与装机 | 看 Virtual Lab 的错误反馈，设计一节能查证和改错的课 | 从题目返回课程后，原草稿、选件位置和错误记录仍在 |
| 阶段 3 数据与诊断基础 | 看 OpenDB 的标识体系、装机助手的型号归并和候选检查、装机工作台的报价测试 | 同芯片不同成品可以分开核价，估算字段不会被计为已核实 |
| 阶段 4 正式内容建设 | 参考 georgederick 的示范方案检查，在资料、规则或题库更新时重跑案例 | 正常方案与故意设置的冲突均符合预期，历史报告保持原样 |
| 阶段 5 工作台与工具 | 对照 NexRig 的候选检查和装机工作台的预算分支 | 换件前可预览影响，换件后重检全案，超预算明确提示差额 |
| 阶段 6～7 个人管理与交付 | 按[开发实施计划](开发实施计划.md)核对个人数据、历史版本与打印报告 | 复练不覆盖首次结果，离线可查看报告 |

## 四、取舍结论

保留现有的 Windows 本地应用、Python 规则服务、SQLite 个人记录和 Markdown 课程设计。现阶段最值得借鉴的是候选检查、价格来源分层、知识点回学和案例测试。没有在上述样本中确认一个仓库同时覆盖中文离线教学、六类与混合场景、核价与多件约束、可追溯的版本复评和个人学习记录。整站迁移会带来额外的功能和数据核实工作。

当前建议只参考设计。后续若采用具体代码或数据，应记录来源提交并核对对应文件的许可，分别处理代码、数据、图片和题目。未发现明确授权的项目仅作为交互与流程参考。
