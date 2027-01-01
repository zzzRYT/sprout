<div align="center">

<img src="mac/Sources/SproutMac/JournalArt/house.svg" alt="" width="64">

# Sprout

**你工作的时候，一座像素小镇在桌面上慢慢长大。**

[English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · **简体中文**

[官网](https://sprout.jinjinstar.com) · [隐私政策](https://sprout.jinjinstar.com/privacy)

</div>

![一座长了一个月的 Sprout 小镇铺满桌面壁纸：广场四周是木骨架房屋、湖泊、钟楼和条纹大帐篷](docs/readme/wallpaper.png)

Sprout 是 Mac 上的动态壁纸。打字、点击、滚动、复制、休息，平常的一天会一座接一座地盖起房屋、集市和湖泊。没有要填写的内容，没有要完成的目标，没有要维持的连续记录，也没有通知。离开一个星期，小镇也会原样等你回来。

## 小镇如何成长

![空荡荡的广场一座座添上房屋，变成热闹的小镇](docs/readme/growing.gif)

<sub>从空广场，到过了大约三周平常日子的小镇。画面由与应用相同的引擎绘制。</sub>

1. **像平时一样用电脑。** Sprout 关注九种日常行为，例如打字、滚动、复制和休息。
2. **三座建筑同时施工。** 你做的每件事都会算进去。比起一直只做一件事，各种事情穿插的一天盖得更快。
3. **做得最多的事决定下一座建筑。** 打字多，工坊就多；滚动多，书店就多。三座之中总有一座是烟囱小屋。
4. **土地不够时，小镇会向外扩展。** 已经建好的建筑不会移动。

| 日常行为 | 统计方式 | 会增加的建筑 |
| --- | --- | --- |
| 工作时间 | 最近 5 分钟内用过键盘或鼠标的时间 | 地标、烟囱小屋 |
| 打字 | 花费的时间，而不是按键次数 | 工厂、工坊 |
| 点击 | 花费的时间 | 商店街、照相馆 |
| 滚动 | 花费的时间 | 湖泊、书店 |
| 切换应用 | 次数 | 商店街、设计事务所 |
| 复制 | 次数 | 集市、仓库 |
| 粘贴 | 次数（以复制后按下的第一个键来推测） | 大集市、仓库 |
| 截图 | 用内置工具截图的次数 | 地标、照相馆 |
| 休息 | 工作 25 分钟以上后，休息 5 分钟以上的次数 | 大树、烟囱小屋 |

## 走进小镇

### 每座建筑都有来由

施工中的建筑上方有进度条，写着还差多少，例如“再工作 24 分钟”。工作日志统计今天做过的事，建好的建筑会记得自己是由什么盖成的。

<p>
<img src="docs/readme/zh-CN/gauges.png" alt="三座施工中的建筑，上方显示进度条和剩余的量" width="64%">
<img src="docs/readme/zh-CN/journal.png" alt="羊皮纸工作日志，列出九种行为的当前量、所需量和会盖的建筑" width="30.5%">
</p>

### 四季、天气与黄昏

春天开花，夏雨里撑起伞，秋天树叶变色，冬天屋顶积雪。天黑后窗户会亮起灯。你离开时，居民也会回家熄灯；你回来时，他们又会走出家门。

![同一座小镇的春天、下雨的夏天、秋天和下雪的冬天](mac/docs/screenshots/seasons.png)

### 用金币收集 59 处建筑

建好的建筑会产出金币。可以用来购买 50 处世界遗产和 9 座特别建筑（大多来自中世纪传说），再放到任何喜欢的位置，放在房屋上面也可以。

<p>
<img src="docs/readme/zh-CN/shop.png" alt="商店里陈列着比萨斜塔、巨石阵、帕特农神庙等建筑" width="44%">
<img src="docs/readme/bought.png" alt="糖果屋、有围墙的独角兽庭院和会结出小羊的树矗立在小镇里" width="53%">
</p>

### 截图会变成房子

内置截图工具，支持区域、窗口、全屏和文字识别，还能添加箭头和马赛克。截图里的颜色会成为房子的墙壁和屋顶。图片只在这台 Mac 上分析，不会留在小镇里。

<p>
<img src="mac/docs/screenshots/capture-suck.png" alt="截取的窗口逐渐缩小，飞进正在施工的房子" width="49%">
<img src="mac/docs/screenshots/capture-editor.png" alt="加了箭头、方框和高亮的截图编辑器" width="46%">
</p>

## 统计什么，不读取什么

- 先告诉你会统计什么，**由你开启之后**才开始统计。
- 只统计**做了多久、做了几次**。不会读取你按了哪些键、复制了什么，也不会读取你用了哪些应用和文件。
- 小镇和截图都保存在**你自己的电脑上**，无需账号。

详细内容请见[隐私政策](https://sprout.jinjinstar.com/privacy)（韩语）。

## 试一试

首个正式版本正在准备中，发布后可以在 [sprout.jinjinstar.com](https://sprout.jinjinstar.com) 下载。在那之前，可以自行构建。应用支持简体中文、英语、日语和韩语，默认跟随系统语言，也可以在设置中更改。

|  | 呈现方式 | 让小镇成长的行为 |
| --- | --- | --- |
| **macOS 13 或更高版本**（Apple 芯片、Intel） | 动态壁纸、小镇窗口、截图工具 | 全部九种 |
| **Windows、Linux** | 用浏览器打开的单个 HTML 文件 | 陪伴的时间和休息 |

```sh
git clone https://github.com/zzzRYT/sprout.git
cd sprout

# Mac（需要 Xcode）
mac/scripts/bundle.sh
open mac/.build/Sprout.app

# Windows、Linux（需要 Node.js 22）：打开 web/dist/sprout.html
node web/build.mjs
```

## 仓库内容

小镇的规则和画面是同一套 JavaScript，由 Mac 应用、浏览器版和官网共用。以下文档为韩语。

|  |  |
| --- | --- |
| [mac/](mac/README.md) | Mac 应用（Swift）和共用引擎 |
| [web/](web/README.md) | 用浏览器打开的单文件小镇 |
| [site/](site/README.md) | 官网 |
| [docs/game.md](docs/game.md) | 小镇的成长方式和所有数值 |
| [docs/decisions/](docs/decisions/README.md) | 做过的决定和理由 |
| [docs/mobile.md](docs/mobile.md) | 暂停开发的 iOS 应用 |

有问题或想法，欢迎在 [Issues](https://github.com/zzzRYT/sprout/issues) 留言。
