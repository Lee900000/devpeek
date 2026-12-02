# Chrome 应用商店上架资料（逐页照填）

## 一、文件包
上传 `devpeek-extension-1.4.1-release.zip`

## 二、商品详情

### 说明（整段复制）
DevPeek 开发者预览器：把开发中常见的文件拖进浏览器就能看，文件在本机处理。

支持格式
• Markdown：代码高亮、目录、Mermaid 图表、编辑、演示模式、导出
• 接口 Mock 文件：场景与字段说明卡片
• JSON、SQL、YAML、TOML、ENV 等配置与脚本文件
• Excalidraw：画布预览与文字定位，内置开源 Excalidraw 编辑器（MIT），支持保存
• PDF、HTML、图片
• XMind 思维导图
• 计算本（.slvr）：边写算式边出结果
• Excel（xlsx）与 CSV

使用方法
1. 安装后在扩展详情页开启“允许访问文件网址”
2. 点扩展图标打开查看器后拖入文件；本地 Markdown、JSON、XMind、Excalidraw、表格等直接拖进 Chrome 也会自动展示
3. 网页上的 .md 链接会自动排版显示

隐私：没有账号、统计或广告代码，开发者不收集你的文件和个人信息。

### 其他字段
| 字段 | 填写 |
|---|---|
| 类别 | 开发者工具 |
| 语言 | 中文（简体） |
| 商店图标 | store-icon-128.png |
| 屏幕截图 | screenshot-1 … screenshot-5（5 张，1280×800） |
| 小型宣传图块 | promo-small-440x280.jpg |
| 顶部宣传图块（选填） | promo-marquee-1400x560.jpg |
| 首页网址 | https://lee900000.github.io/devpeek/about.html |
| 支持网址 | https://lee900000.github.io/devpeek/help.html |

## 三、隐私权

### 单一用途
在浏览器中打开并展示本地文件及网页上的 Markdown 文档（含对 Excalidraw 图的查看与编辑）。

### 需请求 webNavigation 的理由
用户在浏览器中打开或拖入本地 Markdown、JSON、配置、XMind、Excalidraw、表格等文件时，扩展需要得知这次导航，并把该标签页切换到扩展的查看器。只处理 file:// 地址，不记录浏览历史。

### 需请求主机权限的理由
file:///*：读取用户打开、拖入或输入路径指定的本地文件以便展示。
网页上以 .md、.markdown、.mdown、.mkd、.mdx 结尾的地址：内容脚本把 Markdown 原文渲染为排版页面。

### 远程代码
选“否，我并未使用远程代码”。脚本与字体都打包在扩展内。

### 数据使用
各数据类型均不勾选（开发者不收集任何数据）。三项合规声明需由你本人阅读后勾选。

### 隐私权政策网址
https://lee900000.github.io/devpeek/privacy.html

## 四、分发
可见性建议：不公开列出（自用）或公开。费用：免费。

## 五、测试说明（给审核人员）
无需账号。安装后在扩展详情页开启“允许访问文件网址”，然后点扩展图标，在打开的页面拖入任意 .md、.json、.excalidraw 文件即可验证。

## 提交前
上面三个网址要在仓库改名并推送后才能访问。
