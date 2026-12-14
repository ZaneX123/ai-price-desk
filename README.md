# 价签

AI 虚拟商品比价网页应用。公开网页和价格目录由标准库 Python 抓取，浏览器直接读取报价快照。没有数据库、模型调用或付费依赖。

## 本机运行

在项目根目录执行：

```powershell
python collect.py
python -m http.server 8765 --bind 127.0.0.1 --directory site
```

在电脑浏览器打开 [本机预览](http://127.0.0.1:8765/)。运行采集程序会原子替换快照。某来源失败时，会沿用该来源上次成功的条目和时间。超过九小时的来源会显示旧快照。

本机已启用 Windows 计划任务 `AI Price Desk - Refresh`，每三小时以当前用户身份尝试刷新一次。电脑关机期间暂停，重新登录后由任务计划程序补跑。

## 收录口径

- 商家报价汇总 [aiprice](https://aiprice.io/stock/)、[AI Price Good](https://aipricegood.com/)、[AIFeeRadar 公开快照](https://aifeeradar.com/price-radar-api.md)、[AI价网（aiprice.club）](https://aiprice.club/)、[AI API Price 品类接口](https://aiapiprice.com/skill) 、[PickAIPlan](https://pickaiplan.com/subscriptions/) 和 [OpenPrice 的商家名录](https://openprice.club/shops)。应用按公开商品链接去重，可按交易平台和交付方式筛选；仅有店铺入口的报价按店铺和商品名去重，并标明「到店查商品」。商品名称、库存和售后为来源公布的信息，结算时以商家页面为准。
- 平台行情来自 [OpenPrice](https://www.openprice.cc/card-products/)，保留公开分类的起价、在售渠道数和分类页地址。
- 官方订阅报价来自 [aiprice 官方价索引](https://aiprice.io/official/)，每条带厂商官网，保留原币和账期。
- 模型 API 来自 [OpenRouter 定价目录](https://openrouter.ai/docs/api/api-reference/models/get-models)，显示每百万文本 Token 的输入、输出价。范围由公开目录决定。另列 [AI API Price 中转站](https://aiapiprice.com/api-transit) 的公开充值比与模型族倍率。
- 数据页同时列采集时间和源站标注时间。商家真实成交价、实际库存及商品交付由商家核实。

「下次续费」按原始标题筛选 Google AI Pro 代充和 ChatGPT Plus 已接码成品号。报价只代表商家描述。日期、预算、对比和收藏保存在当前浏览器。避坑指南与提示使用本地文字规则，无法验证店铺信用。商家名录按平台保留商品较多的前 12 家，每天再轮换最多 5 家。点「逛小店」可看轮换报价，样本不是全网清单。地区参考来自 [AI价网（aiprice.club）](https://aiprice.club/) 的 [公开价格数据](https://github.com/AIprice-club/aiprice)，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用其地区折算价格。

## 托管和安装

仓库附带 GitHub Pages Actions 配置。启用 Pages 时选择 GitHub Actions。工作流从已部署的网站取最近快照作为更新基线，计划在每小时第 17 和 47 分钟运行，部分单页每次查，多页来源约 1 至 3 小时查一次，每周在仓库保存一次新快照。具体触发时间受 GitHub 调度影响。GitHub Free 的 Pages 需公开仓库。

在 iPhone 的 Safari 打开部署后的 HTTPS 地址，点分享，选「添加到主屏幕」，打开「作为网页 App 打开」，再点「添加」。主屏幕已有图标时直接联网重开，在「下次续费 → 日期和预算」保存到期日。日期只保存在当前浏览器，换设备时可复制日期再粘贴导入。首次联网加载后，网页可离线浏览最近缓存的报价。 [Apple 安装说明](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27)


人民币估价采用 [Frankfurter](https://frankfurter.dev/) 同日的美元对人民币、美元对新加坡元参考汇率，每六小时检查，超过七天只展示原币。汇率日期见顶部更新时间。点击「检查更新」获取已发布的报价，回到前台也会检查（间隔至少五分钟）。更新页面脚本和样式时同步调整 index.html 与 sw.js 的资源版本和缓存名称。
