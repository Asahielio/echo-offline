# Echo Offline · 2.1.0 Beta 4

本地英语影视跟读工具。导入自己的片段与字幕，按句听读、录音、回听，在设备上转写英语并复习难句。无需注册或云端识别。

**[下载与版本说明](https://github.com/Asahielio/echo-offline/releases) · [安装教程和常见问题](INSTALL.md) · [2.1.0 Beta 4 更新记录](releases/v2.1.0-beta.4.md)**

导入本地视频和配套字幕，选「逐句暂停」。点「听原声」，听完一句，点「继续」才继续。带有角色标注时，选「我来演」和目标角色，点「听前情」，听完后接话。可以揭晓原句、跟读录音，或导入一段短 WAV。

Beta 4 在「逐句暂停」的全部角色模式下会连播明显跨行的半句话。「我来演」遇到同一角色连续发言时，会优先找附近的其他角色给你接话。识别结果与原句的否定词数不同时，会建议回听确认。

英文转写在设备上完成。只听剧集不会启动识别。识别只处理你录下或导入的短音频，字幕用来控制停点并在识别完成后作对照。角色取自字幕标签和你保存的标注，不自动辨认声纹。

欢迎反馈机型、系统版本和复现步骤，请勿在公开 Issue 中上传私人录音或个人文件。

## 2.1.0 Beta 4 备用下载

分享时优先发[发布页](https://github.com/Asahielio/echo-offline/releases/tag/v2.1.0-beta.4)。下表固定到该版本，避免下载正在测试的开发包。

| 系统 | 文件 |
|---|---|
| macOS 13+，Apple Silicon 和 Intel | [通用应用压缩包](https://github.com/Asahielio/echo-offline/blob/v2.1.0-beta.4/downloads/Echo-Mac-Universal.zip) |
| Windows x64 | [Intel 或 AMD 版](https://github.com/Asahielio/echo-offline/blob/v2.1.0-beta.4/downloads/Echo-Windows-x64.exe) |
| Windows ARM64 | [ARM 版](https://github.com/Asahielio/echo-offline/blob/v2.1.0-beta.4/downloads/Echo-Windows-ARM64.exe) |
| Android 9 起可安装，建议 Android 12+ 和新版 WebView | [APK](https://github.com/Asahielio/echo-offline/blob/v2.1.0-beta.4/downloads/Echo-Android.apk) |

打开对应文件页，选择 Download raw file。详见[使用说明](使用说明.txt)和 [SHA-256 校验值](https://github.com/Asahielio/echo-offline/blob/v2.1.0-beta.4/downloads/SHA256SUMS)。

桌面端通过本机回环地址和浏览器运行，安卓版使用 WebView。内置 Moonshine Tiny 英语模型。录音默认不保存。请使用有权使用的素材。转写可能误识别否定词，建议回听确认。

Mac 采用本地签名，未公证。Windows 未签名，Android 使用测试签名。请遵守系统安全提示。Windows 在 GitHub 托管的 Windows Server x64 和 Windows 11 ARM 虚拟机中验证，安卓使用模拟器。详见[兼容性与识别测试](qa/BETA4.md)。尚未完成 Intel Mac 和安卓真机验收。

## 源码

[离线版源码](src/) · [构建和签名说明](BUILD.md) · [测试方法与范围](qa/BETA4.md)。

第三方组件说明见 [NOTICE](NOTICE)、[Apache 2.0](LICENSE) 和 [Go 许可](GO-LICENSE)。第三方许可仅适用于对应组件。

<img src="手机布局预览.png" width="340" alt="手机练习页预览">
