/*!
 * 升學簡章查詢（正式前台，J 版 — 7C 依學校 ＋ 版本 6 依校系 整合定案版）
 * 掛載點：<div id="admission-brochures-app" data-base="資料網址/" [data-consult="洽詢連結"] [data-mode="staff"]></div>
 * data-token / data-token-url:外掛設了網站密鑰時帶的資料通行證與換新網址(Worker 驗證用)。
 * data-mode="staff" 是同仁版(篩選顯示系組數、並排比較可另存 PDF);沒寫是學生版,功能較精簡。
 * 純 Vanilla JavaScript 零外掛架構，完整保留 TBEngine 核心引擎。
 */
(function () {
  'use strict';
  var root = document.getElementById('admission-brochures-app');
  if (!root || root.getAttribute('data-tb-ready')) return;
  root.setAttribute('data-tb-ready', '1');
  root.innerHTML = '';
  window.TB_SITE_ROOT = root;
  window.TB_SITE_STAFF = root.getAttribute('data-mode') === 'staff';
  window.TB_SITE_BASE = (root.getAttribute('data-base') || '').replace(/\/?$/, '/');
  window.TB_SITE_TOKEN = root.getAttribute('data-token') || '';
  window.TB_TOKEN_URL = root.getAttribute('data-token-url') || '';
  // D442:學校專頁(外掛 SEO 頁)的轉址網址;外掛沒給(舊版外掛、本機預覽)時不顯示連結
  window.TB_SCHOOL_PAGE = root.getAttribute('data-school-page') || '';

  /*!
   * 前台共用引擎：讀資料、規則比對、計數、收藏、網址狀態。
   */
  window.TBEngine = (function () {
    'use strict';

    var FAV_KEY = 'tb_favorites';
    var SAVED_KEY = 'tb_cmp_saved';
    var FIELDS_KEY = 'tb_cmp_fields';
    var CONSULT_URL = 'https://surl.tkb.com.tw/2HRvU2';
    var NOTE = '本站資料由AI擷取簡章整理而成，實際招生資訊請以各校最新公告之官方簡章為準。如發現資料有誤或遺漏，歡迎與我們聯繫反映。';

    var CHANNEL_DEFS = {
      '暑轉': { slug: 'transfer', hint: '大學暑假轉學考' },
      '寒轉': { slug: 'winter', hint: '大學寒假轉學考' },
      '特殊選才': { slug: 'special', hint: '大學、科大特殊選才' },
      '研究所甄試': { slug: 'grad-review', hint: '碩士班推甄' },
      '研究所一般生': { slug: 'grad-exam', hint: '碩士班考試入學' },
      '在職專班': { slug: 'in-service', hint: '碩士在職專班', mainIdentity: '在職生' }
    };
    function channelDef(ch) { return CHANNEL_DEFS[ch] || { slug: ch, hint: '' }; }

    var REGIONS = ['北區', '桃竹苗', '中彰投雲', '嘉南', '高屏', '花東', '外島'];
    var REMARK_TAGS = [
      { re: /全英授課|全英語授課/, not: /部分課程英語授課|部分[^,,。]*英語授課/, t: '全英授課' },
      { re: /部分課程英語授課|部分[^,,。]*英語授課/, t: '部分英語授課' },
      { re: /不得轉系|不可轉系|不得申請轉系/, t: '不得轉系' },
      { re: /不得(申請)?(輔系|雙主修)|不可(輔系|雙主修)/, t: '不可雙主修/輔系' },
      { re: /相關(科系|學系|系組|系所|領域)/, t: '限相關科系' }
    ];
    var ORAL = /面試|口試|口頭/;
    var PRACTICAL = /術科|演出|演奏|演唱|主修|展演|實作|刀工|繪畫|素描|創意設計|音樂性|技巧性/;
    var SUBJECT = /資料結構|資料庫|資料科學|機器學習|深度學習/;
    var DOCS = /審|書面|資料|成績|自傳|讀書計畫|履歷|簡歷|作品|動機|表現|證明|證照|研究計畫|推薦|報告|學習|修業|其他|經歷|經驗|成就|資歷|年資|潛力|能力|知能|規劃|展望|特質|儀態|理由|表達|自我介紹|理解|複試|初試|初審|滿分/;
    var WRITTEN = /筆試/;
    var GROUP_LABEL = /^(選項|選考|組合|方案)\s*[\d一二三四五六七八九十]*$/;
    var CAT_ORDER = ['筆試', '書審', '面試', '術科'];

    function guessCats(n) {
      var c = [];
      if (ORAL.test(n)) c.push('面試');
      if (PRACTICAL.test(n)) c.push('術科');
      if (WRITTEN.test(n)) { c.push('筆試'); if (/審/.test(n)) c.push('書審'); }
      if (!ORAL.test(n) && !PRACTICAL.test(n) && !WRITTEN.test(n) && !SUBJECT.test(n) && DOCS.test(n)) c.push('書審');
      return c.length ? c : ['筆試'];
    }

    // 學校條件(使用者 2026-12-11):選項顯示簡稱、常查的學校排前面(前 41 所,其後只是簡稱);沒列在表上的去掉「國立」與財團法人字樣、「科技大學」縮成「科大」
    var SCHOOL_SHORT = '國立臺灣大學:臺大,國立清華大學:清大,國立陽明交通大學:陽明交大,國立成功大學:成大,國立政治大學:政大,國立臺灣師範大學:臺師大,國立中央大學:中央,國立中興大學:中興,國立中山大學:中山,國立中正大學:中正,國立臺北大學:北大,國立臺灣科技大學:臺科大,國立臺北科技大學:北科大,國立彰化師範大學:彰師大,國立高雄師範大學:高師大,國立臺灣海洋大學:海大,國立東華大學:東華,國立暨南國際大學:暨大,國立嘉義大學:嘉大,國立高雄大學:高大,國立高雄科技大學:高科大,國立雲林科技大學:雲科大,國立臺北教育大學:北教大,臺北市立大學:北市大,輔仁大學:輔大,東吳大學:東吳,淡江大學:淡江,中原大學:中原,逢甲大學:逢甲,東海大學:東海,中國文化大學:文化,元智大學:元智,長庚大學:長庚,臺北醫學大學:北醫,高雄醫學大學:高醫,中國醫藥大學:中國醫,銘傳大學:銘傳,世新大學:世新,靜宜大學:靜宜,義守大學:義守,實踐大學:實踐,國立臺北商業大學:北商大,國立高雄餐旅大學:高餐大,國立臺中教育大學:中教大,國立臺灣體育運動大學:臺體大,國立臺灣藝術大學:臺藝大,國立臺南藝術大學:南藝大,國立臺北護理健康大學:北護大,國立臺北藝術大學:北藝大,國立體育大學:體大,國立臺南大學:南大,國立臺東大學:東大,國立聯合大學:聯大,國立宜蘭大學:宜大,國立金門大學:金大,國立屏東大學:屏大,中山醫學大學:中山醫,文藻外語大學:文藻,嘉南藥理大學:嘉藥,元培醫事科技大學:元培,德明財經科技大學:德明,中華醫事科技大學:華醫,馬偕醫學大學:馬偕醫,臺北城市科技大學:北城科大,台北海洋科技大學:北海科大,台南應用科技大學:南應大,宏國德霖科技大學:德霖科大,崇右影藝科技大學:崇右,中信金融管理學院:中信金融,德育護理健康學院:德育護理,黎明技術學院:黎明技院,南亞技術學院:南亞技院'.split(',').reduce(function (o, x, i) { x = x.split(':'); o[x[0]] = { s: x[1], i: i < 41 ? i : -1 }; return o; }, {});
    // D439:學校搜尋簡稱。搜尋詞剛好是某校簡稱(台大、清大、北科)時只配到那一所(系名、組別、考科含這個詞的列照舊找得到),不用跳字比對。
    // 試算表 School_Master 的 short_names 有發布時以它為準(init 讀 manifest.school_alias);這裡是沒發布時的內建表,
    // = 上面的短名 + 下面的常用叫法(和 src/core/schoolalias.js 的初始資料相同,tests/d439.test.js 檢查)
    var SCHOOL_ALIAS_EXTRA = '國立陽明交通大學:交大、陽交大,國立臺灣師範大學:師大,國立中央大學:中大,國立中興大學:興大,國立臺灣科技大學:臺科,國立臺北科技大學:北科,' +
      '國立高雄科技大學:高科,國立雲林科技大學:雲科,中國文化大學:文大,國立虎尾科技大學:虎科大、虎尾科大,國立屏東科技大學:屏科大,國立勤益科技大學:勤益,' +
      '國立臺中科技大學:中科大,朝陽科技大學:朝陽,明志科技大學:明志,亞洲大學:亞大,大葉大學:大葉,真理大學:真理';
    function builtinSchoolAlias() {
      var o = {};
      Object.keys(SCHOOL_SHORT).forEach(function (k) { o[k] = [SCHOOL_SHORT[k].s]; });
      SCHOOL_ALIAS_EXTRA.split(',').forEach(function (x) { x = x.split(':'); o[x[0]] = (o[x[0]] || []).concat(x[1].split('、')); });
      return o;
    }
    /** { 正式校名: [簡稱...] } → { 簡稱(搜尋用寫法): [正式校名...] } */
    function schoolTerms(o) {
      var out = {};
      Object.keys(o || {}).forEach(function (full) {
        [].concat(o[full] || []).forEach(function (s) { var k = norm(s); if (k && (out[k] = out[k] || []).indexOf(full) < 0) out[k].push(full); });
      });
      return out;
    }
    var SCHOOL_TERMS = null; // 第一次搜尋時才建(norm 在後面定義)
    function schoolShort(name) { var h = SCHOOL_SHORT[name]; return h ? h.s : String(name || '').replace(/^.*財團法人/, '').replace(/^國立/, '').replace(/科技大學$/, '科大'); }
    var MULTI_OPS = [['any', '是其中之一'], ['not', '不是']];
    var MULTI_ALL_OPS = [['any', '符合其中之一'], ['all', '同時符合'], ['not', '排除']];
    var FIELDS = {
      status: { label: '報名狀態', ask: '現在就要能報名嗎?', type: 'multi', ops: MULTI_OPS, group: '時間', options: ['報名中', '3 天內截止', '尚未開始', '已截止', '日期未定'], get: function (r) { return r.x.status; } },
      period: { label: '報名期間', type: 'date', ops: [['overlap', '與此期間重疊'], ['endBy', '截止日不晚於'], ['startFrom', '開始日不早於']], group: '時間' },
      ownership: { label: '公私立', type: 'multi', ops: MULTI_OPS, group: '學校', options: ['國立', '私立'], get: function (r) { return r.type ? [r.type] : []; } },
      kind: { label: '學校體系', type: 'multi', ops: MULTI_OPS, group: '學校', options: ['大學', '科大'], get: function (r) { return r.kind ? [r.kind] : []; } },
      region: { label: '地區', type: 'multi', ops: MULTI_OPS, group: '學校', options: REGIONS, get: function (r) { return r.region ? [r.region] : []; } },
      school: { label: '學校', type: 'multi', ops: MULTI_OPS, group: '學校', show: schoolShort, get: function (r) { return r.school ? [r.school] : []; } },
      joint: { label: '聯招', type: 'multi', ops: MULTI_OPS, group: '學校', get: function (r) { return r.joint ? [r.joint] : []; } },
      grade: { label: '年級', type: 'multi', ops: MULTI_OPS, group: '系所', options: ['二年級', '三年級', '四年級'], get: function (r) { return r.grade ? [r.grade] : []; } },
      identity: { label: '身分', type: 'multi', ops: MULTI_OPS, group: '系所', get: function (r) { return r.x.identity ? [r.x.identity] : []; } },
      quota: { label: '名額', type: 'num', unit: '名', ops: [['gte', '至少'], ['lte', '不超過'], ['between', '介於']], group: '系所', presets: [5, 10, 20, 50], get: function (r) { return r.quota === null || r.quota === '' ? NaN : +r.quota; } },
      group: { label: '招生組別', type: 'text', ops: [['has', '包含'], ['hasNot', '不包含']], group: '系所', placeholder: '例如：資安、英語', get: function (r) { return (r.group || '') + ' ' + (String(r.department || '').match(/[((][^()()]*[))]/g) || []).join(' '); } },
      tags: { label: '備註特性', type: 'multi', ops: MULTI_ALL_OPS, multiValued: true, group: '系所', options: REMARK_TAGS.map(function (t) { return t.t; }), get: function (r) { return r.x.tags; } },
      isNew: { label: '今年新增系所', type: 'multi', ops: MULTI_OPS, group: '系所', options: ['新增'], get: function (r) { return r.isNew === 1 ? ['新增'] : []; } },
      examMode: { label: '考試方式', type: 'multi', ops: [['only', '只考勾選的項目']], onlyIn: true, group: '考試', options: ['筆試', '書審', '面試', '術科'], get: function (r) { return r.x.modes; } },
      examItem: { label: '考試科目', type: 'text', ops: [['has', '包含'], ['hasNot', '不包含']], group: '考試', placeholder: '例如：微積分、英文', get: function (r) { return r.x.items; } },
      bookShare: { label: '書審占比', type: 'num', unit: '%', ops: [['gte', '至少'], ['lte', '不超過'], ['between', '介於']], group: '考試', presets: [50, 70, 100], get: function (r) { return r.x.book; } },
      oralShare: { label: '面試占比', type: 'num', unit: '%', ops: [['gte', '至少'], ['lte', '不超過'], ['between', '介於']], group: '考試', presets: [30, 50], get: function (r) { return r.x.oral; } },
      years: { label: '我的工作年資', type: 'num', unit: '年', ops: [['mine', '年資要求不超過']], group: '在職', presets: [1, 2, 3], nullPass: true, get: function (r) { return r.years === undefined ? null : r.years; } },
      time: { label: '上課時段', type: 'multi', ops: MULTI_ALL_OPS, multiValued: true, group: '在職', options: ['平日夜間', '週末假日', '平日白天'], get: function (r) { return r.x.time; } }
    };
    var DEFAULT_FIELDS = {
      '暑轉': ['status', 'ownership', 'kind', 'grade', 'region', 'school', 'identity', 'examMode'],
      '寒轉': ['status', 'ownership', 'kind', 'grade', 'region', 'school', 'identity', 'examMode'],
      '特殊選才': ['status', 'ownership', 'kind', 'region', 'school', 'joint', 'examMode'],
      '研究所甄試': ['status', 'ownership', 'kind', 'region', 'school', 'examMode'],
      '研究所一般生': ['status', 'ownership', 'kind', 'region', 'school', 'examMode', 'identity'],
      '在職專班': ['status', 'ownership', 'kind', 'region', 'school']
    };
    var NO_WRITTEN = ['書審', '面試', '術科'];
    var OLD_MODES = { '只審查': ['書審'], '無筆試': NO_WRITTEN };
    var PRESETS = {
      all: [
        { t: '正在報名', r: [['status', 'any', ['報名中']]] },
        { t: '3 天內截止', r: [['status', 'any', ['3 天內截止']]] },
        { t: '只審查不考試', r: [['examMode', 'only', ['書審']]] },
        { t: '國立大學', r: [['ownership', 'any', ['國立']], ['kind', 'any', ['大學']]] },
        { t: '名額 10 名以上', r: [['quota', 'gte', { a: 10 }]] }
      ],
      '暑轉': [{ t: '三年級免筆試', r: [['grade', 'any', ['三年級']], ['examMode', 'only', NO_WRITTEN]] }],
      '寒轉': [{ t: '二年級免筆試', r: [['grade', 'any', ['二年級']], ['examMode', 'only', NO_WRITTEN]] }],
      '研究所一般生': [{ t: '免筆試', r: [['examMode', 'only', NO_WRITTEN]] }],
    };

    var ASK = {
      period: '報名期間要落在哪段時間?', ownership: '想讀國立還是私立?', kind: '大學還是科大?', region: '想在哪個地區?', school: '想看哪些學校?', joint: '要看哪個聯招?',
      grade: '要轉入幾年級?', identity: '用什麼身分報考?', quota: '名額至少要幾名?', group: '招生組別要有哪些字?', tags: '有沒有特別在意的規定?',
      isNew: '只看今年新增的系所嗎?', examMode: '偏好哪種考試方式?', examItem: '想考(或不想考)哪些科目?', bookShare: '書審要占多少?',
      oralShare: '面試要占多少?', years: '你有幾年工作年資?', time: '哪個時段方便上課?'
    };
    Object.keys(ASK).forEach(function (k) { FIELDS[k].ask = ASK[k]; });
    var OP_NAMES = { any: '包含', not: '排除', all: '同時符合', has: '包含', hasNot: '不包含', gte: '至少', lte: '不超過', between: '介於', overlap: '重疊', endBy: '截止前', startFrom: '開始後', mine: '年資' };

    var SORTS = [
      ['default', '報名中優先'],
      ['deadline', '截止日由近到遠'],
      ['deadline-desc', '截止日由遠到近'],
      ['quota', '名額由多到少'],
      ['quota-asc', '名額由少到多'],
      ['name', '學校名稱']
    ];
    var STATUS_ORDER = { urgent: 0, open: 1, soon: 2, unknown: 3, closed: 4, old: 5 };

    var st = {
      channel: '', year: 'auto', q: '', fuzzy: true, logic: 'all', rules: [], sort: 'default', view: 'school', hideClosed: false, favOnly: false
    };
    var manifest = null, siteCfg = {}, files = {}, expanded = {}, loaded = {}, fileIdCache = {}, fileListeners = [], rows = [], groups = [], latestYear = null, nextRule = 1, channels = [];
    var favorites = loadJson(FAV_KEY, []);
    var saved = loadJson(SAVED_KEY, []);
    var customFields = loadJson(FIELDS_KEY, {});

    function loadJson(key, dflt) {
      try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v === null ? dflt : v; } catch (e) { return dflt; }
    }
    function saveJson(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 無痕模式 */ } }
    function esc(s) {
      return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (m) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
      });
    }
    function norm(s) { return String(s || '').toLowerCase().replace(/臺/g, '台').replace(/\s+/g, ''); }
    function toDate(s) {
      s = String(s || '');
      return s.length === 8 ? new Date(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)) : null;
    }
    function today() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
    function dayDiff(a, b) { return Math.round((a - b) / 86400000); }
    function fmt(s) { s = String(s || ''); return s.length === 8 ? s.slice(0, 4) + '/' + s.slice(4, 6) + '/' + s.slice(6) : '未定'; }
    function fmtShort(s) {
      s = String(s || '');
      if (s.length !== 8) return '未定';
      return (+s.slice(0, 4) === new Date().getFullYear() ? '' : s.slice(0, 4) + '/') + s.slice(4, 6) + '/' + s.slice(6);
    }

    function status(start, end) {
      var s = toDate(start), e = toDate(end), t = today();
      if (!e) return { key: 'unknown', text: '日期未定', left: null };
      var left = dayDiff(e, t);
      if (left < 0) return { key: 'closed', text: '已截止', left: left };
      if (s && t < s) return { key: 'soon', text: dayDiff(s, t) + ' 天後開始', left: left };
      if (left <= 3) return { key: 'urgent', text: left === 0 ? '今天截止' : '剩 ' + left + ' 天', left: left };
      return { key: 'open', text: '報名中', left: left };
    }

    function isMainIdentity(r) { return r.identity === (channelDef(r.channel).mainIdentity || '一般生'); }

    function derive(r) {
      // D429:摘要檔的列沒有考試項目、備註等細節,改用發布時算好的 xp(src/core/sitesummary.js,算法和這裡相同)
      var p = r.xp && !r.exams ? r.xp : null;
      var top = (r.exams || []).filter(function (x) { return !x[6]; });
      var all = r.exams || [];
      var sum = function (re) {
        var hit = top.filter(function (x) { return x[3] === '%' && x[2] !== null && re(x[1]); });
        return hit.length ? hit.reduce(function (a, x) { return a + Number(x[2]); }, 0) : null;
      };
      var isOral = function (n) { return ORAL.test(n); };
      var isPractical = function (n) { return PRACTICAL.test(n); };
      var isDocs = function (n) { return !isOral(n) && !isPractical(n) && !WRITTEN.test(n) && !SUBJECT.test(n) && DOCS.test(n); };
      var parents = {};
      all.forEach(function (x) { if (x[6]) parents[x[6]] = 1; });
      var isLabel = function (n) { return GROUP_LABEL.test(String(n || '').trim()); };
      var modes = [];
      all.forEach(function (x) {
        if (!String(x[1] || '').trim() || (parents[x[1]] && isLabel(x[1]))) return;
        var cats = x[7] ? String(x[7]).split('+') : (x[6] && !isLabel(x[6]) ? guessCats(x[6]) : guessCats(x[1]));
        cats.forEach(function (m) { if (modes.indexOf(m) < 0) modes.push(m); });
      });
      modes = ['筆試', '書審', '面試', '術科'].filter(function (m) { return modes.indexOf(m) >= 0; });
      if (p) modes = (p.m || []).slice();
      var st0 = status(r.start, r.end);
      var stat = st0.key === 'open' ? ['報名中'] : st0.key === 'urgent' ? ['報名中', '3 天內截止'] : st0.key === 'soon' ? ['尚未開始'] : st0.key === 'closed' ? ['已截止'] : ['日期未定'];
      var aliases = [];
      if (modes.indexOf('書審') >= 0) aliases.push('書審');
      if (modes.indexOf('面試') >= 0) aliases.push('面試', '口試');
      if (modes.indexOf('筆試') >= 0) aliases.push('筆試');
      if (modes.indexOf('術科') >= 0) aliases.push('術科');
      var names = p ? (p.e ? p.n : (p.t || ' ')) : all.length ? all.map(function (x) { return x[1]; }).join(' ') : (r.stage1 || '') + ' ' + (r.stage2 || '');
      var rm = String(r.remarks || '');
      var time = [];
      if (/夜|晚/.test(r.time)) time.push('平日夜間');
      if (/週六|週日|週末|假日|星期六|星期日/.test(r.time)) time.push('週末假日');
      if (/白天|日間/.test(r.time)) time.push('平日白天');
      r.x = {
        modes: modes, status: stat, statusKey: st0.key,
        identity: r.channel === '特殊選才' ? (r.identity === '一般生' ? '一般生' : '其他身分') : r.identity,
        tags: p ? p.tg || [] : REMARK_TAGS.filter(function (t) { return t.re.test(rm) && !(t.not && t.not.test(rm)); }).map(function (t) { return t.t; }),
        items: p ? (p.n || '') + ' ' + (p.t || ' ') : all.map(function (x) { return x[1]; }).join(' ') + ' ' + (r.stage1 || '') + ' ' + (r.stage2 || ''),
        book: p ? (p.b === undefined ? null : p.b) : sum(isDocs), oral: p ? (p.o === undefined ? null : p.o) : sum(isOral), time: time, examSearch: norm(names + ' ' + aliases.join(' '))
      };
      r.searchDept = [r.department, r.group].map(norm).join('|'); // D439:搜尋詞是學校簡稱時,只比對系名與組別
      r.search = [r.school, r.department, r.group, r.joint, r.jointName].map(norm).join('|'); // 欄位間用 | 隔開,比對不會跨校名與系名(D367);組別也比對(甲組(主修自動控制),D431)
    }

    function expandFile(file, name) {
      var sf = file.school_fields, rf = file.row_fields;
      var schools = file.schools.map(function (arr) { var s = {}; sf.forEach(function (k, i) { s[k] = arr[i]; }); return s; });
      return file.rows.map(function (arr) {
        var r = {};
        rf.forEach(function (k, i) { r[k] = arr[i]; });
        var s = schools[r.s];
        r.school = s.name; r.type = s.type; r.kind = s.kind; r.region = s.region; r.url = s.url; r.page = s.page || ''; r.bak = s.bak || '';
        r.joint = s.joint || ''; r.jointName = s.jointName || '';
        r.start = r.start || s.start; r.end = r.end || s.end;
        r.channel = file.channel; r.year = file.academic_year; r.file = name;
        derive(r);
        return r;
      });
    }

    function buildGroups(list) {
      var map = {}, out = [];
      list.forEach(function (r) {
        var k = r.channel + '|' + r.school;
        if (!map[k]) { map[k] = { key: k, channel: r.channel, school: r.school, joint: '', jointName: '', type: r.type, kind: r.kind, region: r.region, url: r.url, page: r.page, bak: r.bak, year: r.year, rows: [] }; out.push(map[k]); }
        map[k].rows.push(r);
        r.g = map[k];
      });
      out.forEach(function (g) {
        var own = g.rows.filter(function (r) { return !r.joint; });
        var basis = own.length ? own : g.rows;
        var cnt = {}, best = null;
        basis.forEach(function (r) { var k = r.start + '-' + r.end; cnt[k] = (cnt[k] || 0) + 1; if (!best || cnt[k] > cnt[best]) best = k; });
        g.url = basis[0].url; g.page = basis[0].page; g.bak = basis[0].bak;
        // 聯招另有自己的簡章或招生頁面時,卡片標題下多一列(台聯大等,使用者 2026-12-09 選方案 A)
        g.joints = [];
        if (own.length) {
          var jm = {};
          g.rows.forEach(function (r) {
            if (!r.joint) return;
            var j = jm[r.joint];
            if (!j) { j = jm[r.joint] = { joint: r.joint, jointName: r.jointName, url: r.url, page: r.page, bak: r.bak, cnt: {} }; g.joints.push(j); }
            var dk = r.start + '-' + r.end; j.cnt[dk] = (j.cnt[dk] || 0) + 1;
          });
          g.joints = g.joints.filter(function (j) { return (j.url && j.url !== g.url) || (j.page && j.page !== g.page); });
          g.joints.forEach(function (j) {
            var b = Object.keys(j.cnt).sort(function (x, y) { return j.cnt[y] - j.cnt[x]; })[0].split('-');
            j.start = b[0]; j.end = b[1];
          });
        }
        g.start = best.split('-')[0]; g.end = best.split('-')[1];
        g.fallback = st.year === 'auto' && latestYear && g.year < latestYear;
        g.status = g.fallback ? { key: 'old', text: g.year + ' 學年度資料', left: null } : status(g.start, g.end);
      });
      return out;
    }

    function channelYears(ch) {
      var c = (manifest.channels || []).filter(function (x) { return x.channel === ch; })[0];
      return c ? c.years : [];
    }

    // 資料通行證(外掛設了網站密鑰時,使用者 2026-12-10 選 B):請求帶 X-TB-Token;Worker 回 401(過期)就向外掛換一張新的再試一次
    var tokenWait = null;
    function refreshToken() {
      if (!tokenWait) {
        tokenWait = fetch(window.TB_TOKEN_URL, { cache: 'no-store', credentials: 'same-origin' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) { tokenWait = null; if (d && d.token) { window.TB_SITE_TOKEN = d.token; return true; } return false; },
            function () { tokenWait = null; return false; });
      }
      return tokenWait;
    }
    function fetchJson(url, retried) {
      if (window.TB_DATA) return Promise.resolve(window.TB_DATA[url]);
      var opt = { cache: 'no-cache' };
      if (window.TB_SITE_TOKEN) opt.headers = { 'X-TB-Token': window.TB_SITE_TOKEN };
      return fetch(url, opt).then(function (res) {
        if (res.status === 401 && !retried && window.TB_TOKEN_URL) {
          return refreshToken().then(function (ok) { if (ok) return fetchJson(url, true); throw new Error('HTTP 401 ' + url); });
        }
        if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + url);
        return res.json();
      });
    }
    // 資料存在瀏覽器(Cache Storage,使用者 2026-12-10):manifest 的 data_version 沒變就讀本機,第二次開頁不用重新下載;換版本後清掉舊的
    var CACHE_NAME = 'tb-data', MANIFEST_KEY = 'tb_manifest';
    /** D442:資料檔網址帶資料版本(?v=),Worker 同一版可以快取一整天,發布新版自動換新;本機測試資料(TB_DATA)不帶 */
    function dataUrl(base, file, extra) {
      var q = [], v = window.TB_DATA ? '' : dataVer();
      if (v) q.push('v=' + encodeURIComponent(v));
      if (extra) q.push(extra);
      return base + file + (q.length ? '?' + q.join('&') : '');
    }
    function dataVer() { return manifest ? String(manifest.data_version || manifest.generated_at || '') : ''; }
    function openCache() {
      try { return !window.TB_DATA && window.caches && window.isSecureContext ? window.caches.open(CACHE_NAME) : null; } catch (e) { return null; }
    }
    function cacheKey(url, ver) { var u = new URL(url, window.location.href); u.searchParams.set('tbv', ver); return u.href; }
    function cachedJson(url) {
      var ver = dataVer(), open = ver && openCache();
      if (!open) return fetchJson(url);
      return open.then(function (c) {
        var key = cacheKey(url, ver);
        return c.match(key).then(function (hit) { return hit ? hit.json() : null; }).catch(function () { return null; }).then(function (data) {
          if (data) return data;
          return fetchJson(url).then(function (fresh) {
            c.put(key, new Response(JSON.stringify(fresh), { headers: { 'Content-Type': 'application/json' } })).catch(function () {});
            return fresh;
          });
        });
      }, function () { return fetchJson(url); });
    }
    function pruneCache() {
      var ver = dataVer(), open = ver && openCache();
      if (!open) return;
      open.then(function (c) {
        return c.keys().then(function (keys) {
          keys.forEach(function (req) { if (new URL(req.url).searchParams.get('tbv') !== ver) c.delete(req); });
        });
      }).catch(function () {});
    }
    // manifest 每次都向網路要(才知道有沒有新版);連不上時用上次存的,本機有資料就還能看
    function getManifest(base) {
      var url = base + 'manifest.json';
      return fetchJson(url).then(function (m) {
        if (!window.TB_DATA) { try { localStorage.setItem(MANIFEST_KEY, JSON.stringify({ base: base, m: m })); } catch (e) { /* 空間不足就不存 */ } }
        return m;
      }, function (err) {
        var c = null;
        try { c = JSON.parse(localStorage.getItem(MANIFEST_KEY) || 'null'); } catch (e) { c = null; }
        if (c && c.base === base && c.m) return c.m;
        throw err;
      });
    }
    function getFile(base, file) {
      // 存 Promise:預先載入和點選同時要同一個檔時只下載一次;失敗就清掉,下次重試
      if (!files[file]) {
        files[file] = cachedJson(dataUrl(base, file)).then(function (f) {
          loaded[file] = f;
          fileListeners.forEach(function (fn) { try { fn(file); } catch (e) { console.error(e); } });
          return f;
        }).catch(function (e) { delete files[file]; throw e; });
      }
      return files[file];
    }

    function loadChannel() {
      var years = channelYears(st.channel);
      var ch = st.channel, yr = st.year;
      var picked = st.year === 'auto' ? years.slice(0, 2) : years.filter(function (y) { return String(y.academic_year) === String(st.year); });
      return Promise.all(picked.map(function (y) { return getFile(api.base, y.file); })).then(function (list) {
        if (st.channel !== ch || st.year !== yr) return; // 下載期間又換了管道或年度:這次的結果不用
        latestYear = years.length ? years[0].academic_year : null;
        var out = [], done = {};
        list.forEach(function (f, i) {
          // 展開過的檔案留著,切回同一管道不用重算
          var file = picked[i].file, part = expanded[file] || (expanded[file] = expandFile(f, file));
          if (st.year === 'auto' && i > 0) part = part.filter(function (r) { return !done[r.school + '|' + r.joint]; });
          part.forEach(function (r) { done[r.school + '|' + r.joint] = true; });
          out = out.concat(part);
        });
        rows = out;
        groups = buildGroups(out);
        memo = null;
      });
    }

    // D429:分學校載入。摘要檔的列點開時才向 Worker 要那一所的細節(?school=學校索引),合併回列上;完整檔(本機預覽)不用載
    var DETAIL_FIELDS = ['exams', 'stage1', 'stage2', 'remarks', 'dates', 'elig'], detailWait = {};
    function needsDetail(r) { return !!(r && r.xp && !r.exams && !r.detailDone); }
    /** list:列或系組(有 rows);回傳 Promise,細節都到了才 resolve */
    function loadDetails(list) {
      var want = {};
      (list || []).forEach(function (x) { (x && x.rows ? x.rows : [x]).forEach(function (r) { if (needsDetail(r)) want[r.file + '|' + r.s] = r; }); });
      return Promise.all(Object.keys(want).map(function (k) {
        if (!detailWait[k]) {
          var r0 = want[k];
          detailWait[k] = cachedJson(dataUrl(api.base, r0.file, 'school=' + r0.s)).then(function (res) {
            var f = loaded[r0.file], fields = (f && f.detail_fields) || DETAIL_FIELDS, d = (res && res.d) || {};
            (expanded[r0.file] || []).forEach(function (r) {
              if (r.s !== r0.s) return;
              var v = d[r.id];
              if (v) fields.forEach(function (key, i) { r[key] = v[i]; });
              r.detailDone = true;
            });
            memo = null;
          }).catch(function (e) { delete detailWait[k]; throw e; });
        }
        return detailWait[k];
      }));
    }
    function hasDetails(list) { var ok = true; (list || []).forEach(function (x) { (x && x.rows ? x.rows : [x]).forEach(function (r) { if (needsDetail(r)) ok = false; }); }); return ok; }

    function hasValue(rule) {
      var f = FIELDS[rule.field], v = rule.v;
      if (!f) return false;
      if (f.type === 'multi') return !!(v && v.length);
      if (f.type === 'text') return !!String(v || '').trim();
      if (f.type === 'num') return rule.op === 'between' ? !!v && (v.a !== '' && v.a !== undefined || v.b !== '' && v.b !== undefined) : !!v && v.a !== '' && v.a !== undefined;
      return !!v && !!(v.a || v.b);
    }
    function emptyValue(field) { var t = FIELDS[field].type; return t === 'multi' ? [] : t === 'text' ? '' : {}; }

    function ruleMatches(rule, r) {
      var f = FIELDS[rule.field], v = rule.v;
      if (f.type === 'multi') {
        var has = f.get(r);
        if (rule.op === 'only') return has.length > 0 && has.every(function (x) { return v.indexOf(x) >= 0; });
        if (rule.op === 'all') return v.every(function (x) { return has.indexOf(x) >= 0; });
        var hit = v.some(function (x) { return has.indexOf(x) >= 0; });
        return rule.op === 'not' ? !hit : hit;
      }
      if (f.type === 'text') {
        var hay = norm(f.get(r));
        var found = String(v).trim().split(/[\s,,、]+/).filter(Boolean).every(function (t) { return hay.indexOf(norm(t)) >= 0; });
        return rule.op === 'hasNot' ? !found : found;
      }
      if (f.type === 'num') {
        var n = f.get(r);
        if (n === null || n === undefined) return !!f.nullPass;
        if (rule.op === 'between') return !(v.a !== '' && v.a !== undefined && n < +v.a) && !(v.b !== '' && v.b !== undefined && n > +v.b);
        return rule.op === 'gte' ? n >= +v.a : n <= +v.a;
      }
      var rs = +r.start || 0, re = +r.end || 0, a = v.a ? +String(v.a).replace(/-/g, '') : 0, b = v.b ? +String(v.b).replace(/-/g, '') : 0;
      if (!rs || !re) return false;
      if (rule.op === 'endBy') return !b || re <= b;
      if (rule.op === 'startFrom') return !a || rs >= a;
      return !(a && re < a) && !(b && rs > b);
    }

    function terms() { return st.q.trim().toLowerCase().replace(/臺/g, '台').split(/\s+/).filter(Boolean); }
    // 考科常用簡稱(使用者 2026-12-09):搜尋簡稱時同時找完整名稱。只展開表上的簡稱,不對考科做模糊比對(「普物」會配到「普通生物學」)
    // 試算表「考科簡稱」有發布時以試算表為準(init 讀 manifest.subject_alias);這裡是沒發布時的內建表(app.js 與 web/preview/compare/engine.js 同步)
    var SUBJECT_ALIAS = {
      '自控': ['自動控制'], '工數': ['工程數學'], '線代': ['線性代數'], '高微': ['高等微積分'], '工統': ['工程統計'], '數統': ['數理統計'], '機統': ['機率與統計', '機率統計'], '計概': ['計算機概論'],
      '資結': ['資料結構'], '計組': ['計算機組織'], '作系': ['作業系統'], '程設': ['程式設計'], '資安': ['資訊安全'], '資管': ['資訊管理'], '資概': ['資訊概論', '資訊科學概論'], '普物': ['普通物理'],
      '普化': ['普通化學'], '普生': ['普通生物'], '分生': ['分子生物'], '細生': ['細胞生物'], '分化': ['分析化學'], '儀分': ['儀器分析'], '生化': ['生物化學'], '材力': ['材料力學'], '流力': ['流體力學'],
      '工力': ['工程力學'], '土力': ['土壤力學'], '化熱': ['化工熱力'], '單操': ['單元操作'], '反工': ['反應工程'], '工圖': ['工程圖學'], '訊系': ['訊號與系統', '信號與系統'], '信號': ['訊號'], '訊號': ['信號'],
      '通原': ['通訊原理'], '管概': ['管理學', '管理概論'], '財管': ['財務管理'], '組行': ['組織行為'], '作研': ['作業研究'], '品管': ['品質管理', '品質管制'], '生管': ['生產管理'], '行銷': ['行銷管理'],
      '中會': ['中級會計'], '初會': ['初級會計'], '個經': ['個體經濟'], '總經': ['總體經濟'], '經原': ['經濟學原理'], '貨銀': ['貨幣銀行'], '國貿': ['國際貿易'], '社統': ['社會統計'], '教統': ['教育統計'],
      '心統': ['心理統計'], '研方': ['研究方法', '研究法'], '教概': ['教育概論'], '教心': ['教育心理'], '教哲': ['教育哲學'], '教社': ['教育社會學'], '心測': ['心理測驗', '測驗與評量'], '發心': ['發展心理'],
      '社心': ['社會心理'], '變心': ['變態心理'], '大傳': ['大眾傳播'], '傳理': ['傳播理論'], '比政': ['比較政治'], '國關': ['國際關係'], '公行': ['公共行政'], '民訴': ['民事訴訟法'], '刑訴': ['刑事訴訟法'],
      '行法': ['行政法'], '英作': ['英文作文', '英文寫作'], '文概': ['文學概論'], '語概': ['語言學概論']
    };
    function aliasTable(o) {
      var out = {};
      Object.keys(o).forEach(function (k) {
        var key = norm(k), full = [].concat(o[k] || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
        if (key && full.length) out[key] = full;
      });
      return out;
    }
    /** 每個搜尋詞連同簡稱展開後的寫法:[[詞, 完整名稱...], ...] */
    function termGroups() {
      return terms().map(function (t) { return [t].concat((SUBJECT_ALIAS[t] || []).map(norm)); });
    }
    /** 有展開的簡稱:[{ term, full: [...] }],搜尋框下方提示用 */
    function aliasHints() {
      return terms().filter(function (t) { return SUBJECT_ALIAS[t]; }).map(function (t) { return { term: t, full: SUBJECT_ALIAS[t] }; });
    }
    /** D440:搜尋詞是學校簡稱:[{ term, schools: [正式校名...] }],搜尋框下方提示「台大 只看 國立臺灣大學」 */
    function schoolHints() {
      if (!SCHOOL_TERMS) SCHOOL_TERMS = schoolTerms(builtinSchoolAlias());
      return terms().filter(function (t) { return SCHOOL_TERMS[t]; }).map(function (t) { return { term: t, schools: SCHOOL_TERMS[t] }; });
    }
    function fuzzyRe(term) { return new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split('').join('[^|]*')); }

    function baseFilter() {
      var ts = terms(), gs = termGroups(), res = st.fuzzy ? ts.map(fuzzyRe) : [];
      if (!SCHOOL_TERMS) SCHOOL_TERMS = schoolTerms(builtinSchoolAlias());
      var sch = ts.map(function (t) { return SCHOOL_TERMS[t] || null; });
      return function (r) {
        if (st.favOnly && favorites.indexOf(r.id) < 0) return false;
        if (st.hideClosed && r.x.statusKey === 'closed') return false;
        for (var i = 0; i < ts.length; i++) {
          if (sch[i]) {
            // 學校簡稱:那一所學校,或系名、組別、考科含這個詞(「文化」也找得到別校的文化資產系)
            if (sch[i].indexOf(r.school) >= 0 || gs[i].some(function (t) { return r.searchDept.indexOf(t) >= 0 || r.x.examSearch.indexOf(t) >= 0; })) continue;
            return false;
          }
          var hit = gs[i].some(function (t) { return r.search.indexOf(t) >= 0 || r.x.examSearch.indexOf(t) >= 0; });
          if (!hit && !(st.fuzzy && res[i].test(r.search))) return false;
        }
        return true;
      };
    }
    function activeRules(exceptField) {
      return st.rules.filter(function (x) { return x.field !== exceptField && hasValue(x); });
    }
    function rulesPass(list, r, emptyResult) {
      if (!list.length) return emptyResult;
      return st.logic === 'any' ? list.some(function (x) { return ruleMatches(x, r); }) : list.every(function (x) { return ruleMatches(x, r); });
    }

    function deptGroups(list) {
      var map = {}, out = [];
      list.forEach(function (r) {
        var k = r.department + '|' + r.grade + '|' + (r.group || '') + '|' + r.joint;
        if (!map[k]) { map[k] = { key: r.id, dept: r.department, grade: r.grade, group: r.group || '', joint: r.joint, jointName: r.jointName, start: r.start, end: r.end, url: r.url, page: r.page, bak: r.bak, rows: [], g: r.g }; out.push(map[k]); }
        map[k].rows.push(r);
      });
      var GRADE_ORDER = { '': 0, '二年級': 2, '三年級': 3, '四年級': 4 };
      var gradeRank = function (g) { return GRADE_ORDER[g || ''] !== undefined ? GRADE_ORDER[g || ''] : 9; };
      out = out.map(function (d, i) { return { d: d, i: i }; })
        .sort(function (a, b) { return (gradeRank(a.d.grade) - gradeRank(b.d.grade)) || (a.i - b.i); })
        .map(function (x) { return x.d; });
      out.forEach(function (d) {
        d.rows.sort(function (a, b) { return (isMainIdentity(a) ? 0 : 1) - (isMainIdentity(b) ? 0 : 1); });
        d.ids = d.rows.map(function (r) { return r.id; });
        d.mainQuota = d.rows.filter(isMainIdentity).reduce(function (n, r) { return n + (+r.quota || 0); }, 0);
        d.quota = d.rows.reduce(function (n, r) { return n + (+r.quota || 0); }, 0);
        d.remarks = [];
        d.rows.forEach(function (r) {
          String(r.remarks || '').split('\n').forEach(function (l) { l = l.trim(); if (l && d.remarks.indexOf(l) < 0) d.remarks.push(l); });
        });
      });
      return out;
    }

    var memo = null;
    function compute() {
      if (memo) return memo;
      var base = baseFilter(), list = activeRules();
      var hit = groups.map(function (g) {
        var m = g.rows.filter(function (r) { return base(r) && rulesPass(list, r, true); });
        return m.length ? { g: g, rows: m, depts: deptGroups(m), quota: m.reduce(function (n, r) { return n + (+r.quota || 0); }, 0) } : null;
      }).filter(Boolean);
      var name = function (a, b) { return a.g.school.localeCompare(b.g.school, 'zh-Hant'); };
      var sorters = {
        'default': function (a, b) { return ((a.g.fallback ? 1 : 0) - (b.g.fallback ? 1 : 0)) || (STATUS_ORDER[a.g.status.key] - STATUS_ORDER[b.g.status.key]) || ((+a.g.end || 99999999) - (+b.g.end || 99999999)) || name(a, b); },
        deadline: function (a, b) { return ((a.g.status.key === 'closed' || a.g.fallback ? 1 : 0) - (b.g.status.key === 'closed' || b.g.fallback ? 1 : 0)) || ((+a.g.end || 99999999) - (+b.g.end || 99999999)) || name(a, b); },
        'deadline-desc': function (a, b) { return ((a.g.status.key === 'closed' || a.g.fallback ? 1 : 0) - (b.g.status.key === 'closed' || b.g.fallback ? 1 : 0)) || ((+b.g.end || 0) - (+a.g.end || 0)) || name(a, b); },
        quota: function (a, b) { return b.quota - a.quota; },
        'quota-asc': function (a, b) { return a.quota - b.quota; },
        name: name
      };
      hit.sort(sorters[st.sort] || sorters['default']);
      var depts = [];
      hit.forEach(function (f) { depts = depts.concat(f.depts); });
      if (st.sort === 'quota') depts.sort(function (a, b) { return b.quota - a.quota; });
      else if (st.sort === 'quota-asc') depts.sort(function (a, b) { return a.quota - b.quota; });
      else if (st.sort === 'deadline') {
        depts.sort(function (a, b) {
          var ma = (a.g.status.key === 'closed' || a.g.fallback) ? 1 : 0;
          var mb = (b.g.status.key === 'closed' || b.g.fallback) ? 1 : 0;
          return (ma - mb) || ((+a.end || +a.g.end || 99999999) - (+b.end || +b.g.end || 99999999)) || a.g.school.localeCompare(b.g.school, 'zh-Hant');
        });
      } else if (st.sort === 'deadline-desc') {
        depts.sort(function (a, b) {
          var ma = (a.g.status.key === 'closed' || a.g.fallback) ? 1 : 0;
          var mb = (b.g.status.key === 'closed' || b.g.fallback) ? 1 : 0;
          return (ma - mb) || ((+b.end || +b.g.end || 0) - (+a.end || +a.g.end || 0)) || a.g.school.localeCompare(b.g.school, 'zh-Hant');
        });
      }
      memo = { groups: hit, depts: depts, oldCount: hit.filter(function (f) { return f.g.fallback; }).length };
      return memo;
    }

    function ruleHits(rule) {
      if (!hasValue(rule)) return null;
      var base = baseFilter(), seen = {}, n = 0;
      rows.forEach(function (r) {
        if (!base(r) || !ruleMatches(rule, r)) return;
        var k = r.g.key + '|' + r.department + '|' + r.grade + '|' + (r.group || '') + '|' + r.joint;
        if (!seen[k]) { seen[k] = 1; n++; }
      });
      return n;
    }

    function facet(field) {
      var f = FIELDS[field], base = baseFilter(), others = activeRules(field), seen = {}, out = {};
      optionsFor(field).forEach(function (o) { out[o] = 0; });
      rows.forEach(function (r) {
        if (!base(r)) return;
        var vals = f.get(r);
        if (st.logic !== 'any' && !rulesPass(others, r, true)) return;
        var k = r.g.key + '|' + r.department + '|' + r.grade + '|' + (r.group || '') + '|' + r.joint;
        if (f.onlyIn) {
          var cur = (fieldRule(field) || {}).v || [];
          vals = vals.filter(function (v) { return vals.every(function (x) { return x === v || cur.indexOf(x) >= 0; }); });
        }
        vals.forEach(function (v) {
          var kk = v + '|' + k;
          if (out[v] === undefined || seen[kk]) return;
          seen[kk] = 1; out[v]++;
        });
      });
      return out;
    }

    function optionsFor(field) {
      var f = FIELDS[field], have = {};
      rows.forEach(function (r) { f.get(r).forEach(function (v) { have[v] = (have[v] || 0) + 1; }); });
      if (f.options) return f.options.filter(function (o) { return have[o]; });
      if (field === 'school') return Object.keys(have).sort(function (a, b) { var x = SCHOOL_SHORT[a], y = SCHOOL_SHORT[b]; x = x && x.i >= 0 && x; y = y && y.i >= 0 && y; if (x || y) return x && y ? x.i - y.i : x ? -1 : 1; return (/^國立/.test(b) - /^國立/.test(a)) || have[b] - have[a]; });
      return Object.keys(have).sort(function (a, b) { return have[b] - have[a]; });
    }

    function availableFields() {
      return Object.keys(FIELDS).filter(function (k) {
        var f = FIELDS[k];
        if (f.type === 'date') return true;
        if (f.type === 'multi') return optionsFor(k).length >= (k === 'isNew' ? 1 : 2);
        return rows.some(function (r) { var v = f.get(r); return v !== null && v !== undefined && v !== '' && String(v).trim() !== ''; });
      });
    }

    function addRule(field, op, v) {
      var f = FIELDS[field];
      var rule = { id: nextRule++, field: field, op: op || f.ops[0][0], v: v === undefined ? emptyValue(field) : v };
      st.rules.push(rule);
      touch();
      return rule;
    }
    function removeRule(id) { st.rules = st.rules.filter(function (x) { return x.id !== id; }); touch(); }
    function ruleOf(id) { return st.rules.filter(function (x) { return x.id === +id; })[0]; }
    function fieldRule(field) { return st.rules.filter(function (x) { return x.field === field; })[0]; }
    function applyPreset(p) { p.r.forEach(function (x) { var e = fieldRule(x[0]); if (e) { e.op = x[1]; e.v = x[2]; } else addRule(x[0], x[1], x[2]); }); touch(); }
    function presets() { return PRESETS.all.concat(PRESETS[st.channel] || []); }
    function clearAll() { st.rules = []; st.q = ''; st.favOnly = false; st.hideClosed = false; touch(); }

    function toggleValue(field, value) {
      var rule = fieldRule(field);
      if (!rule) { addRule(field, null, [value]); return; }
      var i = rule.v.indexOf(value);
      if (i >= 0) rule.v.splice(i, 1); else rule.v.push(value);
      if (!rule.v.length) removeRule(rule.id); else touch();
    }

    function ruleText(rule) {
      var f = FIELDS[rule.field], v = rule.v, op = f.ops.filter(function (o) { return o[0] === rule.op; })[0];
      var opText = op ? op[1] : '';
      if (f.type === 'multi') return f.label + (rule.op === 'not' ? '排除 ' : rule.op === 'all' ? '同時 ' : '：') + v.map(f.show || String).join('、');
      if (f.type === 'text') return f.label + opText + '「' + v + '」';
      if (f.type === 'num') {
        if (rule.op === 'between') return f.label + ' ' + (v.a === undefined || v.a === '' ? '不限' : v.a) + '–' + (v.b === undefined || v.b === '' ? '不限' : v.b) + f.unit;
        return f.label + ' ' + (rule.op === 'mine' ? v.a + f.unit : opText + ' ' + v.a + f.unit);
      }
      return f.label + ' ' + (v.a || '不限') + ' 至 ' + (v.b || '不限');
    }

    function touch() { memo = null; }

    function isWrittenSubject(n) {
      return !ORAL.test(n) && !PRACTICAL.test(n) && (SUBJECT.test(n) || !DOCS.test(n)) && !/^筆試/.test(n);
    }

    function examsText(exams, topOnly) {
      if (!exams || !exams.length) return '';
      var w = function (x) { return x[2] === null || x[2] === undefined ? '' : (x[3] === '%' ? ' ' + x[2] + '%' : (x[3] === '倍' ? ' ×' + x[2] : (x[3] === '分' ? ' ' + x[2] + ' 分' : ' ' + x[2]))); };
      var dt = function (x) { return x[4] && String(x[4]).length === 8 ? '(' + Number(String(x[4]).slice(4, 6)) + '/' + Number(String(x[4]).slice(6)) + ')' : ''; };
      var stages = [1, 2].map(function (s) { return exams.filter(function (x) { return x[0] === s; }); }).filter(function (a) { return a.length; });
      var partsText = function (list, all, upDate) {
        var parts = [], g = {}, written = null;
        var kidsOf = function (x) { return all && !topOnly ? all.filter(function (k) { return k[6] && k[6] === x[1]; }) : []; };
        var plain = list.filter(function (x) { return !x[5]; });
        var allWritten = !!all && plain.length > 0 && plain.every(function (x) { return isWrittenSubject(x[1]) && !kidsOf(x).length; });
        list.forEach(function (x) {
          if (x[5]) { if (!g[x[5]]) { g[x[5]] = []; parts.push(g[x[5]]); } g[x[5]].push(x); return; }
          if (allWritten) {
            if (!written) { written = { written: [] }; parts.push(written); }
            written.written.push(x);
            return;
          }
          parts.push(x);
        });
        var kidsText = function (x) {
          var kids = kidsOf(x);
          return kids.length ? '(' + partsText(kids, null, dt(x) || upDate) + ')' : '';
        };
        return parts.map(function (p) {
          if (p.written) {
            var subs = p.written;
            var allPct = subs.every(function (x) { return x[3] === '%' && x[2] !== null && x[2] !== undefined; });
            var total = allPct ? subs.reduce(function (a, x) { return a + Number(x[2]); }, 0) : null;
            if (total !== null && total > 100.01) total = null;
            var ds = subs.map(dt).filter(Boolean);
            var oneDate = ds.length === subs.length && ds.every(function (d) { return d === ds[0]; }) ? ds[0] : '';
            return '筆試' + (total !== null ? ' ' + Math.round(total * 100) / 100 + '%' : '') + oneDate + '：' +
              subs.map(function (x) { return x[1] + w(x) + (oneDate ? '' : dt(x)); }).join('、');
          }
          if (Array.isArray(p[0])) {
            var labelKids = function (x) { return all && GROUP_LABEL.test(String(x[1] || '').trim()) ? all.filter(function (k) { return k[6] && k[6] === x[1] && k[0] === x[0]; }) : []; };
            if (p.length === 1 && labelKids(p[0]).length > 1) return '(' + partsText(labelKids(p[0])).replace(/^筆試[^：]*：/, '') + ' 任選一)' + w(p[0]) + dt(p[0]);
            if (p.every(function (x) { return labelKids(x).length; })) {
              return p.map(function (x) {
                var t = partsText(labelKids(x)).replace(/^筆試[^：]*：/, '');
                return p.length > 1 && labelKids(x).length > 1 ? '(' + t + ')' : t;
              }).join('或') + (p.length > 1 ? '(任選一組)' : '(任選一)') + w(p[0]) + dt(p[0]);
            }
            if (mixedChoice(p)) return p.map(function (x) { return x[1] + kidsText(x); }).join('或') + choiceWord(p.length) + (w(p[0]) ? '，各' + w(p[0]) : '') + dt(p[0]);
            return p.map(function (x) { return x[1] + kidsText(x); }).join('或') + '(任選一)' + w(p[0]) + dt(p[0]);
          }
          // D422:日期放在子項後面(「面試 ×1(研究發展潛力 50%、…)(2/1)」),子項日期和上一層相同時不重複
          var pd = dt(p);
          return p[1] + w(p) + kidsText(p) + (pd && pd === upDate ? '' : pd);
        }).join('、');
      };
      return stages.map(function (list) {
        var text = partsText(list.filter(function (x) { return !x[6]; }), list);
        return stages.length > 1 ? (list[0][0] === 1 ? '第一階段 ' : '第二階段 ') + text : text;
      }).join('／');
    }
    function stageText(r) {
      return [r.stage1, r.stage2 ? (/^複試/.test(r.stage2) ? '' : '複試:') + r.stage2 : ''].filter(Boolean).join(' / ');
    }
    function catsOf(x) { return x[7] ? String(x[7]).split('+') : guessCats(x[1]); }
    function categorySummary(exams) {
      if (!exams || !exams.length) return '';
      var stages = [1, 2].map(function (s) { return exams.filter(function (x) { return x[0] === s && !x[6]; }); })
        .filter(function (a) { return a.length; });
      var parts = stages.map(function (list) {
        var entries = [], seen = {};
        list.forEach(function (x) {
          if (x[5]) {
            if (seen[x[5]]) { seen[x[5]].cats = seen[x[5]].cats.concat(kidCats(x, exams)); seen[x[5]].members.push(catKey(kidCats(x, exams))); return; }
            seen[x[5]] = { cats: kidCats(x, exams), w: x[2], u: x[3], members: [catKey(kidCats(x, exams))] };
            entries.push(seen[x[5]]);
            return;
          }
          entries.push({ cats: kidCats(x, exams), w: x[2], u: x[3] });
        });
        var order = [], sums = {};
        entries.sort(function (a, b) { return catRank(a.cats) - catRank(b.cats); });
        entries.forEach(function (e) {
          var distinct = e.members ? e.members.filter(function (m, i) { return e.members.indexOf(m) === i; }) : [];
          var k = distinct.length > 1 ? distinct.join('或') + choiceWord(distinct.length) : catKey(e.cats);
          if (!sums[k]) { sums[k] = { w: 0, ok: true }; order.push(k); }
          if (e.u === '%' && typeof e.w === 'number') sums[k].w += e.w; else sums[k].ok = false;
        });
        return order.map(function (k) { return k + (sums[k].ok && sums[k].w ? (/擇一$/.test(k) ? '，各 ' : ' ') + Math.round(sums[k].w * 100) / 100 + '%' : ''); }).join('、');
      });
      return parts.length > 1 ? '第一階段 ' + parts[0] + '／第二階段 ' + parts[1] : parts[0];
    }
    function catKey(cats) { return CAT_ORDER.filter(function (c) { return cats.indexOf(c) >= 0; }).join('+') || '筆試'; }
    function mixedChoice(p) {
      var keys = p.map(function (x) { return catKey(catsOf(x)); });
      return keys.some(function (k) { return k !== keys[0]; });
    }
    function choiceWord(n) { return ('一二三四五六七八九'.charAt(n - 1) || n) + '擇一'; }
    function catRank(cats) { var i = CAT_ORDER.map(function (c) { return cats.indexOf(c) >= 0; }).indexOf(true); return i < 0 ? 0 : i; }
    function kidCats(x, exams) {
      if (!GROUP_LABEL.test(String(x[1] || '').trim())) return catsOf(x);
      var kids = exams.filter(function (k) { return k[6] === x[1] && k[0] === x[0]; });
      return kids.length ? [].concat.apply([], kids.map(catsOf)) : catsOf(x);
    }
    function summary(d) { var r = d.rows[0]; return r.xp && !r.exams ? r.xp.cs || '' : categorySummary(r.exams) || stageText(r); }

    function quotaParts(d) {
      // D391:名額空白 = 簡章寫名額未公告(N / ＊ 尚未有缺額),顯示「名額未公告」
      return d.rows.map(function (r) { var tba = r.quota === null || r.quota === undefined || r.quota === ''; return { main: isMainIdentity(r), identity: r.identity, quota: tba ? '名額未公告' : r.quota, tba: tba }; });
    }

    /** D391:主要身分名額文字與單位;全部名額未公告時不加「名」。 */
    function mainQuota(main) {
      var known = main.filter(function (p) { return !p.tba; });
      return known.length ? { n: known.map(function (p) { return p.quota; }).join('+'), unit: ' 名' } : { n: '名額未公告', unit: '' };
    }

    function summaryLine(d, max) {
      var s = (summary(d) || '').replace(/\n/g, ' ');
      return { text: s.length > max ? s.slice(0, max) + '…' : s, full: s.length <= max };
    }

    function detail(d, shown) {
      shown = shown || {};
      var r = d.rows[0], exams = categorySummary(r.exams), full = examsText(r.exams), out = [];
      var kidsLine = full && full !== exams ? full.replace(/／/g, '\n') : '';
      var sumFull = !!shown.summaryMax && summaryLine(d, shown.summaryMax).full;
      var dates = (r.dates || []).filter(function (x) { return x[0] && String(x[1]).length === 8; });
      if (r.years !== null && r.years !== undefined) out.push(['工作年資', r.years + ' 年以上']);
      if (r.time) out.push(['上課時段', r.time]);
      if (r.elig) out.push(['報考資格', r.elig]);
      if (d.rows.length > 1 && !shown.quota) out.push(['名額', d.rows.map(function (x) { return x.identity + ' ' + (x.quota === null || x.quota === '' ? '名額未公告' : x.quota + ' 名'); }).join('、')]);
      if (exams && !sumFull) out.push(['考試方式', exams.replace(/／/g, '\n')]);
      var stage1 = r.stage1 && !(sumFull && !exams) ? r.stage1 : '';
      if (kidsLine || stage1) out.push([exams ? '考試說明' : '初試', [kidsLine, stage1].filter(Boolean).join('\n')]);
      if (r.stage2 && !(sumFull && !exams)) out.push(['複試', r.stage2]);
      if (dates.length) out.push(['重要日期', dates.map(function (x) { return x[0] + ' ' + fmt(String(x[1])); }).join('\n')]);
      var rm = remarksOf(d).filter(function (s) { return !EXAM_QUOTA.test(String(s).trim()); });
      if (rm.length) out.push(['備註', rm.join('\n')]);
      if (r.start !== d.g.start || r.end !== d.g.end) out.push(['報名期間', fmt(r.start) + ' – ' + fmt(r.end)]);
      return out;
    }

    var EXAM_QUOTA = /^名額含甄試名額 (\d+) 名$/;
    /** 系組各列的備註(去重複);細節晚到時 d.remarks 是空的,所以每次從列重算 */
    function remarksOf(d) {
      var out = [];
      (d.rows || []).forEach(function (r) {
        String(r.remarks || '').split('\n').forEach(function (l) { l = l.trim(); if (l && out.indexOf(l) < 0) out.push(l); });
      });
      return out;
    }
    function examQuota(d) {
      var rs = d.rows || [];
      if (rs.length && rs[0].xp && rs[0].remarks === undefined) return rs.map(function (r) { return r.xp ? r.xp.q || 0 : 0; }).filter(Boolean)[0] || 0;
      var hit = remarksOf(d).map(function (s) { return String(s).trim().match(EXAM_QUOTA); }).filter(Boolean)[0];
      return hit ? Number(hit[1]) : 0;
    }

    function highlight(text, q) {
      var s = esc(text), ts = q === undefined ? [].concat.apply([], termGroups()) : q;
      if (!ts.length) return s;
      var pat = ts.map(function (t) { return esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/台/g, '[台臺]'); }).join('|');
      return s.replace(new RegExp('(' + pat + ')', 'gi'), '<mark>$1</mark>');
    }
    // D475:沒有學校簡章網址時改連公開備份的 PDF
    function brochureUrl(g) {
      var u = String(g.url || '').trim();
      return u && !/^https?:\/\//i.test(u) ? 'https://' + u : (u || backupUrl(g));
    }
    // D475:公開備份的簡章 PDF(學校網址會換或失效);bak 是雲端檔案 id
    function backupUrl(g) {
      var id = String((g && g.bak) || '').trim();
      return /^[A-Za-z0-9_-]{10,}$/.test(id) ? 'https://drive.google.com/file/d/' + id + '/view' : '';
    }
    /** 有學校簡章網址、也有備份時,「備份」連結(只有備份時簡章下載已經連到備份,不重複)。 */
    function backupLink(g, cls) {
      var b = String((g && g.url) || '').trim() ? backupUrl(g) : '';
      return b ? '<a class="' + cls + '" href="' + b + '" target="_blank" rel="noopener noreferrer" title="學校網址失效時可看這份備份(本站保存的同一份簡章)">備份</a>' : '';
    }

    // 並排比較另存 PDF:開新視窗放比較表(A4 橫向),自動開啟列印,使用者在列印視窗選「另存為 PDF」(使用者 2026-12-09)
    function comparePdf(ds, bodyHtml) {
      var d = new Date(), pad = function (x) { return (x < 10 ? '0' : '') + x; };
      var day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      var title = '系組比較_' + ds.map(function (x) { return x.g.school.replace(/^國立|^私立/, '') + x.dept; }).join('_').slice(0, 60) + '_' + day;
      var head = '<tr><th class="lab"></th>' + ds.map(function (x) {
        var u = brochureUrl(x);
        return '<th><b>' + esc(x.dept) + (x.group ? ' ' + esc(x.group) : '') + '</b><small>' + esc(x.g.school + (x.joint ? '(' + x.joint + ')' : '') + (x.grade ? ' · ' + x.grade : '')) + '</small>' +
          (u ? '<a href="' + esc(u) + '">簡章</a>' : '') + '</th>';
      }).join('') + '</tr>';
      var css = '@page { size: A4 ' + (ds.length > 2 ? 'landscape' : 'portrait') + '; margin: 12mm; }' +
        '* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }' +
        'body { margin: 0; padding: 20px; font: 12px/1.6 "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif; color: #17261F; }' +
        '.bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; padding: 10px 14px; border-radius: 8px; background: #F1F5F2; }' +
        '.bar button { padding: 7px 16px; border: 0; border-radius: 6px; background: #217D4B; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }' +
        'h1 { margin: 0 0 2px; font-size: 18px; } .sub { margin: 0 0 12px; color: #485C52; }' +
        'table { width: 100%; border-collapse: collapse; table-layout: fixed; }' +
        'th, td { padding: 6px 8px; border: 1px solid #D2DFD7; vertical-align: top; text-align: left; white-space: pre-line; word-break: break-word; }' +
        'thead th { background: #1B2C23; color: #fff; } thead th small { display: block; color: #D2DFD7; font-weight: 400; }' +
        'thead th a { color: #BFE3CE; font-weight: 400; font-size: 11px; } th.lab { width: 84px; }' +
        'tbody th { background: #F7FAF8; color: #485C52; font-weight: 700; } tr.is-diff td { background: #FBF4DC; }' +
        'tr { break-inside: avoid; } thead { display: table-header-group; }' +
        '.legend { margin-top: 8px; color: #485C52; } .legend span { display: inline-block; width: 12px; height: 12px; margin-right: 6px; vertical-align: -2px; background: #FBF4DC; border: 1px solid #E8D9A8; }' +
        '@media print { body { padding: 0; } .bar { display: none; } }';
      var html = ('<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc(title) + '</title><style>' + css + '</style></head><body>' +
        '<div class="bar"><span>在列印視窗的「目的地」選「另存為 PDF」即可存檔。</span><button type="button" onclick="window.print()">另存 PDF</button></div>' +
        '<h1>並排比較</h1><p class="sub">' + esc(day) + ' 產生 · 資料以各校簡章為準</p>' +
        '<table><thead>' + head + '</thead><tbody>' + bodyHtml + '</tbody></table>' +
        '<p class="legend"><span></span>各系組不同的項目</p>' +
        '<script>window.onload = function () { setTimeout(function () { window.print(); }, 300); };<\/script></body></html>');
      // 開新視窗;被擋(例如 App 內建瀏覽器)時改用看不見的 iframe 直接列印
      var w = window.open('', '_blank');
      if (!w) {
        var frame = document.createElement('iframe');
        frame.setAttribute('aria-hidden', 'true');
        frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
        document.body.appendChild(frame);
        w = frame.contentWindow;
        setTimeout(function () { frame.remove(); }, 120000);
      }
      w.document.open();
      w.document.write(html);
      w.document.close();
      return w;
    }

    function isFav(d) { return d.ids.some(function (id) { return favorites.indexOf(id) >= 0; }); }
    // 收藏上限(使用者 2026-12-10):學生版 15 筆、同仁版 50 筆,試算表 Config 的 site_fav_max_student / site_fav_max_staff 可改(0 = 不限)
    function favMax() {
      var staff = !!window.TB_SITE_STAFF, v = siteCfg[staff ? 'fav_max_staff' : 'fav_max_student'];
      var n = v === undefined || v === null || v === '' ? (staff ? 50 : 15) : Number(v);
      return n > 0 ? n : Infinity;
    }
    /** 加入或取消收藏,回傳加入(true)或取消(false);超過上限時不加入,回傳 null */
    function toggleFav(ids) {
      var on = !ids.some(function (id) { return favorites.indexOf(id) >= 0; });
      if (on && favorites.length + ids.filter(function (id) { return favorites.indexOf(id) < 0; }).length > favMax()) return null;
      ids.forEach(function (id) {
        var i = favorites.indexOf(id);
        if (on && i < 0) favorites.push(id);
        if (!on && i >= 0) favorites.splice(i, 1);
      });
      saveJson(FAV_KEY, favorites);
      touch();
      return on;
    }
    // 收藏分管道(使用者 2026-12-09):數字只算目前管道找得到的;其他管道的收藏、所有管道都找不到的收藏(系名改了或停招)另外提示
    function favCount() {
      if (!favorites.length) return 0;
      var have = {};
      rows.forEach(function (r) { have[r.id] = true; });
      return favorites.filter(function (id) { return have[id]; }).length;
    }
    function favTotal() { return favorites.length; }
    function fileIds(file) {
      var f = loaded[file];
      if (!f) return null;
      if (!fileIdCache[file]) {
        var k = f.row_fields.indexOf('id'), m = {};
        f.rows.forEach(function (a) { m[a[k]] = true; });
        fileIdCache[file] = m;
      }
      return fileIdCache[file];
    }
    /** { others: [{ channel, n }], missing: 找不到的 id(還有管道沒下載完時是 null) } */
    function favElsewhere() {
      var out = { others: [], missing: null };
      if (!favorites.length) return out;
      var seen = {}, all = true;
      rows.forEach(function (r) { seen[r.id] = true; });
      channels.forEach(function (ch) {
        var found = {};
        channelFiles(ch).forEach(function (file) {
          var ids = fileIds(file);
          if (!ids) { all = false; return; }
          favorites.forEach(function (id) { if (ids[id]) { found[id] = true; seen[id] = true; } });
        });
        var n = Object.keys(found).length;
        if (ch !== st.channel && n) out.others.push({ channel: ch, n: n });
      });
      if (all) out.missing = favorites.filter(function (id) { return !seen[id]; });
      return out;
    }
    // 收藏加入行事曆(使用者 2026-12-10):所有管道的收藏,報名開始、報名截止、簡章上的重要日期各一個全天事件;已過的日期不放;截止前一天早上提醒
    function icsText(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
    function icsFold(line) {
      var out = [], cur = '', n = 0;
      for (var i = 0; i < line.length; i++) {
        var ch = line[i], code = line.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < line.length) ch += line[++i];
        var b = ch.length === 2 ? 4 : code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
        if (n + b > 75) { out.push(cur); cur = ' '; n = 1; }
        cur += ch; n += b;
      }
      out.push(cur);
      return out.join('\r\n');
    }
    function ymd(d) { return d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2); }
    function hashText(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
    function favRows() {
      var want = {}, seen = {}, out = [];
      favorites.forEach(function (id) { want[id] = true; });
      channels.forEach(function (ch) {
        channelFiles(ch).forEach(function (file) {
          var f = loaded[file];
          if (!f) return;
          (expanded[file] || (expanded[file] = expandFile(f, file))).forEach(function (r) {
            if (want[r.id] && !seen[r.id]) { seen[r.id] = true; out.push(r); }
          });
        });
      });
      return out;
    }
    /** 收藏系組還沒到的日期,依日期排序:[{ date, kind, name, r, alarm, uid, url, gcal }];會先把各管道資料下載完 */
    function favEvents() {
      return Promise.all(channels.map(prefetch)).then(function () { return loadDetails(favRows()); }).then(function () {
        var t = today(), seen = {}, ev = [];
        function add(date, kind, r, alarm) {
          var d = toDate(date);
          if (!d || d < t) return;
          var dept = String(r.department || ''), name = r.school + ' ' + dept + (r.group && dept.indexOf(r.group) < 0 ? ' ' + r.group : '');
          var k = date + '|' + kind + '|' + r.channel + '|' + name;
          if (seen[k]) return;
          seen[k] = true;
          ev.push({ date: date, kind: kind, r: r, name: name, alarm: alarm, uid: hashText(k) });
        }
        favRows().forEach(function (r) {
          add(r.start, '報名開始', r);
          add(r.end, '報名截止', r, true);
          (r.dates || []).forEach(function (x) { if (x[0] && String(x[1]).length === 8) add(String(x[1]), String(x[0]), r); });
        });
        ev.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        ev.forEach(function (e) { e.url = brochureUrl(e.r); e.gcal = gcalUrl(e); });
        return ev;
      });
    }
    function calDetails(e) { return [e.r.channel + ' ' + e.r.year + ' 學年度', e.url ? '簡章:' + e.url : '', '實際日期以學校公告為準'].filter(Boolean).join('\n'); }
    // 加到 Google 日曆(使用者 2026-12-11):打開 Google 日曆的新增畫面,標題、日期、說明都已填好,按儲存即可
    function gcalUrl(e) {
      var end = toDate(e.date);
      end.setDate(end.getDate() + 1);
      return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('【' + e.kind + '】' + e.name) +
        '&dates=' + e.date + '/' + ymd(end) + '&details=' + encodeURIComponent(calDetails(e));
    }
    /** 回傳 Promise<{ text: .ics 內容, n: 事件數 }> */
    function favCalendar() {
      return favEvents().then(function (ev) {
        var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
        var out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//admission-brochures//favorites//ZH', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsText('升學收藏日期')];
        ev.forEach(function (e) {
          var end = toDate(e.date);
          end.setDate(end.getDate() + 1);
          out.push('BEGIN:VEVENT', 'UID:' + e.uid + '@admission-brochures', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + e.date, 'DTEND;VALUE=DATE:' + ymd(end),
            'SUMMARY:' + icsText('【' + e.kind + '】' + e.name), 'DESCRIPTION:' + icsText(calDetails(e)), 'TRANSP:TRANSPARENT');
          if (/^https?:\/\//i.test(e.url)) out.push('URL:' + e.url);
          if (e.alarm) out.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText('明天報名截止:' + e.name), 'TRIGGER:-PT15H', 'END:VALARM');
          out.push('END:VEVENT');
        });
        out.push('END:VCALENDAR');
        return { text: out.map(icsFold).join('\r\n') + '\r\n', n: ev.length };
      });
    }
    function clearMissingFav() {
      var miss = favElsewhere().missing;
      if (!miss || !miss.length) return 0;
      favorites = favorites.filter(function (id) { return miss.indexOf(id) < 0; });
      saveJson(FAV_KEY, favorites);
      touch();
      return miss.length;
    }
    function onFiles(fn) { fileListeners.push(fn); }
    function shareFav(kind) {
      if (!favorites.length) return false;
      var u = new URL(window.location.href);
      u.searchParams.set('fav', favorites.slice(0, 30).join(','));
      u.hash = '';
      var url = u.toString();
      if (kind === 'line') window.open('https://line.me/R/msg/text/?' + encodeURIComponent('我的升學目標清單：\n' + url), '_blank', 'noopener,noreferrer');
      else if (kind === 'fb') window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url), '_blank', 'noopener,noreferrer,width=600,height=500');
      else return copy(url);
      return Promise.resolve(true);
    }
    function fallbackCopy(text) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e) {
        return false;
      }
    }
    function copy(text) {
      if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); });
      }
      return Promise.resolve(fallbackCopy(text));
    }

    function snapshot() {
      return {
        c: st.channel, y: st.year, q: st.q, fz: st.fuzzy, l: st.logic, s: st.sort, v: st.view, hc: st.hideClosed, f: st.favOnly,
        r: activeRules().map(function (x) { return [x.field, x.op, x.v]; })
      };
    }
    function restore(o) {
      st.q = o.q || ''; st.fuzzy = o.fz !== false; st.logic = o.l === 'any' ? 'any' : 'all'; st.sort = o.s || 'default';
      st.view = o.v === 'dept' ? 'dept' : 'school'; st.hideClosed = !!o.hc; st.favOnly = !!o.f; st.year = o.y || 'auto';
      st.rules = (o.r || []).filter(function (x) { return FIELDS[x[0]]; }).map(function (x) {
        if (x[0] === 'examMode' && x[1] !== 'only') {
          var nv = [];
          (x[2] || []).forEach(function (v) { (OLD_MODES[v] || (FIELDS.examMode.options.indexOf(v) >= 0 ? [v] : [])).forEach(function (y) { if (nv.indexOf(y) < 0) nv.push(y); }); });
          x = ['examMode', 'only', nv];
        }
        return { id: nextRule++, field: x[0], op: x[1], v: x[2] };
      });
      touch();
    }
    function saveSet(name) { saved.push({ name: name, state: snapshot() }); saveJson(SAVED_KEY, saved); }
    function removeSaved(i) { saved.splice(i, 1); saveJson(SAVED_KEY, saved); }
    function savedSets() { return saved.filter(function (x) { return x.state.c === st.channel; }); }

    function hash() { return '#s=' + encodeURIComponent(JSON.stringify(snapshot())); }
    function syncHash() { try { window.history.replaceState(null, '', hash()); } catch (e) { /* 舊瀏覽器 */ } }
    function readHash() {
      var m = /[#&]s=([^&]+)/.exec(window.location.hash);
      if (!m) return null;
      try { return JSON.parse(decodeURIComponent(m[1])); } catch (e) { return null; }
    }

    function shownFields() {
      var have = availableFields();
      var mine = customFields[st.channel] || DEFAULT_FIELDS[st.channel] || [];
      return mine.filter(function (k) { return have.indexOf(k) >= 0; });
    }
    function defaultShownFields() {
      var have = availableFields();
      return (DEFAULT_FIELDS[st.channel] || []).filter(function (k) { return have.indexOf(k) >= 0; });
    }
    function setShownFields(list) { customFields[st.channel] = list; saveJson(FIELDS_KEY, customFields); }

    function opButtons(rule) {
      var f = FIELDS[rule.field];
      if (f.ops.length < 2) return '';
      return '<div class="ed-ops" role="group" aria-label="比對方式">' + f.ops.map(function (o) {
        return '<button type="button" data-setop="' + o[0] + '" aria-pressed="' + (rule.op === o[0]) + '">' + OP_NAMES[o[0]] + '</button>';
      }).join('') + '</div>';
    }
    function valueEditor(rule, withCounts) {
      var f = FIELDS[rule.field], v = rule.v;
      if (f.type === 'multi') {
        var counts = withCounts ? facet(rule.field) : {};
        return '<div class="ed-pills">' + optionsFor(rule.field).map(function (o) {
          return '<button type="button" class="ed-pill" data-pill="' + esc(o) + '" aria-pressed="' + (v.indexOf(o) >= 0) + '">' + esc(o) +
            (withCounts ? '<small>' + Number(counts[o] || 0).toLocaleString('en-US') + '</small>' : '') + '</button>';
        }).join('') + '</div>';
      }
      if (f.type === 'text') return '<input type="text" class="ed-input" data-text aria-label="' + esc(f.label) + '" placeholder="' + esc(f.placeholder || '') + '" value="' + esc(v) + '">';
      if (f.type === 'num') {
        var a = v.a === undefined ? '' : v.a, b = v.b === undefined ? '' : v.b;
        var pre = (f.presets || []).map(function (p) {
          return '<button type="button" class="ed-pill" data-numpreset="' + p + '" aria-pressed="' + (String(a) === String(p) && rule.op !== 'between') + '">' + (rule.field === 'years' ? '滿 ' + p + ' 年' : p + f.unit) + '</button>';
        }).join('');
        return '<div class="ed-pills">' + pre + '<span class="ed-num"><input type="number" min="0" data-num="a" aria-label="' + esc(f.label) + '" value="' + esc(a) + '">' +
          (rule.op === 'between' ? '<span>到</span><input type="number" min="0" data-num="b" aria-label="' + esc(f.label) + '上限" value="' + esc(b) + '">' : '') + '<span>' + f.unit + '</span></span></div>';
      }
      var d = function (k, label) { return '<input type="date" class="ed-input" data-date="' + k + '" aria-label="' + label + '" value="' + esc(v[k] || '') + '">'; };
      if (rule.op === 'endBy') return d('b', '截止日');
      if (rule.op === 'startFrom') return d('a', '開始日');
      return '<span class="ed-num">' + d('a', '起') + '<span>至</span>' + d('b', '迄') + '</span>';
    }
    function editorClick(rule, t) {
      var d = t.dataset;
      if (d.setop) { var was = rule.op; rule.op = d.setop; touch(); return (was === 'between') !== (d.setop === 'between') || /endBy|startFrom|overlap/.test(d.setop) ? 'render' : 'refresh'; }
      if (d.pill !== undefined) { var i = rule.v.indexOf(d.pill); if (i >= 0) rule.v.splice(i, 1); else rule.v.push(d.pill); touch(); return 'refresh'; }
      if (d.numpreset) {
        if (String(rule.v.a) === d.numpreset && rule.op !== 'between') rule.v = {};
        else { rule.v = { a: Number(d.numpreset) }; if (rule.op === 'between') rule.op = FIELDS[rule.field].ops[0][0]; }
        touch(); return 'render';
      }
      return null;
    }
    function editorInput(rule, t) {
      var d = t.dataset;
      if (d.text !== undefined) rule.v = t.value;
      else if (d.num) rule.v[d.num] = t.value;
      else if (d.date) rule.v[d.date] = t.value;
      else return false;
      touch();
      return true;
    }
    function pruneEmpty() { st.rules = st.rules.filter(hasValue); touch(); }

    function setChannel(ch, keep) {
      st.channel = ch;
      if (!keep) { st.year = 'auto'; st.rules = st.rules.filter(function (x) { return ['status', 'period', 'ownership', 'kind', 'region', 'quota'].indexOf(x.field) >= 0; }); }
      return loadChannel();
    }
    function setYear(y) { st.year = y; return loadChannel(); }
    // 預先下載管道資料(切換管道時不用等網路):滑過或按下管道時載入該管道,首頁顯示後閒置時依序載入其他管道
    function channelFiles(ch) { return channelYears(ch).slice(0, 2).map(function (y) { return y.file; }); }
    function prefetch(ch) {
      return Promise.all(channelFiles(ch).map(function (f) { return getFile(api.base, f); })).catch(function () {});
    }
    function prefetchAll() {
      var c = navigator.connection;
      if (window.TB_DATA || (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || '')))) return;
      var list = channels.filter(function (ch) { return ch !== st.channel; });
      (function next() {
        var ch = list.shift();
        if (!ch) return;
        var idle = window.requestIdleCallback || function (fn) { return setTimeout(fn, 300); };
        idle(function () { prefetch(ch).then(next); });
      })();
    }
    function channelStats() {
      return manifest.channels.map(function (c) {
        return { channel: c.channel, years: c.years.slice(0, 2).map(function (y) { return y.academic_year; }).join('、') + ' 學年度', hint: channelDef(c.channel).hint };
      });
    }
    function init(base) {
      api.base = base;
      var current = manifest ? snapshot() : null;
      return getManifest(base).then(function (m) {
        manifest = m;
        setTimeout(pruneCache, 3000);
      // 網站設定(試算表 Config 發布到 manifest.site):收藏上限等;沒有時用預設
      siteCfg = m.site && typeof m.site === 'object' ? m.site : {};
        // 考科簡稱表:試算表「考科簡稱」發布到 manifest.subject_alias 就整份用它,沒有時用內建表
        if (m.subject_alias && typeof m.subject_alias === 'object') SUBJECT_ALIAS = aliasTable(m.subject_alias);
        // D439:學校搜尋簡稱表:試算表 School_Master 的 short_names 發布到 manifest.school_alias 就用它
        if (m.school_alias && typeof m.school_alias === 'object') SCHOOL_TERMS = schoolTerms(m.school_alias);
        channels = m.channels.map(function (c) { return c.channel; });
        var saved0 = current || readHash();
        if (saved0) restore(saved0);
        var shared = '';
        try { shared = new URLSearchParams(window.location.search).get('fav') || ''; } catch (e) { shared = ''; }
        if (shared && !current) {
          shared.split(',').map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (id) { if (favorites.indexOf(id) < 0 && favorites.length < favMax()) favorites.push(id); });
          saveJson(FAV_KEY, favorites);
          st.favOnly = true;
        }
        var want = saved0 && saved0.c;
        if (!want) { try { want = new URLSearchParams(window.location.search).get('tab') || ''; } catch (e) { want = ''; } }
        st.channel = channels.filter(function (ch) { return ch === want || channelDef(ch).slug === want; })[0] || channels[0];
        return loadChannel();
      });
    }

    var api = {
      base: '', st: st, FIELDS: FIELDS, SORTS: SORTS, CONSULT_URL: CONSULT_URL, NOTE: NOTE, esc: esc, fmt: fmt, fmtShort: fmtShort,
      init: init, setChannel: setChannel, setYear: setYear, prefetch: prefetch, prefetchAll: prefetchAll, touch: touch, compute: compute, facet: facet, ruleHits: ruleHits,
      optionsFor: optionsFor, availableFields: availableFields, addRule: addRule, removeRule: removeRule, ruleOf: ruleOf, fieldRule: fieldRule,
      applyPreset: applyPreset, presets: presets, clearAll: clearAll, toggleValue: toggleValue, ruleText: ruleText, hasValue: hasValue, emptyValue: emptyValue,
      summary: summary, summaryLine: summaryLine, quotaParts: quotaParts, mainQuota: mainQuota, detail: detail, OP_NAMES: OP_NAMES,
      opButtons: opButtons, valueEditor: valueEditor, editorClick: editorClick, editorInput: editorInput, pruneEmpty: pruneEmpty, highlight: highlight, aliasHints: aliasHints, schoolHints: schoolHints, brochureUrl: brochureUrl, backupUrl: backupUrl, backupLink: backupLink, comparePdf: comparePdf, favCalendar: favCalendar, favEvents: favEvents, examQuota: examQuota, loadDetails: loadDetails, hasDetails: hasDetails,
      isFav: isFav, toggleFav: toggleFav, favMax: favMax, favCount: favCount, favTotal: favTotal, favElsewhere: favElsewhere, clearMissingFav: clearMissingFav, onFiles: onFiles, shareFav: shareFav, copy: copy,
      schoolShort: schoolShort, builtinSchoolAlias: builtinSchoolAlias,
      saveSet: saveSet, removeSaved: removeSaved, savedSets: savedSets, syncHash: syncHash, hash: hash, shownFields: shownFields, defaultShownFields: defaultShownFields, setShownFields: setShownFields,
      channelStats: channelStats, channelYears: function () { return channelYears(st.channel); },
      latestYear: function () { return latestYear; }, generatedAt: function () { return manifest.generated_at; }, activeRules: activeRules, statusOf: status,
      savedAll: function () { return saved; }, restore: restore
    };
    return api;
  })();

  if (root.getAttribute('data-consult')) window.TBEngine.CONSULT_URL = root.getAttribute('data-consult');

  /* =========================================================
     正式前台 J 版 UI 控制器（7C 依學校 ＋ 版本 6 依校系 整合定案版）
     ========================================================= */
  (function () {
    'use strict';
    var E = window.TBEngine, st = E.st, esc = E.esc;
    var app = window.TB_SITE_ROOT;
    // 學生版與同仁版共用同一份程式與資料,同仁版多:篩選選項的系組數、並排比較另存 PDF(使用者 2026-12-10)
    var STAFF = !!window.TB_SITE_STAFF;
    app.classList.toggle('is-staff', STAFF);
    var ui = {
      page: 1,
      xlOpen: {},          // 依校系表格展開列
      showAll: {},         // 依學校年級/全校展開
      timer: null,
      resizeTimer: null,
      openFacet: null,     // 目前開啟的篩選下拉
      pinned: [],          // 7C 右側雙欄檢視台（最多 2 筆 key，[0]=上欄最新, [1]=下欄前筆）
      pinnedMap: {},       // key -> dept 物件快取
      locked: {},          // key -> true（📌 釘選鎖定）
      dockVisible: true,   // 檢視台展開狀態
      sheetKey: null,      // 手機版單筆 Bottom Sheet key
      pick: {},            // 並排比較清單 key -> dept
      pickOrder: [],       // 並排比較順序（最多 4 系）
      cmpOpen: false
    };
    var MAX_CMP = 4;
    var MAX_SLOTS = 2;
    var ROWS_COLLAPSED = 6;
    var ROWS_PER_GRADE = 3;
    var DEPTS_PER_PAGE = 30;
    var SCHOOLS_PER_PAGE = 10;
    var RIBBON = ['報名中', '尚未開始', '已截止']; // 使用者 2026-12-23:拿掉「3 天內截止」
    var CH_LABEL = { '暑轉': '大學暑假轉學考', '寒轉': '大學寒假轉學考' };

    function el(id) { return document.getElementById(id); }
    function num(n) { return Number(n).toLocaleString('en-US'); }
    function isMobileSheet() { return window.matchMedia('(max-width: 720px)').matches; }
    function opt(v, t, cur) {
      return '<option value="' + esc(v) + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + esc(t) + '</option>';
    }
    // 使用數據(D421):事件送進 window.dataLayer,由網站的 Google Tag Manager 轉送 GA4;沒裝 GTM 時沒有作用。
    // 事件名稱都以 tb_ 開頭(tb_search、tb_favorite…),參數見 docs/PUBLISHING.md「六、使用數據」
    function track(name, p) {
      try {
        // GTM 的資料層會記住上一個事件的值(切換管道時會帶到上次的搜尋字),沒用到的參數一律清成 undefined
        var o = { event: 'tb_' + name, tb_channel: st.channel || '', tb_mode: STAFF ? 'staff' : 'student',
          tb_query: undefined, tb_results: undefined, tb_action: undefined, tb_label: undefined, tb_count: undefined, tb_type: undefined };
        Object.keys(p || {}).forEach(function (k) { o['tb_' + k] = p[k]; });
        (window.dataLayer = window.dataLayer || []).push(o);
      } catch (e) { /* 數據不影響功能 */ }
    }
    // 搜尋:停止輸入 1.5 秒後記一次(同樣的字不重複記)
    function trackSearch() {
      clearTimeout(ui.qTimer);
      ui.qTimer = setTimeout(function () {
        var q = st.q.trim();
        if (q.length < 2 || q === ui.lastQ) return;
        ui.lastQ = q;
        track('search', { query: q.slice(0, 100), results: rowCount() });
      }, 1500);
    }
    function rowCount() { try { return E.compute().depts.length; } catch (e) { return -1; } }
    function toast(t) {
      var old = app.querySelector('.b-toast');
      if (old) old.remove();
      var d = document.createElement('div');
      d.className = 'b-toast';
      d.setAttribute('role', 'status');
      d.textContent = t;
      app.appendChild(d);
      setTimeout(function () { d.remove(); }, 2200);
    }

    // 依 key 尋找系組物件（優先從目前計算結果找，找不到再從快取找）
    function findDept(key) {
      var list = E.compute().depts;
      for (var i = 0; i < list.length; i++) {
        if (list[i].key === key) return list[i];
      }
      return ui.pinnedMap[key] || ui.pick[key] || null;
    }

    // ---------- 骨架 ----------
    app.innerHTML =
      '<div class="j">' +
        '<header class="j-control">' +
          // 使用者 2026-12-23:立即洽詢放管道列右邊;已選條件在搜尋框正下方;分享、排序、版面切換併進報名狀態列
          '<div class="j-top">' +
            '<nav class="j-channels" id="tb-channels" role="tablist" aria-label="招生管道"></nav>' +
              '<a class="b-consult" href="' + esc(E.CONSULT_URL) + '" target="_blank" rel="noopener noreferrer">立即洽詢書審口試</a>' +
          '</div>' +
          '<div class="j-toolbar">' +
            '<div class="b-search">' +
              '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><line x1="20" y1="20" x2="16.5" y2="16.5"></line></svg>' +
              '<label class="sr" for="tb-q">搜尋校名、系名或考科</label>' +
              '<input type="search" id="tb-q" placeholder="搜尋校名、系名或考科，多個條件用空白分開（例如：清大 資工）" autocomplete="off">' +
            '</div>' +
            '<p class="b-qhint" id="tb-qhint" hidden></p>' +
            '<div class="b-applied" id="tb-applied" hidden></div>' +
            '<div class="j-status" id="tb-ribbon" role="group" aria-label="依報名狀態篩選"></div>' +
            '<button type="button" class="f-favlink" id="tb-favOnly" aria-pressed="false">★ 收藏 <span id="tb-favN">0</span></button>' +
            '<div class="j-tools">' +
              '<div class="h-share"><button type="button" class="h-sharebtn" id="tb-shareBtn" aria-expanded="false" aria-controls="tb-favShare">分享<span class="h-share-x">／行事曆</span> ▾</button><div class="h-favshare" id="tb-favShare"></div></div>' +
              '<div class="j-tools-r"><div class="j-sort" id="tb-bar"></div>' +
              '<div class="h-seg" id="tb-viewSeg" role="group" aria-label="顯示方式"></div></div>' +
            '</div>' +
          '</div>' +
          '<div class="j-filters" id="tb-side" aria-label="篩選條件">' +
            '<div class="j-filters-head"><b>篩選</b><div class="b-logic" role="group" aria-label="條件之間的關係" id="tb-logic" hidden></div><button type="button" class="b-ghost b-sideclear" id="tb-sideClear">清除全部</button></div>' +
            '<div class="j-facets" id="tb-facets"></div>' +
            '<div class="b-side-foot"><button type="button" id="tb-closeSide"></button></div>' +
          '</div>' +
        '</header>' +
        '<p class="b-note">提醒：' + esc(E.NOTE) + '</p>' +
        '<main id="tb-list" aria-label="招生系組"></main>' +
        '<nav class="b-pager" id="tb-pager" aria-label="分頁"></nav>' +
      '</div>' +
      '<div id="tb-dock"></div>' +
      '<div id="tb-sheet"></div>' +
      '<div id="tb-tray"></div>' +
      '<div id="tb-cmp"></div>' +
      '<div id="tb-cal"></div>' +
      '<div class="i-bottombar">' +
        '<button type="button" id="tb-openSide2">篩選條件</button>' +
        '<a href="' + esc(E.CONSULT_URL) + '" target="_blank" rel="noopener noreferrer">立即洽詢書審口試</a>' +
      '</div>';

    // ---------- 管道與篩選列 ----------
    function renderChannels() {
      var stats = E.channelStats();
      el('tb-channels').innerHTML = stats.map(function (c) {
        return '<button type="button" class="j-ch" role="tab" aria-selected="' + (c.channel === st.channel) +
          '" data-ch="' + esc(c.channel) + '" title="' + esc(c.hint) + '">' + esc(CH_LABEL[c.channel] || c.channel) + '</button>';
      }).join('');
    }

    // 公私立、地區、學校體系收在「選擇學校」下拉裡面(使用者 2026-12-11)
    var SCHOOL_SUBS = [['ownership', '公私立'], ['region', '地區'], ['kind', '大學/科大']];
    function isSub(k) { return SCHOOL_SUBS.some(function (x) { return x[0] === k; }); }
    function facetKeys() {
      // 選擇學校固定排第一(使用者 2026-12-11:暑轉寒轉的年級放學校後面)
      var keys = E.defaultShownFields().filter(function (k) { return k !== 'status' && k !== 'school' && !isSub(k); });
      keys.splice(0, 0, 'school');
      return keys;
    }
    function schoolSubs() { return SCHOOL_SUBS.filter(function (x) { return E.optionsFor(x[0]).length >= 2; }); }
    function schoolSubsHtml() {
      var subs = schoolSubs();
      if (!subs.length) return '';
      return '<div class="b-subs">' + subs.map(function (x) {
        return '<button type="button" data-sub="' + x[0] + '" aria-expanded="' + (ui.subOpen === x[0]) + '">' + x[1] + '<b data-subn="' + x[0] + '"></b></button>';
      }).join('') + '</div>' + subs.map(function (x) {
        var r = E.fieldRule(x[0]), v = r ? r.v : [];
        return '<div class="h-opts is-sub" data-subbody="' + x[0] + '"' + (ui.subOpen === x[0] ? '' : ' hidden') + '>' + E.optionsFor(x[0]).map(function (o) {
          return '<label class="b-check"><input type="checkbox" data-field="' + x[0] + '" data-val="' + esc(o) + '"' + (v.indexOf(o) >= 0 ? ' checked' : '') + '><span>' + esc(o) + '</span></label>';
        }).join('') + '</div>';
      }).join('');
    }

    function modeHtml(key, rule) {
      var ops = E.FIELDS[key].ops.filter(function (o) { return o[0] !== 'not' && o[0] !== 'hasNot'; });
      if (ops.length < 2) return '';
      var names = { any: '包含', all: '同時符合', has: '包含', gte: '至少', lte: '不超過', between: '介於', overlap: '重疊', endBy: '截止前', startFrom: '開始後' };
      return '<div class="b-mode" data-mode="' + key + '"' + (rule ? '' : ' hidden') + '>' + ops.map(function (o) {
        return '<button type="button" data-setop="' + o[0] + '" aria-pressed="' + (!!rule && rule.op === o[0]) + '">' + names[o[0]] + '</button>';
      }).join('') + '</div>';
    }

    function facetBody(key) {
      var f = E.FIELDS[key], rule = E.fieldRule(key), v = rule ? rule.v : E.emptyValue(key);
      if (f.type === 'multi') {
        var opts = E.optionsFor(key), show = f.show || String;
        return (key === 'school' ? schoolSubsHtml() + '<div class="b-picked" data-picked hidden></div><div class="b-input b-optq"><input type="search" data-optq aria-label="找學校" placeholder="打字找學校，例如：成大、中"></div>' : '') +
          '<div class="h-opts' + (key === 'school' ? ' is-school' : '') + '">' + opts.map(function (o) {
          return '<label class="b-check" data-opt="' + esc(o) + '"' + (show(o) !== o ? ' title="' + esc(o) + '"' : '') + '><input type="checkbox" data-val="' + esc(o) + '"' + (v.indexOf(o) >= 0 ? ' checked' : '') + '><span>' + esc(show(o)) + '</span><em data-count></em></label>';
        }).join('') + '</div>' + modeHtml(key, rule);
      }
      if (f.type === 'text') return '<div class="b-input"><input type="text" data-text="' + key + '" aria-label="' + esc(f.label) + '" placeholder="' + esc(f.placeholder || '') + '" value="' + esc(v) + '"></div>' + modeHtml(key, rule);
      if (f.type === 'num') {
        var a = v.a === undefined ? '' : v.a, b = v.b === undefined ? '' : v.b;
        return '<div class="b-chips">' + (f.presets || []).map(function (p) {
          return '<button type="button" class="b-chip-opt" data-preset="' + p + '" aria-pressed="' + (String(a) === String(p) && (!rule || rule.op !== 'between')) + '">' + (key === 'years' ? '滿 ' + p + ' 年' : p + (f.unit === '%' ? '%' : ' 名')) + '</button>';
        }).join('') + '</div><div class="b-input"><input type="number" min="0" data-num="a" data-key="' + key + '" aria-label="' + esc(f.label) + '" value="' + esc(a) + '">' +
          (rule && rule.op === 'between' ? '<span>到</span><input type="number" min="0" data-num="b" data-key="' + key + '" aria-label="' + esc(f.label) + '上限" value="' + esc(b) + '">' : '') + '<span>' + f.unit + '</span></div>' + modeHtml(key, rule);
      }
      return '<div class="b-input"><input type="date" data-date="a" data-key="' + key + '" aria-label="起" value="' + esc(v.a || '') + '"><span>至</span><input type="date" data-date="b" data-key="' + key + '" aria-label="迄" value="' + esc(v.b || '') + '"></div>' + modeHtml(key, rule);
    }

    // 學校清單的找學校框:比對簡稱與全名,臺/台視為相同
    function filterOpts(input) {
      var q = input.value.trim().replace(/臺/g, '台');
      input.closest('[data-facet]').querySelectorAll('[data-opt]').forEach(function (l) {
        var hay = (l.dataset.opt + '|' + l.textContent).replace(/臺/g, '台');
        l.hidden = (!!q && hay.indexOf(q) < 0) || (l.dataset.zero === '1' && !l.querySelector('input').checked);
      });
    }

    function syncLogicVisibility() {
      var logicEl = el('tb-logic');
      if (!logicEl) return;
      logicEl.hidden = true; // 使用者 2026-12-11:不顯示「同時符合全部/符合任一」,條件一律同時符合
    }

    function renderFacets() {
      st.logic = 'all'; // 舊分享連結帶「符合任一」也改回同時符合(切換鈕已拿掉)
      el('tb-logic').innerHTML =
        '<button type="button" data-logic="all" aria-pressed="' + (st.logic === 'all') + '">同時符合全部</button>' +
        '<button type="button" data-logic="any" aria-pressed="' + (st.logic === 'any') + '">符合任一</button>';
      var keys = facetKeys();
      st.rules.forEach(function (r) { if (r.field !== 'status' && !isSub(r.field) && keys.indexOf(r.field) < 0) keys.push(r.field); });
      el('tb-facets').innerHTML = keys.map(function (k) {
        var open = ui.openFacet === k;
        return '<section class="b-facet" data-facet="' + k + '">' +
          '<button type="button" class="b-facet-head" data-fold="' + k + '" aria-expanded="' + open + '">' +
            '<span>' + esc(k === 'school' ? '選擇學校' : E.FIELDS[k].label) + '<span class="b-facet-badge" data-badge hidden></span></span><em class="b-facet-sum" data-sum></em><i aria-hidden="true">›</i>' +
          '</button>' +
          '<div class="b-facet-body"' + (open ? '' : ' hidden') + '>' + facetBody(k) + '</div>' +
        '</section>';
      }).join('');
      syncFacets();
    }

    function syncFacets() {
      syncLogicVisibility();
      app.querySelectorAll('[data-facet]').forEach(function (box) {
        var key = box.dataset.facet, f = E.FIELDS[key], rule = E.fieldRule(key);
        var badge = box.querySelector('[data-badge]');
        var n = rule && E.hasValue(rule) ? (f.type === 'multi' ? rule.v.length : 1) : 0;
        if (key === 'school') SCHOOL_SUBS.forEach(function (x) {
          var sr = E.fieldRule(x[0]), sn = sr && E.hasValue(sr) ? sr.v.length : 0, b = box.querySelector('[data-subn="' + x[0] + '"]');
          n += sn;
          if (b) b.textContent = sn ? ' ' + sn : '';
        });
        badge.hidden = !n;
        var sum = box.querySelector('[data-sum]'), show = f.show || String, parts = [];
        if (key === 'school') SCHOOL_SUBS.forEach(function (x) { var sr = E.fieldRule(x[0]); if (sr && E.hasValue(sr)) parts = parts.concat(sr.v); });
        if (rule && E.hasValue(rule)) parts = parts.concat(f.type === 'multi' ? rule.v.map(show) : [E.ruleText(rule).replace(f.label, '').replace(/^[：:\s]+/, '')]);
        sum.textContent = parts.length ? (rule && rule.op === 'not' ? '排除 ' : '') + parts.join('、') : '不限';
        var picked = box.querySelector('[data-picked]');
        if (picked) {
          var pv = rule && rule.v && rule.v.length ? rule.v : [];
          picked.hidden = !pv.length;
          picked.innerHTML = pv.map(function (v) { return '<button type="button" data-unpick="' + esc(v) + '" aria-label="取消選擇 ' + esc(show(v)) + '">' + esc(show(v)) + ' ×</button>'; }).join('');
        }
        badge.textContent = n;
        box.classList.toggle('has-val', n > 0);
        box.classList.toggle('is-not', !!rule && rule.op === 'not');
        var mode = box.querySelector('[data-mode]');
        if (mode) {
          mode.hidden = !rule;
          mode.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', !!rule && rule.op === b.dataset.setop); });
        }
        if (f.type !== 'multi') return;
        var counts = E.facet(key);
        box.querySelectorAll('[data-opt]').forEach(function (l) {
          var c = counts[l.dataset.opt] || 0;
          l.querySelector('[data-count]').textContent = STAFF ? num(c) : '';
          if (STAFF) l.title = num(c) + ' 個系組';
          l.classList.toggle('is-empty', !c);
          l.dataset.zero = c ? '' : '1';
        });
        var oq = box.querySelector('[data-optq]');
        if (oq) filterOpts(oq);
      });
    }

    // ---------- 狀態列、已套用條件、次工具列 ----------
    function renderRibbon() {
      var counts = E.facet('status'), rule = E.fieldRule('status');
      var savedRules = st.rules;
      st.rules = st.rules.filter(function (r) { return r.field !== 'status'; });
      E.touch();
      var total = E.compute().depts.length;
      st.rules = savedRules;
      E.touch();
      var res = E.compute();
      var tile = function (k, label, n, on) {
        return '<button type="button" class="b-tile g-tab' + (n ? '' : ' is-zero') + '" data-status="' + esc(k) + '" data-k="' + esc(label) + '" aria-pressed="' + on + '"><span>' + esc(label) + '</span>' + (STAFF ? ' <b>' + num(n) + '</b>' : '') + '</button>'; // 學生版不顯示筆數
      };
      el('tb-ribbon').innerHTML = tile('', '全部', total, !rule || !rule.v.length) + RIBBON.map(function (k) {
        return tile(k, k, counts[k] || 0, !!rule && rule.op === 'any' && rule.v.indexOf(k) >= 0);
      }).join('');
      return res;
    }

    function renderApplied() {
      var box = el('tb-applied'), list = E.activeRules();
      var chips = [];
      if (st.q.trim()) chips.push({ t: '關鍵字：' + st.q.trim(), k: 'q' });
      list.forEach(function (r) { chips.push({ t: E.ruleText(r), k: 'rule', id: r.id, not: r.op === 'not' || r.op === 'hasNot' }); });
      if (st.favOnly) chips.push({ t: '只看收藏', k: 'fav' });
      box.hidden = !chips.length;
      box.innerHTML = '<b class="b-applied-t">已選條件</b>' + chips.map(function (c, i) {
        return (i && st.logic === 'any' && c.k === 'rule' && chips[i - 1].k === 'rule' ? '<span class="b-join">或</span>' : '') +
          '<span class="b-tag' + (c.not ? ' is-not' : '') + '">' + esc(c.t) + '<button type="button" data-rm="' + i + '" aria-label="移除條件 ' + esc(c.t) + '">×</button></span>';
      }).join('') + '<button type="button" class="b-ghost" id="tb-clear">全部清除</button>';
      box._chips = chips;
    }

    function renderBar(res) {
      var isDept = st.view === 'dept';
      el('tb-bar').innerHTML = '<label class="g-sort">排序 <select id="tb-sort">' +
        E.SORTS.map(function (s) { return opt(s[0], s[1], st.sort); }).join('') + '</select></label>';
      el('tb-viewSeg').innerHTML =
        '<button type="button" data-view="school" aria-pressed="' + !isDept + '">字卡版</button>' +
        '<button type="button" data-view="dept" aria-pressed="' + isDept + '">表格版</button>' +
        // 手機只留一顆:顯示目前版面,按一下切到另一個(使用者 2026-12-12)
        '<button type="button" class="h-viewtoggle" data-view="' + (isDept ? 'school' : 'dept') + '" aria-label="切換成' + (isDept ? '字卡版' : '表格版') + '">' + (isDept ? '表格版' : '字卡版') + ' ⇄</button>';
      el('tb-favOnly').setAttribute('aria-pressed', st.favOnly);
      el('tb-favN').textContent = E.favCount();
      var activeN = E.activeRules().length;
      el('tb-openSide2').textContent = '篩選條件' + (activeN ? ' (' + activeN + ')' : '');
      // 統計數字包在 .tb-n,手機學生頁不顯示(使用者 2026-12-12)
      el('tb-closeSide').innerHTML = '查看<span class="tb-n"> ' + num(res.depts.length) + ' 個</span>系組';
    }

    // 收藏加入行事曆：下載 .ics,手機點開就能匯入行事曆
    // 加入行事曆(使用者 2026-12-11):先列出收藏的日期,每個日期可直接加到 Google 日曆;iPhone、Outlook 可一次下載全部(.ics)
    function saveCalendar() {
      toast('整理收藏日期…');
      E.favEvents().then(function (ev) {
        if (!ev.length) return toast('收藏的系組沒有還沒到的日期');
        ui.calEvents = ev;
        renderCal();
        var c = el('tb-calClose');
        if (c) c.focus();
      }, function () { toast('資料下載失敗，請稍後再試'); });
    }
    function closeCal() { ui.calEvents = null; renderCal(); }
    function renderCal() {
      var box = el('tb-cal');
      if (!box) return;
      var ev = ui.calEvents;
      if (!ev) { box.innerHTML = ''; return; }
      box.innerHTML = '<div class="f-cmp f-cal" role="dialog" aria-modal="true" aria-labelledby="tb-calTitle"><div class="f-cmp-box">' +
        '<div class="f-cmp-head"><div><h2 id="tb-calTitle">加入行事曆</h2><p>收藏的系組有 ' + ev.length + ' 個還沒到的日期。<b>Google 日曆</b>：按各日期右邊的按鈕，一次加一個；<b>iPhone、Outlook</b>：按「全部下載」一次加入全部。</p>' +
        '<details class="f-cal-help"><summary>「全部下載」的檔案怎麼用？</summary><ul>' +
          '<li><b>iPhone</b>：下載後點開檔案（或到「檔案」App 的「下載項目」），按「加入全部」。</li>' +
          '<li><b>Android</b>：從通知列或「檔案」點開下載的檔案，選 Google 日曆開啟，再按「匯入」。</li>' +
          '<li><b>電腦 Outlook、Mac 行事曆</b>：雙擊下載的檔案。</li>' +
          '<li><b>電腦 Google 日曆</b>：日曆網頁右上角齒輪「設定」→ 左邊「匯入和匯出」→ 選擇檔案 →「匯入」。</li>' +
          '</ul><p>檔案只會加入一次：之後收藏有變動，或學校改了日期，要重新下載；同一個檔案匯入兩次可能出現重複的日期。</p></details>' +
        '</div>' +
        '<div class="f-cmp-acts"><button type="button" class="f-cmp-only" id="tb-calIcs">全部下載</button><button type="button" class="f-cmp-close" id="tb-calClose">關閉</button></div></div>' +
        '<div class="f-cmp-scroll"><ul class="f-cal-list">' + ev.map(function (e) {
          return '<li><span class="f-cal-date">' + esc(E.fmt(e.date)) + '</span><span class="f-cal-what"><b>' + esc(e.kind) + '</b>' + esc(e.name) + '</span>' +
            '<a class="f-cal-g" href="' + esc(e.gcal) + '" target="_blank" rel="noopener" aria-label="把 ' + esc(e.kind + ' ' + e.name) + ' 加到 Google 日曆">Google 日曆</a></li>';
        }).join('') + '</ul></div></div></div>';
    }
    function downloadIcs() {
      toast('準備行事曆檔…');
      E.favCalendar().then(function (res) {
        if (!res.n) return toast('收藏的系組沒有還沒到的日期');
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([res.text], { type: 'text/calendar;charset=utf-8' }));
        a.download = '升學收藏日期.ics';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
        toast('已下載 ' + res.n + ' 個日期，打開檔案即可加入行事曆');
      }, function () { toast('資料下載失敗，請稍後再試'); });
    }
    function renderSaves() {
      if (el('tb-favShare').innerHTML) return;
      el('tb-favShare').innerHTML =
        '<span>收藏的系組</span>' +
        '<button type="button" class="b-link" data-share="ics">加入行事曆</button>' +
        '<button type="button" class="b-link" data-share="copy">複製連結</button>' +
        '<button type="button" class="b-link" data-share="line">LINE</button>' +
        '<button type="button" class="b-link" data-share="fb">Facebook</button>';
    }

    // ---------- 通用元件：無框圓點考科、名額、標記、按鈕、考科摘要 ----------
    function modeTypeOf(text) {
      if (/筆試/.test(text)) return 'written';
      if (/面試|口試/.test(text)) return 'oral';
      if (/術科/.test(text)) return 'prac';
      if (/書審|審查|書面/.test(text)) return 'doc';
      return 'prac';
    }

    function renderModesPlain(d, maxLen) {
      var raw = (E.summary(d) || '').replace(/\n/g, ' ').trim();
      if (!raw) return '<div class="exam-inline-list"><span class="exam-item exam-prac"><i class="exam-dot" aria-hidden="true"></i>詳見簡章</span></div>';
      // 結構化考試類別摘要（以 、 或 ／ 分隔）逐項渲染為「彩色小圓點＋粗體文字」
      var r = d.rows[0];
      var hasStruct = r && (r.exams ? r.exams.length > 0 : !!(r.xp && r.xp.e)); // D429:摘要檔的列看 xp.e
      if (hasStruct) {
        var tokens = raw.split(/[、／]/).map(function (s) { return s.trim(); }).filter(Boolean);
        return '<div class="exam-inline-list">' + tokens.map(function (tok) {
          return '<span class="exam-item exam-' + modeTypeOf(tok) + '"><i class="exam-dot" aria-hidden="true"></i><span>' + E.highlight(tok) + '</span></span>';
        }).join('') + '</div>';
      }
      var show = maxLen && raw.length > maxLen ? raw.slice(0, maxLen) + '…' : raw;
      var fallbackType = (r && r.x && r.x.modes && r.x.modes.length) ? modeTypeOf(r.x.modes[0]) : modeTypeOf(show);
      return '<div class="exam-inline-list"><span class="exam-item exam-' + fallbackType + '"><i class="exam-dot" aria-hidden="true"></i><span>' + E.highlight(show) + '</span></span></div>';
    }

    function quotaHtml(d) {
      var parts = E.quotaParts(d), main = parts.filter(function (p) { return p.main; }), extra = parts.filter(function (p) { return !p.main; });
      var mq = main.length ? E.mainQuota(main) : null;
      return (mq ? '<b>' + esc(mq.n) + '</b>' + (mq.unit ? '<small>' + mq.unit + '</small>' : '') : '<small>–</small>') +
        extra.map(function (p) { return '<em>' + esc(p.identity + ' ' + p.quota) + '</em>'; }).join('') +
        (E.examQuota(d) ? '<em title="名額含研究所甄試名額 ' + E.examQuota(d) + ' 名；甄試缺額會流用回一般生">含甄試 ' + E.examQuota(d) + '</em>' : '');
    }

    function quotaPlainText(d) {
      var parts = E.quotaParts(d), main = parts.filter(function (p) { return p.main; }), extra = parts.filter(function (p) { return !p.main; });
      var mq = main.length ? E.mainQuota(main) : null;
      var s = mq ? mq.n + mq.unit : '–';
      var ex = extra.map(function (p) { return p.identity + ' ' + p.quota; });
      if (E.examQuota(d)) ex.push('含甄試 ' + E.examQuota(d));
      return s + (ex.length ? ' (' + ex.join('、') + ')' : '');
    }

    // 系名後的聯招簡稱:台聯大、台綜大、私醫聯招;科大特選聯招縮成科大特選
    function jointShort(j) { return { '科大特選聯招': '科大特選' }[j] || j; }

    function deptBadgesHtml(d) {
      var g = d.g, html = '';
      if (d.joint) html += '<span class="mark-joint-paren" title="' + esc(d.jointName || d.joint) + '">(' + esc(jointShort(d.joint)) + ')</span>';
      if (!g.fallback && d.rows.some(function (r) { return r.isNew === 1; })) html += '<span class="mark-new">新增</span>';
      if (!g.fallback && d.rows.some(function (r) { return r.examChg === 1; })) html += '<span class="mark-warn" title="考試科目與去年不同">科目異動</span>';
      return html;
    }

    function dateRangeText(g, d) {
      if (g.fallback) return '尚未公告新簡章';
      var s = (d && d.start) || g.start, e = (d && d.end) || g.end;
      if (!s && !e) return '';
      return E.fmtShort(s) + '–' + E.fmtShort(e);
    }

    function isMutedSchool(g) {
      return g.fallback || g.status.key === 'closed' || g.status.key === 'old';
    }

    function cmpBtn(d, shortText) {
      var on = !!ui.pick[d.key], full = !on && ui.pickOrder.length >= MAX_CMP;
      var label = on ? (shortText ? '✓' : '✓ 比較中') : '+ 比較';
      return '<button type="button" class="m-btn" data-cmpbtn="' + esc(d.key) + '" aria-pressed="' + on + '"' +
        (full ? ' title="最多比較 ' + MAX_CMP + ' 個系組"' : '') +
        ' aria-label="' + (on ? '取消比較 ' : '加入比較 ') + esc(d.g.school + ' ' + d.dept) + '">' + label + '</button>';
    }

    function favBtn(d) {
      var fav = E.isFav(d);
      return '<button type="button" class="m-star" data-fav="' + esc(d.ids.join(',')) + '" aria-pressed="' + fav + '" title="' + (fav ? '取消收藏' : '收藏') + '"' +
        ' aria-label="' + (fav ? '取消收藏 ' : '收藏 ') + esc(d.g.school + ' ' + d.dept) + '">' + (fav ? '★' : '☆') + '</button>';
    }

    function buildSummaryText(d) {
      var g = d.g;
      var info = E.detail(d, { quota: true });
      var lines = [
        '【' + g.school + ' ' + d.dept + (d.group ? ' ' + d.group : '') + (d.grade ? '（' + d.grade + '）' : '') + '】',
        '名額：' + quotaPlainText(d),
        '考法：' + (E.summary(d) || '詳見簡章'),
        '報名：' + g.status.text + (!g.fallback && dateRangeText(g, d) ? '（' + dateRangeText(g, d) + '）' : '')
      ];
      info.forEach(function (p) {
        if (p[0] === '考試說明' || p[0] === '初試' || p[0] === '複試' || p[0] === '重要日期') {
          lines.push(p[0] + '：' + String(p[1]).replace(/\n/g, '；'));
        }
      });
      var u = E.brochureUrl(d);
      if (u) lines.push('簡章：' + u);
      return lines.join('\n');
    }

    // ---------- 視角 1：依學校（7C 字卡矩陣） ----------
    function tileHtml(d) {
      var g = d.g;
      var slotIdx = !isMobileSheet() ? ui.pinned.indexOf(d.key) : -1;
      var slotCls = slotIdx === 0 ? ' is-slot-top' : (slotIdx === 1 ? ' is-slot-bottom' : '');
      var jointWhen = d.joint && !g.fallback && (d.start !== g.start || d.end !== g.end) && !g.joints.some(function (j) { return j.joint === d.joint; })
        ? '<span class="m-joint-when">聯招報名 ' + E.fmtShort(d.start) + '–' + E.fmtShort(d.end) + '</span>' : '';
      return '<div class="m-tile' + slotCls + (ui.pick[d.key] ? ' is-picked' : '') + '" data-open="' + esc(d.key) + '" role="button" tabindex="0">' +
        '<div class="m-tile-top">' +
          '<div class="m-dept-name">' +
            E.highlight(d.dept) +
            deptBadgesHtml(d) +
            (d.group ? '<div class="m-group">' + E.highlight(d.group) + '</div>' : '') +
            jointWhen +
          '</div>' +
          '<div class="m-quota">' + quotaHtml(d) + '</div>' +
        '</div>' +
        '<div class="m-tile-bottom">' +
          renderModesPlain(d, 48) +
          '<div class="m-acts">' + cmpBtn(d, false) + favBtn(d) + '</div>' +
        '</div>' +
      '</div>';
    }

    function moreBtn(key, open, left, what) {
      return '<button type="button" class="m-more-btn" data-all="' + esc(key) + '" aria-expanded="' + open + '">' +
        (open ? '收合' + esc(what) + '系組 ▴' : '展開其餘<span class="tb-n"> ' + left + ' 個</span>' + esc(what) + '系組 ▾') + '</button>';
    }

    function schoolBodyHtml(f) {
      var order = [], by = {};
      f.depts.forEach(function (d) {
        var k = d.grade || '';
        if (!by[k]) { by[k] = []; order.push(k); }
        by[k].push(d);
      });
      if (order.length < 2) {
        var all = !!ui.showAll[f.g.key], ds = f.depts;
        var shown = all ? ds : ds.slice(0, ROWS_COLLAPSED);
        var singleGrade = order[0];
        return (singleGrade ? '<div class="m-grade-bar"><div class="m-grade-title">' + esc(singleGrade) + ' <span class="m-grade-count tb-n">共 ' + ds.length + ' 個系組</span></div></div>' : '') +
          '<div class="m-grid">' + shown.map(tileHtml).join('') + '</div>' +
          (ds.length > ROWS_COLLAPSED ? moreBtn(f.g.key, all, ds.length - ROWS_COLLAPSED, '') : '');
      }
      return order.map(function (k) {
        var key = f.g.key + '|' + k, open = !!ui.showAll[key], ds = by[k], name = k || '不分年級';
        var shown = open ? ds : ds.slice(0, ROWS_PER_GRADE);
        return '<div class="m-grade-bar"><div class="m-grade-title">' + esc(name) + ' <span class="m-grade-count tb-n">共 ' + ds.length + ' 個系組</span></div></div>' +
          '<div class="m-grid">' + shown.map(tileHtml).join('') + '</div>' +
          (ds.length > ROWS_PER_GRADE ? moreBtn(key, open, ds.length - ROWS_PER_GRADE, name) : '');
      }).join('');
    }

    // 聯招另有簡章或招生頁面時,學校標題下多一列:聯招名稱、報名日期、聯招簡章與招生頁面(使用者 2026-12-09 選方案 A)
    function jointBarsHtml(f) {
      var g = f.g;
      return g.joints.map(function (j) {
        var n = f.depts.filter(function (d) { return d.joint === j.joint; }).length;
        if (!n) return '';
        var short = jointShort(j.joint), url = E.brochureUrl(j), pageUrl = E.brochureUrl({ url: j.page });
        var dr = dateRangeText(g, j);
        return '<div class="m-joint-bar">' +
          '<div class="m-joint-left">' +
            '<span class="m-joint-tag" title="' + esc(j.jointName || j.joint) + '">' + esc(short) + '</span>' +
            (j.jointName ? '<span class="m-joint-full">' + esc(j.jointName) + '</span>' : '') +
            '<span class="m-joint-count">' + n + ' 個系組標(' + esc(short) + ')</span>' +
          '</div>' +
          '<div class="m-head-right">' +
            (dr ? '<span class="m-date">' + esc(dr) + '</span>' : '') +
            (url ? '<a class="m-dl m-joint-dl" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" aria-label="下載 ' + esc(j.jointName || j.joint) + ' 簡章(另開新視窗)">' + esc(short) + '簡章</a>' : '') +
            (pageUrl ? '<a class="m-dl m-page m-joint-page" href="' + esc(pageUrl) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(j.jointName || j.joint) + ' 招生頁面(另開新視窗)">' + esc(short) + '招生頁面</a>' : '') +
          '</div>' +
        '</div>';
      }).join('');
    }

    /** D442:學校專頁網址(外掛 /admission/go/?f=管道檔&n=校名 轉到 /admission/transfer-115/ntu/) */
    function schoolPageUrl(g) {
      var f = window.TB_SCHOOL_PAGE && g.rows[0] && g.rows[0].file;
      return f ? window.TB_SCHOOL_PAGE + (window.TB_SCHOOL_PAGE.indexOf('?') < 0 ? '?' : '&') + 'f=' + encodeURIComponent(String(f).replace(/\.json$/, '')) + '&n=' + encodeURIComponent(g.school) : '';
    }
    function schoolCardHtml(f) {
      var g = f.g, url = E.brochureUrl(g), pageUrl = E.brochureUrl({ url: g.page }), hidden = g.rows.length - f.rows.length, sp = schoolPageUrl(g);
      var dr = dateRangeText(g);
      return '<article class="m-school' + (isMutedSchool(g) ? ' is-muted' : '') + '">' +
        '<header class="m-school-head">' +
          '<div class="m-head-left">' +
            (g.region ? '<span class="m-region">' + esc(g.region) + '</span>' : '') +
            '<h3 class="m-school-name">' + (sp ? '<a class="m-school-link" href="' + esc(sp) + '" title="' + esc(g.school) + ' 學校專頁">' + E.highlight(g.school) + '</a>' : E.highlight(g.school)) + (g.joint ? '<span class="mark-joint" title="' + esc(g.jointName || g.joint) + '">· ' + esc(g.joint) + '</span>' : '') + '</h3>' +
            '<span class="status-txt status-' + esc(g.status.key) + '">' + esc(g.status.text) + '</span>' +
          '</div>' +
          '<div class="m-head-right">' +
            (dr ? '<span class="m-date">' + esc(dr) + '</span>' : '') +
            (url ? '<a class="m-dl" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" aria-label="下載 ' + esc(g.school) + ' 簡章（另開新視窗）">簡章下載</a>' : '') +
            E.backupLink(g, 'm-dl m-bak') +
            (pageUrl ? '<a class="m-dl m-page" href="' + esc(pageUrl) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(g.school) + ' 招生頁面（另開新視窗）">學校招生頁面</a>' : '') +
          '</div>' +
        '</header>' +
        jointBarsHtml(f) +
        '<div class="m-school-body">' +
          schoolBodyHtml(f) +
          (hidden > 0 ? '<p class="b-hidden">此校另有不符合條件的資料 ' + hidden + ' 筆</p>' : '') +
        '</div>' +
      '</article>';
    }

    // ---------- 視角 2：依校系（版本 6 瘦身版 Excel 表格） ----------
    // 欄位順序：展開箭頭 → 學校/地區 → 系組名稱 → 年級 → 考試方式與占比 → 名額(可排序) → 報名狀態與期間(可排序) → 簡章/操作
    function deptTableHtml(slice) {
      var qInd = st.sort === 'quota' ? '↓' : (st.sort === 'quota-asc' ? '↑' : '↕');
      var dInd = st.sort === 'deadline' ? '↑' : (st.sort === 'deadline-desc' ? '↓' : '↕');
      var tbody = '';
      slice.forEach(function (d) {
        var g = d.g, url = E.brochureUrl(d);
        var isOpen = !!ui.xlOpen[d.key];
        var meta = g.region || '';
        var dr = dateRangeText(g, d);
        var parts = E.quotaParts(d), main = parts.filter(function (p) { return p.main; }), extra = parts.filter(function (p) { return !p.main; });
        var mq = main.length ? E.mainQuota(main) : null;
        var mainQ = mq ? mq.n : '–';
        var extraHtml = extra.map(function (p) { return '<span class="xl-extra">' + esc(p.identity + ' ' + p.quota) + '</span>'; }).join('') +
          (E.examQuota(d) ? '<span class="xl-extra">含甄試 ' + E.examQuota(d) + '</span>' : '');

        tbody += '<tr class="xl-row' + (isOpen ? ' is-open' : '') + (isMutedSchool(g) ? ' is-muted' : '') + '" data-xlrow="' + esc(d.key) + '" role="button" tabindex="0" aria-expanded="' + isOpen + '">' +
          '<td class="ctr" style="width:32px"><span class="xl-caret" aria-hidden="true">›</span></td>' +
          '<td style="white-space:nowrap">' +
            '<span class="xl-school-main">' + E.highlight(g.school) + '</span>' +
            (meta ? '<span class="xl-school-sub">' + esc(meta) + '</span>' : '') +
          '</td>' +
          '<td>' +
            '<span class="xl-dept-name">' + E.highlight(d.dept) + '</span>' +
            deptBadgesHtml(d) +
            (d.group ? '<div class="m-group">' + E.highlight(d.group) + '</div>' : '') +
          '</td>' +
          '<td class="xl-grade-cell">' + esc(d.grade || '–') + '</td>' +
          '<td>' + renderModesPlain(d, 72) + '</td>' +
          '<td class="num" style="white-space:nowrap">' +
            '<span class="xl-quota-num">' + esc(mainQ) + '</span>' + (mq ? mq.unit : '') +
            extraHtml +
          '</td>' +
          '<td style="white-space:nowrap">' +
            '<span class="status-txt status-' + esc(g.status.key) + '">' + esc(g.status.text) + '</span>' +
            (dr ? '<span class="xl-when-date">' + esc(dr) + '</span>' : '') +
          '</td>' +
          '<td class="ctr" style="white-space:nowrap"><div class="xl-acts">' +
            (url ? '<a class="xl-dl" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">簡章</a>' : '') +
            cmpBtn(d, true) + favBtn(d) +
          '</div></td>' +
        '</tr>';

        if (isOpen) {
          var info = E.detail(d, { quota: true });
          tbody += '<tr class="xl-detail-row"><td colspan="8"><div class="xl-detail-box">' +
            (info.length ? '<dl>' + info.map(function (p) { return '<dt>' + esc(p[0]) + '</dt><dd>' + esc(p[1]) + '</dd>'; }).join('') + '</dl>' : '<p style="margin:0;color:var(--ink-2)">完整規定請詳閱官方簡章。</p>') +
            '<div class="xl-detail-foot">' +
              '<button type="button" class="link-copy" data-copy="' + esc(d.key) + '">複製考科摘要</button>' +
              '<a class="link-consult-subtle" href="' + esc(E.CONSULT_URL) + '" target="_blank" rel="noopener noreferrer">預約書審／口試諮詢 ›</a>' +
            '</div>' +
          '</div></td></tr>';
        }
      });

      return '<div class="xl-wrap"><div class="xl-scroll"><table class="xl-table">' +
        '<thead><tr>' +
          '<th class="ctr" style="width:32px" aria-label="展開"></th>' +
          '<th>學校 / 地區</th>' +
          '<th>系組名稱</th>' +
          '<th style="width:66px">年級</th>' +
          '<th>考試方式與占比</th>' +
          '<th class="num xl-th-sort' + (/^quota/.test(st.sort) ? ' is-sorted' : '') + '" data-colsort="quota" title="點擊切換名額排序">名額<span class="sort-ind">' + qInd + '</span></th>' +
          '<th class="xl-th-sort' + (/^deadline/.test(st.sort) ? ' is-sorted' : '') + '" data-colsort="deadline" title="點擊切換截止日排序">報名狀態與期間<span class="sort-ind">' + dInd + '</span></th>' +
          '<th class="ctr">簡章 / 操作</th>' +
        '</tr></thead><tbody>' + tbody + '</tbody></table></div></div>';
    }

    // ---------- 右側雙欄檢視台（桌機 > 720px，依學校模式） ----------
    function updateScrollHints() {
      app.querySelectorAll('.dock-card').forEach(function (card) {
        var wrap = card.querySelector('.dock-card-scroll-wrap');
        var scroller = card.querySelector('.dock-card-details');
        if (!wrap || !scroller) return;
        var check = function () {
          var overflow = scroller.scrollHeight > scroller.clientHeight + 2;
          var atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
          wrap.classList.toggle('can-scroll', overflow && !atBottom);
        };
        check();
        scroller.addEventListener('scroll', check, { passive: true });
      });
    }

    function renderDock() {
      var box = el('tb-dock');
      var isSchoolMode = st.view === 'school' && !isMobileSheet();
      var validPinned = ui.pinned.filter(function (k) { return !!findDept(k); });
      ui.pinned = validPinned;
      var showDock = isSchoolMode && ui.dockVisible && ui.pinned.length > 0;
      app.classList.toggle('has-dock', showDock);

      if (!isSchoolMode || !ui.pinned.length) {
        box.innerHTML = '';
        return;
      }

      var cardsHtml = ui.pinned.map(function (key, i) {
        var d = findDept(key), g = d.g, url = E.brochureUrl(d);
        var isTop = i === 0;
        var isLocked = !!ui.locked[key];
        var info = E.detail(d, { quota: true });
        var metaLine = [g.region, g.school, d.grade].filter(Boolean).join(' · ');
        var dr = dateRangeText(g, d);
        return '<section class="dock-card ' + (isTop ? 'is-top-slot' : 'is-bottom-slot') + (isLocked ? ' is-locked' : '') + '">' +
          '<div class="dock-card-head">' +
            '<div class="dock-head-row1">' +
              '<div>' +
                '<div class="dock-card-school"><span class="dock-slot-lbl">' + (isLocked ? '已釘選' : isTop ? '最新' : '前筆') + '</span>' + esc(metaLine) + '</div>' +
                '<div class="dock-card-name">' + esc(d.dept) + deptBadgesHtml(d) + (d.group ? '<div class="m-group" style="font-size:13px">' + esc(d.group) + '</div>' : '') + '</div>' +
              '</div>' +
              '<div class="dock-head-btns">' +
                '<button type="button" class="dock-lock-btn" data-lock="' + esc(key) + '" aria-pressed="' + isLocked + '" title="' + (isLocked ? '解除釘選鎖定' : '釘選鎖定此欄，點其他系時不被替換') + '">' + (isLocked ? '📌 已鎖定' : '📌 釘選') + '</button>' +
                '<button type="button" class="dock-card-rm" data-unpin="' + esc(key) + '" title="移出此系組" aria-label="移出此系組">×</button>' +
              '</div>' +
            '</div>' +
            '<div class="dock-head-meta">' +
              '<span class="dock-head-meta-left">' +
                '<span class="status-txt status-' + esc(g.status.key) + '">' + esc(g.status.text) + '</span>' +
                (dr ? '<span>' + esc(dr) + '</span>' : '') +
              '</span>' +
              '<span class="dock-card-quota">' + esc(quotaPlainText(d)) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="dock-card-scroll-wrap">' +
            '<div class="dock-card-details">' +
              renderModesPlain(d) +
              (info.length
                ? info.map(function (p) { return '<div class="dock-d-item"><div class="dock-d-k">' + esc(p[0]) + '</div><div class="dock-d-v">' + esc(p[1]) + '</div></div>'; }).join('')
                : '<div class="dock-d-item"><div class="dock-d-v" style="color:var(--ink-2)">完整規定請詳閱官方簡章。</div></div>') +
            '</div>' +
            '<div class="dock-scroll-fade" aria-hidden="true"></div>' +
          '</div>' +
          '<div class="dock-card-foot">' +
            '<div class="dock-foot-links">' +
              (url ? '<a class="link-plain" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">簡章</a>' : '') +
              '<button type="button" class="link-copy" data-copy="' + esc(key) + '">複製摘要</button>' +
              '<a class="link-consult-subtle" href="' + esc(E.CONSULT_URL) + '" target="_blank" rel="noopener noreferrer">預約諮詢 ›</a>' +
            '</div>' +
            '<div class="m-acts">' + cmpBtn(d, false) + favBtn(d) + '</div>' +
          '</div>' +
        '</section>';
      }).join('');

      box.innerHTML =
        '<aside class="stack-dock' + (showDock ? ' is-open' : '') + '" aria-label="雙校系上下對照檢視台">' +
          '<div class="dock-head">' +
            '<div class="dock-title-wrap"><span class="dock-title">細項對照</span><span class="dock-count">' + ui.pinned.length + ' / ' + MAX_SLOTS + '</span></div>' +
            '<div class="dock-head-acts">' +
              '<button type="button" class="dock-clear" id="tb-dockClear">清空</button>' +
              '<button type="button" class="dock-hide" data-dock="0" title="暫時收合" aria-label="暫時收合">›</button>' +
            '</div>' +
          '</div>' +
          '<div class="dock-body slots-' + ui.pinned.length + '">' + cardsHtml + '</div>' +
        '</aside>' +
        (!showDock ? '<button type="button" class="dock-fab" data-dock="1">展開細項對照（' + ui.pinned.length + ' / ' + MAX_SLOTS + '）</button>' : '');

      if (showDock) requestAnimationFrame(updateScrollHints);
    }

    // ---------- 手機版（<= 720px）：單筆底部滑出詳情（Bottom Sheet） ----------
    function renderSheet() {
      var box = el('tb-sheet');
      var d = isMobileSheet() && ui.sheetKey ? findDept(ui.sheetKey) : null;
      if (!d) {
        if (!isMobileSheet()) ui.sheetKey = null;
        box.innerHTML = '';
        document.documentElement.classList.remove('i-noscroll');
        return;
      }
      var g = d.g, url = E.brochureUrl(d), info = E.detail(d, { quota: true });
      var metaLine = [g.region, g.school, d.grade].filter(Boolean).join(' · ');
      var dr = dateRangeText(g, d);
      document.documentElement.classList.add('i-noscroll');
      box.innerHTML =
        '<div class="sheet-backdrop" role="dialog" aria-modal="true" aria-labelledby="tb-sheetTitle">' +
          '<div class="sheet-box">' +
            '<div class="sheet-head">' +
              '<div class="dock-head-row1">' +
                '<div>' +
                  '<div class="dock-card-school">' + esc(metaLine) + '</div>' +
                  '<div class="dock-card-name" id="tb-sheetTitle">' + esc(d.dept) + deptBadgesHtml(d) + (d.group ? '<div class="m-group" style="font-size:13px">' + esc(d.group) + '</div>' : '') + '</div>' +
                '</div>' +
                '<button type="button" class="dock-card-rm" id="tb-sheetClose" aria-label="關閉">×</button>' +
              '</div>' +
              '<div class="dock-head-meta">' +
                '<span class="dock-head-meta-left">' +
                  '<span class="status-txt status-' + esc(g.status.key) + '">' + esc(g.status.text) + '</span>' +
                  (dr ? '<span>' + esc(dr) + '</span>' : '') +
                '</span>' +
                '<span class="dock-card-quota">' + esc(quotaPlainText(d)) + '</span>' +
              '</div>' +
            '</div>' +
            '<div class="sheet-body">' +
              renderModesPlain(d) +
              (info.length
                ? info.map(function (p) { return '<div class="dock-d-item"><div class="dock-d-k">' + esc(p[0]) + '</div><div class="dock-d-v">' + esc(p[1]) + '</div></div>'; }).join('')
                : '<div class="dock-d-item"><div class="dock-d-v" style="color:var(--ink-2)">完整規定請詳閱官方簡章。</div></div>') +
            '</div>' +
            '<div class="sheet-foot">' +
              '<div class="dock-foot-links">' +
                (url ? '<a class="link-plain" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">簡章下載</a>' : '') +
                E.backupLink(d, 'link-plain') +
                '<button type="button" class="link-copy" data-copy="' + esc(d.key) + '">複製摘要</button>' +
                '<a class="link-consult-subtle" href="' + esc(E.CONSULT_URL) + '" target="_blank" rel="noopener noreferrer">預約諮詢 ›</a>' +
              '</div>' +
              '<div class="m-acts">' + cmpBtn(d, false) + favBtn(d) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
    }
    function closeSheet() { ui.sheetKey = null; renderSheet(); }

    // ---------- 並排比較（最多 4 系） ----------
    function cmpRows(ds, onlyDiff) {
      var labels = [];
      var fixed = ['報名期間', '年級', '名額'];
      ds.forEach(function (d) { E.detail(d).forEach(function (p) { if (labels.indexOf(p[0]) < 0 && fixed.indexOf(p[0]) < 0) labels.push(p[0]); }); });
      var rows = [
        ['報名期間', function (d) { return d.g.fallback ? '前一年資料（' + d.g.year + ' 學年度）' : E.fmt(d.g.start) + ' – ' + E.fmt(d.g.end) + '\n' + d.g.status.text; }],
        ['年級', function (d) { return d.grade || '–'; }],
        ['名額', function (d) { return E.quotaParts(d).map(function (p) { return p.identity + ' ' + p.quota + (p.tba ? '' : ' 名'); }).join('\n') || '–'; }]
      ].concat(labels.map(function (l) {
        return [l, function (d) { var p = E.detail(d).filter(function (x) { return x[0] === l; })[0]; return p ? p[1] : '–'; }];
      }));
      return rows.map(function (r) {
        var vals = ds.map(r[1]);
        var diff = ds.length > 1 && vals.some(function (v) { return v !== vals[0]; });
        if (onlyDiff && !diff) return '';
        return '<tr' + (diff ? ' class="is-diff"' : '') + '><th scope="row">' + esc(r[0]) + '</th>' + vals.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>';
      }).join('');
    }

    function renderTray() {
      var ds = ui.pickOrder.map(function (k) { return ui.pick[k]; }).filter(Boolean), n = ds.length;
      el('tb-tray').innerHTML = n ? '<div class="f-tray" role="region" aria-label="比較清單"><span>已選 <b>' + n + '</b> / ' + MAX_CMP + '</span><span class="f-tray-names">' +
        esc(ds.map(function (d) { return d.g.school + ' ' + d.dept; }).join('、')) + '</span>' +
        '<button type="button" id="tb-cmpOpen"' + (n < 2 ? ' disabled title="至少選 2 個系組"' : '') + '>並排比較</button>' +
        '<button type="button" id="tb-cmpClear">清空</button></div>' : '';
      if (!ui.cmpOpen || n < 2) { el('tb-cmp').innerHTML = ''; ui.cmpOpen = ui.cmpOpen && n >= 2; return; }
      el('tb-cmp').innerHTML = '<div class="f-cmp" role="dialog" aria-modal="true" aria-labelledby="tb-cmpTitle"><div class="f-cmp-box">' +
        '<div class="f-cmp-head"><div><h2 id="tb-cmpTitle">並排比較</h2><p>不同的地方以底色標出。</p></div><div class="f-cmp-acts"><button type="button" class="f-cmp-only" id="tb-cmpOnly" aria-pressed="' + !!ui.cmpOnly + '">只看不同</button>' + (STAFF ? '<button type="button" class="f-cmp-pdf" id="tb-cmpPdf">另存 PDF</button>' : '') + '<button type="button" class="f-cmp-close" id="tb-cmpClose">關閉</button></div></div>' +
        '<div class="f-cmp-scroll"><table class="f-cmp-n' + n + (ui.cmpOnly ? ' is-diffonly' : '') + '"><colgroup><col class="f-cmp-lab">' + ds.map(function () { return '<col>'; }).join('') + '</colgroup>' +
        '<thead><tr><th class="f-cmp-corner"></th>' + ds.map(function (d) {
          return '<th scope="col"><div class="f-cmp-th"><span class="f-cmp-dept">' + esc(d.dept) + '</span>' +
            '<small>' + esc([d.g.region, d.g.school + (d.g.joint ? ' · ' + d.g.joint : '')].filter(Boolean).join(' · ')) + '</small></div>' +
            '<button type="button" class="f-cmp-rm" data-uncmp="' + esc(d.key) + '" aria-label="從比較移除 ' + esc(d.g.school + ' ' + d.dept) + '">✕</button></th>';
        }).join('') + '</tr></thead><tbody>' + cmpRows(ds) + '</tbody></table></div>' +
        '<div class="f-cmp-foot"><span class="f-cmp-legend"><span></span>各系組不同的項目</span><span class="f-cmp-count">共 ' + n + ' 個系組</span></div></div></div>';
    }

    function setPick(key, on) {
      if (on) {
        if (ui.pick[key] || ui.pickOrder.length >= MAX_CMP) return;
        var d = findDept(key);
        if (!d) return;
        ui.pick[key] = d;
        ui.pickOrder.push(key);
      } else {
        delete ui.pick[key];
        ui.pickOrder = ui.pickOrder.filter(function (k) { return k !== key; });
      }
    }

    // D429:細節(考試說明、備註、日期)點開時才向 Worker 要;載完再畫
    function withDetails(ds, fn) {
      if (E.hasDetails(ds)) return fn();
      // D440:超過 0.2 秒還沒載完就顯示「載入中」,載完收掉(網路快時不閃一下)
      var tip = null, timer = setTimeout(function () {
        var old = app.querySelector('.b-toast');
        if (old) old.remove();
        tip = document.createElement('div');
        tip.className = 'b-toast is-loading';
        tip.setAttribute('role', 'status');
        tip.textContent = '載入中…';
        app.appendChild(tip);
      }, 200);
      var done = function () { clearTimeout(timer); if (tip) tip.remove(); };
      return E.loadDetails(ds).then(function () { done(); fn(); }, function (e) { done(); toast(/429/.test(e && e.message) ? '查詢太頻繁，請過幾分鐘再試' : '資料載入失敗，請稍後再試'); });
    }
    function openDeptCard(key) {
      var d = findDept(key);
      if (!d) return;
      if (!E.hasDetails([d])) return withDetails([d], function () { openDeptCard(key); });
      ui.pinnedMap[key] = d;
      if (isMobileSheet()) {
        ui.sheetKey = key;
        renderSheet();
        var c1 = el('tb-sheetClose');
        if (c1) c1.focus();
        return;
      }
      var idx = ui.pinned.indexOf(key);
      if (idx >= 0) {
        delete ui.locked[key];
        ui.pinned.splice(idx, 1);
      } else if (ui.pinned.length < MAX_SLOTS) {
        if (ui.pinned.length === 1 && ui.locked[ui.pinned[0]]) {
          ui.pinned.push(key);
        } else {
          ui.pinned.unshift(key);
        }
        ui.dockVisible = true;
      } else {
        var lock0 = !!ui.locked[ui.pinned[0]];
        var lock1 = !!ui.locked[ui.pinned[1]];
        if (lock0 && lock1) {
          toast('兩欄皆已釘選鎖定，請先解除其中一欄');
          return;
        } else if (lock0 && !lock1) {
          ui.pinned[1] = key;
        } else if (!lock0 && lock1) {
          ui.pinned[0] = key;
        } else {
          ui.pinned = [key, ui.pinned[0]];
        }
        ui.dockVisible = true;
      }
      refresh(true);
    }

    // ---------- 列表與分頁 ----------
    // 只看收藏時:其他管道的收藏、找不到的收藏(系名改了或停招)提示在清單上方(使用者 2026-12-09)
    function favNoteHtml() {
      var info = st.favOnly ? E.favElsewhere() : { others: [], missing: null }, html = '';
      if (info.others.length) {
        html += '<p>另有收藏在其他管道：' + info.others.map(function (o) {
          return '<button type="button" class="b-favnote-btn" data-favch="' + esc(o.channel) + '">' + esc(CH_LABEL[o.channel] || o.channel) + ' ' + o.n + ' 筆</button>';
        }).join('') + '</p>';
      }
      if (info.missing && info.missing.length) {
        html += '<p>有 ' + info.missing.length + ' 筆收藏的系組已更名或停招，現在找不到。<button type="button" class="b-favnote-btn" id="tb-favClean">清除這些收藏</button></p>';
      }
      return '<div id="tb-favNote" class="b-favnote"' + (html ? '' : ' hidden') + '>' + html + '</div>';
    }
    function syncFavNote() {
      el('tb-favN').textContent = E.favCount();
      var n = el('tb-favNote');
      if (n) n.outerHTML = favNoteHtml();
    }

    function renderList(res) {
      var list = el('tb-list'), isDept = st.view === 'dept';
      var total = isDept ? res.depts.length : res.groups.length;
      var size = isDept ? DEPTS_PER_PAGE : SCHOOLS_PER_PAGE;
      var pages = Math.max(1, Math.ceil(total / size));
      if (ui.page > pages) ui.page = pages;
      if (!res.depts.length) {
        list.innerHTML = favNoteHtml() + '<div class="b-empty"><h3>沒有符合的系組</h3><p>' + (STAFF ? '數字是 0 的選項不會有結果。' : '') + '試著取消一個條件或換個關鍵字。</p><a href="' + esc(E.CONSULT_URL) + '" target="_blank" rel="noopener noreferrer">找不到想報考的校系？由顧問為您查詢</a></div>';
        el('tb-pager').innerHTML = '';
        return;
      }
      var from = (ui.page - 1) * size;
      list.innerHTML = favNoteHtml() + (isDept
        ? deptTableHtml(res.depts.slice(from, from + size))
        : '<div class="matrix-wrap">' + res.groups.slice(from, from + size).map(schoolCardHtml).join('') + '</div>');

      var p = ui.page, start = Math.max(1, Math.min(p - 2, pages - 4)), end = Math.min(pages, start + 4), html = '';
      if (pages > 1) {
        var btn = function (n) { return '<button type="button" data-page="' + n + '"' + (n === p ? ' aria-current="page"' : '') + '>' + n + '</button>'; };
        html += '<button type="button" data-page="' + (p - 1) + '"' + (p === 1 ? ' disabled' : '') + '>上一頁</button>';
        if (start > 1) html += btn(1) + (start > 2 ? '…' : '');
        for (var i = start; i <= end; i++) html += btn(i);
        if (end < pages) html += (end < pages - 1 ? '…' : '') + btn(pages);
        html += '<button type="button" data-page="' + (p + 1) + '"' + (p === pages ? ' disabled' : '') + '>下一頁</button>';
      }
      el('tb-pager').innerHTML = html;
    }

    // 搜尋詞是考科簡稱時,提示也搜尋了哪些完整名稱;是學校簡稱時,提示只看哪一所(D440)
    function renderQHint() {
      var box = el('tb-qhint');
      var parts = E.schoolHints().map(function (h) { return '<b>' + esc(h.term) + '</b> 只看 ' + h.schools.map(esc).join('、'); })
        .concat(E.aliasHints().map(function (h) { return '<b>' + esc(h.term) + '</b> 也搜尋 ' + h.full.map(esc).join('、'); }));
      box.hidden = !parts.length;
      box.innerHTML = parts.join('；');
    }
    function refresh(keepPage) {
      E.touch();
      if (!keepPage) ui.page = 1;
      renderQHint();
      var res = renderRibbon();
      renderApplied();
      renderBar(res);
      renderSaves();
      renderList(res);
      renderDock();
      renderSheet();
      renderTray();
      syncFacets();
      E.syncHash();
    }
    function full() { renderChannels(); renderFacets(); refresh(); }
    // 切換管道:先把管道標成選取、清單變淡,讓畫面立刻有反應,下一個畫格再載入與重畫(資料還在下載時也看得出正在切換)
    function switchChannel(ch) {
      var seq = ui.chSeq = (ui.chSeq || 0) + 1;
      ui.wantCh = ch;
      app.querySelectorAll('[data-ch]').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.ch === ch); });
      el('tb-list').classList.add('is-loading');
      // 等畫面先畫出選取狀態再做重的工作;分頁在背景時 requestAnimationFrame 會停,最多等 50ms
      var started = false, go = function () { if (!started) { started = true; setTimeout(run, 0); } };
      requestAnimationFrame(go);
      setTimeout(go, 50);
      function run() {
        if (seq !== ui.chSeq) return;
        E.setChannel(ch).then(function () {
          if (seq !== ui.chSeq) return;
          ui.wantCh = null;
          el('tb-list').classList.remove('is-loading');
          full();
          track('channel');
        }).catch(function (err) {
          console.error(err);
          if (seq !== ui.chSeq) return;
          ui.wantCh = null;
          renderChannels();
          el('tb-list').classList.remove('is-loading');
          el('tb-list').innerHTML = '<div class="b-empty"><h3>資料載入失敗</h3><p>請稍後再點一次管道，或重新整理頁面。</p></div>';
        });
      }
    }
    function prefetchFrom(e) {
      var b = e.target.closest && e.target.closest('[data-ch]');
      if (b && b.dataset.ch !== st.channel) E.prefetch(b.dataset.ch);
    }
    function later() { clearTimeout(ui.timer); ui.timer = setTimeout(refresh, 220); }
    function numRule(key) { return E.fieldRule(key) || E.addRule(key); }

    function syncDropdowns() {
      app.querySelectorAll('[data-fold]').forEach(function (b) {
        var on = b.dataset.fold === ui.openFacet;
        b.setAttribute('aria-expanded', on);
        b.nextElementSibling.hidden = !on;
      });
    }

    // ---------- 事件委派 ----------
    app.addEventListener('click', function (e) {
      if (e.target.classList && e.target.classList.contains('sheet-backdrop')) return closeSheet();
      if (ui.calEvents && e.target.classList && e.target.classList.contains('f-cal')) return closeCal();
      if (ui.cmpOpen && e.target.classList && e.target.classList.contains('f-cmp')) { ui.cmpOpen = false; return renderTray(); }

      // 點擊連結本身時不觸發卡片/表格列展開
      var link = e.target.closest && e.target.closest('a');
      if (link) {
        if (link.classList.contains('b-consult')) track('consult');
        else if (link.classList.contains('m-school-link')) track('school_profile', { label: link.textContent.trim() });
        else if (link.classList.contains('f-cal-g')) track('calendar', { type: 'google' });
        else if (/簡章|招生頁面/.test(link.textContent)) track(/招生頁面/.test(link.textContent) ? 'school_page' : 'brochure', { label: (link.getAttribute('aria-label') || link.textContent).replace(/^下載 |(（|\().*$/g, '').trim() });
        return;
      }

      var t = e.target.closest('button, [data-colsort], [data-open], [data-xlrow]');
      if (!t) return;
      var d = t.dataset, facet = t.closest('[data-facet]'), key = facet ? facet.dataset.facet : '';

      if (d.ch || d.favch) {
        var ch = d.ch || d.favch;
        if (ch !== (ui.wantCh || st.channel)) {
          ui.xlOpen = {}; ui.showAll = {}; ui.openFacet = null;
          ui.pinned = []; ui.pinnedMap = {}; ui.locked = {}; ui.sheetKey = null;
          switchChannel(ch);
        }
        return;
      }
      if (d.fold) { ui.openFacet = ui.openFacet === d.fold ? null : d.fold; return syncDropdowns(); }
      if (d.sub) {
        ui.subOpen = ui.subOpen === d.sub ? null : d.sub;
        facet.querySelectorAll('[data-sub]').forEach(function (b) { b.setAttribute('aria-expanded', b.dataset.sub === ui.subOpen); });
        facet.querySelectorAll('[data-subbody]').forEach(function (b) { b.hidden = b.dataset.subbody !== ui.subOpen; });
        return;
      }
      if (d.setop) {
        var rule0 = E.fieldRule(key);
        rule0.op = d.setop;
        if (d.setop === 'between') renderFacets();
        return refresh();
      }
      if (d.preset) {
        var r = numRule(key);
        if (r.v.a !== undefined && String(r.v.a) === d.preset && r.op !== 'between') E.removeRule(r.id);
        else { r.v = { a: Number(d.preset) }; if (r.op === 'between') r.op = E.FIELDS[key].ops[0][0]; }
        renderFacets();
        return refresh();
      }
      if (d.logic) { st.logic = d.logic; renderFacets(); return refresh(); }
      if (d.status !== undefined) {
        var sr = E.fieldRule('status');
        if (!d.status) { if (sr) E.removeRule(sr.id); }
        else if (sr && sr.op === 'any' && sr.v.length === 1 && sr.v[0] === d.status) E.removeRule(sr.id);
        else if (sr) { sr.op = 'any'; sr.v = [d.status]; }
        else E.addRule('status', 'any', [d.status]);
        return refresh();
      }
      if (d.rm !== undefined) {
        var c = el('tb-applied')._chips[+d.rm];
        if (c.k === 'q') { st.q = ''; el('tb-q').value = ''; }
        if (c.k === 'rule') E.removeRule(c.id);
        if (c.k === 'fav') st.favOnly = false;
        renderFacets();
        return refresh();
      }
      if (d.view) { st.view = d.view; return refresh(); }
      if (d.colsort) {
        if (d.colsort === 'quota') st.sort = st.sort === 'quota' ? 'quota-asc' : 'quota';
        else if (d.colsort === 'deadline') st.sort = st.sort === 'deadline' ? 'deadline-desc' : 'deadline';
        return refresh();
      }
      if (d.page) {
        ui.page = +d.page;
        refresh(true);
        var sb = el('tb-list');
        if (sb) sb.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (d.cmpbtn) {
        if (!ui.pick[d.cmpbtn] && ui.pickOrder.length >= MAX_CMP) return toast('最多比較 ' + MAX_CMP + ' 個系組');
        setPick(d.cmpbtn, !ui.pick[d.cmpbtn]);
        return refresh(true);
      }
      if (d.fav) {
        var favOn = E.toggleFav(d.fav.split(','));
        if (favOn === null) return toast('最多收藏 ' + E.favMax() + ' 筆，請先取消不需要的收藏');
        track('favorite', { action: favOn ? 'add' : 'remove', label: (t.getAttribute('aria-label') || '').replace(/^(取消)?收藏 /, '') });
        return refresh(true);
      }
      if (d.copy) {
        var targetDept = findDept(d.copy);
        if (targetDept) {
          E.copy(buildSummaryText(targetDept)).then(function (ok) {
            toast(ok ? '已複製考科摘要，可直接貼上分享' : '瀏覽器不允許自動複製');
          });
        }
        return;
      }
      if (d.lock) {
        ui.locked[d.lock] = !ui.locked[d.lock];
        return renderDock();
      }
      if (d.unpin) {
        delete ui.locked[d.unpin];
        ui.pinned = ui.pinned.filter(function (k) { return k !== d.unpin; });
        return refresh(true);
      }
      if (d.dock !== undefined) {
        ui.dockVisible = d.dock === '1';
        return renderDock();
      }
      if (t.id === 'tb-dockClear') {
        ui.pinned = []; ui.locked = {};
        return refresh(true);
      }
      if (t.id === 'tb-sheetClose') return closeSheet();
      if (d.all) { ui.showAll[d.all] = !ui.showAll[d.all]; return refresh(true); }
      if (d.unpick) {
        E.toggleValue('school', d.unpick);
        var cb = facet && facet.querySelector('[data-val="' + d.unpick.replace(/"/g, '\\"') + '"]');
        if (cb) cb.checked = false;
        return refresh();
      }
      if (t.id === 'tb-shareBtn') {
        var fs = el('tb-favShare'), op = !fs.classList.contains('is-open');
        fs.classList.toggle('is-open', op); t.setAttribute('aria-expanded', op);
        return;
      }
      if (d.share) {
        el('tb-favShare').classList.remove('is-open'); el('tb-shareBtn').setAttribute('aria-expanded', 'false');
        if (!E.favTotal()) return toast('先按系組旁的 ☆ 收藏，再分享');
        if (d.share === 'ics') return saveCalendar();
        track('share', { type: d.share });
        var done = E.shareFav(d.share);
        if (done && done.then && d.share === 'copy') done.then(function (ok) { toast(ok ? '已複製收藏連結' : '瀏覽器不允許複製'); });
        return;
      }
      if (t.id === 'tb-calClose') return closeCal();
      if (t.id === 'tb-calIcs') { track('calendar', { type: 'ics' }); return downloadIcs(); }
      if (t.id === 'tb-cmpOpen') {
        track('compare', { count: ui.pickOrder.length });
        return withDetails(ui.pickOrder.map(function (k) { return ui.pick[k]; }).filter(Boolean), function () { ui.cmpOpen = true; renderTray(); var c0 = el('tb-cmpClose'); if (c0) c0.focus(); });
      }
      if (t.id === 'tb-cmpClose') { ui.cmpOpen = false; return renderTray(); }
      if (t.id === 'tb-cmpPdf') { var pds = ui.pickOrder.map(function (k) { return ui.pick[k]; }).filter(Boolean); E.comparePdf(pds, cmpRows(pds, ui.cmpOnly)); return; }
      if (t.id === 'tb-cmpOnly') { ui.cmpOnly = !ui.cmpOnly; t.setAttribute('aria-pressed', ui.cmpOnly); var tb0 = el('tb-cmp').querySelector('table'); if (tb0) tb0.classList.toggle('is-diffonly', ui.cmpOnly); return; }
      if (t.id === 'tb-cmpClear') { ui.pick = {}; ui.pickOrder = []; ui.cmpOpen = false; return refresh(true); }
      if (d.uncmp) { setPick(d.uncmp, false); return refresh(true); }
      if (t.id === 'tb-openSide2') { el('tb-side').classList.add('is-open'); return; }
      if (t.id === 'tb-closeSide') { el('tb-side').classList.remove('is-open'); return; }
      if (t.id === 'tb-favClean') { E.clearMissingFav(); return refresh(true); }
      if (t.id === 'tb-favOnly') { st.favOnly = !st.favOnly; return refresh(); }
      if (t.id === 'tb-clear' || t.id === 'tb-sideClear') { E.clearAll(); el('tb-q').value = ''; renderFacets(); return refresh(); }
      if (d.open) return openDeptCard(d.open);
      if (d.xlrow) {
        var xk = d.xlrow, xd = findDept(xk);
        ui.xlOpen[xk] = !ui.xlOpen[xk];
        return ui.xlOpen[xk] && xd ? withDetails([xd], function () { refresh(true); }) : refresh(true);
      }
    });

    app.addEventListener('change', function (e) {
      var t = e.target, facet = t.closest('[data-facet]');
      if (t.dataset.val !== undefined) {
        E.toggleValue(t.dataset.field || facet.dataset.facet, t.dataset.val);
        return refresh();
      }
      if (t.id === 'tb-sort') { st.sort = t.value; return refresh(); }
    });

    app.addEventListener('input', function (e) {
      var t = e.target;
      if (t.id === 'tb-q') { st.q = t.value; trackSearch(); return later(); }
      if (t.dataset.optq !== undefined) { filterOpts(t); return; }
      if (t.dataset.text) {
        var tr = t.value.trim() ? E.fieldRule(t.dataset.text) || E.addRule(t.dataset.text) : E.fieldRule(t.dataset.text);
        if (tr) { tr.v = t.value; if (!t.value.trim()) E.removeRule(tr.id); }
        return later();
      }
      if (t.dataset.num) {
        var nr = numRule(t.dataset.key);
        nr.v[t.dataset.num] = t.value;
        if (!E.hasValue(nr)) E.removeRule(nr.id);
        return later();
      }
      if (t.dataset.date) {
        var dr = E.fieldRule(t.dataset.key) || E.addRule(t.dataset.key);
        dr.v[t.dataset.date] = t.value;
        if (!E.hasValue(dr)) E.removeRule(dr.id);
        return later();
      }
    });

    // 鍵盤支援（Enter/Space 展開卡片與表格列、Esc 關閉彈窗與下拉）
    app.addEventListener('keydown', function (e) {
      var target = e.target.closest && e.target.closest('[data-open], [data-xlrow]');
      if (target && target === e.target && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        target.click();
      }
    });
    document.addEventListener('click', function (e) {
      var fs = el('tb-favShare');
      if (fs && fs.classList.contains('is-open') && !(e.target.closest && e.target.closest('#tb-favShare, #tb-shareBtn'))) { fs.classList.remove('is-open'); el('tb-shareBtn').setAttribute('aria-expanded', 'false'); }
      // 點到剛被重畫移除的元素(例如已選學校的 ×)不算點在外面;手機篩選面板內也不收起
      if (ui.openFacet && e.target.isConnected && !(e.target.closest && e.target.closest('.b-facet, .j-filters.is-open'))) {
        ui.openFacet = null;
        syncDropdowns();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (ui.sheetKey) return closeSheet();
      if (ui.calEvents) return closeCal();
      if (ui.cmpOpen) { ui.cmpOpen = false; return renderTray(); }
      if (ui.openFacet) {
        var k = ui.openFacet;
        ui.openFacet = null;
        syncDropdowns();
        var h = app.querySelector('[data-fold="' + k + '"]');
        if (h) h.focus();
      }
    });
    window.addEventListener('resize', function () {
      clearTimeout(ui.resizeTimer);
      ui.resizeTimer = setTimeout(function () {
        renderDock();
        renderSheet();
      }, 150);
    });

    app.addEventListener('pointerover', prefetchFrom);
    app.addEventListener('touchstart', prefetchFrom, { passive: true });
    app.addEventListener('focusin', prefetchFrom);

    E.onFiles(function () { clearTimeout(ui.favTimer); ui.favTimer = setTimeout(syncFavNote, 100); });

    E.init(window.TB_SITE_BASE).then(function () {
      el('tb-q').value = st.q;
      full();
      E.prefetchAll();
    }).catch(function (err) {
      console.error(err);
      el('tb-list').innerHTML = '<div class="b-empty"><h3>資料載入失敗</h3><p>請確認資料來源或本機伺服器已啟動，再重新整理頁面。</p></div>';
    });
  })();
})();
