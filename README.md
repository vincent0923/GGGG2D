# Gungang Gingang 2D: The Nuga Quest（努加之旅 2D）

> **Version 54** · HTML5 2D 等距视角即时战略 / 澳大利亚野生动物科普冒险游戏（支持 PWA 安装与离线游玩）  
> A 2D isometric RTS & Australian wildlife educational adventure game (installable PWA with offline support).

---

## 🆕 v54 更新内容 | What's New in v54

- **修复爆音**：所有声音先经过限幅器，激烈战斗时不再爆音；同一种音效不会几十个叠在一起。  
  **No more crackling**: all sound passes through a limiter, and dozens of copies of one effect no longer pile up.
- **修复突然没声音**：来电、耳机切换、锁屏或音频出错后，游戏会自动恢复声音；在设置里把音效或音乐关掉再打开，会重新启动整个声音系统。  
  **No more sudden silence**: the game brings its sound back by itself after calls, headphone changes, screen locks or an audio fault, and switching sound effects or music off and on restarts the whole sound engine.

## v53 更新内容 | What's New in v53

- **Ultra 变成真正的 3D**：整个游戏（地形、河海、树木、建筑、战士、41 种动物、载具、巨人和特效）都是低多边形 3D。按住鼠标右键拖动（或按 Q / E、单指拖动）转动视角，滚轮或双指缩放，R 重置。  
  **Ultra is now real 3D**: the whole game (land, water, trees, buildings, warriors, all 41 animals, vehicles, giants and effects) is low-poly 3D. Drag with the right mouse button (or hold Q / E, or drag one finger) to spin the view; scroll or pinch to zoom; R resets.
- **找出隐藏的敌人**：树木、岩石、山丘和商店会真正挡住敌人。被挡住的敌人不显示血条，也不能点击；屏幕会提示有几个敌人被挡住，转动视角就能看见。  
  **Find hidden enemies**: trees, rocks, hills and shops really do hide enemies. A hidden enemy shows no health bar and can't be clicked; a counter tells you how many are out of sight, so spin the view to find them.
- **手机、平板、电脑各有一套操作**：手机用图标按钮，左手摇杆，横竖屏都不遮挡战场；平板按钮更大，摇杆和转动按钮放在两侧拇指处；电脑大屏幕会放大面板，方向键可以移动国王。点一下“个敌人被挡住了”（电脑也可按 V），视角会自动转到能看见他们的角度。触屏上建塔楼：拖动选位置，松手建造。  
  **Phone, tablet and computer each get their own controls**: phones have icon buttons and a left-thumb stick that keep the battlefield clear in portrait and landscape; tablets have bigger buttons with the stick and spin buttons under each thumb; computers get larger panels on big monitors and arrow keys to walk the King. Tap the "hidden" counter (or press V) and the view turns to where you can see those enemies. To build a tower by touch, drag to choose the spot and let go.
- **修复**：国王站着不动时，点击移动有时会没有反应，现在每次都会走。  
  **Fixed**: a move order given while the King stood still was sometimes ignored.
- **经典画面不变**。设备不支持 3D 或太慢时，Ultra 自动改用 v51 的手绘画面。  
  **Classic is unchanged**. Where a device can't run 3D or is too slow for it, Ultra falls back to the painted v51 graphics.

## v52 更新内容 | What's New in v52

- **⛰️ 会影响胜负的地形 | Terrain that decides battles**：每一关都会随机布置一张新战场（石头关隘、双子瞭望台、高草丛、山丘之王、伏击渡口），规则对双方相同。
  Every level now draws a fresh battlefield (The Stone Pass, Twin Lookouts, The Long Grass, King of the Hill, Ambush Crossing). The same rules apply to both sides.
  | 地形 Ground | 效果 Effect |
  |---|---|
  | ⛰ 高地 High ground | 伤害 +25%，弓箭手与塔楼射程 +25% · hit 25% harder; archers and towers reach 25% further |
  | 🌿 高草 Long grass | 远处的敌人看不见你，远程伤害减少 45%；攻击会暴露位置 · hidden from afar and 45% less ranged damage, until you attack |
  | 🐌 泥地 Mud | 移动速度降低 45% · everyone moves 45% slower |
  | 🪨 岩石 Rocks | 挡住弓箭、飞镖与子弹（从高地射出的除外）· stop arrows, stars and bullets, unless shot from high ground |
  - 国王站上高地或走进高草时，“保护国王”的士兵会一起占据该地形 | With Protect King, the army packs onto the hill or grass the King is standing on
