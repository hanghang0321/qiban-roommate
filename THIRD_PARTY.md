# 第三方资源

## Live2D 角色

- **鲸鱼娘 · 溟月**原作上善无形，女仆形象设计 ZipZipPipe，Live2D 绑定、动作及表情氵六青，运行包整理 Andersen216。素材按上游 CC BY-NC-SA 4.0 使用。模型、贴图、动作和表情沿用上游文件。安装欢迎页将上游图标缩放并铺白底转成 BMP。原始署名见 `public/avatars/whale/AUTHORS.md` 与 `PROVENANCE.md`。 [来源](https://github.com/Andersen216/dsh-whale-girl-live2d) · [许可](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh)
- **粉樱 · Pink Sakura**由 Ariakage / live2d-agent-kit 提供，原图为 ChatGPT Image2.5 生成，模型制作由 GPT-6 Astra Ultra 协助。素材采用 CC BY 4.0。运行包保持原样，另从栖伴渲染结果制作缩略图。详见 `public/avatars/pink/ATTRIBUTION.md` 与 `ASSET-LICENSE.md`。 [来源](https://github.com/Ariakage/live2d-agent-kit/tree/main/examples/pink-sakura/runtime) · [许可](https://creativecommons.org/licenses/by/4.0/deed.zh)
- **大肥鱼 · DeepSeek-chan**原画及拆分神宫凉子，Live2D 建模霓虹猫_NeonNeko。在栖伴里点「一键下载大肥鱼」时，从作者的 GitHub 仓库获取并保存在本机，也可以手动导入。遵循作者使用规范，安装包不包含该模型文件。导入时会一并复制作者包中的 Exp3 表情和 Animation 动作，仅保存在本机。 [来源及使用规范](https://github.com/YJackie-Li/DeepSeek-chan)

## 渲染库

- PixiJS 7.4.3，MIT 许可见 `public/vendor/pixi-LICENSE.txt`。
- pixi-live2d-display 0.4.0 Cubism 4 构建，MIT 许可随 `public/vendor/pixi-live2d-display-LICENSE.txt` 提供。
- **Live2D Cubism Core for Web** © Live2D Inc.，按 [Live2D 专有软件许可](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html)作为 “Redistributable Code” 原样随安装版和便携版分发，不适用 MIT。打包时从 Live2D 官方地址下载并校验固定 SHA-256，源码仓库不包含此文件，说明见 `vendor/live2d/NOTICE.md`（安装后位于 `resources/live2d/NOTICE.md`）。营收或规模较大的发布者可能还需要 [Live2D 出版许可](https://www.live2d.com/en/sdk/license/)。早期 N.E.K.O 原型模型不随安装包分发。

## 桌面与语音服务

- DeepSeek Harness Desktop 在首次安装时检测，缺失时从官方源下载。在本机沿用玩家的 DSH 设置和登录状态。 [官方项目](https://github.com/deepseek-ai/deepseek-harness/tree/master/apps/desktop)
- MOSS Live 为外部语音服务。
- Electron 及其内含的 Node.js 运行时许可证随安装包提供。ws 的许可证随依赖模块提供。

## 参考

- 室友的鼠标跟随与表情映射参考了 N.E.K.O 项目的交互做法，未复制其代码或资源。
