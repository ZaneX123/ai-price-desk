'use strict';

const element = id => document.getElementById(id);
const tabs = {
  market: ['商家报价', '价格为单份挂牌价。有效期、质保和交付条件见原商品。', ['radar', 'good', 'fee', 'china', 'apiPrice', 'pick', 'smallMarkets']],
  official: ['官方订阅', '按原币和账期显示，地区、税费及优惠以官网为准。', ['official']],
  api: ['模型 API', 'OpenRouter 每百万文本 Token 报价，其他用量按源站规则计费。', ['api']],
  open: ['平台行情', 'OpenPrice 公开分类页的在售起价及渠道数。', ['open']],
};
const stamp = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit',
  minute: '2-digit', hourCycle: 'h23',
});
const query = element('search');
const kind = element('kind');
const sourceFilter = element('market-source');
const apiView = element('api-view');
const platformFilter = element('platform');
const marketplaceLabels = ['16688 卡网', '链动小铺', '云猫寄售', '卡密小店', '电子小铺', '独立商家'];
const sort = element('sort');
const stock = element('available');
const results = element('results');
const dialog = element('source-dialog');
const marketGroups = ['代充／兑换', '账号／数字服务', '共享／席位', '试用／资格', 'API／授权', '其他交付'];
const itemLimit = 30;
const commonProducts = [/codex/i, /chatgpt plus|gpt plus|^plus/i, /claude pro/i, /gemini pro/i];

function productOrder(value) {
  const rank = commonProducts.findIndex(pattern => pattern.test(value));
  return rank < 0 ? commonProducts.length : rank;
}
let catalog;
let currentTab = 'market';
let limit = itemLimit;

