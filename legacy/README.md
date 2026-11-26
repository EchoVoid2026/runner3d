# legacy/ — 旧版（2D Canvas 版）代码参考

本目录仅作移植参考，不再直接运行（旧版依赖的 `assets/` 图片资源已随资源清理删除）。

- `src/main.js` — 旧版完整游戏逻辑：三职业战斗、敌人 AI、开箱三选一、强化卡、音效调度
- `src/config.js` — 职业数值、升级卡池、调色板
- `src/audio.js` — WebAudio 音效（跳跃/受击/击杀/开箱等）
- `src/storage.js` — localStorage 封装

完整可运行的旧版（含全部图片资源）见备份：
`/Users/zhangpeng/claude103game-old-assets-20261126.zip`

新版（单 HTML + Three.js）入口：`../index.html`