- **🧠 更聪明的敌人 | Smarter enemies**：每一波先集结再进攻，挑选防守最弱的桥，分兵包抄，弓箭手抢占高地与草丛；大军外出时会偷袭空虚的基地。关卡与难度越高越聪明。
  Waves gather before they attack, cross where you are weakest, split to flank you, put archers on hills and in grass, and raid your base if you leave it empty. They get cleverer with each level and difficulty.
- **🧭 自动寻路 | Pathfinding**：国王与士兵会自动绕过岩石和建筑 | The King and both armies find their way round rocks and buildings

## v51 更新内容 | What's New in v51

- **✨ ULTRA 画质模式**：开始界面（以及游戏内 ⚙️ 设置）可在 **🎨 经典 / ✨ ULTRA** 之间随时切换，选择会自动保存。经典画面完整保留、默认启用。
  **Ultra graphics**: pick **🎨 Classic / ✨ ULTRA** on the start screen or in ⚙️ settings at any time; the choice is remembered. The classic look is untouched and stays the default.
  - 实时着色的大地、河流与海浪，真实投影，各州专属天气与光线 | Shader-lit ground, rivers and surf, real cast shadows, weather and light for every state
  - 重新绘制的国王、士兵、部落与十个时代的敌军，以及全新武器、爆炸与挥砍特效 | Redrawn King, soldiers, tribes and all ten eras, with new weapon, explosion and swing effects
  - 高分屏清晰渲染；设备吃力时自动降低画质 | Sharp on high-resolution screens; quality steps down by itself if a device struggles
  - 代码位于 `ultra.js`，只负责绘制，不改变玩法 | Lives in `ultra.js`: drawing only, no gameplay changes

## v49 更新内容 | What's New in v49

- **📸 41 种澳洲动物真实野生摄影图鉴**：将动物百科、收集图鉴、动物详情卡、丛林知识问答与结局幻灯片中的像素缩放小人全部升级为**真实野生动物高清照片**（并支持离线缓存与断网回退）。
- **📚 完整双语科普卡片**：为全部 41 种澳大利亚动物补充了拉丁学名、生物分类、IUCN 保护级别、体型与食性、栖息地分布以及趣味科普冷知识（支持 English / 简体中文 / 繁體中文）。
- **🔊 语音朗读与滑动翻页**：动物卡片与百科支持一键语音朗读（澳洲英语 / 中文）以及手机触屏左右滑动切换。
- **📱 原生级 PWA 体验**：完整支持 Android / iOS / 桌面端安装到主屏幕，全屏横屏运行、刘海屏安全区适配、防误下拉刷新与屏幕常亮。

---

## 📖 游戏背景 | Story

你是蓝色冈加人（Blue Gungarians）的**少年王（Kid King）**。阴险的**杰族（The Jie）**抢走了努加虫，只给你留下一条**努加虫（Nuga Worm）**。

为了夺回其余七条努加虫，你需要率领军队踏遍澳大利亚的每一个州和领地——从西澳的金伯利海岸到塔斯马尼亚的东海岸悬崖，击溃各个敌对部落及其联盟的基地，驯服沿途的澳大利亚野生动物，最终循着线索抵达**墨尔本 Doncaster**，在跨越十个历史时代的终极决战中夺回时光机！

*You are the **Kid King** of the Blue Gungarians. The treacherous **Jie** stole all but one **Nuga Worm**. March across every Australian state and territory, smash the rival tribes' bases, win back the seven worms, and follow their trail to **Doncaster, Melbourne**.*

---

## ✨ 游戏特色 | Key Features

