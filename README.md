# Echo Offline · 2.1 Beta

本地英语影视跟读工具。导入自己的片段与字幕，按句听读、录音、回听，在设备上转写英语并复习难句。无需注册或云端识别。

**[下载与版本说明](https://github.com/Asahielio/echo-offline/releases) · [安装教程和常见问题](INSTALL.md) · [2.1 Beta 更新记录](releases/v2.1.0-beta.1.md)**

欢迎反馈机型、系统版本和复现步骤，请勿在公开 Issue 中上传私人录音或个人文件。

## 2.1 Beta 备用下载

| 系统 | 文件 |
|---|---|
| macOS 13+，Apple Silicon 和 Intel | [通用应用压缩包](downloads/Echo-Mac-Universal.zip) |
| Windows x64 | [Intel 或 AMD 版](downloads/Echo-Windows-x64.exe) |
| Windows ARM64 | [ARM 版](downloads/Echo-Windows-ARM64.exe) |
| Android 9+，需较新 WebView | [APK](downloads/Echo-Android.apk) |

打开对应文件页，选择 Download raw file。详见[使用说明](使用说明.txt)和 [SHA-256 校验值](downloads/SHA256SUMS)。

桌面端通过本机回环地址和浏览器运行，安卓版使用 WebView。内置 Vosk 英语模型。录音默认不保存。请使用有权使用的素材。转写可能误识别否定词，建议回听确认。

Mac 采用本地签名，未公证。Windows 未签名，Android 使用测试签名。请遵守系统安全提示。已验证 Apple Silicon 上的核心流程，尚未完成 Windows、Intel Mac 及安卓真机验收。

## 源码

src 目录提供离线分享版源码。构建工具与模型原始归档未纳入版本库，摘要见 src/portable/dependencies.sha256。使用独立的 macOS 构建目录，核对依赖后在 src 下依次运行 bash portable/bootstrap.sh 和 bash portable/package.sh，二者都需要传入该目录的绝对路径。构建产物写入 dist。自行签名的 Android 构建无法直接覆盖不同签名的版本。

第三方组件说明见 [NOTICE](NOTICE)、[Apache 2.0](LICENSE) 和 [Go 许可](GO-LICENSE)。第三方许可仅适用于对应组件。

<img src="手机布局预览.png" width="340" alt="手机练习页预览">
