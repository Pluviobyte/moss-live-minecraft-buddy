# 演示动画

视频里的品牌卡、全双工说明卡、架构图、接入代码和几段终端演示，都是 HTML 写的，用无头浏览器逐帧录成 1920×1080 视频。

```bash
npm install
npx playwright-core install chromium-headless-shell
node render.mjs 01-架构图.html             # 输出同名 mp4（要 ffmpeg）
node render.mjs 01-架构图.html --frame 3   # 只出第 3 秒的一帧 png
```

终端里的内容是按真实接口格式写的演示文本，不是实时运行结果。
