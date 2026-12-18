# 采集与复测

使用 Node.js 24、Playwright、sharp 和已安装的 Chrome。可将 channel 设为 msedge，locale 可调整语言。脚本优先查找本地依赖，其次尝试 Codex 运行时。安装见 [README](../README.md)。独立浏览器没有原会话。配置会保存在报告目录，勿包含密钥、个人信息或带凭据的网址。输出目录必须是新目录。

## 最小配置

保存为 config.json。替换网址和 ready，后者必须指向本页特有、可见的业务内容。没有操作步骤时可删掉 steps。使用 mask 数组中的选择器遮挡敏感区域，仍须检查成图和定位符。

```json
{
  "name":"动态列表",
  "url":"http://localhost:3000/demo",
  "ready":"main",
  "sizes":[[390,844],[1366,768]],
  "mask":["[data-private]"],
  "scrollChecks":[{"selector":"#panel","mode":"auto"}],
  "steps":[
    {"name":"展开","action":"click","selector":"#expand","expect":"#loaded","scrollChecks":[{"selector":"#panel","mode":"scroll"}]},
    {"name":"恢复","action":"click","selector":"#collapse","expect":"#loaded","hidden":true,"scrollChecks":[{"selector":"#panel","mode":"fit"}]}
  ]
}
```

每个尺寸独立启动，同一尺寸的步骤连续执行。支持 hover、focus、click、fill、press、scrollIntoViewIfNeeded。fill 和 press 需要 value。expect 等待目标可见，hidden 为 true 时等待消失。先审查步骤是否安全。settle 可补充稳定等待毫秒数，优先使用明确就绪条件。

## 滚动检查

- 不写 scrollChecks 时自动发现主文档中可见的纵向滚动容器及部分裁切区域。指定容器时 selector 需要唯一匹配可见 HTML 元素。步骤默认继承顶层数组，显式数组替换它，空数组只做自动发现。
- auto 根据当前尺寸提示可疑裁切、空白或强制滚动条。fit 用于确定能放下的内容，scroll 用于确定必须超高并允许纵向滚动的内容。临界尺寸使用 auto 或按尺寸分别配置。自动发现不代替业务预期。
- views[].containers 中 deltaY 为滚动高度减可用高度。gutter 为槽宽估计，itemBottomGap 根据内容估算，正值表示可视高度有余量。canScroll 只反映 CSS 与尺寸条件。复杂布局、虚拟列表、伪元素及大容器可能缺少可靠的末项估计。对照图片和真实操作，避免误报折叠动画、轮播、预留空间和嵌套表格。
- 在要求检查滚动的视图填写「滚动与末项可达性」，记录输入方式、末项和恢复结果。缺测项写入 unverified，不能以 canScroll 代替实测。

## 命令

以下从技能目录运行，实际配置和报告建议放在独立工作目录。复测前保留原目录。

```sh
node scripts/review.cjs scan config.json baseline
# 复核图片，填写 baseline/issues.json
node scripts/review.cjs report baseline
# 经授权修复后执行
node scripts/review.cjs scan config.json round1
# 填写 round1/issues.json 及 retest 后重建报告
node scripts/review.cjs report round1 baseline
```

## 复核和手工采集

直接编辑本轮 issues.json，保留原始证据。采集器检查主文档横向溢出、部分直接文本裁切、首屏可点击控件遮挡、破图、控制台错误及失败请求。iframe、Shadow DOM、虚拟列表、粘性定位、动效和延迟加载须另查。全页截图会包含视口外的溢出部分。复测使用相同浏览器、状态和数据，保留初测目录。

也可在没有自动采集的情况下创建以下结构。PNG 放在同一目录，命名为 1366x768-0.png 等。视图 id 为视口宽x高-步骤号。没有截图时 image 设为 false 并在 block 中说明原因。手动对比时两个目录都需有相同 config.json，记录不含敏感数据的测试范围。

```json
{
  "name":"演示",
  "date":"实际检查日期",
  "views":[{"id":"1366x768-0","name":"默认","image":true,"checks":{}}],
  "issues":[{"id":1,"view":"1366x768-0","level":"P1","status":"待复核","title":"操作按钮被挡","detail":"复现条件及现象","target":"#save","box":[100,230,90,32]}],
  "unverified":[]
}
```

- 对每个视图的 checks 写四个键「目标页面」「视觉布局」「交互」「运行异常」，值为实际验证依据。缺失的必检项留空或写入顶层 unverified 字符串数组。不可用笼统的通过替代。非适用项写原因。页面不对时添加 block。
- 每条记录 id 为唯一整数。box 可省，坐标为截图像素 [左,上,宽,高]。复核后将 status 改为「确认」「排除」「建议」并填写 note 依据，fix 写方案或文件行号。P3 用建议。同根因填相同 group 字符串。勿删除未解决问题。没有自动发现仍须看图并补录。
- 修复由 Codex 在源项目进行。复测在本轮 JSON 顶层添加 retest 对象，键为原确认记录的编号字符串，值为“已修复，具体复测证据”。仍存在的记录用 previous 数字对应旧编号，状态为确认，retest 内说明残留。证据不足留空。再次渲染须继续传入原目录。
- 检查 report.html、report.md、issues.json、原图和 -marked.png 链接。报告按目录交付，勿只搬走 HTML。
