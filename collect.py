"""从公开页面收集价格快照，按来源保留最近成功结果。"""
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
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

OUTPUT = Path(__file__).parent / 'site' / 'catalog.json'
SOURCES = {
    'radar': ('aiprice', 'https://aiprice.io/stock/'),
    'good': ('AI Price Good', 'https://aipricegood.com/'),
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
    if re.search(r'成品|普号|独享|账密|账号|邮箱|接码', product):
        return '账号／数字服务'
    if re.search(r'代充|直充|充值|开通|兑换|卡密', value):
        return '代充／兑换'
    return '其他交付'


def duration(title):
    token = re.search(r'(?:质保|保修|售后)\s*[：: ]?\s*(首登|[0-9一二三四五六七八九十]+\s*(?:个?月|天|小时|分钟|年))', title)
    return '质保 ' + token[1] if token else ''


def offer(product, title, seller, price, url, evidence, stock=None, seen=''):
    if not all((product, title, seller, url, evidence)) or price is None or not web_url(url):
        return None
    return dict(product=product, title=title, seller=seller, price=price, url=url,
                evidence=evidence, kind=category(product, title), stock=stock, seen=seen,
                warranty=duration(title), currency='CNY')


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
        adapter = {'radar': aiprice, 'good': good, 'open': openprice, 'official': official, 'api': api}[source]
        items = [item for item in adapter(get(url), url, policy) if item]
        prior_count = len(old.get('items', []))
        if not items or len(items) < prior_count * 0.45:
            raise ValueError('返回数据过少')
        entry = dict(items=items, checked=attempt, state='ok')
    except (OSError, ValueError, KeyError) as error:
        print(f'{label} 更新失败 · {type(error).__name__}: {error}')
        entry = dict(items=old.get('items', []), checked=old.get('checked'), state='stale')
    print(f"{label}: {len(entry['items'])} / {entry['state']}")
    return dict(label=label, url=url, attempted=attempt, **entry)


def main():
    previous = json.loads(OUTPUT.read_text(encoding='utf-8'))['sources'] if OUTPUT.exists() else {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        results = dict(zip(SOURCES, pool.map(lambda key: collect(key, previous.get(key, {})), SOURCES)))
    if not any(entry['state'] == 'ok' for entry in results.values()):
        raise SystemExit('数据源全部失败，保留原快照')
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT.with_suffix('.tmp')
    temporary.write_text(json.dumps(dict(generated=now(), sources=results),
                                   ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    os.replace(temporary, OUTPUT)


if __name__ == '__main__':
    main()