function node(tag, content, css) {
  const item = document.createElement(tag);
  if (content != null) item.textContent = content;
  if (css) item.className = css;
  return item;
}
function safeLink(url, label, css) {
  try {
    const target = new URL(url);
    if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password) return node('span', label);
    const link = node('a', label, css);
    link.href = target.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  } catch {
    return node('span', label);
  }
}
function time(value) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? stamp.format(date) : '尚无快照';
}
function money(value, currency) {
  return ({USD: 'US$', CNY: '¥', SGD: 'S$'}[currency] ?? currency + ' ') + value.toLocaleString('zh-CN', {maximumFractionDigits: 8});
}
function marketplace(value) {
  const host = new URL(value).hostname.replace(/^www\./, '');
  if (/^16688\.(?:com\.cn|store|cc)$/.test(host)) return marketplaceLabels[0];
  if (/(?:^|\.)(?:wzyp|ldxp)\.cn$/.test(host)) return marketplaceLabels[1];
  if (/(?:^|\.)catfk\.com$/.test(host)) return marketplaceLabels[2];
  if (/(?:^|\.)kmdian\.com$/.test(host)) return marketplaceLabels[3];
  if (/(?:^|\.)dzxp\.me$/.test(host)) return marketplaceLabels[4];
  return marketplaceLabels[5];
}
function canonicalUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, '').replace(/^16688\.(com\.cn|store|cc)$/, '16688')
      .replace(/^(?:pay\.)?(?:ldxp|wzyp)\.cn$/, 'wzyp.cn');
    for (const key of Array.from(url.searchParams.keys())) {
      if (/^(utm_|ref$|aff$)/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return host + url.pathname.replace(/\/$/, '') + url.search;
  } catch {
    return value;
  }
}
function outdated(source) {
  return !source.checked || source.state !== 'ok' || Date.now() - new Date(source.checked).getTime() > 9 * 3600000;
}
function getRows(keys) {
  const rows = new Map();
  for (const key of keys) {
    const source = catalog.sources[key];
    if (!source || (sourceFilter.value && currentTab === 'market' && key !== sourceFilter.value)) continue;
    for (const item of source.items) {
      const urlKey = canonicalUrl(item.url);
      const id = currentTab === 'market' ? urlKey + (item.shop_only ? '|' + item.title : '') : item.product + '|' + item.url;
      const platform = currentTab === 'market' ? marketplace(item.url) : '';
      if (platform && platformFilter.value && platform !== platformFilter.value) continue;
      const old = rows.get(id);
      const stale = outdated(source) || Boolean(item.expired);
      if (old && ((!old.stale && stale) ||
          (old.stale === stale && old.checked > source.checked) ||
          (old.stale === stale && old.source === key && old.title.length >= item.title.length))) continue;
      rows.set(id, {...item, source: key, checked: source.checked, label: source.label, platform, stale});
    }
  }
  return [...rows.values()];
}
function card(item) {
  const wrap = node('article', null, 'card');
  const meta = node('div', null, 'meta');
  meta.append(node('span', item.kind, 'pill'));
  if (item.seller) meta.append(node('span', item.seller));
  if (item.platform) meta.append(node('span', item.platform, 'platform-label'));
  if (item.stale) meta.append(node('span', '旧快照'));
  wrap.append(meta, node('h3', item.product));
  if (item.title !== item.product) wrap.append(node('p', item.title, 'title'));
  const price = node('div', (currentTab === 'open' ? '起 ' : '') + money(item.price, item.currency), 'price');
  if (item.output != null) price.append(node('small', ' 输入 / ' + money(item.output, item.currency) + ' 输出'));
  if (item.ratios) price.append(node('small', ' / $1 站内额度'));
  if (item.period) price.append(node('small', ' / ' + item.period));
  wrap.append(price);
  const extras = [];
  if (currentTab === 'market') {
    extras.push(item.stock === '0' ? '缺货' : item.stock ? '库存 ' + item.stock : '库存数量未公开');
    if (item.term) extras.push(item.term);
    if (item.warranty) extras.push(item.warranty);
  }
  if (item.ratios) {
    for (const [model, ratio] of Object.entries(item.ratios)) {
      if (ratio != null) extras.push(model + ' ' + ratio + '×');
    }
    if (item.models) extras.push(item.models + ' 个模型');
  }
  if (item.count) extras.push('来源标注 ' + item.count + ' 个在售渠道');
  if (item.seen) extras.push('来源标注 ' + (/(?:Z|[+-]\d{2}:\d{2})$/.test(item.seen) ? time(item.seen) : item.seen));
  extras.push('采集 ' + time(item.checked));
  wrap.append(node('p', extras.join(' · '), 'evidence'));
  const links = node('div', null, 'card-actions');
  const name = {market:'打开商家商品', official:'查看官方定价', api:'查看模型', open:'查看分类报价'};
  links.append(safeLink(item.evidence, item.label + ' ↗'), safeLink(item.url, (item.shop_only ? '到店查商品' : item.ratios ? '查看中转站' : name[currentTab]) + ' ↗', 'primary'));
  wrap.append(links);
  return wrap;
}
function render() {
  if (!catalog) return;
  const [heading, description, keys] = currentTab === 'api' && apiView.value === 'relay'
    ? ['API 中转站', '充值比是购入 1 美元站内额度的人民币价格。各模型实际消耗还取决于站点倍率。', ['relay']]
    : tabs[currentTab];
  const terms = query.value.toLowerCase().trim().split(/\s+/u).filter(Boolean);
  let rows = getRows(keys).filter(item => {
    const searchable = [item.product, item.title, item.seller, item.label, item.kind, item.platform, item.url].join(' ').toLowerCase();
    return terms.every(term => term.startsWith('-') && term.length > 1 ? !searchable.includes(term.slice(1)) : searchable.includes(term))
      && (currentTab !== 'market' || ((!stock.checked || item.stock !== '0') && (!kind.value || item.kind === kind.value)));
  });
  rows.sort((a, b) => Number(a.stale) - Number(b.stale) ||
    (sort.value !== 'match' ? a.currency.localeCompare(b.currency) || (sort.value === 'high' ? b.price - a.price : a.price - b.price)
      : (!terms.length && currentTab === 'market' ? productOrder(a.product) - productOrder(b.product) : 0) || a.product.localeCompare(b.product, 'zh-CN') || a.price - b.price));
  element('list-title').textContent = heading;
  element('description').textContent = description;
  element('filters').hidden = currentTab !== 'market';
  element('api-filters').hidden = currentTab !== 'api';
  element('result-count').textContent = rows.length ? rows.length + ' 条结果' : '0 条结果';
  const stale = keys.filter(key => catalog.sources[key] && outdated(catalog.sources[key])).map(key => catalog.sources[key].label);
  const notice = element('notice');
  notice.hidden = stale.length === 0;
  notice.textContent = stale.length ? stale.join('、') + ' 暂无近期快照。旧报价已标明。' : '';
  results.replaceChildren(...(rows.length ? rows.slice(0, limit).map(card) :
    [node('p', '暂无匹配报价，可以换关键词或调整筛选。', 'empty')]));
  element('more').hidden = rows.length <= limit;
}
function reset() {
  limit = itemLimit;
  render();
}
function showSources() {
  const details = node('ul');
  for (const source of Object.values(catalog?.sources ?? {})) {
    const row = node('li');
    row.append(safeLink(source.url, source.label + ' ↗'), node('div',
      source.items.length + ' 条原始记录 · ' + time(source.checked) + (outdated(source) ? ' · 数据待更新' : '')));
    details.append(row);
  }
  element('source-list').replaceChildren(details);
  dialog.showModal();
}
for (const value of marketGroups) {
  const option = node('option', value);
  option.value = value;
  kind.append(option);
}
element('tabs').addEventListener('click', event => {
  const tab = event.target.closest('[data-tab]');
  if (!tab) return;
  currentTab = tab.dataset.tab;
  for (const button of element('tabs').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button === tab));
  reset();
});
element('search-form').addEventListener('submit', event => { event.preventDefault(); reset(); });
query.addEventListener('input', reset);
for (const control of [kind, sourceFilter, platformFilter, apiView, sort, stock]) control.addEventListener('change', reset);
document.querySelector('.quick').addEventListener('click', event => {
  if (event.target.tagName !== 'BUTTON') return;
  query.value = event.target.textContent;
  reset();
});
element('more').addEventListener('click', () => {
  const next = limit;
  limit += itemLimit;
  render();
  const link = results.children[next]?.querySelector('a');
  link?.focus();
});
element('sources').addEventListener('click', showSources);

fetch('./catalog.json', {cache: 'no-cache'}).then(response => {
  if (!response.ok) throw new Error('没有报价快照');
  return response.json();
}).then(data => {
  catalog = data;
  const platforms = new Set();
  for (const key of tabs.market[2]) {
    const source = data.sources[key];
    if (!source?.items.length) continue;
    const option = node('option', source.label);
    option.value = key;
    sourceFilter.append(option);
    for (const item of source.items) {
      platforms.add(marketplace(item.url));
    }
  }
  for (const name of marketplaceLabels.filter(label => platforms.has(label))) {
    const option = node('option', name);
    option.value = name;
    platformFilter.append(option);
  }
  element('updated').textContent = '快照生成 ' + time(data.generated) + ' · 北京时间';
  render();
}).catch(() => {
  element('result-count').textContent = '报价快照读取失败';
  results.replaceChildren(node('p', '请在联网后重新打开应用。', 'empty'));
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

