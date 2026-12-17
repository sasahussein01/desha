/* أدوات ديشا — بتشتغل جوه الصفحة. مفيش أي نداء لسيرفر من هنا. */

const AR = (n) => new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 6 }).format(n);

/* ---------- حاسبة آمنة (من غير eval) ---------- */
function calc(expr) {
  const s = String(expr).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[×xX]/g, '*').replace(/÷/g, '/').replace(/[,\s]/g, '');
  let i = 0;
  const num = () => {
    const start = i;
    while (i < s.length && /[0-9.]/.test(s[i])) i++;
    if (start === i) throw new Error('رقم ناقص');
    let v = parseFloat(s.slice(start, i));
    if (s[i] === '%') { i++; v = v / 100; }
    return v;
  };
  const factor = () => {
    if (s[i] === '(') { i++; const v = sum(); if (s[i] !== ')') throw new Error('قوس ناقص'); i++; return v; }
    if (s[i] === '-') { i++; return -factor(); }
    if (s[i] === '+') { i++; return factor(); }
    return num();
  };
  const product = () => {
    let v = factor();
    while (s[i] === '*' || s[i] === '/' || s[i] === '%') {
      const op = s[i++];
      const r = factor();
      if (op === '*') v *= r;
      else if (op === '/') { if (r === 0) throw new Error('قسمة على صفر'); v /= r; }
      else v %= r;
    }
    return v;
  };
  const sum = () => {
    let v = product();
    while (s[i] === '+' || s[i] === '-') {
      const op = s[i++];
      const r = product();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  if (!s) throw new Error('فاضي');
  const v = sum();
  if (i < s.length) throw new Error('فيه حاجة زيادة');
  if (!isFinite(v)) throw new Error('نتيجة غير معرّفة');
  const rounded = Math.round(v * 1e6) / 1e6;
  return { value: rounded, text: AR(rounded) + '  (=' + String(rounded) + ')' };
}

/* ---------- التاريخ والوقت ---------- */
function nowTZ(tz) {
  const zone = tz || 'Africa/Cairo';
  const d = new Date();
  const f = (opts) => new Intl.DateTimeFormat('ar-EG', Object.assign({ timeZone: zone }, opts)).format(d);
  const date = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const time = f({ hour: '2-digit', minute: '2-digit', hour12: true });
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return { text: date + ' — الساعة ' + time + ' (توقيت ' + zone + '، ' + iso + ')' };
}

/* ---------- هاش ---------- */
const enc = new TextEncoder();
async function hashText(text, algo) {
  const a = ['SHA-256', 'SHA-1', 'SHA-512'].includes(String(algo).toUpperCase()) ? String(algo).toUpperCase() : 'SHA-256';
  const d = new Uint8Array(await crypto.subtle.digest(a, enc.encode(String(text))));
  const hex = [...d].map(b => b.toString(16).padStart(2, '0')).join('');
  return { text: a + ': ' + hex };
}

/* ---------- ترميز ---------- */
function encDec(text, format, direction) {
  const t = String(text);
  const fmt = String(format || 'base64').toLowerCase();
  const dir = String(direction || 'encode').toLowerCase();
  const toB64 = (b) => btoa(String.fromCharCode(...b));
  const fromB64 = (s) => { const x = atob(s.replace(/\s+/g, '')); const o = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) o[i] = x.charCodeAt(i); return o; };
  if (fmt === 'url') {
    return { text: dir === 'decode' ? decodeURIComponent(t) : encodeURIComponent(t) };
  }
  if (fmt === 'hex') {
    if (dir === 'decode') {
      const c = t.replace(/[^0-9a-fA-F]/g, '');
      const o = new Uint8Array(c.length / 2);
      for (let i = 0; i < o.length; i++) o[i] = parseInt(c.substr(i * 2, 2), 16);
      return { text: new TextDecoder().decode(o) };
    }
    return { text: [...enc.encode(t)].map(b => b.toString(16).padStart(2, '0')).join('') };
  }
  return { text: dir === 'decode' ? new TextDecoder().decode(fromB64(t)) : toB64(enc.encode(t)) };
}

