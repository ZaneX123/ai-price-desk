'use strict';

const element = id => document.getElementById(id);
const stamp = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit',
  minute: '2-digit', hourCycle: 'h23'
});
const marketplaceLabels = ['16688 卡网', '链动小铺', '云猫寄售', '卡密小店', '电子小铺', '独立商家'];
function node(tag, content, css) {
  const item = document.createElement(tag);
  if (content != null) item.textContent = content;
  if (css) item.className = css;
  return item;
}
function safeLink(url, label, css) {
  try {
    const target = new URL(url);
    if (target.protocol !== 'https:' || target.username || target.password) return node('span', '链接不可用');
    const link = node('a', label, css);
    link.href = target.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  } catch {
    return node('span', '链接不可用');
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

const brands = [
  ['ChatGPT','openai',/chatgpt|\bgpt\b|openai|^plus\b/i],
  ['Claude','claude',/claude|克劳德/i],
  ['Gemini','gemini',/gemini|谷歌会员|google ai/i],
  ['Codex','codex',/codex/i],
  ['Cursor','cursor',/cursor/i],
  ['Grok','grok',/grok/i],
  ['Kimi','kimi',/kimi/i],
  ['DeepSeek','deepseek',/deepseek/i],
  ['可灵','kling',/可灵|kling/i],
  ['Midjourney','midjourney',/midjourney|\bmj\b/i],
  ['Suno','suno',/suno/i],
  ['Notion','notion',/notion/i],
  ['Kiro','kiro',/kiro/i],
  ['Muse','muse',/muse/i],
  ['千问','qwen',/qwen|千问/i],
  ['豆包','doubao',/豆包|doubao/i],
  ['Trae','trae',/trae/i],
  ['Perplexity','perplexity',/perplexity/i],
  ['Google','google',/google|谷歌|gmail/i]
];
const marketKeys = ['radar','good','fee','china','apiPrice','pick','smallMarkets'];
const sections = {
  market: ['商家报价', ''],
  official: ['官网订阅', '官网价格按原币显示。账期、地区和税费以官方结算页为准。'],
  api: ['模型单价', '适合用软件调用模型。价格按每百万个文字单位（Token）计算，输入和输出分别收费。'],
  relay: ['第三方中转', '下方价格为购买 1 美元站内额度所需的人民币。模型倍率还会影响实际扣费。'],
  open: ['平台起价', '这里只显示分类起价和在售渠道数，实际商品请查商家报价。'],
  regions: ['地区参考', '海外地区低价折算成人民币，仅供参考。购买前确认自己符合当地账号及付款要求。']
};
const categories = {
  '写代码': /codex|cursor|编程|claude.?code|kiro|trae|copilot|windsurf|qoder|反重力|antigravity/i,
  '画图视频': /即梦|生图|绘画|视频|midjourney|可灵|kling|banana|runway|sora|veo|剪映|海螺|capcut|豆包|绘图/i,
  '音乐音频': /suno|音乐|语音|elevenlabs|音频|配音/i,
  '办公学习': /notion|perplexity|office|wps|canva|notebooklm|教育|论文|翻译|office|figma/i
};
const query = element('search');
const sheet = element('sheet');
const body = element('sheet-body');
const results = element('results');
const sort = element('sort');
const filterDefaults = {platform:'',source:'',kind:'',max:'',stock:true,hide:false,direct:false,category:'',plan:''};
const saved = new Set(loadList('saved'));
const compare = new Set(loadList('compare'));
const items = new Map();
const listings = new Map();
const bySource = new Map();
const all = [];
let filters = {...filterDefaults};
let catalog;
let section = 'market';
let page = 'shop';
let limit = 24;
let timer;
let scrollPosition = 0;
let temporaryStorage = false;

function loadList(key) {
  try {
    const list = JSON.parse(localStorage.getItem('price-desk-' + key));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function toast(message) {
  const tip = element('toast');
  tip.textContent = message;
  tip.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => {tip.hidden = true;}, 2400);
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use = document.createElementNS(svg.namespaceURI,'use');
  use.setAttribute('href','./assets/icons.svg#' + name);
  svg.append(use);
  svg.setAttribute('aria-hidden','true');
  return svg;
}
function button(label, action, css, symbol) {
  const control = node('button', label, css);
  control.type = 'button';
  if (symbol) control.prepend(icon(symbol));
  control.addEventListener('click', action);
  return control;
}
function show(title) {
  element('sheet-title').textContent = title;
  body.replaceChildren();
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
function logo(brand) {
  const block = node('span', null, 'logo');
  if (brand) {
    const image = node('img');
    image.src = './assets/' + brand[1] + '.png';
    image.alt = '';
    block.append(image);
  } else block.append(icon('tags'));
  return block;
}
function identity(item) {
  if (/^codex/i.test(item.product)) return brands[3];
  const logoBrand = brands.find(([, , re]) => re.test(item.product)) || brands.find(([, , re]) => re.test(item.title));
  return logoBrand;
}
function delivery(item) {
  if (item.section !== 'market') return sections[item.section][0];
  if (/邀请助力|好友邀请|助力服务/.test(item.title)) return '邀请奖励';
  const text = item.title + ' ' + item.product;
  if (/kyc|人脸|实名|接码服务|单次接码|通用接码/i.test(text)) return '身份或短信验证';
  if (/\b(?:RT|AT|JSON)\b|cookie|session|授权文件|登录态|令牌/i.test(text)) return '登录凭证';
  if (/资格|试用/.test(text)) return '试用资格';
  if (/合租|共享|席位|车位|拼车|家庭组/.test(text)) return '多人或团队';
  if (/成品|普号|白号|账密|独享号|现号|普通号|账号密码|账号直登/.test(text) || /账号$|邮箱$/.test(item.product)) return '卖家提供账号';
  if (/卡密|CDK|兑换码|激活码/i.test(text)) return '卡密兑换';
  if (/代充|直充|充值|代开|自充/.test(text)) return '给账号充值';
  return item.kind === '其他交付' ? '交付待确认' : item.kind;
}
function isOldRecord(raw) {
  const value = raw.seen || '';
  if (!/^\d{4}-\d{2}-\d{2}[ T]/.test(value)) return false;
  const seen = Date.parse(value.replace(' ','T') + (/(Z|[+-]\d{2}:\d{2})$/.test(value) ? '' : '+08:00'));
  return Date.now() - seen > 48 * 3600000;
}
function indexCatalog(data) {
  for (const [source, entry] of Object.entries(data.sources)) {
    const group = marketKeys.includes(source) ? 'market' : source;
    if (!sections[group]) continue;
    const groupRows = new Map();
    bySource.set(source, groupRows);
    for (const raw of entry.items) {
      if (!validUrl(raw.url) || !validUrl(raw.evidence) || !Number.isFinite(raw.price)) continue;
      const item = {...raw, section:group, source, label:entry.label, checked:entry.checked,
        platform:group === 'market' ? marketplace(raw.url) : '', stale:outdated(entry) || Boolean(raw.expired) || isOldRecord(raw)};
      if (group === 'official' && !['chatgpt.com','claude.com','gemini.google','grok.com'].includes(new URL(item.url).hostname)) continue;
      const key = canonicalUrl(item.url);
      item.id = group + '|' + key + (group === 'market' ? item.shop_only ? '|' + item.title : '' : '|' + item.product);
      item.listing = source + '|' + item.id;
      item.brand = identity(item);
      item.mode = delivery(item);
      item.risk = assessment(item);
      item.search = [item.product,item.title,item.seller,item.label,item.kind,item.platform,item.url,
        item.mode,item.brand?.[0],item.warranty,item.term].join(' ').toLowerCase();
      for (const map of [items, groupRows]) {
        const old = map.get(item.id);
        if (!old || (old.stale && !item.stale) || (old.stale === item.stale &&
            (old.checked < item.checked || (old.checked === item.checked && old.title.length < item.title.length)))) {
          map.set(item.id,item);
        }
      }
    }
  }
  all.push(...items.values());
  for (const group of bySource.values()) for (const item of group.values()) listings.set(item.listing,item);
}
function validUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}
function unit(item) {
  if (item.section === 'api') return ' / 百万输入';
  if (item.section === 'relay') return ' / $1 额度';
  if (item.section === 'open') return ' 起';
  if (item.section === 'regions') return ' 折合';
  if (item.period) return ' / ' + item.period;
  return '';
}
function priceBox(item) {
  const price = node('div', money(item.price,item.currency),'price');
  price.append(node('small',unit(item)));
  if (item.output != null) price.append(node('small', ' · 输出 ' + money(item.output,item.currency)));
  return price;
}
function originTime(item) {
  if (!item.seen) return '';
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(item.seen)) return time(item.seen);
  return /前$/.test(item.seen) ? '采集时显示 ' + item.seen : item.seen;
}
function facts(item) {
  if (item.section === 'market') return [item.term || '时长待确认',item.warranty || '质保待确认',
    item.stock === '0' ? '缺货' : item.stock ? '余 ' + item.stock + ' 件' : '库存待确认'];
  if (item.ratios) return Object.entries(item.ratios).filter(([,ratio]) => ratio != null).map(([model,ratio]) => model + ' ' + ratio + '×');
  if (item.count) return [item.count + ' 个在售渠道'];
  if (item.us) return ['美区参考 ' + item.us];
  return [item.label];
}
function updateBadges() {
  const count = element('compare-count');
  count.hidden = !compare.size;
  count.textContent = compare.size;
}
function toggleItem(item, key, control) {
  const list = key === 'saved' ? saved : compare;
  if (list.has(item.listing)) list.delete(item.listing);
  else {
    if (list === compare && list.size >= 3) return toast('最多对比 3 件，请先移除一件');
    list.add(item.listing);
  }
  try {
    localStorage.setItem('price-desk-' + key,JSON.stringify([...list]));
  } catch {
    temporaryStorage = true;
  }
  if (temporaryStorage) toast('当前浏览器仅能临时保存');
  else if (list === compare && list.has(item.listing)) toast('已加入，点底部「比一比」查看');
  updateBadges();
  if (page !== 'shop') render();
  else control.replaceWith(toggleButton(item,key));
}
function toggleButton(item,key) {
  const isSaved = key === 'saved';
  const selected = (isSaved ? saved : compare).has(item.listing);
  const label = isSaved ? '' : selected ? '已对比' : '对比';
  const control = button(label, () => toggleItem(item,key,control),isSaved ? 'heart' : 'add',isSaved ? 'heart' : selected ? 'check' : 'scale');
  control.setAttribute('aria-pressed',String(selected));
  control.setAttribute('aria-label',(selected ? '取消' : '') + (isSaved ? '收藏' : '对比') + item.product);
  return control;
}
function card(item) {
  const wrap = node('article', null, 'card');
  const heading = node('div',null,'row heading');
  const title = node('div',null,'flex');
  const name = item.section === 'market' ? item.product.replace(/官方(直充|充值|代充)/g,'$1') :
    item.product.replace(/^Google AI AI /,'Google AI ').replace(/^SuperGrok SuperGrok$/,'SuperGrok');
  const product = button(name,() => details(item),'product');
  title.append(product,node('p',[item.seller,item.platform].filter(Boolean).join(' · ') || item.label,'seller'));
  heading.append(logo(item.brand),title,toggleButton(item,'saved'));
  if (item.section === 'market') heading.insertBefore(priceBox(item),heading.lastChild);
  wrap.append(heading);
  const meta = node('div',null,'meta');
  meta.append(node('span',item.mode,'pill'));
  if (item.stale) meta.append(node('span','旧报价','danger'));
  if (item.shop_only) meta.append(node('span','仅店铺链接','dim'));
  if (item.section === 'market' && item.stock === '0') meta.append(node('span','缺货','danger'));
  wrap.append(meta);
  if (item.title !== item.product) wrap.append(node('p',item.title,'title'));
  if (item.section === 'market' || item.ratios) {
    const warning = button(item.risk.notes[0][0],() => details(item),'warning level' + item.risk.level,'triangle-alert');
    wrap.append(warning);
  } else wrap.append(node('p',facts(item).join(' · '),'seller'));
  const actions = node('div',null,'actions');
  if (item.section !== 'market') actions.append(priceBox(item));
  else actions.append(node('span',item.warranty || '质保待确认','seller flex'));
  actions.append(toggleButton(item,'compare'),button('看详情',() => details(item),'primary'));
  wrap.append(actions);
  return wrap;
}
function fold(title,text) {
  const section = node('details');
  const summary = node('summary',title);
  summary.append(icon('chevron-down'));
  section.append(summary,node('p',text));
  return section;
}
function merchantQuestion(item) {
  const extra = matchPlan(item,'google') ? '已有老账号和过往学生订阅，到期后能续在原账号上吗？需要改区或加入家庭组吗？' :
    matchPlan(item,'plus') ? '原始邮箱和手机号由谁控制？还有多少用量？如果收不到二次验证码怎么处理？' : '';
  return '想确认「' + item.title.slice(0,85) + '」这款，' + extra + '标价 ' + money(item.price,item.currency) +
    ' 是一份的全部费用吗？用自己的账号还是卖家提供的？支持哪些地区和设备？从什么时候算、能用多久？' +
    (/codex|cursor|编程/i.test(item.search) ? '支持客户端登录吗？还剩多少当期用量？' : '') +
    '需要我提供什么？我不会提供密码、验证码或登录文件。如果不能激活或中途失效，多久内能退款？请在订单平台写清楚。';
}
function details(item) {
  show(item.section === 'market' ? '购买前先看' : sections[item.section][0]);
  const intro = node('div',null,'row heading');
  const title = node('div',null,'flex');
  title.append(node('h3',item.product),node('p',[item.seller,item.platform].filter(Boolean).join(' · '),'seller'));
  intro.append(logo(item.brand),title);
  body.append(intro,priceBox(item));
  if (item.title !== item.product) body.append(node('p',item.title,'raw'));
  body.append(node('p',[item.mode,...facts(item)].join(' · '),'caption'));
  const blocked = item.stale || item.stock === '0' || item.risk.level === 3 || !item.url.startsWith('https:');
  if (item.section === 'market') body.append(node('p','商家自述，未核实身份和履约能力。','caption'));
  if (item.stale || item.stock === '0') body.append(node('div',item.stale ? '旧报价，等待下次更新后再核价。' : '来源标记已缺货。','alert'));
  const caution = node('div',null,'caution level' + item.risk.level);
  for (const [label,advice] of item.risk.notes) caution.append(node('strong',label),node('p',advice));
  body.append(caution);
  const matches = termList([item.product,item.title,item.warranty,item.kind,item.mode].join(' '));
  if (matches.length) {
    body.append(node('h3','这件商品里的词'));
    for (const [name,,definition] of matches) body.append(fold(name,definition));
  }
  if (item.section === 'market') {
    for (const key of Object.keys(plans)) {
      if (matchPlan(item,key)) body.append(node('p',plans[key].advice,'alert'));
    }
    body.append(node('h3','下单前问卖家'));
    const question = node('p',merchantQuestion(item),'question');
    const copy = button('复制提问',async () => {
      try {
        await navigator.clipboard.writeText(question.textContent);
        copy.textContent = '已复制';
      } catch {
        copy.textContent = '请长按上方文字复制';
      }
    },'secondary','copy');
    body.append(question,copy);
    body.append(node('h3','怎么买、怎么验收'));
    for (const [title,text] of buyingSteps.slice(2)) body.append(fold(title,text));
  }
  const source = node('div',null,'source');
  source.append(node('div','采集于 ' + time(item.checked) + '（北京时间）'));
  if (item.seen) source.append(node('div','来源时间 · ' + originTime(item)));
  source.append(safeLink(item.evidence,'核对来源 · ' + item.label + ' ↗'));
  body.append(source);
  const exit = node('div',null,'exit');
  if (blocked) {
    exit.append(node('p','此条仅供核对，请先查看来源和风险提示。'),
      button('查官网订阅',() => {
        sheet.close();
        choosePage('shop');
        chooseSection('official',({codex:'ChatGPT',gemini:'Google',openai:'ChatGPT',claude:'Claude',grok:'Grok'})[item.brand?.[1]] || '');
      },'primary'));
  } else {
    const labels = {market:item.shop_only ? '到店查商品' : '查看商家商品',api:'查看模型定价',relay:'查看中转站',
      official:'查看官方定价',open:'查看分类报价',regions:'查看地区详情'};
    const dest = new URL(item.url);
    exit.append(node('p',(item.shop_only ? '店内需按原商品名查找 · ' : '将离开价签 · ') + dest.hostname),
      safeLink(item.url,labels[item.section] + ' ↗','primary'));
  }
  body.append(exit);
}


function guide() {
  const panel = element('guide');
  panel.replaceChildren(node('h1','避坑指南'),node('p','刚开始买，先确认最后拿到的是什么。','caption'));
  const start = node('div',null,'panel');
  start.append(node('h2','按用途找商品'));
  for (const [title,desc,target] of [
    ['用自己的账号开会员','优先看厂商的价格和订阅条件。','official'],
    ['看看其他商家的报价','同一种交付方式、时长和质保一起比。','market'],
    ['给软件购买模型用量','比较输入和输出单价，另查中转充值。','api']
  ]) {
    const link = button('',() => {choosePage('shop');chooseSection(target,'');},'guide-link');
    const titleBox = node('div');
    titleBox.append(node('strong',title),node('p',desc));
    link.append(titleBox,icon('chevron-right'));
    start.append(link);
  }
  panel.append(start);
  const steps = node('div',null,'panel');
  steps.append(node('h2','从挑选到售后'));
  buyingSteps.forEach(([title,text],index) => steps.append(fold((index+1) + '. ' + title,text)));
  const terms = node('div',null,'panel');
  const input = node('input');
  input.type = 'search';
  input.placeholder = '例如 2FA、车位、首登、日抛';
  input.setAttribute('aria-label','搜索术语');
  const list = node('div');
  function find() {
    const value = input.value.trim().toLowerCase();
    const found = words.filter(([name,pattern,text]) => pattern.test(value) || (name+text).toLowerCase().includes(value));
    list.replaceChildren(...found.map(([name,,text]) => fold(name,text)));
    if (!found.length) list.append(node('p','暂时没有这个词。请先让商家用完整中文说明，再决定是否购买。'));
  }
  input.addEventListener('input',find);
  find();
  terms.append(node('h2','术语小词典'),input,list);
  const help = node('div',null,'panel');
  help.append(node('h2','账号安全说明'),
    safeLink('https://support.apple.com/zh-cn/102568','Apple 防诈骗指南 ↗'),
    safeLink('https://help.openai.com/en/articles/10471989-openai-account-sharing-policy','OpenAI 账号共享说明 ↗'));
  panel.append(steps,terms,help);
}
function showSources() {
  show('报价从哪里来');
  body.append(node('p','报价来自公开页面和价格目录，每 3 小时尝试更新。仅汇总可读取的部分记录。时间按北京时间显示，商家标注的相对时间以采集时为准。'),
    node('p','风险提示根据商品文字生成，无法核实卖家身份、承诺或实际库存。付款前请看结算页。','caption'));
  for (const [key,entry] of Object.entries(catalog?.sources || {})) {
    const row = node('div',null,'source');
    const label = key === 'regions' ? 'AI价网（aiprice.club）· 地区参考' : entry.label;
    row.append(safeLink(key === 'regions' ? 'https://aiprice.club/' : entry.url,label + ' ↗'),
      node('div',entry.items.length + ' 条 · ' + time(entry.checked) + (outdated(entry) ? ' · 待更新' : '')));
    body.append(row);
  }
  body.append(node('p','地区参考依据 AI价网（aiprice.club）公开数据整理，保留其折算金额。'),
    safeLink('https://creativecommons.org/licenses/by/4.0/','CC BY 4.0 ↗'),
    safeLink(new URL('./assets/lobe.txt',location.href).href,'Lobe Icons 许可'),
    safeLink(new URL('./assets/lucide.txt',location.href).href,'Lucide 许可'));
}
function comparison(rows) {
  const wrap = node('div',null,'comparison panel');
  wrap.style.setProperty('--count',rows.length);
  const units = new Set(rows.map(row => [row.product,row.section,row.currency,row.period,row.term,row.mode].join('|')));
  if (units.size > 1) wrap.append(node('p','交付、时长、币种或计费单位不同，请分别核对。','alert'));
  else wrap.append(node('p','先比交付内容、时长和售后，再看价格。','caption'));
  for (const [name, field] of [
    ['商品',item => item.product],['店铺或来源',item => item.seller || item.label],
    ['单份报价',item => priceBox(item)],['买到什么',item => item.mode],
    ['时长及售后',item => facts(item).join(' · ') || '待确认'],
    ['注意事项',item => item.risk.notes[0][0]],['采集时间',item => time(item.checked) + (item.stale ? ' · 旧报价' : '')],
    ['商家原文',item => item.title],['操作',item => {
      const controls = node('div',null,'compare-actions');
      controls.append(button('详情',() => details(item),'primary'),button('移除',() => toggleItem(item,'compare'),'secondary'));
      return controls;
    }]
  ]) {
    const line = node('div',null,'compare-line');
    for (const item of rows) {
      const content = field(item);
      line.append(typeof content === 'string' ? node('span',content) : content);
    }
    wrap.append(node('h4',name),line);
  }
  return wrap;
}
function activeFilters() {
  return Object.keys(filterDefaults).filter(key => filters[key] !== filterDefaults[key]);
}
function filterDialog() {
  show('筛选商品');
  const draft = {...filters};
  const form = node('form',null,'filter-form');
  const market = all.filter(item => item.section === 'market');
  const choices = [
    ['category','用途',Object.keys(categories)],
    ['kind','交付方式',[...new Set(market.map(item => item.mode))]],
    ['platform','交易平台',marketplaceLabels.filter(name => market.some(item => item.platform === name))],
    ['source','报价来源',marketKeys.filter(key => bySource.get(key)?.size)]
  ];
  for (const [key,label,values] of choices) {
    const field = node('label',label);
    const select = node('select');
    select.append(new Option('不限',''));
    for (const value of values) select.append(new Option(key === 'source' ? catalog.sources[value].label : value,value));
    select.value = draft[key];
    select.onchange = () => {draft[key] = select.value;};
    field.append(select);
    form.append(field);
  }
  const budget = node('label','最高单价（元）','full');
  const max = node('input');
  max.type = 'number';
  max.inputMode = 'decimal';
  max.min = '0';
  max.step = 'any';
  max.value = draft.max;
  max.placeholder = '不限';
  budget.append(max);
  form.append(budget);
  for (const [key,label] of [['stock','隐藏缺货'],['direct','只看有商品直达链接的报价'],['hide','隐藏账号、共享、凭证等高风险报价']]) {
    const field = node('label',label,'full tick');
    const box = node('input');
    box.type = 'checkbox';
    box.checked = draft[key];
    box.onchange = () => {draft[key] = box.checked;};
    field.prepend(box);
    form.append(field);
  }
  const actions = node('div',null,'full row');
  const apply = node('button','应用筛选','primary flex');
  apply.type = 'submit';
  actions.append(button('恢复默认',() => {filters={...filterDefaults};sheet.close();reset();},'secondary'),apply);
  form.append(actions);
  form.onsubmit = event => {
    event.preventDefault();
    filters = {...draft,max:max.value};
    sheet.close();
    reset();
  };
  body.append(form);
}
function selectedRows() {
  const terms = query.value.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const market = section === 'market';
  const pool = market && filters.source ? [...bySource.get(filters.source).values()] : all;
  const rows = pool.filter(item => {
    if (item.section !== section) return false;
    if (market && filters.plan && !matchPlan(item,filters.plan)) return false;
    if (market && ((filters.platform && filters.platform !== item.platform) ||
        (filters.kind && filters.kind !== item.mode) || (filters.max && item.price > Number(filters.max)) ||
        (filters.stock && item.stock === '0') || (filters.hide && (item.risk.level >= 2 || item.stale)) ||
        (filters.direct && (item.shop_only || item.stale || item.risk.level === 3)) ||
        (filters.category && !categories[filters.category].test(item.search)))) return false;
    return terms.every(term => term.startsWith('-') && term.length > 1 ?
      !item.search.includes(term.slice(1)) : item.search.includes(term));
  });
  if (sort.value !== 'match') {
    return rows.sort((a,b) => Number(a.stale)-Number(b.stale) || a.currency.localeCompare(b.currency) ||
      (a.price-b.price)*(sort.value === 'price' ? 1 : -1));
  }
  const preferred = ['ChatGPT Plus','Claude Pro','Gemini Pro','Codex','Cursor Pro','Grok','Muse','Kiro'];
  const rank = item => {
    const index = preferred.findIndex(name => item.product.toLowerCase().includes(name.toLowerCase()));
    return index < 0 ? preferred.length : index;
  };
  if (market) {
    if (filters.plan) return rows.sort((a,b) => {
      const penalty = item => {
        if (filters.plan === 'google') return Number(!monthly(item)) * 2 + Number(!item.warranty);
        return /首登|小时|日抛|不保|无质保/.test(item.title + item.warranty) ? 2 : Number(!item.warranty);
      };
      return penalty(a) - penalty(b) || a.price - b.price;
    });
    const ranked = rows.map(item => ({item,rank:rank(item)}));
    ranked.sort((a,b) => Number(a.item.stale)-Number(b.item.stale) || a.item.risk.level-b.item.risk.level ||
      a.rank-b.rank || Number(a.item.shop_only)-Number(b.item.shop_only) || a.item.price-b.item.price);
    const used = new Set();
    const first = [];
    const rest = [];
    for (const {item,rank} of ranked) {
      if (rank < preferred.length && !used.has(rank) && item.risk.level < 3 && !item.stale) {
        used.add(rank);
        first.push(item);
      } else rest.push(item);
    }
    return first.concat(rest);
  }
  return rows.sort((a,b) => Number(a.stale)-Number(b.stale) || rank(a)-rank(b) || a.product.localeCompare(b.product));
}
function switches() {
  const options = ['api','relay'].includes(section) ? ['api','relay'] :
    ['open','regions'].includes(section) ? ['open','regions'] : [];
  element('switches').replaceChildren(...options.map(key => button(sections[key][0],
    () => chooseSection(key,query.value),key === section ? 'chosen' : 'secondary')));
}
function chooseSection(next, value) {
  section = next;
  query.value = value;
  sort.value = 'match';
  const tab = next === 'relay' ? 'api' : next === 'regions' ? 'open' : next;
  for (const control of document.querySelectorAll('[data-tab]')) control.setAttribute('aria-pressed',String(control.dataset.tab === tab));
  switches();
  reset();
}
function clearShop() {
  filters = {...filterDefaults};
  chooseSection('market','');
  window.scrollTo(0,0);
}
function render() {
  const shop = page === 'shop';
  element('shop').hidden = !shop;
  element('guide').hidden = page !== 'guide';
  element('renew').hidden = page !== 'renew';
  results.hidden = page === 'guide' || page === 'renew';
  const collection = element('collection');
  collection.hidden = shop || results.hidden;
  const more = element('more');
  const notice = element('notice');
  more.hidden = notice.hidden = true;
  if (page === 'renew') {
    planView();
    return;
  }
  if (page === 'guide') return;
  if (!catalog) return;
  let rows;
  if (shop) {
    const market = section === 'market';
    const active = market ? activeFilters() : [];
    element('filters').hidden = !market;
    element('applied').textContent = active.length || '';
    element('discover').hidden = Boolean(query.value.trim()) || !market || active.length > 0;
    const description = element('description');
    description.textContent = market && filters.plan ? plans[filters.plan].advice : sections[section][1];
    description.hidden = !description.textContent;
    const labels = {plan:filters.plan ? plans[filters.plan].label : '',max:'上限 ¥' + filters.max,stock:'含缺货',direct:'可直达',hide:'隐藏高风险',source:catalog.sources[filters.source]?.label};
    element('active').replaceChildren(...active.map(key => button((labels[key] || filters[key]) + ' ×',() => {
      filters[key] = filterDefaults[key];
      reset();
    },'chip')));
    rows = selectedRows();
    element('result-count').textContent = rows.length.toLocaleString('zh-CN') + ' 条报价';
    const keys = market ? filters.source ? [filters.source] : marketKeys : [section];
    const outdatedKeys = keys.filter(key => !catalog.sources[key] || outdated(catalog.sources[key]));
    if (outdatedKeys.length || !navigator.onLine) {
      notice.hidden = false;
      notice.textContent = !navigator.onLine ? '离线浏览中，联网后再核价。' : '部分来源待更新，旧报价已标注。';
    }
  } else {
    const isCompare = page === 'compare';
    const list = isCompare ? compare : saved;
    rows = [...list].map(id => listings.get(id)).filter(Boolean);
    collection.replaceChildren(node('h1',isCompare ? '比一比' : '我的收藏'),
      node('p',isCompare ? '最多同时比较 3 件商品。' : '收藏仅保存在当前浏览器中。','caption'));
    if (rows.length < list.size) {
      collection.append(button('清除已下架或暂时缺失的 ' + (list.size-rows.length) + ' 件商品',() => {
        for (const id of list) if (!listings.has(id)) list.delete(id);
        try {localStorage.setItem('price-desk-' + page,JSON.stringify([...list]));} catch {temporaryStorage=true;}
        updateBadges();
        render();
      },'secondary'));
    }
    if (isCompare && rows.length > 1) {
      results.replaceChildren(comparison(rows));
      return;
    }
    if (isCompare && rows.length === 1) collection.append(button('再选一件商品',() => choosePage('shop'),'secondary','plus'));
  }
  results.replaceChildren(...rows.slice(0,limit).map(card));
  if (!rows.length) {
    const empty = node('div',null,'empty panel');
    empty.append(node('h3',shop ? '没有匹配的商品' : page === 'saved' ? '点商品右上的心形，留着下次看' : '在商品卡片上点「对比」'),
      button(shop ? '清空条件，看看其他商品' : '去逛商店',() => shop ? clearShop() : choosePage('shop'),'primary'));
    results.append(empty);
  }
  more.hidden = rows.length <= limit;
}
function reset() {
  limit = 24;
  render();
}
function choosePage(next) {
  element('toast').hidden = true;
  if (page === 'shop') scrollPosition = scrollY;
  page = next;
  for (const control of document.querySelectorAll('[data-page]')) control.setAttribute('aria-pressed',String(control.dataset.page === page));
  render();
  window.scrollTo(0,page === 'shop' ? scrollPosition : 0);
}
for (const stub of document.querySelectorAll('[data-icon]')) stub.replaceWith(icon(stub.dataset.icon));
for (const brand of brands.slice(0,6)) {
  const shortcut = button(brand[0],() => chooseSection('market',brand[0]),'brand');
  shortcut.prepend(logo(brand));
  element('brands').append(shortcut);
}
for (const control of document.querySelectorAll('[data-page]')) control.onclick = () => choosePage(control.dataset.page);
for (const control of document.querySelectorAll('[data-tab]')) control.onclick = () => chooseSection(control.dataset.tab,query.value);
element('close').onclick = () => sheet.close();
element('starter').onclick = () => choosePage('guide');
element('sources').onclick = showSources;
element('home').onclick = () => {choosePage('shop');clearShop();};
element('filters').onclick = filterDialog;
element('search-form').onsubmit = event => {event.preventDefault();query.blur();reset();};
query.oninput = reset;
sort.onchange = reset;
element('more').onclick = () => {
  const next = limit;
  limit += 24;
  render();
  results.children[next]?.querySelector('button')?.focus();
};
guide();
updateBadges();
async function loadCatalog() {
  try {
    const response = await fetch('./catalog.json',{cache:'no-cache'});
    if (!response.ok) throw new Error('读取报价失败');
    const data = await response.json();
    if (!data.sources) throw new Error('报价格式异常');
    indexCatalog(data);
    catalog = data;
    element('updated').textContent = time(data.generated) + ' 更新';
    if (Date.now() - Date.parse(data.generated) > 9*3600000) element('updated').textContent += ' · 旧';
    render();
  } catch {
    element('updated').textContent = '报价加载失败';
    element('result-count').textContent = '报价加载失败';
    results.replaceChildren(button('重新加载',() => location.reload(),'secondary','rotate-ccw'));
  }
}
document.addEventListener('DOMContentLoaded',() => {
  if (importingDates) choosePage('renew');
  loadCatalog();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

