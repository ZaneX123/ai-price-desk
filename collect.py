"""从公开页面收集价格快照，按来源保留最近成功结果。"""
import argparse
import time
import concurrent.futures
import html
import json
import math
import os
import re
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from datetime import date, datetime, timezone, timedelta
from html.parser import HTMLParser
from pathlib import Path

OUTPUT = Path(__file__).parent / 'site' / 'catalog.json'
SOURCES = {
    'radar': ('aiprice', 'https://aiprice.io/stock/'),
    'good': ('AI Price Good', 'https://aipricegood.com/'),
    'fee': ('AIFeeRadar', 'https://data.aifeeradar.com/latest.json'),
    'china': ('AI价网（aiprice.club）', 'https://aiprice.club/'),
    'apiPrice': ('AI API Price', 'https://aiapiprice.com/api/index.json'),
    'pick': ('PickAIPlan', 'https://pickaiplan.com/sitemap.xml'),
    'smallMarkets': ('OpenPrice 商家名录', 'https://openprice.club/shops'),
    'regions': ('AI价网（aiprice.club）', 'https://raw.githubusercontent.com/AIprice-club/aiprice/main/data/official-price.json'),
    'relay': ('AI API Price 中转站', 'https://aiapiprice.com/api/relays.json'),
    'open': ('OpenPrice', 'https://www.openprice.cc/card-products'),
    'official': ('官方价索引 · aiprice', 'https://aiprice.io/official/'),
    'api': ('OpenRouter', 'https://openrouter.ai/api/v1/models'),
}
AGENT = 'AIPriceDesk/1.0 (public pricing index)'
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def get(url, agent=AGENT):
    request = urllib.request.Request(url, headers={'User-Agent': agent})
    with OPENER.open(request, timeout=15) as response:
        data = response.read(6_000_001)
    if len(data) > 6_000_000:
        raise ValueError('页面体积超限')
    return data.decode('utf-8')


def allowed(url):
    base = urllib.parse.urljoin(url, '/robots.txt')
    policy = urllib.robotparser.RobotFileParser(base)
    try:
        policy.parse(get(base).splitlines())
    except urllib.error.HTTPError as error:
        if error.code not in (404, 410):
            raise
        policy.parse([])
    return policy


def clean(fragment):
    return ' '.join(html.unescape(re.sub(r'<[^>]*>', '', fragment)).split())


def parts(markup, tag):
    return re.findall(fr'<{tag}\b[^>]*>(.*?)</{tag}>', markup, re.S | re.I)


class Attributes(HTMLParser):
    def __init__(self, tag):
        super().__init__()
        self.tag = tag
        self.items = []

    def handle_starttag(self, tag, attrs):
        if tag == self.tag:
            self.items.append(dict(attrs))


def tags(markup, tag='a'):
    parser = Attributes(tag)
    parser.feed(markup)
    return parser.items


def web_url(url):
    parsed = urllib.parse.urlsplit(url)
    return parsed.scheme in ('https', 'http') and parsed.hostname and not parsed.username


def number(value):
    try:
        result = float(value)
        return result if math.isfinite(result) and result >= 0 else None
    except (ValueError, TypeError):
        return None


def category(product, title):
    value = product + ' ' + title
    if re.search(r'共享|合租|车位|家庭组|席位|拼车', value):
        return '共享／席位'
    if re.search(r'试用|资格|日抛', value):
        return '试用／资格'
    if re.search(r'成品|普号|独享|账密|白号|邮箱|接码', value):
        return '账号／数字服务'
    if re.search(r'代充|直充|充值|开通|兑换|卡密', value):
        return '代充／兑换'
    if re.search(r'中转|逆向|反代|API Key|Access Token|\bRT\b', value, re.I):
        return 'API／授权'
    return '其他交付'


