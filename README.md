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

- 商家报价来自 [aiprice](https://aiprice.io/stock/) 及 [AI Price Good](https://aipricegood.com/)，采集公开页面中带原商品链接的记录。应用合并重复商品链接，按交付方式筛选。商品名称、库存和售后为来源公布的信息，结算时以商家页面为准。
- 平台行情来自 [OpenPrice](https://www.openprice.cc/card-products/)，保留公开分类的起价、在售渠道数和分类页地址。
- 官方订阅报价来自 [aiprice 官方价索引](https://aiprice.io/official/)，每条带厂商官网，保留原币和账期。
- 模型 API 来自 [OpenRouter 定价目录](https://openrouter.ai/docs/api/api-reference/models/get-models)，显示每百万文本 Token 的输入、输出价。范围由公开目录决定。
- 数据页同时列采集时间和源站标注时间。商家真实成交价、实际库存及商品交付由商家核实。

## 托管和安装

仓库附带 GitHub Pages Actions 配置。启用 Pages 时选择 GitHub Actions，首次发布后把站点的 `catalog.json` 完整网址设置为仓库变量 `CATALOG_URL`，以便下一次从线上快照继续更新。工作流每三小时运行，具体触发时间受 GitHub 调度影响。GitHub Free 的 Pages 需公开仓库。

在 iPhone 的 Safari 打开部署后的 HTTPS 地址，点分享，选「添加到主屏幕」，打开「作为网页 App 打开」，再点「添加」。首次联网加载后，网页可离线浏览最近缓存的报价。 [Apple 安装说明](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27)

