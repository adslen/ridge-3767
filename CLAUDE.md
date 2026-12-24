# ridge-3767 架构规范

以秦岭鳌太线为背景的第一人称写实徒步生存游戏。技术栈：Vite + TypeScript (strict) + Three.js。无 UI 框架、无物理引擎。

## 命令

- `npm run dev`：开发服务器
- `npm run build`：类型检查 + 生产构建
- `npm test`：Vitest 单元测试

## 坐标与尺度

- 1 单位 = 1 米。`+X` = 东，`-Z` = 北，`+Y` = 上。真实线路大体自西向东，因此沿 `+X` 推进。
- 水平方向是压缩后的游戏路线（约 4 km），不是真实测绘数据。
- 垂直方向压缩：`worldY = (海拔 - 1740) * 0.3`。HUD 海拔必须由 `worldYToAltitude()` 反算，禁止在别处写死比例。
- 所有随机都来自固定种子；同一坐标永远得到同一地形和同一块石头。游戏世界生成禁用 `Math.random()`。

## 目录与职责

```
src/
  main.ts              入口：装配与主循环，不写玩法逻辑
  Expedition.ts        单局逻辑：每步推进、按键动作、扎营、死亡、重置（纯逻辑，可单测）
  Session.ts           局状态、游戏时钟、结算统计（纯逻辑）
  dev.ts               仅开发环境的 window.__game 调试接口
  Resolution.ts        自适应分辨率（纯逻辑，可单测）
  config.ts            全部可调参数（移动、生存、事件、地形、画质）
  data/events.json     事件文案、触发条件、选项与参考来源
  events/
    types.ts           事件数据类型
    EventDirector.ts   条件匹配、加权抽取、冷却与去重（纯逻辑）
    effects.ts         选项可用性与后果结算（纯逻辑）
    Journal.ts         本局事件记录与极端天气次数（纯逻辑）
  world/               世界数据（纯函数）与其渲染
    noise.ts           带种子的噪声 / hash
    route.ts           路线样条、地标数据
    TerrainField.ts    高度、坡度、地表权重、石块散布（不依赖 three/DOM）
    rock.ts            石块形状（渲染与碰撞共用）
    sites.ts           地标摆放位置与碰撞圆
    terrainMesh.ts     区块网格数据生成
    terrain.worker.ts  在 Worker 中生成区块网格数据
    TerrainRenderer.ts 四叉树 LOD、区块生命周期
    terrainMaterial.ts 地表着色
    Scatter.ts         草、灌丛、石块、冷杉的实例化渲染
    Landmarks.ts       地标装配
    landmarkShapes.ts  地标部件几何体
    materials/         地表材质
      SurfaceTextures.ts  贴图统一加载入口（程序化 + 本地覆盖）
      surface.worker.ts   在 Worker 中绘制、解码、打包贴图
      paint.ts            四种地表的程序化绘制
      surfaceShader.ts    采样、积雪、高光的共用 GLSL
      rockMaterial.ts     石块材质，地标石件共用
    Environment.ts     天空、雾、光照、阴影
    CampTent.ts        玩家扎营用帐篷
    Headlamp.ts        头灯
  weather/
    Weather.ts         天气状态机与混合参数（纯逻辑）
    daylight.ts        时刻到亮度、色调、夜间降温（纯函数）
    celestial.ts       时刻到太阳、月亮方向与晨昏权重（纯函数）
    Precipitation.ts   雨雪粒子
  audio/
    Ambience.ts        Web Audio 程序化风声与雨雪声
  player/
    Input.ts           键盘状态
    FixedStep.ts       固定步长时钟
    PlayerMotor.ts     运动学与打滑（不依赖 DOM，可单测）
    PlayerView.ts      PointerLockControls、镜头晃动
  survival/
    SurvivalModel.ts   体温 / 体力 / 水分 / 潮湿、失温分级、死因（纯逻辑，可单测）
    Equipment.ts       衣物与补给（纯逻辑）
    camp.ts            扎营条件与恢复（纯逻辑）
  ui/
    Hud.ts             DOM HUD，只读状态
    Overlays.ts        开始/暂停/结算、装备面板、结霜层，只读状态
    EventCard.ts       「荒野日志」事件卡片，只读状态，通过回调提交选择
public/textures/       可选的本地贴图，文件名见其中 README
tests/
```

## 依赖规则

- `TerrainField`、`PlayerMotor`、`SurvivalModel`、`Weather`、`Session`、`Expedition`、`events/` 不得引用 DOM 或渲染对象，它们是可测试的核心。
- `ui/` 只读状态，不修改玩法状态。
- 系统之间通过 `main.ts` 传参协作，不使用全局事件总线或单例。
- 数值进 `config.ts`，不散落魔法数字。

## 地形

- 高度场是唯一事实来源：渲染、碰撞、散布都取自 `TerrainField`。
- 碰撞高度取 LOD0 网格（2 m）的**三角形插值**，与渲染三角面严格一致，避免脚悬空或陷地。
- 地表三类权重之和为 1：`meadow`（高山草甸）、`scree`（碎石坡）、`stone`（石海）。渲染颜色与脚下摩擦使用同一份权重。
- 沿路线的走廊压低噪声振幅，保证全线可徒步通过（有单测约束）。
- 四叉树 LOD：区块 64x64 段，边长 128 / 256 / 512 / 1024 m，用裙边遮接缝；子块就绪前保留父块，不能露洞。