def duration(title):
    token = re.search(r'(?:质保|保修|售后)\s*[：: ]?\s*(首登|[0-9一二三四五六七八九十]+\s*(?:个?月|天|小时|分钟|年))', title)
    return '质保 ' + token[1] if token else ''


def offer(product, title, seller, price, url, evidence, stock=None, seen='',
          term='', warranty='', shop_only=False, expired=False):
    if not all((product, title, seller, url, evidence)) or price is None or not web_url(url):
        return None
    parsed = urllib.parse.urlsplit(url)
    query = urllib.parse.parse_qsl(parsed.query, keep_blank_values=True)
    if any(re.fullmatch(r'(?:access[_-]?)?token|session(?:id)?|auth|password|api[_-]?key|secret|cookie|signature',
                        key, re.I) for key, _ in query):
        return None
    query = [(key, value) for key, value in query if not re.match(r'utm_|ref$|aff$', key, re.I)]
    safe_url = parsed._replace(query=urllib.parse.urlencode(query)).geturl() if parsed.query else url
    return dict(product=product, title=title, seller=seller, price=price, url=safe_url,
                evidence=evidence, kind=category(product, title), stock=stock, seen=seen,
                term=term, warranty=warranty or duration(title), currency='CNY',
                shop_only=shop_only, expired=expired)


def aiprice(page, url, policy):
    data = []
    for row in parts(page, 'tr'):
        cells = [clean(cell) for cell in parts(row, 'td')]
        links = tags(row)
        if len(cells) != 8 or len(links) < 2 or 'data-store' not in links[-1]:
            continue
        item, link = links[0], links[-1]
        if not item.get('href', '').startswith('/stock/'):
            continue
        product = cells[0]
        data.append(offer(product, product, cells[2], number(link.get('data-price')),
                          link.get('href'), url, cells[4] if cells[4].isdigit() else None,
                          cells[6] if cells[6] != '—' else ''))
    return data


def good(page, url, policy):
    paths = dict.fromkeys(a['href'] for a in tags(page)
                          if re.fullmatch(r'/sku/[a-z0-9_-]+/', a.get('href', '')))
    if not paths:
        raise ValueError('找不到公开商品目录')

    def goods(path):
        detail = urllib.parse.urljoin(url, path)
        if not policy.can_fetch(AGENT, detail):
            return [], True
        try:
            content = get(detail)
        except (OSError, ValueError) as error:
            print(path, type(error).__name__)
            return [], True
        match = re.search(r'<h1\b[^>]*>(.*?)</h1>', content, re.S)
        if not match:
            return [], True
        product = clean(match[1])
        items = []
        for fragment in re.findall(r'<a\b[^>]*\bdata-offer(?:\s|=)[^>]*>.*?</a>', content, re.S):
            link = tags(fragment)[0]
            seller = link.get('data-shop')
            if not seller:
                continue
            descriptors = re.findall(r'<span class="sku-meta"[^>]*>(.*?)</span>', fragment, re.S)
            title = clean(descriptors[1]) if len(descriptors) > 1 else product
            stock = re.search(r'库存\s+(\d+)|缺货', clean(fragment))
            status = (stock[1] or '0') if stock else None
            items.append(offer(product, title, seller, number(link.get('data-price')),
                               link.get('href'), detail, status))
        return items, False

    data = []
    failures = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        for items, failed in pool.map(goods, paths):
            data.extend(items)
            failures += failed
    if failures:
        print(f'AI Price Good 子页失败 {failures}/{len(paths)}')
    if failures > len(paths) / 4:
        raise ValueError('目录抓取不完整')
    return data


def public_children(urls, policy, parse, workers=4):
    urls = list(dict.fromkeys(urls))
    if not urls:
        raise ValueError('公开目录为空')

    def read(url):
        if not policy.can_fetch(AGENT, url):
            return None
        try:
            return parse(get(url), url)
        except (OSError, ValueError, KeyError, TypeError) as error:
            print(url, type(error).__name__)
            return None

    result = []
    failures = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for items in pool.map(read, urls):
            if items is None:
                failures += 1
            else:
                result.extend(items)
    if failures:
        print(f'公开子页失败 {failures}/{len(urls)}')
    if failures > len(urls) / 4:
        raise ValueError('公开目录抓取不完整')
    return result