/* ---------- كلمة مرور ---------- */
const POOLS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/'
};
function genPassword(len, classes) {
  const n = Math.max(8, Math.min(64, parseInt(len, 10) || 20));
  let chars = '';
  const want = Array.isArray(classes) && classes.length ? classes : ['lower', 'upper', 'digits', 'symbols'];
  for (const c of want) if (POOLS[c]) chars += POOLS[c];
  if (!chars) chars = POOLS.lower + POOLS.digits;
  const a = new Uint32Array(1);
  let out = '';
  for (let i = 0; i < n; i++) { crypto.getRandomValues(a); out += chars[a[0] % chars.length]; }
  const bits = Math.round(n * Math.log2(chars.length));
  return { text: out, summary: out, extra: bits + ' بت' };
}

/* ---------- عدّ الكلمات ---------- */
function countText(text) {
  const t = String(text).trim();
  const words = t ? t.split(/\s+/).filter(Boolean).length : 0;
  return { text: 'كلمات: ' + words + ' · حروف: ' + [...t.replace(/\s/g, '')].length + ' · بالمسافات: ' + t.length };
}

/* ---------- تحويل وحدات ---------- */
const UNITS = {
  length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, ft: 0.3048, in: 0.0254, yd: 0.9144 },
  weight: { kg: 1, g: 0.001, mg: 0.000001, ton: 1000, lb: 0.45359237, oz: 0.028349523125 },
  data: { b: 1, kb: 1024, mb: 1048576, gb: 1073741824, tb: 1099511627776 },
  time: { s: 1, min: 60, hour: 3600, day: 86400, week: 604800 }
};
function convert(v, from, to) {
  const val = parseFloat(v);
  if (!isFinite(val)) throw new Error('رقم غير صالح');
  const f = String(from || '').toLowerCase();
  const t = String(to || '').toLowerCase();
  const temps = { c: 'c', celsius: 'c', '°c': 'c', f: 'f', fahrenheit: 'f', '°f': 'f', k: 'k', kelvin: 'k' };
  if (temps[f] && temps[t]) {
    let c = val;
    if (temps[f] === 'f') c = (val - 32) * 5 / 9;
    if (temps[f] === 'k') c = val - 273.15;
    let out = c;
    if (temps[t] === 'f') out = c * 9 / 5 + 32;
    if (temps[t] === 'k') out = c + 273.15;
    const r = Math.round(out * 1000) / 1000;
    return { text: AR(val) + ' ' + from + ' = ' + AR(r) + ' ' + to };
  }
  for (const kind of Object.keys(UNITS)) {
    const u = UNITS[kind];
    if (u[f] && u[t]) {
      const r = Math.round((val * u[f] / u[t]) * 1e6) / 1e6;
      return { text: AR(val) + ' ' + from + ' = ' + AR(r) + ' ' + to };
    }
  }
  throw new Error('الوحدتين مش من نفس النوع');
}

/* ---------- فحص رابط ---------- */
const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'cutt.ly', 'is.gd', 'rb.gy', 'ow.ly', 'shorturl.at', 'rebrand.ly', 't.ly', 'tiny.cc'];
const EXEC = ['exe', 'scr', 'bat', 'cmd', 'msi', 'apk', 'jar', 'vbs', 'ps1', 'pif', 'hta', 'lnk', 'com', 'reg'];
const HOMOGLYPH = /[\u0400-\u04FF\u0370-\u03FF]/;
const BRANDS = ['paypal', 'apple', 'google', 'microsoft', 'facebook', 'instagram', 'whatsapp', 'netflix', 'amazon', 'binance', 'vodafone', 'instapay', 'nbe', 'banquemisr'];

