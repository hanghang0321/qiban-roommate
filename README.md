<div align="center">

<img src="docs/media/cover.webp" alt="蓝调暮色里的栖伴房间，窗边有一只蓝鲸玩偶 · A blue whale plush by the window in Qiban’s room at dusk" width="100%">

# 栖伴 · Qiban

**一间可以开口说话的小房间。**<br>
*A little room where you can talk out loud.*

✦　🐋　🌸　🫧　✦

[简体中文](#简体中文) · [English](#english) · [认识室友 · Meet the roommates](#认识室友--meet-the-roommates) · [署名 · Credits](THIRD_PARTY.md)

`Windows` · `MOSS Live` · `DeepSeek Harness Desktop` · `MIT Code`

</div>

## 简体中文

栖伴是一款 Windows 桌面语音室友。开麦就能自然地说话、停顿和打断，也可以换一位室友继续聊。想做一件复杂的事时，把任务写进任务框，或在通话里请室友帮忙委派。进度和文件都能在官方 DSH 桌面端查看。

- 🎙️ **实时语音**　MOSS Live 提供全双工通话。通话中切换人设会沿用当前会话，断线时优先尝试恢复。
- 🗂️ **把任务交给 DSH**　同一个项目可以接着修改。文字输入框用于提交任务，语音转写集中到「栖伴 · 语音对话记录」。
- 🪴 **布置自己的房间**　切换日夜场景、设定专注计时，也可以在音色工坊试听和选择声音。

### 第一次见面

1. **启动栖伴。** 在 Windows 上运行安装包，或按下面的源码步骤启动。
2. **让室友开口。** 在 MOSS 官网登录并创建 API Key，回到栖伴粘贴并验证。Windows 使用 DPAPI 加密保存。 [MOSS 密钥管理](https://platform.moss.cn/app/api-keys/)
3. **连接任务助手。** 打开官方 DeepSeek Harness Desktop，用账号登录，或把 DeepSeek Key 粘贴到 DSH 的欢迎页或「设置 → 模型」。回到栖伴点击「我已配置，连接」。两项配置都可跳过，之后可从房间顶部补配。 [DSH 官网](https://www.deepseek.com/harness/) · [DeepSeek 密钥管理](https://platform.deepseek.com/api_keys)
4. **选个室友。** 打开「布置房间」。鲸鱼娘和粉樱随安装包提供。安装版和便携版已内置 Live2D 官方 Cubism Core，打开就有动作和口型，不用再导入。大肥鱼在「布置房间」里点「一键下载大肥鱼」，栖伴会从作者的 GitHub 仓库下载并导入（约 62 MB，只保存在本机）；下载不了时也可以手动导入。 [Cubism SDK for Web](https://www.live2d.com/en/sdk/download/web/) · [大肥鱼作者仓库](https://github.com/YJackie-Li/DeepSeek-chan)

---

## English

Qiban is a Windows desktop voice roommate. Speak naturally, pause, or interrupt the reply, then switch roommates and keep talking. For longer work, submit a task in the task box or ask your roommate to delegate it during a call. Follow the progress and find the output files in the official DeepSeek Harness Desktop app.

- 🎙️ **Live voice.** MOSS Live powers full-duplex audio. Switching personas keeps the current session, and reconnects try to recover it.
- 🗂️ **Tasks in DSH.** Follow-up requests can stay in the same project. The text box submits tasks, and voice transcripts appear in one DSH conversation named “栖伴 · 语音对话记录”.
- 🪴 **Make the room yours.** Switch between day and night, start a focus timer, or explore voices in the workshop.

### Getting started

1. **Start Qiban.** Run the Windows installer or follow the source instructions below.
2. **Set up voice.** Sign in to MOSS, create an API key, then paste and verify it in Qiban. Your Windows account protects the saved key with DPAPI. [MOSS API Keys](https://platform.moss.cn/app/api-keys/)
3. **Connect your task assistant.** Sign in to DeepSeek Harness Desktop, or enter a DeepSeek API key on its welcome screen or under Settings → Models. Return to Qiban to connect. You can skip either setup step and return to it from the room. [DSH Desktop](https://www.deepseek.com/harness/) · [DeepSeek API Keys](https://platform.deepseek.com/api_keys)
4. **Pick a roommate.** Open the room settings. Mingyue and Pink Sakura ship with the app. The Setup and Portable builds include the official Live2D Cubism Core, so motion and lip sync work on first launch with no import step. For DeepSeek-chan, click "一键下载大肥鱼": Qiban fetches it from the creator's GitHub repository (about 62 MB, kept on your computer only). Manual import is still available as a fallback. [Cubism SDK for Web](https://www.live2d.com/en/sdk/download/web/) · [DeepSeek-chan](https://github.com/YJackie-Li/DeepSeek-chan)

## 认识室友 · Meet the roommates

<div align="center">

| 🐋 溟月 · Mingyue | 🌸 粉樱 · Pink Sakura | 🫧 大肥鱼 · DeepSeek-chan |
| :---: | :---: | :---: |
| <img width="280" src="docs/media/mingyue.webp" alt="溟月在日光房间里，手边有一杯甜点 · Mingyue in the sunlit room"> | <img width="280" src="docs/media/pink-sakura.webp" alt="粉樱身穿浅粉色衣裙 · Pink Sakura in the Qiban room"> | <img width="280" src="docs/media/deepseek-chan.webp" alt="大肥鱼有深蓝长发和鲸尾 · DeepSeek-chan, downloaded from the creator"> |
| 沉稳体贴，适合安静陪伴<br>Gentle and attentive | 明快好奇，适合聊灵感<br>Bright and curious | 软萌幽默，适合轻松闲聊<br>Playful and relaxed |
| [角色出处 · Source](https://github.com/Andersen216/dsh-whale-girl-live2d) | [角色出处 · Source](https://github.com/Ariakage/live2d-agent-kit/tree/main/examples/pink-sakura/runtime) | [作者仓库 · Creator's repository](https://github.com/YJackie-Li/DeepSeek-chan) |

</div>

实机图展示角色在栖伴中的效果。封面为专门绘制的房间插画。<br>
The gallery shows the roommates rendered in Qiban. The cover is an illustration made for this page.

## 从源码运行 · Run from source

Windows x64 与 Node.js 22.12 或以上。<br>
Windows x64 with Node.js 22.12 or later.

```powershell
npm ci
npm exec -- install-electron
npm test
npm run desktop
```

用下面的命令生成 Windows 安装包，输出在 `dist/`。DSH 安装检测和用户 PATH 配置在安装时执行。<br>
Build the Windows installer into `dist/`. It checks for DSH and configures the current user’s PATH during installation.

```powershell
npm exec -- electron-builder --win nsis --publish never
```

## 署名与许可 · Credits and licenses

项目代码采用 MIT。溟月、粉樱、大肥鱼以及 Live2D 运行库各自遵循上游许可和署名要求。安装包内置的 Live2D Cubism Core © Live2D Inc.，适用 [Live2D 专有软件许可](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html)，不属于 MIT；营收或规模较大的发布者可能还需要 [Live2D 出版许可](https://www.live2d.com/en/sdk/license/)。<br>
Project code is MIT-licensed. The characters and Live2D runtime retain their respective upstream terms and credits. The bundled Live2D Cubism Core is © Live2D Inc. under the [Live2D Proprietary Software License](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html), not MIT; larger publishers may also need a [Live2D publication licence](https://www.live2d.com/en/sdk/license/). [MIT License](LICENSE) · [第三方资源 · Third-party credits](THIRD_PARTY.md)