def fee_radar(page, url, policy):
    snapshot_url = json.loads(page)['snapshot_url']
    if not re.fullmatch(r'https://data\.aifeeradar\.com/v1/snapshots/[a-z0-9-]+\.json', snapshot_url):
        raise ValueError('快照链接无效')
    if not policy.can_fetch(AGENT, snapshot_url):
        raise ValueError('快照受 robots.txt 限制')
    data = []
    for product in json.loads(get(snapshot_url))['products']:
        generation = product['snapshot_generated_at']
        age = datetime.now(timezone.utc) - datetime.fromisoformat(generation)
        detail = 'https://aifeeradar.com/products/' + urllib.parse.quote(product['slug'], safe='')
        presets = product.get('presets', [])
        entries = product['top_offers'] + [entry for preset in presets for entry in preset.get('top_offers', [])]
        for item in entries:
            if item.get('currency') != 'CNY':
                continue
            data.append(offer(product['name'], item.get('title'),
                              item.get('source_store_name') or item.get('source_name'),
                              number(item.get('price')), item.get('url'), detail,
                              '0' if item.get('status') == 'out_of_stock' else count_stock(item.get('stock_count')),
                              item.get('last_seen_at') or generation,
                              expired=age.total_seconds() > 7200 or item.get('freshness_status') == 'stale'))
    return data


def count_stock(value):
    return str(value) if isinstance(value, int) and value >= 0 else None


def china_prices(page, url, policy):
    data = []
    for row in parts(page, 'tr'):
        cells = parts(row, 'td')
        if len(cells) != 8:
            continue
        links = tags(row)
        detail = next((a.get('href') for a in links if a.get('class') == 'px-product'), '')
        best = next((a for a in links if a.get('class') == 'px-best'), {})
        product = [clean(value) for value in parts(cells[0], 'b')]
        shops = [clean(value) for value in parts(cells[5], 'b')]
        match = re.search(r'¥([\d,.]+)\s*有货', clean(cells[2]))
        if not match or not product or not shops or not detail.startswith('/market/category/'):
            continue
        if not re.search(r'gemini|gpt|codex|claude|grok|cursor|kiro|muse|AI|midjourney|sora|veo|suno|g[lr]m|deepseek|kimi|文心|即梦|可灵|通义|豆包', product[0], re.I):
            continue
        data.append(offer(product[0], best.get('title'), shops[0], number(match[1].replace(',', '')),
                          best.get('href'), urllib.parse.urljoin(url, detail), seen=clean(cells[6])))
    return data


def api_price(page, url, policy):
    catalog = json.loads(page)['sku_pages']
    pages = {value['data_url']: value['page_url'] for value in catalog.values()
             if re.fullmatch(r'https://aiapiprice\.com/data/[a-z0-9-]+\.json', value['data_url'])}

    def parse(body, feed):
        product = json.loads(body)
        data = []
        for item in product['offers']:
            if item.get('status') not in ('in', 'low', 'out', 'mid') or not item.get('url'):
                continue
            target = item['url']
            shop_only = target.rstrip('/') == (item.get('shop_url') or '').rstrip('/')
            warranty = item.get('warranty') or ''
            warranty = '' if warranty in ('未标注', '未标注质保', '-', 'unknown', '无', '无质保') else '质保 ' + warranty
            data.append(offer(product['name'], item.get('raw'), item.get('shop'), number(item.get('price')),
                              target, pages[feed], '0' if item['status'] == 'out' else count_stock(item.get('stock_n')),
                              item.get('last_seen') or '', term=item.get('dur') or '', warranty=warranty,
                              shop_only=shop_only))
        return data

    return public_children(pages, policy, parse)