function checkLink(rawUrl) {
  let raw = String(rawUrl || '').trim();
  if (!raw) throw new Error('رابط فاضي');
  if (!/^[a-z]+:\/\//i.test(raw)) raw = 'https://' + raw;
  const u = new URL(raw);
  const host = u.hostname.toLowerCase();
  const flags = [];
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith('[');
  if (u.protocol === 'http:') flags.push('من غير تشفير (http)');
  if (isIp) flags.push('الدومين عنوان IP');
  if (host.includes('xn--')) flags.push('دومين punycode');
  if (HOMOGLYPH.test(host)) flags.push('حروف مش لاتينية في الدومين');
  if (host.split('.').length >= 5) flags.push('سلسلة ساب-دومين طويلة');
  if (u.port && u.port !== '80' && u.port !== '443') flags.push('بورت غير معتاد: ' + u.port);
  if (u.username || u.password || raw.split('?')[0].includes('@')) flags.push('علامة @ في الرابط');
  const ext = (u.pathname.split('.').pop() || '').toLowerCase();
  if (EXEC.includes(ext)) flags.push('ملف تنفيذي: .' + ext);
  if (SHORTENERS.includes(host.replace(/^www\./, ''))) flags.push('رابط مختصر بيخبّي الوجهة');
  const h2 = host.replace(/^www\./, '');
  const brand = BRANDS.find(b => h2.includes(b));
  const registrable = h2.split('.').slice(-2).join('.');
  if (brand && !registrable.startsWith(brand) && !registrable.includes(brand + '.')) flags.push('اسم براند مش في الدومين الأصلي');
  if ((h2.match(/-/g) || []).length >= 2 && /login|secure|verify|update|account|signin|wallet/.test(h2)) flags.push('دومين شبه صفحة دخول');
  return {
    text: flags.length ? host + ' — ' + flags.join(' · ') : host + ' — مفيش علامات معروفة (الفحص شكلي بس)'
  };
}

/* ---------- السجل ---------- */
export const TOOLS = {
  calc: { label: 'الحاسبة', run: async (a) => calc(a.expr) },
  now: { label: 'التاريخ والوقت', run: async (a) => nowTZ(a.timezone) },
  hash: { label: 'هاش', run: async (a) => hashText(a.text, a.algo) },
  encode: { label: 'ترميز', run: async (a) => encDec(a.text, a.format, a.direction) },
  password: { label: 'كلمة مرور', run: async (a) => genPassword(a.length, a.classes) },
  linkcheck: { label: 'فحص رابط', run: async (a) => checkLink(a.url) },
  count: { label: 'عدّ الكلمات', run: async (a) => countText(a.text) },
  convert: { label: 'تحويل وحدات', run: async (a) => convert(a.value, a.from, a.to) }
};

export const TOOL_PROMPT = `عندك أدوات بتنفّذ فعلاً. لو السؤال محتاج حساب أو تاريخ أو هاش أو ترميز أو تحويل وحدات أو فحص رابط أو عدّ كلمات أو توليد باسورد، اطلب الأداة.
الشكل: بلوك واحد بس، بالظبط كده، ومفيش أي كلام معاه:
\`\`\`tool
{"tool":"calc","args":{"expr":"1250*3"}}
\`\`\`
الأدوات وأرقامها:
- calc {"expr":"..."} حساب حسابي. مثال: "1250*3" أو "300*20%"
- now {"timezone":"Africa/Cairo"} التاريخ والوقت واليوم
- hash {"text":"...","algo":"SHA-256|SHA-1|SHA-512"}
- encode {"text":"...","format":"base64|hex|url","direction":"encode|decode"}
- password {"length":20,"classes":["lower","upper","digits","symbols"]}
- linkcheck {"url":"..."} فحص رابط مشبوه
- count {"text":"..."} عدّ الكلمات والحروف
- convert {"value":10,"from":"km","to":"mi"} تحويل وحدات (طول/وزن/حرارة/بيانات)
بعد ما ترجعلك نتيجة الأداة، اكتب الرد النهائي بالعربي على أساس النتيجة الحقيقية. لو مش محتاج أداة، جاوب عادي من غير أي بلوك.`;

export function parseToolCall(text) {
  const m = String(text).match(/```tool\s*([\s\S]*?)```/i);
  if (!m) return null;
  let obj;
  try { obj = JSON.parse(m[1].trim()); } catch { return { error: 'json' }; }
  if (!obj || typeof obj.tool !== 'string' || !TOOLS[obj.tool]) return { error: 'tool' };
  const args = (obj.args && typeof obj.args === 'object') ? obj.args : {};
  return { name: obj.tool, args };
}

export async function runTool(name, args) {
  const t = TOOLS[name];
  if (!t) return { ok: false, text: 'أداة غير معروفة: ' + name };
  try {
    const r = await t.run(args || {});
    return { ok: true, label: t.label, text: String(r.text || ''), extra: r.extra || '' };
  } catch (e) {
    return { ok: false, label: t.label, text: 'الأداة ما قدرتش تنفّذ: ' + (e && e.message ? e.message : 'خطأ') };
  }
}