## 材质

- 四种地表：`meadow / scree / stone / snow`，各有 albedo、normal（OpenGL）、roughness，共 12 个固定文件名。
- 打包为两个纹理数组：颜色 + 粗糙度、法线，只占 2 个采样器。粗糙度不得经过 canvas 的 alpha 通道（预乘会丢精度）。
- 平地每像素最多 4 次数组采样；超过 `surfaces.colorEnd` 只用贴图平均色和大尺度噪声。
- 贴图细节以相对平均色的偏差参与计算，保证远近颜色一致，替换贴图后草叶颜色也会跟随。
- 积雪只是着色层，不进入 `TerrainField` 权重，不影响摩擦和碰撞。
- `vite.config.ts` 的 `virtual:surface-files` 提供现有贴图清单，运行时不探测缺失文件。

## 运动

- 固定步长 1/60 s 模拟，渲染插值；单帧累计时间有上限。
- 模型基于速度 + 加速度 + 摩擦，而不是直接改位置。
- 上坡按行进方向的坡度减速；陡坡失去抓地并下滑；石海行走有概率打滑，冲刺和坡度提高概率。

## 天气与生存

- 局状态只由 `Session.phase` 决定：`menu / running / paused / camping / event / ended`，不另设布尔值。
- 现实 5 分钟 = 游戏 1 小时；扎营时现实 10 秒 = 游戏 1 小时，天气与昼夜同步快进，粒子仍用现实时间。
- 天气种子每局更换，地形种子固定。`Weather` 接收种子，测试必须用固定种子。
- 配置写能见度（米），雾密度由 `fogDensity()` 换算；过渡按能见度的对数插值，直接插密度会瞬间变浓。
- 过渡从当前混合值出发，因此可随时打断。
- 太阳和月亮方向来自 `celestial()`。太阳每转过 `quality.shadowAngle` 才更新光源方向和阴影图，两者必须同步，否则阴影错位；天空中的日轮用真实方向。
- 月光用倾斜的半球光近似，没有投影，也不新增灯光。
- 视角颤抖只能写相机位置和 `rotation.z`；pitch/yaw 归鼠标控制，叠加会累积漂移。
- 难度区间（3400 m 暴风雪的失温与死亡时间、装备和扎营效果）由 `tests/survival.test.ts`、`tests/camp.test.ts` 约束，调数值后必须跑。
- F7/F8/F9/F10/F11 与 `window.__game` 仅限开发环境，不得进入生产包。

## 事件与结局

- `events.json` 只写条件、权重、文案和轻/中/重档位；每档数值在 `config.ts` 的 `events.levels`。
- 事件改编自公开报道，匿名、克制，不渲染死亡。`basis.kind` 为 `reported` 必须有对应来源；没有对应事故报道的标 `hazard`，不冒充真实案例。来源不在游戏内显示。
- 每个事件 2–3 个选项，至少一个不需要物资。事件不直接致死，体温和水分有下限。
- `event` 阶段不推进模拟，时间、天气、生理全部冻结；选项的耗时由 `Session.skip()` 推进时钟和天气，生理后果只来自选项。
- 继续时先转入 `paused` 再走正常的锁定流程，锁定失败自然落到暂停界面。锁定请求必须在点击或按键的处理函数内同步发出。
- `EventDirector` 只由 `main.ts` 注入；不注入时没有随机事件，旧测试依赖这一点。
- 五种结局：`summit / retreat / rescue / hypothermia / dehydration`，共用结算界面。登顶需在石碑旁站定 `events.summitSeconds`。

## 性能预算

- 目标：主流笔记本集显 1080p 60 fps。
- draw call < 200，三角形 < 1.2M，pixelRatio 上限 1.25。
- 瓶颈在像素着色：材质用 Lambert，法线和粗糙度高光通过 `onBeforeCompile` 注入，不用 `MeshStandardMaterial`；MSAA 默认关闭（UHD 630 上会从 60 掉到约 45 fps），天空最后绘制，阴影图按需更新。
- 雨雪共用一个 `Points`、一次 draw call、最多 2500 粒，位置在顶点着色器计算；不加后处理 Pass，结霜用 DOM 层。
- 灯光数量变化会触发着色器重编译：头灯开/关、粒子、帐篷都必须在 `Environment.warmup` 预热。
- 散布生成按时间片执行（每帧约 2.5 ms），预算必须在格子内部检查，不能一次算完整格。
- 测帧率前先看 `pmset -g therm`：CPU 降频时的数据无效。
- 主循环内不分配临时对象；地形生成放 Worker；重复物件一律 `InstancedMesh`。
- 移除区块时必须 `dispose()` 几何体。

## 阶段

- [x] 第一阶段：地形、地标、移动、极简 HUD
- [x] 第二阶段：动态天气、昼夜、失温与死亡、基础装备、扎营
- [x] 第三阶段：PBR 贴图、石海与植被、地标重做、24 小时昼夜
- [x] 第四阶段：随机事件、装备耐久与头灯电量、五种结局
- [ ] 后续：剧情、存档、背包扩展、动态积雪与冰面