def pick_plan(page, url, policy):
    pages = re.findall(r'<loc>(https://pickaiplan\.com/memberships/[a-z0-9_]+/)</loc>', page)

    def parse(body, detail):
        data = []
        for island in tags(body, 'astro-island'):
            props = json.loads(island.get('props') or '{}')
            if 'listings' not in props or 'productName' not in props:
                continue
            product = props['productName'][1]
            for _, listing in props['listings'][1]:
                item = {key: value[1] for key, value in listing.items() if isinstance(value, list) and len(value) == 2}
                if item.get('currency') != 'CNY':
                    continue
                data.append(offer(product, item.get('title'), item.get('shopName'), number(item.get('price')),
                                  item.get('url'), detail, '0' if item.get('stock') == 'out_of_stock' else None,
                                  item.get('capturedAt') or '', term=item.get('termRaw') or '',
                                  warranty=item.get('warrantyNote') or ''))
        return data

    return public_children(pages, policy, parse, workers=2)


def small_market_shops(page, url, policy):
    mapped_shops = {}
    groups = {}
    for row in parts(page, 'tr'):
        cells = parts(row, 'td')
        links = tags(row)
        if not cells or not links:
            continue
        href = links[0].get('href', '')
        if len(cells) < 3 or not re.fullmatch(r'/shops/[a-z0-9-]+', href):
            continue
        count = number(clean(cells[2]))
        platform = clean(cells[1])
        if count and platform in ('链动小铺', '16688', '云猫寄售', '自建站', '卡密小店', '电子小铺'):
            groups.setdefault(platform, []).append((count, href, clean(cells[0])))

    # 每个平台保留常看店铺，其余店铺按北京时间每天轮换一组。
    rotating = set()
    day = datetime.now(timezone(timedelta(hours=8))).date().toordinal()
    for shops in groups.values():
        ranked = sorted(shops, reverse=True)
        others = sorted(ranked[12:], key=lambda shop: shop[1])
        daily = [others[(day * 5 + i) % len(others)] for i in range(min(5, len(others)))]
        rotating.update(urllib.parse.urljoin(url, href) for _, href, _ in daily)
        for _, href, seller in ranked[:12] + daily:
            mapped_shops[urllib.parse.urljoin(url, href)] = seller

    def parse(body, detail):
        time.sleep(1)
        data = []
        for row in parts(body, 'tr'):
            cells = parts(row, 'td')
            link = next((item for item in tags(row) if item.get('class') == 'product-link'), {})
            target = link.get('href')
            if len(cells) != 5 or not target:
                continue
            host = urllib.parse.urlsplit(target).hostname or ''
            if not host or '.' not in host or not target.startswith('https://'):
                continue
            label = re.search(r'<a\b[^>]*class="product-link"[^>]*>(.*?)</a>', cells[0], re.S)
            price = re.fullmatch(r'CNY\s*([\d,.]+)', clean(cells[1]))
            if not label or not price:
                continue
            title = clean(label[1])
            if not re.search(r'GPT|Codex|Claude|Gemini|Grok|Cursor|Muse|Trae|AI|谷歌云|千问|Kimi|即梦|Suno|DeepSeek|令牌|Token|可灵|Kling|海螺|剪映|Sora|Veo|Runway|Midjourney|豆包|智谱|Kiro|Qoder|Perplexity|反重力|Antigravity|NotebookLM|Lovable|Windsurf|Copilot|Canva|Figma|Notion|Capcut|Minimax|Qwen|ElevenLabs|HeyGen|Flow|Nano Banana', title, re.I):
                continue
            inventory = clean(cells[2])
            stock = inventory if inventory.isdigit() else '0' if '缺货' in inventory else None
            data.append(offer(title, title, mapped_shops[detail], number(price[1].replace(',', '')),
                              target, detail, stock, clean(cells[4])))
        return data

    rows = public_children(mapped_shops, policy, parse, workers=2)
    for row in rows:
        if row and row['evidence'] in rotating:
            row['rotating'] = True
    return rows


