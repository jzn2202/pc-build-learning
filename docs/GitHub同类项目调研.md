# 装机配置助手 · GitHub 同类项目调研与设计取舍

[文档首页](README.md) · 原调研日期 2026-12-18 · 整理日期 2026-12-30

本文从[原始九项调研](archive/learning-platform/docs/GitHub同类项目调研.md)中选出与装机工具直接相关的八个项目，按用户遇到的问题整理。源码链接固定到当时查阅的提交。本次沿用已有调研，未重新检索、运行第三方程序或引入其代码、数据和素材。仓库及许可情况可能已变化。

## 1　怎样选件和解释结果

| 用户的问题 | 可查阅的实现 | 适用于本项目的决定 |
| --- | --- | --- |
| 还差多少钱才能装好 | [17timg-bit/pc-build-workbench](https://github.com/17timg-bit/pc-build-workbench) 的[按预算生成候选](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/site/js/recommend.js)与[区分精确报价和估价](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/tests/prices.test.js) | R08、R10 只用可核实的完整费用计算预算缺口。T16 检查超支，T17 检查无合格结果 |
| 同芯片的显卡都能装进机箱吗 | [ha908398832-design/diy-pc-builder](https://github.com/ha908398832-design/diy-pc-builder) 的[芯片分组](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/src/core/grouping.js)与[候选代入检查](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/src/core/rules.js) | R07、R10 可按芯片浏览，长度、厚度和价格均落实到成品。T12 对照短卡、长卡和未知长度 |
| 换机箱后为什么还有冲突 | [vabxsen/Nexrig](https://github.com/vabxsen/Nexrig) 的[按当前品类过滤](https://github.com/vabxsen/Nexrig/blob/85d4cd92848b4fae710c99e0a1a0b1fe75a9899c/src/engine/filter.ts)与[单列不完整资料](https://github.com/vabxsen/Nexrig/blob/85d4cd92848b4fae710c99e0a1a0b1fe75a9899c/src/engine/rules/incompleteData.ts) | R04、R10 局部展示换件影响，后台重算整机。T14 保留原有内存冲突 |
| 怎样查证一条诊断 | [solcat1007/pc-build-expert](https://github.com/solcat1007/pc-build-expert) 的[知识库](https://github.com/solcat1007/pc-build-expert/blob/dc44ae357469cc43237fcd2739a0e7f7a954f8d1/kb.json)与[推理过程](https://github.com/solcat1007/pc-build-expert/blob/dc44ae357469cc43237fcd2739a0e7f7a954f8d1/engine.js) | R04 分开保存事实与判断。T01 用同一平台的不同固件状态解释结论变化。规则样例不能用来估算真实故障率 |

## 2　怎样保留方案和更新资料

| 维护问题 | 可查阅的实现 | 适用于本项目的决定 |
| --- | --- | --- |
| 数据更新后怎样发现预设变化 | [georgederick/pc-builder](https://github.com/georgederick/pc-builder) 的[遍历预设整机做检查](https://github.com/georgederick/pc-builder/blob/15b712f0a927e7d376014de2600c67618550367f/scripts/verify.ts)与[打印视图](https://github.com/georgederick/pc-builder/blob/15b712f0a927e7d376014de2600c67618550367f/src/pages/PrintView.tsx) | R14 导入前复查预期结果，包含故意保留的冲突。R13 打印指定版本仍属规划 |
| 怎样防止导入后找不回原案 | [ZyangCHN/NeoBuild](https://github.com/ZyangCHN/NeoBuild) 的[确认导入前先预览](https://github.com/ZyangCHN/NeoBuild/blob/de72f58b0704a94263a2c9f186caaef1fa9f21c7/src/components/build/ImportDialog.tsx)与[复制方案和汇总费用](https://github.com/ZyangCHN/NeoBuild/blob/de72f58b0704a94263a2c9f186caaef1fa9f21c7/src/lib/store.ts) | R11 规划逐行确认中文配置，R13 复评另存。不能将分享链接导入视作中文清单识别 |
| 怎样区分同名修订和渠道商品 | [buildcores/buildcores-open-db](https://github.com/buildcores/buildcores-open-db) 的[稳定记录 ID、厂商料号和渠道标识](https://github.com/buildcores/buildcores-open-db/blob/7c3957f65455f6b6cbdaff3e1d40814add60c616/docs/DATA_MODEL.md) | R07、R14 分开记录成品、来源和报价。不能由同名商品推断相同尺寸或在售价格 |
| 如何保留更正依据 | [iBlessi/pc-builder-parts](https://github.com/iBlessi/pc-builder-parts) 的[版本元数据与纠错记录](https://github.com/iBlessi/pc-builder-parts/blob/bf3a2c62b9fd1354c6e4425d35ad0d327d9f6304/pc-builder-parts.json) | R08、R14 留下旧值、来源、日期和修正原因。T10 保证历史快照仍能按原资料导出 |

## 3　使用第三方材料前

原调研记录中，Nexrig 和 georgederick/pc-builder 标注 MIT。diy-pc-builder 另列[第三方来源声明](https://github.com/ha908398832-design/diy-pc-builder/blob/45f0e293d28fc2f635b977891909d071480529c1/NOTICE.md)，pc-build-workbench 单列[目录授权](https://github.com/17timg-bit/pc-build-workbench/blob/4728ff0c714fb376a59bff3d93ef6d5bb773d90e/CATALOG-LICENSE.md)。NeoBuild 与 pc-build-expert 当时未见明确的通用许可。OpenDB 的[当时声明](https://github.com/buildcores/buildcores-open-db/blob/7c3957f65455f6b6cbdaff3e1d40814add60c616/NOTICE.md)列出 CC BY-NC-SA 4.0，pc-builder-parts 标注 [CC BY 4.0](https://github.com/iBlessi/pc-builder-parts/blob/bf3a2c62b9fd1354c6e4425d35ad0d327d9f6304/LICENSE)。

后续如需使用具体材料，逐项核查目标版本、授权范围、署名和分发条件。图片、手册、数据和代码分别核对。第三方示例中的评分、功耗系数与报价不能计入本地实测或正式市场覆盖。

对照[产品需求](开发需求文档.md)查交付边界，对照[诊断案例](装机诊断规则设计文档.md)查预期行为。实际数据以[硬件数据规范](硬件数据规范.md)为准。
