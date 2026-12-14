'use strict';

// 个人设置只在浏览器保存。首次打开带日期的链接后移除片段。
const plans = {
  google: {
    title:'Google AI Pro', label:'Google AI Pro · 原账号充值', brand:'gemini',
    question:'你要保留自己的 Google 账号吗？',
    advice:'需要 Google AI Pro，并使用 Antigravity（反重力）。先确认账号地区、资格和可用额度，再看续费与学生价；购买前向卖家确认实际可用。',
    steps:[
      ['现在先查续费和扣款卡','打开 Google One 核对到期日、下次扣费日和付款方式。若银行卡属于别人，先确认持卡人授权。未获同意就不要继续扣款，在原订阅渠道关闭自动续费，保存确认页面。'],
      ['找不到二步验证怎么办？','先保留已登录的设备。进入 Google 账号的安全设置，核对恢复手机号、邮箱和两步验证。登录时可选“尝试其他方式”，查看手机提示、通行密钥或备用码。恢复手机号未必能充当第二步。恢复后再配置备用验证方式，自己保管备用码。'],
      ['到期前再查学生价','学生优惠可能需要重新验证，旧试用结束后是否有折扣以账号显示为准。提前切到付费方案可能立即结束原试用。也要检查云端硬盘和相册已用容量，避免到期后空间不够。'],
      ['代充要问什么？','确认支持已有订阅的老账号，能否续在本人账号、是否要求改地区或入家庭组。问清被撤销如何退款。只要卖家索要登录信息或远程控制，就停止操作。']
    ],
    links:[['查学生资格','https://one.google.com/ai-student'],['查订阅','https://one.google.com/settings'],
      ['安全设置','https://myaccount.google.com/security'],['恢复账号','https://accounts.google.com/signin/recovery'],
      ['学生优惠说明','https://support.google.com/googleone/answer/17422238?hl=zh-CN'],
      ['取消续费说明','https://support.google.com/googleone/answer/9056360?hl=zh-CN']]
  },
  plus: {
    title:'ChatGPT Plus', label:'卖家收过验证码的账号', brand:'openai',
    question:'已接过验证码，为什么还会丢号？',
    advice:'ChatGPT Plus 包含 Codex 使用权益，额度和可用性以官方及账号实际情况为准。购买前确认账号可登录 Codex、剩余用量和售后。',
    steps:[
      ['已接码能保证什么？','只代表卖家声称完成过一次短信验证。无法证明你控制原邮箱、手机号或找回流程，也不保证剩余用量、会员时长或下次能登录。'],
      ['首登和整月差在哪？','“1 小时内保首登”通常只处理最初登录失败。月卡日期还没到，也可能因账号收回、订阅撤销或服务限制而无法继续使用。没有承诺的天数不要算进预算。'],
      ['已经在用了怎么办？','尽早把自己的课程笔记和代码另存到自己控制的设备。避免存放隐私、密钥和付款信息。遇到异常登录或强制补款，停止使用并从订单平台申请售后。'],
      ['第一次好用，以后还能买吗？','OpenAI 个人账户条款禁止共享凭据或把账号开放给他人使用。成品号存在找回和停用风险。如果买来体验，只花自己能接受损失的钱，先确认整个使用期的售后。']
    ],
    links:[['查看官网套餐','https://chatgpt.com/pricing/'],['账号使用规则','https://openai.com/policies/terms-of-use/'],
      ['Plus 费用说明','https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus']]
  }
};
// 体验入口使用同一份会员信息，日期与预算不复制。
plans.plusTry = {...plans.plus, label:'ChatGPT Plus · 体验号', advice:'ChatGPT Plus 可使用 Codex；请向卖家确认账号实际能登录 Codex、剩余用量和售后。'};
plans.googleTry = {...plans.google, label:'Google AI Pro · 体验号', advice:'需要 Google AI Pro 和 Antigravity（反重力）；请确认账号实际可用和剩余额度。这是另一个账号，不会续期自己的谷歌会员。'};
const renewalKeys = ['google','plus'];
function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0,10) === value;
}
function readPlan() {
  let prefs = {};
  try {prefs = JSON.parse(localStorage.getItem('price-desk-renewal')) || {};} catch {}
  const values = new URLSearchParams(location.hash.slice(1));
  for (const key of renewalKeys) {
    if (!validDate(prefs[key])) prefs[key] = validDate(values.get(key)) ? values.get(key) : '';
  }
  if (values.has('plus') || values.has('google')) {
    history.replaceState(null,'',location.pathname + location.search);
    storePlan(prefs);
  }
  return prefs;
}
function storePlan(settings) {
  try {localStorage.setItem('price-desk-renewal',JSON.stringify(settings));}
  catch {temporaryStorage = true;}
}
const importingDates = /(?:#|&)(?:google|plus)=/.test(location.hash);
const preferences = readPlan();
window.addEventListener('hashchange',() => {
  if (/(?:#|&)(?:google|plus)=/.test(location.hash)) {
    Object.assign(preferences,readPlan());
    choosePage('renew');
  }
});

function matchPlan(item,key) {
  if (item.section !== 'market' || item.stock === '0' || item.stale || item.risk.level === 3) return false;
  if (key === 'plusTry' || key === 'googleTry') {
    const title = item.title;
    const text = title + ' ' + item.product;
    const product = key === 'plusTry' ? /chatgpt|openai|gpt|codex/i.test(text) && /plus/i.test(text) && !/gemini|grok|claude/i.test(title) :
      /gemini|google|谷歌/i.test(text) && /(?:ai\s*)?pro/i.test(text) && !/chatgpt|grok|ultra/i.test(title);
    return product && /成品|独享|账号|账密|现号|成号/i.test(title) &&
      !/非\s*成品|不是\s*成品|资格|白号|普号|未开通|未激活|需绑卡|自行开通|自己开通|代充|充值|卡密|共享|合租|车位|拼车|家庭|席位|团队|号池|接码服务|中转|反代|镜像|api\b/i.test(title);
  }
  const title = item.title.replace(/非成品号?|非日抛|不是成品号/g,'');
  const text = item.product + ' ' + title;
  if (key === 'google') {
    return /(?:gemini|google|谷歌)\s*(?:AI\s*)?pro/i.test(text) &&
      /代充|直充|官充|充值|自充|代开|直冲/i.test(title) &&
      !/成品|独享号|母号|席位|家庭|车位|拼车|合租|共享|试用|拉新|新户|首充|资格|学生|白号|普号|接码|送号|换号|账号密码|ultra/i.test(text);
  }
  return /plus/i.test(text) && /chatgpt|gpt|openai|^plus\b|codex/i.test(text) &&
    /已(?:经)?(?:接(?:码|马|🐴|🐎|ma)|绑(?:定)?手机)/i.test(title) &&
    !/部分已接|随机已接|未接|未绑|资格|代充|充值|卡密|共享|合租|车位|试用|gemini|grok|无账密|反代|仅授权|纯授权|号池|team|单次接码|实体卡|全平台接码|接码服务/i.test(text) &&
    /成品|独享|账号|账密|现号|成号|邮箱/i.test(text);
}
function monthly(item) {
  return /月卡|(?:^|[^\d])(?:1个?月|一个月|30天|30日)(?:会员|套餐|时长|订阅)/.test(item.title + ' ' + item.term)
    && !/年卡|季卡|半年|[2-9]个月|首月|[2-9]张/.test(item.title);
}
function remaining(value) {
  if (!value) return '点这里设置到期日';
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0,10);
  const days = Math.round((Date.parse(value) - Date.parse(today))/86400000);
  return value + (days === 0 ? ' · 今天到期' : days < 0 ? ' · 已过期，请核对' : ' · 还剩 ' + days + ' 天');
}
function editPlan() {
  show('日期和预算');
  const form = node('form',null,'plan-form');
  for (const key of renewalKeys) {
    const field = node('label',plans[key].title + ' 到期日');
    const input = node('input');
    input.type = 'date';
    input.name = key;
    input.value = preferences[key] || '';
    field.append(input);
    form.append(field);
  }
  const paste = node('label','一次填两个日期');
  const input = node('input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.placeholder = '把米米给你的整行日期粘贴到这里';
  input.maxLength = 80;
  const tip = node('p','也可以直接点下面的日期来改。','caption');
  tip.setAttribute('role','status');
  input.oninput = () => {
    const text = input.value.trim();
    const pair = /^Plus\s+(\d{4}-\d{2}-\d{2})\s+Google\s+(\d{4}-\d{2}-\d{2})$/i.exec(text);
    const ok = pair && validDate(pair[1]) && validDate(pair[2]);
    const error = text && !ok ? '日期没看懂。请粘贴完整一行，或清空后手动选。' : '';
    input.setCustomValidity(error);
    tip.textContent = error || '也可以直接点下面的日期来改。';
    if (!ok) return;
    form.elements.plus.value = pair[1];
    form.elements.google.value = pair[2];
    input.value = '';
    tip.textContent = '填好了，核对一下，再点「保存在本机」。';
  };
  paste.append(input,tip);
  form.prepend(paste);
  const budget = node('label','每月最多愿意花多少钱（两项合计，元）');
  const amount = node('input');
  amount.name = 'budget';
  amount.type = 'number';
  amount.min = '0';
  amount.step = '0.01';
  amount.placeholder = '不确定就留空';
  amount.value = preferences.budget ?? '';
  budget.append(amount);
  form.append(budget,node('p','只存在这里，不会上传。请从手机主屏幕打开后保存。换手机前可先复制日期。','caption'));
  const save = node('button','保存在本机','primary');
  save.type = 'submit';
  form.append(save);
  if (preferences.plus && preferences.google) {
    const copy = button('复制已保存的两个日期',async () => {
      const line = 'Plus ' + preferences.plus + ' Google ' + preferences.google;
      try {
        await navigator.clipboard.writeText(line);
        copy.textContent = '已复制，可粘贴到另一台设备';
      } catch {
        input.value = line;
        input.focus();
        input.select();
        tip.textContent = '请长按选中的日期复制。';
      }
    },'secondary');
    copy.type = 'button';
    form.append(copy);
  }
  form.onsubmit = event => {
    event.preventDefault();
    Object.assign(preferences,Object.fromEntries(new FormData(form)));
    storePlan(preferences);
    sheet.close();
    render();
    toast(temporaryStorage ? "这次没存上，请检查手机的存储设置" : "已保存在这台设备上");
  };
  body.append(form);
}
function planDetail(key) {
  const plan = plans[key];
  show(plan.title);
  body.append(node('h3',plan.question),node('p',plan.advice,'alert'));
  for (const [label,text] of plan.steps) {
    body.append(node('h3',label),node('p',text));
  }
  const links = node('div',null,'plan-links');
  for (const [label,url] of plan.links) links.append(safeLink(url,label+' ↗'));
  body.append(links);
}
function planView() {
  const panel = element('renew');
  const top = node('div',null,'row');
  top.append(node('h1','下次续费','flex'),button('日期和预算',editPlan,'secondary','sliders-horizontal'));
  const hasBudget = preferences.budget !== '' && preferences.budget != null;
  panel.replaceChildren(top,node('p',hasBudget ? '两项合计每月预算 ¥' + preferences.budget + '。先留钱给常用的一项。' :
    '点「日期和预算」填好到期日。快到期的会排在前面。','caption'));
  if (temporaryStorage) panel.append(node('p','当前浏览器仅能临时保存。','alert'));
  const keys = [...renewalKeys].sort((a,b) => (preferences[a] || '9999').localeCompare(preferences[b] || '9999'));
  for (const key of keys) {
    const plan = plans[key];
    const card = node('article',null,'panel');
    const intro = node('div',null,'row');
    const label = node('div',null,'flex');
    label.append(node('h2',plan.title),button(remaining(preferences[key]),editPlan,'deadline'));
    intro.append(logo(brands.find(brand => brand[1] === plan.brand)),label);
    card.append(intro,node('p',plan.advice,'plan-advice'));
    if (!catalog) {
      card.append(button('怎么买更合适',() => planDetail(key),'secondary'));
      panel.append(card);
      continue;
    }
    const matches = all.filter(item => matchPlan(item,key));
    const group = key === 'google' ? matches.filter(monthly) : matches;
    const prices = group.map(item => item.price).sort((a,b) => a-b);
    const box = node('div',null,'plan-prices');
    box.append(node('strong',plan.label + ' · ' + matches.length + ' 条'));
    if (prices.length) {
      const middle = (prices[Math.floor((prices.length-1)/2)] + prices[Math.floor(prices.length/2)])/2;
      const scope = key === 'google' ? '其中 ' + group.length + ' 条写了月卡' : '每个账号能用多久不一样';
      box.append(node('p',scope + '，中间价约 ' + money(Math.round((middle + Number.EPSILON) * 100) / 100,'CNY') + '。'));
      if (key === 'plus') {
        const short = matches.filter(item => /首登|小时|日抛|不保|无质保/.test(item.title + item.warranty));
        box.append(node('p',short.length + ' 条写了只管第一次登录、只管几小时等限制。'));
      }
      if (hasBudget) box.append(node('p','单份价格在预算内的有 ' + prices.filter(price => price <= Number(preferences.budget)).length + ' 条。'));
    }
    box.append(node('p',key === 'google' ? '先问卖家，原来用过学生优惠的老账号能不能续。' :
      '这是买一个账号的钱。谁能收到下次验证码、能用几天，都要另问。','caption'));
    const actions = node('div',null,'row');
    actions.append(button('怎么买更合适',() => planDetail(key),'secondary flex'),button('查看报价',() => {
      sheet.close();
      choosePage('shop');
      filters = {...filterDefaults,plan:key};
      chooseSection('market','');
      window.scrollTo(0,0);
    },'primary flex'));
    const trialKey = key + 'Try';
    const trials = all.filter(item => matchPlan(item,trialKey));
    const trialBox = node('div',null,'plan-prices');
    trialBox.append(node('strong','想花少一点体验？'),node('p','找到 ' + trials.length + ' 条候选，包含只有店铺入口的报价。先问是否已开通、能否马上用、是不是独享、承诺保几天和能否退款。'));
    if (trials.length) trialBox.append(button('看低价体验号',() => {
      choosePage('shop');
      filters = {...filterDefaults,plan:trialKey};
      chooseSection('market','');
      sort.value = 'price';
      reset();
      window.scrollTo(0,0);
    },'secondary'));
    card.append(box,actions,trialBox);
    if (hasBudget) {
      const within = button('只看单份预算内报价',() => {
        choosePage('shop');
        filters = {...filterDefaults,plan:key,max:preferences.budget};
        chooseSection('market','');
        window.scrollTo(0,0);
      },'deadline');
      card.append(within);
    }
    panel.append(card);
  }
  panel.append(node('p','根据卖家写的内容挑选，未实际登录验货。低价账号能否使用、是否独享、保多久都需询问卖家。','caption'));
}