def regional_prices(page, url, policy):
    data = []
    for plan in json.loads(page)['items']:
        price = number(plan.get('cheapest_cny'))
        if not price or not plan.get('cheapest_region') or not plan['url'].startswith('https://aiprice.club/official-price/'):
            continue
        data.append(dict(product=plan['plan'], title=plan['cheapest_region'], seller='地区参考',
                         price=price, currency='CNY', kind='地区参考', url=plan['url'],
                         evidence='https://aiprice.club/', seen=plan['date'], us=plan.get('us_price')))
    return data


def api_relays(page, url, policy):
    data = []
    for station in json.loads(page)['stations']:
        price = number(station.get('topup_ratio'))
        domain = station.get('domain') or ''
        if price is None or price <= 0 or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9.-]+\.[A-Za-z]{2,}', domain):
            continue
        ratios = {label: number(station.get(key)) for label, key in
                  [('GPT', 'chatgpt_ratio'), ('Claude', 'claude_ratio'), ('Gemini', 'gemini_ratio')]}
        data.append(dict(product=station['station'], title=domain, seller=domain, price=price,
                         currency='CNY', kind='中转充值', url='https://' + domain,
                         evidence=station.get('url') or url, ratios=ratios,
                         seen=station.get('collected_at') or '', models=station.get('model_count')))
    return data


def openprice(page, url, policy):
    data = []
    for row in parts(page, 'tr'):
        cells = [clean(cell) for cell in parts(row, 'td')]
        links = tags(row)
        if len(cells) != 6 or not links or not cells[2].startswith('¥'):
            continue
        href = links[-1].get('href', '')
        if not href.startswith('/card-products/'):
            continue
        price = number(cells[2].lstrip('¥').replace(',', ''))
        if price is not None:
            data.append(dict(product=cells[1], title=cells[1], price=price, currency='CNY',
                             seller='', stock=None, seen=cells[4], kind='平台行情',
                             count=cells[3], url=urllib.parse.urljoin(url, href), evidence=url))
    return data


def official(page, url, policy):
    data = []
    for row in parts(page, 'tr'):
        cells = [clean(cell) for cell in parts(row, 'td')]
        links = tags(row)
        if len(cells) != 7 or not links:
            continue
        href = links[-1].get('href', '')
        match = re.fullmatch(r'(US\$|S\$|\$|¥|￥)\s*([\d,.]+)', cells[2])
        if not web_url(href) or (not match and cells[2] != '免费'):
            continue
        price = number(match[2].replace(',', '')) if match else 0
        if price is None:
            continue
        currency = {'S$': 'SGD', '¥': 'CNY', '￥': 'CNY'}.get(match[1], 'USD') if match else 'USD'
        product = ' '.join(cells[:2])
        data.append(dict(product=product, title=product, seller=cells[0], price=price,
                         currency=currency, period=cells[3], kind='官方订阅', url=href, evidence=url))
    return data


def api(page, url, policy):
    data = []
    for item in json.loads(page)['data']:
        key = item['id']
        architecture = item.get('architecture', {})
        if not all('text' in architecture.get(field, []) for field in ('input_modalities', 'output_modalities')):
            continue
        pricing = item.get('pricing', {})
        input_price = number(pricing.get('prompt'))
        output_price = number(pricing.get('completion'))
        if input_price is None or output_price is None or '/' not in key:
            continue
        data.append(dict(product=item['name'], title=key, seller='OpenRouter',
                         price=round(input_price * 1_000_000, 8),
                         output=round(output_price * 1_000_000, 8), currency='USD',
                         kind='API 按量', url='https://openrouter.ai/' + urllib.parse.quote(key, safe='/:'), evidence=url))
    return data


