'use strict'
/* صفحة دفتر الحساب. مفيش خادم: المتصفح بيكلّم جوجل درايف بتاعك مباشرة، بنفس الملفات اللي البرنامج بيكتبها (الشكل مشروح في Sync.kt). */
const CLIENT = '908087392087-bvt058ug96gmarffb4jpo4d2gs9gbou6.apps.googleusercontent.com', SCOPE = 'https://www.googleapis.com/auth/drive.file'
const TEST = /^(127\.0\.0\.1|localhost)$/.test(location.hostname), API = TEST ? location.origin : 'https://www.googleapis.com' // على الكمبيوتر بس: خادم تجارب
const GAVE = 1, TOOK = -1, SPEND = 2, INCOME = 3, MOVE = 4
const CURS = { EGP: 'ج.م', USD: 'دولار', EUR: 'يورو', SAR: 'ريال' }
/* نفس المجموعات والأرصدة اللي بتيجي مع البرنامج (Core.kt وStore.kt). آخر سطر للدخل */
const OTHER = 'متفرقات', CATS = Object.entries({
  'الأكل': 'food أكل وشرب|veg خضار وفاكهة|meat لحوم وفراخ|out أكل من بره',
  'البيت': 'house مصروف البيت|home إيجار وسكن|bills كهربا ومياه وغاز|phone رصيد ونت|clean منظفات|kitchen لوازم مطبخ|sofa أثاث وفرش|washer أجهزة منزلية|basket طلبات البيت',
  'تصليح وصيانة': 'plumb سباكة|electric كهربائي|wood نجارة|paint نقاشة ودهان|tools أدوات وعدد|fix تصليح أجهزة|metal حدادة وألوميتال|build بنا وتشطيب',
  'الأسرة': 'clothes ملابس|kids أولاد ومدارس|book دروس وكورسات|health علاج وصحة|care حلاقة وعناية|fun خروج وفسح|gift هدايا ومناسبات|charity زكاة وصدقة',
  'العربية والشغل': 'car مواصلات وبنزين|garage صيانة العربية|work شغل|travel سفر',
  'متفرقات': 'shop مشتريات|card أقساط وجمعيات|paper رسوم وأوراق|tag أخرى',
  '': 'salary مرتب|sales أرباح شغل|plus دخل آخر'
}).flatMap(([group, l]) => l.split('|').map(x => ({ id: 'cat-' + x.split(' ')[0], name: x.slice(x.indexOf(' ') + 1), icon: x.split(' ')[0], income: !group, budget: 0, group }))).map((c, sort) => ({ ...c, sort }))
const ACCTS = [['acct-cash', 'كاش', 'cash'], ['acct-vf', 'فودافون كاش', 'phone'], ['acct-ipn', 'إنستاباي', 'swap']].map(([id, name, icon], sort) => ({ id, name, icon, cur: 'EGP', bal: 0, at: '', msg: false, wait: 0, src: '', sort }))
const $ = (q, e = document) => e.querySelector(q), $$ = (q, e = document) => [...e.querySelectorAll(q)]
const h = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
/** كلام أو مبلغ جاي من بره (المشاركة، أو ملف مش بتاعي): النوع بيتراجع قبل ما يتعرض أو يتحسب */
const str = v => typeof v === 'string' ? v : '', okA = a => Number.isSafeInteger(a) && a >= 0 && a <= 1e11
const local = { get: k => { try { return localStorage.getItem('daftar.' + k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem('daftar.' + k, v) } catch { } }, del: k => { try { localStorage.removeItem('daftar.' + k) } catch { } } }
const tab = { get: k => { try { return JSON.parse(sessionStorage.getItem('daftar.' + k)) } catch { return null } }, set: (k, v) => { try { v == null ? sessionStorage.removeItem('daftar.' + k) : sessionStorage.setItem('daftar.' + k, JSON.stringify(v)) } catch { } } }
const DEV = local.get('dev') || (local.set('dev', 'w-' + crypto.randomUUID().slice(0, 8)), local.get('dev')) || 'w-' + crypto.randomUUID().slice(0, 8)

// ---------- نفس منطق البرنامج (Core.kt) ----------
const latin = s => String(s).replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776).replace(/٫/g, '.').replace(/٬/g, ',')
const norm = s => latin(s).toLowerCase().replace(/[\u064B-\u0652ـ\u200B-\u200F\u2060-\u2069\uFEFF]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ڤ/g, 'ف').trim()
/** رسوم إنستاباي (xferFee في Core.kt): واحد في الألف، أقلها نص جنيه وأكترها عشرين، وداخلة في مبلغ الرسالة */
const IPN_FROM = new Date(2025, 3, 1).getTime(), ipnOn = n => Math.min(2000, Math.max(50, Math.floor((n + 500) / 1000)))
const ipnFee = g => { if (g <= 50) return 0; const n0 = Math.round(g * 1000 / 1001); return g - ([g - 50, g - 2000, n0, n0 - 1, n0 + 1, n0 - 2, n0 + 2].find(x => x > 0 && x + ipnOn(x) === g) ?? n0) }
const payFee = p => p.acct === 'acct-ipn' && p.dir < 0 && p.what === 'تحويل' && (p.cur || 'EGP') === 'EGP' && p.at >= IPN_FROM ? ipnFee(p.amount) : 0, payNet = p => p.amount - payFee(p)
/** رسوم إنستاباي مصروف لوحده جنب الحركة (feeTx في Inbox.kt) */
const feeRow = (p, id, date, time) => [id + '-f', 'tx', { kind: SPEND, person: null, cat: 'cat-xferfee', amount: payFee(p) || payExtra(p), cur: p.cur || 'EGP', date, time, note: payFee(p) ? 'رسوم إنستاباي' : 'مصاريف الخدمة', method: D.acct.get(p.acct)?.name || '', to: '', pair: null, photo: false, due: null }]
const feeCat = () => D.cat.has('cat-xferfee') ? [] : [['cat-xferfee', 'cat', { name: 'رسوم تحويل', icon: 'swap', income: false, budget: 0, sort: 92, group: OTHER }]]
/** رسوم التحويل اللي اتسجلت جنب الحركة (feeOf وfold وseek في Store.kt، وهنا tollOf). التخزين حركتين زي ما هو، والعرض صف واحد: «4,155» وتحته «4,140+15» */
const tollOf = t => { if (t.kind === INCOME || t.kind === TOOK) return 0; const f = D.txm.get(t.id + '-f'); return f && f.kind === SPEND && f.cat === 'cat-xferfee' && (f.cur || 'EGP') === (t.cur || 'EGP') ? f.amount : 0 }
/** القايمة من غير صف الرسوم اللي حركته معاه فيها، ومعاها رسوم كل حركة اتضمّت لها. اللي حركته مش في القايمة بيفضل صف لوحده، فالمجموع مابيتغيّرش */
const fold = l => { if (!l.some(t => t.cat === 'cat-xferfee')) return [l, new Map()]; const by = new Map(l.map(t => [t.id, t])), fees = new Map()
  for (const f of l) if (f.cat === 'cat-xferfee' && f.id.endsWith('-f')) { const m = by.get(f.id.slice(0, -2)); if (m && tollOf(m) === f.amount) fees.set(m.id, f.amount) }
  return [fees.size ? l.filter(t => !(t.id.endsWith('-f') && fees.has(t.id.slice(0, -2)))) : l, fees] }
/** نتيجة البحث في [l] بترتيبها، ورسوم كل حركة فيها بتيجي معاها */
const seekTx = (sk, l) => { const ids = new Set(l.filter(t => txHit(sk, t)).map(t => t.id)); return l.filter(t => ids.has(t.id) || t.cat === 'cat-xferfee' && t.id.endsWith('-f') && ids.has(t.id.slice(0, -2))) }
const feeParts = (a, fee) => fee > 0 && !S.hide ? `<small class="fp"><bdi dir="ltr">${fmt(a)}+${fmt(fee)}</bdi></small>` : ''
const fmt = m => { const a = Math.abs(m); return Math.floor(a / 100).toLocaleString('en-US') + (a % 100 ? '.' + String(a % 100).padStart(2, '0') : '') }
function calc(s) {
  const e = latin(s).replace(/[,\s]/g, '').replace(/[*xX]/g, '×').replace(/\//g, '÷').replace(/−/g, '-').replace(/[+\-×÷]+$/, ''), t = e.match(/[0-9.]+|[+\-×÷]/g)
  if (!t || t.join('') !== e || t.length % 2 === 0) return null
  const n = [], o = []
  for (let i = 0; i < t.length; i++) {
    if (i % 2) { if (!/^[+\-×÷]$/.test(t[i])) return null; o.push(t[i]); continue }
    if (!/^(\d+\.?\d*|\.\d+)$/.test(t[i])) return null
    n.push(+t[i])
    if (/[×÷]/.test(o.at(-1) || '')) { const b = n.pop(), a = n.pop(); if (o.pop() === '÷') { if (!b) return null; n.push(a / b) } else n.push(a * b) }
  }
  const r = Math.round(n.slice(1).reduce((a, b, i) => o[i] === '+' ? a + b : a - b, n[0]) * 100)
  return Math.abs(r) > 1e14 ? null : r
}
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const p2 = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, today = () => iso(new Date()), hms = () => { const d = new Date(); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(p2).join(':') } // بالثواني، عشان اللي اتسجل بعد تأكيد الرصيد بثواني يتحسب
const day = s => Math.round(Date.UTC(...s.split('-').map((x, i) => i === 1 ? x - 1 : +x)) / 864e5), fromDay = n => new Date(n * 864e5).toISOString().slice(0, 10)
const count = (n, one, two, few, many) => (n = +n || 0, n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`)
const daysAr = n => count(n, 'يوم', 'يومين', 'أيام', 'يوم')
const full = s => { const [y, m, d] = String(s ?? '').split('-'); return `${+d || 0} ${MONTHS[m - 1] || ''}` + (y === today().slice(0, 4) ? '' : ' ' + (+y || '')) }
const dayAr = s => { const n = day(today()) - day(s); return n === 0 ? 'النهاردة' : n === 1 ? 'امبارح' : n === -1 ? 'بكرة' : n > 1 && n < 7 ? 'من ' + daysAr(n) : full(s) }
const dueAr = n => n === 0 ? 'ميعادها النهاردة' : n === 1 ? 'ميعادها بكرة' : n < 0 ? 'فات ميعادها من ' + daysAr(-n) : 'فاضل ' + daysAr(n)
/** عمر الدين: بالأيام لحد 99، وبعدها بالشهور والسنين (زي ageAr وopenSince في Core.kt) */
const ageAr = s => { const n = day(today()) - day(s); if (n <= 0) return 'من النهاردة'; if (n === 1) return 'من امبارح'; if (n < 100) return 'من ' + daysAr(n); const [a, b, c] = s.split('-').map(Number), [y, m, d] = today().split('-').map(Number), k = (y - a) * 12 + m - b - (d < c), mon = x => count(x, 'شهر', 'شهرين', 'شهور', 'شهر'); return 'من ' + (k < 12 ? mon(k) : count(Math.floor(k / 12), 'سنة', 'سنتين', 'سنين', 'سنة') + (k % 12 ? ' و' + mon(k % 12) : '')) }
// من آخر حركة بينكم، فلو سلّفته كذا مرة بيتحسب من آخر مرة. [l] من الأقدم للأحدث
const openSince = (l, b) => b ? l.at(-1)?.date : undefined
/** سعر الدولار والريال واليورو بالجنيه (زي Rates في Wallet.kt): مرة كل 6 ساعات بالكتير، وبس لو فيه رصيد بعملة تانية */
let rates = (() => { try { return JSON.parse(local.get('rates') || '{}') } catch { return {} } })()
const needRates = curs => {
  if (!curs.some(c => c !== 'EGP') || Date.now() - (rates.at || 0) < 216e5) return
  rates.at = Date.now()
  fetch('https://open.er-api.com/v6/latest/EGP').then(r => r.json()).then(j => {
    // رد جاي من بره: أي سعر مش منطقي بيتشال
    const egp = {}; for (const k of ['USD', 'EUR', 'SAR']) { const v = j?.rates?.[k]; if (v > 0 && 1 / v > .01 && 1 / v < 1e5) egp[k] = 1 / v }
    if (Object.keys(egp).length) { rates = { at: Date.now(), egp }; local.set('rates', JSON.stringify(rates)); render() }
  }).catch(() => { })
}
const conv = (v, c = 'EGP') => c === 'EGP' ? v : rates.egp?.[c] ? Math.round(v * rates.egp[c]) : null
/** التفاصيل اللي رايحة لشخص: رسالة المحفظة من غير إعلانها ومن غير رصيدك إنت (زي shared في Core.kt) */
const shared = s => { s = (s || '').replace(/\n/g, ' '); const i = s.slice(40).search(/دلوقتي|دلوقتى|تقدر|يمكنك|اشترك|استمتع|كلم \*|اطلب \*|تابع |للمزيد|لمزيد|https?:|www\./); return (i < 0 ? s : s.slice(0, 40 + i)).replace(/\s*(?:رصيدك|رصيد (?:حساب|محفظ)\p{L}*ك|الرصيد (?:المتاح|الحالي))[^\d٠-٩]{0,40}[\d٠-٩][\d٠-٩.,٫٬]*(?:\s*(?:جنيه|ج\.?م|EGP))?/gu, '').trim() }
const timeAr = t => { const [a, b] = String(t || '12:00').split(':'); return `${(+a + 11) % 12 + 1}:${String(+b || 0).padStart(2, '0')} ${+a < 12 ? 'ص' : 'م'}` }
function nextDate(s, every, d0) {
  if (every === 'day') return fromDay(day(s) + 1); if (every === 'week') return fromDay(day(s) + 7)
  let [y, m, d] = s.split('-').map(Number); if (every === 'year') y++; else if (++m > 12) { m = 1; y++ }
  return `${y}-${p2(m)}-${p2(Math.min(d0 || d, new Date(Date.UTC(y, m, 0)).getUTCDate()))}`
}
const waPhone = p => { const raw = latin(p).trim(), d = raw.replace(/\D/g, ''), r = d.startsWith('00') ? d.slice(2) : raw.startsWith('+') ? d : /^01\d{9}$/.test(d) ? '2' + d : /^1\d{9}$/.test(d) ? '20' + d : d; return r.length >= 10 && r.length <= 15 ? r : '' }
const UNIT = 'كيلو|كيلوهات|جرام|لتر|علبه|علب|كيس|اكياس|باكو|باكت|كرتونه|رغيف|ارغفه|دسته|قطعه|قطع|حزمه|ازازه|ازايز|شيكاره|طبق|اطباق|رول|عبوه'
const QTY = `(?:\\d+(?:[.]\\d+)?|نص|ربع|تمن)(?:\\s*(?:${UNIT})(?![\\p{L}]))?(?:\\s+و?(?:نص|ربع)(?![\\p{L}]))?`
function splitQty(s) {
  const t = latin(s).replace(/×/g, ' ').trim().replace(/\s+/g, ' '), n = norm(t); if (n.length !== t.length) return [t, '']
  const m = new RegExp(`^${QTY}(?= )`, 'u').exec(n) || new RegExp(`(?<= )${QTY}$`, 'u').exec(n); if (!m) return [t, '']
  const name = (t.slice(0, m.index) + t.slice(m.index + m[0].length)).trim(); return /\p{L}/u.test(name) ? [name, t.slice(m.index, m.index + m[0].length).trim()] : [t, '']
}
const SECTIONS = Object.entries({
  'خضار وفاكهة': 'طماطم بصل بطاطس خيار فلفل ليمون جزر كوسه بدنجان باذنجان خضار خضروات فاكهه موز تفاح برتقال يوسفي مانجه مانجو عنب بطيخ ثوم توم خس جرجير بقدونس كزبره ملوخيه بسله فاصوليا',
  'لحوم وفراخ': 'لحمه لحوم فراخ سمك كبده سجق بانيه كفته مفرومه مفروم جمبري برجر بط حمام ديك', 'ألبان وبيض': 'لبن جبنه زبادي بيض زبده قشطه رايب', 'مخبوزات': 'عيش خبز فينو توست بقسماط كرواسون فطير كيك',
  'بقالة': 'سكر رز ارز زيت مكرونه شاي قهوه ملح دقيق عدس فول صلصه بهارات تونه سمنه مربي عسل حلاوه شيبسي بسكوت عصير مياه نسكافيه كاتشب مايونيز خل شعريه لوبيا حمص',
  'منظفات': 'منظفات صابون كلور ديتول برسيل مسحوق شامبو معجون مناديل فيري بامبرز حفاضات سلك جل معطر اريال', 'صيدلية': 'دوا دواء علاج برشام فيتامين قطره مرهم مسكن لزق'
}).map(([k, v]) => [k, v.split(' ')])
// كل قسم كارت بأيقونته ولونه، زي البرنامج (SEC_LOOK في Shop.kt). الألوان --p0..--p5 هي ألوان المشاريع
const SEC_LOOK = { 'خضار وفاكهة': ['leaf', 2], 'لحوم وفراخ': ['meat', 1], 'ألبان وبيض': ['egg', 0], 'مخبوزات': ['bread', 3], 'بقالة': ['basket', 5], 'منظفات': ['spray', 4], 'صيدلية': ['pill', 2] }
/** تأثير الحركة على رصيد: سالب خرج منه، وموجب دخله */
const on = (t, a) => (t.cur || 'EGP') !== a.cur || t.pair ? 0 : t.kind === MOVE ? (t.to === a.name ? t.amount : 0) - (t.method === a.name ? t.amount : 0) : t.method !== a.name ? 0 : t.kind === GAVE || t.kind === SPEND ? -t.amount : t.amount
const isBill = t => t.id.startsWith('bill-') || t.cat === 'cat-bills'
const sectionOf = s => { const w = norm(s).split(' ').flatMap(x => [x, x.replace(/^ال/, '')]); return SECTIONS.find(([, l]) => w.some(x => l.includes(x)))?.[0] || 'حاجات تانية' }

// ---------- رسايل الفلوس (زي Inbox.kt) ----------
const GIFT = 'هدية', CASHBACK = 'كاش باك', NEAR = 30 * 6e4, PHONE = /(?<!\d)(?:\+?2)?(01[0125]\d{8})(?!\d)/, QUARTERS = ['الربع الأول', 'الربع التاني', 'الربع التالت', 'الربع الرابع']
/** رسالة مسحتها إنت (wiped في Core.kt): مابتظهرش، وبتفضل متخزنة عشان ماترجعش والرصيد يفضل مظبوط. 0 يعني كانت مستنية وفلوسها محسوبة */
const wipedOut = p => (p.odd || '').startsWith('gone'), wiped = p => { const { id, ...j } = p; delete j.held; return [id, 'inbox', { ...j, state: 2, odd: 'gone' + (p.state === 0 || p.state === 3 && p.held ? '0' : '') + (p.odd ? 'x' : '') }] }
/** رسالة مابتتعرضش ولا بتتحسب (hidden في Inbox.kt): الكاش باك والشحن ببلاش رصيد خط مش فلوس، ونفس عملية رسالة تانية وصلت من مصدرها التاني */
const hidden = p => p.what === CASHBACK || p.what === GIFT || p.odd === 'dup' || wipedOut(p), SELF_TOPUP = /رصيد (?:موبايلك|خطك)/
/** شحن رصيد خطك إنت: اسمه «شحن رصيد لنفسي» (tx في Inbox.kt) */
const selfTop = p => p.what === 'شحن' && SELF_TOPUP.test(norm(p.text || ''))
const NUM = '\\d{1,3}(?:,\\d{3})+(?:\\.\\d{1,3})?|\\d+(?:\\.\\d{1,3})?', CURX = '(?:egp|usd|eur|sar|\\bl\\.?e\\b\\.?|جنيها?(?:ت)?(?:\\s+مصري)?|ج\\.?\\s?م(?![\\p{L}])\\.?|ج(?![\\p{L}.])|دولار|يورو|ريال(?:\\s+سعودي)?|\\$|€|£)'
/** مصاريف فوق المبلغ زي «مصاريف الخدمة 15 جنيه» (extra في Core.kt): الرصيد بيتخصم منه المبلغ ومصاريفه. رسوم إنستاباي جوه المبلغ، والسحب مصاريفه في «سحب كاش» */
const payExtra = p => !(p.dir < 0) || p.what === 'سحب نقدي' || p.what === GIFT || payFee(p) ? 0 : feeOf(p)
const FEE = new RegExp(`(?:مصاريف|رسوم|عمول[هة])(?:\\s+(?!رصيد)\\p{L}+){0,2}\\s*:?\\s*(${NUM})(?![\\d%])|خصم\\s*:?\\s*(${NUM})\\s*(?:${CURX})?\\s*(?:مصاريف|رسوم|عمول[هة])`, 'u')
const UTIL = /شحن\p{L}{0,2}\s+(?:عداد\s+)?(?:ال)?(?:كهربا|مياه|غاز)/u, LINE = /شحن\s+(?:ال)?رصيد(?!\s*(?:ال)?(?:محفظ|حساب|بطاق))|(?<!\p{L})(?:ال)?باق[هة]|ميجا|جيجا|كارت شحن/u
/** المصاريف اللي اتخصمت مع المبلغ، ودايماً أقل منه. الإعلان اللي في آخر الرسالة مابيتحسبش */
const feeOf = p => { const m = FEE.exec(norm(shared(p.text))), v = m ? calc(m[1] || m[2]) : 0; return v > 0 && v < p.amount ? v : 0 }

/** مكان كلام الرسوم في الرسالة عشان يتلوّن (feeSaid في Core.kt): أول «مصاريف الخدمة 15 جنيه» رقمها هو الرسوم بالظبط */
const FEE_SAID = new RegExp(`(?:مصاريف|رسوم|عمول[هة])(?:\\s+(?!رصيد)\\p{L}[\\p{L}\\p{M}]*){0,2}\\s*:?\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)(?:\\s*(?:جنيه|ج\\.م|جم|ج|EGP))?|خصم\\s*:?\\s*([0-9][0-9,]*(?:\\.[0-9]+)?)\\s*(?:جنيه|ج\\.م|جم|ج|EGP)?\\s*(?:مصاريف|رسوم|عمول[هة])`, 'gu')
const feeSaid = (s, fee) => { if (!(fee > 0)) return null; for (const m of latin(s).matchAll(FEE_SAID)) if (Math.round(+(m[1] || m[2]).replace(/,/g, '') * 100) === fee) return [m.index, m.index + m[0].length]; return null }
/**
 * البحث بأكتر من طريقة (Seek في Core.kt): كل كلمة لازم تلاقي نفسها، بأي ترتيب. رقم بيبدأ بصفر جزء من تليفون أو رقم عملية؛
 * رقم تاني مبلغ بالظبط (لوحده أو مع رسومه) أو سنة أو 6 أرقام أو أكتر من الرصيد أو رقم العملية؛ 15/12 و2026-12-15 و«15 ديسمبر» يوم؛
 * وأي كلمة تانية من النص أو من اسم اليوم زي «امبارح». «جنيه» بتتشال. null يعني البحث فاضي
 */
const SAME = new Map(['bبپp', 'tتط', 'dدض', 'gجغj', 'kقكqc', 'fفv', 'sسص', 'zذزظ', 'rر', 'lل', 'mم', 'nن', 'hحه', 'xخ', 'wو'].flatMap(g => [...g].map(c => [c, g[0]])))
/** نطق الاسم بحروفه الساكنة: «samir fouad» و«سمير فؤاد» واحد (sound في Core.kt) */
const sound = w => {
  const en = /[a-z]/i.test(w); let s = norm(w), open
  if (en) { s = s.replace(/^(?:el|al)-?(?=.{3})/, ''); open = /[aeiouy]$/.test(s); s = s.replace(/kh|sh|ch|gh|ou|oo|aw|au/g, m => ({ kh: 'x', sh: 'C', ch: 'C', gh: 'g' })[m] || 'w') }
  else { s = s.replace(/^ال(?=.{3})/, ''); open = /[اهيءئ]$/.test(s); if (s.length > 2) s = s.replace(/و$/, '').replace(/ه$/, '') }
  let o = ''; [...s].forEach((c, i) => { for (const k of c === 'ش' || c === 'C' ? 'C' : c === 'ث' ? 'th' : c === 'ؤ' ? 'w' : c === 'y' || c === 'ي' ? (i ? '' : 'y') : SAME.get(c) || '') if (o.at(-1) !== k) o += k })
  if (open && o.length > 1 && s.endsWith('w')) o = o.replace(/w$/, '')
  return o.length < 3 ? o + (open ? "'" : '') : o.length > 3 ? o.replace(/h$/, '') : o
}
const ring = names => (names || '').split(/[^\p{L}]+/u).filter(w => w.length > 2).map(w => { const z = sound(w); return z.length < 2 ? '' : (/^[a-z]/i.test(w) ? ' ~l:' : ' ~a:') + z + '~' }).join('')
const QM = MONTHS.map(norm), QDAY = new RegExp(`(?<![0-9/-])([0-9]{1,2})\\s*(${QM.join('|')})(?:\\s+([0-9]{4}))?`, 'g')
const seek = q => {
  const s = norm(q || '').replace(/(?:\+|00)20(?=1[0-9]{9})/g, '0').replace(QDAY, (_, d, m, y) => `${d}/${QM.indexOf(m) + 1}` + (y ? '/' + y : ''))
  const l = s.split(/\s+/).map(k => k.replace(/^[،,؛;:()«»"]+|[،,؛;:()«»"]+$/g, '')).filter(k => k && !/^(?:ج|ج\.م|جم|جنيه|جنيها|جنيهات|egp|le)$/.test(k)).map(k => {
    let m
    if ((m = /^([0-9]{4})-([0-9]{1,2})(?:-([0-9]{1,2}))?$/.exec(k))) { const pre = m[1] + '-' + p2(m[2]) + (m[3] ? '-' + p2(m[3]) : ''); return (a, t, d, raw) => d.startsWith(pre) || raw().includes(k) }
    if ((m = /^([0-9]{1,2})[/-]([0-9]{1,2})(?:[/-]([0-9]{2}|[0-9]{4}))?$/.exec(k))) { const tail = '-' + p2(m[2]) + '-' + p2(m[1]), yy = !m[3] ? '' : m[3].length === 2 ? '20' + m[3] : m[3]; return (a, t, d, raw) => (d.endsWith(tail) && d.startsWith(yy)) || raw().includes(k) }
    if (/^0[0-9]{2,}$/.test(k)) return (a, t, d, raw) => raw().includes(k)
    if (/^[0-9][0-9,]*(?:\.[0-9]+)?$/.test(k)) { const n = k.replace(/,/g, ''), v = Math.round(+n * 100); return (a, t, d, raw) => a === v || t() === v || (n.length === 4 && d.startsWith(n)) || (n.length >= 6 && raw().includes(n)) }
    const en = /[a-z]/.test(k), so = k.length > 2 && /^\p{L}+$/u.test(k) ? sound(k) : '', z = so.length > 1 ? so + '~' : ''
    return (a, t, d, raw, hay) => hay().includes(k) || !!z && (hay().includes('~l:' + z) || en && hay().includes('~a:' + z))
  })
  return l.length ? (amount, day, text, total, names = '') => { let r, x, tt; const raw = () => r ??= latin(text + ' ' + names).replace(/,/g, ''), hay = () => x ??= norm(`${text} ${names} ${dayAr(day)} ${full(day)} ${day.slice(0, 4)}`) + ring(names), tot = () => tt ??= typeof total === 'function' ? total() : total ?? amount; return l.every(f => f(amount, tot, day, raw, hay)) } : null
}
// رسالة أو حركة فيها البحث: الاسم والمرسل والنص، ومبلغها لوحده أو مع رسومها
// وصاحب رقمها على الهاتف وفي الديون (whose في Store.kt)، فاسمه بيجيب المتسجل بأي تصنيف واللي مكتوب فيه رقمه بس
const nameOf = n => { const k = n ? waPhone(n) : ''; return (k && (D.book[k] || D.byPhone.get(k) || D.said.get(k))) || '' }
const whose = sms => !sms ? '' : sms.split('\n\n').map(s => PHONE.exec(latin(s))?.[1]).filter(Boolean).flatMap(n => [nameOf(n), D.byPhone.get(waPhone(n))]).filter(Boolean).join(' ')
const payHit = (sk, p) => { const t = txOf(p); return sk(p.amount, stamp(p.at).slice(0, 10), `${p.src || ''} ${p.text || ''} ${t ? title(t) + ' ' + (t.note || '') + ' ' + (t.memo || '') : ''}`, () => { const e = payExtra(p); return e ? p.amount + e : payNet(p) }, [p.who, whoAr(p.what, p.who || ''), p.chat ? '' : whose(p.text), D.people.get(t?.person)?.name].filter(Boolean).join(' ')) }
const txHit = (sk, t) => sk(t.amount, t.date, [title(t), t.memo, t.sms, t.method, t.to].filter(Boolean).join(' '), () => t.amount + (D.txm.get(t.id + '-f')?.amount || 0) + (D.txm.get(t.id + '-x')?.amount || 0), [t.note, detail(t), whoOf(t), whose(t.note), whose(t.sms), D.people.get(t.person)?.name].filter(Boolean).join(' ')) // ponytail: المبلغ ومعاه رسومه أو ربح السحب (اللي في الرسالة)، إلا لو سلّمت كاش أكتر من اللي وصل فالمجموع مش مبلغ الرسالة، والرسالة نفسها بتتلاقي في صفحة الرسايل
/** حركات الشهر اللي في صفحة الفلوس (money)، عشان البحث يرجع لها لما يتمسح */
let LV = []
// شركة الخط نفسها: رسالة الشحن منها رصيد ونت. نفس الأسامي اللي في البرنامج
// شراء بالبطاقة من رسالة البنك («تم استخدام بطاقتكم … في KAZYON بمبلغ»): اقتراحه «مشتريات KAZYON» زي البرنامج (cardBuy في Core.kt)
const cardBuy = p => p.dir < 0 && p.what === 'شراء' && /استخدام (?:ال)?(?:بطاق|كارت)/.test(norm(p.text || ''))
const autoCat = p => { if (p.dir > 0) return null; const t = norm(shared(p.text)); return UTIL.test(t) ? 'cat-bills' : ['شحن', 'شراء', 'فاتورة', 'دفع'].includes(p.what) && LINE.test(t) ? 'cat-phone' : null }
/** شحن محفظة أو حساب حد: فلوس راحت لمحفظة تانية، يعني تحويل مش دفع */
const TOPUP = /شحن\s+(?:ال)?(?:رصيد\s*)?(?:ال)?(?:محفظ|حساب|بطاق)/u
/** فلتر الرسايل زي البرنامج، وكل رسالة في واحد بس: in استلام، out تحويل، cash سحب (أو اتسجلت سحب كاش)، pay دفع وشراء وفواتير، line شحن رصيد ونت */
const grp = p => p.what === GIFT ? 'line' : D.cashIds.has(p.id) || (p.what === 'سحب نقدي' && p.dir < 0) ? 'cash' : p.dir > 0 ? 'in'
  : (c => c === 'cat-phone' ? 'line' : c === 'cat-bills' || (['شراء', 'فاتورة', 'دفع', 'شحن', 'تبرع'].includes(p.what) && !(p.what === 'شحن' && TOPUP.test(norm(shared(p.text))))) ? 'pay' : 'out')(autoCat(p))
const numberOf = p => p.chat ? '' : PHONE.exec(latin(shared(p.text)))?.[1] || ''
/** الطرف التاني: اسمه من دفتر الهاتف أو من الدفتر، وإلا زي ما الرسالة كتباه */
const party = p => nameOf(numberOf(p)) || whoAr(p.what, p.who || '') || p.what || 'رسالة'
/** أي رقم موبايل جوه الكلام بيتكتب قبله اسم صاحبه، لو مش مكتوب أصلاً (named في People.kt) */
const named = (s = '') => /\d/.test(latin(s)) ? latin(s).replace(new RegExp(PHONE.source, 'g'), (m, n) => { const w = nameOf(n); return w && !norm(s).includes(norm(w)) ? w + ' ' + m : m }) : s
/** المحلات المشهورة اللي البنك بيكتبها بالإنجليزي (SHOPS_AR في Core.kt) */
const SHOPS = [['kazyon', 'كازيون'], ['(?:aswak +)?fath ?alla', 'فتح الله'], ['carrefour', 'كارفور'], ['seoudi', 'سعودي'], ['spinneys', 'سبينيس'], ['hyper ?one', 'هايبر وان'], ['breadfast', 'بريدفاست'], ['bim(?![a-z])', 'بيم'], ['aman(?![a-z])', 'أمان'], ['sahl(?![a-z])', 'سهل'], ['wehdet moro?u?r', 'وحدة مرور']].map(([k, v]) => [new RegExp(`(?<![a-z])(?<![a-z][ .-])${k}[a-z0-9]*(?:[ .*_&'-]+[a-z][a-z0-9]*)*`, 'gi'), new RegExp(`(?<![a-z])(?<![a-z][ .-])${k}[a-z0-9]*`, 'gi'), v])
/** [branch] لأ: اسم المحل بس، والإنجليزي اللي بعده كلام صاحب الدفتر فبيفضل */
const shopAr = (s = '', branch = true) => /[a-z]/i.test(s) ? SHOPS.reduce((x, [r, w, v]) => x.replace(branch ? r : w, v), s) : s, PLACES = ['دفع', 'شراء', 'تبرع', 'شحن', 'فاتورة'], whoAr = (what, who) => PLACES.includes(what) ? shopAr(who).trim() : who
/** المكان اللي في الرسالة لو هي شراء أو دفع أو تبرع، وفاضي لو طرفها رقم أو شخص. وتفاصيل حركة جاية من رسالة: الرقم والاسم مش فيها، مكانهم تحت اسم الحركة (placeOf وnoteOf في Core.kt) */
const placeOf = (what, who, card) => { who ||= ''; if (!PLACES.includes(what) || !/\p{L}/u.test(who)) return card ? 'مشتريات' : ''; const s = shopAr(who).trim(); return card || s !== who.trim() ? 'مشتريات ' + s : s }
const noteOf = p => placeOf(p.what, p.who, cardBuy(p)) || (selfTop(p) ? 'شحن رصيد لنفسي' : p.what === 'تحويل' || PLACES.includes(p.what) ? '' : p.what || '')
/** التفاصيل من غير رقم الطرف التاني ولا اسمه لو مكتوب في أولها (bareNote في Core.kt). ponytail: الرسالة الملزوقة كاملة بتتعرف من كلامها */
const TO_FROM = /(?:^|(?<=[\s،,:؛-]))(?:لـ?|من|الى|إلى|الي|إلي|على|علي|رقم|لرقم|برقم|موبايل|تليفون)[\s:]*$/u, edge = s => s.replace(/^[\s،,:؛;\-–_/|.]+|[\s،,:؛;\-–_/|.]+$/g, '')
const bareNote = (note, num, names, shop = '') => {
  if (!note?.trim() || note.length > 60 && /رصيدك|رقم العملي|تاريخ العملي/.test(note)) return note || ''
  let s = note; const l = latin(s)
  if (num && l.length === s.length) for (const m of [...l.matchAll(new RegExp(PHONE.source, 'g'))].reverse()) if (m[1] === num) { let a = s.slice(0, m.index); for (let i = 0; i < 2; i++) a = a.trimEnd().replace(TO_FROM, ''); s = [edge(a), edge(s.slice(m.index + m[0].length))].filter(Boolean).join(' ') }
  const n = names.map(x => (x || '').trim()).filter(x => /\p{L}.*\p{L}/u.test(x)).sort((a, b) => b.length - a.length).find(n => s.toLowerCase().startsWith(n.toLowerCase()) && !/[\p{L}\p{N}]/u.test(s[n.length] || ''))
  if (n) s = edge(s.slice(n.length))
  // اسم المحل بفرعه زي ما جه في الرسالة بيتكتب بالعربي من غير الفرع. وأي إنجليزي تاني كتبه صاحب الدفتر بعد اسم محل بيفضل
  const k = (shop || '').trim(), i = k ? s.toLowerCase().indexOf(k.toLowerCase()) : -1
  return i < 0 ? shopAr(s, false) : shopAr(s.slice(0, i), false) + shopAr(k) + shopAr(s.slice(i + k.length), false)
}
/** الطرف التاني في الحركة ورقمه، وتفاصيلها من غيرهم، واسمها ومعاه تفاصيلها (whoOf وnumOf وdetail وfull وmore وwhoLine في Store.kt). [w] جاية جاهزة في حسابات حد تاني، لأن رسايله مابتطلعش */
const once = (k, t, f) => { const m = D[k] ||= new Map(); if (!m.has(t)) m.set(t, f()); return m.get(t) }
const numOf = t => PHONE.exec(latin(shared((t.sms || '').split('\n\n')[0])))?.[1] || (t.kind === MOVE ? '' : PHONE.exec(latin(t.note || ''))?.[1]) || ''
const msgOf = t => !t.sms ? null : (D.msgs ||= new Map(D.inbox.map(p => [(p.text || '').split('\n\n')[0], p]))).get(t.sms.split('\n\n')[0]) || (t.id.startsWith('pay-') ? payOf(t.id.slice(4)) : null) || null
const whoOf = t => once('whos', t, () => { if (t.w) return t.w; const n = numOf(t), p = msgOf(t); return nameOf(n) || (/\p{L}/u.test(p?.who || '') ? whoAr(p.what, p.who) + (!n || latin(t.sms).includes(n) ? '' : ' ' + n) : n) })
/** الطرف التاني بالاسم بس، لاسم الحركة والسطر اللي تحته: الرقم مكانه نص الرسالة. بيتكتب هنا لو مكتوب بالإيد ومالوش اسم (whoName في Store.kt) */
const whoName = t => once('shows', t, () => { if (t.w) return t.w; const n = numOf(t), p = msgOf(t); return nameOf(n) || (/\p{L}/u.test(p?.who || '') ? whoAr(p.what, p.who) : n && !latin(t.sms || '').includes(n) ? n : '') })
const detail = t => t.kind === MOVE ? nameFor(t.note) : once('bares', t, () => { const n = numOf(t), p = msgOf(t), k = n ? waPhone(n) : '', place = placeOf(p?.what, p?.who), s = bareNote(t.note, n, [nameOf(n), D.said.get(k), D.byPhone.get(k), place ? '' : p?.who], p?.who); return place && norm(s) === norm(shopAr(p.who)) ? place : !t.person && (norm(s) === 'تحويل' || PLACES.includes(p?.what) && norm(s) === norm(p.what)) ? '' : s })
const byCat = t => (t.kind === SPEND || t.kind === INCOME) && !t.person && !t.refund && t.cat !== 'cat-xferfee', fullT = t => byCat(t) ? catNote(D.cat.get(t.cat)?.name, nameFor(detail(t))) || kindName(t.kind) : title(t)
const moreT = (t, n = fullT(t)) => { const s = nameFor(detail(t)); return norm(n).includes(norm(s)) || byCat(t) && n === fullT(t) ? '' : s }
/** [name] مكتوب في [text] كلمات كاملة ورا بعض، مش حروف جوه كلمة تانية: «زين» مش في «بنزين». أول كلمة ممكن قبلها و أو ب أو ل (saysName في Words.kt) */
const saysName = (text, name) => { const a = norm(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean), b = norm(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean); if (!b.length || b.length === 1 && TINY.includes(b[0])) return false
  for (let i = 0; i + b.length <= a.length; i++) if (b.every((w, j) => a[i + j] === w || j === 0 && a[i].length === w.length + 1 && 'وبل'.includes(a[i][0]) && a[i].endsWith(w))) return true; return false }
/** [num] بالرقم لو مالوش اسم، للي بيتبعت بره */
const whoLine = (t, n = fullT(t), num = false) => {
  const w = num ? whoOf(t) : whoName(t); if (!w || saysName(n, w)) return ''
  const p = D.people.get(t.person), k = numOf(t), first = s => { const x = s.trim().split(' ').find(x => /\p{L}.*\p{L}/u.test(x)); return x && sound(x) }; return p && (k && waPhone(p.phone || '') === waPhone(k) || first(w) && first(w) === first(p.name)) ? '' : w
}
const whoI = (s, c = '') => s ? `<i class="wl ${c}">${h(s)}</i>` : ''
/** في «بيتنا»: الرقم اللي ليه اسم بيتكتب اسمه مكانه (nameFor في People.kt) */
const nameFor = (s = '') => { const t = latin(s); return PHONE.test(t) ? t.replace(new RegExp(PHONE.source, 'g'), (m, n) => { const w = nameOf(n); return !w ? m : norm(t).includes(norm(w)) ? '' : w }).replace(/ {2,}/g, ' ').trim() : s }
// رصيد المحفظة المكتوب في رسالتها. ponytail: صيغ فودافون كاش بس (الهاتف بيقرا كل الصيغ)، عشان مصاريف السحب
const balOf = p => { const m = /رصيد(?:ك|\s+محفظتك|\s+حسابك)(?:\s+ف[يى]\s+فودافون\s+كاش)?\s+الحال[يى]\s*:?\s*(\d[\d,]*(?:\.\d+)?)/.exec(latin(p.text || '')); return m ? Math.round(+m[1].replace(/,/g, '') * 100) : null }
// اللي خرج من الرصيد فعلاً في رسالة سحب: فرق رصيدها عن آخر رسالة قبلها على نفس الرصيد، لو بين المبلغ والمبلغ + 2%
const drawn = p => { const b = balOf(p), q = b == null ? null : D.inbox.find(x => x.acct === p.acct && x.at < p.at && !x.chat && !x.odd && balOf(x) != null), d = q ? balOf(q) - b : null; return d != null && d >= p.amount && d <= p.amount + p.amount / 50 ? d : null }
const payOf = id => D.inbox.find(p => p.id === id), txOf = p => D.byPay.get(p.id) || (p.state === 1 ? D.bySms.get(p.text) : undefined)
/** شحن مش كاتب اللي اتخصم (زي raw في Inbox.kt): ممكن يكون اللي وصل للخط من غير الضريبة */
const rawJ = p => p.what === 'شحن' && p.dir < 0 && !/خصم/.test(p.text || '')
/** اللي بيتحسب في التقرير: من غير اللي مش فلوس والمصدر المختلف وكلام الشات والتحويل بين أرصدتك، ومن أول السجل لو اتضبط (زي counted) */
const counted = l => l.filter(p => p.state !== 2 && !p.odd && !p.chat && !hidden(p) && p.at >= D.recFrom && !D.moved.has(p.id) && !D.movedText.has(p.text))
/** حركة كتبتها بإيدك بنفس المبلغ في يوم الرسالة أو قبله أو بعده (proof في Inbox.kt): الرسالة ممكن تكون دليلها، فمابتتسجلش مع غيرها */
const proofOf = p => { if (p.chat || p.odd || p.what === GIFT) return null; const d = day(stamp(p.at).slice(0, 10)), name = D.acct.get(p.acct)?.name || '', ok = p.dir > 0 ? [TOOK, INCOME] : [GAVE, SPEND]
  return (D.bare.get(p.amount + ' ' + (p.cur || 'EGP')) || []).find(t => (ok.includes(t.kind) || (t.kind === MOVE && name && (p.dir > 0 ? t.to : t.method) === name)) && Math.abs(day(t.date) - d) <= 1) || null }
/** اللي ينفع يتسجل مع غيره (bulkOk في Inbox.kt): مش مصدر جديد، ولا شحن مش كاتب اللي اتخصم، ولا سحب (ده للكاش)، ولا هدية، ولا ممكن تكون دليل حركة كتبتها */
const bulkOk = p => !p.odd && !rawJ(p) && grp(p) !== 'cash' && p.what !== GIFT && !hidden(p) && !proofOf(p)
const stamp = ms => { const d = new Date(ms); return iso(d) + 'T' + [d.getHours(), d.getMinutes(), d.getSeconds()].map(p2).join(':') }
const inSpan = (p, lo, hi) => { const d = stamp(p.at).slice(0, 10); return d >= lo && d <= hi }
const shown = a => via(a) ? `إنستاباي (${a.name})` : a.name
/** الرسالة اتسجلت إيه، في القايمة */
const became = p => { if (p.state === 2) return p.what === CASHBACK ? 'هدية كاش باك، مش في الرصيد' : p.odd === 'new' ? 'مصدرها مش موثوق' : 'مش فلوس'; if (p.state === 3) return 'للمعاينة، مش متسجلة'; if (p.odd === 'new') return 'مصدر جديد، أكّده من البرنامج'; const t = txOf(p); if (!t) return p.state ? 'اتسجلت' : 'مستنية تصنّفها'; return t.kind === MOVE && t.proj ? title(t) : t.kind === MOVE ? ([t.method, t.to].includes(D.acct.get('acct-cash')?.name) ? 'سحب كاش' : 'بين أرصدتك') : loan(t) ? `${t.kind === GAVE ? 'أديت' : 'أخدت من'} ${D.people.get(t.person)?.name || ''}` : fullT(t) }
/** وفي التقرير: التصنيف، والسلف كلها في سطر */
const label = p => { const t = txOf(p); return !t ? (p.state ? 'اتسجلت من غير حركة' : 'لسه ماتصنفتش') : loan(t) ? (t.kind === GAVE ? 'سلف لأشخاص' : 'من أشخاص') : D.cat.get(t.cat)?.name || (t.kind === INCOME ? 'دخل من غير تصنيف' : 'مصروف من غير تصنيف') }

// ---------- البيانات ----------
const S = { tok: null, exp: 0, mail: null, rows: new Map(), files: new Map(), photos: new Map(), root: null, since: '', fullAt: 0, pending: new Map(), state: 'out', view: tab.get('view') || 'home', pj: tab.get('pj') || null, boot: null, who: null, month: today().slice(0, 7), by: 'cat', q: '', touched: 0, per: 1, pk: '', from: '', to: '', mf: 'all', mg: '', mo: new Set(), mq: '', mn: 150, day: '', ready: false, load: '' }
let D = null
/** ساعة الكمبيوتر ممكن تكون غلط، و«الأحدث يكسب» محتاج وقت صح زي الهاتف: الفرق بيتحسب من ساعة الخادم */
let skew = 0
const clock = () => Date.now() + skew, tune = () => fetch('icon.svg', { method: 'HEAD', cache: 'no-store' }).then(r => { const d = Date.parse(r.headers.get('date')) - Date.now(); skew = Math.abs(d) > 6e4 ? d : 0 }).catch(() => { })
/** حركة تتعرض وتتحسب: نوعها ومبلغها ويومها مظبوطين، وكلامها نص. الصف البايظ (ملف اتلعب فيه، أو حسابات حد تاني) بيتساب بره */
const TXK = [GAVE, TOOK, SPEND, INCOME, MOVE], saneTx = t => { if (!TXK.includes(t.kind) || !Number.isFinite(t.amount) || !/^\d{4}-\d\d-\d\d$/.test(t.date)) return false
  for (const k of ['time', 'cur', 'due', 'note', 'memo', 'sms', 'method', 'to']) if (t[k] != null && typeof t[k] !== 'string') t[k] = k === 'time' ? '12:00:00' : k === 'cur' ? 'EGP' : k === 'due' ? null : ''
  return true }
/** شخص اتمسح من النسخة دي وطالع: حركاته بتفضل محسوبة في الأرصدة، فمسحه مايغيّرش رصيد محفظة (ORPHAN_FROM في Store.kt). اللي اتمسح قبلها زي ما هو، عشان الأرصدة الحالية ماتتحركش */
const ORPHAN_FROM = Date.UTC(2026, 11, 27)
function derive() {
  const of = t => [...S.rows].filter(([, r]) => r.t === t && !r.x && r.j && typeof r.j === 'object').map(([id, r]) => ({ id, ...r.j }))
  const cats = new Map(CATS.map(c => [c.id, c])), accts = new Map(ACCTS.map(a => [a.id, { ...a }]))
  for (const [id, r] of S.rows) { const j = r.j && typeof r.j === 'object' ? r.j : null; if (!r.x && !j) continue; if (r.t === 'cat') r.x ? cats.delete(id) : cats.set(id, { id, ...j, name: str(j.name), group: str(j.group) || CATS.find(c => c.id === id)?.group || OTHER }); else if (r.t === 'acct') r.x ? accts.delete(id) : accts.set(id, { id, ...j, name: str(j.name) }) }
  const people = new Map(of('person').filter(p => typeof p.name === 'string').map(p => [p.id, p])), ghost = new Set([...S.rows].filter(([, r]) => r.t === 'person' && r.x && r.u >= ORPHAN_FROM).map(([id]) => id)), every = of('tx').filter(saneTx).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.time < b.time ? -1 : a.time > b.time ? 1 : a.id < b.id ? -1 : 1), txs = every.filter(t => !t.person || people.has(t.person)), held = ghost.size ? every.filter(t => !t.person || people.has(t.person) || ghost.has(t.person)) : txs
  for (const p of people.values()) { p.txs = []; p.bal = {} }
  for (const t of txs) if (t.person && (t.kind === GAVE || t.kind === TOOK)) { // سلف وسداد بس: مصروف أو فاتورة عمرها ما تدخل في «ليك» و«عليك»
    const p = people.get(t.person), c = t.cur || 'EGP'; p.txs.push(t); p.bal[c] = (p.bal[c] || 0) + t.kind * t.amount
  }
  for (const p of people.values()) { p.since = {}; for (const [c, b] of Object.entries(p.bal)) if (b) p.since[c] = openSince(p.txs.filter(t => (t.cur || 'EGP') === c), b) }
  // الرصيد زي ما اتأكد، وبعده كل حركة اتسجلت عليه، ورسايل وصلت على الهاتف ولسه ماتصنفتش
  for (const a of accts.values()) a.has = (a.bal || 0) + (a.wait || 0) + held.reduce((x, t) => (t.cut || t.date + 'T' + t.time) > (a.at || '') ? x + on(t, a) : x, 0)
  // رسايل الفلوس اللي الهاتف شافها، وكل رسالة اتسجلت إيه، وأسماء أرقامها من دفتر الهاتف
  const inbox = of('inbox').sort((a, b) => b.at - a.at), byPay = new Map(), bySms = new Map(), moved = new Set(), movedText = new Set(), byPhone = new Map(), bk = S.rows.get('book')
  for (const t of txs) { if (t.id.startsWith('pay-')) byPay.set(t.id.slice(4), t); if (t.kind === MOVE && !t.proj) moved.add(t.id.replace(/^pay-/, '')); for (const s of t.sms ? [...t.sms.split('\n\n'), t.sms] : []) { if (!bySms.has(s)) bySms.set(s, t); if (t.kind === MOVE && !t.proj) movedText.add(s) } }
  for (const p of people.values()) { const k = waPhone(p.phone || ''); if (k) byPhone.set(k, p.name) }
  // الاسم اللي رسالة المحفظة كتبته قصاد الرقم (said في Store.kt)
  const said = new Map(); for (const p of inbox) if (p.dir > 0 && !p.chat && (p.text || '').includes('سم ') && /\p{L}/u.test(p.who || '')) { const k = waPhone(PHONE.exec(latin(p.text))?.[1] || ''); if (k && !said.has(k)) said.set(k, p.who) }
  const bare = new Map(); for (const t of txs) if (!t.sms && !t.id.endsWith('-s')) { const k = t.amount + ' ' + (t.cur || 'EGP'); (bare.get(k) || bare.set(k, []).get(k)).push(t) }
  const rec = S.rows.get('record'), recFrom = rec && !rec.x ? +rec.j?.from || 0 : 0
  const cn = accts.get('acct-cash')?.name, cashIds = new Set(cn ? txs.filter(t => t.kind === MOVE && t.id.startsWith('pay-') && (t.method === cn || t.to === cn)).map(t => t.id.slice(4)) : [])
  // الأكتر استعمالاً في آخر 6 شهور الأول: المجموعات، وجوه كل مجموعة
  const from = fromDay(day(today()) - 180), uses = Object.create(null), by = Object.create(null); for (const t of txs) if (t.cat && t.date >= from) uses[t.cat] = (uses[t.cat] || 0) + 1
  const rank = (a, b) => (uses[b.id] || 0) - (uses[a.id] || 0) || (a.sort ?? 99) - (b.sort ?? 99), used = l => l.reduce((x, c) => x + (uses[c.id] || 0), 0), first = l => Math.min(...l.map(c => c.sort ?? 99))
  for (const c of cats.values()) if (!c.income) (by[c.group] ??= []).push(c)
  const groups = Object.entries(by).map(([g, l]) => [g, l.sort(rank)]).sort((a, b) => used(b[1]) - used(a[1]) || first(a[1]) - first(b[1]))
  // نفس حساب المواعيد في البرنامج: السداد بيقفل أقرب سلفة ليها ميعاد، مش الرصيد القديم
  const owed = []
  for (const p of people.values()) for (const [cur, b] of Object.entries(p.bal)) if (b) {
    const sign = b > 0 ? GAVE : TOOK, all = p.txs.filter(t => (t.cur || 'EGP') === cur), loans = all.filter(t => t.kind === sign && t.due).sort((a, b) => a.due < b.due ? -1 : 1), left = loans.map(l => l.amount)
    for (const pay of all.filter(t => t.kind === -sign)) { let m = pay.amount; loans.forEach((l, i) => { if (m > 0 && pay.date + pay.time >= l.date + l.time) { const x = Math.min(m, left[i]); left[i] -= x; m -= x } }) }
    let rest = Math.abs(b); for (let i = loans.length - 1; i >= 0; i--) { const x = Math.min(left[i], rest); rest -= x; if (x > 0) owed.push({ p, date: loans[i].due, left: sign * x, cur }) }
    if (p.due) owed.push({ p, date: p.due, left: b, cur })
  }
  D = { people, txs, txm: new Map(txs.map(t => [t.id, t])), uses, groups, accts: [...accts.values()].sort((a, b) => (a.sort ?? 99) - (b.sort ?? 99) || (a.name < b.name ? -1 : 1)), cats: [...cats.values()].sort((a, b) => (a.sort ?? 99) - (b.sort ?? 99)), cat: cats, recurs: of('recur').filter(r => r.bill && typeof r.next === 'string').sort((a, b) => a.next < b.next ? -1 : 1), items: of('item').map(x => ({ ...x, name: str(x.name), state: [0, 1, 2, 3].includes(x.state) ? x.state : 0 })).sort((a, b) => (a.added + norm(a.name)) < (b.added + norm(b.name)) ? -1 : 1), owed: owed.sort((a, b) => a.date < b.date ? -1 : 1), acct: accts, inbox, pays: inbox.filter(p => p.state === 0 && !hidden(p)), bare, recFrom, book: bk && !bk.x ? bk.j?.n || {} : {}, byPay, bySms, moved, movedText, byPhone, said, cashIds, projs: of('proj').map(pNorm).filter(p => okDay(p.start) && p.name).sort((a, b) => a.start < b.start ? 1 : a.start > b.start ? -1 : 0), gold: (g => g && !g.x ? g.j : null)(S.rows.get('gold')) }
}
/** كل تعديل بيظهر في ساعته، ويتبعت لجوجل بعدها. لو النت قطع بيفضل مستني في التبويب ده */
function put(list) {
  if (G) return gPut(list)
  for (const [id, t, j, x] of list) { const old = S.rows.get(id); if (old && old.t !== t) { console.warn('put', t, 'over', old.t); continue } // الصف مابيغيّرش نوعه: معرّف غلط مايمسحش حساب ولا مفتاح
    const r = { t, u: Math.max(clock(), (old?.u || 0) + 1), x: x ? 1 : 0, j: j ?? old.j }; S.rows.set(id, r); S.pending.set(id, r); if (draft?.t?.id === id && draft.u != null) draft.u = r.u }
  tab.set('pending', [...S.pending]); S.touched = Date.now(); derive(); render(); flush()
}

// ---------- جوجل درايف ----------
class Auth extends Error { }
async function call(method, path, body, type) {
  if (G) throw Error('guest') // حسابات المشترك مفتوحة: جوجل بتاعي مابيتلمسش
  if ((!S.tok || Date.now() > S.exp) && !await renew()) throw new Auth('expired')
  const go = () => fetch(API + path, { method, body, headers: { Authorization: 'Bearer ' + S.tok, ...(type ? { 'Content-Type': type } : {}) } })
  let r = await go(); if (r.status === 401 && await renew()) r = await go()
  if (r.status === 401) throw new Auth('401')
  if (!r.ok) throw Object.assign(Error('drive ' + r.status), { status: r.status, body: await r.text() })
  return r
}
const has = v => `properties has { key='daftar' and value='${v}' }`
async function list(q) {
  const out = []; let page = ''
  do { const o = await (await call('GET', `/drive/v3/files?pageSize=1000&spaces=drive&fields=${encodeURIComponent('nextPageToken,files(id,md5Checksum,modifiedTime,size,properties)')}&q=${encodeURIComponent(q)}${page ? '&pageToken=' + encodeURIComponent(page) : ''}`)).json(); out.push(...o.files); page = o.nextPageToken || '' } while (page)
  return out
}
async function read(id) {
  const b = new Uint8Array(await (await call('GET', `/drive/v3/files/${id}?alt=media`)).arrayBuffer())
  return (await (b[0] === 0x1f && b[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))) : new Response(b)).json()).rows
}
async function send(id, meta, data, type) {
  const b = 'daftar' + crypto.randomUUID().replace(/-/g, '')
  const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, data, `\r\n--${b}--`])
  return (await call(id ? 'PATCH' : 'POST', `/upload/drive/v3/files${id ? '/' + id : ''}?uploadType=multipart&fields=id,md5Checksum`, body, 'multipart/related; boundary=' + b)).json()
}
async function root() {
  if (S.root) return S.root
  const l = await list(`trashed=false and ${has('root')}`)
  S.root = l.sort((a, b) => a.modifiedTime < b.modifiedTime ? -1 : 1)[0]?.id || (await (await call('POST', '/drive/v3/files?fields=id', JSON.stringify({ name: 'دفتر الحساب', mimeType: 'application/vnd.google-apps.folder', properties: { daftar: 'root' } }), 'application/json; charset=UTF-8')).json()).id
  return S.root
}
async function pull() {
  const all = !S.files.size || Date.now() - S.fullAt > 36e5
  const l = await list(all ? `trashed=false and (${has('rows')} or ${has('root')} or ${has('photo')})` : `trashed=false and modifiedTime > '${S.since}'`)
  let changed = false
  if (all) { const ids = new Set(l.map(f => f.id)); for (const id of S.files.keys()) if (!ids.has(id)) S.files.delete(id); S.root = l.filter(f => f.properties?.daftar === 'root').sort((a, b) => a.modifiedTime < b.modifiedTime ? -1 : 1)[0]?.id || null; S.fullAt = Date.now() }
  for (const f of l) { const p = f.properties || {}; if (p.daftar === 'photo' && !(S.photos.get(p.row)?.u >= +p.u)) { S.photos.set(p.row, { id: f.id, u: +p.u }); changed = true } }
  // الملفات بتتنزّل 6 مع بعض (ملف لكل شهر من كل جهاز). ponytail: 6 قريب من حد المتصفح لنفس الموقع
  const want = l.filter(f => f.properties?.daftar === 'rows' && S.files.get(f.id)?.h !== f.md5Checksum); let next = 0, done = 0, err = null
  // التقدم بحجم الملفات مش عددها: شهر مليان مش زي شهر فاضي. ponytail: الوقت الباقي بسرعة اللي نزل لحد دلوقتي، فأول ثانية بيبقى تقريبي
  const kb = f => +f.size || 1, all0 = want.reduce((x, f) => x + kb(f), 0), t0 = Date.now(); let got = 0
  const tick = () => { S.load = want.length ? { n: got / all0, done, all: want.length, left: got && Date.now() - t0 > 700 ? (Date.now() - t0) * (all0 - got) / got / 1000 : null } : null; loadTick() }
  if (S.state === 'offline') status('loading'); tick()
  await Promise.all(Array.from({ length: Math.min(6, want.length) }, async () => {
    while (next < want.length && !err) {
      const f = want[next++], p = f.properties
      try { for (const r of await read(f.id)) { const mine = S.rows.get(r.i); if (!mine || r.u > mine.u) { S.rows.set(r.i, { t: r.t, u: r.u, x: r.x ? 1 : 0, j: r.j }); S.pending.delete(r.i); changed = true } } } catch (e) { err ??= e; continue }
      S.files.set(f.id, { h: f.md5Checksum, m: p.m, dev: p.dev }); got += kb(f); done++; tick()
    }
  }))
  if (err) throw err   // اللي اتنزّل بيفضل، والباقي في الدورة الجاية
  const last = l.map(f => f.modifiedTime).sort().at(-1); if (last) S.since = new Date(new Date(last) - 12e4).toISOString()
  return changed
}
async function push() {
  if (!S.pending.size) return
  const write = async () => {
    const by = Map.groupBy ? Map.groupBy([...S.pending], ([, r]) => new Date(r.u).toISOString().slice(0, 7)) : [...S.pending].reduce((m, e) => { const k = new Date(e[1].u).toISOString().slice(0, 7); m.set(k, [...(m.get(k) || []), e]); return m }, new Map())
    for (const [m, part] of by) {
      // تبويب تاني من نفس المتصفح ممكن يكون كتب في الملف، فبنقراه من جديد جوه القفل قبل ما نكتب
      const f = (await list(`trashed=false and ${has('rows')} and properties has { key='dev' and value='${DEV}' }`)).find(f => f.properties.m === m)
      const rows = new Map((f ? await read(f.id) : []).map(r => [r.i, r])); for (const [i, r] of part) if (!(rows.get(i)?.u > r.u)) rows.set(i, { i, t: r.t, u: r.u, x: r.x, j: r.j })
      const gz = await new Response(new Blob([JSON.stringify({ v: 1, rows: [...rows.values()] })]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
      const r = await send(f?.id, { name: `حسابات ${m} (صفحة الويب).json.gz`, properties: { daftar: 'rows', m, dev: DEV }, ...(f ? {} : { parents: [await root()] }) }, gz, 'application/gzip')
      S.files.set(r.id, { h: r.md5Checksum, m, dev: DEV })
      for (const [i, r] of part) if (S.pending.get(i) === r) S.pending.delete(i)
      tab.set('pending', S.pending.size ? [...S.pending] : null)
    }
  }
  return navigator.locks ? navigator.locks.request('daftar', write) : write()
}
let running = false, again = false
async function flush() { // دورة واحدة: ابعت اللي مستني، وبعدين اقرا الجديد
  if (!S.mail || G) return
  if (running) { again = true; return }
  running = true; if (S.state !== 'offline') status(S.pending.size ? 'saving' : S.state === 'ok' ? 'ok' : 'loading') // النت مقطوع: السحابة بتفضل عليها الخط لحد ما جوجل ترد فعلاً
  // أول قراية بعد الدخول: الصفحة بتفضل على شاشة التحميل لحد ما تخلص
  try { await push(); if (await pull() || !S.ready) { S.ready = true; derive(); render() } status('ok'); houseRun() }
  catch (e) { console.warn(e); status(e instanceof Auth ? 'expired' : e.status === 403 && /storageQuota/.test(e.body) ? 'full' : 'offline') }
  running = false; if (again) { again = false; flush() }
}
/** مزامنة حية مع الهاتف: كل 3 ثواني لحد نص ساعة من آخر لمسة، وبعدها كل 10 ثواني، وواقفة لما التبويب يستخبى */
setInterval(() => { if (S.mail && !document.hidden && S.state !== 'expired' && Date.now() - last >= (Date.now() - S.touched < 18e5 ? 3e3 : 1e4)) { last = Date.now(); flush() } }, 1000)
let last = Date.now()
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.mail && S.state !== 'expired') { last = Date.now(); flush() } })
addEventListener('online', () => S.mail && flush())
addEventListener('offline', () => S.mail && S.state !== 'expired' && status('offline'))
addEventListener('beforeunload', e => { if (S.pending.size || S.ups.size || G?.dirty.size) e.preventDefault() })
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { S.touched = Date.now() }, { passive: true })

/** تحت الفتحة: قد إيه وباقي كام */
function loadTick() {
  const e = $('#load'), l = S.load; if (!e) return; $('b', e).textContent = loading(); const p = l ? Math.floor(l.n * 100) : 0
  $('progress', e).value = p; $('small', e).textContent = !l || S.state === 'offline' ? '' : `${p}%، ملف ${l.done} من ${l.all}` + (l.left == null || l.done === l.all ? '' : l.left < 2 ? '، ثانية ويفتح' : `، باقي حوالي ${count(Math.round(l.left), 'ثانية', 'ثانيتين', 'ثواني', 'ثانية')}`)
}
const loading = () => S.state === 'loading' || S.state === 'ok' ? 'بيجيب الدفتر من جوجل درايف' : SAY[S.state]
const SAY = { loading: 'بيقرا الدفتر', saving: 'بيحفظ على جوجل', ok: 'محفوظ على جوجل', offline: 'النت مقطوع، وهيكمّل لوحده', expired: 'الدخول خلص، كمّل بدوسة', full: 'مساحة جوجل درايف مليانة', out: '' }
function status(s) {
  // «خليني داخل» مقفولة والدخول خلص: ترجع لصفحة الدخول. التعديلات اللي ماوصلتش محفوظة في التاب، وبتترفع أول ما تدخل بنفس الحساب. مفتوحة: الصفحة بتفضل مكانها، وأول دوسة بتكمّل (quietly)
  if (s === 'expired' && S.mail && !keepOn()) { S.mail = null; S.boot = null; S.tok = null; S.state = 'out'; tab.set('tok', null); local.del('tok'); dlg()?.close?.(); $('#app').className = ''; render(); return }
  if (S.state === s) return; S.state = s; const e = $('#status'); if (e) { e.dataset.s = s; e.title = SAY[s]; e.setAttribute('aria-label', SAY[s]) } loadTick(); const b = $('#again'); if (b) b.hidden = s !== 'expired' }

// ---------- الدخول ----------
let client
async function enter(tok, sec) {
  S.tok = tok; S.exp = Date.now() + (sec - 60) * 1000; S.askAt = 0; $('#login')?.classList.add('busy')
  try {
    await tune()
    const mail = TEST ? tok.slice(5) : (await (await call('GET', '/drive/v3/about?fields=user(emailAddress)')).json()).user.emailAddress
    if (S.mail && S.mail !== mail) { S.rows.clear(); S.files.clear(); S.photos.clear(); S.pending.clear(); S.root = null; S.since = ''; S.who = null; S.ready = false; tab.set('pending', null) }
    if (!S.mail && tab.get('mail') === mail) for (const [i, r] of tab.get('pending') || []) { S.pending.set(i, r); S.rows.set(i, r) }
    S.mail = mail; S.boot = null; houseLoad(); tab.set('mail', mail); tab.set('tok', { tok, exp: S.exp }); local.set('tok', JSON.stringify({ tok, exp: S.exp, mail })); status('loading'); derive(); render(); await flush()
  } catch (e) { console.warn(e); const boot = S.boot != null; S.boot = null; S.tok = null; tab.set('tok', null); if (e instanceof Auth || !boot) local.del('tok'); if (!S.mail) { if (boot) S.state = 'out'; render(); if (!boot) toast('الدخول ماكملش، جرّب تاني') } else status('expired') }
}
/** اللي شغّلوا الدخول بالبصمة على المتصفح ده: [{id, mail, name, pic}]. المفتاح نفسه في قفل الجهاز، وهنا رقمه بس */
const passes = () => { try { return JSON.parse(local.get('pass')) || [] } catch { return [] } }, passSave = l => l.length ? local.set('pass', JSON.stringify(l)) : local.del('pass')
const passFail = e => { console.warn(e); toast(e.name === 'NotAllowedError' ? 'البصمة ماكملتش. جرّب تاني، أو ادخل بجوجل' : e.name === 'InvalidStateError' ? 'الجهاز ده متسجل قبل كده' : 'المتصفح ده مارضيش يستعمل البصمة') }
async function passOn() {
  const rnd = crypto.getRandomValues(new Uint8Array(32)), mail = S.mail, user = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mail))) // رقم ثابت للحساب: التسجيل تاني بيحل محل القديم مش بيزوّد مفتاح
  try {
    const c = await navigator.credentials.create({ publicKey: { rp: { name: 'دفتر الحساب' }, user: { id: user, name: mail, displayName: meName() || mail }, challenge: rnd, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, hints: ['client-device', 'hybrid'], timeout: 12e4 } })
    passSave([...passes().filter(p => p.mail !== mail), { id: Lock.to64(new Uint8Array(c.rawId)), mail, name: meName(), pic: mePic() }]); render(); toast('الدخول بالبصمة اشتغل على الجهاز ده')
  } catch (e) { passFail(e) }
}
function passOff() {
  const l = passes(), p = l.find(p => p.mail === S.mail); passSave(l.filter(x => x !== p)); render(); toast('الدخول بالبصمة اتقفل على الجهاز ده')
  if (p) window.PublicKeyCredential?.signalUnknownCredential?.({ rpId: location.hostname, credentialId: p.id.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }).catch(e => console.warn(e)) // بيشيل المفتاح من مدير كلمات السر لو المتصفح بيعرف
}
/** بعد البصمة: الدخول المحفوظ لو لسه شغال، وإلا جوجل بنفس الحساب من غير اختيار.
 *  ponytail: قفل على الشاشة بس. إذن جوجل نفسه في المتصفح، فاللي معاه الجهاز مفتوح يقدر يدخل بزرار جوجل. قفل أقوى: الخادم مايجددش الإذن (web-go) غير بعد ما يتأكد من البصمة بنفسه */
async function passIn(mail) {
  const p = passes().find(p => p.mail === mail); if (!p) return
  try {
    const c = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: Lock.un64(p.id) }], userVerification: 'required', timeout: 12e4 } })
    if (!(new Uint8Array(c.response.authenticatorData)[32] & 4)) throw Error('no user verification')
  } catch (e) { return passFail(e) }
  const t = savedTok(); if (t?.mail === mail) { S.boot = mail; S.state = 'loading'; render(); return enter(t.tok, (t.exp - Date.now()) / 1000 + 60) }
  if (stay()?.mail === mail) return comeBack()
  TEST ? enter('test:' + mail, 3600) : login('', mail)
}
const okTok = t => t?.exp > Date.now() + 6e4 ? t : null, savedTok = () => { try { return okTok(JSON.parse(local.get('tok'))) } catch { return null } }
/** الدخول الثابت: إذن جوجل الدايم مقفول في المتصفح ده، ومفتاح القفل على خادمنا (web-in وweb-go في house.php). محدش فيهم لوحده يفتح حاجة، والخروج بيمسح المفتاح */
const stay = () => { try { return JSON.parse(local.get('stay')) } catch { return null } }, keepOn = () => local.get('keep') !== '0', unstay = () => { const s = stay(); local.del('stay'); if (s) housePost({ op: 'web-out', s: s.s }).catch(e => console.warn(e)) }
let fresh = null
/** إذن جديد من غير ما حد يحس، أو اللي تبويب تاني جدده. false يعني مفيش دخول ثابت أو اتلغى. النت مقطوع بيرمي غلط عادي، فالصفحة بتستنى ومابتخرجش */
const renew = () => fresh ??= (async () => {
  const s = stay(), t = savedTok(), mail = S.mail || S.boot, set = (tok, exp) => { S.tok = tok; S.exp = exp; tab.set('tok', { tok, exp }) }
  if (t?.mail === mail && t.tok !== S.tok) { set(t.tok, t.exp); return true } if (!s || s.mail !== mail) return false
  try { const o = await housePost({ op: 'web-go', s: s.s }); set(o.tok, Date.now() + (o.sec - 60) * 1000); local.set('tok', JSON.stringify({ tok: o.tok, exp: S.exp, mail })); return true } catch (e) { if (e.status !== 401) throw e; local.del('stay'); return false }
})().finally(() => { fresh = null })
/** الموقع اتفتح والدخول الثابت شغال: يدخل على طول. النت مقطوع: يفضل يحاول */
async function comeBack() {
  S.mail = null; S.boot = stay().mail; S.tok = null; S.state = 'loading'; render()
  try { if (await renew()) return enter(S.tok, (S.exp - Date.now()) / 1000 + 60) } catch (e) { console.warn(e); status('offline'); return setTimeout(() => S.boot && !S.mail && stay() && comeBack(), 5000) }
  S.boot = null; S.state = 'out'; render()
}
/** أول دخول: جوجل بيدّي كود، والخادم بيرجّع بيه إذن الساعة والإذن الدايم مقفول */
async function webIn(code) {
  $('#login')?.classList.add('busy')
  try { const o = await housePost({ op: 'web-in', code }); unstay(); if (o.s) local.set('stay', JSON.stringify({ mail: o.mail, s: o.s })); else S.web = false; enter(o.tok, o.sec) } catch (e) { console.warn(e); if (e.status !== 403) S.web = false; /* المرة الجاية بالطريقة العادية، عشان عطل هنا مايقفلش الدخول */ $('#login')?.classList.remove('busy'); toast(e.status === 403 ? 'لازم توافق على ملفات دفتر الحساب عشان أقدر أفتحها' : 'الدخول ماكملش، جرّب تاني') }
}
/** مفيش دخول ثابت: قبل ما إذن الساعة يخلص، أو بعده، أول دوسة في الصفحة بتجيب غيره. جوجل بيفتح نافذة ويقفلها لوحدها، ومحتاج دوسة عشان المتصفح مايمنعهاش */
addEventListener('click', e => { if (TEST || S.web || stay() || !keepOn() || !S.mail || !S.tok || S.exp - Date.now() > 3e5 || Date.now() < (S.askAt || 0) || e.target.closest?.('[data-a=login], [data-a=leave], [data-a=account]')) return; S.askAt = Date.now() + 6e4; login('', S.mail) })
let hint = ''
function login(prompt = '', mail = S.mail) {
  if (TEST) return open2(`<h2>خادم تجارب على الكمبيوتر، مش جوجل</h2><div class="pair">${['one', 'two'].map(n => `<button type="button" class="btn" data-a="fake" data-m="${n}@example.com">${n}@example.com</button>`).join('')}</div>`)
  if (!window.google?.accounts?.oauth2) return toast('صفحة الدخول بتاعة جوجل لسه بتحمّل، استنى ثانية وجرّب')
  const error_callback = e => { if (e.type === 'popup_failed_to_open' && hint) toast('دوسة كمان تكمّل مع جوجل', 'كمّل', () => login('', hint)); else if (e.type !== 'popup_closed') toast('المتصفح منع نافذة الدخول. اسمح بالنوافذ المنبثقة للموقع ده') }
  hint = prompt !== 'select_account' && mail || ''
  if (S.web && keepOn()) return google.accounts.oauth2.initCodeClient({ client_id: CLIENT, scope: SCOPE, ux_mode: 'popup', select_account: !hint, ...(hint ? { login_hint: hint } : {}), callback: r => r.code ? webIn(r.code) : toast('الدخول ماكملش، جرّب تاني'), error_callback }).requestCode()
  client ??= google.accounts.oauth2.initTokenClient({ client_id: CLIENT, scope: SCOPE, callback: r => r.access_token && google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE) ? enter(r.access_token, +r.expires_in) : toast('لازم توافق على ملفات دفتر الحساب عشان أقدر أفتحها'), error_callback })
  client.requestAccessToken({ prompt, ...(hint ? { login_hint: hint } : {}) })
}
function leave() { unstay(); S.house = null; local.del('house'); for (const k of ['tok', 'mail', 'pending', 'view', 'pj']) tab.set(k, null); local.del('tok'); local.del('me'); S.boot = null; Object.assign(S, { view: 'home', pj: null, tok: null, exp: 0, mail: null, root: null, since: '', state: 'out', who: null, ready: false, load: '' }); for (const k of ['rows', 'files', 'photos', 'pending']) S[k].clear(); render() }

// ---------- الواجهة ----------
const I = {
  cats: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6M14 17h6"/>',
  sos: '<path d="M12 3l7.500 2.800v5.700c0 4.600-3.100 7.900-7.500 9.500-4.400-1.600-7.500-4.900-7.500-9.500V5.800zM12 8.500v7M8.500 12h7"/>',
  gear: '<path d="M9.670 4.140a2.340 2.340 0 0 1 4.660 0 2.340 2.340 0 0 0 3.320 1.910 2.340 2.340 0 0 1 2.330 4.040 2.340 2.340 0 0 0 0 3.820 2.340 2.340 0 0 1-2.330 4.040 2.340 2.340 0 0 0-3.320 1.910 2.340 2.340 0 0 1-4.660 0 2.340 2.340 0 0 0-3.320-1.910 2.340 2.340 0 0 1-2.330-4.040 2.340 2.340 0 0 0 0-3.820 2.340 2.340 0 0 1 2.330-4.040 2.340 2.340 0 0 0 3.320-1.910z"/><circle cx="12" cy="12" r="3"/>', cloud: '<path class="sky" d="M17.500 20H8.500a7.500 7.500 0 1 1 7.190-9.640h1.810a4.820 4.820 0 1 1 0 9.640z"/><g class="gg" stroke="none" transform="translate(6.900 8.600) scale(.480)"><path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"/><path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/><path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/></g><path class="gap" d="M4 4.500l16 16"/><path class="cut" d="M4 4.500l16 16"/>', send: '<path d="M20 4 4 11l6 3 3 6zM20 4 10 14"/>',
  book: '<path d="M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM16 3v18M7 9h6M7 14h6"/>', hour: '<path d="M7 3h10M7 21h10M8 3v3.500c0 2.500 4 3.500 4 5.500s-4 3-4 5.500V21M16 3v3.500c0 2.500-4 3.500-4 5.500s4 3 4 5.500V21"/>', bill: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>', date: '<path d="M5 5h14v15H5zM5 10h14M9 3v4M15 3v4"/>', cart: '<path d="M3 4h2l2.5 11h10L20 7H6.2M9 20h.01M16 20h.01"/>',
  leaf: '<path d="M5 19C5 11 10 5 19 5c0 9-6 14-14 14zM5 19l8-8"/>', meat: '<path d="M10 9a5 5 0 1 0 10 0 5 5 0 1 0-10 0M11.500 12.500l-4 4M7.500 16.500a1.700 1.700 0 1 0-1.600 2.600 1.700 1.700 0 1 0 2.600-1.600"/>', egg: '<path d="M12 3c3.500 0 6.500 5.500 6.500 10a6.500 6.500 0 0 1-13 0C5.500 8.500 8.500 3 12 3z"/>', bread: '<path d="M6 20v-9.200A4 4 0 0 1 8 4h8a4 4 0 0 1 2 6.800V20z"/>', basket: '<path d="M4 10h16l-1.500 9h-13zM8.500 10 12 4.500 15.500 10M9.500 13.500v2.500M14.500 13.500v2.500"/>', spray: '<path d="M8 11h7v9H8zM10 11V8h3v3M9 8V5h5l2 2M18 4h2M18 7h2.500M18 10h2"/>', pill: '<path d="m4.900 13.600 8.700-8.700a3.800 3.800 0 0 1 5.400 5.400l-8.700 8.700a3.800 3.800 0 0 1-5.400-5.400zM9.300 9.300l5.400 5.400"/>', bag: '<path d="M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0"/>',
  eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/>', bin: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5"/>', wallet: '<path d="M4 7h15a1 1 0 0 1 1 1v11H5a1 1 0 0 1-1-1zM4 7l12-3v3M16 13.500h.01"/>', memo: '<path d="M4 4h16v10l-6 6H4zM14 20v-6h6M8 9h8M8 13h3"/>', plus: '<path d="M12 5v14M5 12h14"/>', get: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', search: '<path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5"/>', back: '<path d="M5 12h14M13 6l6 6-6 6"/>', img: '<path d="M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01"/>',
  print: '<path d="M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z"/>', chat: '<path d="M4 20l1.5-4A8 8 0 1 1 8.500 19z"/>', sun: '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500 19 19M5 19l1.500-1.500M17.500 6.500 19 5"/>', out: '<path d="M7 17 17 7M9 7h8v8"/>', in: '<path d="M17 7 7 17M15 17H7V9"/>', prev: '<path d="m10 6 6 6-6 6"/>', next: '<path d="m14 6-6 6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>'
}
Object.assign(I, {
  cash: '<path d="M3 7h18v10H3zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM6 12h.01M18 12h.01"/>', phone: '<path d="M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2"/>', swap: '<path d="M4 8h14M15 5l3 3-3 3M20 16H6M9 13l-3 3 3 3"/>',
  bank: '<path d="M4 10l8-6 8 6zM6 10v7M10 10v7M14 10v7M18 10v7M4 20h16"/>', pen: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>', sms: '<path d="M4 5h16v11H9l-5 4zM8 9h8M8 12h5"/>', copy: '<path d="M9 9h11v11H9zM5 15H4V4h11v1"/>'
})
Object.assign(I, {
  house: '<path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5"/>', home: '<path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5"/>', case: '<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/>', minus: '<path d="M5 12h14"/>', trend: '<path d="M4 17l5-5 4 4 7-8M15 8h5v5"/>',
  sheep: '<path d="M7.5 15.5a3 3 0 0 1-.4-6 3.5 3.5 0 0 1 6.4-1.6 3 3 0 0 1 4.6 2.6 2.5 2.5 0 0 1-.6 5zM9 15.5V19M15 15.5V19M17.5 9.5H20"/>', store: '<path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9.5 20v-6h5v6"/>',
  car: '<path d="M5 16v-4l2-5h10l2 5v4zM5 16v2M19 16v2M5 12h14M8 14h.01M16 14h.01"/>', building: '<path d="M5 21V4h10v17M15 9h4v12M3 21h18M8 8h4M8 12h4M8 16h4"/>',
  gold: '<path d="M3 20l2-5h6l2 5zM11 20l2-5h6l2 5zM7 15l2-5h6l2 5z"/>', box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>', deal: '<path d="M3 11l4-4h4l3 3M21 11l-4-4h-3l-5 5a1.5 1.5 0 0 0 2 2l3-3 4 4M7 15l2 2M10 14l2 2"/>'
})
Object.assign(I, { smile: '<circle cx="12" cy="12" r="9"/><path d="M8.500 14.500a4.300 4.300 0 0 0 7 0M9 9.500v.500M15 9.500v.500"/>', finger: '<path d="M5.500 6.500A9 9 0 0 1 20.500 11M3.500 13c0-1.500.300-2.900.900-4.200M7.500 19.500C6.500 17.500 6 15.300 6 12.500a6 6 0 0 1 12 0c0 2 0 3.800-.500 5.500M10.500 21C9.400 18.500 9 16 9 12.500a3 3 0 0 1 6 0c0 3 .300 5 1.200 7M12 12.500c0 3.500.500 6 1.700 8.500"/>', user: '<path d="M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.500 20a7.500 7.500 0 0 1 15 0"/>', reply: '<path d="M10 6 4 12l6 6M4 12h9c4 0 7 2 7 6"/>', more: '<path d="M12 5.500h.01M12 12h.01M12 18.500h.01" stroke-width="3"/>', clip: '<path d="M19 11.500l-7.500 7.500a4.600 4.600 0 0 1-6.500-6.500l8-8a3 3 0 0 1 4.300 4.300l-8 8a1.500 1.500 0 0 1-2.200-2.200l7-7"/>', lock: '<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/>', arch: '<path d="M4 5h16v4H4zM5.500 9v11h13V9M10 13h4"/>', hist: '<path d="M5 5v4h4M5.500 9A7.500 7.500 0 1 1 4.500 13M12 8v4.500l3 1.500"/>', link: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>' })
const ic = (k, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`
const money = (m, cur = 'EGP', c = '') => `<span class="m ${c}"><bdi>${fmt(m)}</bdi> <i>${h(CURS[cur] || cur)}</i></span>`
/** للأرصدة: اللي تحت الصفر بيبان بالسالب */
const signed = m => (m < 0 ? '\u2066-' + fmt(m) + '\u2069' : fmt(m)), cash = (m, cur, c) => m < 0 ? money(m, cur, c).replace('<bdi>', '<bdi dir="ltr">-') : money(m, cur, c)
// صور الأشخاص بالاسم (Faces.kt): اللي اخترتها لشخص في الدفتر، ثم اللي أهل بيتنا اختاروها لنفسهم
const hFace = new Map(), JPG = 'data:image/jpeg;base64,'
/** صورة من خادم المشاركة: x.face بصمتها، وid فاضي يعني صورتي. بتتجاب مرة، والصفحة بتترسم تاني لما توصل */
const faceNet = x => { const k = x?.face, key = S.house?.key; if (!k || !key) return ''; if (!hFace.has(k)) { hFace.set(k, ''); housePost({ op: 'face-get', key, id: x.id || '' }).then(async o => { hFace.set(k, JPG + Lock.to64(await Lock.unpic(Lock.un64(o.data), 'face'))); if (!dlg()?.open) render() }).catch(e => { console.warn(e); hFace.delete(k) }) } return hFace.get(k) || '' }
const faceOf = n => { const k = norm((n || '').trim()); if (!k) return ''; D.face ??= new Map([...D.people.values()].filter(p => p.pic).map(p => [norm(p.name.trim()), JPG + p.pic.replace(/\s/g, '')])); return D.face.get(k) || faceNet((S.house?.last?.links || []).find(x => x.ok && x.face && norm(x.name.trim()) === k)) }
const faceMe = () => faceNet({ face: S.house?.last?.face, id: '' }), mini = (f, c = '') => f ? `<img class="mini ${c}" src="${h(f)}" alt="">` : ''
const av = (n, f = faceOf(n)) => `<span class="av" aria-hidden="true">${f ? `<img src="${h(f)}" alt="">` : h(n.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('\u200C '))}</span>`
/** اسمي وصورتي: اللي في بيتنا لو مشترك، وإلا اللي متسجلة في صف profile. لحد ما الدفتر يفتح بيظهروا من آخر مرة على الجهاز ده */
const meWas = () => { try { const m = JSON.parse(local.get('me')); return m?.mail === (S.mail || S.boot) ? m : null } catch { return null } }
const meName = () => live('family').me || S.house?.last?.name || '', mePic = () => S.house?.last ? faceMe() : (p => p ? JPG + p : '')(live('profile').pic)
/** زرار حسابي فوق. ونسخة من الاسم والصورة على الجهاز، لشاشة التحميل وللدخول بالبصمة */
function meBar() {
  const b = $('#me'), w = S.ready ? { name: meName(), pic: mePic() } : meWas() || { name: '', pic: '' }, k = [S.ready, w.name, w.pic].join('\n'); if (b.k === k) return; b.k = k
  b.innerHTML = `${av(w.name || S.mail || S.boot || ' ', w.pic)}<span>${h(w.name || (S.ready ? 'ضيف اسمك' : ''))}</span>`
  if (S.ready && S.mail) { local.set('me', JSON.stringify({ mail: S.mail, ...w })); const l = passes(), p = l.find(p => p.mail === S.mail); if (p && (p.name !== w.name || p.pic !== w.pic)) passSave(l.map(x => x === p ? { ...p, ...w } : x)) }
}
/** الصورة وعليها كاميرا: الدوس يختار من الجهاز */
const avPick = (n, f, k, id = '') => `<label class="pick" title="${f ? 'غيّر الصورة' : 'اختار صورة'}">${av(n || ' ', f)}${ic('img')}<input type="file" accept="image/*" class="sr" data-face="${k}" data-id="${h(id)}" aria-label="صورة ${h(n)}"></label>`
/** سهم خارج أحمر: سلفة خرجت منك. سهم داخل أخضر: وصلك منه */
const arrow = k => `<span class="ar ar${k}" role="img" aria-label="${k === GAVE ? 'خارج' : 'داخل'}">${ic(k === GAVE ? 'out' : 'in')}</span>`, loan = t => t.kind === GAVE || t.kind === TOOK
/** ملاحظة على أي عملية. ليك إنت بس: مابتتطبعش في الكشف ولا بتتبعت */
const memo = t => G ? '' : `<button class="memo ${t.memo ? '' : 'none'}" data-a="memo" data-id="${h(t.id)}">${ic(t.memo ? 'memo' : 'plus')}<span>${h(t.memo || 'ملاحظة')}</span></button>`
/** نص الرسالة اللي المعاملة جت منها. ليك إنت بس، زي الملاحظة */
/**
 * نص الرسالة تحت الحركة (SmsLine في Inbox.kt). الرسوم ومصاريف السحب وأرباحه (-f و-x) بتعرض رسالة حركتها، وكلام الرسوم فيها ملوّن،
 * وعلامة الربط على الاتنين باسم التانية
 */
const sms = (t, merged = false) => {
  const main = /-[fx]$/.test(t.id) ? D.txm.get(t.id.slice(0, -2)) : null, fees = main ? [t] : [D.txm.get(t.id + '-f'), D.txm.get(t.id + '-x')].filter(Boolean), s = main ? main.sms : t.sms
  let body = ''
  if (s) { const cut = fees.map(x => feeSaid(s, x.amount)).filter(Boolean).sort((a, b) => a[0] - b[0]); let i = 0, o = ''; for (const [a, b] of cut) if (a >= i) { o += h(s.slice(i, a)) + `<mark class="fee">${h(s.slice(a, b))}</mark>`; i = b }
    body = `<small class="sms">${ic('sms')}<span>${o + h(s.slice(i))}</span></small>` }
  return body + (main ? [main] : merged ? fees.filter(o => !o.id.endsWith('-f')) : fees).map(o => `<small class="tie">${ic('link')}<span>${main ? `تبع ${h(fullT(o))} ${fmt(o.amount)}` : `ومعاها ${h(D.cat.get(o.cat)?.name || kind(o))} ${fmt(o.amount)}`}</span></small>`).join('')
}
/** مصدر الرصيد: أيقونة بلونه، وجنبها اسمه */
const src = a => `<span class="src ${h(a.id)}" aria-hidden="true">${ic(I[a.icon] ? a.icon : 'wallet')}</span>`
// إنستاباي مش محفظة: لو رصيده اتسمّى باسم البنك (بنك المشرق)، بيبان خانة من غير رقم وجنبه البنك بالرصيد كله
const via = a => a.id === 'acct-ipn' && !/انستاباي|انستا باي|instapay|\bipn\b/.test(norm(a.name))
// «مسترد» في اختيار النوع (REFUND_UI في Add.kt): مش نوع متسجل، الحركة بتفضل دخل أو مصروف
const RFD = 9
// الاسترداد (orig وbacks في Store.kt): العملية اللي الحركة رجّعت فلوسها لو لسه موجودة وبنفس العملة، وكل عملية ومعاها اللي رجع منها. بيتحسب مرة لكل نسخة من D
const orig = t => { const o = t.refund ? D.txm.get(t.refund) : null; return o && (o.cur || 'EGP') === (t.cur || 'EGP') ? o : null }
const backs = () => D.back || (D.back = D.txs.reduce((m, t) => { const o = orig(t); if (o) m.set(o.id, (m.get(o.id) || 0) + t.amount); return m }, new Map()))
const refd = t => !!orig(t) || backs().has(t.id), left = o => Math.max(0, o.amount - (backs().get(o.id) || 0))
/** بعد أي دين: «بقى ليك عند سمير 700» (standing في Assist.kt) */
const standing = (id, cur) => { const p = D.people.get(id), v = p?.bal[cur || 'EGP'] || 0; return !p ? '' : v ? `${v > 0 ? 'بقى ليك عند' : 'بقى عليك لـ'} ${p.name.trim()} ${fmt(Math.abs(v))}` : 'خالصين إنت و' + p.name.trim() }
const kindName = k => k === GAVE ? 'أديته' : k === TOOK ? 'أخدت منه' : k === SPEND ? 'مصروف' : k === MOVE ? 'تحويل' : 'دخل'
const kind = t => refd(t) ? 'مسترد' : t.kind === MOVE && t.proj ? 'مشروع' : kindName(t.kind)
const refName = o => D.people.get(o.person)?.name || catNote(D.cat.get(o.cat)?.name, nameFor(detail(o))) || whoName(o) || kindName(o.kind)
/** حركة المشروع باسم المصروف أو الأرباح (projWhat في Store.kt) */
/** حركة تبع مشروع بتفتح ورقتها نفسها: المصروف أو الدخل أو البيع (ProjTx في Proj.kt). مالهاش ورقة = صفحة المشروع */
const projTx = t => { const p = t.proj && S.rows.get(t.id) && !S.rows.get(t.id).x ? D.projs.find(p => p.id === t.proj) : null; if (!p) return false
  const id = t.id.replace(/-u$/, ''), c = (p.costs || []).findIndex(c => c.tx === id), m = (p.moves || []).findIndex(m => m.tx === id)
  if (c >= 0) costForm(p, c); else if (m >= 0) moveForm(p, p.moves[m].kind, m); else if (p.sold > 0 && id === (p.soldTx || `proj-${p.id}-close`)) sellForm(p); else A.pj({ id: p.id })
  return true }
const projWhat = t => D.projs.find(p => p.id === t.proj)?.costs?.find(c => c.tx === t.id)?.name || t.note || ''
const title = t => t.kind === MOVE && t.proj && projWhat(t) ? projWhat(t) + (String(t.to).startsWith('مشروع ') ? ' على ' + t.to : ' من ' + t.method).replace('مشروع مشروع ', 'مشروع ') : t.kind === MOVE ? `من ${t.method} إلى ${t.to}` : D.people.get(t.person)?.name || (orig(t) ? 'استرداد ' + refName(orig(t)) : D.cat.get(t.cat) ? (t.refund ? 'استرداد ' : '') + D.cat.get(t.cat).name : t.refund ? 'استرداد' : kind(t))
// «باقي ...» تحت طرفين الاسترداد لو لسه مارجعتش كلها (rest في Store.kt)
const rest = t => { const o = orig(t) || (backs().has(t.id) ? t : null), l = o ? left(o) : 0; return l ? 'باقي ' + fmt(l) : '' }
// مبلغ الحركة في تقرير k: الاسترداد مابيتحسبش في الدخل ولا المصاريف، والعملية اللي رجع منها جزء بيتحسب منها الباقي بس (part في Store.kt)
const part = (t, k) => t.kind !== k || orig(t) ? 0 : left(t)
/** منين بتتدفع لو ماقلتش: الكاش لو رصيده متحدد، أو الرصيد الوحيد اللي اتحدد */
// الكاش دايماً، وأي مصدر اتحدد أو اتضاف أو وصلت له رسالة. اللي جايين مع البرنامج مستخبيين لحد ما يتستعملوا، زي الهاتف
const bareAcct = a => !a.at || !a.has, idleAcct = a => !!a.off && bareAcct(a) // خفيته وهو فاضي: بيرجع لوحده أول ما يدخله فلوس
const cardAccts = () => D.accts.filter(a => !idleAcct(a) && (a.id === 'acct-cash' || a.at || a.src || !ACCTS.some(x => x.id === a.id && x.name === a.name) || D.inbox.some(p => p.acct === a.id) || D.txs.some(t => t.method === a.name || t.to === a.name)))
const WALS = [['acct-etis', 'اتصالات كاش'], ['acct-orange', 'أورانج كاش'], ['acct-we', 'وي كاش']].map(([id, name], i) => ({ id, name, icon: 'phone', cur: 'EGP', bal: 0, at: '', msg: false, wait: 0, src: '', sort: 4 + i }))
const idleAccts = () => [...D.accts.filter(a => !a.at), ...WALS.filter(w => !D.accts.some(a => a.id === w.id || norm(a.name) === norm(w.name)))]
const wallet = (prefer, cur = 'EGP') => { if (prefer) return prefer; const l = D.accts.filter(a => a.at && a.cur === cur); return (l.find(a => a.id === 'acct-cash') || (l.length === 1 ? l[0] : null))?.name || '' }
/** البرنامج نفسه على السيرفر: نفس الرابط دايماً، وكل نسخة جديدة بتتحط مكان القديمة */
const APK = 'https://dafterhesab.github.io/daftar-hesab.apk'
const VIEWS = [['home', 'home', 'الرئيسية'], ['house', 'deal', 'بيتنا'], ['people', 'book', 'الدفتر'], ['money', 'wallet', 'الفلوس'], ['projs', 'case', 'المشاريع'], ['msgs', 'sms', 'الرسايل'], ['dates', 'date', 'المواعيد'], ['shop', 'cart', 'الطلبات']]

/** فتحة البرنامج نفسها (Splash.kt): الورقة بتطلع، وسطرين بيتكتبوا، والعملة بتتدحرج وتتعلّم صح. بتتعاد لحد ما الدفتر يحمّل */
// الرسمة مكتوبة في index.html عشان تظهر من أول لحظة، قبل ما السكريبت ينزل
const SPLASH = $('.spl').outerHTML, BY = $('.by').outerHTML

function render() {
  const app = $('#app'), at = $('.spl .pg', app)?.getAnimations()[0]?.currentTime
  // الدخول المحفوظ بيفتح الهيكل بالتحميل على طول، من غير ما صفحة الدخول تظهر وتختفي
  if (!S.mail && S.boot == null) {
    app.className = 'out'; app.innerHTML = `<main id="login"><img src="icon.svg?v=d57e9bda" width="88" height="88" alt=""><h1>دفتر الحساب</h1><p>ليك وعليك، ومصاريفك وفواتيرك وطلبات البيت. نفس الدفتر اللي على الهاتف، من أي كمبيوتر.</p>
      ${passes().map(p => `<button class="who" data-a="passin" data-m="${h(p.mail)}">${av(p.name || p.mail, p.pic)}<span class="mid"><b>${h(p.name || p.mail)}</b><i>ادخل بالبصمة</i></span>${ic('finger')}</button>`).join('')}<button class="google" data-a="login"><svg viewBox="0 0 18 18" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"/><path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/><path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/></svg><span>الدخول بحساب جوجل</span></button>
      <button class="row keep" data-a="keep" role="switch" aria-checked="${keepOn()}"><span class="mid"><b>خليني داخل على المتصفح ده</b><i>${keepOn() ? 'مش هيطلب دخول تاني. اقفلها لو الجهاز مش بتاعك' : 'هيرجع لصفحة الدخول بعد ساعة'}</i></span><span class="sw"></span></button>
      <a class="get" href="${APK}" download>${ic('get')}<span>نزّل البرنامج للأندرويد</span></a>
      <p class="small">ادخل بنفس الحساب المربوط في البرنامج. الصفحة بتفتح ملفات دفتر الحساب بس من درايف بتاعك، ومابتحفظش حساباتك على الموقع. <a href="privacy.html">الخصوصية</a></p></main>`
    return
  }
  if (!app.classList.contains('in')) {
    app.className = 'in'
    app.innerHTML = `<nav><img src="icon.svg?v=d57e9bda" width="44" height="44" alt="دفتر الحساب">${VIEWS.filter(([k]) => !G || GVIEWS.includes(k)).map(([k, i, l]) => `<button data-a="view" data-v="${k}">${ic(i)}<span>${l}</span></button>`).join('')}</nav>
      ${G ? `<header class="guest">${av(G.name, '')}<span class="mid"><b>حسابات ${h(G.name)}</b><i id="gsay" role="status">${h(gSay())}</i></span><button class="icon" id="edit" data-a="view" data-v="cats" aria-label="المجموعات والتصنيفات" title="المجموعات والتصنيفات">${ic('gear')}</button><button class="btn" data-a="gout">${ic('back')}<span>ارجع لحساباتك</span></button></header>` : `<header><button id="again" class="btn" data-a="login" ${S.state === 'expired' ? '' : 'hidden'}>كمّل الدخول</button><span class="grow"></span><span id="talk"></span><button class="icon" id="edit" data-a="view" data-v="cats" aria-label="تعديل البرنامج" title="تعديل البرنامج">${ic('gear')}</button><button id="status" class="icon" data-a="sync" data-s="${S.state}" aria-label="${SAY[S.state]}" title="${SAY[S.state]}">${ic('cloud')}<span>${SAY.full}</span></button><button class="icon" data-a="theme" aria-label="غيّر المظهر" title="غيّر المظهر">${ic('sun')}</button><button id="me" data-a="view" data-v="me" aria-label="حسابي" title="حسابي"></button></header>`}<main id="main"></main>`
  }
  if (G) gBar(); else { meBar(); $('#me').setAttribute('aria-current', S.view === 'me' ? 'page' : 'false') }
  for (const b of $$('nav button')) b.setAttribute('aria-current', b.dataset.v === S.view ? 'page' : 'false')
  $('#edit').setAttribute('aria-current', EDIT.some(([k]) => k === S.view) ? 'page' : 'false')
  if (!S.ready) { if (!$('#load')) { $('#main').className = 'v-load'; $('#main').innerHTML = `<div class="empty" id="load" role="status">${SPLASH}<strong>دفتر الحساب</strong><progress max="100" value="0" aria-label="التقدم"></progress><b></b><small></small>${BY}</div>`; if (at) for (const a of $('#load').getAnimations({ subtree: true })) a.currentTime = at } loadTick(); return } // الحركة والتوقيع بيكمّلوا من مكانهم
  const tk = $('#talk'), th = chatBtn(CHAT); if (tk && tk.k !== th) { tk.k = th; tk.innerHTML = th } // المراسلة جنب الترس من أي صفحة
  const main = $('#main'), wa0 = $('.wa'), nb = $('nav [data-v=msgs]'), np = D.pays.length; if (nb) nb.dataset.n = np || ''; nb?.setAttribute('aria-label', np ? `الرسايل، ${np} مستنية` : 'الرسايل')
  for (const [v, n, m] of [['house', houseTodo(), houseNew(false)], ['shop', 0, houseNew(true)]]) { const b = $(`nav [data-v=${v}]`); if (!b) continue; b.dataset.n = n ? n + m : ''; b.dataset.m = n ? '' : m || ''; b.setAttribute('aria-label', [b.lastElementChild.textContent, n ? `${n} مستنيك` : '', m ? count(m, 'رسالة جديدة', 'رسالتين جداد', 'رسايل جديدة', 'رسالة جديدة') : ''].filter(Boolean).join('، ')) }
  const keep = document.activeElement?.id, y = $('.people')?.scrollTop; const wy = wa0?.scrollTop || 0, wc = wa0?.dataset.c, page = V[S.view](), here = [S.view, S.who, S.pj, S.ho].join(), same = here === S.spot, spots = ['#main', '.paper'].map(q => [q, $(q)?.scrollTop || 0]), sy = scrollY; S.spot = here; main.className = 'v-' + S.view + (S.who ? ' has-who' : '') + (S.view === 'house' && S.ho ? ' v-chat' : ''); if (!same || page !== S.page || !EDIT.some(([k]) => k === S.view)) main.innerHTML = page; S.page = page; if (!same) { main.scrollTop = 0; app.classList.remove('tuck') } // صفحة تانية بتبدأ من فوق. وصفحات التعديل فيها آلاف الكلمات: مابتترسمش تاني وهي زي ما هي
  const wa = $('.wa'); if (wa && wc === wa.dataset.c && wy < -60 && !S.hend) wa.scrollTop = wy; S.hend = false // قاعد بيقرا فوق: مابيتشدش لتحت مع كل رسالة
  if (y) $('.people') && ($('.people').scrollTop = y)
  if (keep && $('#' + keep) !== document.activeElement) { const e = $('#' + keep); e?.focus({ preventScroll: true }); if (e?.value) e.setSelectionRange?.(e.value.length, e.value.length) }
  if (same) { for (const [q, top] of spots) { const e = $(q); if (e && e.scrollTop !== top) e.scrollTop = top } if (scrollY !== sy) scrollTo(0, sy) } // نفس الصفحة بعد تعديل أو مزامنة: بتفضل مكانها
  housePics(); houseCame(); if (S.hg && Lock.on) Lock.code().then(c => { S.hcode = c ? c.slice(0, 3).join('   ') + '\n' + c.slice(3).join('   ') : ''; const e = $('#hcode'); if (e) e.textContent = S.hcode })
}
// ---------- المشاريع: نفس حساب Proj.kt بالظبط، والكتابة بنفس شكل صفوف البرنامج ----------
const PKINDS = [['run', 'فلوس تشغيل'], ['goods', 'بضاعة'], ['gold', 'دهب'], ['partner', 'شراكة']]
const PROJ_ICONS = [['sheep', 'أغنام ومواشي'], ['pets', 'حيوانات'], ['egg', 'فراخ وبيض'], ['farm', 'زراعة'], ['veg', 'خضار وفاكهة'], ['meat', 'جزارة'], ['store', 'محل'], ['shop', 'تجارة'], ['food', 'أكل'], ['coffee', 'كافيه'], ['clothes', 'ملابس'], ['book', 'مكتبة'], ['health', 'صيدلية'], ['phone', 'موبايلات'], ['car', 'عربية'], ['truck', 'نقل'], ['travel', 'سياحة'], ['building', 'عقار'], ['land', 'أرض'], ['build', 'مقاولات'], ['factory', 'مصنع'], ['tools', 'ورشة'], ['wood', 'نجارة'], ['work', 'شغل'], ['run', 'فلوس تشغيل'], ['salary', 'فلوس'], ['plus', 'تحويشة'], ['gold', 'دهب'], ['box', 'بضاعة'], ['deal', 'شراكة'], ['sales', 'استثمار'], ['bank', 'بنك']]
const okDay = s => /^\d{4}-\d\d-\d\d$/.test(s || '')
/** زي ChronoUnit.MONTHS.between: الشهور الكاملة */
const monthsBetween = (a, b) => { const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number); let n = (y2 - y1) * 12 + m2 - m1; if (n > 0 && d2 < d1) n--; else if (n < 0 && d2 > d1) n++; return n }
/** زي LocalDate.plusMonths: اليوم اللي مش موجود في الشهر بياخد آخره */
const plusMonths = (s, k) => { const [y, m, d] = s.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + k, 1)), last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); return `${t.getUTCFullYear()}-${p2(t.getUTCMonth() + 1)}-${p2(Math.min(d, last))}` }
/** جرام [k] بالقرش من سعر عيار 21 بالجنيه (goldGram في Core.kt) */
const goldGram = (g, k) => Math.round(g * k / 21 * 4) * 25
/** سعر شراء الصاغة للجرام، من آخر سعر البرنامج جابه. null لو لسه ماوصلش */
const goldNow = k => D.gold?.buy > 0 ? goldGram(D.gold.buy, k) : null
const pMonths = (p, t = today()) => okDay(p.start) ? Math.max(0, monthsBetween(p.start, t)) : 0
const pPaid = p => p.kind === 'gold' ? Math.round((p.qty || 0) * (p.gram || 0)) : p.capital || 0
const pGram = p => p.est > 0 ? p.est : goldNow(p.karat || 24)
const cTimes = (c, to, stop) => { if (!okDay(c.from)) return 0; if (!c.monthly) return c.from > to ? 0 : 1; const last = stop && !(stop > to) ? fromDay(day(stop) - 1) : to; return c.from > last ? 0 : monthsBetween(c.from, last) + 1 }
const pSoldOn = p => p.sold > 0 && okDay(p.soldOn) ? p.soldOn : null
const pEnd = p => okDay(p.end) ? p.end : null
const pSpent = (p, t = today()) => { const s = pSoldOn(p); return (p.costs || []).reduce((x, c) => x + c.amount * cTimes(c, s || t, s || pEnd(p)), 0) }
const pSpentAll = p => { const e = pEnd(p); return e == null ? null : (p.costs || []).reduce((x, c) => x + c.amount * (c.monthly ? cTimes(c, e, e) : 1), 0) }
const pSum = (p, k) => (p.moves || []).filter(m => m.kind === k).reduce((x, m) => x + m.amount, 0)
const pSoldQty = p => (p.moves || []).filter(m => m.kind === 'sell').reduce((x, m) => x + (m.qty || 0), 0)
const pBought = p => (p.qty || 0) + (p.moves || []).filter(m => m.kind === 'add').reduce((x, m) => x + (m.qty || 0), 0)
const pLeft = p => pBought(p) - pSoldQty(p)
const pPut = p => pPaid(p) + pSum(p, 'add')
const pBack = p => pSum(p, 'take') + pSum(p, 'sell') + pSum(p, 'profit') + (p.taken || 0) + (p.sold || 0)
const pInside = (p, t = today()) => Math.max(0, pPut(p) + pSpent(p, t) - pBack(p))
/** فلوس التشغيل بعد [m] شهر: [اللي شغال فيه، الأرباح اللي ماتضافتش عليه] (flow في Proj.kt) */
const pFlow = (p, m, to = today()) => {
  const r = p.capital > 0 ? (p.monthly || 0) / p.capital : 0, l = (p.moves || []).filter(x => (x.kind === 'add' || x.kind === 'take') && x.on <= to).sort((a, b) => a.on < b.on ? -1 : a.on > b.on ? 1 : 0)
  let b = p.capital || 0, acc = 0, i = 0; const upTo = d => { while (i < l.length && (d == null || l[i].on < d)) { b += l[i].kind === 'add' ? l[i].amount : -l[i].amount; i++ } }
  for (let k = 0; k < Math.min(m, 1200); k++) { upTo(okDay(p.start) ? plusMonths(p.start, k) : null); const x = Math.round(Math.max(0, b) * r); if (p.grow) b += x; else acc += x } // ponytail: لحد 100 سنة زي البرنامج
  upTo(null); return [b, acc]
}
const pRunWorth = (p, d) => { const [b, a] = pFlow(p, pMonths(p, d), d); return b + a - (p.taken || 0) - pSum(p, 'profit') - (p.loss || 0) }
/** قيمة اللي فاضل فيه. null يعني مش معروفة */
const pWorth = (p, t = today()) => p.sold > 0 ? 0 : p.kind === 'run' ? pRunWorth(p, t) : p.kind === 'goods' || p.kind === 'partner' ? (p.est > 0 ? p.est - (p.loss || 0) : null) : (g => g == null ? null : Math.round(Math.max(0, pLeft(p)) * g) - (p.loss || 0))(pGram(p))
/** الربح، وبالسالب الخسارة. null يعني لسه */
const pProfit = (p, t = today()) => p.sold > 0 ? pBack(p) - pPut(p) - pSpent(p, t) : (p.kind === 'goods' || p.kind === 'partner') && !(p.est > 0) ? (p.loss > 0 ? -p.loss : null) : (w => w == null ? null : w + pBack(p) - pPut(p) - pSpent(p, t))(pWorth(p, t))
const pSells = p => p.kind === 'goods' || p.kind === 'gold'
const PICON = { sheep: 'sheep', pets: 'sheep', egg: 'egg', farm: 'leaf', veg: 'leaf', land: 'leaf', meat: 'meat', store: 'store', shop: 'cart', food: 'bread', coffee: 'bag', clothes: 'bag', book: 'book', health: 'pill', phone: 'phone', car: 'car', truck: 'car', travel: 'car', building: 'building', build: 'building', factory: 'building', tools: 'pen', wood: 'pen', work: 'case', run: 'trend', sales: 'trend', salary: 'cash', plus: 'plus', gold: 'gold', box: 'box', deal: 'deal', bank: 'bank' }
const BYNAME = [['sheep', 'غنم|غنام|خروف|خرفان|خراف|ماشي|مواشي|عجل|عجول|بقر|جاموس|ماعز'], ['egg', 'فراخ|دواجن|بيض|بط'], ['store', 'محل|دكان|سوبر|ماركت|كشك'], ['car', 'عربي|سيار|تاكس|توكتوك|توك توك|ميكروباص'], ['truck', 'نقل|شحن'], ['building', 'شق|عقار|عمار'], ['land', 'أرض|ارض|فدان|قيراط'], ['farm', 'زراع|غيط|مزرع'], ['phone', 'موبايل|تليفون'], ['food', 'مطعم|أكل|اكل|فول|طعمي|فطير'], ['coffee', 'كافيه|قهوة|قهوه'], ['gold', 'دهب|ذهب|سبيك|غوايش|خاتم'], ['tools', 'ورش|صيان'], ['factory', 'مصنع']]
/** مفتاح الأيقونة زي iconKey في البرنامج: اللي اخترته، وإلا من الاسم، وإلا من النوع */
const pIconKey = p => p.icon || BYNAME.find(([, r]) => new RegExp(r).test(p.name))?.[0] || { run: 'run', goods: 'box', partner: 'deal' }[p.kind] || 'gold'
const pIcon = p => PICON[pIconKey(p)] || 'case'
const jhash = s => { let x = 0; for (let i = 0; i < s.length; i++) x = (Math.imul(x, 31) + s.charCodeAt(i)) | 0; return x } // String.hashCode بتاع جافا، عشان اللون يطلع زي الهاتف
const pHue = p => p.hue >= 0 ? p.hue % 6 : ((jhash(p.id) % 6) + 6) % 6
const fq = q => String(+(+q || 0).toFixed(3))
const spanAr = m => { const mo = x => count(x, 'شهر', 'شهرين', 'شهور', 'شهر'); return m < 12 ? mo(m) : count(Math.floor(m / 12), 'سنة', 'سنتين', 'سنين', 'سنة') + (m % 12 ? ' و' + mo(m % 12) : '') }
/** «من» قبل اليوم، من غير ما تتكرر لو اليوم نفسه «من 3 أيام» */
const since = s => { const d = dayAr(s); return d.startsWith('من ') ? d : 'من ' + d }
const pct = (c, m) => c > 0 ? (m * 100 / c).toFixed(2).replace(/\.?0+$/, '') + '%' : ''
const roi = (v, of) => Math.round(Math.abs(v) * 100 / of) + '%'
const pInfo = (p, t = today()) => {
  const sq = pSoldQty(p), left = fq(pLeft(p)), all = fq(pBought(p))
  const what = p.kind === 'gold' ? (sq > 0 ? `${left} من ${all}` : all) + ` جرام عيار ${p.karat || 24}` : p.kind === 'goods' ? (pBought(p) <= 0 ? '' : sq > 0 ? `فاضل ${left} من ${all}` : `العدد ${all}`) : p.kind === 'partner' ? (p.share > 0 ? `نصيبك ${p.share}%` : '') : ''
  const m = pMonths(p, t), age = pSoldOn(p) ? 'اتصفّى ' + dayAr(p.soldOn) : m === 0 ? (okDay(p.start) ? since(p.start) : '') : 'من ' + spanAr(m)
  return [what, p.with?.trim() ? (p.kind === 'partner' ? 'مع ' : 'عند ') + p.with.trim() : '', age].filter(Boolean).join('، ')
}
const pHarvest = (p, t = today()) => { const e = pEnd(p); if (!e || p.sold > 0) return null; const n = day(e) - day(t); return n > 0 ? 'جني الأرباح بعد ' + daysAr(n) : n === 0 ? 'جني الأرباح النهاردة' : 'عدّى ميعاد جني الأرباح' }
const debtor = tx => D.people.get(D.txs.find(t => t.id === tx)?.person)?.name?.trim() || 'حد'
/** الزيادة دي دين على حد بقى رأس مال، مش فلوس خرجت من رصيد ولا رسالة (Move.debt في Proj.kt) */
const isDebt = m => m.kind === 'add' && !!m.tx && D.txm.get(m.tx)?.kind === TOOK && !!D.txm.get(m.tx).person
const moveName = (m, p) => m.kind === 'add' ? (isDebt(m) ? 'من دين ' + debtor(m.tx) : !(m.qty > 0) ? 'زودت رأس المال' : p.kind === 'gold' ? `اشتريت ${fq(m.qty)} جرام زيادة` : `اشتريت ${fq(m.qty)} زيادة`) : m.kind === 'take' ? 'سحبت' : m.kind === 'profit' ? 'استلمت ربح' : !(m.qty > 0) ? 'بعت جزء' : p.kind === 'gold' ? `بعت ${fq(m.qty)} جرام` : `بعت ${fq(m.qty)} منهم`
const projOf = id => D.projs.find(p => p.id === id)
/** مشروع بقيمه الافتراضية زي projOf في البرنامج، عشان مفيش خانة تطلع فاضية في الحساب */
const P0 = { with: '', capital: 0, monthly: 0, taken: 0, qty: 0, karat: 24, gram: 0, est: 0, note: '', cur: 'EGP', end: '', grow: false, sold: 0, soldOn: '', loss: 0, icon: '', hue: -1, share: 0, inWallet: false, soldTx: '' }
const pNorm = o => { const p = { ...P0, start: today() }; for (const k in o) if (o[k] != null) p[k] = o[k]
  p.costs = (Array.isArray(o.costs) ? o.costs : []).map(c => ({ name: c.name || '', amount: +c.amount || 0, monthly: !!c.monthly, from: c.from || '', ...(c.tx ? { tx: c.tx } : {}) }))
  p.moves = (Array.isArray(o.moves) ? o.moves : []).map(m => ({ kind: m.kind || '', amount: +m.amount || 0, on: m.on || '', qty: +m.qty || 0, note: m.note || '', ...(m.tx ? { tx: m.tx } : {}) }))
  return p }
const pRow = ({ id, ...j }) => j
const dot = (k, c = '') => `<span class="dot ${c}" aria-hidden="true">${ic(k)}</span>`
/** مسح صف لو موجود */
const gone = id => S.rows.get(id) && !S.rows.get(id).x ? [id, S.rows.get(id).t, null, true] : null
/** فلوس رجعت من المشروع بتدخل الكاش بتحويل [tid]، ولو اتصرفت ليها مصروف "$tid-u" (cashIn في Proj.kt) */
const cashIn = (p, tid, amount, on, cat, what) => {
  const cash = D.acct.get('acct-cash')?.name || 'كاش', old = D.txs.find(t => t.id === tid), time = old?.date === on ? old.time : on === today() ? hms() : '12:00:00'
  return [[tid, 'tx', { kind: MOVE, person: null, cat: null, amount, cur: p.cur || 'EGP', date: on, time, note: what, method: 'مشروع ' + p.name, to: cash, proj: p.id }],
    cat ? [tid + '-u', 'tx', { kind: SPEND, person: null, cat, amount, cur: p.cur || 'EGP', date: on, time, note: 'من ' + p.name, method: cash, proj: p.id }] : gone(tid + '-u')].filter(Boolean)
}
/** مصروف المشروع خرج من الرصيد [a] بتحويل [tid]: بيتخصم منه، ومابيتحسبش في مصاريفك (payOut في Proj.kt) */
const payOut = (p, tid, amount, on, a, what) => { const old = D.txs.find(t => t.id === tid), time = old?.date === on ? old.time : on === today() ? hms() : '12:00:00'
  return [tid, 'tx', { kind: MOVE, person: null, cat: null, amount, cur: p.cur || 'EGP', date: on, time, note: what, method: a.name, to: 'مشروع ' + p.name, proj: p.id }] }
/** الحركة لو جت من رسالة: مبلغها ورصيدها بتوع الرسالة، فمابيتعدلوش من المشروع */
const fromMsg = tx => tx ? D.txs.find(t => t.id === tx && t.sms) : null
/** الفلوس خرجت من أنهي رصيد أو دخلت فيه */
const side = t => String(t.to).startsWith('مشروع ') ? 'من ' + t.method : 'على ' + t.to
/** دليل سطر المشروع (Proof في Proj.kt): الرصيد ونص الرسالة */
const proof = tx => { const t = tx && D.txm.get(tx); return t ? (t.kind === MOVE ? `<i>${h(side(t))}</i>` : '') + sms(t) : '' }
const msgLine = t => `<p class="ln msgl"><span>${h('من رسالة ' + [String(t.method || '').startsWith('مشروع ') ? t.to : t.method, dayAr(t.date)].filter(Boolean).join('، '))}</span>${money(t.amount, t.cur || 'EGP')}</p>${t.sms ? `<p class="sms full">${ic('sms')}<span>${h(t.sms)}</span></p>` : ''}`
/** بيشيل الحركة ولوازمها، ورسالتها لو ليها بترجع «مستنية قرارك» */
const unlink = tx => { const t = tx && D.txm.get(tx); return t ? [...dropRows(t), ...[gone(tx + '-u')].filter(Boolean)] : [] }
/** المشروع بعد ما رسالة تتسجل عليه (Proj.on). فلوس التشغيل اللي أرباحها بتتضاف: الأرباح اللي وصلتك سحب منها */
const projOn = (p, how, amount, on, tx, name = '', qty = 0) => how === 'cost' ? { ...p, costs: [...(p.costs || []), { name, amount, monthly: false, from: on, tx }] }
  : how === 'close' ? { ...p, sold: amount, soldOn: on, soldTx: tx }
  : { ...p, moves: [...p.moves, { kind: how === 'profit' && p.kind === 'run' && p.grow ? 'take' : how, amount, on, qty, note: how === 'profit' && p.kind === 'run' && p.grow ? 'أرباح' : '', tx }], est: how === 'sell' && p.kind === 'goods' && p.est > 0 && qty > 0 && pLeft(p) > 0 ? Math.round(p.est * Math.max(0, pLeft(p) - qty) / pLeft(p)) : how === 'add' && (p.kind === 'goods' || p.kind === 'partner') && p.est > 0 ? p.est + amount : p.est }
/** الصفوف زي ما كانت قبل التعديل، عشان «تراجع». الجديد بيتمسح */
const undoOf = out => out.map(([id, t]) => { const r = S.rows.get(id), c = t === 'cat' && D.cat.get(id); return r ? [id, r.t, r.j, !!r.x] : c ? [id, t, catRow(c)] : [id, t, null, true] }) // تصنيف البرنامج مالوش صف لحد أول تعديل، فالتراجع بيرجّع أصله مش بيمسحه
const projRow = p => {
  const t = today(), pr = pProfit(p, t), closed = p.sold > 0, w = closed ? null : pWorth(p, t), mon = pr == null ? null : (pr >= 0 ? 'ربح ' : 'خسارة ') + fmt(pr) + (p.kind === 'run' && p.grow && !closed ? '، تراكمي' : '')
  const line = [mon, pHarvest(p, t)].filter(Boolean).join('، ') || (p.kind === 'gold' ? 'سعر الدهب لسه ماوصلش' : !(p.costs || []).length ? 'اضغط لإضافة المصاريف أو الأرباح' : 'مصاريفه ' + fmt(pSpent(p, t)))
  return `<button class="card pj" style="--hue:var(--p${pHue(p)})" data-a="pj" data-id="${h(p.id)}">${dot(pIcon(p))}<span class="mid"><b>${h(p.name)}</b><i>${h(pInfo(p, t))}</i><em class="${pr == null ? '' : pr < 0 ? 'alek' : 'lak'}">${h(line)}</em></span><span class="end">${money(closed ? pBack(p) : w ?? pInside(p, t), p.cur || 'EGP')}<i>${closed ? 'رجعلك' : w == null ? 'لسه فيه' : (pr ?? 0) < 0 ? 'بعد الخسارة' : 'بالأرباح'}</i></span></button>`
}
/** الكارت اللي فوق: فلوس في مشاريع، وتحتها إجمالي رأس المال، وكل بند في صف، وآخرها الأرباح */
const projSum = (l, t = today()) => {
  const live = l.filter(p => !(p.sold > 0)), cap = live.reduce((x, p) => x + pPut(p), 0), costs = live.reduce((x, p) => x + pSpent(p, t), 0), back = live.reduce((x, p) => x + pBack(p), 0), lost = live.reduce((x, p) => x + (p.loss || 0), 0)
  const total = live.reduce((x, p) => x + (pWorth(p, t) ?? pInside(p, t)), 0), gains = l.map(p => pProfit(p, t)).filter(v => v != null), gain = gains.reduce((a, b) => a + b, 0)
  return { total, html: `<div class="card pjsum"><p class="hd">${dot('case')}<b>فلوس في مشاريع</b></p>${money(total, 'EGP', 'big')}<small>إجمالي رأس المال ${fmt(cap)}</small>
    ${[['المصاريف', costs, ''], back > 0 && ['رجعلك', back, 'lak'], lost > 0 && ['العجز', lost, 'alek']].filter(Boolean).map(([n, v, c]) => `<p class="ln"><span>${n}</span>${money(v, 'EGP', c)}</p>`).join('')}
    <p class="ln b">${gains.length ? `<span>${gain >= 0 ? 'أرباح' : 'خسارة'}</span>${money(Math.abs(gain), 'EGP', gain >= 0 ? 'lak' : 'alek')}` : '<span>الربح بعد البيع</span>'}</p></div>` }
}
/** صفحة المشروع: نفس ترتيب ProjBody في البرنامج */
function projPage(p) {
  const t = today(), cur = p.cur || 'EGP', spent = pSpent(p, t), pr = pProfit(p, t), sold = p.sold > 0, put = pPut(p) + spent, back = pBack(p), debts = (p.moves || []).filter(isDebt).reduce((x, m) => x + m.amount, 0), id = h(p.id)
  const num = (n, v, c = '', sub = '', b = false) => `<p class="ln${b ? ' b' : ''}"><span>${n}${sub ? `<small>${h(sub)}</small>` : ''}</span>${money(v, cur, c)}</p>`, r = []
  if (p.kind !== 'partner' || pPaid(p) > 0) r.push(num(p.kind === 'gold' ? 'دفعت فيه' : 'رأس المال', pPaid(p)))
  if (pSum(p, 'add') > debts) r.push(num('زودت عليه', pSum(p, 'add') - debts))
  if (debts > 0) r.push(num('من ديون', debts))
  if ((p.costs || []).length) r.push(num('المصاريف', spent))
  r.push(num('كل اللي حطيته', put, '', '', true))
  if (back > 0) { const parts = [['سحب', pSum(p, 'take')], ['بيع', pSum(p, 'sell')], ['أرباح', pSum(p, 'profit') + (p.taken || 0)], ['تصفية', p.sold || 0]].filter(x => x[1] > 0); r.push(num('رجعلك', back, 'lak', parts.length > 1 ? parts.map(([a, b]) => a + ' ' + fmt(b)).join('، ') : '')); if (!sold) r.push(num('لسه فيه', pInside(p, t), '', '', true)) }
  if (sold && p.loss > 0) r.push(num('العجز', p.loss, 'alek'))
  r.push('<hr>')
  if (!sold && p.kind === 'run') { r.push(num('الربح الشهري', p.monthly || 0, '', `${pct(p.capital, p.monthly)} من رأس المال، ` + (p.grow ? 'بيتضاف عليه' : 'بتستلمه'))); const got = (p.taken || 0) + pSum(p, 'profit'); if (got > 0) r.push(num(p.grow ? 'سحبت منه' : 'استلمت من الأرباح', got)) }
  if (!sold && p.kind === 'gold') { const g = pGram(p); r.push(g != null ? num('سعر الجرام', g, '', (p.moves || []).some(m => m.kind === 'add' && m.qty > 0) ? 'متوسط سعر الشرا ' + fmt(Math.round(pPut(p) / pBought(p))) : 'اتشرى بـ ' + fmt(p.gram || 0)) : '<p class="ln"><span>سعر الدهب لسه ماوصلش</span></p>') }
  if (!sold && p.loss > 0) r.push(num('العجز', p.loss, 'alek'))
  r.push(pr != null ? num(pr >= 0 ? 'أرباح' : 'خسارة', Math.abs(pr), pr >= 0 ? 'lak' : 'alek', put > 0 && pr !== 0 ? roi(pr, put) + ' من اللي حطيته' : '', true) : `<p class="ln"><span>${p.kind === 'partner' ? 'الربح بعد التصفية' : 'الربح بعد البيع'}</span></p>`)
  const w = sold ? null : pWorth(p, t); if (w != null) r.push(num((pr ?? 0) < 0 ? 'إجمالي المبلغ بعد الخسارة' : 'إجمالي المبلغ بالأرباح', w, '', p.kind === 'gold' && pSoldQty(p) > 0 ? fq(pLeft(p)) + ' جرام فاضلين' : '', true))
  if (!sold && back > 0 && put > 0) r.push(`<div class="back"><small>${back >= put ? 'رجعلك كل اللي حطيته' : 'رجعلك ' + roi(back, put) + ' من اللي حطيته'}</small><u><s style="width:${Math.min(100, back / put * 100)}%"></s></u></div>`)
  const e = pEnd(p), n = e ? day(e) - day(t) : 0, so = pSoldOn(p)
  const moves = (p.moves || []).map((m, i) => [m, i]).sort((a, b) => a[0].on < b[0].on ? 1 : a[0].on > b[0].on ? -1 : 0)
  return `<section class="col proj" style="--hue:var(--p${pHue(p)})"><div class="bar"><button class="icon" data-a="unpj" aria-label="رجوع للمشاريع">${ic('back')}</button><h1>${h(p.name)}</h1><span class="grow"></span><button class="icon" data-a="pjedit" data-id="${id}" aria-label="عدّل المشروع">${ic('pen')}</button></div>
    <p class="pjinfo">${dot(pIcon(p))}<span>${h([PKINDS.find(k => k[0] === p.kind)?.[1], pInfo(p, t)].filter(Boolean).join('، '))}</span></p>
    ${sold ? '' : `<div class="pair"><button class="btn" data-a="pjplus" data-id="${id}">${ic('plus')}<span>ضيف</span></button><button class="btn soft" data-a="pjminus" data-id="${id}">${ic('minus')}<span>${pSells(p) ? 'اسحب أو بيع' : 'اسحب'}</span></button></div>`}
    <div class="card pjhero">${r.join('')}</div>
    ${sold ? '' : `<div class="card list"><button class="row" data-a="pjend" data-id="${id}">${dot('date')}<span class="mid"><b>جني الأرباح</b><i>${e ? dayAr(e) + (n > 0 ? '، فاضل ' + daysAr(n) : n < 0 ? '، عدّى' : '') : 'اضغط لتحديده'}</i></span><em>${e ? 'غيّر' : 'حدّد'}</em></button>${e && (p.costs || []).length ? num('المصاريف لحد ساعتها', pSpentAll(p) || 0) : ''}${e && p.kind === 'run' ? num('هيبقى يومها', pRunWorth(p, e)) : ''}</div>`}
    ${sold || moves.length ? `<h2>الحركات</h2><div class="card list">${sold ? `<button class="row" data-a="pjclose" data-id="${id}">${dot('check', 'back')}<span class="mid"><b>تصفية</b><i>${so ? dayAr(so) : ''}</i>${proof(p.soldTx || `proj-${p.id}-close`)}</span>${money(p.sold, cur, 'lak')}</button>` : ''}${moves.map(([m, i]) => `<button class="row" data-a="pjmove" data-id="${id}" data-k="${m.kind}" data-i="${i}">${dot(m.kind === 'add' ? 'plus' : 'minus', m.kind !== 'add' ? 'back' : '')}<span class="mid"><b>${h(moveName(m, p))}</b><i>${h([okDay(m.on) ? dayAr(m.on) : '', m.note].filter(Boolean).join('، '))}</i>${proof(m.tx)}</span>${money(m.amount, cur, m.kind !== 'add' ? 'lak' : '')}</button>`).join('')}</div>` : ''}
    <div class="bar sub"><h2>المصاريف</h2><span class="grow"></span><button class="btn soft" data-a="pjcost" data-id="${id}" data-i="-1">${ic('plus')}<span>ضيف مصروف</span></button></div>
    ${(p.costs || []).length ? `<div class="card list">${p.costs.map((c, i) => { const k = cTimes(c, so || t, so || e); return `<button class="row" data-a="pjcost" data-id="${id}" data-i="${i}">${dot('bill')}<span class="mid"><b>${h(c.name)}</b><i>${okDay(c.from) ? (c.monthly ? `${fmt(c.amount)} كل شهر ${since(c.from)}` : 'مرة واحدة ' + dayAr(c.from)) : ''}</i>${proof(c.tx)}</span><span class="amt">${money(c.amount * k, cur)}${c.monthly ? `<i>${k ? count(k, 'مرة', 'مرتين', 'مرات', 'مرة') : 'لسه'}</i>` : ''}</span></button>` }).join('')}</div>` : ''}
    ${sold ? '' : `<button class="btn soft wide" data-a="pjclose" data-id="${id}">${ic('check')}<span>اسحب المبلغ كله وصفّي</span></button>`}</section>`
}
/** «تضيف المبلغ للكاش؟»: أيوه، أو دخلت واتصرفت في تصنيف، أو لا (Dest في Proj.kt) */
const destField = (mode, cat) => `<p class="lbl">تضيف المبلغ للكاش؟</p><div class="seg">${[['cash', 'أيوه'], ['spend', 'دخلت واتصرفت'], ['no', 'لا']].map(([k, l]) => `<label><input type="radio" name="dest" value="${k}" ${k === mode ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div><label class="f dcat" ${mode === 'spend' ? '' : 'hidden'}><span>اتصرفت في إيه؟</span><select name="dcat"><option value=""></option>${D.cats.filter(c => !c.income).map(c => `<option value="${h(c.id)}" ${c.id === cat ? 'selected' : ''}>${h(c.name)}</option>`).join('')}</select></label>`
const pv = '<p class="why" id="pv" aria-live="polite"></p>'
const foot = (save, del) => `<div class="foot"><button class="btn" value="${save}">احفظ</button>${del ? `<button class="btn soft" value="${del}" formnovalidate>امسح</button>` : ''}<button class="btn soft" value="" formnovalidate>إلغاء</button></div>`
const amt = v => v ? fmt(v).replace(/,/g, '') : ''
const fld = (name, label, v = '', extra = '') => `<label class="f"><span>${label}</span><input name="${name}" inputmode="decimal" autocomplete="off" value="${h(v)}" ${extra}></label>`
/** رقم فلوس من خانة: فاضي يعني صفر، وnull لو مش مفهوم */
const pm = x => !x || !x.value.trim() ? 0 : (v => v == null || v < 0 ? null : v)(calc(x.value))
/** عدد أو جرامات من خانة: فاضي يعني صفر، وnull لو مش مفهوم */
const pq = x => !x || !x.value.trim() ? 0 : (v => Number.isFinite(v) && v >= 0 && v <= 1e6 ? v : null)(+latin(x.value))
/** مشروع جديد أو تعديل (ProjSheet) */
function projForm(p) {
  const isNew = !projOf(p.id), used = new Set(D.projs.map(x => x.hue)), hue = p.hue >= 0 ? p.hue : [0, 1, 2, 3, 4, 5].find(x => !used.has(x)) ?? D.projs.length % 6
  draft = { pj: p.id, form: 'proj', isNew }
  open2(`<h2>${isNew ? 'مشروع جديد' : 'تعديل ' + h(p.name)}</h2><input type="hidden" name="pid" value="${h(p.id)}">
    ${isNew ? `<div class="seg">${PKINDS.map(([k, l]) => `<label><input type="radio" name="pkind" value="${k}" ${k === p.kind ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>` : `<input type="hidden" name="pkind" value="${h(p.kind)}">`}
    <label class="f"><span>الاسم</span><input name="pname" required maxlength="40" autocomplete="off" value="${h(p.name)}" autofocus></label>
    <label class="f"><span data-k="with"></span><input name="with" maxlength="30" autocomplete="off" value="${h(p.with || '')}"></label>
    <label class="f"><span>الأيقونة</span><select name="picon"><option value="">حسب الاسم</option>${PROJ_ICONS.map(([k, n]) => `<option value="${k}" ${k === p.icon ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <p class="lbl">اللون</p><div class="hues">${[0, 1, 2, 3, 4, 5].map(x => `<label style="--hue:var(--p${x})"><input type="radio" name="hue" value="${x}" ${x === hue ? 'checked' : ''} aria-label="لون ${['أزرق', 'برتقالي', 'فيروزي', 'أصفر', 'بمبي', 'بنفسجي'][x]}"></label>`).join('')}</div>
    <label class="f"><span data-k="start"></span><input type="date" name="start" required value="${h(p.start || today())}"></label>
    <div data-for="goods gold">${fld('qty', '<b data-k="qty"></b>', p.qty ? fq(p.qty) : '')}</div>
    <div data-for="run goods partner">${fld('capital', '<b data-k="capital"></b>', amt(p.capital))}</div>
    <div data-for="run">${fld('monthly', 'الربح الشهري', amt(p.monthly))}<div class="seg"><label><input type="radio" name="grow" value="0" ${p.grow ? '' : 'checked'}><span>بستلمه كل شهر</span></label><label><input type="radio" name="grow" value="1" ${p.grow ? 'checked' : ''}><span>بيتضاف لرأس المال</span></label></div>${fld('taken', '<b data-k="taken"></b>', amt(p.taken))}</div>
    <div data-for="gold"><div class="seg">${[24, 21, 18].map(k => `<label><input type="radio" name="karat" value="${k}" ${k === (p.karat || 24) ? 'checked' : ''}><span>عيار ${k}</span></label>`).join('')}</div>${fld('gram', 'سعر الجرام وقت الشرا', amt(p.gram))}</div>
    <div data-for="partner">${fld('share', 'نصيبك من الربح كام في المية؟ اختياري', p.share > 0 ? String(p.share) : '', 'inputmode="numeric"')}</div>
    <div data-for="goods gold partner">${fld('est', '<b data-k="est"></b>', amt(p.est))}</div>
    <label class="f"><span>جني الأرباح يوم، اختياري</span><input type="date" name="end" value="${h(p.end || '')}"></label>
    ${fld('loss', 'العجز، اختياري', amt(p.loss))}
    <label class="chk"><input type="checkbox" name="inWallet" ${p.inWallet ? 'checked' : ''}><span>يظهر في الرصيد المتاح</span></label>
    ${pv}${foot('pjsave', isNew ? '' : 'pjdel')}`)
  projKind()
}
/** الخانات والكلام حسب النوع، زي الهاتف */
function projKind() {
  const F = dlg().querySelector('form')?.elements; if (!F?.pid) return; const k = F.pkind.value || 'run', grow = F.grow.value === '1'
  for (const e of dlg().querySelectorAll('[data-for]')) e.hidden = !e.dataset.for.split(' ').includes(k)
  const say = { with: { gold: 'متشال فين؟ اختياري', partner: 'شريكك مين؟ اختياري' }, start: { run: 'بدأ من', partner: 'بدأت يوم' }, capital: { goods: 'دفعت فيها كام؟', partner: 'حطيت كام؟ اختياري' }, qty: { gold: 'كام جرام؟' }, est: { gold: 'سعر الجرام النهاردة، اختياري', partner: 'نصيبك يسوى كام النهاردة؟ اختياري' } }
  const base = { with: 'عند مين؟ اختياري', start: 'اتشرى يوم', capital: 'رأس المال', qty: 'العدد، زي 2. اختياري', est: 'تسوى كام النهاردة؟ اختياري', taken: grow ? 'سحبت كام منه؟ اختياري' : 'استلمت كام من الأرباح؟ اختياري' }
  for (const e of dlg().querySelectorAll('[data-k]')) e.textContent = say[e.dataset.k]?.[k] || base[e.dataset.k]
  F.pname.placeholder = { run: 'اسم المشروع، زي: محل فلان', goods: 'اشتريت إيه؟ زي: رأس أغنام', partner: 'شراكة في إيه؟ زي: عربية نقل' }[k] || 'زي: سبيكة، أو غوايش'
  pjPv()
}
function projSave(F) {
  const p0 = projOf(F.pid.value), k = F.pkind.value, q = pq(F.qty), sh = F.share.value.trim() ? parseInt(latin(F.share.value).replace('%', '')) : 0, name = F.pname.value.trim(), end = F.end.value
  const v = { capital: pm(F.capital), monthly: pm(F.monthly), taken: pm(F.taken), gram: pm(F.gram), est: pm(F.est), loss: pm(F.loss) }
  const bad = !name ? 'اكتب الاسم' : Object.values(v).some(x => x == null) || q == null ? 'فيه رقم مش مفهوم' : end && end < F.start.value ? 'يوم جني الأرباح قبل أول المشروع' : (k === 'run' || k === 'goods') && !(v.capital > 0) ? 'اكتب رأس المال' : k === 'gold' && !(q > 0 && v.gram > 0) ? 'اكتب الجرامات وسعر الجرام' : k === 'partner' && F.share.value.trim() && !(sh >= 1 && sh <= 100) ? 'النسبة من 1 لـ 100' : ''
  if (bad) { toast(bad); return false }
  const j = { ...(p0 ? pRow(p0) : { costs: [], moves: [], sold: 0, soldOn: '', note: '', cur: 'EGP' }), kind: k, icon: F.picon.value, hue: +F.hue.value, name, with: F.with.value.trim(), start: F.start.value, end, capital: k === 'gold' ? 0 : v.capital, monthly: k === 'run' ? v.monthly : 0, taken: k === 'run' ? v.taken : 0, grow: k === 'run' && F.grow.value === '1', qty: k === 'run' || k === 'partner' ? 0 : q, karat: k === 'gold' ? +F.karat.value : 24, gram: k === 'gold' ? v.gram : 0, est: k === 'run' ? 0 : v.est, loss: v.loss, share: k === 'partner' ? sh || 0 : 0, inWallet: F.inWallet.checked }
  if (!p0) { S.view = 'projs'; S.pj = F.pid.value; tab.set('view', 'projs'); tab.set('pj', S.pj) }
  put([[F.pid.value, 'proj', j]])
  if (p0) toast('اتحفظ ' + name, 'تراجع', () => put([[p0.id, 'proj', pRow(p0)]])); else toast('اتعمل ' + name)
  return true
}
/** اتدفع منين (From في Proj.kt): الكاش للجديد، والقديم بتاعه، واللي من غير رصيد بيفضل كده */
const srcField = (p, x) => { const l = D.accts.filter(a => (a.cur || 'EGP') === (p.cur || 'EGP')), was = x?.tx ? D.txm.get(x.tx) : null, src = x ? l.find(a => a.name === was?.method)?.id : l.find(a => a.id === 'acct-cash')?.id
  return `<label class="f" data-k="src"><span>اتدفع منين؟</span><select name="src"><option value="">من غير رصيد</option>${l.map(a => `<option value="${h(a.id)}" ${a.id === src ? 'selected' : ''}>${h(shown(a))}</option>`).join('')}</select></label>` }
const srcSay = (a, on) => a.at && on < today() && on + 'T12:00:00' <= a.at ? `قبل آخر رصيد اتحدد لـ ${shown(a)}، فمش هيغيّره` : `هيتخصم من ${shown(a)}`
/** حركة على المشروع: زيادة أو سحب أو بيع جزء أو ربح، أو دين بقى رأس مال (MoveSheet) */
function moveForm(p, kind, i, debt0 = false) {
  const x = i >= 0 && p.moves[i]?.kind === kind ? p.moves[i] : null, d0 = x?.tx ? D.txs.find(t => t.id === x.tx && t.kind === TOOK && t.person) : null, debt = kind === 'add' && !!(d0 || (!x && debt0))
  const msg = debt ? null : fromMsg(x?.tx), pays = kind === 'add' && !debt && !msg, dest = !msg && kind !== 'add' && (!x || !!x.tx), u0 = x?.tx ? D.txs.find(t => t.id === x.tx + '-u') : null, mode = u0 ? 'spend' : x?.tx && !D.txs.some(t => t.id === x.tx) ? 'no' : 'cash'
  const owed = debt ? [...D.people.values()].map(o => [o, o.bal[p.cur || 'EGP'] || 0]).filter(([o, b]) => b > 0 || o.id === d0?.person).sort((a, b) => b[1] - a[1]) : []
  // البضاعة والشراكة: تقديرك للباقي بعد البيع، أو للكل بعد الزيادة، لحد ما تغيّره
  const sc = !x && (p.kind === 'goods' || p.kind === 'partner') && p.est > 0 && (kind === 'sell' || kind === 'add') && !debt
  draft = { pj: p.id, form: 'move', kind, i: x ? i : -1, debt, dest, d0, sc, msg, pays }
  open2(`<h2>${debt ? 'دين بقى رأس مال في ' : ({ add: 'زودت رأس مال ', take: 'سحبت من ', sell: 'بعت جزء من ' })[kind] ?? 'استلمت ربح '}${h(p.name)}</h2>
    ${debt ? (owed.length ? `<label class="f"><span>مين؟</span><select name="who" required>${owed.map(([o, b]) => `<option value="${h(o.id)}" ${o.id === d0?.person ? 'selected' : ''}>${h(o.name.trim())}${b > 0 ? ' ' + fmt(b) : ''}</option>`).join('')}</select></label>` : '<p class="why">مفيش حد عليه فلوس بعملة المشروع</p>') : ''}
    ${msg ? msgLine(msg) + `<input type="hidden" name="pamt" value="${amt(x.amount)}">` : fld('pamt', debt ? 'كام من دينه؟' : ({ add: 'زودت كام؟', take: 'سحبت كام؟', sell: 'اتباع بكام؟' })[kind] ?? 'استلمت كام؟', amt(x?.amount ?? (kind === 'profit' ? p.monthly : debt && owed[0] ? owed[0][1] : 0)), 'required autofocus')}
    ${pSells(p) && (kind === 'sell' || kind === 'add') && !debt ? fld('qty', (kind === 'add' ? 'اشتريت ' : '') + (p.kind === 'gold' ? 'كام جرام؟' : 'كام واحدة؟ اختياري'), x?.qty > 0 ? fq(x.qty) : '') : ''}
    ${sc ? fld('pest', kind === 'add' ? 'الكل يسوى كام؟' : 'الباقي يسوى كام؟', amt(p.est), 'data-auto="1"') : ''}
    <label class="f"><span>يومها</span><input type="date" name="on" required max="${today()}" value="${h(x?.on || today())}"></label>${pays ? srcField(p, x) : ''}
    <label class="f"><span>ملاحظة، اختياري</span><input name="note" maxlength="60" autocomplete="off" value="${h(x?.note || '')}"></label>
    ${dest ? destField(mode, u0?.cat || '') : ''}${pv}
    ${foot('pjmv', x ? 'pjmvdel' : '')}`)
  pjPv()
}
/** اللي فاضل والأقصى للحركة اللي في الفورم دلوقتي، والغلط لو فيه */
function moveCheck(p, F) {
  const { kind, i, debt, d0 } = draft, x = i >= 0 ? p.moves[i] : null, v = calc(F.pamt.value), q = pq(F.qty), on = F.on.value, who = debt ? F.who?.value || null : null
  const left = pLeft(p) + (kind === 'sell' ? x?.qty || 0 : 0), most = who ? (D.people.get(who)?.bal[p.cur || 'EGP'] || 0) + (d0?.person === who ? d0.amount : 0) : 0
  const bad = q == null ? 'العدد مش مفهوم' : kind === 'sell' && pBought(p) > 0 && q > left + 1e-9 ? 'فاضل ' + fq(left) + ' بس' : kind === 'add' && x && pLeft(p) - (x.qty || 0) + q < -1e-9 ? 'اتباع منه أكتر من كده' : on > today() ? 'اليوم ده لسه ماجاش' : debt && who && v > most ? 'عليه ' + fmt(most) + ' بس' : ''
  return { x, v, q, on, who, left, bad }
}
function moveSave(F) {
  const { pj, kind, i, debt, dest, sc, msg, pays } = draft, p = projOf(pj); if (!p) return true
  const { x, v, q, on, who, bad: b0 } = moveCheck(p, F), est = sc ? pm(F.pest) : p.est
  const bad = !(v > 0) ? 'اكتب المبلغ' : b0 || (est == null ? 'التقدير مش مفهوم' : debt && !who ? 'اختار مين' : p.kind === 'gold' && (kind === 'sell' || kind === 'add') && !debt && !(q > 0) ? 'اكتب الجرامات' : dest && F.dest.value === 'spend' && !F.dcat.value ? 'اختار اتصرفت في إيه' : '')
  if (bad) { toast(bad); return false }
  const a = pays && F.src.value ? D.acct.get(F.src.value) : null, tid = msg ? msg.id : !dest && !debt && !a ? '' : x?.tx || crypto.randomUUID(), m = { kind, amount: v, on, qty: q, note: F.note.value.trim(), ...(tid ? { tx: tid } : {}) }
  const y = { ...pRow(p), est, moves: x ? p.moves.map((o, k) => k === i ? m : o) : [...p.moves, m] }, out = [[p.id, 'proj', y]], mode = dest ? F.dest.value : ''
  if (debt) { const old = D.txs.find(t => t.id === tid), time = old?.date === on ? old.time : on === today() ? hms() : '12:00:00'; out.push([tid, 'tx', { kind: TOOK, person: who, cat: null, amount: v, cur: p.cur || 'EGP', date: on, time, note: 'بقى رأس مال في ' + p.name, method: 'مشروع ' + p.name, proj: p.id }]) }
  else if (a) out.push(payOut(p, tid, v, on, a, moveName({ ...m, tx: '' }, p)))
  else if (pays) out.push(...unlink(x?.tx))
  else if (dest && mode === 'no') out.push(gone(tid), gone(tid + '-u'))
  else if (dest) out.push(...cashIn({ ...y, id: p.id }, tid, v, on, mode === 'spend' ? F.dcat.value : '', moveName(m, y)))
  const w = out.filter(Boolean), undo = undoOf(w); put(w)
  toast(debt ? `اتشال من دين ${D.people.get(who)?.name?.trim() || 'حد'}، وبقى رأس مال` : dest && mode !== 'no' ? (mode === 'spend' ? 'دخلت الكاش واتصرفت' : 'دخلت الكاش') : a ? 'اتحفظت، من ' + shown(a) : 'اتحفظت الحركة', 'تراجع', () => put(undo))
  return true
}
function moveDel() {
  const { pj, i } = draft, p = projOf(pj), x = p?.moves[i]; if (!x) return
  const n = x.tx && D.txs.find(t => t.id === x.tx)?.kind === TOOK ? debtor(x.tx) : null, had = !!x.tx && D.txs.some(t => t.id === x.tx)
  const out = [[p.id, 'proj', { ...pRow(p), moves: p.moves.filter((_, k) => k !== i) }], ...unlink(x.tx)], undo = undoOf(out), msg = draft.msg
  put(out); toast(n ? 'اتشالت، والدين رجع على ' + n : msg ? 'اتشالت، ورسالتها رجعت «مستنية قرارك»' : had ? (x.kind === 'add' ? 'اتشالت الحركة، وفلوسها رجعت الرصيد' : 'اتشالت الحركة، وفلوسها من الكاش') : 'اتشالت الحركة', 'تراجع', () => put(undo))
}
/** مصروف على المشروع (CostSheet). الشهري من أول المشروع لو ماحددتش يومه */
function costForm(p, i) {
  const x = p.costs?.[i], msg = fromMsg(x?.tx), mo = !!x?.monthly
  draft = { pj: p.id, form: 'cost', i: x ? i : -1, msg }
  open2(`<h2>${x ? 'تعديل ' + h(x.name) : 'مصروف على ' + h(p.name)}</h2><label class="f"><span>${({ run: 'زي: إيجار، أو صيانة', gold: 'زي: مصنعية، أو دمغة' })[p.kind] || 'زي: علف، أو دكتور'}</span><input name="cname" required maxlength="30" autocomplete="off" value="${h(x?.name || '')}" autofocus></label>
    ${msg ? msgLine(msg) + `<input type="hidden" name="pamt" value="${amt(x.amount)}"><input type="hidden" name="monthly" value="0">` : `${fld('pamt', 'المبلغ', amt(x?.amount), 'required')}<div class="seg"><label><input type="radio" name="monthly" value="0" ${mo ? '' : 'checked'}><span>مرة واحدة</span></label><label><input type="radio" name="monthly" value="1" ${mo ? 'checked' : ''}><span>كل شهر</span></label></div>`}
    <label class="f"><span data-k="from">${mo ? 'من يوم' : 'يوم'}</span><input type="date" name="from" required value="${h(x?.from || today())}" ${x ? '' : 'data-auto="1"'}></label>
    ${msg ? '' : srcField(p, x)}${pv}${foot('pjcs', x ? 'pjcsdel' : '')}`)
  pjPv()
}
function costSave(F, del) {
  const { pj, i } = draft, p = projOf(pj); if (!p) return true
  const x = p.costs?.[i], v = calc(F.pamt.value), name = F.cname.value.trim(), old = pRow(p)
  if (!del && (!name || !(v > 0))) { toast(!name ? 'اكتب اسم المصروف' : 'اكتب المبلغ'); return false }
  const msg = draft.msg, monthly = F.monthly.value === '1', on = F.from.value, a = !del && !msg && !monthly && F.src.value ? D.acct.get(F.src.value) : null
  if (a && on > today()) { toast('اليوم ده لسه ماجاش'); return false }
  const tid = msg ? msg.id : a ? x?.tx || crypto.randomUUID() : '', y = { name, amount: v, monthly, from: on, ...(tid ? { tx: tid } : {}) }
  const costs = del ? p.costs.filter((_, k) => k !== i) : x ? p.costs.map((o, k) => k === i ? y : o) : [...(p.costs || []), y]
  const out = [[p.id, 'proj', { ...old, costs }], ...(del ? unlink(x.tx) : a ? [payOut(p, tid, v, on, a, name)] : msg ? [] : unlink(x?.tx))], undo = undoOf(out); put(out)
  toast(del ? 'اتشال ' + x.name + (msg ? '، ورسالته رجعت «مستنية قرارك»' : x.tx ? '، وفلوسه رجعت الرصيد' : '') : a ? 'اتحفظ، من ' + shown(a) : 'اتحفظ المصروف', 'تراجع', () => put(undo))
  return true
}
/** التصفية: آخر فلوس رجعتلك، والمشروع بيتقفل (SellSheet). الجديدة بتدخل الكاش، والقديمة اللي اتسجلت من غيره بتفضل زي ما هي */
function sellForm(p) {
  const msg = p.sold > 0 ? fromMsg(p.soldTx) : null, tid = msg?.id || `proj-${p.id}-close`, dest = !msg && (!(p.sold > 0) || D.txs.some(t => t.id === tid)), u0 = D.txs.find(t => t.id === tid + '-u'), w = pWorth(p)
  draft = { pj: p.id, form: 'sell', dest, msg }
  open2(`<h2>تصفية ${h(p.name)}</h2><p class="why">المشروع هيتقفل</p>${msg ? msgLine(msg) + `<input type="hidden" name="pamt" value="${amt(p.sold)}">` : fld('pamt', p.kind === 'run' || p.kind === 'partner' ? 'استرديت كام في الآخر؟' : (p.moves || []).some(m => m.kind === 'sell') ? 'بعت الباقي بكام؟' : 'اتباع بكام؟', amt(p.sold > 0 ? p.sold : w > 0 ? w : 0), 'required autofocus')}
    <label class="f"><span>يوم التصفية</span><input type="date" name="on" required value="${h(p.soldOn || today())}"></label>${dest ? destField(u0 ? 'spend' : 'cash', u0?.cat || '') : ''}${pv}
    <div class="foot"><button class="btn" value="pjsell">${p.sold > 0 ? 'احفظ' : 'صفّي المشروع'}</button>${p.sold > 0 ? '<button class="btn soft" value="pjopen" formnovalidate>رجّعه مفتوح</button>' : ''}<button class="btn soft" value="" formnovalidate>إلغاء</button></div>`)
  pjPv()
}
function sellSave(F, reopen) {
  const { pj, dest, msg } = draft, p = projOf(pj); if (!p) return true
  const tid = msg?.id || `proj-${p.id}-close`, v = reopen ? 0 : calc(F.pamt.value), on = F.on.value
  if (!reopen && !(v > 0)) { toast('اكتب المبلغ'); return false }
  if (!reopen && dest && F.dest.value === 'spend' && !F.dcat.value) { toast('اختار اتصرفت في إيه'); return false }
  const y = { ...pRow(p), sold: v, soldOn: reopen ? '' : on, soldTx: reopen ? '' : p.soldTx }, mode = dest ? F.dest.value : '', out = [[p.id, 'proj', y]], linked = D.txs.some(t => t.id === tid)
  if (reopen) out.push(...unlink(tid)); else if (mode === 'no') out.push(gone(tid), gone(tid + '-u')); else if (dest) out.push(...cashIn({ ...y, id: p.id }, tid, v, on, mode === 'spend' ? F.dcat.value : '', 'تصفية'))
  const w = out.filter(Boolean), undo = undoOf(w); put(w)
  toast(reopen ? (msg ? 'رجع مفتوح، ورسالته رجعت «مستنية قرارك»' : linked ? 'رجع مفتوح، وفلوس التصفية اتشالت من الكاش' : 'رجع مفتوح') : dest && mode !== 'no' ? (mode === 'spend' ? 'دخلت الكاش واتصرفت' : 'دخلت الكاش') : 'اتصفّى المشروع', 'تراجع', () => put(undo))
  return true
}
/** الرسالة على مشروع (ProjStep): الخارج مصروف باسمه، والداخل أرباح ولا بيع ولا تصفية */
const openProjs = p => D.projs.filter(x => !(x.sold > 0) && (x.cur || 'EGP') === (p.cur || 'EGP'))
const pjWays = p => [p.kind !== 'gold' && ['profit', 'أرباح'], pSells(p) ? ['sell', 'بيع جزء'] : ['take', 'سحب جزء'], ['close', 'تصفية']].filter(Boolean)
function msgProj(pay, pid = '', name = '') {
  const l = openProjs(pay), p = l.find(x => x.id === pid) || l[0]; if (!p) return
  draft = { pj: p.id, form: 'msg', msgPay: pay.id }
  open2(`<h2>${pay.dir < 0 ? 'مصاريف أنهي مشروع؟' : 'فلوس من أنهي مشروع؟'}</h2>${msgLine({ method: D.acct.get(pay.acct)?.name || pay.src, date: stamp(pay.at).slice(0, 10), amount: payNet(pay), cur: pay.cur, sms: pay.text })}
    <label class="f"><span>المشروع</span><select name="mpj" autofocus>${l.map(x => `<option value="${h(x.id)}" ${x.id === p.id ? 'selected' : ''}>${h(x.name)}</option>`).join('')}</select></label>
    <div class="seg">${(pay.dir < 0 ? [['cost', 'مصروف'], ['add', 'زيادة رأس المال']] : pjWays(p)).map(([k, n], i) => `<label><input type="radio" name="how" value="${k}" ${i ? '' : 'checked'}><span>${n}</span></label>`).join('')}</div>
    ${pay.dir < 0 ? `<label class="f" data-k="cn"><span>مصروف إيه؟ زي: علف، أو إيجار</span><input name="cname" maxlength="30" autocomplete="off" value="${h(name)}"></label>` : ''}${pSells(p) ? `<div data-k="mq">${fld('qty', (pay.dir < 0 ? 'اشتريت ' : '') + (p.kind === 'gold' ? 'كام جرام؟' : 'كام واحدة؟ اختياري'))}</div>` : ''}${pv}
    <div class="foot"><button class="btn" value="pjmsg">سجّلها</button><button type="button" class="btn soft" data-a="msg" data-id="${h(pay.id)}">رجوع</button><button class="btn soft" value="" formnovalidate>إلغاء</button></div>`)
  pjPv()
}
function msgCheck(F) {
  const pay = payOf(draft.msgPay), p = projOf(draft.pj), how = F.how.value, q = how === 'sell' || (how === 'add' && F.qty) ? pq(F.qty) : 0
  const bad = q == null ? 'العدد مش مفهوم' : how === 'sell' && pBought(p) > 0 && q > pLeft(p) + 1e-9 ? 'فاضل ' + fq(pLeft(p)) + ' بس' : '', need = (how === 'sell' || how === 'add') && p.kind === 'gold' && !(q > 0) ? 'اكتب الجرامات' : ''
  return { pay, p, how, q, bad, need }
}
/** تحويل بين رصيد الرسالة والمشروع بوقتها ومبلغها، ومعاه اللي اتسجل على المشروع (Inbox.project). تراجع واحد بيرجّعهم كلهم */
function msgSave(F) {
  const { pay, p, how, q, bad, need } = msgCheck(F); if (bad || need) { toast(bad || need); return false }
  if (pay.state === 1 || txOf(pay)) { toast('الرسالة دي اتسجلت قبل كده'); return true }
  const name = how === 'cost' ? F.cname.value.trim() || party(pay).slice(0, 30) || 'مصروف' : '', what = { cost: name, add: 'زودت رأس المال', profit: 'أرباح', sell: 'بيع جزء', take: 'سحب', close: 'تصفية' }[how]
  const t = payTx(pay, MOVE, null, { note: what, proj: p.id }), mine = t[2].method, fees = payFees([pay]), { id, ...j } = pay
  if (pay.dir < 0) t[2].to = 'مشروع ' + p.name; else { t[2].method = 'مشروع ' + p.name; t[2].to = mine }
  const out = [[p.id, 'proj', pRow(projOn(p, how, t[2].amount, t[2].date, t[0], name, q))], ...(fees.length ? feeCat() : []), t, ...fees, [id, 'inbox', { ...j, state: 1 }]], undo = undoOf(out); put(out)
  toast('اتسجلت: ' + ({ cost: `مصروف ${name} على ${p.name}`, add: 'زيادة رأس مال ' + p.name, profit: 'أرباح ' + p.name, sell: 'بيع جزء من ' + p.name, take: 'سحب من ' + p.name, close: 'تصفية ' + p.name })[how], 'تراجع', () => put(undo))
  return true
}
/** «ضيف» و«اسحب»: نفس اختيارات ActSheet */
function actForm(p, plus) {
  const owed = [...D.people.values()].some(o => (o.bal[p.cur || 'EGP'] || 0) > 0)
  const l = plus ? [['pjcost', '', 'bill', 'مصروف', ''], ['pjmove', 'add', 'plus', 'زودت رأس المال', ''], owed && ['pjdebt', '', 'deal', 'دين على حد', 'بيبقى رأس مال']] : [pSells(p) && ['pjmove', 'sell', 'cash', 'بعت جزء', ''], ['pjmove', 'take', 'minus', 'سحبت جزء', ''], ((p.kind === 'run' && !p.grow) || p.kind === 'partner') && ['pjmove', 'profit', 'trend', 'استلمت ربح', ''], ['pjclose', '', 'check', 'تصفية', 'بتقفل المشروع']]
  draft = { pj: p.id, form: 'act' }
  open2(`<h2>${plus ? 'ضيف على ' + h(p.name) : pSells(p) ? 'اسحب من ' + h(p.name) + ' أو بيع' : 'اسحب من ' + h(p.name)}</h2><div class="card list acts">${l.filter(Boolean).map(([a, k, i, t, s]) => `<button type="button" class="row" data-a="${a}" data-id="${h(p.id)}" data-k="${k}" data-i="-1">${dot(i, plus ? '' : 'back')}<span class="mid"><b>${t}</b>${s ? `<i>${s}</i>` : ''}</span></button>`).join('')}</div><div class="foot"><button class="btn soft" value="" formnovalidate>إلغاء</button></div>`)
}
/** يوم جني الأرباح من صفحة المشروع */
function endForm(p) {
  draft = { pj: p.id, form: 'end' }
  open2(`<h2>جني الأرباح</h2><label class="f"><span>يوم جني الأرباح</span><input type="date" name="end" required min="${h(p.start || '')}" value="${h(p.end || today())}" autofocus></label><div class="foot"><button class="btn" value="pjend">احفظ</button>${p.end ? '<button class="btn soft" value="pjend0" formnovalidate>شيله</button>' : ''}<button class="btn soft" value="" formnovalidate>إلغاء</button></div>`)
}
function endSave(F, clear) {
  const p = projOf(draft.pj); if (!p) return
  const end = clear ? '' : F.end.value; if (end && end < p.start) return toast('يوم جني الأرباح قبل أول المشروع')
  const old = pRow(p); put([[p.id, 'proj', { ...old, end }]]); toast(end ? 'جني الأرباح ' + full(end) : 'اتشال يوم جني الأرباح', 'تراجع', () => put([[p.id, 'proj', old]]))
}
/** السطر اللي تحت الفورم: هيحصل إيه لو حفظت، والغلط قبل ما تدوس احفظ (زي البرنامج) */
function pjPv() {
  const F = dlg().querySelector('form')?.elements, o = $('#pv', dlg()); if (!F || !o || !draft?.pj) return
  const say = (s, c = '') => { o.textContent = s; o.className = 'why' + (c ? ' ' + c : '') }, p = projOf(draft.pj)
  if (draft.form === 'proj') {
    const k = F.pkind.value, cp = pm(F.capital), mo = pm(F.monthly), sh = F.share.value.trim() ? parseInt(latin(F.share.value).replace('%', '')) : 0, kar = +F.karat.value || 24
    if (F.end.value && F.end.value < F.start.value) return say('يوم جني الأرباح قبل أول المشروع', 'alek')
    if (k === 'run') return say(cp > 0 && mo > 0 ? `${pct(cp, mo)} في الشهر` + (F.grow.value === '1' ? `، والشهر التاني ربحه ${fmt((f => f[0] + f[1])(pFlow({ moves: p?.moves || [], start: F.start.value, capital: cp, monthly: mo, grow: true }, 2)) - cp - mo)}` : '') : '')
    if (k === 'partner') return F.share.value.trim() && !(sh >= 1 && sh <= 100) ? say('النسبة من 1 لـ 100', 'alek') : say(draft.isNew ? 'الدين على حد بيبقى رأس مال من «ضيف» بعد الحفظ' : '')
    if (k === 'gold') return say(D.gold?.buy > 0 ? `الصاغة: بيع ${fmt(goldGram(D.gold.sell, kar))}، شراء ${fmt(goldGram(D.gold.buy, kar))}، من ${D.gold.src || 'البرنامج'}. القيمة بسعر الشراء` : 'سعر الصاغة لسه ماوصلش من البرنامج')
    return say('')
  }
  if (!p) return say('')
  if (draft.form === 'msg') {
    const { pay, how, q, bad } = msgCheck(F), mq = $('[data-k=mq]', dlg()), cn = $('[data-k=cn]', dlg()); if (mq) mq.hidden = how !== 'sell' && how !== 'add'; if (cn) cn.hidden = how !== 'cost'
    if (bad) return say(bad, 'alek'); if (how === 'cost') return say('بيتحسب على المشروع، مش على مصاريفك')
    const y = projOn(p, how, payNet(pay), stamp(pay.at).slice(0, 10), '', '', q), g = pProfit(y) ?? 0
    if (how === 'add') return say(`كل اللي حطيته هيبقى ${fmt(pPut(y) + pSpent(y))}`)
    return how === 'close' ? say(`المشروع هيتقفل. حطيت ${fmt(pPut(y) + pSpent(y))}، ورجعلك ${fmt(pBack(y))}، ` + (g >= 0 ? `والأرباح ${fmt(g)}` : `والخسارة ${fmt(-g)}`), g < 0 ? 'alek' : '') : say(pInside(y) === 0 ? 'كده رجعلك كل اللي حطيته' : `رجعلك ${fmt(pBack(y))}، ولسه فيه ${fmt(pInside(y))}`)
  }
  if (draft.form === 'move') {
    const { kind, debt, sc } = draft, { x, v, q, on, who, left, bad } = moveCheck(p, F)
    if (sc && F.pest?.dataset.auto) F.pest.value = amt(kind === 'sell' ? (q > 0 && left > 0 ? Math.round(p.est * Math.max(0, left - q) / left) : p.est) : p.est + (v > 0 ? v : 0))
    if (bad) return say(bad, 'alek')
    if (!(v > 0) || (debt && !who)) return say('')
    const m = { kind, amount: v, on, qty: q }, y = { ...p, moves: x ? p.moves.map((o, k) => k === draft.i ? m : o) : [...p.moves, m] }, more = pBack(y) - pPut(y) - pSpent(y)
    return say(debt ? `هيتشال ${fmt(v)} من اللي ليك عند ${D.people.get(who)?.name?.trim() || 'حد'}` : kind === 'add' ? `كل اللي حطيته هيبقى ${fmt(pPut(y) + pSpent(y))}` + (draft.pays && F.src.value ? '، و' + srcSay(D.acct.get(F.src.value), on) : '') : kind === 'profit' ? `أرباحه اللي استلمتها ${fmt((y.taken || 0) + pSum(y, 'profit'))}` : pInside(y) === 0 ? 'كده رجعلك كل اللي حطيته' + (more > 0 ? ' وزيادة ' + fmt(more) : '') : `رجعلك ${fmt(pBack(y))}، ولسه فيه ${fmt(pInside(y))}`)
  }
  if (draft.form === 'sell') {
    const v = calc(F.pamt.value); if (!(v > 0)) return say('')
    const y = { ...p, sold: v, soldOn: F.on.value }, pr = pProfit(y) ?? 0
    return say(`حطيت فيه ${fmt(pPut(y) + pSpent(y))}، ورجعلك ${fmt(pBack(y))}، ` + (pr >= 0 ? `والأرباح ${fmt(pr)}` : `والخسارة ${fmt(-pr)}`), pr < 0 ? 'alek' : 'lak')
  }
  if (draft.form === 'cost') {
    const v = calc(F.pamt.value), monthly = F.monthly.value === '1', e = pEnd(p), l = $('[data-k=from]', dlg())
    if (F.from.dataset.auto) F.from.value = monthly ? p.start || today() : today()
    const sl = $('[data-k=src]', dlg()), a = !monthly && F.src?.value ? D.acct.get(F.src.value) : null; if (sl) sl.hidden = monthly
    if (l) l.textContent = monthly ? 'من يوم' : 'يوم'
    if (a) return F.from.value > today() ? say('اليوم ده لسه ماجاش', 'alek') : say(srcSay(a, F.from.value))
    if (monthly && !e) return say('الشهري بيتحسب على المشروع، ومابيتخصمش من رصيدك')
    if (!monthly || !(v > 0) || !e) return say('')
    const n = cTimes({ from: F.from.value, monthly: true }, e, e); return say(`لحد جني الأرباح: ${count(n, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')}، يعني ${fmt(v * n)}`)
  }
}
// ---------- الرئيسية: نفس كروت رئيسية البرنامج، وكل كارت بيفتح صفحته ----------
/** المشاريع اللي اخترتها في «الرصيد المتاح»: بأرباحها لو معروفة، وإلا اللي لسه فيها (pw في Wallet.kt) */
const walProjs = () => D.projs.filter(p => !(p.sold > 0) && p.inWallet)
const pVal = p => pWorth(p) ?? pInside(p)
const walSum = () => D.accts.filter(a => a.at).reduce((x, a) => x + (conv(a.has, a.cur || 'EGP') ?? 0), 0) + walProjs().reduce((x, p) => x + (conv(pVal(p), p.cur || 'EGP') ?? 0), 0)
/** خلية المشروع جوه كارت الرصيد المتاح */
const walCell = p => `<button data-a="pj" data-id="${h(p.id)}" style="--hue:var(--p${pHue(p)})" class="pjc"><span class="who">${dot(pIcon(p))}<span class="mid"><b>${h(p.name)}</b><span>مشروع</span></span></span><span class="bal"><span class="mid"><b>${pWorth(p) == null ? 'لسه فيه' : 'بالأرباح'}</b>${money(pVal(p), p.cur || 'EGP', 'lak' + ((p.cur || 'EGP') === 'EGP' ? ' bare' : ''))}</span></span></button>`
function homeView() {
  const t = today(), ppl = [...D.people.values()], sum = f => ppl.reduce((x, p) => { const b = p.bal.EGP || 0; return f(b) ? x + b : x }, 0), n = f => ppl.filter(p => f(p.bal.EGP || 0)).length
  const lak = sum(b => b > 0), alek = sum(b => b < 0), late = D.recurs.filter(r => r.active !== false && r.next < t && (r.cur || 'EGP') === 'EGP'), owe = late.reduce((x, r) => x + (r.amount || 0), 0), net = lak + alek - owe
  const known = D.accts.filter(a => a.at), pw = walProjs(); needRates([...known.map(a => a.cur || 'EGP'), ...pw.map(p => p.cur || 'EGP')])
  const mo = t.slice(0, 7), l = D.txs.filter(x => x.kind >= SPEND && x.date.startsWith(mo) && (x.cur || 'EGP') === 'EGP'), out = l.reduce((x, y) => x + part(y, SPEND), 0), inn = l.reduce((x, y) => x + part(y, INCOME), 0)
  const live = D.projs.filter(p => !(p.sold > 0)), pj = projSum(D.projs, t), items = D.items.filter(x => x.state !== 2), got = items.filter(x => x.state === 1).length
  const soon = D.recurs.filter(r => r.active !== false && day(r.next) - day(t) <= 7).slice(0, 4), follow = D.owed.filter(o => o.date <= t).slice(0, 4), [rc, rf] = fold(D.txs.slice(-8)), recent = rc.slice(-5).reverse()
  const card = (v, k, title, body, cls = '') => `<button class="card home ${cls}" data-a="view" data-v="${v}"><span class="hd">${dot(k)}<b>${title}</b></span>${body}</button>`
  return `<section class="col"><div class="bar"><h1>الرئيسية</h1></div>${houseN() ? houseBar() : ''}<div class="homes">
    ${card('people', 'book', 'ليك وعليك', `${cash(net, 'EGP', 'big ' + (net < 0 ? 'alek' : 'lak'))}<small>${late.length ? (net >= 0 ? 'ليك بره، بعد الفواتير المتأخرة' : 'عليك، مع الفواتير المتأخرة') : net >= 0 ? 'ليك بره' : 'عليك'}</small>${known.length || pw.length ? `<span class="netw ${walSum() + net < 0 ? 'alek' : 'lak'}">${ic('wallet')}<span>فلوسك كلها</span>${cash(walSum() + net)}</span>` : ''}
      <span class="ln"><span class="lak">ليك</span><span>${money(lak, 'EGP', 'lak')}<small>${n(b => b > 0) ? count(n(b => b > 0), 'شخص واحد', 'شخصين', 'أشخاص', 'شخص') : 'مفيش حد'}</small></span></span>
      <span class="ln"><span class="alek">عليك</span><span>${late.length ? `<span class="blink">${money(alek - owe, 'EGP', 'alek')}</span>` : money(alek, 'EGP', 'alek')}<small>${n(b => b < 0) ? count(n(b => b < 0), 'شخص واحد', 'شخصين', 'أشخاص', 'شخص') : 'مفيش حد'}${late.length ? '، وفواتير متأخرة ' + fmt(owe) : ''}</small></span></span>`, late.length ? 'warn' : '')}
    ${card('money', 'wallet', 'الرصيد المتاح', known.length || pw.length ? `${cash(walSum(), 'EGP', walSum() < 0 ? 'big alek' : 'big lak')}${[...known.map(a => [via(a) ? 'إنستاباي' : a.name, cash(a.has, a.cur, a.has < 0 ? 'alek' : '')]), ...pw.map(p => [p.name, money(pVal(p), p.cur || 'EGP')])].map(([k, v]) => `<span class="ln"><span>${h(k)}</span>${v}</span>`).join('')}` : '<small>ضيف مصدر واكتب فيه كام</small>')}
    ${card('money', 'bill', 'إجمالي المصاريف', `${money(out, 'EGP', 'big k2')}<small>${MONTHS[+mo.slice(5) - 1]}</small><span class="ln"><span>دخلك</span>${money(inn, 'EGP', 'k3')}</span><span class="ln"><span>${!inn ? 'الدخل لسه ماتسجلش' : inn >= out ? 'فاضل منه' : 'صرفت أكتر منه بـ'}</span>${inn ? money(Math.abs(inn - out)) : ''}</span>`)}
    ${card('projs', 'case', 'فلوس في مشاريع', live.length || D.projs.length ? `${money(pj.total, 'EGP', 'big lak')}<small>${count(live.length, 'مشروع واحد شغال', 'مشروعين شغالين', 'مشاريع شغالة', 'مشروع شغال')}</small>${live.slice(0, 3).map(p => `<span class="ln"><span>${h(p.name)}</span>${money(pVal(p), p.cur || 'EGP')}</span>`).join('')}` : '<small>مفيش مشاريع لسه</small>')}
    ${G ? '' : card('msgs', 'sms', 'رسايل الفلوس', D.pays.length ? `<b class="big">${count(D.pays.length, 'رسالة واحدة', 'رسالتين', 'رسايل', 'رسالة')}</b><small>مستنية قرارك</small>` : `<b class="big">مفيش رسايل مستنية</b><small>${D.inbox.length ? count(D.inbox.length, 'رسالة واحدة', 'رسالتين', 'رسايل', 'رسالة') + ' في السجل' : 'رسايل البنوك والمحافظ بتظهر هنا'}</small>`, D.pays.length ? 'warn' : '')}
    ${card('dates', 'date', 'الفواتير الجاية', soon.length ? soon.map(r => `<span class="ln"><span${r.next < t ? ' class="alek"' : ''}>${h(r.note)}<small>${dueAr(day(r.next) - day(t))}</small></span>${r.amount ? money(r.amount, r.cur) : '<small>بيتغير</small>'}</span>`).join('') : '<small>مفيش فواتير الأسبوع ده</small>', late.length ? 'warn' : '')}
    ${card('dates', 'chat', 'مين تتابعه النهاردة', follow.length ? follow.map(o => `<span class="ln"><span>${o.left > 0 ? 'تسترد من' : 'ترجّع لـ'} ${h(o.p.name)}<small>${dueAr(day(o.date) - day(t))}</small></span>${money(o.left, o.cur, o.left > 0 ? 'lak' : 'alek')}</span>`).join('') : '<small>مفيش حد ميعاده النهاردة</small>')}
    ${G ? '' : card('shop', 'cart', 'طلبات البيت', items.length ? `<b class="big">${count(items.length, 'طلب واحد', 'طلبين', 'طلبات', 'طلب')}</b><small>اتنفّذ ${got} منهم</small><u><s style="width:${got / items.length * 100}%"></s></u>` : '<small>مفيش طلبات</small>')}
    ${houseHome(S.house?.last) ? card('house', 'deal', 'بيتنا', houseCard()) : ''}
    ${recent.length ? `<div class="card home list wide"><span class="hd">${dot('swap')}<b>آخر الحركات</b><span class="grow"></span><button class="btn soft" data-a="view" data-v="moves">افتح الكل</button></span>${recent.map(x => [x, fullT(x)]).map(([x, n]) => `<button class="row" data-a="edit" data-id="${h(x.id)}">${txPic(x)}<span class="mid"><b class="wrap">${h(n)}</b>${whoI(whoLine(x, n))}<i>${h([dayAr(x.date), moreT(x, n) || (x.kind === MOVE ? '' : x.method), rest(x)].filter(Boolean).join('، '))}</i></span><span class="amt">${money(x.amount + (rf.get(x.id) || 0), x.cur, 'k' + x.kind)}${feeParts(x.amount, rf.get(x.id) || 0)}<i>${kind(x)}</i></span></button>`).join('')}</div>` : ''}
  </div></section>`
}
/** صفحة المشاريع: الكارت اللي فوق وتحته كل مشروع، أو صفحة المشروع لو مفتوح */
function projsView() {
  const p = S.pj && projOf(S.pj); if (p) return projPage(p)
  if (S.pj) S.pj = null
  const l = D.projs
  return `<section class="col"><div class="bar"><h1>مشاريع</h1><span class="grow"></span><button class="btn" data-a="pjnew">${ic('plus')}<span>مشروع جديد</span></button></div>
    ${l.length ? projSum(l).html + `<div class="pjs">${l.map(projRow).join('')}</div>` : `<div class="empty"><b>مفيش مشاريع لسه</b><p>فلوس تشغيل، أو بضاعة، أو دهب.</p><button class="btn" data-a="pjnew">ضيف مشروع</button></div>`}</section>`
}
/** «رصيد مشروع»: تختار المشاريع اللي تظهر في الرصيد المتاح */
function walPick() {
  const live = D.projs.filter(p => !(p.sold > 0))
  open2(`<h2>رصيد مشروع</h2><p class="why">المشروع بيظهر في الرصيد المتاح بقيمته، وبيدخل في المجموع</p><div class="card list">${live.map(p => `<button type="button" class="row" data-a="pjwt" data-id="${h(p.id)}" aria-pressed="${!!p.inWallet}">${dot(pIcon(p))}<span class="mid"><b>${h(p.name)}</b><i>${h(pInfo(p))}</i></span>${money(pVal(p), p.cur || 'EGP')}${ic(p.inWallet ? 'check' : 'plus')}</button>`).join('')}</div><div class="foot"><button class="btn soft" value="" formnovalidate>تمام</button></div>`)
}
// ---------- تعديل البرنامج من الموقع: المجموعات، وقاموس المساعد، ونصوص الشاشات. كله بيتزامن مع الهاتف ----------
/** حسابي: الاسم والصورة، والدخول بالبصمة، وكل الإعدادات اللي ليها صفحة في مكان واحد */
function mePage() {
  const n = meName(), f = mePic(), pass = passes().some(p => p.mail === S.mail), can = !!window.PublicKeyCredential, l = S.house?.last, go = (a, i, t, d, x = '') => `<button class="row" data-a="${a}"${x}>${dot(i)}<span class="mid"><b>${t}</b><i>${d}</i></span>${ic('next')}</button>`, sw = (a, i, t, d, on, off = false) => `<button class="row" role="switch" aria-checked="${on}" data-a="${a}" ${off ? 'disabled' : ''}>${dot(i)}<span class="mid"><b>${t}</b><i>${d}</i></span><span class="sw" aria-hidden="true"></span></button>`
  return `<div class="col"><div class="bar"><h1>حسابي</h1></div>
    <div class="card list"><div class="row prof">${avPick(n || S.mail, f, 'me')}<button class="mid" data-a="mename"><b>${h(n || 'ضيف اسمك')}</b><i><bdi>${h(S.mail)}</bdi></i></button>${f ? `<button class="icon dim" data-a="nopic" aria-label="شيل صورتك">${ic('bin')}</button>` : ''}<button class="icon" data-a="mename" aria-label="غيّر اسمك">${ic('pen')}</button></div></div>${l ? '<p class="why">اسمك وصورتك بيظهروا عند أهل بيتك كمان</p>' : ''}
    <h2>الدخول</h2><div class="card list">${sw('pass', 'finger', 'الدخول بالبصمة', !can ? 'المتصفح ده مابيدعمهاش' : pass ? 'شغال على الجهاز ده' : 'بصمتك أو وشك أو رمز الجهاز', pass, !can)}
      ${go('account', 'swap', 'غيّر الحساب', 'ادخل بحساب جوجل تاني')}${go('leave', 'out', 'خروج', pass ? 'الدخول بالبصمة بيفضل شغال' : 'بيقفل الدفتر على المتصفح ده')}</div>${pass ? '<p class="why">الموقع بيسألك على البصمة كل ما تفتحه من جديد. اللي معاه جهازك مفتوح وعليه حساب جوجل بتاعك يقدر يدخل بزرار جوجل، فاقفل شاشة الجهاز وإنت قايم</p>' : ''}
    <h2>الإعدادات</h2><div class="card list">${sw('theme', 'sun', 'المظهر الفاتح', 'للموقع على الجهاز ده', document.documentElement.dataset.theme === 'light')}
      ${go('fam', 'user', 'أسماء أهل البيت', [live('family').mate, ...(live('family').kids || [])].filter(Boolean).map(h).join('، ') || 'عشان المساعد يفهمهم')}
      ${EDIT.map(([v, t], i) => go('view', ['cats', 'book', 'pen'][i], t, ['ضيف وغيّر المجموعات والتصنيفات والميزانية', 'كل الكلام اللي المساعد بيفهمه', 'أي كلام مكتوب في البرنامج'][i], ` data-v="${v}"`)).join('')}
      ${l ? go('mehouse', 'deal', 'إعدادات بيتنا', 'المشتركين، واللي بيظهر عندهم، والطوارئ، والتشفير') : go('view', 'deal', 'بيتنا', 'شارك الطلبات والمصاريف مع أهلك', ' data-v="house"')}</div>
    <h2>البرنامج</h2><div class="card list"><a class="row" href="${APK}" download>${dot('get')}<span class="mid"><b>نزّل البرنامج للأندرويد</b><i>آخر نسخة، بنفس الدفتر</i></span></a><a class="row" href="privacy.html">${dot('lock')}<span class="mid"><b>الخصوصية</b><i>بياناتك فين، ومين يقدر يشوفها</i></span></a></div></div>`
}
const setName = n => { const f = live('family'); put([['family', 'key', { mate: '', kids: [], ...f, me: n }]]); if (S.house?.last) houseDo({ do: 'name', name: n }); toast('الاسم اتحفظ') }
const EDIT = [['cats', 'المجموعات'], ['dict', 'قاموس المساعد'], ['texts', 'نصوص البرنامج']]
const editBar = btn => G ? `<div class="bar"><h1>المجموعات</h1><span class="grow"></span>${btn || ''}</div>` : `<div class="bar"><h1>تعديل البرنامج</h1><span class="grow"></span>${btn || ''}</div><div class="seg tabs">${EDIT.map(([k, n]) => `<button data-a="view" data-v="${k}" aria-current="${S.view === k ? 'page' : 'false'}">${n}</button>`).join('')}</div>`
const wordsOf = id => { const r = S.rows.get(id); return r && !r.x ? r.j.w || {} : {} }, setWords = (id, w, say) => { const out = [[id, 'key', { w }]], undo = undoOf(out); put(out); toast(say, 'تراجع', () => put(undo)) }
/** نفس شروط البرنامج (Texts): الرقم والمتغيّر {} مابيتلمسوش، عشان مفيش نص يقدر يغيّر مبلغ */
const holes = s => s.split('{}').length, textBad = (a, b) => !b ? 'اكتب الكلام الجديد' : /[\d٠-٩]/.test(a + b) ? 'من غير أرقام' : holes(a) !== holes(b) ? 'سيب {} زي ما هي: دي مكان الاسم أو المبلغ' : b.length > 300 ? 'الكلام طويل' : ''
let PHRASES = null, ASSIST = null
/** قوايم الكلام (tools/phrases.py وtools/assist.py): بتتجاب مرة واحدة أول ما الصفحة تتفتح */
const lists = { texts: ['phrases.json', o => { PHRASES = Array.isArray(o) ? { 'نصوص البرنامج': o } : o }], dict: ['assist.json', o => { ASSIST = o }] }, asked = {}
const need = v => { if (asked[v]) return; asked[v] = 1; fetch(lists[v][0], { cache: 'no-cache' }).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(o => { lists[v][1](o); if (S.view === v) render() }).catch(e => { console.warn(e); asked[v] = 0; const x = S.view === v && $('#xl'); if (x) x.innerHTML = '<p class="why">الكلام ماوصلش. اتأكد من النت وافتح الصفحة تاني</p>' }) }
/** بحث وقسم فوق القايمة، وبيفضلوا ظاهرين وإنت نازل */
const lookBar = (ph, first, secs) => `<div class="look"><div class="find">${ic('search')}<input id="xq" type="search" placeholder="${ph}" aria-label="${ph}" value="${h(S.xq || '')}"></div><select id="xs" aria-label="القسم"><option value="">${first}</option><option value="*" ${S.xs === '*' ? 'selected' : ''}>اللي غيّرته أو ضفته</option>${secs.map(([k, n]) => `<option value="${h(k)}" ${S.xs === k ? 'selected' : ''}>${h(n)}</option>`).join('')}</select></div>`
const wordSet = (n, small, body, btn = '') => `<section class="card cset"><div class="hd"><span class="mid"><h2>${h(n)}</h2><small>${h(small)}</small></span>${btn}</div>${body}</section>`
const noWords = () => `<div class="empty"><b>${S.xq ? 'مفيش كلام كده' : 'لسه ماغيّرتش حاجة'}</b><p>${S.xq ? 'جرّب كلمة واحدة منه.' : 'دوس على أي كلمة عشان تغيّرها.'}</p></div>`
const phraseList = () => { if (!PHRASES) return '<p class="why">بيجيب كلام البرنامج</p>'
  const own = wordsOf('texts'), q = norm(S.xq || ''), all = Object.entries(PHRASES), known = new Set(all.flatMap(x => x[1])), more = Object.keys(own).filter(t => !known.has(t)), gap = t => h(t).replace(/\{\}/g, '<em>…</em>')
  const chip = t => `<button class="ct${own[t] != null ? ' mine' : ''}" data-a="phrase" data-t="${h(t)}"><b>${gap(own[t] ?? t)}</b>${own[t] != null ? `<small>كان: ${gap(t)}</small>` : ''}</button>`, grid = (l, c) => l.length ? `<div class="cts ${c}">${l.map(chip).join('')}</div>` : ''
  return [...(more.length ? [['نصوص قديمة غيّرتها', more]] : []), ...all].filter(([n]) => !S.xs || S.xs === '*' || S.xs === n).map(([n, l]) => [n, l.filter(t => (S.xs !== '*' || own[t] != null) && (!q || norm(t).includes(q) || own[t] && norm(own[t]).includes(q)))]).filter(x => x[1].length)
    .map(([n, l]) => wordSet(n, count(l.length, 'نص واحد', 'نصين', 'نصوص', 'نص'), grid(l.filter(t => t.length <= 26), '') + grid(l.filter(t => t.length > 26), 'wide'))).join('') || noWords() }
function phraseSheet(t) { draft = { t }; const now = wordsOf('texts')[t]; open2(`<h2>غيّر الكلام</h2><p class="why wrap">المكتوب في البرنامج: ${h(t)}</p><label class="f"><span>يبقى</span><textarea name="ptext" rows="2" maxlength="300" autofocus>${h(now ?? t)}</textarea></label>${t.includes('{}') ? '<p class="why">{} مكان الاسم أو المبلغ. سيبها زي ما هي</p>' : ''}<div class="foot"><button class="btn" value="tx-save">احفظ</button>${now != null ? '<button class="btn soft" value="tx-del" formnovalidate>رجّعه زي الأول</button>' : ''}<button class="btn soft" value="" formnovalidate>إلغاء</button></div>`) }
function phraseSave(v, F) { const { [draft.t]: _, ...rest } = wordsOf('texts'), b = F.ptext.value.trim().replace(/\s+/g, ' '); if (v === 'tx-del' || b === draft.t) return setWords('texts', rest, 'رجع زي الأول'); const bad = textBad(draft.t, b); if (bad) { toast(bad); return false } setWords('texts', { ...rest, [draft.t]: b }, 'اتغيّر، وهيوصل الهاتف مع أول نت') }

// ---------- قاموس المساعد: كل كلمة بيفهمها في قسمها (assist.json)، ومعاها اللي ضفته (صف words)، واللي اتعلّمه من تعديلاتك (صف learn)، وأسماء أهل البيت (صف family) ----------
const live = id => { const r = S.rows.get(id); return r && !r.x ? r.j : {} }, bareW = s => norm(s).split(/\s+/).map(w => w.replace(/^ال/, '')).sort().join(' ')
const saveRows = (out, say) => { const undo = undoOf(out); put(out); toast(say, 'تراجع', () => put(undo)) }
/** أقسام القاموس: [المفتاح، الاسم، سطر صغير، معنى الكلمة الجديدة فيه، الكلمات]. by: app من البرنامج، me ضفته أو غيّرته، les اتعلّمه */
function dictSets() {
  const own = wordsOf('words'), les = live('learn').c || {}, mine = new Set(Object.keys(own).map(norm)), taught = new Set(Object.keys(les).map(bareW)), free = w => !mine.has(norm(w)) && !taught.has(bareW(w)), V0 = ASSIST.verbs
  const sets = new Map(), set = (k, n, small, add) => sets.set(k, { k, n, small, add, l: [] }); V0.forEach(([t, r], i) => set('v' + i, t, '', r)); set('n', 'الأرقام بالكلام', '', '#')
  for (const [g, l] of D.groups) for (const c of l) set('c:' + c.id, c.name, g, 'c:' + c.id); for (const c of D.cats.filter(c => c.income)) set('c:' + c.id, c.name, 'الدخل', 'c:' + c.id); set('x', 'كلمة بمعنى كلمة', '', '+')
  const add = (k, w, m, by) => sets.get(k)?.l.push({ w, m, by }), root = new Map(V0.flatMap(([, , l], i) => l.map(([, r]) => [norm(r), 'v' + i]))), byName = new Map(D.cats.map(c => [norm(c.name), 'c:' + c.id])), home = m => /^\d+$/.test(m) ? 'n' : byName.get(norm(m)) || root.get(norm(m)) || 'x'
  V0.forEach(([, , l], i) => { for (const [w, r] of l) if (free(w)) add('v' + i, w, r, 'app') }); for (const [w, v] of ASSIST.nums) if (free(w)) add('n', w, String(v), 'app')
  for (const [id, l] of Object.entries(ASSIST.cats)) for (const w of l) if (free(w)) add('c:' + id, w, 'c:' + id, 'app'); for (const [w, m] of Object.entries(ASSIST.net)) if (free(w)) add(home(m), w, home(m).startsWith('c:') ? home(m) : m, 'app')
  for (const [w, m] of Object.entries(own)) add(home(m), w, home(m).startsWith('c:') ? home(m) : m, 'me'); for (const [w, id] of Object.entries(les)) add('c:' + id, w, 'c:' + id, 'les')
  return [...sets.values()]
}
const KINDS = [[SPEND, 'مصروف'], [INCOME, 'دخل'], [GAVE, 'أديت'], [TOOK, 'أخدت']], kindN = k => KINDS.find(x => x[0] === +k)?.[1] || ''
const FAM = [['me', 'اسمك'], ['mate', 'الزوجة أو الزوج'], ['kids', 'الأولاد']], famOf = () => { const f = live('family'); return { me: f.me || '', mate: f.mate || '', kids: (f.kids || []).join('، ') } }
const dictList = () => { if (!ASSIST) return '<p class="why">بيجيب كلام المساعد</p>'
  const q = norm(S.xq || ''), hit = s => !q || norm(s).includes(q), star = S.xs === '*', want = k => !S.xs || star || S.xs === k, plus = (k, n) => `<button class="icon" data-a="wadd" data-k="${h(k)}" aria-label="ضيف في ${h(n)}" title="ضيف كلام">${ic('plus')}</button>`
  const chip = (x, s) => { const sub = x.by === 'les' ? 'اتعلّمها منك' : s.k === 'n' ? fmt(x.m * 100) : s.k === 'x' || s.k[0] === 'v' && norm(x.w) !== norm(x.m) ? 'زي ' + x.m : ''; return `<button class="ct${x.by === 'app' ? '' : ' mine'}" data-a="word" data-k="${h(s.k)}" data-w="${h(x.w)}" data-b="${x.by}"><b><bdi>${h(x.w)}</bdi></b>${sub ? `<small>${h(sub)}</small>` : ''}</button>` }
  const fam = famOf(), says = Object.entries(live('learn').k || {}).filter(([p]) => hit(p)), out = []
  if (want('f') && (star ? fam.me || fam.mate || fam.kids : true) && hit('أسماء أهل البيت ' + Object.values(fam).join(' '))) out.push(wordSet('أسماء أهل البيت', 'عشان «أديت أولادي» تبقى مصروف مش سلفة', `<div class="cts">${FAM.map(([k, n]) => `<button class="ct${fam[k] ? ' mine' : ''}" data-a="fam"><b>${h(fam[k] || 'مش مكتوب')}</b><small>${n}</small></button>`).join('')}</div>`))
  for (const s of dictSets()) { if (!want(s.k)) continue; const l = s.l.filter(x => (!star || x.by !== 'app') && (hit(x.w) || !star && hit(s.n))); if (l.length || !q && !star) out.push(wordSet(s.n, [s.small, count(l.length, 'كلمة واحدة', 'كلمتين', 'كلمات', 'كلمة')].filter(Boolean).join('، '), `<div class="cts tight">${l.map(x => chip(x, s)).join('')}</div>`, plus(s.k, s.n))) }
  if (want('s') && says.length) out.push(wordSet('جمل اتعلّمها من تعديلاتك', 'الجملة دي بتتسجل كده على طول', `<div class="cts">${says.map(([p, k]) => `<button class="ct mine" data-a="saym" data-w="${h(p)}"><b>${h(p)}</b><small>${kindN(k)}</small></button>`).join('')}</div>`))
  return out.join('') || noWords() }
/** المعنى: كلمة المساعد عارفها، أو تصنيف، أو رقم، أو كلمة تكتبها */
const meanSel = cur => { const o = (v, n) => `<option value="${h(v)}" ${v === cur ? 'selected' : ''}>${h(n)}</option>`, known = new Set()
  const verbs = ASSIST.verbs.map(([t, , l]) => `<optgroup label="${h(t)}">${[...new Set(l.map(x => x[1]))].map(r => { known.add(r); return o(r, 'زي «' + r + '»') }).join('')}</optgroup>`).join(''), num = /^\d+$/.test(cur), other = cur === '+' || !num && cur !== '#' && !cur.startsWith('c:') && !known.has(cur)
  return `<label class="f"><span>معناها</span><select name="mean">${D.groups.map(([g, l]) => `<optgroup label="${h(g)}">${l.map(c => o('c:' + c.id, c.name)).join('')}</optgroup>`).join('')}<optgroup label="الدخل">${D.cats.filter(c => c.income).map(c => o('c:' + c.id, c.name)).join('')}</optgroup>${verbs}<optgroup label="غير كده"><option value="#" ${num || cur === '#' ? 'selected' : ''}>رقم</option><option value="+" ${other ? 'selected' : ''}>كلمة تانية أكتبها</option></optgroup></select></label><label class="f mnum"><span>كام؟</span><input name="mnum" inputmode="numeric" autocomplete="off" maxlength="7" value="${num ? cur : ''}"></label><label class="f mown"><span>زي كلمة إيه؟</span><input name="mown" autocomplete="off" maxlength="40" value="${other && cur !== '+' ? h(cur) : ''}"></label>` }
function wordSheet(k, w = '', by = '') {
  const s = dictSets().find(x => x.k === k); if (!s) return; const x = by ? s.l.find(x => x.w === w && x.by === by) : null; if (by && !x) return; draft = { word: w, by, m: x?.m }
  const back = by === 'me' && [...ASSIST.verbs.flatMap(v => v[2].map(y => y[0])), ...ASSIST.nums.map(y => y[0]), ...Object.values(ASSIST.cats).flat(), ...Object.keys(ASSIST.net)].some(y => norm(y) === norm(w))
  open2(`<h2>${by ? `كلمة «${h(w)}»` : 'كلام جديد في ' + h(s.n)}</h2>${by === 'app' || by === 'les' ? '' : by ? `<label class="f"><span>الكلمة</span><input name="wtext" maxlength="40" autocomplete="off" required value="${h(w)}" autofocus></label>` : '<label class="f"><span>الكلمة، ولو كذا كلمة افصل بينهم بفاصلة</span><textarea name="wtext" rows="2" required autofocus></textarea></label>'}${meanSel(x?.m ?? s.add)}<div class="foot"><button class="btn" value="dw-save">احفظ</button>${by === 'me' ? `<button class="btn soft" value="dw-del" formnovalidate>${back ? 'رجّعها زي الأول' : 'امسحها'}</button>` : by === 'les' ? '<button class="btn soft" value="dw-del" formnovalidate>انسى اللي اتعلّمه</button>' : ''}<button class="btn soft" value="" formnovalidate>إلغاء</button></div>`)
}
const sayAs = p => { const k = live('learn').k?.[p]; if (k == null) return; draft = { said: p }; open2(`<h2>${h(p)}</h2><p class="why">كلمات الجملة اللي المساعد اتعلّمها. بتتسجل على إنها:</p><div class="seg">${KINDS.map(([v, n]) => `<label><input type="radio" name="skind" value="${v}" ${v === +k ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div><div class="foot"><button class="btn" value="dw-say">احفظ</button><button class="btn soft" value="dw-nosay" formnovalidate>انسى الجملة</button><button class="btn soft" value="" formnovalidate>إلغاء</button></div>`) }
const famSheet = () => { const f = famOf(); open2(`<h2>أسماء أهل البيت</h2>${FAM.map(([k, n]) => `<label class="f"><span>${n}${k === 'kids' ? '، وبينهم فاصلة' : ''}</span><input name="${k}" maxlength="${k === 'kids' ? 200 : 40}" autocomplete="off" value="${h(f[k])}"></label>`).join('')}<div class="foot"><button class="btn" value="dw-fam">احفظ</button><button class="btn soft" value="" formnovalidate>إلغاء</button></div>`) }
/** false = فيه حاجة ناقصة والنافذة بتفضل مفتوحة */
function dictSave(v, F) {
  const L = live('learn'), c = { ...L.c }, k = { ...L.k }, lrow = () => ['learn', 'key', { ...L, c, k }], w = { ...wordsOf('words') }, no = s => { toast(s); return false }
  if (v === 'dw-fam') return saveRows([['family', 'key', { me: F.me.value.trim(), mate: F.mate.value.trim(), kids: [...new Set(F.kids.value.split(/[،,+\n]|\sو\s*(?=\p{L})/u).map(s => s.trim()).filter(Boolean))].slice(0, 12) }]], 'الأسماء اتحفظت')
  if (v === 'dw-say') { k[draft.said] = +F.skind.value; return saveRows([lrow()], 'اتحفظت') }
  if (v === 'dw-nosay') { delete k[draft.said]; return saveRows([lrow()], 'المساعد نسي الجملة') }
  const { word, by } = draft
  if (v === 'dw-del') { if (by === 'les') { delete c[word]; return saveRows([lrow()], 'المساعد نسي ' + word) } delete w[word]; return saveRows([['words', 'key', { w }]], 'اتشالت ' + word) }
  const sel = F.mean.value, cat = sel.startsWith('c:') ? D.cat.get(sel.slice(2)) : null, m = cat ? cat.name : sel === '#' ? latin(F.mnum.value).replace(/[,\s]/g, '') : sel === '+' ? F.mown.value.trim().replace(/\s+/g, ' ') : sel
  if (sel === '#' && !/^[1-9]\d{0,6}$/.test(m)) return no('اكتب الرقم')
  const all = by === 'app' || by === 'les' ? [word] : [...new Set((by ? [F.wtext.value] : F.wtext.value.split(/[،,\n]/)).map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean))]; if (!all.length) return no('اكتب الكلمة')
  if (by && m === (cat ? D.cat.get(draft.m?.slice(2))?.name : draft.m) && all[0] === word) return // ماتغيّرش حاجة
  if (by === 'les' && cat) { c[word] = cat.id; return saveRows([lrow()], `${word}: ${m}`) }
  // الكلمة نفسها من غير أرقام، عشان مفيش كلمة تقدر تبدّل مبلغ مكتوب بمبلغ تاني
  for (const a of all) if (by !== 'app' && !/^[\p{L} \u064B-\u0652]{2,40}$/u.test(a) || a.split(' ').length > 5) return no(`«${a}»: كلام بس، ومن غير أرقام`); else if (norm(a) === norm(m)) return no('المعنى هو نفس الكلمة')
  if (sel === '+' && !/^[\p{L} \u064B-\u0652]{2,40}$/u.test(m)) return no('اكتب المعنى، كلام بس')
  if (by === 'me') delete w[word]; for (const x of Object.keys(w)) if (all.some(a => norm(a) === norm(x))) delete w[x]
  for (const a of all) w[a] = m; const drop = Object.keys(c).filter(x => all.some(a => bareW(a) === bareW(x))); for (const x of drop) delete c[x] // اللي اتعلّمه بيكسب القاموس، فلازم ينساه عشان اختيارك يمشي
  saveRows([['words', 'key', { w }], ...(drop.length ? [lrow()] : [])], all.length > 1 ? `اتعلّم ${count(all.length, 'كلمة', 'كلمتين', 'كلمات', 'كلمة')}` : `اتعلّم ${all[0]}`)
}

// ---------- المجموعات والتصنيفات (Cats.kt): بتتزامن مع الهاتف زي أي حركة ----------
const catRow = ({ id, ...j }) => j, catMine = g => D.cats.filter(c => !c.income && c.group === g), CAT_ICONS = [...CATS.map(c => [c.icon, c.name]), ...Object.entries({ farm: 'زراعة', coffee: 'قهوة', mosque: 'مسجد', sport: 'رياضة', water: 'مياه', gas: 'غاز', wifi: 'نت', baby: 'بيبي', pets: 'حيوانات' })]
const catFoot = (k, old) => `<div class="foot"><button class="btn" value="${k}-save">احفظ</button>${old ? `<button class="btn soft" value="${k}-del" formnovalidate>امسح</button>` : ''}<button class="btn soft" value="" formnovalidate>إلغاء</button></div>`
function catSheet(c, g = '', income = false) {
  draft = { cat: c, income: c ? !!c.income : income }; const inc = draft.income, at = c ? c.group : g, icon = c?.icon || (inc ? 'plus' : 'tag')
  open2(`<h2>${c ? 'تعديل التصنيف' : inc ? 'نوع دخل جديد' : 'تصنيف جديد'}</h2><label class="f"><span>اسم التصنيف</span><input name="cname" maxlength="40" autocomplete="off" required value="${h(c?.name || '')}" ${c ? '' : 'autofocus'}></label>
    ${inc ? '' : `<label class="f"><span>المجموعة</span><select name="cgroup">${D.groups.map(([x]) => `<option value="${h(x)}" ${x === at ? 'selected' : ''}>${h(x)}</option>`).join('')}<option value="+">مجموعة جديدة</option></select></label><label class="f cnew"><span>اسم المجموعة الجديدة</span><input name="cnew" maxlength="40" autocomplete="off"></label>${fld('cbudget', 'ميزانية الشهر بالجنيه، اختياري', c?.budget > 0 ? fmt(c.budget).replace(/,/g, '') : '')}`}
    <label class="f"><span>أيقونته في البرنامج</span><select name="cicon">${(CAT_ICONS.some(x => x[0] === icon) ? CAT_ICONS : [[icon, 'زي ما هي'], ...CAT_ICONS]).map(([k, n]) => `<option value="${h(k)}" ${k === icon ? 'selected' : ''}>${h(n)}</option>`).join('')}</select></label>${catFoot('ct', c)}`)
}
function groupSheet(g) {
  draft = { group: g }
  open2(`<h2>${g ? 'تعديل المجموعة' : 'مجموعة جديدة'}</h2><label class="f"><span>اسم المجموعة</span><input name="gname" maxlength="40" autocomplete="off" required value="${h(g)}" ${g ? '' : 'autofocus'}></label><label class="f"><span>${g ? 'ضيف ليها تصنيفات' : 'تصنيفاتها'}، وبينهم فاصلة</span><textarea name="gmore" rows="2"></textarea></label><p class="why">لو كتبت اسم تصنيف موجود، هيتنقل للمجموعة دي بحركاته</p>${catFoot('gr', g)}`)
}
/** false = فيه حاجة ناقصة والنافذة بتفضل مفتوحة */
function catSave(v, F) {
  const done = (out, say) => { if (!out.length) return; const undo = undoOf(out); put(out); toast(say, 'تراجع', () => put(undo)) }, fresh = (name, group, x = {}) => [crypto.randomUUID(), 'cat', { name, icon: 'tag', income: false, budget: 0, sort: 99, group, ...x }]
  if (v === 'ct-del') return done([[draft.cat.id, 'cat', catRow(draft.cat), true]], 'اتمسح ' + draft.cat.name)
  if (v === 'ct-save') {
    const c = draft.cat, inc = draft.income, name = F.cname.value.trim(), typed = inc ? '' : F.cgroup.value === '+' ? F.cnew.value.trim() : F.cgroup.value, group = D.groups.find(([x]) => norm(x) === norm(typed))?.[0] ?? typed, budget = inc ? 0 : pm(F.cbudget), dup = D.cats.find(x => x.id !== c?.id && !!x.income === inc && norm(x.name) === norm(name))
    const bad = !name ? 'اكتب الاسم' : dup ? 'الاسم ده موجود قبل كده' + (dup.group ? ' في ' + dup.group : '') : !inc && !group ? 'اكتب اسم المجموعة' : budget == null ? 'الميزانية رقم مش مفهوم' : ''; if (bad) { toast(bad); return false }
    const x = { name, icon: F.cicon.value, income: inc, budget, group }; const w = wordsOf('words'), mv = c && c.name !== name && Object.values(w).some(m => norm(m) === norm(c.name)) ? [['words', 'key', { w: Object.fromEntries(Object.entries(w).map(([a, m]) => [a, norm(m) === norm(c.name) ? name : m])) }]] : []
    return done([c ? [c.id, 'cat', { ...catRow(c), ...x }] : fresh(name, group, x), ...mv], c ? 'اتحفظ ' + name : 'اتضاف ' + name)
  }
  const g = draft.group, mine = g ? catMine(g) : []
  if (v === 'gr-del') { // اللي عليه حركات أو ميزانية بيتنقل لمتفرقات، والباقي بيتمسح (dropGroup)
    const used = c => c.budget > 0 || D.txs.some(t => t.cat === c.id) || [...S.rows.values()].some(r => r.t === 'recur' && !r.x && r.j?.cat === c.id), keep = mine.filter(used)
    return done([...(g === OTHER ? [] : keep.map(c => [c.id, 'cat', { ...catRow(c), group: OTHER }])), ...mine.filter(c => !keep.includes(c)).map(c => [c.id, 'cat', catRow(c), true])], !keep.length ? 'اتمسحت مجموعة ' + g : g === OTHER ? 'اتمسح اللي مالوش حركات في ' + g : `اتمسحت مجموعة ${g}، واللي عليه حركات راح لمتفرقات`)
  }
  const name = F.gname.value.trim(), seen = new Set(), more = F.gmore.value.split(/[،,\n]/).map(s => s.trim().slice(0, 40)).filter(s => s && !seen.has(norm(s)) && seen.add(norm(s))), names = more.length ? more : g ? [] : [name], to = D.groups.find(([x]) => x !== g && norm(x) === norm(name))?.[0] ?? name
  if (!name) { toast('اكتب الاسم'); return false }
  const out = new Map(to === g ? [] : mine.map(c => [c.id, [c.id, 'cat', { ...catRow(c), group: to }]])); for (const s of names) { const c = D.cats.find(c => !c.income && norm(c.name) === norm(s)), r = c ? [c.id, 'cat', { ...catRow(c), group: to }] : fresh(s, to); out.set(r[0], r) }
  done([...out.values()], (g ? 'اتحفظت مجموعة ' : 'اتضافت مجموعة ') + to)
}

const V = {
  me: () => mePage(),
  cats() {
    const set = (g, l, inc) => { const n = l.reduce((x, c) => x + (D.uses[c.id] || 0), 0)
      return `<section class="card cset"><div class="hd"><span class="mid"><h2>${h(g)}</h2>${n ? `<small>${count(n, 'مرة واحدة', 'مرتين', 'مرات', 'مرة')} في آخر 6 شهور</small>` : ''}</span>${inc ? '' : `<button class="icon" data-a="gedit" data-g="${h(g)}" aria-label="عدّل مجموعة ${h(g)}" title="عدّل المجموعة">${ic('pen')}</button>`}<button class="icon" data-a="cadd" data-g="${h(inc ? '' : g)}" data-i="${inc ? 1 : ''}" aria-label="تصنيف جديد في ${h(g)}" title="تصنيف جديد">${ic('plus')}</button></div>
        <div class="cts">${l.map(c => `<button class="ct" data-a="cedit" data-id="${h(c.id)}"><b>${h(c.name)}</b>${c.budget > 0 ? `<small>ميزانية ${S.hide ? '••••' : fmt(c.budget)}</small>` : ''}</button>`).join('')}</div></section>` }
    return `<section class="col">${editBar(`<button class="btn" data-a="gedit" data-g="">${ic('plus')}مجموعة جديدة</button>`)}${D.groups.map(([g, l]) => set(g, l)).join('')}${set('الدخل', D.cats.filter(c => c.income), true)}</section>`
  },
  dict() {
    need('dict'); const secs = ASSIST ? [['f', 'أسماء أهل البيت'], ...dictSets().map(x => [x.k, x.n]), ['s', 'جمل اتعلّمها من تعديلاتك']] : []
    return `<section class="col">${editBar()}${lookBar('دوّر على كلمة', 'كل الأقسام', secs)}<p class="why">ده كل الكلام اللي المساعد بيفهمه. دوس على أي كلمة تغيّر معناها، أو على + تضيف في القسم. الملوّن بتاعك.</p><div id="xl">${dictList()}</div></section>`
  },
  texts() {
    need('texts')
    return `<section class="col">${editBar()}${lookBar('اكتب أي كلام شايفه في البرنامج', 'كل الشاشات', Object.keys(PHRASES || {}).map(n => [n, n]))}<p class="why">دوس على أي كلام وغيّره. بيتغيّر على هاتفك من غير تحديث للبرنامج. النقط مكان اسم أو مبلغ.</p><div id="xl">${phraseList()}</div></section>`
  },
  people() {
    const sum = f => { const o = {}; for (const p of D.people.values()) for (const [c, b] of Object.entries(p.bal)) if (f(b)) o[c] = (o[c] || 0) + b; return o }
    const lak = sum(b => b > 0), alek = sum(b => b < 0), late = D.recurs.filter(r => r.active !== false && r.next < today() && (r.cur || 'EGP') === 'EGP'), owe = late.reduce((x, r) => x + (r.amount || 0), 0), net = (lak.EGP || 0) + (alek.EGP || 0) - owe, n = f => [...D.people.values()].filter(p => f(p.bal.EGP || 0)).length
    const old = f => { const d = [...D.people.values()].filter(p => f(p.bal.EGP || 0)).map(p => p.since.EGP).filter(Boolean).sort()[0]; return d ? `<small class="age">أقدمها ${ageAr(d)}</small>` : '' }
    return `<section class="side"><div class="sum"><div class="net"><span>${late.length ? (net >= 0 ? 'ليك بره، بعد الفواتير المتأخرة' : 'عليك، مع الفواتير المتأخرة') : net >= 0 ? 'ليك بره، سلف على أشخاص بس' : 'عليك، سلف من أشخاص بس'}</span>${money(net)}</div><div><span class="lak">ليك</span>${money(lak.EGP || 0, 'EGP', 'lak')}<small>${n(b => b > 0) ? count(n(b => b > 0), 'شخص واحد', 'شخصين', 'أشخاص', 'شخص') : 'مفيش حد'}</small>${old(b => b > 0)}</div><div><span class="alek">عليك</span>${late.length ? `<span class="blink">${money((alek.EGP || 0) - owe, 'EGP', 'alek')}</span>` : money(alek.EGP || 0, 'EGP', 'alek')}<small>${n(b => b < 0) ? count(n(b => b < 0), 'شخص واحد', 'شخصين', 'أشخاص', 'شخص') : 'مفيش حد'}</small>${old(b => b < 0)}${late.length ? `<button class="late blink" data-a="view" data-v="dates">${ic('bill')}${owe ? `منها فواتير متأخرة ${fmt(owe)}` : count(late.length, 'فاتورة متأخرة', 'فاتورتين متأخرين', 'فواتير متأخرة', 'فاتورة متأخرة')}</button>` : ''}</div></div>
      <div class="find">${ic('search')}<input id="q" type="search" placeholder="دوّر باسم أو رقم أو مبلغ أو تاريخ" aria-label="بحث" value="${h(S.q)}"><button class="icon" data-a="person" aria-label="شخص جديد">${ic('plus')}</button></div><div class="people" id="list">${peopleList()}</div></section><section class="paper">${S.who && D.people.has(S.who) ? statement(D.people.get(S.who)) : `<div class="empty">${D.people.size ? '<b>اختار شخص</b><p>كشف حسابه هيظهر هنا.</p>' : S.state === 'loading' ? '<b>بيقرا الدفتر من جوجل</b>' : `<b>الدفتر فاضي على الحساب ده</b><p>لو حساباتك على الهاتف، اربط البرنامج بنفس الحساب: ${h(S.mail)}. أو ابدأ من هنا.</p><button class="btn" data-a="person">ضيف شخص</button>`}</div>`}</section>`
  },
  money() {
    const l = D.txs.filter(t => t.kind >= SPEND && t.date.startsWith(S.month)), eg = l.filter(t => (t.cur || 'EGP') === 'EGP'), out = eg.filter(t => part(t, SPEND)), tot = a => a.reduce((x, t) => x + part(t, SPEND), 0)
    const one = D.cats.map(c => [c, tot(out.filter(t => t.cat === c.id))]).concat([[{ name: 'من غير تصنيف' }, tot(out.filter(t => !D.cat.has(t.cat)))]]).filter(x => x[1]).sort((a, b) => b[1] - a[1]), [y, m] = S.month.split('-')
    const sets = Object.values(one.reduce((o, [c, v]) => { const g = o[c.group || c.name] ??= [{ name: c.group || c.name, budget: 0, sub: [] }, 0]; g[0].budget += c.budget || 0; g[0].sub.push(c.name); g[1] += v; return o }, Object.create(null))).sort((a, b) => b[1] - a[1])
    const tkey = t => !part(t, SPEND) ? null : S.by === 'group' ? (D.cat.get(t.cat) ? D.cat.get(t.cat).group || D.cat.get(t.cat).name : 'من غير تصنيف') : D.cat.has(t.cat) ? t.cat : '-', lv = S.tc == null ? l : l.filter(t => tkey(t) === S.tc)
    const cats = S.by === 'group' ? sets : one, max = cats[0]?.[1] || 1, inn = eg.reduce((x, t) => x + part(t, INCOME), 0), bills = tot(out.filter(isBill)), known = D.accts.filter(a => a.at)
    LV = lv
    // كل مصدر في صف لوحده بشكل صف إنستاباي: المصدر بأيقونته، وقصاده رصيده. الدولار والريال بيتحسبوا في المجموع بسعر النهاردة، والكاش بس بيستنى لحد ما تكتب فيه رصيد، والباقي بيظهر بـ«حدّد الرصيد»
    needRates(known.map(a => a.cur || 'EGP')); const other = [...new Set(known.map(a => a.cur || 'EGP'))].filter(c => c !== 'EGP'), miss = other.filter(c => conv(100, c) == null)
    const note = !known.length ? 'ضيف مصدر واكتب فيه كام' : miss.length ? `من غير ال${miss.map(c => CURS[c] || c).join(' وال')}، سعره لسه ماوصلش` : other.length ? other.map(c => `ال${CURS[c] || c} بـ ${fmt(conv(100, c))}`).join('، ') + '، من exchangerate-api' : ''
    const cloud = D.accts.filter(a => a.at && a.id !== 'acct-cash' && a.id !== POT)
    return `<section class="col"><div class="card wal"><div class="top"><div><div class="hp"><h1>الرصيد المتاح</h1><button class="icon" data-a="acct" aria-label="مصدر تاني" title="مصدر تاني">${ic('plus')}</button></div>${note ? `<span>${h(note)}</span>` : ''}</div>${known.length || walProjs().length ? `<div class="tot">${cash(walSum(), 'EGP', walSum() < 0 ? 'big alek' : 'big lak')}${cloud.length ? `<small>رصيد سحابي ${S.hide ? '••••' : signed(cloud.reduce((x, a) => x + (conv(a.has, a.cur || 'EGP') ?? 0), 0))}</small>` : ''}</div>` : ''}</div><div class="cells">${cardAccts().map(a => `<button data-a="acct" data-id="${h(a.id)}"><span class="who">${src(via(a) ? { id: 'acct-ipn', icon: 'swap' } : a)}<span class="mid"><b>${via(a) ? 'إنستاباي' : a.id === 'acct-cash' && a.name === 'كاش' ? 'فلوس كاش' : h(a.name)}</b>${via(a) ? `<span>من خلال ${h(a.name)}</span>` : a.id === POT && houseMates().length ? `<span>فلوس طلبت من ${h(houseMates().map(x => x[1]).join(' و'))}</span>` : ''}</span></span><span class="bal">${src({ id: '', icon: !a.at ? 'pen' : via(a) ? a.icon : 'wallet' })}<span class="mid"><b>${via(a) ? h(a.name) : a.id === 'acct-vf' ? 'رصيد المحفظة' : 'الرصيد'}</b>${!a.at ? '<span>حدّد الرصيد</span>' : cash(a.has, a.cur, (a.has < 0 ? 'alek' : 'lak') + ((a.cur || 'EGP') === 'EGP' ? ' bare' : ''))}${a.at && (a.cur || 'EGP') !== 'EGP' && conv(a.has, a.cur) != null ? `<span>≈ ${signed(conv(a.has, a.cur))}</span>` : ''}</span></span></button>`).join('')}${walProjs().map(walCell).join('')}</div><div class="tiny">${D.accts.some(idleAcct) ? `<button data-a="unhide">${ic('plus')}<span>اظهر المخفي: ${h(D.accts.filter(idleAcct).map(a => a.name).join('، '))}</span></button>` : ''}${D.projs.some(p => !(p.sold > 0)) ? `<button data-a="pjwal">${ic('case')}<span>رصيد مشروع</span></button>` : ''}</div></div>
      <div class="bar"><button class="icon" data-a="month" data-n="-1" aria-label="الشهر اللي قبله">${ic('prev')}</button><h1>${MONTHS[m - 1]} ${y}</h1><button class="icon" data-a="month" data-n="1" aria-label="الشهر اللي بعده">${ic('next')}</button><span class="grow"></span><button class="btn" data-a="add" data-k="2">${ic('plus')}مصروف</button><button class="btn soft" data-a="add" data-k="3">${ic('plus')}دخل</button><button class="btn soft" data-a="view" data-v="cats">${ic('cats')}المجموعات</button></div>
      <div class="two"><div class="card hue h2"><span>إجمالي المصاريف</span>${money(tot(out), 'EGP', 'big k2')}<small>${bills ? 'منها فواتير ' + fmt(bills) : 'مفيش فواتير'}</small></div><div class="card hue h3"><span>دخلك</span>${money(inn, 'EGP', 'big k3')}<small>${!inn ? 'لسه ماتسجلش' : inn >= tot(out) ? 'فاضل منه ' + fmt(inn - tot(out)) : 'صرفت أكتر منه بـ ' + fmt(tot(out) - inn)}</small></div></div>
      ${cats.length ? `<div class="card cats"><div class="seg">${[['cat', 'بالتصنيف'], ['group', 'بالمجموعة']].map(([k, n]) => `<label><input type="radio" name="by" value="${k}" ${k === S.by ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>${cats.map(([c, v]) => { const k = S.by === 'group' ? c.name : c.id || '-'; return `<button type="button" class="mrow" data-a="tcat" data-k="${h(k)}" aria-pressed="${S.tc === k}"><b>${h(c.name)}${c.sub?.length > 1 || (c.sub && c.sub[0] !== c.name) ? `<small>${h(c.sub.join('، '))}</small>` : ''}</b>${money(v)}<u><s style="width:${Math.max(2, v / max * 100)}%"></s></u>${c.budget ? `<small class="${v > c.budget ? 'alek' : ''}">${v > c.budget ? 'عدّى الميزانية بـ ' + fmt(v - c.budget) : 'فاضل ' + fmt(c.budget - v) + ' من ' + fmt(c.budget)}</small>` : ''}</button>` }).join('')}</div>` : ''}
      ${S.tc != null ? `<button class="btn soft mcx" data-a="tcat" data-k="${h(S.tc)}" aria-label="شيل التصفية">${ic('x')}${h(S.tc === '-' ? 'من غير تصنيف' : S.by === 'group' ? S.tc : D.cat.get(S.tc)?.name || '')}</button>` : ''}<div class="find">${ic('search')}<input id="tq" type="search" placeholder="دوّر باسم أو رقم أو مبلغ أو تاريخ" aria-label="دوّر في الحركات" value="${h(S.tq || '')}"></div><div id="tl">${txList()}</div></section>`
  },
  msgs() {
    if (!D.inbox.length) return `<section class="col"><h1>الرسايل</h1><div class="empty"><b>${S.state === 'loading' ? 'بيقرا الرسايل من جوجل' : 'لسه مفيش رسايل'}</b><p>رسايل البنوك والمحافظ اللي البرنامج بيشوفها على الهاتف بتظهر هنا لوحدها، وتصنّفها من هنا أو من هناك.</p></div></section>`
    const { lo, hi, title, next } = span(), l = counted(D.inbox).filter(p => (p.cur || 'EGP') === 'EGP' && inSpan(p, lo, hi)), sum = d => l.reduce((x, p) => x + (p.dir === d ? p.amount : 0), 0), inn = sum(1), out = sum(-1), net = inn - out
    const by = d => { const o = new Map(); for (const p of l) if (p.dir === d) { const k = label(p), x = o.get(k) || [0, 0]; x[0] += p.amount; x[1]++; o.set(k, x) } return [...o].sort((a, b) => b[1][0] - a[1][0]) }
    // الدوسة على تصنيف بتجيب رسايله تحت
    const meter = (rows, cls, d) => { const max = rows[0]?.[1][0] || 1; return rows.length ? rows.slice(0, 8).map(([k, [v, n]]) => `<button type="button" class="mrow" data-a="mcat" data-k="${h(k)}" data-d="${d}" aria-pressed="${!!S.mc && S.mc.k === k && S.mc.d === d}"><b>${h(k)}<small>${count(n, 'رسالة واحدة', 'رسالتين', 'رسايل', 'رسالة')}</small></b>${money(v)}<u><s class="${cls}" style="width:${Math.max(2, v / max * 100)}%"></s></u></button>`).join('') + (rows.length > 8 ? `<small>وكمان ${count(rows.length - 8, 'تصنيف تاني', 'تصنيفين', 'تصنيفات', 'تصنيف')}</small>` : '') : '<small>مفيش في الفترة دي</small>' }
    const accts = new Map(); for (const p of l) { const a = D.acct.get(p.acct), k = a ? shown(a) : p.src || 'من غير رصيد', x = accts.get(k) || { a, inn: 0, out: 0, n: 0 }; if (p.dir > 0) x.inn += p.amount; else x.out += p.amount; x.n++; accts.set(k, x) }
    return `<section class="col"><div class="bar"><h1>الرسايل</h1><span class="grow"></span>${D.pays.length ? `<button class="btn soft" data-a="mf" data-k="wait">${count(D.pays.length, 'رسالة مستنية', 'رسالتين مستنيين', 'رسايل مستنية', 'رسالة مستنية')}</button><button class="btn soft" data-a="mview">تخطّى الكل</button>` : ''}</div>
      <div class="card rep"><div class="seg">${[[1, 'شهر'], [3, '3 شهور'], [6, '6 شهور'], [12, 'سنة'], [-1, 'يوم'], [0, 'فترة']].map(([k, n]) => `<label><input type="radio" name="per" value="${k}" ${k === S.per ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
        ${S.per > 0 ? `<div class="bar"><button class="icon" data-a="per" data-n="-1" aria-label="الفترة اللي قبلها">${ic('prev')}</button><h2>${h(title)}</h2><button class="icon" data-a="per" data-n="1" aria-label="الفترة اللي بعدها" ${next ? '' : 'disabled'}>${ic('next')}</button></div>` : S.per < 0 ? `<div class="bar"><button class="icon" data-a="dayn" data-n="-1" aria-label="اليوم اللي قبله">${ic('prev')}</button><label class="f grow"><span class="vh">اليوم</span><input type="date" name="rday" value="${lo}" max="${today()}" aria-label="اليوم"></label><button class="icon" data-a="dayn" data-n="1" aria-label="اليوم اللي بعده" ${lo < today() ? '' : 'disabled'}>${ic('next')}</button></div>` : `<div class="pair"><label class="f"><span>من</span><input type="date" name="rfrom" value="${lo}"></label><label class="f"><span>لحد</span><input type="date" name="rto" value="${hi}"></label></div>`}
        <div class="three"><div><span>وصلك</span>${money(inn, 'EGP', 'lak')}</div><div><span>خرج منك</span>${money(out, 'EGP', 'alek')}</div><div><span>الفرق</span>${cash(net, 'EGP', net < 0 ? 'alek' : 'lak')}</div></div>
        <small>${count(l.length, 'رسالة واحدة', 'رسالتين', 'رسايل', 'رسالة')} بالجنيه، من غير التحويل بين أرصدتك${D.recFrom ? `. السجل بيبدأ من ${full(stamp(D.recFrom).slice(0, 10))}` : ''}</small>
        <div class="recs">${D.recFrom ? '<button type="button" class="btn soft" data-a="recall">رجّع السجل من أوله</button>' : ''}<button type="button" class="btn soft" data-a="recset">ضبط السجل</button></div></div>
      ${l.length ? `<div class="duo"><div class="card cats"><h2>خرج منك على إيه</h2>${meter(by(-1), '', -1)}</div><div class="card cats"><h2>وصلك منين</h2>${meter(by(1), 'in', 1)}</div></div>
      <div class="card accts"><h2>حسب الرصيد</h2>${[...accts].sort((a, b) => b[1].inn + b[1].out - a[1].inn - a[1].out).map(([k, x]) => `<div class="arow">${src(x.a ? (via(x.a) ? { id: 'acct-ipn', icon: 'swap' } : x.a) : { id: '', icon: 'sms' })}<span class="mid"><b>${h(k)}</b><i>${count(x.n, 'رسالة واحدة', 'رسالتين', 'رسايل', 'رسالة')}</i></span><span class="amt"><span>وصلك ${money(x.inn, 'EGP', 'lak bare')}</span><span>خرج ${money(x.out, 'EGP', 'alek bare')}</span></span></div>`).join('')}</div>` : ''}
      <h1>الرسايل نفسها</h1><div class="find">${ic('search')}<input id="mq" type="search" placeholder="دوّر باسم أو رقم أو مبلغ أو تاريخ" aria-label="دوّر في الرسايل" value="${h(S.mq)}"></div>
      <div class="chips" role="group" aria-label="فلتر الرسايل">${[['all', 'الكل'], ['in', 'استلام'], ['out', 'تحويل'], ['cash', 'سحب'], ['pay', 'دفع'], ['line', 'رصيد ونت'], ['wait', 'مستنية'], ['view', 'للمعاينة']].map(([k, n]) => `<button data-a="mf" data-k="${k}" aria-pressed="${S.mf === k}">${n}</button>`).join('')}</div>
      <div class="chips join" role="group" aria-label="تجميع الرسايل">${[['num', 'حسب الرقم'], ['amt', 'حسب المبلغ']].map(([k, n]) => `<button data-a="mg" data-k="${k}" aria-pressed="${S.mg === k}">${n}</button>`).join('')}</div>
      ${S.mc ? `<button class="btn soft mcx" data-a="mcat" data-k="${h(S.mc.k)}" data-d="${S.mc.d}" aria-label="شيل التصفية">${ic('x')}${h(S.mc.k)}، ${S.mc.d > 0 ? 'وصلك' : 'خرج منك'}</button>` : ''}<div class="card list cards" id="msgs">${msgList()}</div></section>`
  },
  dates() {
    const t = day(today())
    return `<section class="col"><h1>الفواتير</h1>${D.recurs.length ? `<div class="card list cards">${D.recurs.map(r => `<div class="row hue ${day(r.next) <= t ? 'hx' : 'h4'}"><button class="mid" data-a="when" data-id="${h(r.id)}" aria-label="غيّر ميعاد ${h(r.note)}"><b>${h(r.note)}</b><i class="${day(r.next) <= t ? 'alek' : ''}">${dueAr(day(r.next) - t)}، ${full(r.next)} ${ic('pen')}</i></button><span class="amt">${r.amount ? money(r.amount, r.cur) : '<i>بيتغير</i>'}</span><button class="btn" data-a="pay" data-id="${h(r.id)}">دفعتها</button></div>`).join('')}</div>` : '<div class="empty"><b>مفيش فواتير</b><p>الفواتير بتتضاف من البرنامج على الهاتف.</p></div>'}
      <h1>مواعيد السلف</h1>${D.owed.length ? `<div class="card list cards">${D.owed.map(o => `<button class="row hue ${o.left > 0 ? 'h-1' : 'hx'}" data-a="who" data-id="${h(o.p.id)}"><span class="mid"><b>${o.left > 0 ? 'تسترد من' : 'ترجّع لـ'} ${h(o.p.name)}</b><i class="${day(o.date) <= t ? 'alek' : ''}">${dueAr(day(o.date) - t)}، ${full(o.date)}</i></span><span class="amt">${money(o.left, o.cur, o.left > 0 ? 'lak' : 'alek')}</span></button>`).join('')}</div>` : '<div class="empty"><b>مفيش سلف ليها ميعاد</b></div>'}</section>`
  },
  shop() {
    const l = D.items.filter(x => x.state !== 2), done = l.filter(x => x.state === 1).length, by = {}; for (const x of l) (by[sectionOf(x.name)] ??= []).push(x)
    return `<section class="col"><div class="bar"><h1>طلبات البيت</h1>${chatBtn(SHOP)}<span class="grow"></span>${done ? `<button class="btn" data-a="bought">سجّل التمن</button><button class="btn soft" data-a="close">من غير مبلغ</button>` : ''}</div>
      ${houseBar()}<form class="find" data-f="items">${ic('cart')}<input id="item" placeholder="محتاج إيه؟" aria-label="طلب جديد" autocomplete="off"><button class="icon" aria-label="ضيف">${ic('plus')}</button></form>
      ${l.length ? `<div class="card prog hero"><b>اتنفّذ ${done} من ${l.length}</b><u><s style="width:${done / l.length * 100}%"></s></u></div><div class="shops">` + [...SECTIONS.map(s => s[0]), 'حاجات تانية'].filter(s => by[s]).map(s => { const [k, n] = SEC_LOOK[s] || ['bag', -1], ok = by[s].filter(x => x.state === 1).length; return `<div class="card list hue" style="--hue:var(${n < 0 ? '--muted' : '--p' + n})"><p class="sec">${ic(k)}<b>${s}</b><em>${ok ? ok + ' من ' + by[s].length : by[s].length}</em></p>${by[s].map(x => `<div class="row s${x.state}"><span class="mid"><b>${h(x.name)}</b>${x.by ? `<i class="ask">${mini(faceOf(x.by))}طلب ${h(x.by)}</i>` : ''}${x.state === 3 ? '<i class="alek">ما اتنفّذش، باقي للمشوار الجاي</i>' : x.state === 1 ? '<i class="lak">اتنفّذ</i>' : ''}</span>${x.qty ? `<em>${h(x.qty)}</em>` : ''}<span class="marks"><button data-a="mark" data-id="${h(x.id)}" data-s="1" aria-pressed="${x.state === 1}" aria-label="اتنفّذ: ${h(x.name)}">${ic('check')}</button><button data-a="mark" data-id="${h(x.id)}" data-s="3" aria-pressed="${x.state === 3}" aria-label="ما اتنفّذش: ${h(x.name)}">${ic('x')}</button></span><button class="icon dim" data-a="drop" data-id="${h(x.id)}" aria-label="امسح ${h(x.name)}">${ic('bin')}</button></div>`).join('')}</div>` }).join('') + '</div>' : '<div class="empty"><b>مفيش طلبات</b></div>'}</section>`
  }
}
/** كل الحركات (MovesScreen في Reports.kt): داخل وخارج، والبحث فيها كلها */
const movesView = () => { const k = S.vk || 'all'; LV = D.txs
  return `<section class="col"><div class="bar one"><button class="icon" data-a="view" data-v="home" aria-label="رجوع">${ic('back')}</button><h1>كل الحركات</h1></div><div class="find">${ic('search')}<input id="tq" type="search" placeholder="دوّر باسم أو رقم أو مبلغ أو تاريخ" aria-label="دوّر في الحركات" value="${h(S.tq || '')}"></div><div class="seg">${[['all', 'الكل'], ['in', 'داخل'], ['out', 'خارج']].map(([v, n]) => `<label><input type="radio" name="vk" value="${v}" ${v === k ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div><div id="tl">${txList()}</div></section>` }
Object.assign(V, { moves: movesView, home: homeView, projs: projsView, house: houseView })
// ---------- المشاركة (House.kt): قايمة طلبات واحدة، وطلبات فلوس بتستنى موافقة صاحب البيت. الخادم فيه المشترك بس ----------
const HOUSE = TEST ? '/hesab/house.php' : 'https://efrp.app/hesab/house.php'
function houseLoad() { let o = null; try { o = JSON.parse(local.get('house')) } catch { } S.house = o?.mail === S.mail ? { q: [], ...o, at: 0 } : null }
const houseKeep = () => { if (G) return; if (!S.house) return local.del('house'); const { mail, key, last, q, seen, paid, un, came } = S.house; local.set('house', JSON.stringify({ mail, key, last, q, seen, paid, un, came })) }
async function housePost(o) { const r = await fetch(HOUSE, { method: 'POST', body: JSON.stringify({ ...o, enc: 1 }) }); if (!r.ok) throw Object.assign(Error('house ' + r.status), { status: r.status }); return r.json() }
/**
 * تشفير المشاركة من الطرف للطرف: نفس Lock.kt بالظبط، فالهاتف والصفحة بيفتحوا كلام بعض. الكلام والمبالغ والصور والقايمة بتتقفل هنا قبل ما تطلع.
 * المفاتيح جاية من هاتفك عن طريق جوجل درايف بتاعك (صف house-key)، ومابتعدّيش على خادمنا مفتوحة
 */
const Lock = (() => {
  const EN = new TextEncoder(), DE = new TextDecoder(), SUB = crypto.subtle, MARK = /^~([0-9a-f]{8})\.([A-Za-z0-9+/=]{24,})$/, RSA = { name: 'RSA-OAEP', hash: 'SHA-256' }
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), to64 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s) }
  const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join(''), glue = (...a) => { const n = new Uint8Array(a.reduce((x, b) => x + b.length, 0)); let i = 0; for (const b of a) { n.set(b, i); i += b.length } return n }
  const sha = async b => new Uint8Array(await SUB.digest('SHA-256', b)), sum = async s => hex((await sha(typeof s === 'string' ? EN.encode(s) : s)).slice(0, 16)), iv12 = () => crypto.getRandomValues(new Uint8Array(12))
  const mac = async (k, s) => new Uint8Array(await SUB.sign('HMAC', await SUB.importKey('raw', k, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), EN.encode(s)))
  const keyOf = async raw => ({ raw, id: (await sum(raw)).slice(0, 8), aes: await SUB.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']) }), born = async (pk, n) => keyOf(await mac(un64(pk), 'house|' + n))
  const close = async (k, b, aad) => { const iv = iv12(); return glue(iv, new Uint8Array(await SUB.encrypt({ name: 'AES-GCM', iv, additionalData: EN.encode(aad) }, k.aes, b))) }
  const undo = async (k, b, at, aad) => new Uint8Array(await SUB.decrypt({ name: 'AES-GCM', iv: b.slice(at, at + 12), additionalData: EN.encode(aad) }, k.aes, b.slice(at + 12)))
  const fix = (id, o) => seal('fix:' + id, o), fixed = (id, s) => un(s, 'fix:' + id) // تعديل على حسابات المشترك ([fix] في Lock.kt)
  const seal = async (aad, o, k = r.keys.get(r.cur)) => `~${k.id}.` + to64(await close(k, EN.encode(JSON.stringify(o)), aad)), shut = s => MARK.test(s || '')
  const tag = async s => '~' + hex(await mac([...r.keys.values()][0].raw, 'item|' + s)).slice(0, 32)
  const piped = async (b, s) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer())
  /** صندوق بيتفتح بالمفتاح الخاص بس (Seal في Sos.kt) */
  const box = async (b, pub) => { const k = await keyOf(crypto.getRandomValues(new Uint8Array(32))), iv = iv12(); return to64(glue(new Uint8Array(await SUB.encrypt(RSA, await SUB.importKey('spki', un64(pub), RSA, false, ['encrypt']), k.raw)), iv, new Uint8Array(await SUB.encrypt({ name: 'AES-GCM', iv }, k.aes, await piped(b, new CompressionStream('gzip')))))) }
  const unbox = async (s, pk) => { const b = un64(s), k = await keyOf(new Uint8Array(await SUB.decrypt(RSA, await SUB.importKey('pkcs8', un64(pk), RSA, false, ['decrypt']), b.slice(0, 256)))); return piped(await SUB.decrypt({ name: 'AES-GCM', iv: b.slice(256, 268) }, k.aes, b.slice(268)), new DecompressionStream('gzip')) }

  let r = null, mail = '', at = 0, yes = false, odd = '', todo = []; const tried = new Set(), memo = new Map()
  /** الصف اتقرا من الدفتر أو نزل من جوجل. القفل مابيرجعش يتفتح، والمفاتيح بتتجمع */
  async function load() {
    if (mail !== S.mail) { r = null; mail = S.mail; at = 0; yes = false; odd = ''; todo = []; tried.clear(); memo.clear() }
    const row = S.rows.get('house-key'); if (!row || row.u === at) return; at = row.u; if (row.x || !row.j?.keys) { r = null; return }
    const j = row.j, keys = new Map(); for (const s of j.keys) { const k = await keyOf(un64(s)); keys.set(k.id, k) } if (!keys.has(j.cur)) return
    const n = { of: j.of, keys, cur: j.cur, on: !!j.on, pins: j.pins || {}, seen: j.seen || '' }; r = r?.of === n.of ? { ...n, keys: new Map([...r.keys, ...keys]), on: r.on || n.on } : n
  }
  function save(n) { r = n; put([['house-key', 'key', { of: n.of, keys: [...n.keys.values()].map(k => to64(k.raw)), cur: n.cur, on: n.on, pins: n.pins, seen: n.seen }]]); at = S.rows.get('house-key').u }

  /** بعد كل مزامنة مشاركة. true يعني فيه حاجة لسه تتبعت أو تتقري تاني */
  async function tick(l) {
    const sk = S.rows.get('sos-key'), me = sk && !sk.x && houseHome(l) ? sk.j : null; if (!me?.pk || !me.pub) return false
    await load(); const was = r, m = houseMember(l)
    if (m) {
      let x = r?.of === m.id ? r : null, fresh = false; const ring = m.ring || '', seen = await sum(ring)
      if (ring && x?.seen !== seen) {
        let o; try { o = JSON.parse(DE.decode(await unbox(ring, me.pk))) } catch (e) { console.warn('ring', e); return false }
        const keys = new Map(); for (const s of o.keys) { const k = await keyOf(un64(s)); keys.set(k.id, k) }
        // المفتاح الجديد لازم يكون جاي من حد معاه القديم: الخادم مايعرفش يعملها
        if (x && !yes && hex(keys.get(x.cur)?.raw || []) !== hex(x.keys.get(x.cur).raw)) { odd = m.name; return false }
        x = { of: m.id, keys, cur: o.cur, on: !!x?.on, pins: {}, seen }; yes = false; fresh = true
      }
      if (!x) return false
      if (!x.on && l.enc) x = { ...x, on: true }; odd = ''; if (x !== was) save(x); return fresh
    }
    let x = r?.of === 'own' ? r : null; if (!x) { const k = await born(me.pk, 0); x = { of: 'own', keys: new Map([[k.id, k]]), cur: k.id, on: false, pins: {}, seen: '' } }
    const ok = l.links.filter(p => p.ok), gone = Object.keys(x.pins).filter(i => !ok.some(p => p.id === i)); let all = true, bad = '', more = false
    if (gone.length) { x = { ...x, pins: Object.fromEntries(Object.entries(x.pins).filter(([i]) => !gone.includes(i))) }; if (x.on) { const k = await born(me.pk, x.keys.size); x = { ...x, keys: new Map([...x.keys, [k.id, k]]), cur: k.id } } } // حد خرج: الجديد بمفتاح مايعرفوش
    for (const p of ok) {
      if (!p.pub) { all = false; continue } const fp = await sum(p.pub), pin = x.pins[p.id]
      if (pin !== fp) { if (pin && !yes) { bad = p.name; all = false; continue } x = { ...x, pins: { ...x.pins, [p.id]: fp } } }
      const hh = await sum(`${fp}|${x.cur}|[${[...x.keys.keys()].join(', ')}]`); if (p.ring === hh) continue; all = false
      if (!S.house.q.some(o => o.do === 'ring' && o.h === hh)) { S.house.q.push({ do: 'ring', id: p.id, h: hh, d: await box(EN.encode(JSON.stringify({ keys: [...x.keys.values()].map(k => to64(k.raw)), cur: x.cur })), p.pub) }); more = true }
    }
    yes = false; odd = bad; if (!x.on && l.enc && all && ok.length) { x = { ...x, on: true }; more = true } if (x !== was) save(x); return more
  }

  /** الأمر زي ما بيتبعت: كلامه ومبلغه مقفولين، والمبلغ المفتوح رقم فاضي */
  async function out(q, l, all) {
    if (!r?.on) return q; const o = { ...q }, id = o.id, n = o.note || '', old = l?.reqs?.find(x => x.id === id), neu = all.find(x => x.do === 'req' && x.id === id), kind = () => ({ k: (old || neu)?.kind === 'debt' ? 'debt' : 'spend', u: (old || neu)?.cur || 'EGP' })
    if (o.do === 'req' || o.do === 'edit') { o.note = await seal('req:' + id, { a: o.amount || 0, c: o.cat || '', n, ...(o.kind ? { k: o.kind, u: o.cur || 'EGP' } : kind()) }); o.amount = 1; o.cat = '' }
    if (o.do === 'answer') { if (o.re) o.re = await seal('re:' + id, { n: o.re }); if (old?.raw) o.n = o.a == null || o.a === old.amount ? old.raw : await seal('req:' + id, { a: o.a, c: old.cat || '', n: old.note || '', ...kind() }) } // الرد على المبلغ اللي شافه هو
    if (o.do === 'msg') { o.note = await seal('msg:' + id, { a: o.amount || 0, n, s: o.src || '', k: o.kind, ...(o.th ? { th: o.th, r: o.r } : {}) }); delete o.th; delete o.r; if (o.kind !== 'note') o.amount = 1; delete o.src }
    if (o.do === 'react' && o.e) o.e = await seal('rx:' + id, { n: o.e })
    if (o.do === 'fix') { const m = l?.msgs?.find(x => x.id === id); o.note = await seal('msg:' + id, { n, k: 'note', ...(m?.th ? { th: m.th, r: m.r } : {}) }) }
    if (o.do === 'pay' && o.amount > 0) { o.x = await seal('pay:' + id, { a: o.amount }); o.amount = 1 }
    if (o.do === 'face' && o.pic) o.pic = to64(await pic(un64(o.pic), 'face'))
    return o
  }
  const item = async x => r?.on ? { ...x, k: await tag(x.k), n: await seal('item', { k: x.k, n: x.n, q: x.q || '' }), q: '' } : x
  const spend = async ({ f, w, ...o }) => r?.on && !o.x ? { ...o, n: await seal('sp:' + o.id, { a: o.a, c: o.c || '', n: o.n || '', f: f || 0, w: w || '' }), a: 1, c: '' } : o
  const pic = async (b, aad) => { if (!r?.on) return b; const k = r.keys.get(r.cur); return glue(EN.encode('HSB1' + k.id), await close(k, b, aad)) }
  const unpic = async (b, aad) => { if (b.length <= 32 || DE.decode(b.slice(0, 4)) !== 'HSB1') return b; await load(); const k = r?.keys.get(DE.decode(b.slice(4, 12))); if (!k) throw Error('locked'); return undo(k, b, 12, aad) }
  /** فاضي = المفتاح مش هنا، أو حد لعب فيه. اللي اتفتح مرة بيتفتكر، فالمزامنة مابتفتحش 600 رسالة كل مرة */
  async function un(s, aad) { const w = aad + '|' + s; if (!memo.has(w)) { const m = MARK.exec(s || ''), k = r?.keys.get(m?.[1]); if (!k) return null; try { const v = DE.decode(await undo(k, un64(m[2]), 0, aad)); if (memo.size > 4000) memo.clear(); memo.set(w, v) } catch { return null } } return JSON.parse(memo.get(w)) }

  /** رد الخادم بعد ما يتفتح. اللي مفتاحه مش هنا بيتشال ومابيتسجلش عليه حاجة، وعدده في locked. والقديم اللي لسه مفتوح هناك صاحب البيت بيقفله (mend) */
  async function open(o) {
    if (!o.links) return o; await load(); let lost = 0, n = 0; const own = r?.on && r.of === 'own'
    const each = async (k, f) => { if (!o[k]) return; const l = await Promise.all(o[k].map(x => f(x).then(v => v ? x : null, e => (console.warn(k, e), null)))); lost += l.filter(x => !x).length; o[k] = l.filter(Boolean) }
    const mend = async (t, id, was, f) => { const w = `${t}:${id}:${was}`; if (!own || n >= 60 || tried.has(w)) return; n++; tried.add(w); todo.push({ do: 'seal', t, id, was, ...await f() }) }
    await each('reqs', async x => {
      const id = x.id, { pv = '', pc = '' } = x, note = x.note || '', re = x.reply || '', prev = x.prev || 0; delete x.pv; delete x.pc
      if (shut(re)) x.reply = str((await un(re, 're:' + id))?.n)
      if (shut(pv)) { const j = await un(pv, 'req:' + id); if (!j || !okA(j.a)) return false; x.prev = j.a }
      if (shut(note)) { const j = await un(note, 'req:' + id); if (!j || !okA(j.a) || !Object.hasOwn(CURS, j.u)) return false; Object.assign(x, { raw: note, amount: j.a, cat: str(j.c), note: str(j.n), kind: str(j.k), cur: j.u }) }
      else await mend('req', id, note, async () => ({ note: await seal('req:' + id, { a: x.amount, c: x.cat || '', n: note, k: x.kind, u: x.cur }), ...(re ? { reply: shut(re) ? re : await seal('re:' + id, { n: re }) } : {}), ...(prev > 0 ? { prev: shut(pv) ? pv : await seal('req:' + id, { a: prev, c: pc, n: pv, k: x.kind, u: x.cur }) } : {}) }))
      return true
    })
    await each('msgs', async x => {
      const id = x.id, note = x.note || '', hist = x.hist || []
      if (shut(note)) { const j = await un(note, 'msg:' + id); if (!j || j.a != null && !okA(j.a)) return false; Object.assign(x, { note: str(j.n), kind: str(j.k), src: x.mine ? str(j.s) : '', ...(j.th && typeof j.th === 'string' ? { th: j.th, r: +j.r || 1 } : {}) }); if (j.a != null) x.amount = j.a }
      else await mend('msg', id, note, async () => ({ note: await seal('msg:' + id, { a: x.amount || 0, n: note, s: x.src || '', k: x.kind }), hist: await Promise.all(hist.map(e => shut(e.n) ? e.n : seal('msg:' + id, { n: e.n, k: 'note' }))) }))
      for (const e of x.rs || []) if (shut(e.e)) e.e = str((await un(e.e, 'rx:' + id))?.n)
      const l = await Promise.all(hist.map(async e => shut(e.n) ? { ...e, n: str((await un(e.n, 'msg:' + id))?.n) } : e)); x.hist = l.filter((e, i) => e.n !== (l[i + 1]?.n ?? x.note)); return true // التعديل اللي رده ضاع واتبعت تاني بيتكتب مرتين هناك
    })
    await each('pays', async x => { const s = x.x || ''; delete x.x; if (s) { const j = await un(s, 'pay:' + x.id); if (!j || !okA(j.a)) return false; x.amount = j.a } else await mend('pay', x.id, String(x.amount), async () => ({ note: await seal('pay:' + x.id, { a: x.amount }) })); return true })
    await each('spends', async x => { if (shut(x.note)) { const j = await un(x.note, 'sp:' + x.id); if (!j || !okA(j.a)) return false; Object.assign(x, { amount: j.a, cat: str(j.c), note: str(j.n), f: okA(j.f) ? j.f : 0, w: str(j.w), shut: true }) } return true })
    await each('more', async x => { if (shut(x.note)) { const j = await un(x.note, `${x.t}:${x.id}`); if (!j || !okA(j.a) || j.u != null && !Object.hasOwn(CURS, j.u)) return false; Object.assign(x, { amount: j.a, cat: str(j.c), note: str(j.n), ...(j.u ? { cur: j.u } : {}) }) } return true })
    await each('items', async x => { if (shut(x.n)) { const j = await un(x.n, 'item'); if (!j || typeof j.k !== 'string' || typeof j.n !== 'string') return false; Object.assign(x, { k: j.k, n: j.n, q: str(j.q) }) } else await mend('item', x.id, x.k, async () => ({ note: await seal('item', { k: x.k, n: x.n, q: x.q || '' }), k: await tag(x.k) })); return true })
    if (o.items) { const best = new Map(); for (const x of o.items) if (!(best.get(x.k)?.u >= x.u)) best.set(x.k, x); o.items = [...best.values()] }
    // الخادم مابيشوفش اللي جوه المقفول، فالمراجعة هنا: مبلغ سالب أو خيالي أو كلام مش نص بيترفض صفه
    const tidy = (k, f) => { if (Array.isArray(o[k])) { const n = o[k].length; o[k] = o[k].filter(x => x && typeof x === 'object' && f(x)); lost += n - o[k].length } }
    tidy('reqs', x => okA(x.amount) && (x.note = str(x.note), x.reply = str(x.reply), x.cat = str(x.cat), true)); tidy('msgs', x => (x.amount == null || okA(x.amount)) && (x.note = str(x.note), true))
    tidy('pays', x => okA(x.amount)); tidy('spends', x => okA(x.amount) && (x.note = str(x.note), x.cat = str(x.cat), true)); tidy('more', x => okA(x.amount) && (x.note = str(x.note), x.cat = str(x.cat), true)); tidy('items', x => typeof x.k === 'string' && typeof x.n === 'string')
    if (lost) { o.locked = lost; o.sig = '' } return o
  }
  /** رمز الأمان: لو طالع نفسه عند الاتنين يبقى مفيش حد في النص */
  const code = async () => { await load(); if (!r?.on) return null; const d = await sha(glue(EN.encode('code|'), r.keys.get(r.cur).raw)), v = new DataView(d.buffer); return Array.from({ length: 6 }, (_, i) => String(v.getUint32(i * 4) % 100000).padStart(5, '0')) }
  return { fix, fixed, load, tick, out, item, spend, pic, unpic, open, code, unbox, un64, to64, get on() { return !!r?.on && mail === S.mail }, get odd() { return odd }, get left() { return todo.length > 0 }, take: () => todo.splice(0, 60), back: l => todo.push(...l), accept() { yes = true; odd = ''; houseRun(true) } }
})()
/** الطلبات على الجهاز بشكل الخادم. الممسوح زي المشتري: خرج من القايمة */
const houseLoc = () => [...S.rows].filter(([, r]) => r.t === 'item' && r.j?.name).map(([id, r]) => ({ id, k: norm(r.j.name).slice(0, 80), n: r.j.name, q: r.j.qty || '', s: r.x ? 2 : r.j.state || 0, u: r.u, j: r.j }))
/**
 * الجهاز [loc] مع الخادم [srv] (houseMerge في House.kt): الاسم هو المفتاح والأحدث بيكسب. [since] أول المشاركة: اللي اتشترى قبلها مايقفلش طلب حد تاني.
 * push يترفع، وwrite يتكتب هنا: [id, الصف القديم أو null, صف الخادم]
 */
function houseMerge(loc, srv, since) {
  const L = new Map(), V = new Map(srv.map(v => [v.k, v])), ids = new Map(loc.map(l => [l.id, l])), push = [], write = [], sent = new Set(), send = l => { push.push({ k: l.k, id: l.id, n: l.n, q: l.q, s: l.s, u: l.u }); sent.add(l.k) }
  for (const l of loc) { const o = L.get(l.k); if (!o || ((o.s === 2) !== (l.s === 2) ? l.s !== 2 : l.u > o.u)) L.set(l.k, l) }
  const same = (l, v) => l.s === v.s && (l.s === 2 || l.q === v.q)
  for (const l of L.values()) { const v = V.get(l.k); if (!v ? l.s !== 2 : !same(l, v) && l.u > v.u && (l.s !== 2 || l.u > since)) send(l) }
  for (const v of srv) {
    if (sent.has(v.k)) continue
    const l = L.get(v.k); if (l) { if (!same(l, v)) write.push([l.id, l, v]); continue }
    if (v.s === 2) continue
    const r = ids.get(v.id), rv = r && V.get(r.k)
    if (r && r.s !== 2 && !rv && r.u > v.u) send({ ...v, s: 2, u: r.u })          // اسمه اتغيّر هنا: القديم يتقفل عند الكل
    else if (r && rv?.s === 2) write.push([r.id, r, v])                            // اسمه اتغيّر عند التاني
    else write.push([r ? 'sh-' + v.id.slice(0, 60) : v.id, null, v])
  }
  return { push, write }
}
const houseHome = l => l?.links?.find(x => x.ok), houseMember = l => l?.links?.find(x => x.ok && !x.owner), houseSince = l => Math.min(...(l?.links || []).filter(x => x.ok).map(x => x.at))
let hBusy = false, hAgain = false
/** المشاركة شغالة على الهاتف أو في متصفح تاني: علامتها بتيجي مع البيانات، فبتفتح هنا لوحدها. ولو اتقفلت هناك بتتقفل هنا */
const houseFlag = on => { const r = S.rows.get('house'); if (on ? r?.x !== 0 : r?.x === 0) put([['house', 'key', { on: 1 }, on ? 0 : 1]]) }
function houseAuto() {
  const f = S.rows.get('house'); if (!f || !S.ready || !S.mail) return
  if (!S.house && !f.x) { S.house = { mail: S.mail, key: null, last: null, q: [], at: 0 }; houseKeep(); render() }
  else if (S.house && f.x && S.house.last && !houseHome(S.house.last) && !S.house.q.length) { S.house = null; houseKeep(); render() }
}
const houseFg = () => +!document.hidden, houseDiff = H => houseHome(H.last) && !H.last.locked ? houseMerge(houseLoc(), H.last.items, houseSince(H.last)) : { push: [], write: [] }
/** المحادثة مفتوحة قدامه = رسايلها اتقرت */
const houseSeen = () => { const H = S.house; if (!H || S.view !== 'house' || document.hidden || !S.ho || S.hb) return false; const l = houseFresh().filter(m => houseInside(S.ho, m)); for (const m of l) H.q.push({ do: 'got', id: m.id }); const k = houseLiked().filter(m => houseInside(S.ho, m)); for (const m of k) H.q.push({ do: 'saw', id: m.id }); return l.length + k.length > 0 }
/** صور من قبل التشفير: صاحب البيت بيقفلها على الخادم، تلاتة كل لفة */
const hMended = new Set(), houseBare = l => Lock.on ? (l?.bare0 || []).map(x => x.id).filter(i => !hMended.has(i)) : []
const houseMend = async H => { for (const id of houseBare(H.last).slice(0, 3)) { hMended.add(id); try { const b = await Lock.unpic(Lock.un64((await housePost({ op: 'pic-get', key: H.key, id })).data), 'pic:' + id); await housePost({ op: 'pic-put', key: H.key, id, re: 1, data: Lock.to64(await Lock.pic(b, 'pic:' + id)) }) } catch (e) { console.warn(e) } } }
async function houseRun(now) {
  houseAuto(); const H = S.house; if (!H || !S.ready || !S.mail) return
  if (hBusy) { hAgain ||= !!now; return }
  houseSeen(); if (!now && !H.q.length && !Lock.left && !houseDiff(H).push.length && !houseShared(H).length && Date.now() - H.at < (hLive ? 60000 : 8000)) return
  hBusy = true; let more = false, mend = []
  try {
    if (!H.key) H.key = (await housePost({ op: 'login', google: S.tok })).key
    await Lock.load(); await houseMend(H); mend = Lock.take()
    const q = [...H.q], out = houseDiff(H).push, spends = houseShared(H)
    const r = await Lock.open(await housePost({ op: 'sync', key: H.key, fg: houseFg(), do: [...await Promise.all(q.map(o => Lock.out(o, H.last, q))), ...mend], items: await Promise.all(out.map(Lock.item)), spends: await Promise.all(spends.map(Lock.spend)), sig: H.last?.sig || '', ...(sosAct ? { ago: Date.now() - sosAct } : {}) })); mend = []
    for (const v of spends) if (!v.x) hTold.set(v.id, JSON.stringify(v))
    if (S.house !== H) return
    more = await houseTook(H, r, q, out, spends.length)
  } catch (e) {
    console.warn(e); Lock.back(mend); if (S.house === H) { H.at = Date.now(); if (e.status === 401) { const old = H.key; H.key = null; houseKeep(); more = !!old } else if (!H.down) { H.down = true; if (S.view === 'house' && !dlg()?.open) render() } }
  } finally { hBusy = false }
  if (more || hAgain) { hAgain = false; houseRun(true) }
}
/** رد الخادم بقى هو الحال دلوقتي، والجديد فيه بيتسجل ويتقال. true يعني فيه حاجة لسه تتبعت (took في House.kt) */
async function houseTook(H, r, q = [], out = [], sent = 0) {
  const was = H.last, had = new Set(out.map(x => x.k + x.u)); H.q = H.q.filter(x => !q.includes(x)); r.spends ??= was?.spends || []; H.last = r; H.at = Date.now(); H.down = false
  const { push, write } = houseDiff(H); let more = push.some(x => !had.has(x.k + x.u)) // اللي الخادم رفضه مايتبعتش في لفة
  for (const m of r.msgs || []) if (hCuts.has(m.id) && m.mine && m.state !== 3 && !houseQ('back', m.id)) { H.q.push({ do: 'back', id: m.id }); more = true } // اتلغت بعد ما وصلت: تتشال من عنده
  houseKeep(); houseNews(was, r); if (houseCash(H, r, was) || sent >= 200 || q.some(o => o.do === 'show')) more = true
  if (await Lock.tick(r) || Lock.left || houseBare(r).length) more = true
  if (Lock.on && r.nude && r.face && !hMended.has('face')) { hMended.add('face'); try { H.q.push({ do: 'face', pic: (await housePost({ op: 'face-get', key: H.key, id: '' })).data }); more = true } catch (e) { console.warn(e) } }
  if (S.house !== H) return false
  // المعرّف جاي من التاني: مابيكتبش فوق حساب ولا مفتاح ولا حركة ليها نفس المعرّف
  const free = i => { const o = S.rows.get(i); return !o || o.t === 'item' }
  if (write.length) put(write.map(([id, l, v]) => { if (!free(id)) id = 'sh-' + id.slice(0, 60); return free(id) ? [id, 'item', { times: 0, added: today(), ...(l?.j || {}), name: str(v.n), state: [0, 1, 2, 3].includes(v.s) ? v.s : 0, qty: v.s === 2 ? '' : str(v.q), by: v.mine ? '' : str(v.by) }] : null }).filter(Boolean))
  else { const look = l => JSON.stringify([l?.face, l?.links, l?.reqs, l?.name, l?.msgs, l?.pays, l?.show, l?.spends, l?.sos, l?.gave, l?.locked, l?.view, l?.views?.map(v => v.link + v.state), l?.more, l?.eyes, l?.invites, l?.size]); if (look(was) !== look(r) && !dlg()?.open) render() }
  const e = r.err?.[0]; if (e) toast({ mail: 'اكتب إيميل صح، غير إيميلك', joined: 'إنت مشترك في بيت قبل كده. اخرج منه الأول', owner: 'فيه حد مشترك معاك في بيتك. شيله الأول', gone: 'المشاركة دي اتقفلت', nor: 'العملية دي اتمسحت', req: 'الطلب مش مفهوم', many: 'عندك طلبات كتير مستنية' }[e] || 'الطلب ماتمّش')
  return more
}
/** سايب طلب مفتوح مع الخادم: بيرد بالجديد نفسه أول ما يحصل، فالرسالة والموافقة بيوصلوا في لحظتهم (listen في House.kt) */
let hLive = false, hRest = 0
async function houseListen() {
  const H = S.house, v = H?.last?.v; if (hLive || hBusy || !v || !H.key || H.mail !== S.mail || !S.ready || document.hidden || Date.now() < hRest || !houseHome(H.last)) return
  hLive = true; let o = null
  try { o = await housePost({ op: 'wait', key: H.key, v, full: 1, sig: H.last.sig || '', max: 50, fg: houseFg() }); if (o.busy) hRest = Date.now() + 15000 } catch (e) { console.warn(e); hRest = Date.now() + 10000 } finally { hLive = false }
  if (S.house !== H || !o || o.v === H.last.v) return
  if (o.links && !hBusy && H.last.v === v) {
    hBusy = true; let more = false; try { more = await houseTook(H, await Lock.open(o)) } catch (e) { console.warn(e); more = true } finally { hBusy = false }
    if (houseSeen() || more || hAgain) { hAgain = false; houseRun(true) } else houseListen()
  } else { await houseRun(true); if (o.v !== H.last?.v) hRest = Date.now() + 2000 }
}
setInterval(houseListen, 300)
/** اللي مشترك معايا: على النت دلوقتي، وآخر مرة فتح (seenAr في House.kt). بتتسأل بس والصفحة قدامه */
const houseHere = id => { const w = S.here?.get(id), now = Date.now(); if (!w) return ''; if (w.on && w.at && now - w.at < 75e3) return 'متصل الآن'; const t = w.at ? stamp(w.at) : ''; return [w.on ? 'متصل' : '', t ? `آخر ظهور ${t.slice(0, 10) === today() ? '' : dayAr(t.slice(0, 10)) + ' '}${timeAr(t.slice(11))}` : ''].filter(Boolean).join('، ') }
const hereShow = () => { for (const e of $$('[data-here]')) { e.textContent = houseHere(e.dataset.here); e.classList.toggle('live', !!S.here?.get(e.dataset.here)?.on) } }
async function housePeek() { const H = S.house; if (S.view !== 'house' || document.hidden || !H?.key || !houseHome(H.last) || S.hg) return; try { const o = await housePost({ op: 'who', key: H.key }); S.here = new Map(o.who.map(w => [w.id, { on: w.on, at: w.ago < 0 ? 0 : Date.now() - w.ago }])) } catch { S.here = new Map([...(S.here || [])].map(([k, w]) => [k, { ...w, on: false }])) } hereShow() }
setInterval(housePeek, 15000)
/** اللي جه من التاني وإنت فاتح الصفحة */
function houseNews(was, r) {
  if (!was) return
  const iv = (r.invites || []).find(v => !v.mine && !(was.invites || []).some(o => o.id === v.id)), my = (was.invites || []).filter(v => v.mine && !v.no), no = my.find(v => r.invites?.some(x => x.id === v.id && x.no)), joined = r.links.find(l => l.ok && my.some(v => v.mail === l.mail) && !was.links.some(o => o.ok && o.id === l.id))
  if (iv) return toast(`دعوة من ${iv.name}`, 'شوفها', () => A.view({ v: 'house' })); if (joined) return toast(`${joined.name} وافق على الدعوة`); if (no) return toast('الدعوة اترفضت')
  if (!houseHome(was)) return
  const mm = houseMember(r), wm = houseMember(was), eye = houseShows().length && was.eyes?.length ? (r.eyes || []).filter(n => !was.eyes.includes(n)) : []
  if (mm && wm?.id === mm.id && (wm.part || '') !== (mm.part || '')) return toast(`دورك في البيت بقى: ${partOf(mm.part)[1]}`); if (eye.length) return toast(`${eye.join('، ')} بقى يشوف مصاريفك في «بيتنا»`)
  const old = new Map(was.items.map(x => [x.k, x.s])), add = r.items.filter(x => !x.mine && x.s === 0 && !(old.get(x.k) < 2)), ask = houseWait().filter(x => !was.reqs.some(o => o.id === x.id && o.amount === x.amount && o.note === x.note)), notes = houseFresh().filter(x => !(was.msgs || []).some(o => o.id === x.id)), here = m => S.view === 'house' && S.ho && !S.hb && houseInside(S.ho, m), ans = r.reqs.filter(x => x.mine && x.state && was.reqs.some(o => o.id === x.id && o.state !== x.state)), back = x => { const o = was.reqs.find(o => o.id === x.id); return x.state === 1 && o.prev > 0 && (o.amount !== x.amount || o.note !== x.note || o.cat !== x.cat) }
  const pay = houseGot().find(x => !(was.msgs || []).some(o => o.id === x.id)), rx = houseMsgs().find(m => { const e = m.mine && m.rs.find(r => r.new)?.e, o = e && (was.msgs || []).find(o => o.id === m.id); return o && !(o.rs || []).some(r => !r.mine && r.e === e) })
  if (notes.length || rx) ding()
  const yes = r.views?.find(v => v.state === 1 && was.views && !was.views.some(o => o.link === v.link && o.state === 1))
  if (yes) { const n = r.links.find(x => x.id === yes.link)?.name || ''; toast(`وصلت موافقة ${n}`, 'افتح الحسابات', () => gIn(yes.link)) }
  else if (r.gave?.some(g => g.open && !(was.gave || []).some(o => o.link === g.link && o.open))) toast('طوارئ: نسخة وصلتك', 'افتحها', () => A.view({ v: 'house', t: 1 }))
  else if (pay) toast(`${pay.name} بعتلك الراتب: ${fmt(pay.amount)}`, 'افتحه', () => A.view({ v: 'house', t: 1 }))
  else if (ask.length) toast(`${ask[0].prev > 0 ? 'تعديل طلب' : ask[0].kind === 'debt' ? 'طلب فلوس' : 'مصروف بيت'} من ${ask[0].name}: ${fmt(ask[0].amount)}`, 'افتحه', () => A.view({ v: 'house', t: 1 }))
  else if (ans.length) toast(back(ans[0]) ? `${ans[0].name} رفض التعديل، وفضل ${fmt(ans[0].amount)}` : ans[0].state === 1 && ans[0].kind !== 'debt' ? (houseAsked(ans[0]) ? `${ans[0].name} وافق، واتضاف على «${potName()}»: ${fmt(ans[0].amount)}` : `اتضاف مصروف البيت على ${ans[0].name}: ${fmt(ans[0].amount)}`) : `${ans[0].name} ${ans[0].state === 1 ? 'وافق على' : 'رفض'} طلبك ${fmt(ans[0].amount)}`)
  else if (notes.length) { const m = notes.find(m => !here(m)); if (m) toast(`${m.name}${m.re ? `، في «${houseOpName(m.re)}»` : ''}: ${houseSays(m)}`, 'افتحها', () => A.hop({ id: houseChatOf(m) })) }
  else if (rx && !here(rx)) toast(houseLikes(rx), 'افتحها', () => A.hop({ id: houseChatOf(rx) }))
  else if (add.length) toast(`طلبات من ${add[0].by}: ${add.map(x => x.n).join('، ')}`)
}
function houseDo(o) { if (!S.house) return; S.house.q.push(o); houseKeep(); render(); houseRun(true) }
/** طلبات فلوس مستنية قرارك: اللي اتوافق أو اترفض هنا ولسه ماوصلش الخادم مش منها */
const houseWait = () => { const H = S.house, l = H?.last; if (!l || !houseHome(l)) return []
  const said = new Map(H.q.filter(o => o.do === 'answer').map(o => [o.id, o.state])); return l.reqs.filter(r => !r.mine && (said.get(r.id) ?? r.state) === 0 && (r.prev > 0 || !(S.rows.get('req-' + r.id)?.x === 0))) }
/** الطلبات زي ما هي دلوقتي: من غير الممسوح، وبالتعديل اللي لسه ماوصلش الخادم */
const houseReqs = () => { const H = S.house; return (H?.last?.reqs || []).filter(r => !H.q.some(o => o.do === 'undo' && o.id === r.id)).map(r => { const e = H.q.findLast(o => o.do === 'edit' && o.id === r.id); return e ? { ...r, amount: e.amount, cat: e.cat, note: e.note, state: 0, reply: '', prev: r.state === 1 ? r.amount : r.prev } : r }) }
/** ينفع أرد عليه: مستني، أو اترد عليه قبل كده وبيتفتح تاني */
const houseCan = id => houseWait().find(r => r.id === id) || houseReqs().find(r => r.id === id && !r.mine && !r.prev && houseSaid(r) !== 0)
const houseReply = r => S.house.q.findLast(o => o.do === 'answer' && o.id === r.id)?.re ?? (r.reply || '')
const houseShows = () => S.house.q.findLast(o => o.do === 'show')?.cats ?? S.house.last?.show ?? []
/** آخر نسخة اتبعتت من كل مصروف: جهاز على نسخة قديمة بيبعت الملاحظة بأرقامها، فبنكتفي بمرة عشان الاتنين مايفضلوش يبدّلوا على بعض */
const hTold = new Map()
/** الفرق بين مصاريفي اللي مختارها تظهر واللي على الخادم (shared في House.kt) */
function houseShared(H) {
  const l = H.last, out = []; if (!houseHome(l) || l.locked || !l.show?.length || H.q.some(o => o.do === 'show')) return out
  const [y, m] = today().split('-').map(Number), from = new Date(Date.UTC(y, m - 3, 1)).toISOString().slice(0, 10), all = l.show.includes('*'), cut = (s, n) => [...(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()].slice(0, n).join('')
  const mine = new Map(D.txs.filter(t => t.kind === SPEND && t.date >= from && (all || l.show.includes(t.cat)) && t.cat !== 'cat-cashfee' && t.cat !== 'cat-xferfee' && !t.proj && !/^(req|sent)-/.test(t.id) && part(t, SPEND) > 0).map(t => [t.id, t])), there = new Map((l.spends || []).filter(x => x.mine).map(x => [x.id, x])), tolls = new Map(D.txs.filter(t => t.cat === 'cat-xferfee' && t.id.endsWith('-f')).map(t => [t.id.slice(0, -2), t])) // رسوم التحويل بتتحسب على الحاجة اللي اتدفع تمنها
  for (const t of mine.values()) { const l = tolls.get(t.id), f = l && (l.cur || 'EGP') === (t.cur || 'EGP') ? part(l, SPEND) : 0, a = part(t, SPEND) + f, c = cut(D.cat.get(t.cat)?.name, 60), n = cut(nameFor(detail(t)), 120), w = cut(whoLine(t), 60), cur = t.cur || 'EGP', pot = t.method === potName(), o = there.get(t.id); if (!o || Lock.on && !o.shut || !!o.h !== pot || o.amount !== a || o.cat !== c || o.note !== n || o.day !== t.date || o.cur !== cur || o.shut && ((o.f || 0) !== f || (o.w || '') !== w)) { const v = { id: t.id, f, h: +pot, a, cur, c, n, w, d: t.date }; if (!o || Lock.on && !o.shut || hTold.get(t.id) !== JSON.stringify(v)) out.push(v) } if (out.length >= 200) return out }
  for (const o of there.values()) if (!mine.has(o.id) && o.day >= from && S.rows.has(o.id)) out.push({ id: o.id, x: 1 }) // مش هنا خالص = لسه مانزلتش من جوجل
  return out
}
// المحادثات (conv وinside وtalk وboxes في House.kt): chat-<رابط> مراسلة عادية، وshop-<رابط> طلبات البيت، ورقم العملية نفسها. والراتب اللي عليه الدور رابطه ورسالته محادثة واحدة، وبعد «وصل» كل شهر لوحده
const CHAT = 'chat-', SHOP = 'shop-', HSAY = 1000, houseBoss = () => houseHome(S.house?.last) && !houseMember(S.house.last)
const houseConv = id => { const p = id && housePays().find(p => p.id === id || p.msg === id); return p ? [p.id, p.msg] : [id] }
const houseInside = (op, m) => op.startsWith(CHAT) ? !m.re && m.kind === 'note' && (!m.lk || m.lk === op.slice(5)) : !!m.re && houseConv(op).includes(m.re)
const houseChatOf = m => m.re || CHAT + (m.lk || houseMates()[0]?.[0] || '')
/** العملية دي مع مين: [رقم الرابط، اسمه] */
const houseWith = op => { const M = houseMates(), l = S.house?.last, id = /^(chat|shop)-/.test(op) ? op.slice(5) : op.startsWith('sal-') ? op.slice(4, -8) : op, x = [l?.reqs, l?.msgs, l?.spends].map(a => a?.find(x => x.id === op)).find(Boolean); return M.find(m => m[0] === id) || M.find(m => m[1] === x?.name) || M[0] || ['', ''] }
const hCuts = new Set(), hHits = (o, m) => o.id ? o.id === m.id : m.at <= o.t && (m.arc || 0) === (o.on ? 0 : o.g || 0) && (o.chat ? houseInside(CHAT + o.chat, m) : o.re === m.re)
const houseKept = m => S.house.q.reduce((x, o) => o.do === 'arc' && hHits(o, x) ? { ...x, arc: o.on ? o.g || 1 : 0 } : x, m), houseGone = m => hCuts.has(m.id) || m.kind === 'note' && S.house.q.some(o => o.do === 'del' && hHits(o, houseKept(m)))
/** الرسايل زي ما هي دلوقتي: بالتعديل والأرشفة والمسح اللي لسه ماوصلوش الخادم */
const houseMsgs = () => { const H = S.house; return (H?.last?.msgs || []).filter(m => !houseGone(m)).map(m => { const e = H.q.findLast(o => o.do === 'fix' && o.id === m.id), x = H.q.findLast(o => o.do === 'react' && o.id === m.id); m = { ...m, rs: [...(m.rs || []).filter(r => r.e && !(x && r.mine)), ...(x?.e ? [{ e: x.e, mine: true, at: x.t }] : [])] }; return houseKept(e ? { ...m, note: e.note, state: -1, hist: [...(m.hist || []), { n: m.note, at: e.t }] } : m) }) }
/** رسايل جتلك ولسه ماقريتهاش */
const houseFresh = () => { const H = S.house; return houseHome(H?.last) ? (H.last.msgs || []).filter(m => !m.mine && m.kind === 'note' && !m.state && !houseQ('got', m.id) && !houseGone(m) && !houseKept(m).arc) : [] }
/** رسايل المحادثة بترتيبها، ومعاهم اللي لسه ماتبعتش والصور اللي بتترفع. [box] محادثة قديمة مؤرشفة */
const houseTalk = (id, box = 0) => { const H = S.house, l = houseMsgs().filter(m => m.kind === 'note' && m.state !== 3 && (m.arc || 0) === box && houseInside(id, m)).sort((a, b) => a.at - b.at); if (box) return l
  const mine = o => houseInside(id, { re: o.re, lk: o.to, kind: 'note' }) && !l.some(m => m.id === o.id), row = o => ({ id: o.id, kind: 'note', note: o.note, pic: !!o.pic, at: o.t, mine: true, state: -1, q: o.q || '', th: o.th, r: o.r })
  return [...l, ...[...(H?.q || []).filter(o => o.do === 'msg' && o.kind === 'note' && mine(o)).map(row), ...[...S.ups.values()].filter(mine).map(u => ({ ...row(u), pic: true, up: u }))].sort((a, b) => a.at - b.at)] }
/** كلام الرسالة في التنبيه: الصورة بتتقال */ const houseSays = m => m.pic ? 'صورة' + (m.note ? '، ' + m.note : '') : m.note
/** المحادثات القديمة، والأحدث الأول: [رقمها، أيامها] */
const houseBoxes = op => { const g = new Map(), d = m => stamp(m.at).slice(0, 10); for (const m of houseMsgs()) if (m.arc && m.kind === 'note' && houseInside(op, m)) (g.get(m.arc) || g.set(m.arc, []).get(m.arc)).push(m); return [...g].map(([k, l]) => { l.sort((a, b) => a.at - b.at); const a = d(l[0]), b = d(l.at(-1)); return [k, k === 1 ? 'رسايل متفرقة' : a === b ? dayAr(a) : `${dayAr(a)} لـ ${dayAr(b)}`, k === 1 ? 0 : l.at(-1).at, l.length] }).sort((a, b) => b[2] - a[2]) }
/** شهور الراتب، والجديد الأول. فاضي لو مش راتب أو مفيش غير شهر واحد */
const houseMonths = op => { const p = housePays().find(p => p.id === op || op.startsWith(`sal-${p.id}-`)), link = p?.id || (op.startsWith('sal-') ? op.slice(4, -8) : ''); if (!link) return []
  const name = k => MONTHS[+k.slice(5) - 1] + (k.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + k.slice(0, 4)), l = [...(p ? [[p.id, name(p.next)]] : []), ...(S.house.last.msgs || []).filter(m => m.kind === 'salary' && m.state === 1 && m.id.startsWith(`sal-${link}-`)).sort((a, b) => a.id < b.id ? 1 : -1).map(m => [m.id, name(m.id.slice(-7))])]; return l.length > 1 ? l : [] }
/** أمر على محادثة كاملة لحد آخر رسالة شافها هنا، فاللي يوصل بعدها مايضيعش */
const houseWhole = (op, what, on, g, t) => { for (const o of op.startsWith(CHAT) ? [{ chat: op.slice(5) }] : houseConv(op).map(re => ({ re }))) S.house.q.push({ do: what, ...o, t, on, g }); houseKeep(); render(); houseRun(true) }
const houseEnd = (op, box) => Math.max(0, ...houseTalk(op, box).filter(m => m.state >= 0).map(m => m.at))
function houseShelve(op, till) { const t = till || houseEnd(op, 0), g = Date.now(); if (!t) return; houseWhole(op, 'arc', 1, g, t); toast(till ? 'الرسايل اتأرشفت' : 'بدأت محادثة جديدة، والقديمة في الأرشيف', 'تراجع', () => houseWhole(op, 'arc', 0, g, t)) }
/** صور المحادثة: بتتجاب مرة وتفضل طول ما الصفحة مفتوحة. {u, r} وصلت، {x, p, n} بتنزل، {off} وقفتها أو ماوصلتش وبتستنى دوسة.
 *  ponytail: بتتجاب تاني مع كل فتحة للموقع. لو الاستهلاك ضايق: تتخزن مقفولة في المتصفح */ const hPics = new Map()
const kbAr = n => `${fmt(Math.max(1, Math.round(n / 1024)) * 100)} ك.ب`, picSays = e => e?.off ? 'حمّلها' + (e.n ? '، ' + kbAr(e.n) : '') : e?.p > 0 ? `${Math.round(e.p * 100)}%${e.n ? ' من ' + kbAr(e.n) : ''}` : 'بتتحمّل', B64 = /^[A-Za-z0-9+/=]{100,3000}$/
/** الصورة في فقاعتها: لمحة ضبابية بمقاسها وعليها عدّاد التنزيل، وبعد ما توصل دوسة بتكبّرها */
const wPic = m => { const e = hPics.get(m.id), r = Math.min(2.4, Math.max(.5, +(e?.r || m.r) || 1.4)), u = m.up?.u || e?.u
  return u ? `<button type="button" class="pic" data-pic="${h(m.id)}" data-a="hbig" data-id="${h(m.id)}" style="--r:${r}" aria-label="كبّر الصورة"><img src="${h(u)}" alt=""></button>`
    : `<div class="pic soon" data-pic="${h(m.id)}" style="--r:${r}">${B64.test(m.th || '') ? `<img class="th" src="${JPG}${m.th}" alt="">` : ''}<span class="up ${e?.off ? 'off' : ''}" style="--p:${e?.p || 0}"><button type="button" data-a="${e?.off ? 'hpgo' : 'hpstop'}" data-id="${h(m.id)}" aria-label="${e?.off ? 'حمّل الصورة' : 'وقّف التحميل'}">${ic(e?.off ? 'get' : 'x')}</button><em>${picSays(e)}</em></span></div>` }
const picShow = id => { const o = $(`.pic[data-pic="${id}"]`), m = houseMsgs().find(m => m.id === id); if (o && m) o.outerHTML = wPic(m) }
function picGet(id) {
  const e = { p: 0 }, x = e.x = new XMLHttpRequest(), off = () => { if (hPics.get(id) !== e) return; hPics.set(id, { off: 1, n: e.n }); picShow(id) }; hPics.set(id, e); picShow(id)
  x.open('POST', HOUSE); x.responseType = 'arraybuffer'; x.timeout = 12e4; x.onerror = x.ontimeout = x.onabort = off
  x.onprogress = v => { if (!v.total) return; e.n = v.total; e.p = v.loaded / v.total; const o = $(`.pic[data-pic="${id}"] .up`); if (o) { o.style.setProperty('--p', e.p); o.lastElementChild.textContent = picSays(e) } }
  x.onload = async () => { try { if (x.status !== 200) throw Error('pic ' + x.status); const b = new Blob([await Lock.unpic(new Uint8Array(x.response), 'pic:' + id)], { type: 'image/jpeg' }), i = await createImageBitmap(b); hPics.set(id, { u: URL.createObjectURL(b), r: i.width / i.height }); i.close(); picShow(id) } catch (err) { console.warn(err); off() } }
  x.send(JSON.stringify({ op: 'pic-get', key: S.house.key, id, raw: 1, enc: 1 }))
}
/** لمحة الصورة: كام بكسل بتروح جوه الرسالة المقفولة، فبتبان ضبابية لحد ما الصورة تنزل */
async function tiny(f) { const i = await createImageBitmap(f), k = 24 / Math.max(i.width, i.height), v = Object.assign(document.createElement('canvas'), { width: Math.max(1, i.width * k | 0), height: Math.max(1, i.height * k | 0) }); v.getContext('2d').drawImage(i, 0, 0, v.width, v.height); return { th: v.toDataURL('image/jpeg', .5).slice(JPG.length), r: Math.round(i.width / i.height * 100) / 100 } }
/** الصورة بتكبر من مكانها في نفس الصفحة. العجلة أو دوستين أو صباعين بيقرّبوا، والسحب لتحت أو Esc أو السهم بيقفل */
function picBig(src, who, at, from) {
  const d = document.createElement('dialog'); d.className = 'vw'; d.setAttribute('aria-label', 'الصورة')
  d.innerHTML = `<div class="vwb"><button type="button" class="icon" aria-label="رجوع">${ic('back')}</button><span class="ttl"><b>${h(who)}</b><small>${h(at)}</small></span><a class="icon" href="${h(src)}" download="صورة.jpg" aria-label="نزّل الصورة" title="نزّل الصورة">${ic('get')}</a></div><div class="vws"><img src="${h(src)}" alt="الصورة" draggable="false"></div>`
  document.body.append(d); d.showModal(); const box = d.lastElementChild, img = box.firstChild, P = new Map(); let z = 1, x = 0, y = 0, moved = 0, gap = 0
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, set = () => { img.style.transform = `translate(${x}px, ${y}px) scale(${z})`; d.style.setProperty('--dim', z === 1 ? Math.max(.35, 1 - Math.abs(y) / 500) : 1) }
  const start = () => { const a = from?.isConnected && from.getBoundingClientRect(), b = img.getBoundingClientRect(); return calm || !a?.width || !b.width ? { opacity: 0 } : { transform: `translate(${a.x + a.width / 2 - b.x - b.width / 2}px, ${a.y + a.height / 2 - b.y - b.height / 2}px) scale(${a.width / b.width})`, opacity: .4 } }
  const shut = () => { if (d.dataset.bye) return; d.dataset.bye = 1; from = document.contains(from) ? from : null; d.classList.add('bye'); img.animate([{}, calm ? { opacity: 0 } : { opacity: 0, transform: `${img.style.transform} scale(.85)` }], { duration: 150, fill: 'forwards' }).finished.finally(() => { d.close(); d.remove() }) }
  const zoom = (k, cx, cy) => { const b = box.getBoundingClientRect(), n = Math.min(6, Math.max(1, k)), ox = cx - b.x - b.width / 2, oy = cy - b.y - b.height / 2; x = ox - (ox - x) * n / z; y = oy - (oy - y) * n / z; z = n; if (z === 1) x = y = 0; const mx = Math.max(0, (img.offsetWidth * z - b.width) / 2), my = Math.max(0, (img.offsetHeight * z - b.height) / 2); x = Math.min(mx, Math.max(-mx, x)); y = Math.min(my, Math.max(-my, y)); set() }
  img.decode().catch(() => { }).then(() => img.animate([start(), {}], { duration: 200, easing: 'cubic-bezier(.2, .8, .3, 1)' })); set()
  d.addEventListener('cancel', e => { e.preventDefault(); shut() }); d.querySelector('button').onclick = shut
  box.addEventListener('wheel', e => { e.preventDefault(); zoom(z * Math.exp(-e.deltaY / 400), e.clientX, e.clientY) }, { passive: false }); box.addEventListener('dblclick', e => zoom(z > 1 ? 1 : 2.5, e.clientX, e.clientY))
  box.addEventListener('pointerdown', e => { if (e.button) return; P.set(e.pointerId, e); if (P.size === 1) moved = 0; gap = 0; box.setPointerCapture(e.pointerId) })
  box.addEventListener('pointermove', e => { const o = P.get(e.pointerId); if (!o) return; P.set(e.pointerId, e)
    if (P.size === 2) { const [a, b] = [...P.values()], g = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (gap) zoom(z * g / gap, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2); gap = g; moved = 99; return }
    const dx = e.clientX - o.clientX, dy = e.clientY - o.clientY; moved += Math.abs(dx) + Math.abs(dy); if (z > 1) { x += dx; y += dy; zoom(z, 0, 0) } else { y += dy; set() } })
  const up = e => { if (!P.delete(e.pointerId)) return; gap = 0; if (z > 1 || P.size) return; if (Math.abs(y) > 90) return shut(); if (moved < 6 && e.type === 'pointerup' && e.target === box && !img.contains(document.elementFromPoint(e.clientX, e.clientY))) { const b = img.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) return shut() } y = 0; set() }
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up)
}
/** بتنزل لما تبان بس، فالمحادثة الطويلة مابتجيبش كل صورها */ const picEye = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting && !hPics.has(e.target.dataset.pic)) picGet(e.target.dataset.pic) })
function housePics() {
  picEye.disconnect(); for (const e of $$('.pic.soon')) if (!hPics.has(e.dataset.pic)) picEye.observe(e)
}
/** الصور اللي بتترفع دلوقتي: قد إيه اترفع، والإكس بيلغيها (upload في House.kt) */
S.ups = new Map()
const upSays = u => u.p > 0 ? `اترفع ${Math.round(u.p * 100)}%` : u.wait ? 'مستنية النت' : 'بتتبعت'
const upShow = u => { const e = $(`[data-up="${u.id}"]`); if (e) { e.style.setProperty('--p', u.p || 0); e.lastElementChild.textContent = upSays(u) } }
async function houseUp(u) {
  const H = S.house, live = () => S.ups.get(u.id) === u && S.house === H, again = () => { if (!live()) return; u.p = 0; u.wait = true; upShow(u); setTimeout(() => live() && houseUp(u), 5000) }
  try { await Lock.load(); u.data ??= Lock.to64(await Lock.pic(new Uint8Array(await u.f.arrayBuffer()), 'pic:' + u.id)) } catch (e) { console.warn(e); S.ups.delete(u.id); render(); return toast('الصورة ماتفتحتش') }
  if (!live()) return; const x = u.x = new XMLHttpRequest(); x.open('POST', HOUSE); x.timeout = 12e4; u.wait = false
  x.upload.onprogress = e => { u.p = e.total ? e.loaded / e.total * .95 : 0; upShow(u) }; x.onerror = x.ontimeout = again
  x.onload = () => { if (!live()) return
    if (x.status === 409 || x.status === 413) { S.ups.delete(u.id); render(); return toast('الصورة مااتبعتتش. المشاركة اتقفلت أو الصور كترت') } if (x.status !== 200) { if (x.status === 401) houseRun(true); return again() }
    hPics.set(u.id, { u: u.u, r: u.r }); S.ups.delete(u.id); const { id, to, note, re, q, t, th, r } = u; houseDo({ do: 'msg', id, to, kind: 'note', note, re, q, t, pic: 1, th, r }) }
  x.send(JSON.stringify({ op: 'pic-put', key: H.key, id: u.id, data: u.data, enc: 1 }))
}
function houseCancel(id) { const u = S.ups.get(id); hCuts.add(id); S.ups.delete(id); u?.x?.abort(); S.house.q = S.house.q.filter(o => !(['msg', 'fix'].includes(o.do) && o.id === id)); houseKeep(); render(); toast('الإرسال اتلغى') }
function houseSay(op, note) {
  const p = S.hp, m = { id: crypto.randomUUID(), to: houseWith(op)[0], note: note.slice(0, HSAY), re: op.startsWith(CHAT) ? '' : op, q: S.hq || '', t: Date.now() }
  S.hp = null; S.hd = ''; S.hq = ''; S.hend = true
  if (p) { const u = { ...m, f: p.f, u: p.u, th: p.th, r: p.r, p: 0 }; S.ups.set(m.id, u); render(); houseUp(u) } else houseDo({ do: 'msg', kind: 'note', ...m }); $('#hs')?.focus()
}
const payName = p => p.mine ? 'راتب ' + p.name : 'راتبك من ' + p.name
const houseOpName = id => { if (id.startsWith(SHOP)) return 'طلبات البيت'; const l = S.house?.last, p = housePays().find(p => p.id === id); if (p || l?.links?.some(x => x.id === id)) return p ? payName(p) : 'الراتب'; const r = houseReqs().find(r => r.id === id), m = l?.msgs?.find(m => m.id === id), x = l?.spends?.find(x => x.id === id); return r ? houseTitle(r) : m ? nameFor(m.note) || 'كاش' : x ? spendTitle(x) : 'عملية' }
/** إيموجي على الرسالة، ونفسه تاني بيشيله (React في House.kt) */
const houseReact = (id, e) => { const m = houseMsgs().find(m => m.id === id); if (m) houseDo({ do: 'react', id, e: m.rs.some(r => r.mine && r.e === e) ? '' : e, t: Date.now() }) }
const QUICK = '👍 ❤️ 😂 😮 😢 🙏'.split(' '), EMOJI = '😀 😁 😅 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😜 🤪 🤗 🤭 🤔 🤨 😐 🙄 😏 😴 😌 😔 😕 😭 😱 😨 😡 😤 🤯 😳 🥺 😎 🤩 🥳 😷 🤒 🤕 🤮 👏 👌 ✌️ 🤞 🤝 💪 👋 🙌 🤲 👎 👊 ☝️ 🧡 💛 💚 💙 💜 🤍 💔 💕 💯 🔥 ⭐ 🌹 🎉 🎁 🎂 ✅ ❌ ❓ ❗ ⏰ 💰 💵 🛒 🏠 🚗 📞 ☕ 🍽️ 🍞 🍎 🥛 💊'.split(' ') // نفس القايمة في Chat.kt
/** رسايلي اللي اتحط عليها إيموجي ولسه ماشفتهوش */
const houseLiked = () => { const H = S.house; return houseHome(H?.last) ? (H.last.msgs || []).filter(m => m.mine && m.kind === 'note' && m.rs?.some(r => r.new) && !houseQ('saw', m.id) && !houseGone(m) && !houseKept(m).arc) : [] }
const houseLikes = m => { const s = houseSays(m); return `${m.rs.find(r => !r.mine)?.e || ''} من ${m.name} على رسالتك: ${s.length > 40 ? s.slice(0, 38) + '…' : s}` }
const houseTalks = id => { const n = houseTalk(id).length, f = houseFresh().filter(m => houseInside(id, m)).length; return n ? `<i class="${f ? 'alek' : ''}">${f ? count(f, 'رسالة جديدة', 'رسالتين جداد', 'رسايل جديدة', 'رسالة جديدة') : count(n, 'رسالة واحدة', 'رسالتين', 'رسايل', 'رسالة')}</i>` : '' }
// الراتب (Pay في House.kt): مابيتحسبش عند حد غير لما اللي وصله يدوس «وصل»
const houseQ = (d, id) => S.house.q.some(o => o.do === d && o.id === id), payDue = (nx, d) => { const [y, m] = nx.split('-').map(Number); return `${nx}-${p2(Math.min(d, new Date(Date.UTC(y, m, 0)).getUTCDate()))}` }
const payNext = (d, now, least = '') => { let k = now.slice(0, 7); if (payDue(k, d) < now) { const [y, m] = k.split('-').map(Number); k = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7) } return k > least ? k : least }
const housePays = () => houseHome(S.house?.last) ? (S.house.last.pays || []).map(p => ({ ...p, msg: `sal-${p.id}-${p.next}`, due: payDue(p.next, p.day) })) : []
const payWay = p => !houseQ('back', p.msg) && (houseQ('msg', p.msg) || (S.house.last.msgs || []).some(m => m.id === p.msg && !m.state))
const houseGot = () => houseHome(S.house?.last) ? (S.house.last.msgs || []).filter(m => m.kind === 'salary' && !m.mine && !m.state && !houseQ('paid', m.id)) : []
const houseOwe = () => housePays().filter(p => p.mine && !payWay(p) && p.due <= today())
/** حاجات مستنية قرار مني، والرسايل الجديدة. رسايل طلبات البيت بتتعد على أيقونتها هي */
const houseTodo = () => houseWait().length + houseGot().length + houseOwe().length, houseNew = shop => [...houseFresh(), ...houseLiked()].filter(m => m.re.startsWith(SHOP) === shop).length, houseN = () => houseTodo() + houseNew(false)
/** نفس الفلوس متسجلة من رسالتها: مابتتكتبش تاني */
const payKnown = (a, method, d, kinds) => !!method && D.txs.some(t => kinds.includes(t.kind) && t.amount === a && t.sms && t.method === method && Math.abs(day(t.date) - day(d)) <= 1)
const payTxRow = (id, kind, cat, m, method, at, note) => [id, 'tx', { kind, person: null, cat, amount: m.amount, cur: m.cur, date: at.slice(0, 10), time: at.slice(11), note, method, to: '', pair: null, photo: false, due: null }]
/** «مصاريف بيتنا» (POT في House.kt): الكاش اللي اتبعتلك وطلباتك اللي اتوافق عليها. من أول HOUSE_FROM بس، فالقديم مابيتغيّرش */
const POT = 'acct-house', HOUSE_FROM = TEST ? 0 : 1_798_262_500_000, potName = () => D.acct.get(POT)?.name || 'مصاريف بيتنا'
const housePotted = m => m.kind === 'cash' && m.at >= HOUSE_FROM && m.cur === 'EGP' && !m.note.startsWith('مرتب شهر'), houseAsked = r => r.kind !== 'debt' && r.cur === 'EGP' && r.at >= HOUSE_FROM
const housePot = () => D.acct.get(POT)?.at ? [] : [[POT, 'acct', { ...(S.rows.get(POT)?.j || { name: 'مصاريف بيتنا', icon: 'house', cur: 'EGP', msg: false, wait: 0, src: '', sort: 0 }), bal: 0, at: stamp(HOUSE_FROM) }]], houseCat0 = () => D.cat.has('cat-housecash') ? [] : [['cat-housecash', 'cat', { name: 'كاش من البيت', icon: 'cash', income: true, budget: 0, sort: 92 }]]
/** الحركة دي فلوس من مين في البيت */
const houseSender = id => { const l = S.house?.last, k = /^(?:cash|ask|req)-(.+)/.exec(id)?.[1], ok = (l?.links || []).filter(x => x.ok); return k && ok.length ? l.msgs?.find(m => m.id === k)?.name || l.reqs.find(r => r.id === k)?.name || (ok.length === 1 ? ok[0].name : '') : '' }
const txPic = t => mini(faceOf(D.people.get(t.person)?.name || houseSender(t.id)), 'md')
/** الكاش اللي اتبعتلك بيتسجل دخل على «مصاريف بيتنا» على طول، والمرتب على الكاش، واللي رجع في كلامه بيتشال، واللي الخادم مااستلمهوش منك بيرجع لرصيدك (cashIn في House.kt) */
function houseCash(H, r, was) {
  const out = [], say = [], came = [], due = x => x.state === 1 ? x.amount : x.prev || 0
  // طلبي اللي اتوافق عليه بيتضاف على «مصاريف بيتنا»، ولما أشتري بسجّل المصروف منها. اترفض بعدها بيتشال، واللي مسحته بإيدي مابيرجعش (asked في House.kt)
  for (const x of r.reqs || []) { if (!x.mine || !houseAsked(x)) continue; const id = 'ask-' + x.id, v = due(x), old = S.rows.get(id), on = old && !old.x, o = was?.reqs?.find(o => o.id === x.id)
    if (!v) { if (on) { out.push([id, 'tx', old.j, true]); (H.un ||= []).push(id) } }
    else if (on) { if (old.j.amount !== v && !(o && due(o) === v)) out.push([id, 'tx', { ...old.j, amount: v }]) }
    else if (!old || H.un?.includes(id)) { H.un = (H.un || []).filter(i => i !== id); came.push(id); out.push(...housePot(), ...houseCat0(), [id, 'tx', { kind: INCOME, person: null, cat: 'cat-housecash', amount: v, cur: x.cur, date: today(), time: hms(), note: [x.note, 'طلبته من ' + x.name].filter(Boolean).join('، '), method: potName(), to: '', pair: null, photo: false, due: null }]) } }
  for (const m of r.msgs || []) { if (m.mine || m.kind !== 'cash') continue; const wage = m.note.startsWith('مرتب شهر'), id = 'cash-' + m.id, old = S.rows.get(id)
    if (m.state === 3) { if (old && !old.x) { out.push([id, 'tx', old.j, true]); say.push(`${m.name} رجّع الكاش اللي بعته: ${fmt(m.amount)}`) } }
    else if (!m.state && !H.q.some(o => o.do === 'got' && o.id === m.id)) {
      if (!old) { const pot = housePotted(m); let a = pot ? null : D.acct.get('acct-cash'); if ((a?.cur || 'EGP') !== m.cur) a = null
        out.push(...houseCat0(), ...(pot ? housePot() : []))
        if (a && !a.at) { const { id: _, ...d } = ACCTS[0]; out.push([a.id, 'acct', { ...(S.rows.get(a.id)?.j || d), bal: 0, at: stamp(Date.now() - 60000) }]) }
        out.push([id, 'tx', { kind: INCOME, person: null, cat: wage && D.cat.get('cat-salary')?.income ? 'cat-salary' : 'cat-housecash', amount: m.amount, cur: m.cur, date: today(), time: hms(), note: wage ? `${m.note} من ${m.name}` : ['كاش من ' + m.name, m.note].filter(Boolean).join('، '), method: pot ? potName() : a?.name || '', to: '', pair: null, photo: false, due: null }]); came.push(id) }
      H.q.push({ do: 'got', id: m.id }) } }
  // الراتب اللي بعته واتأكد: بيتخصم من الرصيد اللي اخترته بيوم ما بعته. ponytail: رسالته لو مستنية بتتربط من الهاتف
  for (const m of r.msgs || []) if (m.kind === 'salary' && m.mine && m.state === 1 && m.at > Date.now() - 60 * 864e5 && !S.rows.has('sent-' + m.id) && !(H.paid ||= []).includes(m.id)) {
    H.paid.push(m.id); const at = stamp(m.at); if (payKnown(m.amount, m.src, at.slice(0, 10), [SPEND, GAVE])) { say.push(`${m.name} قال الراتب وصل، ومتسجل عندك من رسالته`); continue }
    if (!D.cat.has('cat-housepay')) out.push(['cat-housepay', 'cat', { name: 'رواتب البيت', icon: 'cash', income: false, budget: 0, sort: 93 }]); out.push(payTxRow('sent-' + m.id, SPEND, 'cat-housepay', m, m.src, at, `${m.note} لـ ${m.name}`)); say.push(`الراتب وصل لـ ${m.name}` + (m.src ? '، واتخصم من ' + m.src : '')) }
  for (const b of r.bad || []) { const o = S.rows.get('sent-' + b); if (o && !o.x) { out.push(['sent-' + b, 'tx', o.j, true]); say.push('الكاش ماتبعتش، ورجع لرصيدك') } }
  if (came.length) H.came = [...(H.came || []), ...came].slice(-10); if (out.length) put(out); if (say.length) toast(say.at(-1)); houseKeep(); return H.q.length > 0
}
const hasGood = (text, word) => { const w = norm(word).replace(/^ال/, ''), r = w.length > 3 ? w.replace(/ه$/, '') : w; return norm(text).split(/[\s،,؛+():.]+/).some(x => [x, /^و.{3}/.test(x) ? x.slice(1) : null, x.replace(/^[وبل]?(?:ال|لل)/, '')].some(y => y != null && (y === w || r.length > 2 && y.startsWith(r)))) }
/** اسم الحركة: التصنيف وبعده التفاصيل، والكلام مابيتكررش (catNote في Words.kt، ونفس جدول التجربة tools/names.json) */
const TINY = ['من', 'في', 'علي', 'عن', 'مع', 'الي', 'ل', 'ب', 'و'], AKIN = { __proto__: null, ميه: 'مياه', لبس: 'ملابس' }, VAGUE = ['اخري', 'دخل اخر'], WAW = ['ورق', 'ورقه', 'ورد', 'ورده', 'ورود', 'وقود', 'وجبه', 'وجبات', 'وصله', 'وصلات', 'ونش', 'ورنيش', 'ورشه', 'وابور', 'ولاعه', 'وسائد', 'وساده', 'واقي', 'وافل', 'ويفر', 'واتر']
const stemOf = w => { w = w.replace(/^ال/, ''); if (w.length > 4) w = w.replace(/ات$/, ''); if (w.length > 3) w = w.replace(/ه$/, ''); return w.replace(/[اوءئؤ]/g, '') }
const sameRoot = (a, b) => { const x = stemOf(a), y = stemOf(b), z = x.replace(/ي/g, ''); return x.length > 2 && x === y || z.length > 2 && z === y.replace(/ي/g, '') }
const catNote = (cat, note) => {
  if (!note?.trim()) return cat || ''; if (!cat?.trim() || VAGUE.includes(norm(cat))) return note
  const bare = w => w.length > 4 ? w.replace(/^(?:ال|لل)/, '') : w, big = w => w.length > 1 && /\p{L}/u.test(w) && !TINY.includes(w)
  const raw = note.trim().split(/\s+/), said = raw.map(w => bare(norm(w).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))), c = norm(cat).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  // «أكل وشرب»: كلمتين لنفس الحاجة، وأي واحدة فيهم في التفاصيل أدق من الاتنين
  const either = c.slice(1).some(w => w.length > 2 && w[0] === 'و' && !WAW.includes(w) && !said.includes(w)), k = c.map(bare)
  if (!either) for (let n = Math.min(k.length, said.length); n; n--) if (k.slice(-n).every((w, i) => w === said[i]) && said.slice(0, n).some(big)) return [cat.trim(), ...raw.slice(n)].join(' ')
  const key = [...c, ...c.slice(1).filter(w => w[0] === 'و').map(w => w.slice(1))].filter(big), own = said.filter(big).map(w => AKIN[w] || w)
  const hit = own.filter(w => key.some(k => w === bare(k) || k.length > 2 && hasGood(w, k) || sameRoot(k, w) || w[0] === 'و' && sameRoot(k, w.slice(1)))).length
  // رقم مكتوب في التفاصيل («راتب 12») مابيضيعش حتى لو باقي الكلام هو التصنيف
  return !hit ? `${cat} ${note}` : !either && hit === own.length && !said.some(w => /\p{Nd}/u.test(w)) ? cat : note
}
const houseTitle = r => r.kind === 'debt' ? nameFor(r.note) || 'سلفة' : catNote(D.cat.get(r.cat)?.name, nameFor(r.note)) || 'مصروف للبيت'
/** مصروف في «بيتنا»: اللي مني من حركتي نفسها، واللي منهم ممكن يكون من نسخة قديمة رقمه جوه تفاصيله (Spend في House.kt) */
const spendOwn = x => x.mine ? D.txm.get(x.id) : null, spendNum = x => PHONE.exec(latin(x.note || ''))?.[1] || '', spendNote = x => nameFor(spendOwn(x) ? detail(spendOwn(x)) : bareNote(x.note, spendNum(x), [nameOf(spendNum(x))])), spendTitle = x => catNote(x.cat, spendNote(x)) || 'مصروف'
const spendWho = x => { const o = spendOwn(x), t = spendTitle(x), w = o ? whoLine(o, t) : nameFor(x.w || '') || nameOf(spendNum(x)) || ''; return !w || !/\p{L}/u.test(w) || saysName(t, w) ? '' : w }
const houseBar = () => { const l = S.house?.last, m = houseMember(l), n = houseWait().length, f = houseFresh()[0], k = !f && houseLiked()[0], g = houseGot()[0], o = houseOwe()[0]
  return `<button class="card row hs" data-a="view" data-v="house" data-t="${n ? 1 : 0}">${dot('deal')}<span class="mid"><b>${houseHome(l) ? 'مشتركة مع ' + h(l.links.filter(x => x.ok).map(x => x.name).join('، ')) : 'شارك القايمة مع أهل بيتك'}</b>${n ? `<i class="alek">${count(n, 'طلب فلوس مستني', 'طلبين فلوس مستنيين', 'طلبات فلوس مستنية', 'طلب فلوس مستني')} موافقتك</i>` : ''}${f ? `<i class="alek">رسالة من ${h(f.name)}: ${h(houseSays(f))}</i>` : ''}${k ? `<i class="alek">${h(houseLikes(k))}</i>` : ''}${g ? `<i class="alek">${h(g.name)} بعتلك الراتب. وصل؟</i>` : ''}${o ? `<i class="alek">ميعاد راتب ${h(o.name)} جه</i>` : ''}${n || f ? '' : m ? '<i>واطلب مصروف للبيت من هنا</i>' : ''}</span>${ic('next')}</button>` }
const houseSaid = r => { const o = S.house.q.findLast(o => o.do === 'answer' && o.id === r.id); return o ? o.state : !r.mine && !r.prev && S.rows.get('req-' + r.id)?.x === 0 ? 1 : r.state }
// أدوار المشتركين، نفس PARTS في House.kt والخادم. صاحب البيت بس اللي بيحددها
const PARTS = [['all', 'شريك', 'بيشوف مصاريف البيت كلها، منك ومن الباقيين'], ['', 'فرد', 'بيشوف مصاريفه، واللي إنت مظهّره من مصاريفك'], ['list', 'طلبات بس', 'القايمة وطلباته ومحادثته معاك. مابيشوفش مصاريف حد']], partOf = k => PARTS.find(p => p[0] === (k || '')) || PARTS[1]
const partMine = (k, name) => k === 'all' ? 'بتشوف مصاريف البيت كلها' : k === 'list' ? 'القايمة وطلباتك ومحادثتك' : 'بتشوف مصاريفك ومصاريف ' + name
const partPick = at => `<div class="card list parts" role="radiogroup" aria-label="الدور">${PARTS.map(([k, n, t]) => `<label class="row"><input type="radio" name="part" value="${k}" ${k === partOf(at)[0] ? 'checked' : ''}><span class="mid"><b>${n}</b><i>${t}</i></span></label>`).join('')}</div>`
const housePart = id => { const x = S.house?.last?.links.find(x => x.id === id && x.owner); if (!x) return; draft = { hid: id }; open2(`<h2>دور ${h(x.name)} في البيت</h2>${partPick(x.part)}${x.part === 'all' ? '' : '<p class="why">«شريك» بتظهرله مصاريف باقي المشتركين، وبيوصلهم إشعار بكده</p>'}${houseFoot('h-part', 'احفظ')}`) }
const houseInvite = () => { draft = {}; open2(`<h2>ضيف شخص للبيت</h2><label class="f"><span>إيميله اللي بيفتح بيه البرنامج</span><input name="mail" type="email" dir="ltr" required maxlength="120" autocomplete="off" autofocus></label><p class="lbl">دوره في البيت</p>${partPick('')}<p class="why">الدعوة بتظهرله في «بيتنا» لما يشغّل المشاركة بالإيميل ده، ومفيش حاجة بتتشارك قبل ما يوافق</p>${houseFoot('h-invite', 'ابعت الدعوة')}`) }
const inviteRow = v => `<div class="row">${dot('house', v.no ? 'alek' : 'gave')}<span class="mid"><b dir="ltr">${h(v.mail)}</b><i class="${v.no ? 'alek' : ''}">${v.no ? 'الدعوة اترفضت' : `مستني موافقته. دوره: ${partOf(v.part)[1]}`}</i></span><button class="btn soft" data-a="huninv" data-id="${h(v.id)}">${v.no ? 'امسحها' : 'الغيها'}</button></div>`
const inviteCard = v => `<div class="card row hq"><span class="mid"><b>دعوة من ${h(v.name)} لـ«بيتنا»</b><i dir="ltr">${h(v.mail)}</i><i>دورك: ${partOf(v.part)[1]}. ${v.part === 'all' ? 'هتشوف مصاريف البيت كلها' : v.part === 'list' ? 'القايمة وطلباتك ومحادثتك معاه' : `هتشوف مصاريفك ومصاريف ${h(v.name)}`}</i><i>حساباتك وأرصدتك محدش بيشوفها، ومصاريفك مابتظهرش غير لو اخترت</i></span><span class="pair2"><button class="btn" data-a="hjoinv" data-id="${h(v.id)}">وافق</button><button class="btn soft" data-a="href" data-id="${h(v.id)}">ارفض</button></span></div>`
/** كل المصاريف اللي ظاهرة هنا، ومعاها للشريك اللي اتوافق عليه والكاش بين صاحب البيت والباقيين (others في House.kt) */
const houseAll = l => [...(l.spends || []), ...(l.more || []).filter(x => x.t !== 'msg' || housePotted({ ...x, kind: 'cash' })).map(x => ({ id: x.id, name: x.from, amount: x.amount, cur: x.cur, cat: x.t === 'msg' ? '' : D.cat.get(x.cat)?.name || '', note: [x.t === 'msg' ? 'كاش لـ ' + x.to : '', x.note, x.t === 'msg' ? '' : 'طلب ' + x.to].filter(Boolean).join('، '), day: stamp(x.at).slice(0, 10), far: 1 }))]
// البيت صرف كام في شهر [ym] ومن فلوس مين (houseSum في House.kt). فلوس «مصاريف بيتنا» بتتحسب ساعة ما اتبعتت، واللي اتصرف منها (h) تفصيل مابيتجمعش تاني
function houseSpend() {
  const H = S.house, l = H?.last; if (!l || !houseHome(l)) return ''
  const said = r => r.old ? 1 : houseSaid(r), all = houseReqs().filter(r => r.kind !== 'debt').map(r => r.prev > 0 && !houseSaid(r) ? { ...r, amount: r.prev, old: 1 } : r), sent = (l.msgs || []).filter(m => (m.kind === 'cash' || m.kind === 'salary') && m.state !== 3); const seen = houseAll(l), names = [...new Set([...l.links.filter(x => x.ok).map(x => x.name), ...seen.filter(x => !x.mine).map(x => x.name).sort()])], pm = houseMember(l); if (!all.length && !sent.length && !seen.length) return ''
  const back = S.hm || 0, [y, m] = today().split('-').map(Number), d = new Date(Date.UTC(y, m - 1 - back, 1)), ym = d.toISOString().slice(0, 7), month = all.filter(r => stamp(r.at).startsWith(ym) && said(r) !== 2), eg = month.filter(r => r.cur === 'EGP'), tot = l => l.reduce((x, r) => x + r.amount, 0)
  const cash = new Map(); const given = sent.filter(m => housePotted(m) && stamp(m.at).startsWith(ym)); for (const m of sent) if (!housePotted(m) && stamp(m.at).startsWith(ym)) { const k = (m.mine ? 'كاش لـ ' : 'كاش من ') + m.name; cash.set(k, (cash.get(k) || 0) + m.amount) }
  const csum = [...cash.values()].reduce((a, b) => a + b, 0); const own = seen.filter(x => x.day.startsWith(ym)), oe = own.filter(x => !x.h && x.cur === 'EGP'), ot = tot(oe) + tot(given)
  const by = new Map(), ok = eg.filter(r => said(r) === 1), wait = tot(eg) - tot(ok); for (const r of ok) { const k = r.mine ? r.name : ''; by.set(k, (by.get(k) || 0) + r.amount) }
  for (const x of [...oe, ...given]) { const k = x.mine ? '' : x.name; by.set(k, (by.get(k) || 0) + x.amount) }
  const who = [...by].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]), split = who.length > 1, hue = k => `--hue:var(--p${k ? Math.max(1, names.indexOf(k) + 1) % 6 : 0})`, cell = (i, t, v, c = '') => `<p class="ctile">${i}<span>${h(t)}${money(v, 'EGP', c)}</span></p>`, mon = (n, t, i, off = '') => `<button class="icon" data-a="hmon" data-n="${n}" aria-label="${t}" ${off}>${ic(i)}</button>`
  return `<div class="card hsum"><div class="hmon">${mon(1, 'الشهر اللي قبله', 'prev')}<div><h2>مصاريف شهر ${MONTHS[d.getUTCMonth()]}${d.getUTCFullYear() === y ? '' : ' ' + d.getUTCFullYear()}</h2>${money(tot(ok) + ot, 'EGP', 'big k2')}</div>${mon(-1, 'الشهر اللي بعده', 'next', back ? '' : 'disabled')}</div>
    ${split ? `<div class="shares" aria-hidden="true">${who.map(([k, v]) => `<i style="${hue(k)};flex:${v}"></i>`).join('')}</div>` : ''}
    <div class="ctiles">${who.map(([k, v]) => cell(`<span class="ring" ${split ? `style="${hue(k)}"` : ''}>${av(k || l.name || 'أنا', k ? faceOf(k) : faceMe())}</span>`, k ? 'من ' + k : 'منك', v)).join('')}${[...cash].map(([k, v]) => cell(dot('cash', 'h4'), k, v)).join('')}${wait ? cell(dot('hour', 'h1'), 'مستني الموافقة', wait, 'k1') : ''}${eg.length ? cell(dot('bill', 'h2'), 'إجمالي الطلبات', tot(eg)) : ''}</div>
    ${pm && (pm.part === 'list' || pm.part !== 'all' && l.size > 1) ? `<p class="why">اللي باين هنا ${pm.part === 'list' ? 'مصاريفك إنت بس' : `مصاريفك ومصاريف ${h(pm.name)} بس`}</p>` : ''}${csum ? '<p class="why">الكاش بره الإجمالي، وبيتحسب لما يتصرف</p>' : ''}${eg.length < month.length || own.some(x => x.cur !== 'EGP') ? '<p class="why">فيه مصاريف بعملات تانية بره المجموع</p>' : ''}</div>`
}
const houseCard = () => { const n = houseWait().length, f = houseFresh()[0], w = houseReqs().filter(r => r.mine && !houseSaid(r)).length, i = D.items.filter(x => !x.state).length
  return `${n ? `<b class="big">${count(n, 'طلب واحد', 'طلبين', 'طلبات', 'طلب')}</b><small>مستني موافقتك</small>` : `<b class="big">مع ${h(S.house.last.links.filter(x => x.ok).map(x => x.name).join('، '))}</b><small>مفيش حاجة مستنية موافقتك</small>`}${f ? `<span class="ln"><span>رسالة من ${h(f.name)}<small>${h(houseSays(f))}</small></span></span>` : ''}${w ? `<span class="ln"><span>طلباتك المستنية</span><b>${fmt(w * 100)}</b></span>` : ''}<span class="ln"><span>طلبات السوق</span><b>${fmt(i * 100)}</b></span>` }
/** ترس «بيتنا» (HouseSetScreen في House.kt): اسمك، ومشترك مع مين، وإيه اللي بيظهر عندهم، وقفل المشاركة */
function houseSet(l, m, ok, col) {
  const no = (i, t, d, c = '') => `<div class="row">${dot(i)}<span class="mid"><b>${t}</b><i class="${c}">${d}</i></span></div>`
  const asked = (l.invites || []).filter(v => v.mine), many = l.size > 1, addRow = `<button class="row" data-a="hinvite">${dot('plus', 'lak')}<span class="mid"><b>ضيف شخص</b><i>بإيميله، وتختار دوره في البيت</i></span></button>`
  return col(`<div class="bar one"><button class="icon" data-a="hgear" aria-label="رجوع">${ic('back')}</button><h1>إعدادات بيتنا</h1></div>
    <h2>إنت عندهم</h2><div class="card list"><div class="row">${avPick(l.name, faceMe(), 'me')}<button class="mid" data-a="hon"><b>${h(l.name)}</b><i>دوس تغيّر الاسم</i></button>${l.face ? `<button class="icon dim" data-a="nopic" aria-label="شيل صورتك">${ic('bin')}</button>` : ''}</div></div><p class="why">صورتك بتظهر عندهم في المحادثات والفلوس</p>
    ${ok.length ? `<h2>${m ? 'اللي بيدير المصاريف' : 'مشتركين معاك'}</h2><div class="card list">${ok.map(x => `<div class="row">${av(x.name || x.mail)}<span class="mid"><b>${h(x.name)}</b>${kinOf(x) ? `<i>${h(kinMy(x))}</i>` : ''}<i dir="ltr">${h(x.mail)}</i></span><button class="btn soft" data-a="hcut" data-id="${h(x.id)}">${m ? 'اخرج' : 'شيله'}</button></div><button class="row" data-a="hkin" data-id="${h(x.id)}"><span class="mid"><b>صلة القرابة</b><i>${x.role ? `إنت ${h(x.role)} ${h(x.name)}` : `إنت إيه لـ ${h(x.name)}؟`}</i></span>${ic('pen')}</button>${x.owner ? `<button class="row" data-a="hpart" data-id="${h(x.id)}"><span class="mid"><b>دوره: ${partOf(x.part)[1]}</b><i>${partOf(x.part)[2]}</i></span>${ic('pen')}</button>` : `<div class="row"><span class="mid"><b>دورك: ${partOf(x.part)[1]}</b><i>${h(partMine(x.part, x.name))}</i></span></div>`}`).join('')}${m ? '' : asked.map(inviteRow).join('') + addRow}</div>`
      : m ? '' : `<h2>مشتركين معاك</h2><div class="card list">${asked.map(inviteRow).join('')}${addRow}</div>`}
    ${ok.length ? `<h2>بيظهر إيه عند ${h(ok.map(x => x.name).join('، '))}</h2><div class="card list">${no('cart', 'طلبات السوق', many ? 'القايمة واحدة عند الكل' : 'القايمة واحدة عند الاتنين')}${no('swap', 'الطلبات والمحادثات والكاش والراتب', many && !m ? 'كل واحد بيشوف اللي بينك وبينه بس' : 'اللي بينكم بس')}<button class="row" data-a="hshow">${dot('bill')}<span class="mid"><b>مصاريفك</b><i>${houseShows().includes('*') ? 'كل المصاريف' : h(houseShows().map(i => D.cat.get(i)?.name).filter(Boolean).join('، ')) || 'مفيش. دوس واختار، زي البيت والملابس والعلاج'}${many && l.eyes?.length && houseShows().length ? `. بيشوفها: ${h(l.eyes.join('، '))}` : ''}</i></span>${ic('pen')}</button>${l.view?.state === 1 ? `<button class="row" data-a="gstop" data-id="${h(m?.id || '')}">${dot('eye', 'gave')}<span class="mid"><b>حساباتك</b><i>مفتوحة لـ ${h(m?.name || '')} على الموقع بموافقتك. ${l.view.seen ? `آخر مرة: ${dayAr(stamp(l.view.seen).slice(0, 10))}، ${timeAr(stamp(l.view.seen).slice(11))}` : 'لسه مااتفتحتش'}. دوس تقفلها</i></span>${ic('next')}</button>${no('sms', 'الرسايل والصور', l.sos ? 'مابتظهرش، إلا في الطوارئ' : 'مابتظهرش أبداً', 'alek')}` : no('wallet', 'الأرصدة والديون والرسايل', l.sos ? 'مابتظهرش، إلا في الطوارئ' : 'مابتظهرش غير بموافقتك من هاتفك', 'alek')}</div>${ok.some(x => x.owner) ? `<h2>حساباتهم على الموقع</h2><div class="card list">${ok.filter(x => x.owner).map(shareRow).join('')}</div>` : ''}<h2>طوارئ</h2><div class="card list"><button class="row" data-a="sosset">${dot('sos', 'alek')}<span class="mid"><b>${l.sos ? `شغالة: ${daysAr(l.sos.days)} من غير ما تفتح البرنامج` : 'مقفولة'}</b><i>${l.sos ? 'بعدها نسختك بتوصل لـ ' + h(ok.find(x => x.id === l.sos.link)?.name || '') : 'لو غبت مدة، نسخة من دفترك توصل لأهلك'}</i></span>${ic('next')}</button></div><h2>التشفير</h2><div class="card list">${Lock.odd ? `<div class="row odd"><span class="mid"><b class="alek">مفتاح ${h(Lock.odd)} اتغيّر</b><i>بيحصل لو البرنامج اتمسح ونزل من جديد. اتأكد إنه فعلاً عمل كده، وبعدها وافق</i></span><button class="btn" data-a="hkey">وافق على المفتاح الجديد</button></div>` : ''}<div class="row">${dot('lock', Lock.on ? 'lak' : '')}<span class="mid"><b>${Lock.on ? 'مقفول من الطرف للطرف' : 'لسه مااشتغلش'}</b><i>${Lock.on ? 'الكلام والصور والمبالغ والقايمة. الخادم بيوصّلها ومايقدرش يقراها' : `بيشتغل لوحده أول ما كل أجهزتك وأجهزة ${h(ok.map(x => x.name).join(' و'))} تنزّل آخر تحديث`}</i></span></div>${Lock.on ? `<div class="row odd"><span class="mid"><b>رمز الأمان</b><bdi class="code" dir="ltr" id="hcode">${S.hcode || ''}</bdi><i>لو طلع نفس الرقم عند ${h(ok.map(x => x.name).join(' و'))}، يبقى محدش غيركم يقدر يقرا</i></span></div>` : ''}</div>` : ''}
    <div class="card list"><button class="row" data-a="hoff"><span class="mid"><b class="alek">اقفل المشاركة</b><i>${!m && many ? 'بتمسح البيت كله من الخادم' : 'بتمسح المشترك من الخادم'}. حساباتك زي ما هي</i></span></button></div>`)
}
// القرابة (Family في Words.kt): role أنا إيه ليه، وrel هو إيه ليا. اللي ماكتبش بيتفهم من التاني لو زوج وزوجة
const KIN = { 'زوج': 'زوجي', 'زوجة': 'زوجتي', 'أب': 'والدي', 'أم': 'والدتي', 'ابن': 'ابني', 'بنت': 'بنتي', 'أخ': 'أخويا', 'أخت': 'أختي' }, kinOf = x => x.rel || { 'زوج': 'زوجة', 'زوجة': 'زوج' }[x.role] || '', kinMy = x => KIN[kinOf(x)] || kinOf(x)
const houseKin = id => { const x = S.house.last.links.find(x => x.id === id); if (!x) return; draft = { hid: id }; open2(`<h2>إنت إيه لـ ${h(x.name)}؟</h2><label class="f"><span>اختار أو اكتب، زي: خال</span><input name="role" list="kins" maxlength="20" autocomplete="off" value="${h(x.role || '')}" autofocus><datalist id="kins">${Object.keys(KIN).map(k => `<option value="${k}">`).join('')}</datalist></label>${houseFoot('h-kin', 'احفظ')}`) }
/** تعديل رسالة كتبتها، وكان مكتوب إيه قبل كل تعديل */
const houseWas = m => m.hist?.length ? `<h3>كان مكتوب</h3><div class="card list">${m.hist.toReversed().map(x => `<div class="row"><span class="mid"><b class="wrap">${h(x.n) || 'صورة من غير كلام'}</b><i>${x.at ? `لحد ${dayAr(stamp(x.at).slice(0, 10))}، ${timeAr(stamp(x.at).slice(11))}` : ''}</i></span></div>`).join('')}</div>` : ''
const houseFix = (id, see) => { const m = houseMsgs().find(m => m.id === id); if (!m) return; draft = { hid: id }; open2(see || !m.mine ? `<h2>الرسالة اتعدّلت</h2><p>${h(m.note)}</p>${houseWas(m)}<div class="foot"><button class="btn soft" value="" formnovalidate>تمام</button></div>` : `<h2>عدّل الرسالة</h2><label class="f"><span>الرسالة</span><textarea name="note" rows="3" maxlength="${HSAY}" ${m.pic ? '' : 'required'} autofocus>${h(m.note)}</textarea></label>${houseWas(m)}${houseFoot('h-fix', 'احفظ التعديل')}`) }
/** رسالة جديدة: فقاعتين، زي chat.wav في البرنامج. المتصفح بيسكت لحد أول دوسة في الصفحة */
let dingC; const ding = () => { try { dingC ??= new AudioContext(); if (dingC.state !== 'running') { dingC.resume(); return } const t = dingC.currentTime; for (const [d, a, b] of [[0, 620, 1180], [.13, 880, 1660]]) { const o = dingC.createOscillator(), g = dingC.createGain(); o.frequency.setValueAtTime(a, t + d); o.frequency.linearRampToValueAtTime(b, t + d + .045); g.gain.setValueAtTime(.3, t + d); g.gain.exponentialRampToValueAtTime(.001, t + d + .3); o.connect(g).connect(dingC.destination); o.start(t + d); o.stop(t + d + .32) } } catch { } }
/** آخر مرة صاحب الصفحة لمسها بنفسه: دي اللي بترجّع عدّاد الطوارئ من الأول، مش إن الصفحة مفتوحة */
let sosAct = 0; for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { sosAct = Date.now() }, { passive: true })
/** نسخة طوارئ ([Seal.open] في Sos.kt): بتتفتح في المتصفح بمفتاحك اللي في درايف، وبتنزل ملف */
async function sosOpen(link) {
  const k = S.rows.get('sos-key')?.j, g = S.house?.last?.gave?.find(g => g.link === link); if (!k) return toast('افتح البرنامج على هاتفك مرة، وبعدها جرّب تاني')
  toast('بينزّل النسخة'); try {
    let s = ''; for (let n = 0, of = 1; n < of; n++) { const o = await housePost({ op: 'sos-get', key: S.house.key, link, n }); s += o.data; of = o.of }
    const doc = new Blob([await Lock.unbox(s, k.pk)])
    const e = document.createElement('a'); e.href = URL.createObjectURL(new Blob(['<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">', doc], { type: 'text/html' })) /* النسخة جاية من بره: تتعرض من غير ما تشغّل حاجة */; e.download = `طوارئ ${g?.name || ''}.html`; e.click(); setTimeout(() => URL.revokeObjectURL(e.href), 6e4); S.sosDoc = TEST ? await doc.text() : null; toast('النسخة نزلت، افتحها من التنزيلات')
  } catch (e) { console.warn(e); toast(e.status ? 'النسخة مش متاحة دلوقتي' : 'النسخة ماتفتحتش، جرّب تاني') }
}
const sosCards = l => (l.sos?.state === 2 ? `<div class="card hq"><b>طوارئ: نسخة دفترك اتسلّمت</b><p class="why">${h(l.links.find(x => x.id === l.sos.link)?.name || '')} يقدر يقراها لحد ما تقفلها</p><button class="btn" data-a="sosok">أنا بخير، اقفلها</button></div>` : '') + (l.gave || []).filter(g => g.open).map(g => `<div class="card list"><button class="row" data-a="sosopen" data-id="${h(g.link)}">${dot('sos', 'alek')}<span class="mid"><b>طوارئ: نسخة دفتر ${h(g.name)}</b><i>مافتحش البرنامج المدة اللي حددها. دوس تنزّلها</i></span>${ic('next')}</button></div>`).join('')
const sosSet = () => { const l = S.house.last, s = l.sos, ok = l.links.filter(x => x.ok); draft = {}; open2(`<h2>طوارئ</h2><p class="why">لو مافتحتش الدفتر المدة دي، نسخة كاملة منه بتوصل للي تختاره. قبلها بتلات أيام بيجيلك إيميل كل يوم، وفتح البرنامج بيلغيها. هاتفك هو اللي بيجهّز النسخة ويقفلها، والخادم مايقدرش يقراها.</p>${ok.length > 1 ? `<label class="f"><span>توصل لمين؟</span><select name="to">${ok.map(x => `<option value="${h(x.id)}" ${x.id === s?.link ? 'selected' : ''}>${h(x.name)}</option>`).join('')}</select></label>` : ''}<label class="f"><span>عدد الأيام، من تلاتة لحد سنة</span><input name="days" type="number" min="3" max="365" required value="${+s?.days || 30}"></label>${s ? `<p class="why">${s.at ? 'آخر نسخة: ' + dayAr(stamp(s.at).slice(0, 10)) : 'لسه مفيش نسخة محفوظة. افتح البرنامج على هاتفك، وعلى هاتف اللي هيستلمها'}</p><button class="btn soft" value="h-sosx" formnovalidate>اقفل الطوارئ</button>` : ''}${houseFoot('h-sos', s ? 'احفظ' : 'شغّل الطوارئ')}`) }
// ---------- حسابات المشترك بموافقته (Share.kt) ----------
/**
 * صاحب البيت بيفتح حسابات المشترك هنا بعد ما المشترك يوافق من هاتفه هو. النسخة بتنزل مقفولة وبتتفتح بمفتاحي اللي في درايف، والتعديل بيتبعت مقفول، وهاتف المشترك هو اللي بيراجعه ويكتبه.
 * طول ما G موجود: S.rows فيها حساباته مش حساباتي، ومفيش حاجة بتتكتب على جوجل بتاعي. والرجوع بيفتح الصفحة من الأول
 */
let G = null
const GTYPES = ['cat', 'acct', 'person', 'proj', 'recur', 'tx'], GHIDE = { tx: ['sms', 'memo', 'photo'], person: ['pic'] }, GVIEWS = ['home', 'people', 'money', 'projs', 'dates', 'moves', 'cats']
/** الفرق اللي هاتفه محتاجه يعمله: {i, t, s: اللي اتغيّر, d: اللي اتشال} أو {i, t, x: 1}. فاضي = مفيش فرق */
function gDiff(i, a, b) {
  const live = a && !a.x, no = GHIDE[b.t] || [], old = live ? a.j : {}; if (b.x) return live ? { i, t: b.t, x: 1 } : null
  const s = {}; for (const [k, v] of Object.entries(b.j)) if (v !== undefined && !no.includes(k) && !(k in old && JSON.stringify(old[k]) === JSON.stringify(v))) s[k] = v
  const d = Object.keys(old).filter(k => b.j[k] === undefined && !no.includes(k)); return live && !Object.keys(s).length && !d.length ? null : { i, t: b.t, s, d }
}
/** نفس merge في Share.kt */
function gMix(m, p) { const r = m.get(p.i); if (p.x) { if (r) m.set(p.i, { ...r, x: 1 }); return } const j = { ...r?.j, ...p.s }; for (const k of p.d || []) delete j[k]; m.set(p.i, { t: p.t, u: clock(), x: 0, j }) }
function gPut(list) {
  for (const [id, t, j, x] of list) if (GTYPES.includes(t)) { S.rows.set(id, { t, u: clock(), x: x ? 1 : 0, j: j ?? S.rows.get(id)?.j ?? {} }); G.dirty.add(id) }
  G.when = S.touched = Date.now(); derive(); render()
}
/** التعديلات بتتبعت بعد ما الإيد تهدى. المسح بيستنى لحد ما «تراجع» تختفي: لو اتبعت، هاتفه بيرجّع رسالة الحركة مستنية */
const gRipe = g => g.dirty.size && Date.now() - g.when > ([...g.dirty].some(i => S.rows.get(i)?.x) ? 9000 : 2500)
async function gSend(g) {
  // المجموعة والرصيد والشخص قبل الحركة اللي عليهم
  const ids = [...g.dirty].sort((a, b) => GTYPES.indexOf(S.rows.get(a).t) - GTYPES.indexOf(S.rows.get(b).t)), all = ids.map(i => { const r = S.rows.get(i); return { i, r, p: gDiff(i, g.base.get(i), r) } }), size = o => new TextEncoder().encode(JSON.stringify(o)).length
  for (const x of all) if (!x.p) g.dirty.delete(x.i)
  for (let l = all.filter(x => x.p); l.length;) {
    let n = 1; while (n < l.length && size(l.slice(0, n + 1).map(x => x.p)) < 1e5) n++
    const part = l.splice(0, n), id = 'fix-' + crypto.randomUUID(), p = part.map(x => x.p); await housePost({ op: 'view-fix', key: g.key, link: g.id, id, d: await Lock.fix(id, { p }) })
    g.known.set(id, p); g.wait.push(id); for (const x of p) gMix(g.base, x); for (const x of part) if (S.rows.get(x.i) === x.r) g.dirty.delete(x.i)
  }
}
/** آخر نسخة من هاتفه، وفوقها التعديلات اللي لسه ماكتبهاش، وفوقها اللي لسه مااتبعتش */
async function gGet(g) {
  const ask = n => housePost({ op: 'view-get', key: g.key, link: g.id, n, have: g.gen }), o = await ask(0)
  if (o.data) { let s = o.data; for (let n = 1; n < o.of; n++) { const q = await ask(n); if (q.gen !== o.gen) return; s += q.data }
    const doc = JSON.parse(new TextDecoder().decode(await Lock.unbox(s, g.pk))); g.raw = doc.rows.map(r => [r.i, { t: r.t, u: r.u, x: r.x ? 1 : 0, j: r.j }]); g.did = new Set(doc.did); g.gen = o.gen; g.at = doc.at }
  if (!g.gen) return
  const wait = []; for (const f of o.fixes) if (!g.did.has(f.id)) { if (!g.known.has(f.id)) g.known.set(f.id, (await Lock.fixed(f.id, f.d))?.p || []); wait.push(f.id) }
  const sig = g.gen + wait; if (sig === g.sig) return; g.sig = sig; g.wait = wait
  const mine = G === g ? [...g.dirty].map(i => gDiff(i, g.base.get(i), S.rows.get(i))).filter(Boolean) : []; g.base = new Map(g.raw); for (const id of wait) for (const p of g.known.get(id)) gMix(g.base, p)
  if (G === g) gShow(mine)
}
function gShow(mine) { S.rows = new Map(G.base); for (const p of mine) gMix(S.rows, p); derive(); render() }
async function gRun(now) {
  const g = G; if (!g || g.busy || g.out) return; const send = g.dirty.size && now || gRipe(g); if (!send && !now && (document.hidden || Date.now() - g.asked < 4000)) return
  g.busy = true; try { if (send) await gSend(g); await gGet(g); g.down = '' } catch (e) {
    console.warn(e); if (e.status === 404) { g.dirty.clear(); return gBack(`حسابات ${g.name} اتقفلت من هاتف ${g.name}`) } g.down = e.status === 409 ? `تعديلات كتير مستنية هاتف ${g.name}` : 'النت مقطوع، وهيكمّل لوحده'
  } finally { g.busy = false; g.asked = Date.now(); gBar() }
}
setInterval(gRun, 1000)
const gSay = () => { const n = G.wait.length + (G.dirty.size ? 1 : 0), s = stamp(G.at); return G.down || (n ? `${count(n, 'تعديل واحد', 'تعديلين', 'تعديلات', 'تعديل')} في الطريق` : `زي ما هي على الهاتف ${dayAr(s.slice(0, 10))} ${timeAr(s.slice(11))}`) }
function gBar() { const e = $('#gsay'); if (e && G) { e.textContent = gSay(); e.classList.toggle('alek', !!G.down) } }
/** الدخول: حساباتي بتتقفل هنا الأول بعد ما كل تعديلاتي توصل جوجل */
async function gIn(id) {
  const H = S.house, x = H?.last?.links.find(x => x.id === id), pk = S.rows.get('sos-key')?.j?.pk; if (!x || !H.key || G || gIn.on) return
  if (!pk || !Lock.on) return toast('التشفير لسه مااشتغلش بينكم. افتحوا البرنامج على الهاتفين مرة وجرّب تاني')
  gIn.on = true; toast(`بيفتح حسابات ${x.name}`)
  try {
    const g = { id, name: x.name, key: H.key, pk, gen: '', at: 0, asked: Date.now(), when: 0, base: new Map(), known: new Map(), wait: [], dirty: new Set(), down: '' }; await gGet(g)
    if (!g.gen) return toast(`النسخة لسه ماوصلتش. افتحوا البرنامج على هاتف ${x.name} مرة`)
    const mine = () => running || hBusy || S.pending.size || S.ups.size || H.q.length; if (S.pending.size) flush(); if (H.q.length) houseRun(true)
    for (let i = 0; i < 80 && mine(); i++) await new Promise(r => setTimeout(r, 100)); if (mine() || S.house !== H) return toast('لسه بيحفظ تعديلاتك إنت. جرّب بعد شوية')
    G = g; S.house = null; S.photos.clear(); if (dlg()?.open) dlg().close(); Object.assign(S, { view: 'home', who: null, pj: null, ho: null, hg: false, q: '', tq: '', mc: null, tc: null }); document.title = 'حسابات ' + g.name; $('#app').className = ''; gShow([]); top0()
  } catch (e) { console.warn(e); toast(e.status === 404 ? `حسابات ${x.name} اتقفلت` : e.status ? 'المشاركة مابتردش دلوقتي، جرّب تاني' : 'النسخة ماتفتحتش، جرّب تاني') } finally { gIn.on = false }
}
/** الرجوع لحساباتي: الصفحة بتتفتح من الأول، فمفيش صف من حساباته يفضل هنا */
function gBack(say) { G.out = true; tab.set('view', 'house'); tab.set('pj', null); tab.set('say', say || null); location.reload() }
async function gOut() {
  const g = G; if (!g) return; for (let i = 0; i < 50 && g.busy; i++) await new Promise(r => setTimeout(r, 100)); if (g.dirty.size) await gRun(true)
  if (g.out) return; if (g.dirty.size && !confirm('فيه تعديلات لسه مااتبعتتش. ترجع وتسيبها؟')) return; g.dirty.clear(); gBack()
}
/** حالة حسابات كل مشترك عند صاحب البيت، وحالة حساباتي عند المشترك */
const shareOf = x => { const v = S.house.last.views?.find(v => v.link === x.id), way = S.house.q.some(o => o.do === 'view-ask' && o.id === x.id); return way ? { state: 0 } : v }
const shareRow = x => { const s = shareOf(x)?.state; return `<button class="row" data-a="gin" data-id="${h(x.id)}">${dot(s === 1 ? 'eye' : 'lock', s === 1 ? 'lak' : '')}<span class="mid"><b>حسابات ${h(x.name)}</b><i>${s === 1 ? 'مفتوحة ليك. دوس تشوفها وتعدّلها' : s === 0 ? `الطلب عند ${h(x.name)}، ومستني الموافقة من الهاتف` : s === 2 ? `اتقفلت من هاتف ${h(x.name)}. دوس تطلب تاني` : `دوس تطلب الإذن. مابتتفتحش غير بموافقة ${h(x.name)}`}</i></span>${ic('next')}</button>` }
function shareTap(id) {
  const x = S.house?.last?.links.find(x => x.id === id), v = x && shareOf(x); if (!x) return; if (v?.state === 1) return gIn(id)
  if (v?.state === 0) return toast(`الموافقة من هاتف ${x.name}: بيتنا، والكارت اللي فوق`); if (v?.state === 2 && Date.now() - v.at < 864e5) return toast(`اتقفلت من هاتف ${x.name} النهاردة. اطلب تاني بكرة`)
  houseDo({ do: 'view-ask', id }); toast(`الطلب اتبعت لـ ${x.name}`)
}
/** طلب فتح حساباتي مستني قراري. القرار من الهاتف */
const shareMine = l => { const m = houseMember(l), v = l.view; return !m || v?.state !== 0 || S.house.q.some(o => o.do === 'view') ? '' : `<div class="card list"><div class="row">${dot('eye', 'gave')}<span class="mid"><b>طلب من ${h(m.name)}: فتح حساباتك على الموقع</b><i>القرار من البرنامج على هاتفك، صفحة بيتنا</i></span></div></div>` }
const shareStop = id => { const x = S.house?.last?.links.find(x => x.id === id); if (!x) return; draft = { hid: id }; open2(`<h2>تقفل حساباتك عن ${h(x.name)}؟</h2><p class="why">النسخة هتتمسح من الخادم على طول. تقدر تفتحها تاني من هاتفك</p>${houseFoot('h-gx', 'اقفلها')}`) }
/** قايمة صغيرة جنب زرارها: [الأمر، الأيقونة، الكلام، البيانات، اللون] */
function pop(b, list, top = '') {
  let m = $('#pop'); if (!m) { m = Object.assign(document.createElement('div'), { id: 'pop', popover: 'manual' }); m.setAttribute('role', 'menu'); document.body.append(m) }
  m.innerHTML = top + list.map(([a, i, t, d = {}, c = '']) => `<button role="menuitem" class="${c}" data-a="${a}" ${Object.entries(d).map(([k, v]) => `data-${k}="${h(String(v))}"`).join(' ')}>${I[i] ? ic(i) : `<span class="emo">${h(i)}</span>`}<span>${h(t)}</span></button>`).join('')
  if (!m.matches(':popover-open')) m.showPopover(); const r = b.getBoundingClientRect(); m.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8)) + 'px'; m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px'; m.firstElementChild?.focus()
}
/** صف الإيموجي زي واتساب. [more] القايمة كلها */
const tray = (m, more) => { const my = m.rs?.find(r => r.mine)?.e, l = more ? [...QUICK, ...EMOJI] : my && !QUICK.includes(my) ? [...QUICK.slice(0, -1), my] : QUICK
  return `<div class="tray ${more ? 'all' : ''}" role="group" aria-label="حط إيموجي">${l.map(e => `<button type="button" data-a="hrx" data-id="${h(m.id)}" data-e="${h(e)}" aria-pressed="${e === my}">${h(e)}</button>`).join('')}${more ? '' : `<button type="button" class="plus" data-a="hemo" data-id="${h(m.id)}" aria-label="إيموجي تاني">${ic('plus')}</button>`}</div>` }
const unpop = () => { const m = $('#pop'); if (m?.matches(':popover-open')) m.hidePopover() }
const houseName = r => r.mine ? S.house.last.name || 'أنا' : r.name
/** صاحب الحاجة: صورته واسمه فوقها */ const byWho = n => `<small class="by">${h(n)}</small>`
const reqLine = r => `${r.mine ? (r.kind === 'debt' ? 'ليك عند ' : 'مصروف بيت على ') + h(r.name) : r.kind === 'debt' ? 'سلفة عليك' : 'مصروف بيت'}، ${dayAr(stamp(r.at).slice(0, 10))}`, reqAmt = r => `<span class="amt">${money(r.amount, r.cur)}</span>`
const reqWas = r => r.prev > 0 && !houseSaid(r) ? `<i>كان ${fmt(r.prev)}</i>` : '', reqSt = r => { const s = houseSaid(r); return s === 1 ? `<i class="lak">${r.kind === 'debt' ? 'اتوافق عليه' : r.mine ? (houseAsked(r) ? `اتضاف على «${h(potName())}» عندك` : 'اتضاف على مصاريف ' + h(r.name)) : 'اتضاف على مصاريفك'}</i>` : s === 2 ? '<i class="alek">اترفض</i>' : `<i class="wait">${r.prev > 0 ? 'التعديل مستني' : 'مستني'} الموافقة</i>${reqWas(r)}` }
const reqRe = r => { const s = houseReply(r); return s ? `<i>${r.mine ? 'رد ' + h(r.name) : 'ردك'}: ${h(s)}</i>` : '' }, reqAgain = r => r.mine && houseSaid(r) === 2 ? `<button class="btn soft again" data-a="hagain" data-id="${h(r.id)}">ابعت الطلب تاني</button>` : ''
/** [open] الدوسة بتفتح صفحة العملية */
const midOf = (id, body, open) => open ? `<button class="mid" data-a="hop" data-id="${h(id)}">${body}${houseTalks(id)}</button>` : `<span class="mid">${body}</span>`
const askRow = (r, open = true) => `<div class="card row hq">${av(r.name)}${midOf(r.id, `${byWho(r.name)}<b>${h(houseTitle(r))}</b><i>${reqLine(r)}</i>${reqWas(r)}`, open)}${reqAmt(r)}<span class="pair2"><button class="btn" data-a="hok" data-id="${h(r.id)}">وافق</button><button class="btn soft" data-a="hno" data-id="${h(r.id)}">ارفض</button></span></div>`
const reqRow = (r, open = true) => `<div class="row">${av(houseName(r), r.mine ? faceMe() : faceOf(r.name))}${midOf(r.id, `${byWho(houseName(r))}<b class="wrap">${h(houseTitle(r))}</b><i>${reqLine(r)}</i>${reqSt(r)}${reqRe(r)}`, open)}${open ? reqAgain(r) : ''}${reqAmt(r)}</div>`
/** كاش أو راتب */
const cashRow = (x, open = true) => { const pot = housePotted(x) ? `«${h(potName())}»` : 'فلوس الكاش', s = x.kind === 'salary'
  return `<div class="row">${av(houseName(x), x.mine ? faceMe() : faceOf(x.name))}${midOf(x.id, `${byWho(houseName(x))}<b class="wrap">${h(nameFor(x.note) || 'كاش')}</b><i>${x.mine ? (s ? 'راتب لـ ' : 'كاش بعته لـ ') + h(x.name) : s ? 'راتبك' : 'كاش ليك'}، ${dayAr(stamp(x.at).slice(0, 10))}</i><i class="${(x.mine || s) && !x.state ? 'wait' : 'lak'}">${s ? (x.state ? 'وصل' : x.mine ? 'مستني «وصل» من ' + h(x.name) : 'مستني تقول وصل') : !x.mine ? `اتضاف على ${pot} عندك` : x.state ? `اتضاف على ${pot} عند ${h(x.name)}` : 'لسه ماوصلش، بيوصل أول ما البرنامج يتفتح هناك'}</i>`, open)}${reqAmt(x)}</div>` }

/** ساعة: بتتبعت. علامة: اتبعتت. علامتين زرق: اتقرت */
const ticks = m => m.state < 0 ? '<svg class="tk" viewBox="0 0 24 24" role="img" aria-label="بتتبعت"><path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.500l3 1.500"/></svg>' : m.state === 1 ? '<svg class="tk read" viewBox="0 0 24 24" role="img" aria-label="اتقرت"><path d="M1.500 12.500l4.500 4.500L15.500 7M11 15.500l1.800 1.500L22.500 7"/></svg>' : '<svg class="tk" viewBox="0 0 24 24" role="img" aria-label="اتبعتت"><path d="M5 12.500l4.500 4.500L19 7"/></svg>'
const wQuote = (m, id) => `<button class="wq ${m?.mine ? 'my' : ''}" type="button" data-a="hjump" data-id="${h(id)}">${m ? `<b>${m.mine ? 'إنت' : h(m.name)}</b>` : ''}<span>${m ? h(houseSays(m)) : 'الرسالة اتمسحت'}</span></button>`
/** فقاعة واحدة. [first] أول رسالة ورا بعض من نفس الشخص فليها ديل، والوقت والعلامات في آخر سطر جنب الكلام */
function wBubble(m, first, all) {
  const t = `${m.hist?.length ? 'معدّلة  ' : ''}${timeAr(stamp(m.at).slice(11, 16))}${m.mine ? ticks(m) : ''}`, up = m.up || m.pic && m.state < 0 && m.state > -2 && houseQ('msg', m.id)
  return `<div class="wm ${m.mine ? 'my' : ''} ${first ? 'first' : ''} ${m.rs?.length ? 'rx' : ''}" id="m-${h(m.id)}"><div class="wb ${m.pic && !m.note ? 'only' : ''}"><span class="vh">${m.mine ? 'أنا' : h(m.name)}</span>${m.q ? wQuote(all.find(x => x.id === m.q), m.q) : ''}${m.pic ? `<div class="wp">${wPic(m)}${up ? `<span class="up" data-up="${h(m.id)}" style="--p:${m.up?.p || 0}"><button type="button" data-a="hcan" data-id="${h(m.id)}" aria-label="الغي الإرسال">${ic('x')}</button><em>${m.up ? upSays(m.up) : 'بتتبعت'}</em></span>` : ''}</div>` : ''}${m.note ? `<p><bdi>${h(m.note)}</bdi><i class="wt" aria-hidden="true">${t}</i></p>` : ''}<span class="wt">${t}</span><button class="wx" type="button" data-a="hmsg" data-id="${h(m.id)}" aria-label="اختيارات الرسالة" aria-haspopup="menu">${ic('down')}</button>${m.rs?.length ? `<button class="rs ${m.rs.some(r => Math.abs(Date.now() - r.at) < 4000) ? 'new' : ''}" type="button" data-a="hwhose" data-id="${h(m.id)}" aria-haspopup="menu" aria-label="${m.rs.map(r => `${r.mine ? 'إنت' : h(m.name)} ${h(r.e)}`).join('، ')}">${[...new Set(m.rs.map(r => r.e))].map(e => `<span>${h(e)}</span>`).join('')}${m.rs.length > 1 ? `<small>${m.rs.length}</small>` : ''}</button>` : ''}${m.state >= 0 && !m.arc ? `<button class="wr" type="button" data-a="hemoji" data-id="${h(m.id)}" aria-label="حط إيموجي" aria-haspopup="menu">${ic('smile')}</button>` : ''}</div></div>`
}
/** المحادثة نفسها بشكل واتساب، ومعاها خانة الكتابة (Chat.kt) */
function wChat(op, box, hint) {
  const l = houseTalk(op, box), all = [...houseMsgs(), ...l], f = S.hnew?.op === op ? S.hnew : null, day = m => stamp(m.at).slice(0, 10), q = S.hq && all.find(m => m.id === S.hq)
  const body = l.map((m, i) => { const up = l[i - 1], head = !up || day(up) !== day(m), at = f?.id === m.id; return `${head ? `<div class="wd"><span>${dayAr(day(m))}</span></div>` : ''}${at ? `<div class="wd"><span>${count(f.n, 'رسالة جديدة', 'رسالتين جداد', 'رسايل جديدة', 'رسالة جديدة')}</span></div>` : ''}${wBubble(m, head || at || up.mine !== m.mine, all)}` }).join('')
  return `<div class="wa" role="log" aria-label="المحادثة" tabindex="0" data-c="${h(op + '|' + box)}"><div>${Lock.on ? `<div class="wd lock"><span>${ic('lock')}الرسايل مقفولة من الطرف للطرف. محدش غيركم يقراها</span></div>` : ''}${body || `<div class="wd"><span>${h(hint)}</span></div>`}</div></div>
    ${box ? '<button class="btn soft" data-a="hbox" data-g="0">ارجع للمحادثة الحالية</button>' : `<form class="say" data-f="hsay"><div class="sayin">${S.hq ? `<div class="sayq">${wQuote(q, S.hq)}<button type="button" class="icon" data-a="hunq" aria-label="الغي الرد">${ic('x')}</button></div>` : ''}${S.hp ? `<div class="hpic"><img src="${S.hp.u}" alt="الصورة اللي هتتبعت"><button type="button" class="icon" data-a="hpx" aria-label="شيل الصورة">${ic('x')}</button></div>` : ''}<div class="sayl"><textarea id="hs" rows="1" maxlength="${HSAY}" placeholder="اكتب رسالة" aria-label="اكتب رسالة">${h(S.hd || '')}</textarea><label class="icon" title="صورة">${ic('clip')}<input type="file" id="hf" accept="image/*" class="sr" aria-label="ضيف صورة"></label></div></div><button class="wsend" aria-label="ابعت">${ic('send')}</button></form>`}`
}
/** صفحة محادثة: عملية بينكم، أو مراسلة عادية، أو كلام طلبات البيت (HouseOpScreen في House.kt). فاضي لو العملية اتمسحت */
function houseChat(l) {
  const op = S.ho, box = S.hb || 0, r = houseReqs().find(r => r.id === op), g = houseMsgs().find(x => x.id === op && x.kind !== 'note'), x = houseAll(l).find(x => x.id === op), ok = l.links.filter(x => x.ok), pl = ok.find(x => x.id === op), pp = pl && housePays().find(p => p.id === op), free = /^(chat|shop)-/.test(op) && ok.some(x => x.id === op.slice(5)) && op.slice(0, 5)
  if (!r && !g && !x && !pl && !free) return ''
  const far = !r && !g && x?.far, [wid, wn] = far ? ['', x.name] : houseWith(op), boss = houseBoss(), mo = houseMonths(op), boxes = boss ? houseBoxes(op) : [], what = free === CHAT ? kinMy(ok.find(x => x.id === op.slice(5))) : houseOpName(op), row = (t, i, v, w) => `<div class="card list"><div class="row"><span class="mid"><b class="wrap">${h(t)}</b>${whoI(w)}<i>${h(i)}</i></span>${v}</div></div>`
  const card = free || box ? '' : pl ? (pp ? housePayCard(pp, false) : '') : r ? (houseWait().some(w => w.id === r.id) ? askRow(r, false) : `<div class="card list">${reqRow(r, false)}${reqAgain(r) ? `<div class="row">${reqAgain(r)}</div>` : ''}${!r.mine && !r.prev && houseSaid(r) !== 0 ? `<div class="row"><button class="btn soft wide" data-a="hre" data-id="${h(r.id)}">${houseSaid(r) === 1 ? 'ارجع في الموافقة وارفضه' : 'ارجع في الرفض ووافق عليه'}</button></div>` : ''}</div>`) : g ? `<div class="card list">${cashRow(g, false)}</div>` : row(spendTitle(x), [x.mine ? 'من فلوسك' : 'من فلوس ' + x.name, dayAr(x.day), x.f > 0 ? 'منها رسوم تحويل ' + fmt(x.f) : ''].filter(Boolean).join('، '), reqAmt(x), spendWho(x))
  const tools = x?.mine && D.txm.has(x.id) ? `<button class="icon dim" data-a="edit" data-id="${h(x.id)}" aria-label="عدّل المصروف">${ic('pen')}</button>` : r ? `${r.mine ? `<button class="icon dim" data-a="hedit" data-id="${h(r.id)}" aria-label="عدّل ${h(houseTitle(r))}">${ic('pen')}</button>` : ''}${(r.mine ? houseSaid(r) !== 1 : houseSaid(r) === 2) ? `<button class="icon dim" data-a="hundo" data-id="${h(r.id)}" aria-label="امسح ${h(houseTitle(r))}">${ic('bin')}</button>` : ''}` : ''
  return `<section class="chat"><div class="bar one"><button class="icon" data-a="hback" aria-label="رجوع">${ic('back')}</button>${av(wn)}<div class="ttl"><h1>${h(wn || what)}</h1><small>${what ? `<span>${h(box ? 'محادثة قديمة، ' + what : what)}</span>` : box ? '<span>محادثة قديمة</span>' : ''}<span class="here ${S.here?.get(wid)?.on ? 'live' : ''}" data-here="${h(wid)}">${houseHere(wid)}</span></small></div>${tools}${boss && (g || boxes.length || houseTalk(op, box).length) ? `<button class="icon" data-a="hmenu" aria-label="اختيارات المحادثة" aria-haspopup="menu">${ic('more')}</button>` : ''}</div>
    ${card || mo.length ? `<div class="ctop">${card}${mo.length ? `<div class="mons" role="group" aria-label="شهور الراتب">${mo.map(([i, n]) => `<button data-a="hop" data-id="${h(i)}" aria-pressed="${i === op}">${h(n)}</button>`).join('')}</div>` : ''}</div>` : ''}
    ${far ? `<p class="why far">المصروف ده بين باقي المشتركين، والكلام عليه عندهم</p>` : wChat(op, box, pl || op.startsWith('sal-') ? 'اتكلموا هنا على راتب الشهر ده' : free === SHOP ? 'اتكلموا هنا على طلبات البيت' : free ? `ابعت أول رسالة لـ ${wn}` : 'اسأل أو رد هنا، والمحادثة بتفضل مع العملية')}</section>`
}
/** زرار المراسلة وعليه عدد الجديد. [k] chat- أو shop- */
const chatBtn = k => { const M = houseMates(), n = [...houseFresh(), ...houseLiked()].filter(m => k === SHOP ? m.re.startsWith(SHOP) : !m.re).length; return M.length ? `<button class="icon msgb" data-a="hchat" data-k="${k}" ${n ? `data-m="${n}"` : ''} aria-label="${k === SHOP ? 'كلام طلبات البيت' : M.length === 1 ? 'راسل ' + h(M[0][1]) : 'المراسلة'}${n ? `، ${n} جديد` : ''}">${ic('sms')}</button>` : '' }

/** كل اللي اتصرف واتطلب للبيت في شهر، مني ومنهم، والأحدث الأول. المرفوض والسلف والمرتب بره (houseCosts في House.kt) */
const giving = c => c === 'cat-charity' || /زكاه|صدق|تبرع/.test(norm(c || '')) // زكاة أو صدقة، برقم التصنيف أو باسمه
function houseCosts(ym) {
  const l = S.house.last, at = m => stamp(m.at), out = [
    ...houseAll(l).map(x => ({ id: x.id, by: x.mine ? '' : x.name, t: spendTitle(x), s: [x.h ? 'من مصاريف بيتنا' : '', x.mine && !spendNote(x) && !spendWho(x) ? 'من غير تفاصيل' : ''].filter(Boolean).join('، '), w: spendWho(x), memo: x.mine ? D.txm.get(x.id)?.memo : '', a: x.amount, cur: x.cur, day: x.day, k: '', hue: giving(x.cat) ? 'lak' : 'alek' })),
    ...houseReqs().filter(r => r.kind !== 'debt' && houseSaid(r) !== 2).map(r => ({ id: r.id, by: r.mine ? '' : r.name, t: houseTitle(r), s: r.mine ? 'طلب من فلوس ' + r.name : 'طلب من فلوسك', a: r.amount, cur: r.cur, day: at(r).slice(0, 10), k: at(r), wait: !houseSaid(r), hue: giving(r.cat) ? 'lak' : 'alek' })),
    ...houseMsgs().filter(m => housePotted(m) && m.state !== 3).map(m => ({ id: m.id, by: m.mine ? '' : m.name, t: nameFor(m.note) || 'كاش للبيت', s: m.mine ? 'كاش لـ ' + m.name : 'كاش ليك', a: m.amount, cur: m.cur, day: at(m).slice(0, 10), k: at(m), hue: 'k4' }))]
  return out.filter(x => x.day.startsWith(ym)).sort((a, b) => a.day < b.day ? 1 : a.day > b.day ? -1 : a.k < b.k ? 1 : -1)
}
function costsView(l) {
  const [y, m] = today().split('-').map(Number), d = new Date(Date.UTC(y, m - 1 - (S.hm || 0), 1)), all = houseCosts(d.toISOString().slice(0, 7)), names = [...new Set(all.map(x => x.by).filter(Boolean))], who = S.hw != null && (S.hw === '' ? all.some(x => !x.by) : names.includes(S.hw)) ? S.hw : null, list = all.filter(x => who == null || x.by === who), n = S.hs || 30, chip = (v, t) => `<button data-a="hwho" ${v == null ? '' : `data-w="${h(v)}"`} aria-pressed="${v === who}">${h(t)}</button>`; let last = ''
  return `${houseSpend()}${houseShows().length ? '' : `<div class="card list"><button class="row" data-a="hshow">${dot('bill')}<span class="mid"><b>ضيف مصاريفك هنا كمان</b><i>مش ظاهرة لسه. دوس واختار تصنيفاتها</i></span>${ic('next')}</button></div>`}
    ${names.length && all.some(x => !x.by) || names.length > 1 ? `<div class="mons" role="group" aria-label="مصاريف مين">${chip(null, 'الكل')}${chip('', 'مصاريفي')}${names.map(x => chip(x, x)).join('')}</div>` : ''}
    ${list.length ? `<div class="card list">${list.slice(0, n).map(x => `${x.day === last ? '' : `<p class="dayh">${dayAr(last = x.day)}</p>`}<button class="row" data-a="hop" data-id="${h(x.id)}">${av(x.by || l.name || 'أنا', x.by ? faceOf(x.by) : faceMe())}<span class="mid">${byWho(x.by || l.name || 'أنا')}<b class="wrap">${h(x.t)}</b>${whoI(x.w)}${x.s ? `<i>${h(x.s)}</i>` : ''}${x.memo ? `<i class="mm">${ic('memo')}${h(x.memo)}</i>` : ''}${x.wait ? '<i class="wait">مستني الموافقة</i>' : ''}${houseTalks(x.id)}</span><span class="amt">${money(x.a, x.cur, x.wait ? 'k1' : x.hue)}</span></button>`).join('')}${list.length > n ? `<button class="row" data-a="hlist"><span class="mid"><b>اعرض كمان ${list.length - n}</b></span></button>` : ''}</div>` : '<div class="empty"><b>مفيش مصاريف للبيت في الشهر ده</b></div>'}`
}
function houseView() {
  const H = S.house, l = H?.last, top = '<h1>بيتنا</h1>', col = s => `<section class="col">${s}</section>`
  if (!H) return col(`${top}<div class="card doc2"><b>قايمة طلبات واحدة ليك ولأهل بيتك</b><p>كل واحد بيدخل بإيميله ويضيف طلبات، وطلبات الفلوس بتستنى موافقة اللي بيدير المصاريف.</p><p class="why">المشترك بس بيتحفظ على خادم دفتر الحساب. حساباتك بتفضل على جوجل بتاعك، ومحدش بيشوفها غير بموافقتك.</p><button class="btn" data-a="hon">شغّل المشاركة</button></div>`)
  if (!l) return col(`${top}<div class="empty"><b>${H.down ? 'النت مش واصل للمشاركة' : 'بيفتح المشاركة'}</b>${H.down ? '<p>هيجرّب تاني لوحده.</p>' : ''}</div>`)
  const m = houseMember(l), ok = l.links.filter(x => x.ok), inc = l.links.filter(x => !x.ok && x.owner), sent = l.links.find(x => !x.ok && !x.owner), wait = houseWait(), asked = (l.invites || []).filter(v => v.mine)
  if (S.hg) return houseSet(l, m, ok, col)
  if (S.ho) { const s = houseChat(l); if (s) return s; S.ho = null; S.hb = 0 }
  const rest = houseReqs().filter(r => !wait.some(x => x.id === r.id)), cash = houseMsgs().filter(x => x.kind !== 'note' && x.state !== 3).sort((a, b) => b.at - a.at), old = cash.filter(x => x.arc), msgs = S.harc ? cash : cash.filter(x => !x.arc), tab = ok.length && !S.ht ? 0 : 1, need = wait.length + inc.length
  return col(`<div class="bar">${top}<span class="grow"></span><button class="icon" data-a="hgear" aria-label="إعدادات بيتنا">${ic('gear')}</button>${ok.length ? `<button class="icon plus" data-a="hplus" aria-expanded="${!!S.hpl}" aria-label="اطلب أو ابعت">${ic('plus')}</button>` : ''}</div>
    ${ok.length ? `<div class="hplus" ${S.hpl ? '' : 'hidden'}><button class="btn" data-a="hreq" data-k="spend">اطلب مصروف</button><button class="btn soft" data-a="hreq" data-k="debt">ليا فلوس عنده</button><button class="btn soft" data-a="hsend" data-k="cash">ابعت كاش</button><button class="btn soft" data-a="hsend" data-k="note">ابعت ملاحظة</button></div>` : ''}
    ${ok.length ? `<p class="why">${m ? 'بيدير المصاريف: ' : 'مشتركة مع '}${ok.map(x => `${h(x.name)} <span class="here ${S.here?.get(x.id)?.on ? 'live' : ''}" data-here="${h(x.id)}">${houseHere(x.id)}</span>`).join('، ')}</p>` : ''}
    ${H.down ? '<p class="why alek">النت مش واصل للمشاركة. اللي تعمله هيتبعت لوحده</p>' : ''}${l.locked ? `<p class="why alek">فيه حاجات مقفولة مستنية المفتاح. بتظهر لوحدها أول ما البرنامج يتفتح على هاتف ${h(ok.map(x => x.name).join(' أو '))}</p>` : ''}${Lock.odd ? `<button class="card row hs" data-a="hgear">${dot('lock', 'alek')}<span class="mid"><b>مفتاح ${h(Lock.odd)} اتغيّر</b><i>الرسايل الجديدة مستنية موافقتك من الإعدادات</i></span>${ic('next')}</button>` : ''}
    ${(l.invites || []).filter(v => !v.mine).map(inviteCard).join('')}${sosCards(l)}${shareMine(l)}${housePays().map(p => housePayCard(p)).join('')}
    ${ok.length ? `<div class="seg htab">${['مصاريف البيت', 'الطلبات'].map((t, i) => `<label><input type="radio" name="ht" value="${i}" ${i === tab ? 'checked' : ''}><span>${t}${i && need ? `<em aria-label="${need} مستنية موافقتك">${need}</em>` : ''}</span></label>`).join('')}</div>` : ''}
    ${!tab ? costsView(l) : `${inc.map(x => `<div class="card row hq"><span class="mid"><b>طلب مشاركة من ${h(x.name)}</b><i dir="ltr">${h(x.mail)}</i><i>هيضيف طلبات، ويطلب منك مصاريف بموافقتك. مش هيشوف حساباتك</i></span><span class="pair2"><button class="btn" data-a="hacc" data-id="${h(x.id)}">وافق</button><button class="btn soft" data-a="hcut" data-id="${h(x.id)}">ارفض</button></span></div>`).join('')}
    ${wait.length ? `<h2>مستنية موافقتك</h2>${wait.map(r => askRow(r)).join('')}` : ''}
    ${rest.length ? `<h2>الطلبات</h2><div class="card list">${rest.map(r => reqRow(r)).join('')}</div>` : m ? '<div class="empty"><b>لسه ماطلبتش فلوس</b></div>' : ''}
    ${cash.length ? `<h2>الكاش والراتب</h2><div class="card list">${msgs.slice(0, S.hn || 5).map(x => cashRow(x)).join('')}${msgs.length > (S.hn || 5) ? '<button class="row" data-a="hmore"><span class="mid"><b>اعرض كمان</b></span></button>' : ''}${old.length ? `<button class="row" data-a="harcs">${dot('arch')}<span class="mid"><b>${S.harc ? 'اخفي المؤرشف' : 'المؤرشف: ' + count(old.length, 'عملية واحدة', 'عمليتين', 'عمليات', 'عملية')}</b></span></button>` : ''}</div>` : ''}
    ${ok.filter(x => x.owner && !housePays().some(p => p.id === x.id)).map(x => `<div class="card list"><button class="row" data-a="hpay" data-k="set" data-id="${h(x.id)}">${dot('date')}<span class="mid"><b>حدد راتب لـ ${h(x.name)}</b><i>البرنامج بيفكّرك في ميعاده كل شهر</i></span>${ic('next')}</button></div>`).join('')}
    ${ok.some(x => x.owner) ? `<div class="card list">${ok.filter(x => x.owner).map(shareRow).join('')}</div>` : ''}
    ${ok.length ? `<div class="card list"><button class="row" data-a="view" data-v="shop">${dot('cart')}<span class="mid"><b>طلبات السوق</b><i>${h(D.items.filter(x => !x.state).map(x => x.name).join('، ')) || 'مفيش طلبات دلوقتي'}</i></span>${ic('next')}</button></div>`
      : sent ? `<div class="card row hq"><span class="mid"><b>مستني الموافقة</b><i dir="ltr">${h(sent.mail)}</i><i>لازم يفتح «بيتنا» عنده ويوافق</i></span><span class="pair2"><button class="btn soft" data-a="hcut" data-id="${h(sent.id)}">الغي الطلب</button></span></div>`
      : `${asked.length ? `<div class="card list">${asked.map(inviteRow).join('')}</div>` : ''}<div class="card doc2"><b>مين بيدير المصاريف؟</b><p>اللي بيديرها بيدعي الباقيين ويوافق على طلباتهم. وكل واحد بيفتح البرنامج بإيميله هو، وإيميلك إنت <bdi dir="ltr">${h(l.me)}</bdi></p><button class="btn" data-a="hinvite">${asked.length ? 'ادعي حد كمان' : 'أنا، وعايز أدعي حد'}</button>${asked.length ? '' : '<button class="btn soft" data-a="hjoin">حد تاني، ابعتله طلب</button>'}</div>`}`}`)
}
/** فلوس وصلتك من البيت: نافذة برنّة الفلوس (CameCard في House.kt) */
const cameOf = id => { const k = id.replace(/^(cash|ask)-/, ''), l = S.house?.last, m = l?.msgs?.find(m => m.id === k), r = l?.reqs?.find(r => r.id === k); return m ? [m.note || 'مصاريف البيت', m.name] : r ? [houseTitle(r) + (r.reply ? '، الرد: ' + r.reply : ''), r.name] : ['مصاريف البيت', ''] }
function houseCame() {
  const id = S.house?.came?.find(i => S.rows.get(i)?.x === 0), t = id && D?.txm.get(id); let e = $('#came'); if (!t || !S.ready) { if (e) e.remove(); return } if (e?.dataset.id === id) return
  if (!e) { e = Object.assign(document.createElement('div'), { id: 'came' }); e.setAttribute('role', 'alertdialog'); e.setAttribute('aria-labelledby', 'came-t'); document.body.append(e) }
  const [what, who] = cameOf(id), a = D.accts.find(a => a.name === t.method), M = houseMates().find(m => m[1] === who); e.dataset.id = id
  e.innerHTML = `<p id="came-t">${who ? av(who) : ''}<b>وصلك فلوس${who ? ' من ' + h(who) : ''}</b><i>${timeAr(t.time)}</i></p><div class="cin"><span class="coin">${ic('cash')}</span><small>تم إضافة</small>${money(t.amount, t.cur, 'huge')}<b>${h(what)}</b></div>${a ? `<p class="ln"><span>رصيد ${h(shown(a))} دلوقتي</span>${cash(a.has, a.cur)}</p>` : ''}<div class="pair2"><button class="btn" data-a="came" data-id="${h(id)}">تمام</button>${M ? `<button class="btn soft" data-a="came" data-id="${h(id)}" data-to="${h(M[0])}">راسل ${h(who)}</button>` : ''}</div>`
  if (!document.hidden) new Audio('cash.wav').play().catch(() => { }) // المتصفح بيسكت لحد أول دوسة في الصفحة
}
/** الراتب سطر واحد فوق في «بيتنا»، والدوسة بتفتح محادثته (open). والزرار بيظهر لما ييجي عليه الدور (PayCard في House.kt) */
function housePayCard(p, open = true) {
  const left = day(p.due) - day(today()), way = payWay(p), g = houseGot().find(m => m.id === p.msg), hot = way || left <= 0, t = open ? 'button' : 'span', b = (k, t, c = '') => `<button class="btn ${c}" data-a="hpay" data-k="${k}" data-id="${h(p.id)}">${t}</button>`
  const act = way && p.mine ? b('back', 'رجّعه', 'soft') : g ? b('got', 'وصل') + b('no', 'لسه ماوصلش', 'soft') : hot && !way ? (p.mine ? b('send', 'ابعت الراتب') : b('ask', 'اطلب الراتب')) : ''
  return `<div class="card row hq pay ${hot ? 'hot' : ''}">${dot('date')}<${t} class="mid" ${open ? `data-a="hop" data-id="${h(p.id)}"` : ''}><b>${h(payName(p))}</b><i class="${hot ? 'wait' : ''}">${way ? (p.mine ? `اتبعت، ومستني «وصل» من ${h(p.name)}` : `${h(p.name)} بعت الراتب. وصل؟`) : !left ? 'ميعاده النهاردة' : left < 0 ? 'ميعاده فات من ' + daysAr(-left) : `باقي على نزول الراتب ${daysAr(left)}، يوم ${+p.due.slice(8)} ${MONTHS[+p.due.slice(5, 7) - 1]}`}</i>${open ? houseTalks(p.id) : ''}</${t}><span class="amt">${money(g?.amount ?? p.amount)}</span>${p.mine ? `<button class="icon dim" data-a="hpay" data-k="set" data-id="${h(p.id)}" aria-label="عدّل الراتب">${ic('pen')}</button>` : ''}${act ? `<span class="pair2">${act}</span>` : ''}</div>`
}
function housePay(k, id) {
  const p = housePays().find(p => p.id === id), g = p && houseGot().find(m => m.id === p.msg), name = p?.name || houseMates().find(x => x[0] === id)?.[1] || ''
  if (k === 'back') return houseDo({ do: 'back', id: p.msg })
  if (k === 'ask') { houseDo({ do: 'msg', id: crypto.randomUUID(), to: id, kind: 'note', note: 'ميعاد الراتب جه' }); return toast('الطلب اتبعت لـ ' + name) }
  if (k === 'no') { houseSay(g.id, 'الراتب لسه ماوصلش'); return toast(`قلنا لـ ${name} إنه لسه ماوصلش`) }
  draft = { hk: k, hid: id }
  const src = `<label class="f"><span>${k === 'send' ? 'هتدفعه من' : 'وصلك على'}</span><select name="src"><option value="">من غير رصيد</option>${D.accts.filter(a => (a.cur || 'EGP') === 'EGP').map(a => `<option value="${h(a.id)}" ${a.id === 'acct-cash' ? 'selected' : ''}>${h(shown(a))}</option>`).join('')}</select></label>`, amt = fld('amount', 'المبلغ', p ? fmt(p.amount).replace(/,/g, '') : '', 'required autofocus')
  open2(k === 'set' ? `<h2>راتب ${h(name)}</h2>${amt}<label class="f"><span>بينزل يوم كام في الشهر؟</span><input name="day" type="number" min="1" max="31" required value="${+p?.day || 1}"></label>${p && !payWay(p) && p.due > today() ? `<button type="button" class="btn soft" data-a="hpay" data-k="send" data-id="${h(id)}">ابعته بدري</button>` : ''}${p ? '<button class="btn soft" value="h-payx" formnovalidate>شيل الراتب</button>' : ''}${houseFoot('h-pay', 'احفظ')}`
    : k === 'send' ? `<h2>ابعت الراتب لـ ${h(name)}</h2>${amt}${src}<p class="why">البرنامج مابيحوّلش فلوس. حوّلها أو سلّمها بنفسك، وهتتخصم هنا لما ييجي «وصل» من ${h(name)}</p>${houseFoot('h-pay', 'بعت الراتب')}`
    : `<h2>الراتب وصل</h2><p class="ln"><span>${h(g.note)}</span>${money(g.amount)}</p>${src}<p class="why">بيتضاف على رصيدك، وبيتخصم من رصيد ${h(name)}</p>${houseFoot('h-pay', 'وصل')}`)
}
const b64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(f) })
const houseFoot = (v, l) => `<div class="foot"><button class="btn" value="${v}">${l}</button><button class="btn soft" value="" formnovalidate>إلغاء</button></div>`
const houseOn = () => open2(`<h2>اسمك اللي هيظهر عندهم</h2><label class="f"><span>الاسم</span><input name="name" required maxlength="30" autocomplete="off" value="${h(S.house?.last?.name || '')}" autofocus></label>${houseFoot('h-on', S.house ? 'احفظ' : 'شغّل المشاركة')}`)
const houseJoin = () => open2(`<h2>إيميل اللي بيدير المصاريف</h2><label class="f"><span>الإيميل</span><input name="mail" type="email" dir="ltr" required maxlength="120" autocomplete="off" autofocus></label><p class="why">هيوافق من «بيتنا» عنده. بعدها قايمة الطلبات بتبقى واحدة</p>${houseFoot('h-join', 'ابعت الطلب')}`)
const houseCut = id => { const x = S.house?.last?.links.find(x => x.id === id); if (!x) return; if (!x.ok) return houseDo({ do: 'cut', id }); draft = { hid: id }; open2(`<h2>${x.owner ? 'تشيل ' + h(x.name) + ' من المشاركة؟' : 'تخرج من المشاركة؟'}</h2><p class="why">القايمة هتفضل عند كل واحد، بس مش هتتحدّث مع التاني. طلبات الفلوس اللي مستنية بتتلغي، واللي اتوافق عليه زي ما هو</p>${houseFoot('h-cut', x.owner ? 'شيله' : 'اخرج')}`) }
const houseOff = () => open2(`<h2>تقفل المشاركة؟</h2><p class="why">${!houseMember(S.house?.last) && S.house?.last?.size > 1 ? 'كل المشتركين هيخرجوا، والمشترك' : 'المشترك'} هيتمسح من الخادم، والقايمة وحساباتك هتفضل عندك</p>${houseFoot('h-off', 'اقفلها')}`)
const houseCats = sel => `<label class="f" data-k="hcat"><span>التصنيف</span><select name="hcat">${D.cats.filter(c => !c.income).map(c => `<option value="${h(c.id)}" ${c.id === sel ? 'selected' : ''}>${h(c.name)}</option>`).join('')}</select></label>`
const houseCat = id => D.cat.has(id) && !D.cat.get(id).income ? id : ['cat-basket', 'cat-tag'].find(c => D.cat.has(c)) || ''
/** ينفع تبعتلهم طلب فلوس */
const houseMates = () => (S.house?.last?.links || []).filter(x => x.ok).map(x => [x.id, x.name || x.mail])
function houseAsk(to, debt, amount, cur, cat, note) { houseDo({ do: 'req', id: crypto.randomUUID(), to, kind: debt ? 'debt' : 'spend', amount, cur, cat: debt ? '' : cat, note: note.slice(0, 120) }); toast(`الطلب اتبعت لـ ${houseMates().find(x => x[0] === to)?.[1] || ''}، ومستني الموافقة`) }
function houseReq(k, r) { draft = { hk: k, he: r }; open2(`<h2>${r ? 'عدّل الطلب' : k === 'debt' ? 'ليا فلوس عنده' : 'اطلب مصروف للبيت'}</h2>${!r && houseMates().length > 1 ? `<label class="f"><span>من مين؟</span><select name="to">${houseMates().map(([i, n]) => `<option value="${h(i)}">${h(n)}</option>`).join('')}</select></label>` : ''}${fld('amount', 'المبلغ', r ? fmt(r.amount).replace(/,/g, '') : '', 'required autofocus')}${k === 'debt' ? '' : houseCats(houseCat(r?.cat || ''))}<label class="f"><span>${k === 'debt' ? 'بتاعت إيه؟' : 'في إيه؟ اختياري'}</span><input name="note" maxlength="120" autocomplete="off" value="${h(r?.note || '')}"></label><p class="why">${r ? `بيستنى موافقة ${h(r.name)}${r.state === 1 || r.prev > 0 ? ' تاني، والمبلغ القديم محسوب لحد ما يوافق' : ''}` : k === 'debt' ? 'بتتسجل عليه بعد ما يوافق' : `بيتخصم من رصيده بعد ما يوافق، وبيتضاف على «${h(potName())}» عندك`}</p>${houseFoot('h-req', r ? 'احفظ التعديل' : 'ابعت الطلب')}`) }
const houseDel = id => { const r = houseReqs().find(r => r.id === id); if (!r) return; draft = { hid: id }; open2(`<h2>${r.prev > 0 ? 'تلغي التعديل؟' : 'تمسح الطلب نهائي؟'}</h2><p class="why">${r.prev > 0 ? `الطلب هيرجع ${fmt(r.prev)} زي ما اتوافق عليه` : `${h(houseTitle(r))}، ${fmt(r.amount)}. هيتمسح من عندك ومن عند ${h(r.name)}`}</p>${houseFoot('h-del', r.prev > 0 ? 'الغي التعديل' : 'امسحه')}`) }
/** تصنيفات مصاريفي اللي تظهر عند أهل البيت */
const houseShow = () => { const on = houseShows(), box = (v, n) => `<label class="chk"><input type="checkbox" name="show" value="${h(v)}" ${on.includes(v) ? 'checked' : ''}><span>${h(n)}</span></label>`
  open2(`<h2>مصاريفك اللي تظهر عندهم</h2><p class="why">بيشوفوا المبلغ والتصنيف والملاحظة واليوم. الأرصدة والديون والرسايل مابتظهرش</p>${box('*', 'كل المصاريف، وأي تصنيف جديد')}<div class="shows">${D.cats.filter(c => !c.income && c.id !== 'cat-cashfee').map(c => box(c.id, c.name)).join('')}</div>${houseFoot('h-show', 'احفظ')}`) }
/** كاش أو ملاحظة لحد في البيت */
function houseSend(k) { const M = houseMates(), one = M.length === 1 ? ' لـ ' + h(M[0][1]) : '', l = D.accts.filter(a => (a.cur || 'EGP') === 'EGP'); draft = { hk: k }
  open2(`<h2>${k === 'cash' ? 'ابعت كاش' : 'ابعت ملاحظة'}${one}</h2>${M.length > 1 ? `<label class="f"><span>لمين؟</span><select name="to">${M.map(([i, n]) => `<option value="${h(i)}">${h(n)}</option>`).join('')}</select></label>` : ''}${k === 'cash'
    ? `${fld('amount', 'المبلغ', '', 'required autofocus')}<label class="f"><span>تتخصم من</span><select name="src"><option value="">من غير رصيد</option>${l.map(a => `<option value="${h(a.id)}" ${a.id === 'acct-cash' ? 'selected' : ''}>${h(shown(a))}</option>`).join('')}</select></label>${houseCats(houseCat(''))}<label class="f"><span>لإيه؟ اختياري</span><input name="note" maxlength="200" autocomplete="off"></label><p class="why">بيتسجل مصروف عندك، وبيتضاف على «مصاريف بيتنا» هناك على طول</p>`
    : '<label class="f"><span>الملاحظة</span><textarea name="note" rows="3" maxlength="1000" required autofocus></textarea></label>'}${houseFoot('h-send', 'ابعت')}`) }
const houseNo = id => { const r = houseCan(id); if (!r) return; draft = { hid: id }; open2(`<h2>ترفض طلب ${h(r.name)}؟</h2><p class="ln"><span>${h(houseTitle(r))}</span>${money(r.amount, r.cur)}</p><label class="f"><span>السبب، اختياري</span><input name="re" maxlength="200" autocomplete="off"></label>${houseFoot('h-no', 'ارفض')}`) }
/** الموافقة: تقدر تغيّر الرصيد والتصنيف والشخص قبل ما تتسجل */
function houseOk(id) {
  const r = houseCan(id); if (!r) return; draft = { hid: id }; const t = r.prev > 0 && S.rows.get('req-' + r.id)?.x === 0 ? S.rows.get('req-' + r.id).j : null
  const l = D.accts.filter(a => (a.cur || 'EGP') === r.cur), n = norm(r.name), who = [...D.people.values()].find(p => p.house === r.by) || [...D.people.values()].find(p => norm(p.name) === n)
  open2(`<h2>${h(houseTitle(r))}</h2><p class="ln"><span>طلب ${h(r.name)}</span>${money(r.amount, r.cur)}</p>${t ? `<p class="why">تعديل على ${fmt(t.amount)}. الحركة بتتغيّر مكانها، بنفس يومها ورصيدها</p>${r.kind === 'debt' ? '' : houseCats(houseCat(r.cat))}` : r.kind === 'debt'
    ? `<label class="f"><span>تتسجل عليك لمين؟</span><select name="who">${who ? '' : `<option value="+">${h(r.name)}، اسم جديد</option>`}${[...D.people.values()].sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(p => `<option value="${h(p.id)}" ${p === who ? 'selected' : ''}>${h(p.name.trim())}</option>`).join('')}</select></label><p class="why">هتبقى عليك في الديون. الأرصدة مش هتتغيّر</p>`
    : `<label class="f"><span>تتخصم من</span><select name="src"><option value="">من غير رصيد</option>${l.map(a => `<option value="${h(a.id)}" ${a.id === 'acct-cash' ? 'selected' : ''}>${h(shown(a))}</option>`).join('')}</select></label>${houseCats(houseCat(r.cat))}`}<label class="f"><span>رد لـ ${h(r.name)}، اختياري</span><input name="re" maxlength="200" autocomplete="off"></label>${houseFoot('h-ok', t ? 'وافق على التعديل' : 'وافق وسجّلها')}`)
}
function houseSave(v, F) {
  if (v === 'h-on') { const name = F.name.value.trim(); if (!name) return false; const first = !S.house, pic = live('profile').pic; if (first) S.house = { mail: S.mail, key: null, last: null, q: [], at: 0 }; houseDo({ do: 'name', name }); if (first && pic) houseDo({ do: 'face', pic }); if (live('family').me && live('family').me !== name) put([['family', 'key', { ...live('family'), me: name }]]); houseFlag(true) }
  if (v === 'h-kin') { const s = F.role.value.trim(); houseDo({ do: 'role', id: draft.hid, role: s }); toast(s ? 'القرابة اتحفظت' : 'القرابة اتشالت') }
  if (v === 'h-fix') { const m = houseMsgs().find(m => m.id === draft.hid), note = F.note.value.trim(); if (!m || note === m.note) return; if (!note && !m.pic) { toast('اكتب الرسالة'); return false } houseDo({ do: 'fix', id: m.id, note, t: Date.now() }); toast('الرسالة اتعدّلت') }
  if (v === 'h-dm') { houseDo({ do: 'del', id: draft.hid }); toast('الرسالة اتمسحت') }
  if (v === 'h-wipe') { const op = S.ho, b = S.hb || 0, t = houseEnd(op, b); S.hb = 0; if (t) houseWhole(op, 'del', 0, b, t); toast('المحادثة اتمسحت') }
  if (v === 'h-invite') { houseDo({ do: 'invite', mail: F.mail.value.trim(), part: F.part.value }); toast('الدعوة اتبعتت') }
  if (v === 'h-part') { houseDo({ do: 'part', id: draft.hid, part: F.part.value }); toast('الدور اتغيّر') }
  if (v === 'h-join') houseDo({ do: 'link', mail: F.mail.value.trim() })
  if (v === 'h-payx') { houseDo({ do: 'pay', id: draft.hid, amount: 0 }); toast('الراتب اتشال') }
  if (v === 'h-pay') { const k = draft.hk, p = housePays().find(p => p.id === draft.hid), a = D.acct.get(F.src?.value), amount = F.amount ? calc(F.amount.value) : 0
    if (k !== 'got' && (!(amount > 0) || amount > 1e11)) { toast('اكتب المبلغ'); return false }
    if (k === 'set') { const d = +F.day.value; houseDo({ do: 'pay', id: draft.hid, amount, day: d, next: p?.day === d ? p.next : payNext(d, today(), p?.next || '') }); toast('الراتب اتحفظ') }
    if (k === 'send' && p && !payWay(p)) { houseDo({ do: 'msg', id: p.msg, to: p.id, kind: 'salary', amount, src: a?.name || '', note: 'راتب شهر ' + MONTHS[+p.due.slice(5, 7) - 1] }); toast(`بعت الراتب لـ ${p.name}${a ? '، وهيتخصم من ' + shown(a) : ''} لما ييجي «وصل»`, 'تراجع', () => houseDo({ do: 'back', id: p.msg })) }
    if (k === 'got') { const g = houseGot().find(m => m.id === p?.msg); if (!g) return; const now = today() + 'T' + hms(), sal = D.cat.get('cat-salary')?.income ? 'cat-salary' : 'cat-housecash', out = []; S.house.q.push({ do: 'paid', id: g.id }); houseKeep()
      if (payKnown(g.amount, a?.name, today(), [INCOME, TOOK])) toast('الراتب متسجل عندك من رسالته، ومااتضافش تاني')
      else { if (!D.cat.has(sal)) out.push([sal, 'cat', { name: 'كاش من البيت', icon: 'cash', income: true, budget: 0, sort: 92 }])
        if (a?.id === 'acct-cash' && !a.at) { const { id: _, ...d } = ACCTS[0]; out.push([a.id, 'acct', { ...(S.rows.get(a.id)?.j || d), bal: 0, at: stamp(Date.now() - 60000) }]) }
        out.push(payTxRow('cash-' + g.id, INCOME, sal, g, a?.name || '', now, `${g.note} من ${g.name}`)); put(out); toast('الراتب اتضاف' + (a ? ' على ' + shown(a) : '')) }
      render(); houseRun(true) } }
  if (v === 'h-sosx') { houseDo({ do: 'sos', id: S.house.last.sos.link, days: 0 }); toast('الطوارئ اتقفلت، والنسخة اتمسحت') }
  if (v === 'h-sos') { const n = +F.days.value; if (!(n >= 3 && n <= 365)) { toast('من تلات أيام لحد سنة'); return false } houseDo({ do: 'sos', id: F.to?.value || S.house.last.links.find(x => x.ok).id, days: n }); toast('اتحفظت') }
  if (v === 'h-cut') houseDo({ do: 'cut', id: draft.hid })
  if (v === 'h-off') { const H = S.house; if (H?.key) housePost({ op: 'off', key: H.key }).then(() => { if (S.house === H) S.house = null; houseKeep(); houseFlag(false); render(); toast('المشاركة اتقفلت') }, () => toast('النت مش واصل، جرّب تاني')); else { S.house = null; houseKeep(); render() } }
  if (v === 'h-req') { const amount = calc(F.amount.value), note = F.note.value.trim(), debt = draft.hk === 'debt'; if (!(amount > 0) || amount > 1e11 || (debt && !note)) { toast(amount > 0 && debt && !note ? 'اكتب بتاعت إيه' : 'اكتب المبلغ'); return false }
    if (draft.he) { const r = draft.he, cat = debt ? '' : F.hcat?.value || ''; if (amount === r.amount && note === r.note && (debt || cat === r.cat)) return; houseDo({ do: 'edit', id: r.id, amount, cat, note }); toast(r.state === 1 || r.prev > 0 ? `التعديل اتبعت لـ ${r.name}، والقديم محسوب لحد ما يوافق` : 'الطلب اتعدّل، ومستني الموافقة'); return }
    houseAsk(F.to?.value || houseMates()[0]?.[0] || '', debt, amount, 'EGP', F.hcat?.value || '', note) }
  if (v === 'h-show') { const l = [...document.querySelectorAll('#dlg [name=show]:checked')].map(x => x.value), cats = l.includes('*') ? ['*'] : l; houseDo({ do: 'show', cats }); toast(cats.length ? 'اتحفظ. بيظهر من أول الشهر اللي قبل اللي فات' : 'مصاريفك مابقتش تظهر عندهم') }
  if (v === 'h-del') { houseDo({ do: 'undo', id: draft.hid }); toast('الطلب اتمسح') }
  if (v === 'h-gx') { houseDo({ do: 'view', id: draft.hid, on: 0 }); return void toast('حساباتك اتقفلت') }
  if (v === 'h-no') { const id = draft.hid, r = houseCan(id); if (!r) return; const yes = !r.prev && houseSaid(r) === 1, t = yes && S.rows.get('req-' + id)?.x === 0 ? S.rows.get('req-' + id).j : null; S.house.q.push({ do: 'answer', id, state: 2, a: r.amount, re: F.re.value.trim() }); houseKeep(); if (t) put([['req-' + id, 'tx', t, true]]); render(); houseRun(true)
    if (r.prev > 0) toast('اترفض التعديل، والقديم زي ما هو'); else toast(t ? `اترفض، و${fmt(t.amount)} رجعت زي ما كانت` : 'اترفض الطلب', 'تراجع', () => { if (t) put([['req-' + id, 'tx', t]]); houseDo({ do: 'answer', id, state: yes ? 1 : 0, a: r.amount, re: yes ? r.reply || '' : '' }) }) }
  if (v === 'h-send') { const to = F.to?.value || houseMates()[0]?.[0] || '', who = houseMates().find(x => x[0] === to)?.[1] || '', note = F.note.value.trim(), id = crypto.randomUUID()
    if (draft.hk === 'note') { if (!note) { toast('اكتب الملاحظة'); return false } houseDo({ do: 'msg', id, to, kind: 'note', note }); toast('الملاحظة اتبعتت'); return }
    const amount = calc(F.amount.value), a = D.acct.get(F.src.value); if (!(amount > 0) || amount > 1e11) { toast('اكتب المبلغ'); return false }
    const out = [['sent-' + id, 'tx', { kind: SPEND, person: null, cat: F.hcat.value, amount, cur: 'EGP', date: today(), time: hms(), note: ['كاش لـ ' + who, note].filter(Boolean).join('، '), method: a?.name || '', to: '', pair: null, photo: false, due: null }]], undo = undoOf(out)
    S.house.q.push({ do: 'msg', id, to, kind: 'cash', amount, note }); houseKeep(); put(out); houseRun(true)
    toast(`اتبعت لـ ${who}${a ? '، واتخصم من ' + shown(a) : ''}`, 'تراجع', () => { S.house?.q.push({ do: 'back', id }); houseKeep(); put(undo); houseRun(true) }) }
  if (v === 'h-ok') {
    const r = houseCan(draft.hid); if (!r) return; const no = houseSaid(r) === 2
    const re = F.re.value.trim(), id = 'req-' + r.id, out = [], base = { cur: r.cur, amount: r.amount, date: today(), time: hms(), note: [r.note, 'طلب ' + r.name, re].filter(Boolean).join('، '), to: '', pair: null, photo: false, due: null }, t = r.prev > 0 && S.rows.get(id)?.x === 0 ? S.rows.get(id).j : null
    if (t) out.push([id, 'tx', { ...t, amount: r.amount, note: base.note, ...(r.kind === 'debt' ? {} : { cat: F.hcat.value }) }])
    else if (r.kind === 'debt') { let who = F.who.value; if (who === '+') { who = crypto.randomUUID(); out.push([who, 'person', { name: r.name, phone: '', group: '', note: '', limit: 0, created: today(), waEvery: '', waDay: 0 }]) } out.push([id, 'tx', { ...base, kind: TOOK, person: who, cat: null, method: '' }]) }
    else out.push([id, 'tx', { ...base, kind: SPEND, person: null, cat: F.hcat.value, method: D.acct.get(F.src.value)?.name || '' }])
    const undo = undoOf(out); S.house.q.push({ do: 'answer', id: r.id, state: 1, a: r.amount, re }); houseKeep(); put(out); houseRun(true)
    toast(t ? `الحركة اتعدّلت لـ ${fmt(r.amount)}` : r.kind === 'debt' ? 'اتسجلت، ' + standing(D.txm.get(id)?.person, r.cur) : F.src.value ? 'اتسجلت، واتخصمت من ' + shown(D.acct.get(F.src.value)) : 'اتسجلت', 'تراجع', () => { S.house?.q.push({ do: 'answer', id: r.id, state: no ? 2 : 0 }); houseKeep(); put(undo); houseRun(true) })
  }
}
/** فترة التقرير: شهر أو 3 أو 6 أو سنة بالأسهم، أو من يوم ليوم */
function span() {
  const n = S.per, last = stamp(D.inbox[0]?.at || Date.now()).slice(0, 7)
  if (n < 0) { const a = S.day || stamp(D.inbox[0]?.at || Date.now()).slice(0, 10); return { lo: a, hi: a } }
  if (!n) { const a = S.from || stamp(D.inbox.at(-1)?.at || Date.now()).slice(0, 10), b = S.to || today(); return a <= b ? { lo: a, hi: b } : { lo: b, hi: a } }
  const st = k => { const [y, m] = k.split('-').map(Number); return `${y}-${p2(Math.floor((m - 1) / n) * n + 1)}` }, pk = S.pk = st(S.pk || last), [y, m] = pk.split('-').map(Number)
  return { lo: pk + '-01', hi: `${y}-${p2(m + n - 1)}-31`, next: pk < st(today().slice(0, 7)), title: n === 1 ? `${MONTHS[m - 1]} ${y}` : n === 3 ? `${QUARTERS[(m - 1) / 3]} ${y}` : n === 6 ? `${m === 1 ? 'النص الأول' : 'النص التاني'} ${y}` : `سنة ${y}` }
}
const msgRow = p => { const a = D.acct.get(p.acct), s = stamp(p.at), wait = p.state === 0 && !txOf(p)
  return `<button class="row ${p.state === 2 ? '' : 'hue ' + (p.dir > 0 ? 'h-1' : 'hx')}" data-a="msg" data-id="${h(p.id)}">${arrow(p.dir > 0 ? TOOK : GAVE)}<span class="mid"><b>${h(party(p))}</b><i>${h(`${dayAr(s.slice(0, 10))}، ${timeAr(s.slice(11))}، ${a ? shown(a) : p.src}`)}</i><i class="${wait ? 'wait' : ''}">${h(became(p))}</i><small class="sms">${ic('sms')}<span>${h(p.text || '')}</span></small></span><span class="amt">${money(p.amount, p.cur, p.dir > 0 ? 'lak' : 'alek')}</span></button>` }
// «حسب الرقم» و«حسب المبلغ» (repeats في Core.kt): كارت لكل رقم أو مبلغ اتكرر في الفلتر ده، بعدد عملياته واللي وصلك وخرج منك، والمستنية منه تتسجل في تصنيف واحد
let joins = new Map()
function joinList(l) {
  const key = S.mg === 'num' ? p => numberOf(p) || norm(p.who || '').trim() : p => `${p.cur || 'EGP'}:${p.amount}`, g = new Map()
  for (const p of l) { const k = !p.chat && key(p); if (k) (g.get(k) || g.set(k, []).get(k)).push(p) }
  const gs = [...g].filter(([, v]) => v.length > 1).map(([k, v]) => [k, v.sort((a, b) => b.at - a.at)]).sort((a, b) => b[1].length - a[1].length || b[1][0].at - a[1][0].at), n = S.mn / 5
  joins = new Map(gs.map(([k, v]) => [S.mg + ':' + k, v]))
  return gs.slice(0, n).map(([k, v]) => joinCard(k, v)).join('') + (gs.length > n ? `<button class="btn soft" data-a="mmore">اعرض ${count(Math.min(30, gs.length - n), 'مجموعة كمان', 'مجموعتين كمان', 'مجموعات كمان', 'مجموعة كمان')}</button>` : '')
    || `<div class="empty"><b>مفيش تكرار هنا</b><p>${S.mg === 'num' ? 'مفيش رقم ولا اسم ليه أكتر من رسالة في الفترة دي.' : 'مفيش مبلغ اتكرر في الفترة دي.'}</p></div>`
}
/** العمليات نفسها بتترسم لما الكارت يتفتح بس، عشان مية مجموعة ماتتقلش الصفحة */
const joinCard = (k, v) => {
  const id = S.mg + ':' + k, who = v.find(p => p.who)?.who, ph = /^\d+$/.test(k) ? waPhone(k) : '', name = S.mg === 'amt' ? '' : ph ? nameOf(k) || who || k : who || k
  const c = counted(v).filter(p => (p.cur || 'EGP') === 'EGP'), sum = d => c.reduce((x, p) => x + (p.dir === d ? p.amount : 0), 0), inn = sum(1), out = sum(-1), net = inn - out
  const wait = v.filter(p => p.state === 0 && !txOf(p)), ok = wait.filter(bulkOk), dirs = [1, -1].map(d => [d, ok.filter(p => p.dir === d)]).filter(([, x]) => x.length), ids = x => h(x.map(p => p.id).join(','))
  return `<div class="card mgrp"><button type="button" class="mhead" data-a="mopen" data-g="${h(id)}" aria-expanded="${S.mo.has(id)}"><span class="mid"><b>${S.mg === 'amt' ? money(v[0].amount, v[0].cur || 'EGP') : `<bdi>${h(name)}</bdi>`}</b><i>${h([ph && name !== k ? k : '', count(v.length, 'عملية واحدة', 'عمليتين', 'عمليات', 'عملية'), 'آخرها ' + dayAr(stamp(v[0].at).slice(0, 10))].filter(Boolean).join('، '))}</i></span>${ic('down')}</button>
    <div class="three"><div><span>وصلك</span>${money(inn, 'EGP', 'lak')}</div><div><span>خرج منك</span>${money(out, 'EGP', 'alek')}</div><div><span>الفرق</span>${cash(net, 'EGP', net < 0 ? 'alek' : 'lak')}</div></div>
    ${wait.length ? `<div class="mwait"><b>${count(wait.length, 'رسالة مستنية قرارك', 'رسالتين مستنيين قرارك', 'رسايل مستنية قرارك', 'رسالة مستنية قرارك')}</b><div class="opts">${dirs.map(([d, x]) => `<button type="button" class="btn" data-a="mall" data-d="${d}" data-ids="${ids(x)}">${dirs.length > 1 ? d > 0 ? 'سجّل اللي وصلك' : 'سجّل اللي خرج منك' : 'سجّل الكل'} (${x.length})</button>`).join('')}<button type="button" class="btn soft" data-a="mskip" data-ids="${ids(wait)}">تخطّى دول</button></div>${ok.length < wait.length ? `<small>${ok.length ? 'اللي محتاج قرارك لوحده هيفضل مستني' : 'كل واحدة محتاجة قرارك لوحدها'}</small>` : ''}</div>` : ''}
    <div class="card list cards">${S.mo.has(id) ? v.map(msgRow).join('') : ''}</div></div>`
}
// كذا رسالة مستنية في تصنيف واحد (asCat في Inbox.kt): نفس الحركة اللي rec كانت هتحضّرها لكل رسالة، بوقتها، فرصيدك مابيتغيّرش
function recAll(ps, c) {
  const k = c.income ? INCOME : SPEND, old = ps.map(({ id, ...j }) => [id, 'inbox', j])
  const txs = ps.map(p => payTx(p, k, c.id)), fees = payFees(ps)
  put([...(fees.length ? feeCat() : []), ...txs, ...fees, ...old.map(([i, t, j]) => [i, t, { ...j, state: 1 }])])
  toast(`اتسجلت ${count(ps.length, 'معاملة', 'معاملتين', 'معاملات', 'معاملة')} في ${c.name}`, 'تراجع', () => put([...old, ...[...txs, ...fees].map(([i, t, j]) => [i, t, j, true])]))
}
/** الحركة اللي رسالة بتبقاها لما تتسجل في تصنيف (tx في Inbox.kt): بوقتها ومن رصيدها، فرصيدك مابيتغيّرش */
const payTx = (p, k, cat, more = {}) => { const s = stamp(p.at)
  return ['pay-' + p.id, 'tx', { kind: k, person: null, cat, amount: payNet(p), cur: p.cur || 'EGP', date: s.slice(0, 10), time: s.slice(11), note: noteOf(p), method: D.acct.get(p.acct)?.name || (p.what === 'شحن' ? p.src : ''), to: '', pair: null, photo: false, due: null, sms: p.text, ...more }] }
// رسوم إنستاباي أو مصاريف الخدمة جنب كل رسالة (done في Inbox.kt)
const payFees = ps => ps.filter(p => payFee(p) || payExtra(p)).map(p => feeRow(p, 'pay-' + p.id, ...stamp(p.at).split('T')))
/** ترتيب الاسترداد (refKey وgapMin في Core.kt): نفس المبلغ في نفس اليوم ومن رصيد تاني الأول، وبعدين الأقرب بالدقيقة */
const gapMin = (d, t, d2, t2) => { const at = (d, t) => Date.parse(d) / 6e4 + (/^\d+:\d+/.test(t || '') ? +t.split(':')[0] * 60 + +t.split(':')[1] : 720); return Math.abs(at(d, t) - at(d2, t2)) }
const refKey = (tier, same, other, gap) => (tier === 0 && same && other ? 0 : tier + 1) * 1e9 + gap
/** العمليات اللي [p] ممكن تكون استردادها (refundable في Inbox.kt): حركات من النوع العكسي لسه مارجعتش كلها، ورسايل مستنية أو متخطّية عكس اتجاهها، بنفس المبلغ أو الباقي منها، قبلها أو بعدها. الأقرب الأول، والبحث بيدوّر في أي عملية */
function rfdList(p) {
  const sk = seek(S.rq), k = p.dir > 0 ? SPEND : INCOME, amt = payNet(p), [day, time] = stamp(p.at).split('T'), on = D.acct.get(p.acct)?.name || '', self = 'pay-' + p.id, cur = p.cur || 'EGP', back = new Map()
  for (const t of D.txs) if (t.id !== self && orig(t)) back.set(t.refund, (back.get(t.refund) || 0) + t.amount)
  const was = t => back.get(t.id) || 0, near = d => !S.rfast || d === day
  // بنفس المبلغ الأول، وبعدين الأكبر (استرداد جزئي)، وبعدين الأصغر، وكل واحدة بالأقرب في التاريخ. من أي مصدر
  const fit = t => { const r = t.amount - was(t); return r === amt || t.amount === amt ? 0 : r > amt ? 1 : 2 }
  const ts = D.txs.filter(t => t.kind === k && !t.refund && t.id !== self && (t.cur || 'EGP') === cur && was(t) < t.amount && near(t.date) && (!sk || txHit(sk, t))).map(t => [refKey(fit(t), t.date === day, t.method !== on, gapMin(day, time, t.date, t.time)), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 40)
  const ps = D.inbox.filter(x => (x.state === 0 || x.state === 3) && x.dir === -p.dir && (x.cur || 'EGP') === cur && x.id !== p.id && !x.chat && !x.odd && near(stamp(x.at).slice(0, 10)) && (!sk || payHit(sk, x))).map(x => [refKey(payNet(x) === amt ? 0 : 1, stamp(x.at).slice(0, 10) === day, x.acct !== p.acct, Math.abs(x.at - p.at) / 6e4), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 40)
  const v = n => fmt(n), chip = `<div class="chips"><button type="button" class="chip" data-a="rfast" data-id="${h(p.id)}" aria-pressed="${!!S.rfast}">استرداد سريع: نفس اليوم</button></div>`
  return chip + (ts.length + ps.length ? `<div class="card list">${ts.map(t => [t, fullT(t)]).map(([t, n]) => `<button type="button" class="row" data-a="rfdo" data-id="${h(p.id)}" data-t="${h(t.id)}">${arrow(t.kind === INCOME ? TOOK : GAVE)}<span class="mid"><b class="ramt"><span>${h(n)}</span><em>${v(t.amount)}</em></b>${whoI(whoLine(t, n))}<i>${h([n === kindName(t.kind) ? '' : kindName(t.kind), dayAr(t.date), rest(t), t.method, moreT(t, n)].filter(Boolean).join('، '))}</i></span></button>${t.sms ? `<details class="rsms"><summary>نص الرسالة</summary><p>${h(t.sms)}</p></details>` : ''}`).join('')}${ps.map(x => `<button type="button" class="row" data-a="rfdo" data-id="${h(p.id)}" data-q="${h(x.id)}">${arrow(x.dir > 0 ? TOOK : GAVE)}<span class="mid"><b class="ramt"><span>${h((x.dir > 0 ? 'وصلك من ' : 'خرج لـ ') + party(x))}</span><em>${v(payNet(x))}</em></b><i>${h([dayAr(stamp(x.at).slice(0, 10)), D.acct.get(x.acct)?.name, x.state === 3 ? 'اتخطّيتها' : 'لسه مستنية قرارك'].filter(Boolean).join('، '))}</i></span></button>`).join('')}</div>`
    : `<div class="empty"><b>${S.rfast ? 'مفيش عملية في نفس اليوم' : sk ? 'مفيش نتيجة' : 'مفيش عمليات. دوّر على العملية فوق'}</b></div>`)
}
/**
 * [p] استرداد للحركة [o]، أو للرسالة [q] اللي لسه مستنية: بتتسجل هي كمان بتخمينها، وإلا على «أخرى» (refund في Inbox.kt).
 * الاسترداد بياخد تصنيف الأصلية، ومابيتحسبش في الدخل ولا المصاريف، والأصلية بيتحسب منها الباقي بس. الأرصدة زي ما هي. ليه تراجع واحد
 */
function refund(p, o, q) {
  const qt = q ? payTx(q, q.dir > 0 ? INCOME : SPEND, (q.dir < 0 && (autoCat(q) || (cardBuy(q) && D.cat.has('cat-shop') ? 'cat-shop' : null))) || [q.dir > 0 ? 'cat-plus' : 'cat-tag'].find(c => D.cat.has(c)) || null) : null
  const src = o || qt[2], pt = payTx(p, p.dir > 0 ? INCOME : SPEND, src.cat ?? null, { refund: o ? o.id : qt[0] }), ps = q ? [q, p] : [p], fees = payFees(ps), made = [...(qt ? [qt] : []), pt, ...fees]
  const old = ps.map(({ id, ...j }) => [id, 'inbox', j]), lft = src.amount - (o ? backs().get(o.id) || 0 : 0) - pt[2].amount, label = 'استرداد ' + (o ? refName(o) : D.cat.get(src.cat)?.name || party(q)) + (lft > 0 ? '، باقي ' + fmt(lft) : '')
  put([...(fees.length ? feeCat() : []), ...made, ...old.map(([i, t, j]) => [i, t, { ...j, state: 1 }])]); dlg().close()
  toast(`اتسجلت: ${label}`, 'تراجع', () => put([...old, ...made.map(([i, t, j]) => [i, t, j, true])]))
}
/** مسح حركة (drop في Store.kt): معاها رسومها وطرفها التاني وسدادها، والرسايل اللي اتسجلت منها بترجع «مستنية قرارك» عشان تتصنف من تاني */
function dropRows(t) {
  const ids = [t.id, ...D.txs.filter(o => o.id !== t.id && ((t.pair && o.pair === t.pair) || o.id === t.id + '-f' || o.id === t.id + '-x' || o.id === t.id + '-s')).map(o => o.id)], gone = ids.map(i => D.txm.get(i)).filter(Boolean)
  const back = D.inbox.filter(p => p.state === 1 && gone.some(x => x.id === 'pay-' + p.id || (x.sms && (x.sms === p.text || x.sms.split('\n\n').includes(p.text)))))
  return [...ids.map(i => [i, 'tx', S.rows.get(i).j, true]), ...back.map(p => [p.id, 'inbox', { ...S.rows.get(p.id).j, state: 0 }])]
}
function dropTx(t) {
  const out = dropRows(t), back = out.filter(x => x[1] === 'inbox'), old = undoOf(out); put(out)
  toast(back.length ? `اتمسحت الحركة، و${back.length === 1 ? 'رسالتها رجعت' : 'رسايلها رجعت'} «مستنية قرارك»` : 'اتمسحت الحركة', 'تراجع', () => put(old))
}
/** تخطّي رسايل مستنية: بتفضل للمعاينة وبتتحسب في التقرير من غير حركات (view في Inbox.kt) */
function view(ps) { const old = ps.map(({ id, ...j }) => [id, 'inbox', j]); if (!old.length) return; put(old.map(([i, t, j]) => [i, t, { ...j, state: 3, ...(j.held || j.state === 0 ? { held: true } : {}) }])); toast(`اتخطّيت ${count(old.length, 'رسالة', 'رسالتين', 'رسايل', 'رسالة')}، وفضلت للمعاينة`, 'تراجع', () => put(old)) }
/** أول سجل الرسايل (recordFrom في Store.kt): صفر يعني من أوله */
function record(from, msg) { const old = S.rows.get('record'), was = old && !old.x ? old.j : { from: 0 }; put([['record', 'record', { from }]]); toast(msg, 'تراجع', () => put([['record', 'record', was]])) }
const waiting = d => d.ids.split(',').map(payOf).filter(p => p && p.state === 0 && !txOf(p))
/** نسخ الرسالة، والاتصال بأي رقم موبايل فيها أو نسخه */
const tools = p => { const ns = [...new Set([...latin(p.text || '').matchAll(new RegExp(PHONE.source, 'g'))].map(m => m[1]))].slice(0, 3)
  return `<div class="tools"><button type="button" class="btn soft" data-a="copy" data-t="${h(p.text)}">${ic('copy')}انسخ الرسالة</button>${ns.map(n => `<a class="btn soft" href="tel:${n}">${ic('phone')}اتصل على <bdi>${n}</bdi></a><button type="button" class="btn soft" data-a="copy" data-t="${n}">${ic('copy')}انسخ <bdi>${n}</bdi></button>`).join('')}</div>` }
/** رسايل مستنية شبه اللي اتسجلت دلوقتي (similar في Inbox.kt): من نفس الرقم أو الاسم وفي نفس الاتجاه، أو بنفس شكل الرسالة لو مالهاش طرف. اقتراح وإنت اللي بتأكّده */
const shape = s => norm(shared(s)).replace(/[0-9][0-9.,٫]*/g, '#').replace(/\s+/g, ' ').slice(0, 80), keyOf = p => numberOf(p) || norm(p.who || '').trim()
function similar(p, t) {
  if (![SPEND, INCOME].includes(t.kind) || t.person || isBill(t) || p.chat || !D.cat.get(t.cat)) return []
  const k = keyOf(p), s = shape(p.text)
  return D.pays.filter(x => x.id !== p.id && !txOf(x) && x.dir === p.dir && (x.cur || 'EGP') === (p.cur || 'EGP') && x.acct === p.acct && x.what === p.what && bulkOk(x) && (k ? keyOf(x) === k : !keyOf(x) && shape(x.text) === s))
}
function alike(ps, c, p) {
  open2(`<h2>${count(ps.length, 'رسالة تانية شبهها', 'رسالتين تانيين شبهها', 'رسايل تانية شبهها', 'رسالة تانية شبهها')}</h2><p class="why">${keyOf(p) ? `من نفس ${numberOf(p) ? 'الرقم' : 'الاسم'}` : 'بنفس شكل الرسالة'}، ولسه مستنيين. تسجّلهم في ${h(c.name)} زيها؟ كل رسالة بوقتها، ورصيدك مش هيتغيّر.</p><input type="hidden" name="cat" value="${h(c.id)}"><div class="card list cards alike">${ps.map(x => `<label class="row"><input type="checkbox" name="al" value="${h(x.id)}" checked><span class="mid"><b>${h(party(x))}</b><i>${h(`${dayAr(stamp(x.at).slice(0, 10))}، ${timeAr(stamp(x.at).slice(11))}`)}</i></span><span class="amt">${money(x.amount, x.cur, x.dir > 0 ? 'lak' : 'alek')}</span></label>`).join('')}</div><div class="foot"><button class="btn" value="alike">سجّل المختارين</button><button class="btn soft" value="">لأ، سيبهم</button></div>`)
}
/** حركات الشهر تحت التقرير، أو نتيجة البحث في كل الحركات (seek) */
function txCard(t, fee = 0) { const n = fullT(t); return `<button class="row hue h${refd(t) ? MOVE : t.kind}" data-a="edit" data-id="${h(t.id)}">${txPic(t)}<span class="mid"><b class="wrap">${h(n)}</b>${whoI(whoLine(t, n))}<i>${h([dayAr(t.date), t.kind === MOVE && t.proj ? side(t) : moreT(t, n) || (t.kind === MOVE ? '' : t.method), rest(t)].filter(Boolean).join('، '))}</i>${sms(t, fee > 0)}${t.memo ? `<i class="mm">${ic('memo')}${h(t.memo)}</i>` : ''}</span>${t.photo ? ic('img', 'dim') : ''}<span class="amt">${money(t.amount + fee, t.cur, 'k' + t.kind)}${feeParts(t.amount, fee)}<i>${kind(t)}</i></span></button>` }
const loose = sk => sk ? D.inbox.filter(p => !hidden(p) && !txOf(p) && payHit(sk, p)) : []
function txList() {
  const mv = S.view === 'moves', k = S.vk || 'all', side1 = t => t.kind === INCOME || t.kind === TOOK ? 'in' : t.kind === MOVE ? '' : 'out', sk = seek(S.tq), raw = (sk ? seekTx(sk, D.txs) : LV.slice()).filter(t => !mv || k === 'all' || side1(t) === k).reverse(), [all, fees] = fold(raw), n = mv ? S.vn || 60 : all.length, l = all.slice(0, n), ms = loose(sk)
  const eg = mv ? raw.filter(t => (t.cur || 'EGP') === 'EGP') : [], sum = d => eg.reduce((x, t) => side1(t) === d ? x + (t.kind >= SPEND ? part(t, t.kind) : t.amount) : x, 0)
  const top = mv && all.length ? `<div class="card three mvs"><div><span>داخل</span>${money(sum('in'), 'EGP', 'lak')}</div><div><span>خارج</span>${money(sum('out'), 'EGP', 'alek')}</div><div><span>العدد</span><b>${count(all.length, 'حركة واحدة', 'حركتين', 'حركات', 'حركة')}</b></div></div>` : ''
  return l.length || ms.length ? `${top}${l.length ? `<div class="card list cards">${l.map(t => txCard(t, fees.get(t.id) || 0)).join('')}</div>` : ''}${mv && all.length > n ? `<button class="btn soft" data-a="vmore">اعرض كمان</button>` : ''}${ms.length ? `<h2>رسايل مش متسجلة</h2><div class="card list cards">${ms.map(msgRow).join('')}</div>` : ''}` : `<div class="empty"><b>${sk ? 'مفيش حركة بالبحث ده' : mv ? 'مفيش حركات' : 'مفيش مصاريف في الشهر ده'}</b></div>`
}
/** الرسايل نفسها: بتاعة الفترة اللي فوق، إلا لو بتدوّر أو عايز المستنية كلها */
function msgList() {
  const q = norm(S.mq.trim()), sk = seek(S.mq), { lo, hi } = span()
  const f = S.mf === 'wait' ? p => p.state === 0 : S.mf === 'view' ? p => p.state === 3 : S.mf === 'all' ? null : p => grp(p) === S.mf
  const mc = S.mc && new Set(counted(D.inbox).filter(p => (p.cur || 'EGP') === 'EGP' && inSpan(p, lo, hi) && p.dir === S.mc.d && label(p) === S.mc.k).map(p => p.id))
  const l = D.inbox.filter(p => !hidden(p) && (q || S.mf === 'wait' || inSpan(p, lo, hi)) && (!f || f(p)) && (!mc || mc.has(p.id)) && (!sk || payHit(sk, p)))
  if (S.mg) return joinList(l)
  return l.slice(0, S.mn).map(msgRow).join('') + (l.length > S.mn ? `<button class="btn soft" data-a="mmore">اعرض ${count(Math.min(150, l.length - S.mn), 'رسالة كمان', 'رسالتين كمان', 'رسايل كمان', 'رسالة كمان')}</button>` : '') || `<div class="empty"><b>${q ? 'مفيش نتيجة' : S.mf === 'wait' ? 'مفيش رسايل مستنية' : S.mf === 'view' ? 'مفيش رسايل متخطّية في الفترة دي' : 'مفيش رسايل في الفترة دي'}</b></div>`
}
/** سحب الكاش قبل الحفظ: اللي خرج من الرصيد ودخل الكاش، والفرق ربحك أو مصاريف عليك */
function cashLines() {
  const c = draft?.cash, F = dlg().querySelector('form')?.elements; if (!c || !F?.got || !$('#split')) return
  const got = calc(F.got.value), fee = c.them ? 0 : calc(F.fee.value || '0'), cur = c.p.cur || 'EGP', g = got == null ? null : c.p.amount - got, L = (k, v, cl = '') => `<div><span>${h(k)}</span>${v == null ? '<b>—</b>' : money(v, cur, cl)}</div>`
  $('#split').innerHTML = c.them ? L('وصل ' + shown(c.a), c.p.amount) + L('خرج من ' + c.c.name, got) + L(g < 0 ? 'دفعت زيادة من جيبك' : 'ربحك من السحب', g == null ? null : Math.abs(g), g < 0 ? 'alek' : 'lak')
    : L('خرج من ' + shown(c.a), got != null && fee != null ? got + fee : null) + L('دخل ' + c.c.name, got) + L('رسوم السحب', fee, 'alek')
  $('[data-a=nofee]', dlg())?.setAttribute('aria-pressed', String(c.them ? got === c.p.amount : fee === 0))
  const w = $('#nfw', dlg()); if (w) w.textContent = !c.them && fee === 0 && c.sure > 0 ? `الرسالة بتقول اتخصم ${fmt(c.sure)} مصاريف` : ''
}
// «بدون رسوم» قصاد مصاريف السحب، أو قصاد اللي سلّمته لو سحبت لحد
const nofee = on => `<button type="button" class="nf" data-a="nofee" aria-pressed="${on}">بدون رسوم</button>`
function peopleList() {
  const q = norm(S.q), l = [...D.people.values()].filter(p => norm(p.name).includes(q) || (q && norm(p.rel || '').includes(q)) || (q && latin(p.phone || '').includes(q))).sort((a, b) => (b.txs.at(-1)?.date || b.created || '') < (a.txs.at(-1)?.date || a.created || '') ? -1 : 1)
  const sk = q.length < 2 ? null : seek(S.q), [hl, hf] = sk ? fold(seekTx(sk, D.txs)) : [[], new Map()], hits = hl.slice().reverse(), ms = loose(sk)
  return l.map(p => { const b = Object.entries(p.bal).filter(x => x[1]); return `<button class="row ${b.length ? b[0][1] > 0 ? 'hue h-1' : 'hue hx' : ''}" data-a="who" data-id="${h(p.id)}" aria-current="${p.id === S.who}">${av(p.name)}<span class="mid"><b>${h(p.name)}</b><i>${p.rel?.trim() ? h(p.rel.trim()) + '، ' : ''}${p.txs.length ? 'آخر حركة ' + dayAr(p.txs.at(-1).date) : 'مفيش حركات'}</i></span><span class="amt">${b.length ? b.map(([c, v]) => money(v, c, v > 0 ? 'lak' : 'alek')).join('') + `<i class="age">${b[0][1] > 0 ? 'ليك' : 'عليك'}${p.since[b[0][0]] ? ' ' + ageAr(p.since[b[0][0]]) : ''}</i>` : '<i>خالص</i>'}</span></button>` }).join('')
    + (hits.length ? `<h2>حركات فيها «${h(S.q)}»</h2>` + hits.map(t => [t, fullT(t)]).map(([t, n]) => `<button class="row hue h${refd(t) ? MOVE : t.kind}" data-a="edit" data-id="${h(t.id)}">${loan(t) ? arrow(t.kind) : ''}<span class="mid"><b class="wrap">${h(n)}</b>${whoI(whoLine(t, n))}<i>${h([dayAr(t.date), moreT(t, n), rest(t)].filter(Boolean).join('، '))}</i>${sms(t, hf.has(t.id))}</span><span class="amt">${money(t.amount + (hf.get(t.id) || 0), t.cur, 'k' + t.kind)}${feeParts(t.amount, hf.get(t.id) || 0)}<i>${kind(t)}</i></span></button>`).join('') : '') + (ms.length ? `<h2>رسايل فيها «${h(S.q)}»</h2>` + ms.map(msgRow).join('') : '')
    || `<div class="empty"><b>${S.q ? 'مفيش نتيجة' : 'مفيش أشخاص'}</b></div>`
}
function statement(p) {
  const curs = [...new Set(p.txs.map(t => t.cur || 'EGP'))], blocks = (curs.length ? curs : ['EGP']).map(cur => {
    let run = 0; const l = p.txs.filter(t => (t.cur || 'EGP') === cur).map(t => [t, run += t.kind * t.amount]).reverse(), b = run
    const sum = k => l.reduce((x, [t]) => x + (t.kind === k ? t.amount : 0), 0)
    // أول صف دايماً: الباقي كام، وليك ولا عليك. وبيفضل ثابت فوق وإنت نازل
    const tone = b > 0 ? 'lak' : b < 0 ? 'alek' : '', since = b && openSince(l.map(x => x[0]).reverse(), b)
    return `<div class="now ${tone}"><span class="ar">${ic('wallet')}</span><div class="mid"><b>الرصيد الحالي</b><strong>${b > 0 ? 'باقي ليك عنده' : b < 0 ? 'باقي عليك ليه' : l.length ? 'مفيش باقي بينكم، الحساب خالص' : 'لسه مفيش حركات'}${since ? `<em>${ageAr(since)}</em>` : ''}</strong></div>${money(b, cur, 'huge')}${l.length ? `<p class="tot"><span>أديته <b class="m k1">${fmt(sum(GAVE))}</b></span><span>أخدت <b class="m k-1">${fmt(sum(TOOK))}</b></span><span>${count(l.length, 'حركة واحدة', 'حركتين', 'حركات', 'حركة')}</span></p>` : ''}</div>
      ${l.length ? `<table><thead><tr><th class="a"><span class="vh">النوع</span></th><th class="d">التاريخ</th><th class="t">التفاصيل</th><th class="n">المبلغ</th><th class="n r">الرصيد</th></tr></thead><tbody>${l.map(([t, r]) => { const bal = r ? fmt(r) + (r < 0 ? ' عليك' : '') : 'خالص', n = nameFor(detail(t)) || t.method || kind(t), out = shared(t.note) || t.method || kind(t); return `<tr class="hue h${t.kind}" data-a="edit" data-id="${h(t.id)}" tabindex="0"><td class="a">${arrow(t.kind)}</td><td class="d">${full(t.date)}</td><td class="t">${out === n ? `<b>${h(n)}</b>` : `<b class="scr">${h(n)}</b><b class="prt">${h(out)}</b>`}${whoI(whoLine(t, n), 'scr')}${t.photo ? ic('img', 'dim') : ''}<small class="rb">${full(t.date)}، الرصيد ${bal}</small>${t.due ? `<small>ميعادها ${full(t.due)}</small>` : ''}${sms(t)}${memo(t)}</td><td class="n"><span class="m k${t.kind}">${fmt(t.amount)}</span><small>${kind(t)}</small></td><td class="n r">${bal}</td></tr>` }).join('')}</tbody></table>` : ''}`
  }).join('')
  return `<div class="bar"><button class="icon only" data-a="unwho" aria-label="رجوع">${ic('back')}</button>${avPick(p.name, faceOf(p.name), 'p', p.id)}<h1>${h(p.name)}${p.rel?.trim() ? ` <small class="rel">${h(p.rel.trim())}</small>` : ''}</h1><span class="grow"></span>${p.pic ? `<button class="icon dim" data-a="nopic" data-id="${h(p.id)}" aria-label="شيل الصورة">${ic('bin')}</button>` : ''}<button class="icon" data-a="wa" data-id="${h(p.id)}" aria-label="واتساب">${ic('chat')}</button><button class="icon" data-a="print" aria-label="اطبع الكشف">${ic('print')}</button></div>${p.phone ? `<p class="phone"><bdi dir="ltr">${h(p.phone)}</bdi></p>` : ''}<div class="pair"><button class="btn f1" data-a="add" data-k="1">${ic('out')}أديته</button><button class="btn f-1" data-a="add" data-k="-1">${ic('in')}أخدت منه</button></div>${blocks}`
}

// ---------- الحوارات ----------
const dlg = () => $('#dlg')
// النافذة بتفتح من أولها: كروم بيوسّط أول زرار فيها فبيخبّي العنوان والمبلغ، فنرجّعها لفوق ونحرّكها بس لو الزرار المختار مش باين
function open2(html) { const d = dlg(); d.innerHTML = `<form method="dialog">${html}</form>`; if (!d.open) d.showModal(); d.querySelector('[autofocus]')?.focus({ preventScroll: true }); d.scrollTop = 0; const f = document.activeElement; if (f && f !== d && d.contains(f)) f.scrollIntoView({ block: 'nearest' }) }
let toastT; function toast(s, act, f) { const e = $('#toast'); e.innerHTML = `<span>${h(s)}</span>${act ? `<button type="button">${h(act)}</button>` : ''}`; if (act) e.lastElementChild.onclick = () => { e.className = ''; f() }; e.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => { e.className = '' }, act ? 8000 : 4000) }
let draft = null
function txForm(t, extra = {}) {
  draft = { t, photo: null, ...extra, u: S.rows.get(t.id)?.u ?? null }; const isNew = !S.rows.has(t.id) || S.rows.get(t.id).x, ppl = t.kind === GAVE || t.kind === TOOK, p = D.people.get(t.person)
  open2(`<h2>${extra.pay ? 'سجّل الرسالة' : extra.bill ? 'دفع ' + h(extra.bill.note) : extra.shop ? 'تمن المشتريات' : isNew ? 'حركة جديدة' : t.proj ? 'حركة من مشروع' : 'تعديل الحركة'}</h2>
    ${t.pair || t.proj || extra.bill || extra.shop ? '' : `<div class="seg">${[[GAVE, 'أديت'], [TOOK, 'أخدت'], [SPEND, 'مصروف'], [INCOME, 'دخل'], [MOVE, 'تحويل'], [RFD, 'مسترد']].map(([k, l]) => `<label><input type="radio" name="kind" value="${k}" ${k === (t.refund || backs().has(t.id) ? RFD : t.kind) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`}<p class="why"></p>${t.proj ? '<p class="why">بتتعدّل من صفحة المشروع</p>' : ''}
    <div class="amount"><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="المبلغ" value="${t.amount ? fmt(t.amount).replace(/,/g, '') : ''}" autofocus><select name="cur" aria-label="العملة">${Object.entries(CURS).map(([k, l]) => `<option value="${k}" ${k === (t.cur || 'EGP') ? 'selected' : ''}>${l}</option>`).join('')}</select></div><output id="calc"></output>${isNew && !extra.pay && !extra.bill && !extra.shop && !t.sms && !t.refund && houseMates().length ? `<label class="f mate"><span>على مين؟</span><select name="mate"><option value="">عليا</option>${houseMates().map(([i, n]) => `<option value="${h(i)}">${h(n)}</option>`).join('')}</select><small hidden>هيوصله طلب، وبيتخصم من رصيده بعد ما يوافق. مش هيتسجل عندك</small></label>` : ''}
    <div class="pair own" ${t.pair ? 'hidden' : ''}><label class="f"><span class="where"></span><select name="method">${acctOptions(t.cur || 'EGP', t.method)}</select><input name="method_n" hidden maxlength="40" autocomplete="off" placeholder="اسم الرصيد الجديد" aria-label="اسم الرصيد الجديد"></label><label class="f to"><span>إلى رصيد</span><select name="to">${acctOptions(t.cur || 'EGP', t.to)}</select><input name="to_n" hidden maxlength="40" autocomplete="off" placeholder="اسم الرصيد الجديد" aria-label="اسم الرصيد الجديد"></label></div>
    <label class="f ppl"><span>الشخص</span><input name="person" list="names" autocomplete="off" placeholder="اختار أو اكتب اسم جديد" value="${h(p?.name || '')}" ${t.pair ? 'disabled' : ''}><datalist id="names">${[...D.people.values()].map(p => `<option value="${h(p.name)}">`).join('')}</datalist></label>${extra.pay ? '<label class="tick ppl"><input type="checkbox" name="settled"><span>كانت معاملة واتسددت<small>تتسجل في كشفه، واللي عليه مايتغيّرش</small></span></label>' : ''}
    <div class="f ref" hidden><span>رجّعت فلوس أنهي عملية؟</span><p class="why rinfo"></p><input name="rfq" type="search" placeholder="دوّر باسم أو رقم أو مبلغ أو تاريخ" aria-label="دوّر على العملية"><select name="refund" aria-label="العملية اللي الحركة دي استردادها"></select></div><label class="f cat"><span>التصنيف</span><select name="cat">${catOptions(t)}</select></label>
    <label class="f"><span>التفاصيل</span><input name="note" maxlength="300" autocomplete="off" value="${h(t.note)}"></label>
    ${t.sms ? `<div class="f"><span>نص الرسالة، ليك إنت بس</span><p class="sms full">${ic('sms')}<span>${h(t.sms)}</span></p></div>` : ''}
    <label class="f own" ${G ? 'hidden' : ''}><span>ملاحظة ليك إنت بس</span><textarea name="memo" rows="2" maxlength="2000">${h(t.memo)}</textarea></label>
    <div class="pair own"><label class="f"><span>التاريخ</span><input type="date" name="date" required value="${t.date}"></label><label class="f"><span>الوقت</span><input type="time" name="time" required value="${h((t.time || hms()).slice(0, 5))}"></label></div>
    ${extra.bill && extra.bill.next !== today() ? `<button type="button" class="btn soft" data-a="onday" data-d="${h(extra.bill.next)}">${ic('date')}${extra.bill.next < today() ? 'اتدفعت يوم ميعادها' : 'بتاريخ ميعادها'}، ${full(extra.bill.next)}</button>` : ''}
    <label class="f ppl"><span>يوم السداد، اختياري</span><input type="date" name="due" value="${h(t.due || '')}"></label>
    <div class="photo own" ${G ? 'hidden' : ''}>${t.photo ? `<button type="button" class="btn soft" data-a="see" data-id="${h(t.id)}">${ic('img')}شوف الصورة</button>` : ''}<label class="btn soft">${ic('img')}<span>${t.photo ? 'غيّر الصورة' : 'ضيف صورة'}</span><input type="file" name="file" accept="image/*" hidden></label></div>
    <div class="foot">${t.proj ? (projOf(t.proj) ? `<button type="button" class="btn" data-a="pj" data-id="${h(t.proj)}">افتح المشروع</button>` : '') : `<button class="btn f${t.kind}" value="save">${isNew ? 'احفظ' : 'احفظ التعديل'}</button>`}<button class="btn soft" value="">${t.proj ? 'قفل' : 'إلغاء'}</button>${isNew || t.proj ? '' : '<button class="btn danger" value="del" formnovalidate>امسح</button>'}</div>`); fit(t.kind); refit()
}
/**
 * «مسترد» (refundTxs في Add.kt): العملية اللي الحركة دي رجّعت فلوسها، عكسها، قبلها أو بعدها، بنفس العملة ولسه مارجعتش كلها، والمبلغ زي العملية أو الباقي منها.
 * الأقرب في التاريخ الأول. الاسترداد بياخد تصنيفها، فخانة التصنيف بتستخبى. العملية اللي رجع منها فلوس بتبان «مسترد» ومعاها اللي رجع والباقي
 */
function refit() {
  const d = dlg(), s = $('[name=refund]', d); if (!s || !draft?.t) return
  const F = s.form.elements, t = draft.t, k = +(F.kind?.value ?? t.kind), amount = calc(F.amount.value), self = t.id, v = 'r' in draft ? draft.r : t.refund || '', legs = D.txs.filter(x => x.refund === self && orig(x))
  // اتجاه الفلوس: الرسالة أو الحركة المتسجلة بتحدده، والحركة الجديدة بالإيد بتشوف الاتجاهين
  const dir = draft.pay ? draft.pay.dir : (!S.rows.has(self) || S.rows.get(self).x) && !t.sms ? 0 : t.kind === SPEND || t.kind === GAVE ? -1 : t.kind === INCOME || t.kind === TOOK ? 1 : 0
  // اللي رجع من كل عملية في حركات غير دي
  const back = new Map(); for (const x of D.txs) if (x.id !== self && orig(x)) back.set(x.refund, (back.get(x.refund) || 0) + x.amount)
  const key = x => refKey(0, x.date === F.date.value, x.method !== (F.method?.value ?? t.method), gapMin(F.date.value, F.time?.value ?? t.time, x.date, x.time)), was = x => back.get(x.id) || 0
  // البحث باسم أو رقم أو مبلغ أو تاريخ بيدوّر في أي عملية، مش اللي بنفس المبلغ بس. اللي مختارها بتفضل في القايمة
  const sk = seek(F.rfq?.value), pool = k === RFD && !legs.length ? D.txs.filter(x => ((x.kind === SPEND && dir >= 0) || (x.kind === INCOME && dir <= 0)) && !x.refund && x.id !== self && (x.cur || 'EGP') === F.cur.value && was(x) < x.amount) : []
  const l = (sk ? pool.filter(x => txHit(sk, x)) : amount > 0 ? pool.filter(x => x.amount === amount || x.amount - was(x) === amount) : []).map(x => [key(x), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, sk ? 40 : 12), sel = v && !l.some(x => x.id === v) ? D.txm.get(v) : null
  s.innerHTML = `<option value="">${l.length || sel ? 'اختار العملية' : sk ? 'مفيش نتيجة' : 'مفيش عملية بنفس المبلغ. دوّر فوق'}</option>` + (sel ? [sel, ...l] : l).map(x => `<option value="${h(x.id)}" ${x.id === v ? 'selected' : ''}>${h([fullT(x), whoLine(x), fullT(x) === kindName(x.kind) ? '' : kindName(x.kind), dayAr(x.date)].filter(Boolean).join('، '))}${sk || x.amount !== amount ? '، ' + fmt(x.amount) : ''}</option>`).join('')
  // الباقي بعد الحركة دي وكل اللي رجع قبلها من نفس العملية، أو اللي رجع من العملية دي نفسها
  const o = k === RFD ? D.txm.get(s.value) : null, got = legs.reduce((x, y) => x + y.amount, 0), lft = o ? o.amount - was(o) - (amount || 0) : 0, info = $('.rinfo', d)
  info.textContent = k !== RFD ? '' : legs.length ? `${got >= (amount || 0) ? 'رجعت كلها' : `رجع منها ${fmt(got)}، باقي ${fmt((amount || 0) - got)}`}: ${legs.map(x => dayAr(x.date) + ' ' + fmt(x.amount)).join('، ')}` : o ? (lft > 0 ? 'باقي ' + fmt(lft) : lft < 0 ? 'أكتر من مبلغ العملية بـ ' + fmt(-lft) : 'رجعت كلها') : v && t.refund === v && !orig(t) ? 'استرداد لعملية اتمسحت' : ''
  info.classList.toggle('alek', lft < 0); F.rfq.hidden = s.hidden = !!legs.length
  $('.ref', d).hidden = k !== RFD; $('.cat', d).hidden = k === GAVE || k === TOOK || k === MOVE || (k === RFD && !legs.length)
  // «مسترد» من غير اتجاه لسه: خانة الرصيد والسؤال بيتسموا لما تختار العملية
  const e = k !== RFD || legs.length ? 0 : o ? (o.kind === INCOME ? SPEND : INCOME) : dir < 0 ? SPEND : dir > 0 ? INCOME : 0
  $('.ref > span', d).textContent = legs.length ? 'الاسترداد' : e === SPEND ? 'رجّعت فلوس أنهي عملية؟' : 'استرداد لأنهي عملية؟'
  if (k === RFD && !legs.length) $('.where', d).textContent = e === SPEND ? 'خرجت منين؟' : e === INCOME ? 'دخلت فين؟' : 'الرصيد'
}
/** كل نوع وخاناته: السلفة محتاجة شخص، والمصروف تصنيف، والتحويل رصيدين */
function fit(k) {
  const d = dlg(), ppl = k === GAVE || k === TOOK, sv = $('[value=save]', d); if (sv) sv.className = 'btn f' + k; for (const x of $$('.ppl', d)) x.hidden = !ppl; $('.cat', d).hidden = ppl || k === MOVE; $('.to', d).hidden = k !== MOVE
  $('.where', d).textContent = k === MOVE ? 'من رصيد' : k === GAVE || k === SPEND ? 'خرجت منين؟' : 'دخلت فين؟'; $('.why', d).textContent = ''; mateFit(k)
}
/** «على مين؟» في المصروف الجديد: لو على حد مشترك معاك بيتبعتله طلب، وخانات الحركة بتاعتك بتستخبى */
function mateFit(k) {
  const d = dlg(), s = $('[name=mate]', d); if (!s) return
  s.parentNode.hidden = k !== SPEND; const on = k === SPEND && !!s.value; $('small', s.parentNode).hidden = !on; s.form.classList.toggle('asks', on); $('[value=save]', d).textContent = on ? 'ابعت الطلب' : 'احفظ'
}
const acctOptions = (cur, v) => { const l = D.accts.filter(a => a.cur === cur); return `<option value="">من غير تحديد</option>${(v && !l.some(a => a.name === v) ? [{ name: v }, ...l] : l).map(a => `<option value="${h(a.name)}" ${a.name === v ? 'selected' : ''}>${h(shown(a))}${a.at ? ` (${a.has < 0 ? '-' : ''}${fmt(a.has)})` : ''}</option>`).join('')}<option value="+">+ رصيد جديد</option>` }
const catOptions = t => {
  // الاسترداد تصنيفه من نوع العملية الأصلية: رجوع فلوس مشتريات تصنيفه مصروف
  const inc = (t.kind === INCOME) !== !!t.refund, l = D.cats.filter(c => !!c.income === inc), o = l => l.map(c => `<option value="${h(c.id)}" ${c.id === t.cat ? 'selected' : ''}>${h(c.name)}</option>`).join(''), top = l.filter(c => D.uses[c.id]).sort((a, b) => D.uses[b.id] - D.uses[a.id]).slice(0, 6)
  return '<option value="">من غير تصنيف</option>' + (inc ? o(l) : [...(top.length ? [['بتستعملها أكتر', top]] : []), ...D.groups].map(([g, l]) => `<optgroup label="${h(g)}">${o(l)}</optgroup>`).join(''))
}
const clean = ({ id, txs, bal, ...j }) => j, acctRow = ({ id, has, ...j }) => j // الصف زي ما البرنامج بيكتبه، من غير الحسابات المشتقة
async function shrink(f) { const b = await createImageBitmap(f), k = Math.min(1, 1400 / Math.max(b.width, b.height)), c = Object.assign(document.createElement('canvas'), { width: Math.round(b.width * k), height: Math.round(b.height * k) }); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); for (const q of [.8, .6, .4, .2]) { const o = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (o.size < 6e5) return o } throw Error('big') }
/** صورة شخص: مربع من النص، 192 نقطة، فبتتزامن مع اسمه (face في Files.kt) */
async function face192(f) { const b = await createImageBitmap(f), n = Math.min(b.width, b.height), c = Object.assign(document.createElement('canvas'), { width: 192, height: 192 }); c.getContext('2d').drawImage(b, (b.width - n) / 2, (b.height - n) / 2, n, n, 0, 0, 192, 192); return b64(await new Promise(r => c.toBlob(r, 'image/jpeg', .8))) }
/** id فاضي يعني صورتي عند أهل البيت */
const setFace = (id, pic) => { if (id) { const r = S.rows.get(id); if (r) put([[id, 'person', { ...r.j, pic }]]) } else { if (S.house) houseDo({ do: 'face', pic }); put([['profile', 'key', { ...live('profile'), pic }]]) } toast(pic ? 'الصورة اتحفظت' : 'الصورة اتشالت') }
async function save(F) {
  // الحركة اتغيّرت أو اتمسحت من جهاز تاني والورقة مفتوحة: الحفظ من النسخة القديمة كان بيرجّع المبلغ القديم أو بيرجّع الممسوح
  { const now = S.rows.get(draft.t.id); if (draft.u != null && now && now.u !== draft.u) { const id = draft.t.id; dlg().close(); toast(now.x ? 'الحركة اتمسحت من جهاز تاني' : 'الحركة اتغيّرت من جهاز تاني. راجعها واحفظ تاني'); if (!now.x) A.edit({ id }); return } }
  const { t, bill, shop, photo, pay } = draft, k0 = +(F.kind?.value ?? t.kind), legs = D.txs.filter(x => x.refund === t.id && orig(x)), ro = k0 === RFD && !legs.length ? D.txm.get(F.refund?.value || '') : null
  // «مسترد» مش نوع لوحده: الحركة بتفضل دخل أو مصروف عكس العملية اللي رجّعت فلوسها، والعملية اللي رجع منها فلوس بتفضل بنوعها
  const k = k0 !== RFD ? k0 : legs.length ? t.kind : ro ? (ro.kind === INCOME ? SPEND : INCOME) : t.refund && !orig(t) ? t.kind : 0, ppl = k === GAVE || k === TOOK, amount = calc(F.amount.value)
  if (!k) return toast('اختار العملية اللي الفلوس دي رجّعتها'), false
  if (!(amount > 0)) return toast('اكتب المبلغ'), false
  if (k === SPEND && F.mate?.value) { houseAsk(F.mate.value, false, amount, F.cur.value, F.cat.value, F.note.value.trim()); return 'ask' }
  const out = [], pick = n => { const v = F[n].value; if (v !== '+') return v; const s = F[n + '_n'].value.trim().slice(0, 40); if (!s) return null; const o = D.accts.find(a => norm(a.name) === norm(s)); if (!o) out.push([crypto.randomUUID(), 'acct', { icon: 'bank', cur: F.cur.value, src: '', sort: 99, name: s, bal: 0, at: '', msg: false, wait: 0 }]); return o ? o.name : s }
  const method = pick('method'), to = k === MOVE ? pick('to') : ''
  if (method == null || to == null) return toast('اكتب اسم الرصيد الجديد'), false
  if (k === MOVE && (!method || !to || norm(method) === norm(to))) return toast('اختار من فين لفين'), false
  let person = null
  if (ppl) {
    if (t.pair) person = t.person
    else { const n = F.person.value.trim(); if (!n) return toast('اكتب اسم الشخص'), false; person = [...D.people.values()].find(p => norm(p.name) === norm(n))?.id; if (!person) { person = crypto.randomUUID(); out.push([person, 'person', { name: n, phone: '', group: '', note: '', limit: 0, created: today(), waEvery: '', waDay: 0 }]) } }
  }
  const j = { ...clean(t), kind: k, person, cat: ppl || k === MOVE ? null : F.cat.value || null, amount, cur: F.cur.value, date: F.date.value, time: (t.time || '').startsWith(F.time.value.slice(0, 5)) ? t.time : F.time.value.slice(0, 5), note: F.note.value.trim(), method, due: ppl && !F.settled?.checked ? F.due.value || null : null, photo: !!(t.photo || photo) }, memo = F.memo.value.trim(); if (memo) j.memo = memo; else delete j.memo; if (k === MOVE) j.to = to; else delete j.to
  // الاسترداد بياخد تصنيف الأصلية. ربط بعملية اتمسحت بيفضل طول ما «مسترد» متعلّمة
  if (k0 === RFD && !legs.length && (ro || t.refund)) { j.refund = ro ? ro.id : t.refund; if (ro) j.cat = ro.cat ?? null } else delete j.refund
  out.push([t.id, 'tx', j])
  // نوع تاني على عملية رجع منها فلوس: الحركات اللي رجّعتها بتبقى دخل أو مصروف من غير تصنيف (unlink في Add.kt)
  if (k0 !== RFD) for (const x of legs) { const { refund, ...xj } = clean(x); out.push([x.id, 'tx', { ...xj, cat: null }]) }
  // معاملة قديمة واتسددت (settle في Inbox.kt): سدادها جنبها، من غير رصيد
  if (pay && ppl && F.settled?.checked) out.push([t.id + '-s', 'tx', { kind: k === GAVE ? TOOK : GAVE, person, cat: null, amount, cur: j.cur, date: j.date, time: j.time, note: 'اتسددت', method: '', to: '', pair: null, photo: false, due: null }])
  if (pay) { const { id, ...pj } = pay; out.push([id, 'inbox', { ...pj, state: 1, ...(k === SPEND && rawJ(pay) && amount > pay.amount && F.cur.value === (pay.cur || 'EGP') ? { amount } : {}) }])
    // تحويل بين أرصدتك: رسالة الرصيد التاني لنفس التحويل بتتقفل معاها، والحركة بوقت أقدمهم (زي twin في Inbox.kt)
    const side = pay.dir > 0 ? j.method : j.to, w = k === MOVE && D.pays.find(x => x.id !== id && x.dir === -pay.dir && payNet(x) === payNet(pay) && (x.cur || 'EGP') === (pay.cur || 'EGP') && Math.abs(x.at - pay.at) < NEAR && D.acct.get(x.acct)?.name === side)
    if (w) { const { id: wi, ...wj } = w, s = stamp(Math.min(pay.at, w.at)); out.push([wi, 'inbox', { ...wj, state: 1 }]); Object.assign(j, { sms: [pay, w].sort((a, b) => a.at - b.at).map(x => x.text).join('\n\n'), date: s.slice(0, 10), time: s.slice(11) }) }
  }
  // اتسجلت باللي اتحوّل: رسوم إنستاباي جنبها وبنفس وقتها (done في Inbox.kt)
  if (pay && j.cur === (pay.cur || 'EGP') && ((payFee(pay) && amount === payNet(pay)) || (payExtra(pay) && amount === pay.amount))) out.push(...feeCat(), feeRow(pay, t.id, j.date, j.time))
  // طرفين التحويل لازم يفضلوا بنفس المبلغ والتاريخ
  if (t.pair) for (const o of D.txs) if (o.pair === t.pair && o.id !== t.id) out.push([o.id, 'tx', { ...clean(o), amount, cur: j.cur, date: j.date, time: j.time }])
  if (bill) out.push([bill.id, 'recur', { ...clean(bill), next: nextDate(bill.next, bill.every, bill.day) }])
  if (shop) out.push(...closing())
  if (photo) try { const old = S.photos.get('ph-' + t.id), r = await send(old?.id, { name: `صورة ${j.date} ${fmt(amount)}.jpg`, properties: { daftar: 'photo', row: 'ph-' + t.id, u: String(clock()) }, ...(old ? {} : { parents: [await root()] }) }, photo, 'image/jpeg'); S.photos.set('ph-' + t.id, { id: r.id, u: clock() }) } catch (e) { console.warn(e); toast(e instanceof Auth ? 'الدخول خلص، كمّل الدخول واحفظ تاني' : 'الصورة ماترفعتش، جرّب تاني'); if (e instanceof Auth) status('expired'); return false }
  put(out); if (ppl && !(pay && F.settled?.checked)) toast('اتسجلت، ' + standing(j.person, j.cur)); return true
}
const closing = () => D.items.filter(x => x.state === 1 || x.state === 3).map(x => [x.id, 'item', { ...clean(x), ...(x.state === 1 ? { state: 2, times: (x.times || 0) + 1, qty: '' } : { state: 0 }) }])
function addItems(names) {
  const old = new Map(D.items.map(x => [norm(x.name), x])), out = new Map()
  for (const [n, q] of names.map(splitQty)) if (n && !out.has(norm(n))) { const o = old.get(norm(n)); out.set(norm(n), [o?.id || crypto.randomUUID(), 'item', o ? { ...clean(o), by: '', state: 0, qty: q || (o.state === 2 ? '' : o.qty || '') } : { name: n.slice(0, 60), state: 0, times: 0, added: today(), qty: q }]) }
  if (out.size) put([...out.values()])
}
const row = id => ({ id, ...S.rows.get(id).j })
function drop(ids, say) { const old = ids.map(i => [i, S.rows.get(i).t, S.rows.get(i).j]); put(old.map(([i, t, j]) => [i, t, j, true])); toast(say, 'تراجع', () => put(old)) }
const A = {
  word: d => wordSheet(d.k, d.w, d.b), wadd: d => wordSheet(d.k), saym: d => sayAs(d.w), fam: () => famSheet(), phrase: d => phraseSheet(d.t),
  cedit: d => { const c = D.cat.get(d.id); if (c) catSheet(c) }, cadd: d => catSheet(null, d.g, !!d.i), gedit: d => groupSheet(d.g),
  hmon: d => { S.hm = Math.max(0, (S.hm || 0) + +d.n); render() },
  hplus: () => { S.hpl = !S.hpl; render() }, hkin: d => houseKin(d.id), hfix: d => houseFix(d.id), hwas: d => houseFix(d.id, true), nopic: d => setFace(d.id || '', ''), vmore: () => { S.vn = (S.vn || 60) + 100; render() },
  hagain: d => { const r = houseReqs().find(r => r.id === d.id); if (r) { houseDo({ do: 'edit', id: r.id, amount: r.amount, cat: r.cat, note: r.note }); toast(`الطلب اتبعت تاني لـ ${r.name}`) } },
  hsend: d => { S.hpl = false; houseSend(d.k) }, hshow: () => houseShow(), hlist: () => { S.hs = (S.hs || 30) + 60; render() }, harcs: () => { S.harc = !S.harc; render() }, hwho: d => { S.hw = d.w ?? null; S.hs = 30; render() }, hkey: () => { Lock.accept(); toast('المفتاح الجديد اتقبل') }, hmore: () => { S.hn = (S.hn || 5) + 20; render() }, hon: () => houseOn(), hjoin: () => houseJoin(), hinvite: () => houseInvite(), hpart: d => housePart(d.id), hjoinv: d => houseDo({ do: 'join', id: d.id }), href: d => houseDo({ do: 'refuse', id: d.id }), huninv: d => houseDo({ do: 'uninvite', id: d.id }), hacc: d => houseDo({ do: 'accept', id: d.id }), hcut: d => houseCut(d.id), hoff: () => houseOff(), hreq: d => { S.hpl = false; houseReq(d.k) }, hok: d => houseOk(d.id), hno: d => houseNo(d.id), hundo: d => houseDel(d.id), hedit: d => { const r = houseReqs().find(r => r.id === d.id); if (r) houseReq(r.kind, r) }, hgear: () => { S.hg = !S.hg; S.ho = null; render(); top0() }, hpay: d => housePay(d.k, d.id), hback: () => { const v = S.hfrom; Object.assign(S, { ho: null, hb: 0, hp: null, hd: '', hq: '', hfrom: '' }); if (v && v !== 'house') return A.view({ v }); render(); top0() },
  hchat: (d, b) => { const M = houseMates(); if (M.length === 1) A.hop({ id: d.k + M[0][0] }); else pop(b, M.map(([i, n]) => ['hop', 'chat', n, { id: d.k + i }])) },
  hjump: d => { const e = document.getElementById('m-' + d.id); if (!e) return; e.scrollIntoView({ block: 'center' }); e.classList.add('hit'); setTimeout(() => e.classList.remove('hit'), 1200) }, hcan: d => houseCancel(d.id), hpstop: d => hPics.get(d.id)?.x?.abort(), hpgo: d => picGet(d.id), hbig: (d, e) => { const m = houseTalk(S.ho, S.hb || 0).find(m => m.id === d.id), u = m?.up?.u || hPics.get(d.id)?.u; if (u) picBig(u, m.mine ? 'إنت' : m.name, `${dayAr(stamp(m.at).slice(0, 10))}، ${timeAr(stamp(m.at).slice(11, 16))}`, $(`.pic[data-pic="${d.id}"]`)) }, hunq: () => { S.hq = ''; render(); $('#hs')?.focus() }, hbox: d => { S.hb = +d.g; S.hq = ''; if (dlg().open) dlg().close(); render() },
  hmsg: (d, b) => { const m = houseTalk(S.ho, S.hb || 0).find(m => m.id === d.id); if (!m) return; const i = { id: m.id }, sent = m.state >= 0
    pop(b, [...(sent && !m.arc ? [['hrep', 'reply', 'رد', i]] : []), ...(m.note ? [['hcopy', 'copy', 'انسخ', i]] : []), ...(m.mine && sent && !m.arc ? [['hfix', 'pen', 'عدّل', i]] : []), ...(m.hist?.length ? [['hwas', 'hist', 'كان مكتوب إيه', i]] : []), ...(houseBoss() && sent ? [['harc', 'arch', m.arc ? 'رجّعها من الأرشيف' : 'أرشفها', { ...i, on: m.arc ? 0 : 1 }], ...(m.arc ? [] : [['htill', 'box', 'أرشف لحد هنا', i]]), ['hdelm', 'bin', 'امسحها من عند الكل', i, 'alek']] : []), ...(sent ? [] : [['hcan', 'x', 'الغي الإرسال', i, 'alek']])], sent && !m.arc ? tray(m) : '') },
  hrx: d => houseReact(d.id, d.e), hemoji: (d, b) => { const m = houseMsgs().find(m => m.id === d.id); if (m) pop(b, [], tray(m)) },
  hemo: d => { const m = houseMsgs().find(m => m.id === d.id), b = document.querySelector(`#m-${CSS.escape(d.id)} .wb`); if (m && b) pop(b, [], tray(m, true)) },
  hwhose: (d, b) => { const m = houseMsgs().find(m => m.id === d.id); if (m) pop(b, m.rs.map(r => r.mine ? ['hrx', r.e, 'إنت، دوس تشيله', { id: m.id, e: r.e }] : ['', r.e, m.name])) },
  hrep: d => { S.hq = d.id; render(); $('#hs')?.focus() }, hcopy: d => { const m = houseTalk(S.ho, S.hb || 0).find(m => m.id === d.id); if (m) navigator.clipboard.writeText(m.note).then(() => toast('الرسالة اتنسخت'), () => toast('المتصفح منع النسخ')) },
  harc: d => { const on = +d.on; houseDo({ do: 'arc', id: d.id, on }); toast(on ? 'اتأرشفت' : 'رجعت من الأرشيف', ...(on ? ['تراجع', () => houseDo({ do: 'arc', id: d.id, on: 0 })] : [])) }, htill: d => { const m = houseMsgs().find(m => m.id === d.id); if (m) houseShelve(S.ho, m.at) },
  hdelm: d => { const m = houseMsgs().find(m => m.id === d.id); if (!m) return; draft = { hid: d.id }; open2(`<h2>تمسح الرسالة؟</h2><p class="why">هتتمسح من عندك ومن عند ${h(m.name)}، ومابترجعش</p>${houseFoot('h-dm', 'امسحها')}`) },
  hmenu: (d, b) => { const op = S.ho, box = S.hb || 0, g = houseMsgs().find(x => x.id === op && x.kind !== 'note'), has = houseTalk(op, box).some(m => m.state >= 0)
    pop(b, box ? [['hback2', 'arch', 'رجّعها من الأرشيف'], ['hwipe', 'bin', 'امسح المحادثة دي', {}, 'alek']] : [...(has ? [['hnewc', 'plus', 'ابدأ محادثة جديدة']] : []), ...(houseBoxes(op).length ? [['holds', 'arch', 'المحادثات القديمة']] : []), ...(g ? [['harc', 'arch', g.arc ? 'رجّع العملية من الأرشيف' : 'أرشف العملية', { id: g.id, on: g.arc ? 0 : 1 }]] : []), ...(has ? [['hwipe', 'bin', 'امسح المحادثة', {}, 'alek']] : [])]) },
  hnewc: () => houseShelve(S.ho), hback2: () => { const b = S.hb; S.hb = 0; houseWhole(S.ho, 'arc', 0, b, houseEnd(S.ho, b)); toast('المحادثة رجعت') },
  holds: () => open2(`<h2>المحادثات القديمة</h2><div class="card list">${houseBoxes(S.ho).map(([k, t, , n]) => `<button type="button" class="row" data-a="hbox" data-g="${k}">${dot('arch')}<span class="mid"><b>${h(t)}</b><i>${count(n, 'رسالة واحدة', 'رسالتين', 'رسايل', 'رسالة')}</i></span>${ic('next')}</button>`).join('')}</div><div class="foot"><button class="btn soft" value="" formnovalidate>تمام</button></div>`),
  hwipe: () => open2(`<h2>تمسح المحادثة؟</h2><p class="why">كل رسايلها هتتمسح من عندك ومن عند ${h(houseWith(S.ho)[1])}، ومابترجعش${/^(chat|shop)-/.test(S.ho) ? '' : '. الفلوس والطلب زي ما هم'}</p>${houseFoot('h-wipe', 'امسحها')}`),
  came: d => { const H = S.house; H.came = (H.came || []).filter(i => i !== d.id); houseKeep(); houseCame(); if (d.to) A.hop({ id: CHAT + d.to }) },
  sosset: () => sosSet(), sosopen: d => sosOpen(d.id), sosok: () => { houseDo({ do: 'sos-ok' }); toast('اتقفلت، والعدّاد بدأ من الأول') }, hre: d => { const r = houseCan(d.id); if (r) houseSaid(r) === 1 ? houseNo(d.id) : houseOk(d.id) },
  hpx: () => { S.hp = null; render() },
  hop: d => { const p = housePays().find(p => p.msg === d.id), id = p?.id || d.id, f = houseFresh().filter(m => houseInside(id, m)).sort((a, b) => a.at - b.at); if (S.view !== 'house') S.hfrom = S.view === 'shop' ? 'shop' : ''; if (dlg().open) dlg().close()
    Object.assign(S, { view: 'house', hg: false, ho: id, hb: 0, hp: null, hd: '', hq: '', hnew: f.length ? { op: id, id: f[0].id, n: f.length } : null, hend: true }); tab.set('view', 'house'); render(); if (matchMedia('(pointer: fine)').matches) $('#hs')?.focus({ preventScroll: true }); houseRun(true); housePeek() },
  passin: d => passIn(d.m), pass: () => passes().some(p => p.mail === S.mail) ? passOff() : passOn(), mename: () => open2(`<h2>اسمك</h2><label class="f"><span>بيظهر فوق في الموقع${S.house?.last ? '، وعند أهل بيتك' : ''}</span><input name="me" maxlength="30" autocomplete="name" required value="${h(meName())}" autofocus></label>${houseFoot('me-name', 'احفظ')}`), mehouse: () => { A.view({ v: 'house' }); S.hg = true; render() },
  gin: d => shareTap(d.id), gout: () => gOut(), gstop: d => shareStop(d.id),
  login: () => login(), account: () => login('select_account'), fake: d => { dlg().close(); S.web && keepOn() ? webIn('code:' + d.m) : enter('test:' + d.m, 3600) }, keep: () => { local.set('keep', keepOn() ? '0' : '1'); render() }, sync: () => S.state === 'expired' ? login() : (S.state !== 'loading' && toast(SAY[S.state]), flush()),
  leave: () => { if (!S.pending.size || confirm('فيه تعديلات لسه ماتحفظتش على جوجل. تخرج وتسيبها؟')) leave() },
  theme: () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = t; local.set('theme', t); if (S.view === 'me') render() },
  view: d => { Object.assign(S, { hg: false, ho: null, hb: 0, hp: null, hd: '', hq: '', hfrom: '' }); if (d.v !== S.view) S.xq = S.xs = ''; if (d.v === 'house') S.ht = +d.t || 0; S.view = d.v; if (d.v === 'house') setTimeout(housePeek); S.pj = null; tab.set('view', d.v); tab.set('pj', null); render(); top0() }, who: d => { S.view = 'people'; S.who = d.id; render(); if (innerWidth < 900) scrollTo(0, 0) }, unwho: () => { S.who = null; render() },
  month: d => { let [y, m] = S.month.split('-').map(Number); m += +d.n; if (m < 1) { m = 12; y-- } if (m > 12) { m = 1; y++ } S.month = `${y}-${p2(m)}`; render() },
  add: d => txForm({ id: crypto.randomUUID(), kind: +d.k, person: S.view === 'people' ? S.who : null, cat: null, amount: 0, cur: 'EGP', date: today(), time: hms(), note: '', method: wallet(), pair: null, photo: false, due: null }), edit: d => { const t = row(d.id); if (!projTx(t)) txForm(t) },
  pay: d => { const r = row(d.id); txForm({ id: `bill-${r.id}-${r.next}`, kind: SPEND, person: null, cat: r.cat || null, amount: r.amount, cur: r.cur || 'EGP', date: today(), time: hms(), note: r.note, method: wallet(r.method, r.cur || 'EGP'), pair: null, photo: false, due: null }, { bill: r }) },
  onday: d => { $('[name=date]', dlg()).value = d.d },
  when: d => { const r = row(d.id); open2(`<h2>${h(r.note)}</h2><input type="hidden" name="id" value="${h(r.id)}"><label class="f"><span>ميعاد الدفع الجاي</span><input type="date" name="next" required value="${h(r.next)}" autofocus></label><div class="foot"><button class="btn" value="when">احفظ</button><button class="btn soft" value="" formnovalidate>إلغاء</button></div>`) },
  memo: d => { const t = row(d.id); open2(`<h2>ملاحظات العملية</h2><p class="what">${loan(t) ? arrow(t.kind) : ''}<span class="mid"><b>${h(named(detail(t)) || title(t))}</b><i>${dayAr(t.date)}</i></span>${money(t.amount, t.cur, 'k' + t.kind)}</p><input type="hidden" name="id" value="${h(t.id)}"><label class="f"><span>ليك إنت بس، ومابتظهرش في الكشف ولا الرسايل</span><textarea name="memo" rows="5" maxlength="2000" autofocus>${h(t.memo)}</textarea></label><div class="foot"><button class="btn" value="memo">احفظ</button><button class="btn soft" value="">إلغاء</button></div>`) },
  hideacct: d => { const a = D.accts.find(a => a.id === d.id); if (!a) return; put([[a.id, 'acct', { ...acctRow(a), off: true }]]); dlg()?.close(); toast(`${a.name} اتخفى، وهيظهر لوحده أول ما يدخله فلوس`, 'تراجع', () => A.unhide()) },
  unhide: () => put(D.accts.filter(idleAcct).map(a => [a.id, 'acct', { ...acctRow(a), off: false }])),
  acct: d => { const a = D.accts.find(a => a.id === d.id) || idleAccts().find(a => a.id === d.id), idle = a ? [] : idleAccts(); open2(`<h2>${a ? h(a.name) + ': فيه كام دلوقتي؟' : 'رصيد جديد'}</h2>${a ? `<input type="hidden" name="id" value="${h(a.id)}">` : `${idle.length ? `<div class="adds">${idle.map(x => `<button type="button" data-a="acct" data-id="${h(x.id)}">${ic('plus')}<span>${h(x.name)}</span></button>`).join('')}</div>` : ''}<label class="f"><span>الاسم، زي: بنك مصر</span><input name="name" required maxlength="30" autocomplete="off" autofocus></label>`}<div class="amount"><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="المبلغ" ${a ? 'autofocus' : ''}><span class="unit">${h(CURS[a?.cur || 'EGP'])}</span></div><output id="calc"></output><p class="why">الرقم ده هو الحقيقي من دلوقتي، وأي حركة تسجّلها بعده هتتخصم منه أو تتضاف له لوحدها.</p>${a && D.accts.includes(a) && bareAcct(a) && !a.off ? `<button type="button" class="btn soft" data-a="hideacct" data-id="${h(a.id)}">اخفيه لحد ما يبقى فيه فلوس</button>` : ''}<div class="foot"><button class="btn" value="acct">احفظ</button><button class="btn soft" value="" formnovalidate>إلغاء</button></div>`) },
  person: () => open2('<h2>شخص جديد</h2><input type="hidden" name="what" value="person"><label class="f"><span>الاسم</span><input name="name" required maxlength="80" autocomplete="off" autofocus></label><label class="f"><span>رقم الموبايل، للواتساب</span><input name="phone" type="tel" dir="ltr" autocomplete="off"></label><div class="foot"><button class="btn" value="person">احفظ</button><button class="btn soft" value="" formnovalidate>إلغاء</button></div>'),
  wa: d => { const p = D.people.get(d.id), b = Object.entries(p.bal).filter(x => x[1]); window.open(`https://wa.me/${waPhone(p.phone || '')}?text=` + encodeURIComponent(`السلام عليكم ${p.name}\n` + (b.length ? b.map(([c, v]) => `${v > 0 ? 'متبقي عليك' : 'متبقي ليك عندي'}: ${fmt(v)} ${CURS[c] || c}`).join('\n') : 'الحساب بيننا خالص، شكراً ليك.') + `\nبتاريخ ${full(today())}`), '_blank', 'noopener') },
  print: () => print(), mark: d => { const x = row(d.id); put([[x.id, 'item', { ...clean(x), state: x.state === +d.s ? 0 : +d.s }]]) }, drop: d => drop([d.id], 'اتشال الطلب'), close: () => { const old = D.items.filter(x => x.state === 1 || x.state === 3).map(x => [x.id, 'item', clean(x)]); put(closing()); toast('اللي اتنفّذ خرج من القائمة', 'تراجع', () => put(old)) },
  bought: () => txForm({ id: crypto.randomUUID(), kind: SPEND, person: null, cat: ['cat-basket', 'cat-tag'].find(c => D.cat.has(c)) || null, amount: 0, cur: 'EGP', date: today(), time: hms(), note: D.items.filter(x => x.state === 1).map(x => [x.name, x.qty].filter(Boolean).join(' ')).join('، ').slice(0, 120), method: wallet(), pair: null, photo: false, due: null }, { shop: true }),
  see: async (d, b) => { const f = S.photos.get('ph-' + d.id); if (!f) return toast('الصورة لسه ماترفعتش من الهاتف'); b.disabled = true; try { const u = URL.createObjectURL(await (await call('GET', `/drive/v3/files/${f.id}?alt=media`)).blob()); $('.photo').insertAdjacentHTML('afterend', `<img class="shot" src="${u}" alt="صورة الحركة">`); b.remove() } catch (e) { b.disabled = false; toast('الصورة ماتفتحتش') } },
  per: d => { let [y, m] = S.pk.split('-').map(Number); m += +d.n * S.per; while (m < 1) { m += 12; y-- } while (m > 12) { m -= 12; y++ } S.pk = `${y}-${p2(m)}`; render() },
  mcat: d => { const k = d.k, dd = +d.d; S.mc = S.mc && S.mc.k === k && S.mc.d === dd ? null : { k, d: dd }; S.mf = 'all'; S.mn = 150; render(); (S.mc ? $('.mcx') : $(`.cats [data-k="${CSS.escape(k)}"]`))?.focus({ preventScroll: !S.mc }); if (S.mc) $('.mcx')?.scrollIntoView({ block: 'start' }) },
  tcat: d => { S.tc = S.tc === d.k ? null : d.k; render(); if (S.tc != null) { $('.mcx')?.focus({ preventScroll: true }); $('.mcx')?.scrollIntoView({ block: 'start' }) } },
  mf: (d, b) => { S.mf = d.k; S.mn = 150; const top = !b.closest('.chips'); render(); $(`.chips [data-k=${d.k}]`)?.focus({ preventScroll: top }); if (top) $('.chips')?.scrollIntoView({ block: 'start' }) },
  mmore: () => { S.mn += 150; $('#msgs').innerHTML = msgList() },
  mopen: (d, b) => { const on = !S.mo.has(d.g); if (on) S.mo.add(d.g); else S.mo.delete(d.g); b.setAttribute('aria-expanded', on); b.closest('.mgrp').querySelector('.cards').innerHTML = on ? (joins.get(d.g) || []).map(msgRow).join('') : '' },
  mg: d => { S.mg = S.mg === d.k ? '' : d.k; S.mn = 150; render(); $(`.join [data-k=${d.k}]`)?.focus({ preventScroll: true }) },
  mall: d => { const ps = waiting(d), inc = +d.d > 0; if (!ps.length) return
    open2(`<h2>${count(ps.length, 'رسالة', 'رسالتين', 'رسايل', 'رسالة')} في تصنيف واحد</h2><p class="why">${inc ? 'وصلك' : 'خرج منك'} ${money(ps.reduce((x, p) => x + p.amount, 0), ps[0].cur || 'EGP', inc ? 'lak' : 'alek')}. كل رسالة هتبقى حركة بوقتها، ورصيدك مش هيتغيّر.</p><input type="hidden" name="ids" value="${h(ps.map(p => p.id).join(','))}"><label class="f cat"><span>التصنيف</span><select name="cat" autofocus>${catOptions({ kind: inc ? INCOME : SPEND, cat: null }).replace('<option value="">من غير تصنيف</option>', '<option value="" selected disabled>اختار التصنيف</option>')}</select></label><div class="foot"><button class="btn" value="all">سجّلهم</button><button class="btn soft" value="">إغلاق</button></div>`) },
  mskip: d => view(waiting(d)),
  mview: () => { const ps = D.pays.filter(p => !txOf(p)); if (ps.length) open2(`<h2>تتخطّى ${count(ps.length, 'رسالة مستنية', 'رسالتين مستنيين', 'رسايل مستنية', 'رسالة مستنية')}؟</h2><p class="why">هيفضلوا موجودين للمعاينة، وبيتحسبوا في التقرير وفي «حسب الرقم» و«حسب المبلغ»، من غير ما يبقوا حركات ولا يغيّروا رصيدك. أي رسالة توصل بعد كده هتستناك عادي.</p><input type="hidden" name="ids" value="${h(ps.map(p => p.id).join(','))}"><div class="foot"><button class="btn" value="view">تخطّاهم</button><button class="btn soft" value="">إغلاق</button></div>`) },
  recset: () => open2(`<h2>تضبط سجل الرسايل؟</h2><p class="why">السجل هيبدأ من دلوقتي. الرسايل القديمة هتفضل موجودة، بس مش هتتحسب في التقرير. تقدر ترجّعه من أوله في أي وقت.</p><div class="foot"><button class="btn" value="recset">اضبطه</button><button class="btn soft" value="">إغلاق</button></div>`),
  recall: () => record(0, 'السجل رجع من أوله'),
  dayn: d => { const { lo } = span(), n = fromDay(day(lo) + +d.n); S.day = n > today() ? today() : n; render(); $(`[data-a=dayn][data-n="${d.n}"]`)?.focus() },
  copy: d => navigator.clipboard?.writeText(d.t).then(() => toast('اتنسخ'), () => toast('النسخ مانفعش')) ?? toast('النسخ مانفعش'),
  wipe: d => { const p = payOf(d.id); if (!p) return; const { id, ...j } = p; put([wiped(p)]); dlg()?.close(); toast('الرسالة اتمسحت، والأرصدة زي ما هي', 'تراجع', () => put([[id, 'inbox', j]])) },
  msg: d => { const p = payOf(d.id); if (!p) return; const t = txOf(p), a = D.acct.get(p.acct), c = D.acct.get('acct-cash'), cash = c && a && a.id !== c.id && (a.cur || 'EGP') === (p.cur || 'EGP'), s = stamp(p.at), go = (k, l, cls = 'soft', o = '', c = '', n = '') => `<button type="button" class="btn ${cls}" data-a="rec" data-id="${h(p.id)}" data-k="${k}"${o ? ' data-o="1"' : ''}${c ? ` data-c="${c}"` : ''}${n ? ` data-n="${n}"` : ''}>${l}</button>`, give = p.dir < 0 && D.cat.get('cat-charity')
    open2(`<h2>${p.dir > 0 ? 'وصلك فلوس' : 'خرج منك فلوس'}</h2><p class="what">${arrow(p.dir > 0 ? TOOK : GAVE)}<span class="mid"><b>${h(party(p))}</b><i>${h(`${dayAr(s.slice(0, 10))}، ${timeAr(s.slice(11))}، ${a ? shown(a) : p.src}`)}</i></span>${money(p.amount, p.cur, p.dir > 0 ? 'lak' : 'alek')}</p>${payFee(p) ? `<p class="why">منها رسوم إنستاباي ${fmt(payFee(p))} جنيه، واللي اتحوّل ${fmt(payNet(p))}</p>` : ''}${payExtra(p) ? `<p class="why">ومعاها مصاريف الخدمة ${fmt(payExtra(p))} جنيه، يعني اتخصم ${fmt(p.amount + payExtra(p))}</p>` : ''}<p class="sms full">${ic('sms')}<span>${h(p.text)}</span></p>${tools(p)}<button type="button" class="btn soft" data-a="wipe" data-id="${h(p.id)}">${ic('bin')}<span>امسح الرسالة</span></button><input type="hidden" name="id" value="${h(p.id)}">
      ${p.state === 2 ? `<p class="why">${p.what === CASHBACK ? 'هدية كاش باك على المحفظة. مش جوه رصيدك لحد ما تدفع بيها، فمش بتتحسب في التقرير.' : p.odd === 'new' ? 'قلت إن مصدرها مش موثوق، فمش بتتحسب في التقرير.' : 'مش رسالة فلوس، فمش بتتحسب في التقرير.'}</p><div class="foot"><button class="btn" value="back">رجّعها للمستنية</button><button class="btn soft" value="">إغلاق</button></div>`
      : t ? `<p class="why">اتسجلت: ${h(became(p))}</p><div class="foot"><button type="button" class="btn" data-a="edit" data-id="${h(t.id)}">افتح الحركة</button><button class="btn soft" value="">إغلاق</button></div>`
      : p.state === 1 ? `<p class="why">اتسجلت، وحركتها مش موجودة دلوقتي.</p><div class="foot"><button class="btn" value="back">رجّعها للمستنية</button><button class="btn soft" value="">إغلاق</button></div>`
      : p.odd === 'new' ? `<p class="why">مصدر جديد. أكّده من البرنامج على الهاتف الأول، وبعدها تصنّفها من هنا أو من هناك.</p><div class="foot"><button class="btn soft" value="">إغلاق</button></div>` : `${p.state === 3 ? '<p class="why">اتخطّيتها، فهي للمعاينة: بتتحسب في التقرير من غير ما تبقى حركة. لو عايز تسجّلها اختار تحت.</p>' : ''}${rawJ(p) ? '<p class="why">الرسالة مش كاتبة اللي اتخصم من المحفظة. الشحن عليه ضريبة حوالي 30%، اكتب اللي اتخصم.</p>' : ''}<p class="why">تسجّلها إيه؟</p><div class="opts">${p.dir > 0 ? go(INCOME, 'دخل', '') + go(TOOK, 'حد رجّع فلوس', 'soft', '', '', 'سداد') + go(TOOK, 'سلفة من حد', 'soft', '', '', 'سلفة') : (give && p.what === 'تبرع' ? go(SPEND, h(give.name), '', '', 'cat-charity') : go(SPEND, cardBuy(p) ? h(noteOf(p)) : 'مصروف', '') + (give ? go(SPEND, h(give.name), 'soft', '', 'cat-charity') : '')) + go(GAVE, 'سلفة لحد', 'soft', '', '', 'سلفة') + go(GAVE, 'سداد لحد', 'soft', '', '', 'سداد')}${a ? go(MOVE, 'بين أرصدتي') : ''}<button type="button" class="btn soft" data-a="rfd" data-id="${h(p.id)}">استرداد</button>${openProjs(p).length ? `<button type="button" class="btn soft" data-a="pjmsg" data-id="${h(p.id)}">${p.dir > 0 ? 'فلوس من مشروع' : 'مصاريف مشروع'}</button>` : ''}${cash ? `<button type="button" class="btn soft" data-a="cashout" data-id="${h(p.id)}">${p.dir > 0 ? 'سحب كاش لحساب الغير' : 'سحب كاش لحسابي'}</button>` : ''}${go(p.dir > 0 ? INCOME : SPEND, 'أخرى', 'soft', 1)}</div><div class="foot">${p.state === 0 ? '<button class="btn soft" value="skip">تخطّى</button>' : ''}<button class="btn soft" value="">إغلاق</button></div>`}`) },
  // استرداد (REFUND في Inbox.kt): الرسالة دي رجّعت فلوس عملية قبلها، أو عملية رجّعت فلوسها. البحث بيدوّر في أي عملية
  rfast: d => { S.rfast = !S.rfast; const p = payOf(d.id); if (p) $('#rl', dlg()).innerHTML = rfdList(p) },
  rfd: d => { const p = payOf(d.id); if (!p) return; S.rq = ''; S.rfast = false; open2(`<h2>${p.dir > 0 ? 'استرداد لأنهي عملية؟' : 'رجّعت فلوس أنهي عملية؟'}</h2><p class="why">الاتنين مابيتحسبوش في الدخل ولا المصاريف، والرصيد زي ما هو.</p><div class="find">${ic('search')}<input id="rq" type="search" placeholder="دوّر باسم أو رقم أو مبلغ أو تاريخ" aria-label="دوّر على العملية"></div><input type="hidden" name="id" value="${h(p.id)}"><div id="rl">${rfdList(p)}</div><div class="foot"><button type="button" class="btn soft" data-a="msg" data-id="${h(p.id)}">رجوع</button><button class="btn soft" value="">إغلاق</button></div>`) },
  pjmsg: d => { const p = payOf(d.id); if (p) msgProj(p) },
  rfdo: d => { const p = payOf(d.id), o = d.t ? D.txm.get(d.t) : null, q = d.q ? payOf(d.q) : null; if (p && (o || q)) refund(p, o, q) },
  // نفس الحركة اللي البرنامج كان هيعملها من الرسالة (tx وmove في Inbox.kt). السلفة بس لو إنت اخترتها
  rec: d => { const p = payOf(d.id), k = +d.k, o = !!d.o, s = stamp(p.at), mine = D.acct.get(p.acct)?.name || (p.what === 'شحن' ? p.src : '')
    txForm({ id: 'pay-' + p.id, kind: k, person: null, cat: d.c && D.cat.has(d.c) ? d.c : o ? ([k === INCOME ? 'cat-plus' : 'cat-tag'].find(c => D.cat.has(c)) || null) : k === SPEND ? autoCat(p) || (cardBuy(p) && D.cat.has('cat-shop') ? 'cat-shop' : null) : k === INCOME && p.what === 'مكافأة' && D.cat.has('cat-plus') ? 'cat-plus' : null, amount: payNet(p), cur: p.cur || 'EGP', date: s.slice(0, 10), time: s.slice(11), note: o ? '' : k === MOVE ? (p.what === 'تحويل' ? '' : p.what) : k === GAVE || k === TOOK ? d.n || p.what : k === INCOME && p.what === 'مكافأة' ? `مكافأة من ${mine || p.src}` : noteOf(p), method: k === MOVE && p.dir > 0 ? '' : mine, to: k === MOVE && p.dir > 0 ? mine : '', pair: null, photo: false, due: null, sms: p.text }, { pay: p }); if (o) $('[name=note]', dlg())?.focus() },
  // دوسة بتصفّر المصاريف، أو بتخلّي اللي سلّمته المبلغ كله. ودوسة تانية بترجّع الاقتراح
  nofee: (d, b) => { const c = draft?.cash, F = dlg().querySelector('form')?.elements, v = x => fmt(x).replace(/,/g, ''); if (!c || !F?.got) return
    const on = b.getAttribute('aria-pressed') === 'true'
    if (c.them) F.got.value = v(on ? c.first : c.p.amount)
    else if (on) { F.fee.dataset.auto = '1'; const g = calc(F.got.value); F.fee.value = g == null ? '' : v(Math.max(0, c.base - g)) }
    else { delete F.fee.dataset.auto; F.fee.value = '0' }
    cashLines() },
  cashout: d => { const p = payOf(d.id), a = D.acct.get(p.acct), c = D.acct.get('acct-cash'), them = p.dir > 0, v = x => fmt(x).replace(/,/g, '')
    // سحبت لنفسك: المصاريف المكتوبة في الرسالة، وإلا فرق رصيد الرسالة عن اللي قبلها (عمولة فودافون كاش اتغيّرت من 1% لـ 5 جنيه)، وإلا 1%. سحبت لحد: الاقتراح بنفس نسبة ربحك آخر مرة. والاتنين بيتغيروا
    const base = them ? p.amount : feeOf(p) ? p.amount + feeOf(p) : drawn(p) ?? p.amount + (a.id === 'acct-vf' && p.what === 'سحب نقدي' ? Math.floor((p.amount + 50) / 100) : 0), r = +local.get('cash.rate') || 0, first = !them || !(r > 0 && r < .5) ? p.amount : p.amount - Math.round(p.amount * r / 100) * 100
    // المصاريف اللي الرسالة بتثبتها: مكتوبة فيها، أو فرق رصيدها (ممكن صفر)
    const sure = them ? null : feeOf(p) || (drawn(p) == null ? null : drawn(p) - p.amount)
    draft = { cash: { p, a, c, them, base, first, sure } }
    open2(`<h2>${them ? 'سحب كاش لحساب الغير' : 'سحب كاش لحسابي'}</h2><p class="why">${them ? `وصل ${h(shown(a))}، وسلّمت بداله كاش` : `خرج من ${h(shown(a))}، واستلمته كاش`}</p>${them ? `<div class="nofee"><label class="f"><span>سلّمت كام كاش؟</span><input name="got" inputmode="decimal" autocomplete="off" required value="${v(first)}" autofocus></label>${nofee(first === p.amount)}</div>` : `<label class="f"><span>استلمت كام كاش؟</span><input name="got" inputmode="decimal" autocomplete="off" required value="${v(first)}" autofocus></label><div class="nofee"><label class="f"><span>رسوم السحب</span><input name="fee" inputmode="decimal" autocomplete="off" data-auto="1" value="${v(Math.max(0, base - first))}"></label>${nofee(base - first <= 0)}</div><p class="why alek" id="nfw"></p>`}<div class="split" id="split" aria-live="polite"></div>${c.at ? '' : `<p class="why">${h(c.name)} هيتحسب من وقت ما تحدد رصيده</p>`}<div class="foot"><button class="btn" value="cash">سجّلها</button><button class="btn soft" value="" formnovalidate>إلغاء</button></div>`); cashLines() }
}
// المشاريع: الصفحة وفورماتها (زي Proj.kt)
const wordsShow = () => { $('#xl').innerHTML = S.view === 'dict' ? dictList() : phraseList(); S.page = ''; top0() }
const top0 = () => { scrollTo(0, 0); const m = $('#main'); if (m) m.scrollTop = 0 }
const withProj = f => d => { const p = projOf(d.id); if (p) f(p, d) }
function projDel(F) { const p = projOf(F.pid.value); if (!p) return true; const old = pRow(p); S.pj = null; tab.set('pj', null); put([[p.id, 'proj', null, true]]); toast(`اتمسح ${p.name}، وهو في السلة`, 'تراجع', () => put([[p.id, 'proj', old]])); return true }
Object.assign(A, {
  pj: d => { if (!projOf(d.id)) return; S.view = 'projs'; S.pj = d.id; tab.set('view', 'projs'); tab.set('pj', d.id); if (dlg().open) dlg().close(); render(); top0() },
  unpj: () => { S.pj = null; tab.set('pj', null); render(); top0() },
  pjnew: () => projForm({ id: crypto.randomUUID(), kind: 'run', name: '', start: today(), hue: -1, costs: [], moves: [] }),
  pjedit: withProj(p => projForm(p)), pjplus: withProj(p => actForm(p, true)), pjminus: withProj(p => actForm(p, false)), pjmove: withProj((p, d) => moveForm(p, d.k, +d.i)), pjcost: withProj((p, d) => costForm(p, +d.i)),
  pjclose: withProj(p => sellForm(p)), pjdebt: withProj(p => moveForm(p, 'add', -1, true)), pjend: withProj(p => endForm(p)), pjwal: () => walPick(),
  pjwt: withProj(p => { const old = pRow(p); put([[p.id, 'proj', { ...old, inWallet: !p.inWallet }]]); toast(p.inWallet ? 'اتشال من الرصيد المتاح' : 'اتضاف للرصيد المتاح', 'تراجع', () => put([[p.id, 'proj', old]])); walPick() })
})
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b?.closest('#pop')) unpop(); if (b) A[b.dataset.a]?.(b.dataset, b) })
document.addEventListener('pointerdown', e => { if (!e.target.closest?.('#pop')) unpop() })
document.addEventListener('contextmenu', e => { const b = e.target.closest?.('.wb')?.querySelector('.wx'); if (b && !getSelection().toString()) { e.preventDefault(); A.hmsg(b.dataset, b) } })
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('#pop')?.matches(':popover-open')) { e.preventDefault(); return unpop() }
  if (e.key === 'Enter' && e.target.id === 'hs' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); e.target.form.requestSubmit() }
  if (e.key === 'Enter' && e.target.matches?.('tr[data-a]')) A.edit(e.target.dataset)
  // Enter في خانة البحث جوه الفورم مايحفظش ولا يقفل
  if (e.key === 'Enter' && (e.target.name === 'rfq' || e.target.id === 'rq')) e.preventDefault()
  if (!S.mail || dlg().open || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return
  if (e.key === '/' && $('#q')) { e.preventDefault(); $('#q').focus() }
  if (e.code === 'KeyN') { e.preventDefault(); S.view === 'shop' ? $('#item').focus() : S.view === 'projs' ? A.pjnew() : A.add({ k: S.view === 'people' ? GAVE : SPEND }) }
})
document.addEventListener('input', e => {
  if (e.target.id === 'hs') S.hd = e.target.value
  if (e.target.id === 'q') { S.q = e.target.value; $('#list').innerHTML = peopleList() }
  if (e.target.id === 'mq') { S.mq = e.target.value; S.mn = 150; $('#msgs').innerHTML = msgList() }
  if (e.target.id === 'xq') { S.xq = e.target.value; wordsShow() }
  if (e.target.id === 'tq') { S.tq = e.target.value; $('#tl').innerHTML = txList() }
  if (e.target.id === 'rq') { S.rq = e.target.value; const p = payOf($('[name=id]', dlg())?.value); if (p) $('#rl').innerHTML = rfdList(p) }
  if (e.target.name === 'rfq' && draft?.t) refit()
  if (e.target.name === 'got' && draft?.cash) { const f = $('[name=fee]', dlg()); if (f?.dataset.auto) { const g = calc(e.target.value); f.value = g == null ? '' : fmt(Math.max(0, draft.cash.base - g)).replace(/,/g, '') } }
  if (e.target.name === 'fee') delete e.target.dataset.auto
  if (draft?.pj && dlg().open && e.target.closest?.('dialog')) { if (e.target.name === 'pest' || e.target.name === 'from') delete e.target.dataset.auto; pjPv() }
  if (e.target.name === 'got' || e.target.name === 'fee') cashLines()
  if (e.target.name === 'amount') { const v = calc(e.target.value), c = $('#calc'); if (c) c.textContent = /\d\s*[+\-*×÷\/]/.test(e.target.value) ? (v == null ? '' : '= ' + (v < 0 ? '-' : '') + fmt(v)) : ''; refit() }
})
document.addEventListener('change', async e => {
  if (e.target.dataset?.face) { const f = e.target.files[0], id = e.target.dataset.id; if (!f) return; try { setFace(id, await face192(f)) } catch (x) { console.warn(x); toast('الصورة ماتفتحتش') } return }
  if (e.target.id === 'xs') { S.xs = e.target.value; wordsShow() }
  if (e.target.name === 'ht') { S.ht = +e.target.value; S.hm = 0; S.hs = 30; render(); $('[name=ht]:checked')?.focus() }
  if (e.target.name === 'vk') { S.vk = e.target.value; S.vn = 60; render(); $('[name=vk]:checked')?.focus() }
  if (e.target.id === 'hf') { const f = e.target.files[0]; if (!f) return; try { const b = await shrink(f); S.hp = { f: b, u: URL.createObjectURL(b), ...await tiny(b) }; render(); $('#hs')?.focus() } catch (x) { console.warn(x); toast('الصورة ماتفتحتش') } return }
  if (e.target.name === 'kind') { const k = +e.target.value, r = k !== RFD ? k : backs().has(draft.t.id) ? draft.t.kind : draft.t.kind === INCOME ? INCOME : SPEND; fit(r); $('[name=cat]', dlg()).innerHTML = catOptions({ kind: r, cat: draft.t.cat }); refit() }
  if ((e.target.name === 'method' || e.target.name === 'to') && draft?.t) { const i = $(`[name=${e.target.name}_n]`, dlg()); i.hidden = e.target.value !== '+'; if (!i.hidden) i.focus() }
  if (e.target.name === 'mate') mateFit(SPEND)
  if (e.target.name === 'refund' && draft?.t) { draft.r = e.target.value; refit() }
  if (e.target.name === 'date' && draft?.t) refit()
  if (e.target.name === 'pkind' || e.target.name === 'grow') projKind()
  if (e.target.name === 'mpj' && draft?.form === 'msg') { const pay = payOf(draft.msgPay); if (pay) msgProj(pay, e.target.value, $('[name=cname]', dlg())?.value || '') }
  if (e.target.name === 'dest') { const c = $('.dcat', dlg()); if (c) c.hidden = e.target.value !== 'spend' }
  if (e.target.name === 'who' && draft?.form === 'move' && draft.i < 0) { const p = projOf(draft.pj), b = D.people.get(e.target.value)?.bal[p?.cur || 'EGP'] || 0; $('[name=pamt]', dlg()).value = b > 0 ? amt(b) : '' }
  if (draft?.pj && dlg().open && e.target.closest?.('dialog')) { if (e.target.name === 'from') delete e.target.dataset.auto; pjPv() }
  if (e.target.name === 'by') { S.by = e.target.value; S.tc = null; render(); $('[name=by]:checked')?.focus() }
  if (e.target.name === 'per') { S.per = +e.target.value; S.pk = ''; render(); $('[name=per]:checked')?.focus() }
  if (e.target.name === 'rday') { S.day = e.target.value; render(); $('[name=rday]')?.focus() }
  if (e.target.name === 'rfrom' || e.target.name === 'rto') { S[e.target.name === 'rfrom' ? 'from' : 'to'] = e.target.value; render(); $(`[name=${e.target.name}]`)?.focus() }
  if (e.target.name === 'cur' && draft?.t) { for (const n of ['method', 'to']) { const s = $(`[name=${n}]`, dlg()); s.innerHTML = acctOptions(e.target.value, n === 'method' ? wallet('', e.target.value) : ''); $(`[name=${n}_n]`, dlg()).hidden = true } refit() }
  if (e.target.name === 'file' && e.target.files[0]) try { draft.photo = await shrink(e.target.files[0]); e.target.previousElementSibling.textContent = 'الصورة جاهزة، هتترفع مع الحفظ' } catch { toast('الصورة ماتفتحتش') }
})
document.addEventListener('submit', async e => {
  if (e.target.dataset.f === 'items') { e.preventDefault(); const v = $('#item').value; $('#item').value = ''; addItems(v.split(/[،,\n؛]/).map(s => s.trim()).filter(Boolean)); $('#item').focus(); return }
  if (e.target.dataset.f === 'hsay') { e.preventDefault(); const v = $('#hs').value.trim(); if (v || S.hp) houseSay(S.ho, v); return }
  const v = e.submitter?.value, F = e.target.elements
  if (v === 'me-name') { const n = F.me.value.trim(); if (!n) { e.preventDefault(); return toast('اكتب الاسم') } return setName(n) }
  if (/^dw-/.test(v || '')) { if (dictSave(v, F) === false) e.preventDefault(); return }
  if (/^tx-/.test(v || '')) { if (phraseSave(v, F) === false) e.preventDefault(); return }
  if (/^(ct|gr)-/.test(v || '')) { if (catSave(v, F) === false) e.preventDefault(); return }
  if (/^h-/.test(v || '')) { if (houseSave(v, F) === false) e.preventDefault(); return }
  if (/^pj/.test(v || '')) { const ok = v === 'pjsave' ? projSave(F) : v === 'pjmsg' ? msgSave(F) : v === 'pjdel' ? projDel(F) : v === 'pjmv' ? moveSave(F) : v === 'pjmvdel' ? (moveDel(), true) : v === 'pjcs' || v === 'pjcsdel' ? costSave(F, v === 'pjcsdel') : v === 'pjsell' || v === 'pjopen' ? sellSave(F, v === 'pjopen') : (endSave(F, v === 'pjend0'), true); if (!ok) e.preventDefault(); return }
  if (v === 'save') { e.preventDefault(); e.submitter.disabled = true; const pay = draft?.pay; const sv = await save(F); if (sv === 'ask') dlg().close(); else if (sv) { const t = pay && D.byPay.get(pay.id), sim = t ? similar(pay, t) : []; if (sim.length) alike(sim, D.cat.get(t.cat), pay); else dlg().close(); toast('اتحفظت') } else if (e.submitter.isConnected) e.submitter.disabled = false }
  if (v === 'view') view(waiting({ ids: F.ids.value }))
  if (v === 'recset') record(clock(), 'السجل بيبدأ من دلوقتي')
  if (v === 'alike') { const c = D.cat.get(F.cat.value), ps = [...e.target.querySelectorAll('[name=al]:checked')].map(x => payOf(x.value)).filter(p => p && p.state === 0 && !txOf(p)); if (c && ps.length) recAll(ps, c) }
  if (v === 'del') dropTx(draft.t)
  if (v === 'when') { const r = row(F.id.value), old = clean(r), next = F.next.value; if (next !== r.next) { put([[r.id, 'recur', { ...old, next, day: +next.slice(8) }]]); toast(`${r.note}: ميعادها ${full(next)}`, 'تراجع', () => put([[r.id, 'recur', old]])) } }
  if (v === 'memo') { const j = clean(row(F.id.value)), s = F.memo.value.trim(); if (s !== (j.memo || '')) { const old = { ...j }; if (s) j.memo = s; else delete j.memo; put([[F.id.value, 'tx', j]]); toast(s ? 'اتحفظت الملاحظة' : 'اتمسحت الملاحظة', 'تراجع', () => put([[F.id.value, 'tx', old]])) } }
  if (v === 'acct') {
    const a0 = D.accts.find(a => a.id === F.id?.value) || WALS.find(a => a.id === F.id?.value), n = calc(F.amount.value), name = a0 ? a0.name : F.name.value.trim(), a = a0 || idleAccts().find(x => norm(x.name) === norm(name)), dup = !a && D.accts.some(x => norm(x.name) === norm(name))
    if (n == null || n < 0 || !name || dup) { e.preventDefault(); return toast(dup ? 'الاسم ده موجود قبل كده' : !name ? 'اكتب الاسم' : 'اكتب المبلغ') }
    put([[a?.id || crypto.randomUUID(), 'acct', { icon: 'bank', cur: 'EGP', src: '', sort: 99, ...(a ? acctRow(a) : {}), name, bal: n, at: today() + 'T' + hms(), msg: false, wait: 0, ...(a?.off ? { off: false } : {}) }]]); toast(`اتحفظ رصيد ${name}`)
  }
  if (v === 'all') { const c = D.cat.get(F.cat.value); if (!c) { e.preventDefault(); return toast('اختار التصنيف') } recAll(waiting({ ids: F.ids.value }), c) }
  if (v === 'skip' || v === 'back') { const p = payOf(F.id.value); if (p) { const { id, ...j } = p; put([[id, 'inbox', { ...j, state: v === 'skip' ? 3 : 0 }]]); toast(v === 'skip' ? 'اتخطّت، وفضلت للمعاينة' : 'رجعت للمستنية', 'تراجع', () => put([[id, 'inbox', j]])) } }
  // سحب كاش: التحويل بين الكاش والرصيد مش دخل ولا مصروف، والفرق بس ربح أو مصاريف (زي Inbox.cash). الرصيد بيتحسب من آخر مرة اتحدد فيها، فالقديم مابيغيّروش
  if (v === 'cash') {
    const c = draft?.cash, got = calc(F.got.value), fee = c?.them ? 0 : calc(F.fee.value || '0')
    if (!c || !(got > 0) || fee == null || fee < 0) { e.preventDefault(); return toast('اكتب المبلغ') }
    const { p, a, them } = c, cash = c.c, s = stamp(p.at), diff = them ? p.amount - got : fee, base = { person: null, cur: p.cur || 'EGP', date: s.slice(0, 10), time: s.slice(11), pair: null, photo: false, due: null, sms: p.text }
    const out = [['pay-' + p.id, 'tx', { ...base, kind: MOVE, cat: null, amount: got, note: p.what === 'تحويل' ? '' : p.what, method: them ? cash.name : a.name, to: them ? a.name : cash.name }]]
    if (diff) out.push(['pay-' + p.id + '-x', 'tx', { ...base, kind: them && diff > 0 ? INCOME : SPEND, cat: them && diff > 0 ? 'cat-cashgain' : 'cat-cashfee', amount: Math.abs(diff), note: them && diff > 0 ? 'ربح سحب كاش' : 'رسوم سحب كاش', method: a.name }])
    for (const [ci, name, icon, income, group, sort] of [['cat-cashfee', 'رسوم سحب', 'atm', false, OTHER, 90], ['cat-cashgain', 'أرباح سحب', 'sales', true, '', 91]]) if (!D.cat.has(ci)) out.push([ci, 'cat', { name, icon, income, budget: 0, sort, group }])
    const { id, ...pj } = p; out.push([id, 'inbox', { ...pj, state: 1 }])
    if (them && p.amount && got !== p.amount) local.set('cash.rate', String((p.amount - got) / p.amount))
    put(out); toast(them ? 'اتسجلت سحب كاش لحساب الغير' + (diff > 0 ? '، ربحك ' + fmt(diff) : '') : 'اتسجلت سحب كاش لحسابي' + (fee ? '، مصاريف ' + fmt(fee) : ''), 'تراجع', () => put([...out.filter(x => x[1] === 'tx').map(([i, t, j]) => [i, t, j, true]), [id, 'inbox', pj]]))
  }
  if (v === 'person') { const n = F.name.value.trim(); if ([...D.people.values()].some(p => norm(p.name) === norm(n))) { e.preventDefault(); return toast('الاسم ده موجود قبل كده') } const id = crypto.randomUUID(); S.view = 'people'; S.who = id; put([[id, 'person', { name: n, phone: F.phone.value.trim(), group: '', note: '', limit: 0, created: today(), waEvery: '', waDay: 0 }]]) }
})
document.addEventListener('DOMContentLoaded', () => {
  document.documentElement.dataset.theme = local.get('theme') || 'dark'; if (tab.get('say')) { toast(tab.get('say'), 'تمام', () => { }); tab.set('say', null) }
  // البصمة شغالة: كل فتحة جديدة للموقع بتسأل عليها، والريفرش لأ
  S.web = local.get('web') === '1'; housePost({ op: 'web' }).then(o => { S.web = !!o.on; local.set('web', S.web ? '1' : '0') }).catch(e => console.warn(e))
  const mine = tab.get('tok'), t = okTok(mine) || savedTok(), m = tab.get('mail'); if (t && (mine || !passes().some(p => p.mail === t.mail))) { S.mail = null; S.boot = t.mail || m || ''; S.state = 'loading'; enter(t.tok, (t.exp - Date.now()) / 1000 + 60) } else if (stay() && (mine || !passes().some(p => p.mail === stay().mail))) comeBack(); else if (m && tab.get('pending')) toast('فيه تعديلات مستنية تتحفظ. ادخل بنفس الحساب: ' + m)
  render()
})
