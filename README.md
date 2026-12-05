# 栖伴 · Windows 桌面版

栖伴是一个通过 MOSS Live 提供全双工语音陪伴的虚拟室友。DeepSeek Harness Desktop 只负责长任务，任务进度与语音转写可在官方 DSH 桌面端查看。

## 首次使用

1. 运行 Windows 安装包。已有 DSH 桌面端时沿用本机安装；缺失时安装程序从官网获取，并把官方桌面版随附的 `dsh` 加入当前用户 PATH。
2. 首次进入房间时，从 [MOSS 控制台](https://platform.moss.cn/app/api-keys/) 注册或登录并创建 API Key，回到栖伴验证和保存。密钥由 Windows 当前用户的 DPAPI 加密。
3. 打开 [官方 DeepSeek Harness Desktop](https://www.deepseek.com/harness/)，登录 DeepSeek 账号，或把 [DeepSeek API Key](https://platform.deepseek.com/api_keys) 粘贴在 DSH 欢迎页或模型设置。回到栖伴点击「我已配置，连接」。两个步骤均可跳过，可从房间顶部或对应功能入口补配。
4. 进入「布置房间」切换室友。鲸鱼娘和粉樱自带静态预览。本机需要 [Live2D Cubism SDK for Web](https://www.live2d.com/en/sdk/download/web/) 的 `live2dcubismcore.min.js` 才能渲染动画和口型。大肥鱼请从作者仓库下载后在软件内导入。

任务进入 DSH 左侧的「栖伴 · 项目名称」，通话转写进入「栖伴 · 语音对话记录」。同一个 MOSS 实时连接可以切换角色人设；断线时优先尝试恢复原会话。

## 开发和构建

在 Windows 上运行 `npm ci` 安装依赖、`npm test` 运行测试、`npm run desktop` 本地开发、`npm exec -- electron-builder --win nsis --publish never` 打包。

## 源码与第三方素材

[THIRD_PARTY.md](THIRD_PARTY.md) 列出模型和运行库的作者、来源和适用许可。鲸鱼娘素材按 CC BY-NC-SA 4.0 使用，粉樱素材按 CC BY 4.0 使用，大肥鱼遵循作者仓库的使用条款。栖伴项目代码采用 [MIT](LICENSE)。第三方资源沿用各自许可，详见上方的署名清单。