- **🗺️ 环澳征程与多元地形**：覆盖西澳（WA）、北领地（NT）、南澳（SA）、首都领地（ACT）、昆士兰（QLD）、新州（NSW）、塔州（TAS）及维州墨尔本（VIC）终章；包含内陆河流与桥梁、海岸沙滩、海岛、沙洲以及墨尔本 Doncaster 街区地图，并支持**每次随机地图（🎲）**。
- **🦘 41 种澳大利亚野生动物真实图鉴**：涵盖陆地、河流、天空与海洋生态——从咸水鳄、食火鸡、红袋鼠、短尾矮袋鼠（Quokka）、考拉、袋熊、鸭嘴兽、塔斯马尼亚恶魔，到大白鲨、蓝环章鱼、座头鲸和“垃圾鸡”澳洲白鹮。内置真实摄影图鉴、学名/栖息地/保护等级/趣味科普与丛林知识问答。
- **⚔️ 即时战术与部队指挥**：
  - `1` **🛡️ 保护国王（Protect King）**：全军环绕国王作战，击退逼近之敌。
  - `2` **🏠 保护基地（Protect Base）**：围绕基地小屋布阵，迎击 2.5 格范围内的敌人。
  - `3` **🌀 同化（Assimilate）**：留一成兵力护卫国王，其余分队横扫全图转化敌人并驯服野生动物。
  - `4` **🏰 进攻敌方基地（Attack Enemy Base）**：全军集火推进，依次清理守军、塔楼、城墙与敌方基地。
  - 支持按住 `Shift` 编队或队列集火目标，`Esc` 清除命令。
- **💧 努加汁（Nuga Juice）、建造与至尊铠甲**：
  - **✚ 治疗（`H` · 50 💧）**：国王发光 5 秒，为周围 1 格内的己方单位每秒恢复 30% 生命值。
  - **防御塔（40 💧）**：在国王 2 格范围内建造瞭望塔。
  - **基地升级（50 💧 起）**：提升基地防御力与瞭望塔配置，升级效果跨关卡保留。
  - **饮下努加泪 / 至尊铠甲（100 💧）**：大幅减免所受伤害（降至三十分之一），并获得 **4 次跃击（Stomps）**，可向 2 格内跃起重砸敌阵。
- **🏛️ Doncaster 十时代终章与特色首领**：
  - 街区还原 Doncaster 特色地标（包括 Bunnings 香肠烧烤摊补血、Coles、Woolworths、Chemist Warehouse、ALDI、Kmart、BIG W、Target 以及 DGPS 小学）。
  - 迎战跨越十个历史时代的敌人波次：石器时代、青铜时代、铁器军团、中世纪骑士、海盗、殖民火枪手、凯利帮（Ned Kellys）、一战步兵、丛林突击队与现代反恐小队，并配有猛犸象、古代战车、投石车、大炮、马车、坦克、武装直升机、无人机与隐形战斗机等战争机器。
  - 特别 Boss：**拉皮斯（Lapis）**（乘独木舟登岸的和平老宗师，击败后散落未收集的动物）与终极 Boss **梦游boy（Pyjama Boy）**。
- **🎵 动态程序化配乐与音效**：基于 Tone.js 实时合成音效与 5 首动态切换的背景音乐（平和、诡异、危机、史诗战斗、行军）。
- **🌐 多语言 & 双端适配**：内置 **English / 简体中文 / 繁體中文** 实时切换；支持**鼠标键盘**与**手机/平板触屏（虚拟摇杆）**双模式；提供 **4 档难度（💀 ~ 💀💀💀💀）** 与全屏游玩。

---

## 🎮 操作指南 | Controls

| 操作 | 键盘 / 鼠标 | 触屏设备 |
| --- | --- | --- |
| 移动国王 | 鼠标点击地图 / 方向移动 | 左下角虚拟摇杆拖动 |
| 切换战术 | 快捷键 `1` / `2` / `3` / `4` 或点击左侧战术面板 | 点击左侧战术面板 |
| 治疗光环 | 快捷键 `H` 或点击 `✚ HEAL` | 点击 `✚ HEAL` |
| 编队 / 集火 | 按住 `Shift` 点击己方单位或敌人（`Esc` 清除） | 使用目标模式按钮 |
| 暂停 / 隐藏面板 | `Space` 暂停 · `P` 隐藏/显示侧边栏 | 点击左上角暂停 / 隐藏按钮 |

---

## 🛠️ 技术栈 | Tech Stack

- **HTML5 Canvas 2D**（自研等距投影渲染、地形/建筑/角色程序化绘制）
- **Vanilla JavaScript + PWA**（Service Worker 离线缓存、Web App Manifest、真实野生动物科普图鉴模块 `animals-v49.js`）
- **Tailwind CSS**（CDN 引入，HUD 与菜单样式）
- **Tone.js**（CDN 引入，程序化音效与多曲风动态 BGM）
