# 吞噬黑洞 · 团结引擎版

从仓库根目录用 Node.js 24 运行 `node tools/export-unity-town.cjs`。用团结编辑器 1.11.2（2022.3.62t19）打开 `unity/`，等资源导入后选择 **BlackHole → Open Game**，再按 Play。Game 视图默认使用 780 × 1688 的 BlackHole HD 竖屏预设。按住鼠标拖动，也可用 WASD 或方向键。开局和结算页支持在 11 张地图之间切换。

地图布局、模型、可吞尺寸、巡回路线和机关从现有 Cocos 数据生成，每张地图的压缩资源写入 `Assets/Resources/Generated/Maps/` 并按需解包。团结版在原模型上增加建筑、车辆和道具细节，分别绘制玻璃、车漆、沥青、水面和熔岩，并在不同主题使用相应的补光和批量软阴影。修改这些细节后可直接重跑生成脚本和导图。压力测试和卡顿诊断在开局可进入。

在有图形设备的编辑器中构建时会自动更新 22 张地图 PNG，也可手动运行 **BlackHole → Export Map PNGs**。图片写入仓库的 `map-previews/unity/`。各地图的 `*.png` 含区域名、机关和吞噬门槛图例，`*-game.png` 使用团结实际材质和开局镜头渲染全图，沿用 390 × 844 设计视口的像素比例。标注图沿用仓库现有的 Python、Pillow 和 NumPy。

Windows 上可运行 `tools/test-unity-town.ps1`，对照 C# 与 Cocos 的全部地图对局、移动目标、机关与重开。脚本接受 `-SourceRoot` 选择参考的 Cocos 工作目录。已安装并激活团结编辑器的机器也可运行 `tools/build-unity.ps1 -Editor <Tuanjie.exe 路径> -Target Verify` 验证实际资源导入，或用 `-Target Maps` 单独导图。

GitHub CI 在 PR 和 `main` 上运行 Cocos 回归、11 张地图的 C# 对照、微信存档桥接测试和字体覆盖检查。团结编辑器构建与渲染验收在已激活的本地编辑器运行。

微信体验构建使用团结 **Mini Game → 微信** 构建配置、已有项目 AppID 和微信转换 SDK。游戏继续使用 Cocos 版的地图最高分、选图和静音键名；微信构建通过小游戏本地存储读取原记录。Windows 使用 PlayerPrefs。发布前在同一 AppID 真机体验版验证旧存档、包体、触控与帧时间。

界面字体为 Noto Sans SC 的子集，许可证见 [BlackHole UI OFL](ThirdParty/BlackHoleUI-OFL.txt)。增加界面或地图文案后，可使用 `python tools/subset-unity-font.py --check` 检查字形，或将上游 [Noto Sans SC TTF](https://github.com/google/fonts/tree/main/ofl/notosanssc) 路径作为参数重新生成。字体脚本使用 FontTools。