def collect(source, old):
    label, url = SOURCES[source]
    attempt = now()
    try:
        policy = allowed(url)
        if not policy.can_fetch(AGENT, url):
            raise ValueError('robots.txt 限制')
        adapter = {'radar': aiprice, 'good': good, 'open': openprice, 'official': official, 'api': api,
                   'fee': fee_radar, 'china': china_prices, 'apiPrice': api_price, 'pick': pick_plan,
                   'smallMarkets': small_market_shops, 'regions': regional_prices, 'relay': api_relays}[source]
        items = [item for item in adapter(get(url), url, policy) if item]
        prior_count = len(old.get('items', []))
        if not items or len(items) < prior_count * 0.45:
            raise ValueError('返回数据过少')
        entry = dict(items=items, checked=attempt, state='ok')
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f'{label} 更新失败 · {type(error).__name__}: {error}')
        entry = dict(items=old.get('items', []), checked=old.get('checked'), state='stale')
    print(f"{label}: {len(entry['items'])} / {entry['state']}")
    return dict(label=label, url=url, attempted=attempt, **entry)


def due(checked, minutes):
    try:
        age = datetime.now(timezone.utc) - datetime.fromisoformat(checked)
        return age.total_seconds() < 0 or age >= timedelta(minutes=minutes)
    except (TypeError, ValueError):
        return True


def refresh(key, old, scheduled):
    # 单页快查，多页来源错开刷新，沿用快照时保留原时间和失败标记。
    interval = {'radar': 0, 'fee': 0, 'china': 0, 'open': 0, 'good': 55}.get(key, 170)
    if scheduled and old.get('items') and not due(old.get('attempted') or old.get('checked'), interval):
        return old
    return collect(key, old)


def exchange(old):
    if old and not due(old.get('checked'), 360):
        return old
    try:
        rows = json.loads(get('https://api.frankfurter.dev/v2/rates?base=USD&quotes=CNY,SGD'))
        quotes = {r['quote']: r for r in rows if r['base'] == 'USD'}
        cny, sgd = (float(quotes[k]['rate']) for k in ('CNY', 'SGD'))
        day = date.fromisoformat(quotes['CNY']['date'])
        if quotes['SGD']['date'] != day.isoformat() or not (0 < cny < 100 and 0.01 < sgd < 100):
            raise ValueError('汇率日期或数值异常')
        return dict(date=day.isoformat(), checked=now(), USD=cny, SGD=round(cny / sgd, 8))
    except (KeyError, ValueError, TypeError, OSError) as error:
        print('汇率暂未更新', type(error).__name__)
        return old


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--previous', type=Path, help='上次部署的报价快照')
    parser.add_argument('--scheduled', action='store_true', help='按来源的刷新间隔采集')
    args = parser.parse_args()
    rates = {}
    previous = {}
    for path in (OUTPUT, args.previous):
        if not path or not path.is_file():
            continue
        snapshot = json.loads(path.read_text(encoding='utf-8'))
        if snapshot.get('rates', {}).get('checked', '') > rates.get('checked', ''):
            rates = snapshot['rates']
        for key, entry in snapshot['sources'].items():
            current = previous.get(key, {})
            if not current or (entry.get('checked') or '') > (current.get('checked') or ''):
                previous[key] = entry
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        fx = pool.submit(exchange, rates)
        results = dict(zip(SOURCES, pool.map(lambda key: refresh(key, previous.get(key, {}), args.scheduled), SOURCES)))
        rates = fx.result()
    if not any(entry['state'] == 'ok' for entry in results.values()):
        raise SystemExit('数据源全部失败，保留原快照')
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT.with_suffix('.tmp')
    temporary.write_text(json.dumps(dict(generated=now(), rates=rates, sources=results),
                                   ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    os.replace(temporary, OUTPUT)


if __name__ == '__main__':
    main()

