# web-ui-review · 网页 UI 验收 v1.2

适用于已经实现的网页。通过 Codex 检查布局、交互、滚动与响应式表现，生成带标注的截图、HTML 报告、Markdown 和 JSON。默认只检查，按授权修复和复测。

## 安装

下载 [v1.2 ZIP](https://github.com/jiebingx-Byte/web-ui-review/releases/download/v1.2/web-ui-review-v1.2.zip)，解压后把整个 `web-ui-review` 文件夹放入 Codex 技能目录。默认入口是 `~/.codex/skills/web-ui-review/SKILL.md`，若设置了 CODEX_HOME 则使用其 skills 子目录。已有版本先备份，避免套两层同名文件夹。也可以在技能目录中执行以下命令。

```sh
git clone --branch v1.2 --depth 1 https://github.com/jiebingx-Byte/web-ui-review.git web-ui-review
```

在新的 Codex 会话中输入以下指令。

```text
使用 $web-ui-review 快速检查当前页面的布局和主要操作，标出问题，先不改代码。
```

```text
使用 $web-ui-review 检查动态内容。验证少量、刚好放下、超出、恢复及异步加载后的状态，记录容器尺寸、滚动与末项可达性，列出未验证项。
```

## v1.2 的变化

- 通用规则不绑定框架、产品名、固定设备、业务菜单或 CSS 写法。
- 按实际组件选择[场景检查](references/scenarios.md)。项目角色、规范和选择器由当前任务提供。
- 兼容 fit 和 scroll，新增 auto。自动发现部分裁切、空白溢出和父子嵌套滚动，在 HTML 中展示容器尺寸。
- 报告检查缺失视图和滚动复核证据。脚本不自动切换业务角色，也不能仅凭尺寸断定末项可达。

## 可选脚本

纯浏览器复核不需要脚本依赖。批量采集、生成报告和运行测试使用 Node.js 24、Chrome、Playwright 和 sharp。若环境没有这些 npm 依赖，可在技能根目录安装。

```sh
npm install --no-save --package-lock=false playwright sharp
node tests/regression.cjs
```

参考[运行说明](references/run.md)配置实际入口、视口和操作。在独立目录保存报告，配置和截图均需脱敏。只执行已审核的安全步骤。检测结果先进入待复核状态，依据实际操作填写证据后再生成最终报告。

[技能规则](SKILL.md) · [检查场景](references/scenarios.md) · [配置与复测](references/run.md)
