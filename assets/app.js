/* ===== X 长文精选 · 前端逻辑（纯静态，按需加载 data/index.json 与 data/articles/<id>.json） ===== */
/* ===== X Long-Form Picks · Frontend logic (static, lazy-loads data/index.json & data/articles/<id>.json) ===== */
(function () {
  'use strict';

  var META = {};
  var BT = String.fromCharCode(96);

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }

  var ARTICLES = [];
  var BY_ID = {};
  var CATS = [];
  var CAT_INDEX = {};
  var YEARS = [];
  var SITE_TITLE = 'X 长文精选';
  var DATA_READY = false;

  // 正文内存缓存与并发请求去重 / In-memory article body cache and in-flight request deduplication
  var BODY_CACHE = {};
  var BODY_PENDING = {};
  var articleReqSeq = 0;

  function cleanSiteTitle(raw) {
    var s = String(raw || '').replace(/\s*[｜|]\s*最近五年\s*$/, '').trim();
    return s || 'X 长文精选';
  }

  function initData(data) {
    data = data || { meta: {}, categories: [], articles: [] };
    META = data.meta || {};
    SITE_TITLE = cleanSiteTitle(META.title);
    BY_ID = {};
    CATS = [];
    CAT_INDEX = {};
    YEARS = [];

    ARTICLES = (data.articles || []).map(function (a, i) {
      var m = a.metrics || {};
      var dateStr = String(a.published_at || '');
      var dm = dateStr.match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
      var idStr = String(a.id);
      if (a.content_zh || a.content_original) {
        BODY_CACHE[idStr] = {
          id: a.id,
          content_zh: a.content_zh || '',
          content_original: a.content_original || '',
          full_text_available: a.full_text_available !== false
        };
      }
      var chars = typeof a.chars_zh === 'number' ? a.chars_zh : (a.content_zh || '').replace(/\s/g, '').length;
      var hasOrig = typeof a.has_original === 'boolean' ? a.has_original : !!(a.content_original && String(a.content_original).trim());
      var mins = typeof a.reading_minutes === 'number' ? a.reading_minutes : readingMinutes(a.content_zh || '');
      return Object.assign({}, a, {
        _i: i,
        _year: dm ? dm[1] : '未知',
        _date: dm ? dm[1] + '-' + dm[2] + '-' + dm[3] : dateStr,
        _time: dm && dm[4] ? dm[4] + ':' + dm[5] : '',
        _ts: dm ? (Date.parse(dm[1] + '-' + dm[2] + '-' + dm[3] + 'T' + (dm[4] || '00') + ':' + (dm[5] || '00') + ':00+08:00') || 0) : 0,
        _likes: num(m.like_count),
        _engagement: num(m.like_count) + num(m.repost_count) + num(m.reply_count) + num(m.quote_count) + num(m.bookmark_count),
        _chars: chars,
        _minutes: mins,
        _translated: hasOrig && !!a.lang && a.lang !== 'zh',
        _search: [a.title, a.author_name, a.author_handle ? '@' + a.author_handle : '', a.category, a.summary_zh, a.title_en, a.summary_en, a.content_zh, a.content_original]
          .map(function (s) { return s || ''; }).join('\n').toLowerCase()
      });
    });
    ARTICLES.forEach(function (a) { BY_ID[String(a.id)] = a; });

    (data.categories || []).forEach(function (c) { var n = typeof c === 'string' ? c : c && c.name; if (n && CATS.indexOf(n) < 0) CATS.push(n); });
    ARTICLES.forEach(function (a) { if (a.category && CATS.indexOf(a.category) < 0) CATS.push(a.category); });
    CATS.forEach(function (c, i) { CAT_INDEX[c] = (i % 8) + 1; });

    ARTICLES.forEach(function (a) { if (YEARS.indexOf(a._year) < 0) YEARS.push(a._year); });
    YEARS.sort(function (a, b) { return b.localeCompare(a); });
    DATA_READY = true;
  }

  function loadArticleBody(id) {
    var key = String(id);
    if (BODY_CACHE[key]) return Promise.resolve(BODY_CACHE[key]);
    if (BODY_PENDING[key]) return BODY_PENDING[key];
    var p = fetch('data/articles/' + encodeURIComponent(key) + '.json')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (body) {
        var normBody = {
          id: body && body.id != null ? body.id : id,
          content_zh: (body && body.content_zh) || '',
          content_original: (body && body.content_original) || '',
          full_text_available: body ? body.full_text_available !== false : true
        };
        BODY_CACHE[key] = normBody;
        delete BODY_PENDING[key];
        return normBody;
      }, function (err) {
        delete BODY_PENDING[key];
        throw err;
      });
    BODY_PENDING[key] = p;
    return p;
  }

  function prefetchArticleBody(id) {
    if (!id) return;
    var key = String(id);
    if (BODY_CACHE[key] || BODY_PENDING[key]) return;
    loadArticleBody(key).catch(function () {});
  }

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var main = $('#main');
  var state = { view: 'list', cat: '', year: '', q: '', sort: 'date_desc', id: '', showOrig: false };
  var listScroll = 0;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtNum(v) {
    if (v == null || typeof v !== 'number') return '—';
    if (UI_LANG === 'en') {
      if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
      if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
      return String(v);
    }
    if (v >= 100000000) return (v / 100000000).toFixed(1).replace(/\.0$/, '') + ' 亿';
    if (v >= 10000) return (v / 10000).toFixed(1).replace(/\.0$/, '') + ' 万';
    return String(v);
  }
  function catClass(c) { return 'c' + (CAT_INDEX[c] || 0); }
  function langName(l) {
    if (UI_LANG === 'en') return { en: 'English', ja: 'Japanese', ko: 'Korean', fr: 'French', de: 'German', es: 'Spanish', ru: 'Russian', zh: 'Chinese' }[l] || (l || 'another language');
    return { en: '英文', ja: '日文', ko: '韩文', fr: '法文', de: '德文', es: '西班牙文', ru: '俄文', zh: '中文' }[l] || (l ? l : '外文');
  }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ---------- UI 语言（中 / EN） ---------- */
  var UI_LANG = store('xlf-ui-lang') === 'en' ? 'en' : 'zh';
  var CAT_EN = {
    'AI 模型与产品': 'AI Models & Products',
    'AI 工具、Agent 与工作流': 'AI Tools, Agents & Workflows',
    'AI 视频与内容创作': 'AI Video & Content Creation',
    '竖屏短剧与漫剧': 'Vertical Short Drama & Manju',
    '写作与公众号': 'Writing & Newsletters',
    'Vibe Coding 与视觉设计': 'Vibe Coding & Visual Design',
    '独立开发与一人公司': 'Indie Dev & One-Person Companies',
    '行业动态与观点': 'Industry News & Views'
  };
  var STR = {
    zh: {
      siteTitle: null, allArticles: '全部文章', categories: '分类', year: '年份', all: '全部',
      searchPh: '搜索标题、作者、分类、总结…', searchAria: '搜索文章', clearSearch: '清除搜索',
      menuAria: '打开分类菜单', homeAria: '回到首页', searchBtnAria: '搜索', sidebarAria: '分类导航',
      toTopAria: '回到顶部', themeToDark: '切换深色模式', themeToLight: '切换浅色模式', themeTitle: '切换浅色 / 深色',
      langBtn: 'EN', langAria: '切换为英文界面',
      readFull: '阅读全文 →', likes: '点赞', reposts: '转发', replies: '回复', quotes: '引用', bookmarks: '收藏', views: '浏览',
      translatedFrom: function (l) { return '译自' + l; },
      snippetFull: '全文命中：', snippetOrig: '原文命中：',
      sortAria: '排序', viewAria: '视图', gridView: '卡片视图', listView: '列表视图',
      yearFilterAria: '按年份筛选', unknownYear: '未知',
      searchTitle: function (q) { return '搜索「' + q + '」'; },
      containing: function (q) { return '含「' + q + '」'; },
      yearSuffix: function (y) { return y + ' 年'; },
      total: function (n) { return '共 <b>' + n + '</b> 篇'; },
      clearFilters: '清除筛选',
      emptyTitle: '没有找到符合条件的文章', emptyDesc: '换个关键词，或者清除分类、年份筛选试试。', viewAll: '查看全部文章',
      sideNote: function (year, q) { return '篇数为当前' + (year ? '年份' : '') + (year && q ? '与' : '') + (q ? '搜索' : '') + '筛选后的数量'; },
      footCounts: function (n, c, tr) { return '共 ' + n + ' 篇 · ' + c + ' 个分类' + (tr ? ' · ' + tr + ' 篇为外文译文' : ''); },
      heroDesc: function (n, c, tr) { return '共 ' + n + ' 篇长文，分为 ' + c + ' 类。每篇附中文总结与全文' + (tr ? '，' + tr + ' 篇外文文章附中文译文和原文' : '') + '。'; },
      notFoundTitle: '没有找到这篇文章', notFoundDesc: '链接可能有误，或这篇文章不在当前数据中。', backToList: '返回列表',
      notFoundDoc: '未找到文章',
      back: '← 返回', backList: '列表',
      pos: function (i, n) { return '第 ' + i + ' / ' + n + ' 篇'; },
      chars: function (n) { return '约 ' + n + ' 字'; },
      charsPlain: function (n) { return n + ' 字'; },
      minRead: function (n) { return '阅读约 ' + n + ' 分钟'; },
      viewOnX: ' 在 X 查看原文', copyLink: '复制本页链接', copied: '已复制',
      summaryLabel: '中文总结', fullText: '全文', zhTranslation: '中文译文',
      origLabel: function (l) { return l + '原文'; },
      segAria: '切换译文与原文',
      noteOrig: function (l) { return '以下为' + l + '原文。'; },
      noteTrans: function (l) { return '本文译自' + l + '，可切换查看原文。'; },
      noteIncomplete: '注：数据中标记此篇未取得完整正文。',
      toc: function (n) { return '本文目录（' + n + ' 节）'; },
      pagerAria: '上一篇 / 下一篇', prev: '← 上一篇', next: '下一篇 →',
      readerEnd: '原文发布于 X · ',
      random: '随机一篇', randomAria: '随机阅读一篇文章',
      loadingIndex: '正在加载文章索引…', loadingBody: '正在加载正文…',
      loadFailedTitle: '数据加载失败', loadFailedDesc: '无法读取文章索引，请检查网络后重试。',
      fileProtocolHint: '当前通过 file:// 直接打开，浏览器限制了 JSON 读取。请通过线上网址访问，或在目录运行 python3 -m http.server 后打开。',
      loadBodyFailed: '正文加载失败，请稍后重试。', retry: '重新加载'
    },
    en: {
      siteTitle: 'X Long-Form Picks', allArticles: 'All articles', categories: 'Categories', year: 'Year', all: 'All',
      searchPh: 'Search titles, authors, categories, summaries…', searchAria: 'Search articles', clearSearch: 'Clear search',
      menuAria: 'Open category menu', homeAria: 'Back to home', searchBtnAria: 'Search', sidebarAria: 'Category navigation',
      toTopAria: 'Back to top', themeToDark: 'Switch to dark mode', themeToLight: 'Switch to light mode', themeTitle: 'Toggle light / dark',
      langBtn: '中', langAria: '切换为中文界面',
      readFull: 'Read full text →', likes: 'Likes', reposts: 'Reposts', replies: 'Replies', quotes: 'Quotes', bookmarks: 'Bookmarks', views: 'Views',
      translatedFrom: function (l) { return 'Translated from ' + l; },
      snippetFull: 'Match in full text: ', snippetOrig: 'Match in original: ',
      sortAria: 'Sort', viewAria: 'View', gridView: 'Card view', listView: 'List view',
      yearFilterAria: 'Filter by year', unknownYear: 'Unknown',
      searchTitle: function (q) { return 'Search “' + q + '”'; },
      containing: function (q) { return 'containing “' + q + '”'; },
      yearSuffix: function (y) { return y; },
      total: function (n) { return '<b>' + n + '</b> ' + (n === 1 ? 'article' : 'articles'); },
      clearFilters: 'Clear filters',
      emptyTitle: 'No articles match', emptyDesc: 'Try different keywords, or clear the category and year filters.', viewAll: 'View all articles',
      sideNote: function (year, q) { return 'Counts reflect the current ' + (year && q ? 'year and search filters' : year ? 'year filter' : 'search'); },
      footCounts: function (n, c, tr) { return n + ' articles · ' + c + ' categories' + (tr ? ' · ' + tr + ' translated' : ''); },
      heroDesc: function (n, c, tr) { return n + ' long-form posts in ' + c + ' categories, each with a summary and full text' + (tr ? '; ' + tr + ' translated pieces include both the Chinese translation and the original' : '') + '.'; },
      notFoundTitle: 'Article not found', notFoundDesc: 'The link may be wrong, or this article is not in the current data.', backToList: 'Back to list',
      notFoundDoc: 'Not found',
      back: '← Back', backList: 'to list',
      pos: function (i, n) { return 'Article ' + i + ' of ' + n; },
      chars: function (n) { return '≈ ' + n + ' chars'; },
      charsPlain: function (n) { return n + ' chars'; },
      minRead: function (n) { return n + ' min read'; },
      viewOnX: ' View original on X', copyLink: 'Copy link', copied: 'Copied',
      summaryLabel: 'Summary', fullText: 'Full text', zhTranslation: 'Chinese translation',
      origLabel: function (l) { return 'Original (' + l + ')'; },
      segAria: 'Toggle translation and original',
      noteOrig: function (l) { return 'The original ' + l + ' text follows.'; },
      noteTrans: function (l) { return 'Translated from ' + l + ' — switch to view the original.'; },
      noteIncomplete: 'Note: this piece is marked as not having the complete full text.',
      toc: function (n) { return 'Contents (' + n + ' sections)'; },
      pagerAria: 'Previous / next article', prev: '← Previous', next: 'Next →',
      readerEnd: 'Originally posted on X · ',
      random: 'Random', randomAria: 'Read a random article',
      loadingIndex: 'Loading article index…', loadingBody: 'Loading article body…',
      loadFailedTitle: 'Failed to load data', loadFailedDesc: 'Could not fetch the article index. Please check your connection and try again.',
      fileProtocolHint: 'Opened via file:// — browsers block local JSON fetches. Please open via the hosted URL or run python3 -m http.server locally.',
      loadBodyFailed: 'Failed to load article body. Please try again.', retry: 'Retry'
    }
  };
  function t(k) { return STR[UI_LANG][k]; }
  function catName(c) { return UI_LANG === 'en' ? (CAT_EN[c] || c) : c; }
  function siteTitle() { return UI_LANG === 'en' ? STR.en.siteTitle : SITE_TITLE; }
  // 格式化含前缀 X 的中文站点标题，实现光学垂直居中 / Format CJK site title with leading 'X' for optical vertical centering
  function formatBrandHTML(text) {
    var m = String(text || '').match(/^X\s+([\u3400-\u9fff][\s\S]*)$/);
    if (!m) return esc(text);
    return '<span class="title-lockup"><span class="title-x">X</span><span>' + esc(m[1]) + '</span></span>';
  }
  function titleOf(a) { return UI_LANG === 'en' && a.title_en ? a.title_en : a.title; }
  function summaryOf(a) { return UI_LANG === 'en' && a.summary_en ? a.summary_en : a.summary_zh; }
  function yearLabel(y) { return y === '未知' ? t('unknownYear') : y; }

  function terms(q) { return String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean); }
  function highlight(text, ts) {
    var s = esc(text);
    if (!ts.length) return s;
    var re = new RegExp('(' + ts.map(function (t) { return esc(t).replace(/[.*+?^\${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi');
    return s.replace(re, '<mark>$1</mark>');
  }
  function snippet(a, ts) {
    if (!ts.length) return '';
    var inMeta = [a.title, a.title_en, a.author_name, a.author_handle, a.summary_zh, a.summary_en].join('\n').toLowerCase();
    var fields = [[t('snippetFull'), a.content_zh || ''], [t('snippetOrig'), a.content_original || '']];
    for (var f = 0; f < fields.length; f++) {
      var txt = fields[f][1], low = txt.toLowerCase();
      for (var t = 0; t < ts.length; t++) {
        if (inMeta.indexOf(ts[t]) >= 0) continue;
        var p = low.indexOf(ts[t]);
        if (p >= 0) {
          var start = Math.max(0, p - 36), end = Math.min(txt.length, p + ts[t].length + 60);
          var s = (start > 0 ? '…' : '') + txt.slice(start, end).replace(/\s+/g, ' ') + (end < txt.length ? '…' : '');
          return '<span class="snippet-label">' + fields[f][0] + '</span>' + highlight(s, ts);
        }
      }
    }
    return '';
  }

  var SORTS = [
    { key: 'date_desc', label: '最新', labelEn: 'Newest' },
    { key: 'date_asc', label: '最早', labelEn: 'Oldest' },
    { key: 'likes', label: '点赞最多', labelEn: 'Most liked' },
    { key: 'engagement', label: '互动最多', labelEn: 'Most engaging' },
    { key: 'bookmarks', label: '收藏最多', labelEn: 'Most bookmarked' }
  ];
  function sortLabel(s) { return UI_LANG === 'en' ? s.labelEn : s.label; }
  function sortList(list, sort) {
    var arr = list.slice();
    arr.sort(function (a, b) {
      var d = 0;
      switch (sort) {
        case 'date_asc': d = a._ts - b._ts; break;
        case 'likes': d = b._likes - a._likes; break;
        case 'bookmarks': d = num((b.metrics || {}).bookmark_count) - num((a.metrics || {}).bookmark_count); break;
        case 'engagement': d = b._engagement - a._engagement; break;
        default: d = b._ts - a._ts;
      }
      return d || (b._ts - a._ts) || (a._i - b._i);
    });
    return arr;
  }
  function filterList(opt) {
    var ts = terms(opt.q);
    return ARTICLES.filter(function (a) {
      if (opt.cat && a.category !== opt.cat) return false;
      if (opt.year && a._year !== opt.year) return false;
      for (var i = 0; i < ts.length; i++) if (a._search.indexOf(ts[i]) < 0) return false;
      return true;
    });
  }
  function currentList() { return sortList(filterList(state), state.sort); }

  /* 路由（hash）
     #/                                     全部
     #/?cat=分类&year=2025&q=关键词&sort=likes
     #/a/<id>?cat=..&year=..&q=..&sort=..    文章（带列表上下文，用于上一篇/下一篇与返回） */
  function parseHash() {
    var h = location.hash.replace(/^#/, '');
    var qi = h.indexOf('?');
    var path = qi >= 0 ? h.slice(0, qi) : h;
    var params = new URLSearchParams(qi >= 0 ? h.slice(qi + 1) : '');
    var r = { view: 'list', id: '', cat: params.get('cat') || '', year: params.get('year') || '', q: params.get('q') || '', sort: params.get('sort') || '' };
    var m = path.match(/^\/a\/([^\/?#]+)/);
    if (!m) m = path.match(/^\/?a\/([^\/?#]+)/);
    if (m) { r.view = 'article'; try { r.id = decodeURIComponent(m[1]); } catch (e) { r.id = m[1]; } }
    if (r.cat && CATS.indexOf(r.cat) < 0) r.cat = '';
    if (r.year && YEARS.indexOf(r.year) < 0) r.year = '';
    if (!SORTS.some(function (s) { return s.key === r.sort; })) r.sort = store('xlf-sort') || 'date_desc';
    if (!SORTS.some(function (s) { return s.key === r.sort; })) r.sort = 'date_desc';
    return r;
  }
  function buildHash(view, o) {
    o = o || state;
    var p = new URLSearchParams();
    if (o.cat) p.set('cat', o.cat);
    if (o.year) p.set('year', o.year);
    if (o.q) p.set('q', o.q);
    if (o.sort && o.sort !== 'date_desc') p.set('sort', o.sort);
    var qs = p.toString();
    var path = view === 'article' ? '/a/' + encodeURIComponent(o.id) : '/';
    return '#' + path + (qs ? '?' + qs : '');
  }
  function go(view, patch, replace) {
    var o = Object.assign({}, state, patch || {});
    var h = buildHash(view, o);
    if (replace) { history.replaceState(null, '', h); render(true); }
    else if (location.hash !== h) location.hash = h;
    else render(true);
  }

  var ICONS = {
    like: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.5 8 3.6 4.8 6.9 4.8c2 0 3.6 1.1 5.1 2.9 1.5-1.8 3.1-2.9 5.1-2.9 3.3 0 5.4 3.2 4.2 6.5-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>',
    repost: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2.5l3.5 3.5L17 9.5"/><path d="M3.5 11V9a3 3 0 0 1 3-3h14"/><path d="M7 21.5L3.5 18 7 14.5"/><path d="M20.5 13v2a3 3 0 0 1-3 3h-14"/></svg>',
    reply: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8.5 8.5 0 0 1-12.4 7.6L3.5 21l1.4-4.6A8.5 8.5 0 1 1 21 12z"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5h11a1 1 0 0 1 1 1v16l-6.5-4-6.5 4v-16a1 1 0 0 1 1-1z"/></svg>',
    view: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    quote: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7.2 6C4.9 7.3 3.5 9.6 3.5 12.6V18h5.6v-5.6H6.3c0-1.9.8-3.3 2.4-4.3L7.2 6zm9.4 0c-2.3 1.3-3.7 3.6-3.7 6.6V18h5.6v-5.6h-2.8c0-1.9.8-3.3 2.4-4.3L16.6 6z"/></svg>'
  };
  var XLOGO = '<svg class="x-logo" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>';

  function renderSidebar() {
    var base = filterList({ cat: '', year: state.year, q: state.q });
    var counts = {};
    base.forEach(function (a) { counts[a.category] = (counts[a.category] || 0) + 1; });
    var html = '<p class="side-label">' + t('categories') + '</p><ul class="cat-list">';
    var allActive = !state.cat;
    html += '<li class="cat-item c0' + (allActive ? ' active' : '') + '"><a href="' + esc(buildHash('list', Object.assign({}, state, { cat: '' }))) + '"><span class="cat-dot"></span><span class="cat-name">' + t('allArticles') + '</span><span class="cat-count">' + base.length + '</span></a></li>';
    CATS.forEach(function (c) {
      var active = state.cat === c;
      html += '<li class="cat-item ' + catClass(c) + (active ? ' active' : '') + '"><a href="' + esc(buildHash('list', Object.assign({}, state, { cat: c }))) + '"><span class="cat-dot"></span><span class="cat-name">' + esc(catName(c)) + '</span><span class="cat-count">' + (counts[c] || 0) + '</span></a></li>';
    });
    html += '</ul>';
    if (state.year || state.q) html += '<p class="side-note">' + t('sideNote')(state.year, state.q) + '</p>';
    $('#catNav').innerHTML = html;

    var foot = '';
    var tr = ARTICLES.filter(function (a) { return a._translated; }).length;
    foot += '<p>' + t('footCounts')(ARTICLES.length, CATS.length, tr) + '</p>';
    $('#sideFoot').innerHTML = foot;
  }

  function yearBar() {
    if (YEARS.length < 2 && !state.year) return '';
    var base = filterList({ cat: state.cat, year: '', q: state.q });
    var cnt = {};
    base.forEach(function (a) { cnt[a._year] = (cnt[a._year] || 0) + 1; });
    var h = '<div class="years" role="group" aria-label="' + t('yearFilterAria') + '"><span class="years-label">' + t('year') + '</span>';
    h += '<button class="year-pill' + (!state.year ? ' on' : '') + '" data-year="">' + t('all') + ' <span>' + base.length + '</span></button>';
    YEARS.forEach(function (y) {
      h += '<button class="year-pill' + (state.year === y ? ' on' : '') + '" data-year="' + esc(y) + '">' + esc(yearLabel(y)) + ' <span>' + (cnt[y] || 0) + '</span></button>';
    });
    return h + '</div>';
  }

  function cardHTML(a, ts) {
    var m = a.metrics || {};
    var href = buildHash('article', Object.assign({}, state, { id: a.id }));
    var h = '<article class="card ' + catClass(a.category) + '">';
    h += '<div class="card-top"><span class="chip"><span class="cat-dot"></span>' + esc(catName(a.category)) + '</span>';
    if (a._translated) h += '<span class="chip chip-trans">' + esc(t('translatedFrom')(langName(a.lang))) + '</span>';
    if (a.is_x_article) h += '<span class="chip chip-article">X Article</span>';
    h += '</div>';
    h += '<h2><a href="' + esc(href) + '">' + highlight(titleOf(a), ts) + '</a></h2>';
    h += '<div class="card-meta"><span class="author">' + highlight(a.author_name, ts) + '</span>' + (handleHTML(a, ts) ? '<span class="handle">' + handleHTML(a, ts) + '</span>' : '') + '<span class="dot-sep">' + esc(a._date) + '</span></div>';
    h += '<p class="card-summary">' + highlight(summaryOf(a), ts) + '</p>';
    var sn = snippet(a, ts);
    if (sn) h += '<p class="card-snippet">' + sn + '</p>';
    h += '<div class="card-foot"><div class="metrics">';
    h += '<span class="metric" title="' + t('likes') + '">' + ICONS.like + fmtNum(m.like_count) + '</span>';
    h += '<span class="metric" title="' + t('reposts') + '">' + ICONS.repost + fmtNum(m.repost_count) + '</span>';
    h += '<span class="metric" title="' + t('bookmarks') + '">' + ICONS.bookmark + fmtNum(m.bookmark_count) + '</span>';
    if (m.impression_count != null) h += '<span class="metric hide-sm" title="' + t('views') + '">' + ICONS.view + fmtNum(m.impression_count) + '</span>';
    h += '</div><span class="read-link">' + t('readFull') + '</span></div></article>';
    return h;
  }

  function pageTitle() { return siteTitle(); }
  function norm(x) { return String(x || '').toLowerCase().replace(/[\s_\-.]/g, ''); }
  function sameHandle(a) { return !a.author_handle || norm(a.author_name) === norm(a.author_handle); }
  function handleHTML(a, ts) { return sameHandle(a) ? '' : '@' + highlight(a.author_handle, ts); }

  function renderList() {
    var ts = terms(state.q);
    var list = currentList();
    var view = store('xlf-view') === 'list' ? 'list' : 'grid';
    var title, kicker, desc = '';
    if (state.q) {
      title = t('searchTitle')(state.q);
      kicker = state.cat ? catName(state.cat) : t('allArticles');
    } else if (state.cat) {
      title = catName(state.cat);
      kicker = siteTitle();
    } else {
      title = siteTitle();
      kicker = '';
      var tr = ARTICLES.filter(function (a) { return a._translated; }).length;
      desc = t('heroDesc')(ARTICLES.length, CATS.length, tr);
    }
    var h = '<section class="hero ' + (state.cat ? catClass(state.cat) : 'c0') + '">';
    if (kicker) h += '<p class="hero-kicker">' + (state.cat && !state.q ? '<span class="cat-dot"></span>' : '') + esc(kicker) + '</p>';
    h += '<h1>' + (state.q || state.cat ? esc(title) : formatBrandHTML(title)) + (state.year ? '<span class="hero-year">' + esc(t('yearSuffix')(yearLabel(state.year))) + '</span>' : '') + '</h1>';
    if (desc && !state.year) h += '<p class="hero-desc">' + esc(desc) + '</p>';
    h += '</section>';

    h += yearBar();

    h += '<div class="toolbar"><div class="result-info">';
    var parts = [];
    if (state.cat) parts.push(esc(catName(state.cat)));
    if (state.year) parts.push(esc(t('yearSuffix')(yearLabel(state.year))));
    if (state.q) parts.push(esc(t('containing')(state.q)));
    h += (parts.length ? parts.join(' · ') + (UI_LANG === 'en' ? ': ' : '：') : '') + t('total')(list.length);
    if (state.q || state.year || state.cat) h += ' <button class="link-btn" id="resetFilters">' + t('clearFilters') + '</button>';
    h += '</div><div class="toolbar-right"><div class="sort" role="group" aria-label="' + t('sortAria') + '">';
    SORTS.forEach(function (s) {
      h += '<button data-sort="' + s.key + '" aria-pressed="' + (state.sort === s.key) + '">' + sortLabel(s) + '</button>';
    });
    h += '</div><div class="view-toggle" role="group" aria-label="' + t('viewAria') + '">' +
      '<button data-view="grid" aria-pressed="' + (view === 'grid') + '" title="' + t('gridView') + '" aria-label="' + t('gridView') + '"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg></button>' +
      '<button data-view="list" aria-pressed="' + (view === 'list') + '" title="' + t('listView') + '" aria-label="' + t('listView') + '"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>' +
      '</div></div></div>';

    if (!list.length) {
      h += '<div class="empty"><h3>' + t('emptyTitle') + '</h3><p>' + t('emptyDesc') + '</p><button class="btn" id="resetFilters2">' + t('viewAll') + '</button></div>';
    } else {
      h += '<div class="cards' + (view === 'list' ? ' list' : '') + '">' + list.map(function (a) { return cardHTML(a, ts); }).join('') + '</div>';
    }
    main.innerHTML = h;

    main.querySelectorAll('.sort button').forEach(function (b) {
      b.addEventListener('click', function () { store('xlf-sort', b.dataset.sort); go('list', { sort: b.dataset.sort }, true); });
    });
    main.querySelectorAll('.view-toggle button').forEach(function (b) {
      b.addEventListener('click', function () { store('xlf-view', b.dataset.view); renderList(); });
    });
    main.querySelectorAll('.year-pill').forEach(function (b) {
      b.addEventListener('click', function () { go('list', { year: b.dataset.year }, true); });
    });
    ['#resetFilters', '#resetFilters2'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.addEventListener('click', function () { setSearchInputs(''); go('list', { cat: '', year: '', q: '' }, true); });
    });
    document.title = (state.q ? t('searchTitle')(state.q) + ' · ' : state.cat ? catName(state.cat) + ' · ' : '') + pageTitle();
  }

  /* ---------- 正文渲染（只做排版，不改文字） ---------- */
  var SENT_END = /[。！？!?…”"』」）)]$/;
  function isHeadingText(s) {
    if (s.length > 40) return 0;
    if (/^#{1,6}\s+/.test(s)) return Math.min(4, s.match(/^#+/)[0].length + 1);
    if (/^【[^】]{1,30}】$/.test(s)) return 2;
    if (/^-{2,}\s*\S.*\s*-{2,}$/.test(s) && s.length <= 30) return 3;
    if (/^[一二三四五六七八九十百]+[、.．]\s*\S/.test(s) && !SENT_END.test(s)) return 2;
    if (/^第[一二三四五六七八九十百\d]+[章节部分篇讲]/.test(s) && !SENT_END.test(s)) return 2;
    if (/^板块[一二三四五六七八九十\d]+[：:、\s]/.test(s) && !SENT_END.test(s)) return 2;
    if (/^\d+(\.\d+)+[.、\s]?\s*\S/.test(s) && s.length <= 32 && !SENT_END.test(s) && !/[；;，,：:]$/.test(s)) return 3;
    if (/^\d+[.、]\s*\S/.test(s) && s.length <= 32 && !SENT_END.test(s) && !/[；;，,：:]$/.test(s) && !/[:：]\s*$/.test(s)) return 3;
    if (/^(Chapter|Part|Section)\s+\d+/i.test(s) && !SENT_END.test(s)) return 2;
    return 0;
  }
  function isShortTitle(s) {
    if (s.length < 2 || s.length > 26) return false;
    if (/[。！？!?，,；;、…↓↑👇:：]$/.test(s)) return false;
    if (/^([-–—*•·▪◦]\s*|\d+[.)、\s]|\d{1,2}:\d{2}|[a-zA-Z][.)]\s|#)/.test(s)) return false;
    if (/^(https?:\/\/|@|\/|~~~)/.test(s) || s.indexOf(BT) === 0) return false;
    if (/[<>{}=|]|\.(com|cn|sh|io|md)\b/.test(s)) return false;
    if (!/[\u3400-\u9fff]/.test(s)) return false;
    return true;
  }
  // 无编号的小标题：短行、含中文、前面是空行或较长的正文、后面是空行或不短于它的一行
  function analyzeLines(lines) {
    var L = lines.map(function (l) { return l.trim(); });
    var n = L.length, heads = {};
    for (var i = 0; i < n; i++) {
      var s = L[i];
      if (!s || !isShortTitle(s) || isHeadingText(s)) continue;
      var p = i - 1, blankBefore = (i === 0);
      while (p >= 0 && !L[p]) { blankBefore = true; p--; }
      var prev = p >= 0 ? L[p] : '';
      var q = i + 1, blankAfter = false;
      while (q < n && !L[q]) { blankAfter = true; q++; }
      var next = q < n ? L[q] : '';
      if (!next && !prev) continue;
      var prevOk = blankBefore || prev.length >= Math.max(s.length * 1.2, 27);
      var nextOk = blankAfter || next.length >= s.length;
      if (prevOk && nextOk) heads[i] = 1;
    }
    return heads;
  }

  function inlineFix(s) {
    var t = esc(s);
    t = t.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
    var codeRe = new RegExp(BT + '([^' + BT + '\\n]+?)' + BT, 'g');
    t = t.replace(codeRe, '<code>$1</code>');
    t = t.replace(/(https?:\/\/[^\s<>"'，。；、）)】]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
    t = t.replace(/(^|[\s（(：:，,、])@([A-Za-z0-9_]{1,20})\b/g, '$1<a class="mention" href="https://x.com/$2" target="_blank" rel="noopener noreferrer">@$2</a>');
    return t;
  }

  function renderBody(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var out = [], toc = [];
    var gap = false, inYaml = false, pre = [], listBuf = [], hid = 0;

    function flushList() {
      if (!listBuf.length) return;
      out.push('<ul' + (gap ? ' class="gap-before"' : '') + '>' + listBuf.map(function (x) { var mm = x.match(/^<span class="bm">(.+?)<\/span> ([\s\S]*)$/); return mm ? '<li><span class="bm">' + mm[1] + '</span> ' + inlineFix(mm[2]) + '</li>' : '<li>' + inlineFix(x) + '</li>'; }).join('') + '</ul>');
      gap = false; listBuf = [];
    }
    function flushPre() {
      while (pre.length && !pre[pre.length - 1].trim()) pre.pop();
      if (!pre.length) return;
      out.push('<pre' + (gap ? ' class="gap-before"' : '') + '><code>' + esc(pre.join('\n')) + '</code></pre>');
      gap = false; pre = [];
    }
    var blockHeads = analyzeLines(lines);
    var inFence = false;

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var s = raw.trim();

      if (inYaml) {
        pre.push(raw.replace(/\s+$/, ''));
        if (s === '---') { inYaml = false; flushPre(); }
        continue;
      }
      if (!s) {
        flushList();
        if (out.length) gap = true;
        continue;
      }
      if (s === '---') {
        var j = i + 1, found = -1;
        for (; j < lines.length && j < i + 40; j++) { if (lines[j].trim() === '---') { found = j; break; } }
        if (found > 0 && /^[\w-]+\s*:/.test((lines[i + 1] || '').trim())) {
          flushList(); inYaml = true; pre.push(s); continue;
        }
      }
      if (/^(-{3,}|—{2,}|─{3,}|\*{3,}|_{3,}|={3,})$/.test(s)) { flushList(); out.push('<hr class="sym" data-sym="' + esc(s) + '"><span class="sr-only">' + esc(s) + '</span>'); gap = false; continue; }

      if (/^(```|~~~)/.test(s)) {
        if (inFence) { pre.push(raw.replace(/\s+$/, '')); inFence = false; flushPre(); continue; }
        flushList(); inFence = true; pre.push(raw.replace(/\s+$/, '')); continue;
      }
      if (inFence) { pre.push(raw.replace(/\s+$/, '')); continue; }
      var tsm = s.match(/^((?:\d{1,2}:)?\d{1,2}:\d{2})\s+(.+)$/);
      if (tsm) {
        flushList();
        out.push('<p class="ts-line' + (gap ? ' gap-before' : '') + '"><span class="ts">' + esc(tsm[1]) + '</span>' + inlineFix(tsm[2]) + '</p>');
        gap = false; continue;
      }

      var bm = s.match(/^([-–—*•·▪◦])\s+(.*)$/);
      if (bm) {
        listBuf.push('<span class="bm">' + esc(bm[1]) + '</span> ' + bm[2]);
        continue;
      }
      flushList();

      var lvl = isHeadingText(s);
      if (!lvl && blockHeads[i]) lvl = 3;
      if (lvl) {
        var htxt = s.replace(/^#{1,6}\s+/, '');
        var id = 'h-' + (++hid);
        toc.push({ id: id, text: htxt.replace(/\*\*/g, ''), lvl: lvl });
        out.push('<h' + lvl + ' id="' + id + '">' + inlineFix(htxt) + '</h' + lvl + '>');
        gap = false; continue;
      }
      out.push('<p' + (gap ? ' class="gap-before"' : '') + '>' + inlineFix(s) + '</p>');
      gap = false;
    }
    flushList(); if (inYaml || inFence) flushPre();
    return { html: out.join('\n'), toc: toc };
  }

  function readingMinutes(text) {
    var t = text || '';
    var cjk = (t.match(/[\u3400-\u9fff]/g) || []).length;
    var words = (t.replace(/[\u3400-\u9fff]/g, ' ').match(/[A-Za-z0-9]+/g) || []).length;
    return Math.max(1, Math.round(cjk / 400 + words / 220));
  }

  function metric(icon, label, v) {
    if (v == null) return '';
    return '<span class="metric" title="' + label + '">' + ICONS[icon] + label + ' <b>' + fmtNum(v) + '</b></span>';
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }

  function renderArticle() {
    var a = BY_ID[state.id];
    var ctx = { cat: state.cat, year: state.year, q: state.q, sort: state.sort };
    var list = sortList(filterList(ctx), state.sort);
    var backHref = buildHash('list', ctx);
    if (!a) {
      main.innerHTML = '<div class="reader"><div class="empty"><h3>' + t('notFoundTitle') + '</h3><p>' + t('notFoundDesc') + '</p><a class="btn" href="' + esc(backHref) + '">' + t('backToList') + '</a></div></div>';
      document.title = t('notFoundDoc') + ' · ' + pageTitle();
      return;
    }
    var idx = list.findIndex(function (x) { return String(x.id) === String(a.id); });
    var inCtx = idx >= 0;
    if (!inCtx) { list = sortList(ARTICLES, 'date_desc'); idx = list.findIndex(function (x) { return String(x.id) === String(a.id); }); ctx = { cat: '', year: '', q: '', sort: 'date_desc' }; backHref = '#/'; }
    var prev = idx > 0 ? list[idx - 1] : null;
    var next = idx < list.length - 1 ? list[idx + 1] : null;
    var m = a.metrics || {};
    var filtered = inCtx && (state.cat || state.year || state.q);
    var scopeLabel = filtered ? [state.cat ? catName(state.cat) : '', state.year ? t('yearSuffix')(yearLabel(state.year)) : '', state.q ? t('searchTitle')(state.q) : ''].filter(Boolean).join(' · ') : '';

    var reqId = ++articleReqSeq;
    var cachedBody = BODY_CACHE[String(a.id)] || null;
    var h = '<article class="reader ' + catClass(a.category) + '">';
    h += '<div class="reader-nav-top"><a class="back-link" href="' + esc(backHref) + '">' + t('back') + (filtered ? (UI_LANG === 'en' ? ': ' : '：') + esc(scopeLabel) : ' ' + t('backList')) + '</a><span class="reader-pos">' + (filtered ? esc(scopeLabel) + ' · ' : '') + t('pos')(idx + 1, list.length) + '</span></div>';
    h += '<header class="reader-head"><div class="reader-kicker"><a class="chip ' + catClass(a.category) + '" href="' + esc(buildHash('list', { cat: a.category, year: '', q: '', sort: state.sort })) + '"><span class="cat-dot"></span>' + esc(catName(a.category)) + '</a>';
    if (a._translated) h += '<span class="chip chip-trans">' + esc(t('translatedFrom')(langName(a.lang))) + '</span>';
    if (a.is_x_article) h += '<span class="chip chip-article">X Article</span>';
    h += '</div>';
    h += '<h1>' + esc(titleOf(a)) + '</h1>';
    var initial = (a.author_name || a.author_handle || '?').trim().charAt(0).toUpperCase();
    h += '<div class="byline"><div class="avatar" aria-hidden="true">' + esc(initial) + '</div><div class="byline-text"><div class="byline-name"><a href="https://x.com/' + encodeURIComponent(a.author_handle || '') + '" target="_blank" rel="noopener noreferrer">' + esc(a.author_name) + '</a>' + (sameHandle(a) ? '' : '<span class="handle">@' + esc(a.author_handle) + '</span>') + '</div>';
    h += '<div class="byline-sub"><span>' + esc(a._date + (a._time ? ' ' + a._time : '')) + '（UTC+8）</span><span id="bylineChars">' + t('chars')(a._chars.toLocaleString(UI_LANG === 'en' ? 'en-US' : 'zh-CN')) + '</span><span id="bylineMins">' + t('minRead')(a._minutes || 1) + '</span></div></div></div>';
    h += '<div class="reader-actions"><a class="btn btn-primary" href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer">' + XLOGO + t('viewOnX') + '</a><button class="btn" id="copyLink">' + t('copyLink') + '</button><button class="btn" id="randomInReader">' + esc(t('random')) + '</button></div>';
    h += '<div class="metrics-bar">' +
      metric('like', t('likes'), m.like_count) + metric('repost', t('reposts'), m.repost_count) + metric('reply', t('replies'), m.reply_count) +
      metric('quote', t('quotes'), m.quote_count) + metric('bookmark', t('bookmarks'), m.bookmark_count) + metric('view', t('views'), m.impression_count) + '</div>';
    h += '</header>';

    h += '<section class="summary-box"><div class="summary-label">' + (UI_LANG === 'en' && !a.summary_en ? 'Summary (Chinese)' : t('summaryLabel')) + '</div><p>' + esc(summaryOf(a)) + '</p></section>';

    h += '<section class="fulltext"><div class="section-title"><h2><span id="bodyTitle">' + (a._translated ? t('zhTranslation') : t('fullText')) + '</span><span class="wc" id="bodyWc">' + t('charsPlain')(a._chars.toLocaleString(UI_LANG === 'en' ? 'en-US' : 'zh-CN')) + '</span></h2>';
    if (a._translated) {
      h += '<div class="seg" role="group" aria-label="' + t('segAria') + '"><button data-lang="zh" aria-pressed="' + (!state.showOrig) + '">' + t('zhTranslation') + '</button><button data-lang="orig" aria-pressed="' + (!!state.showOrig) + '">' + esc(t('origLabel')(langName(a.lang))) + '</button></div>';
    }
    h += '</div>';
    if (a._translated) h += '<p class="trans-note" id="transNote"></p>';
    h += '<div id="tocWrap"></div>';
    h += '<div class="article-body" id="articleBody">' + (cachedBody ? '' : '<p class="body-loading">' + esc(t('loadingBody')) + '</p>') + '</div>';
    if (a.full_text_available === false) h += '<p class="trans-note">' + t('noteIncomplete') + '</p>';
    h += '</section>';

    h += '<nav class="pager" aria-label="' + t('pagerAria') + '">';
    h += prev ? '<a class="prev" href="' + esc(buildHash('article', Object.assign({}, ctx, { id: prev.id }))) + '"><span class="dir">' + t('prev') + '</span><span class="ttl">' + esc(titleOf(prev)) + '</span></a>' : '<span class="pager-empty"></span>';
    h += next ? '<a class="next" href="' + esc(buildHash('article', Object.assign({}, ctx, { id: next.id }))) + '"><span class="dir">' + t('next') + '</span><span class="ttl">' + esc(titleOf(next)) + '</span></a>' : '<span class="pager-empty"></span>';
    h += '</nav>';
    h += '<p class="reader-end">' + t('readerEnd') + '<a href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer">' + esc(a.url) + '</a></p>';
    h += '</article>';
    main.innerHTML = h;

    var loadedBody = cachedBody;
    var renderedZh = null;
    var renderedOrig = null;

    function paintBody() {
      var orig = state.showOrig && a._translated;
      var note = $('#transNote');
      if (note) note.textContent = orig ? t('noteOrig')(langName(a.lang)) : t('noteTrans')(langName(a.lang));
      var bt = $('#bodyTitle');
      if (bt) bt.textContent = orig ? t('origLabel')(langName(a.lang)) : (a._translated ? t('zhTranslation') : t('fullText'));
      main.querySelectorAll('.seg button').forEach(function (b) { b.setAttribute('aria-pressed', String((b.dataset.lang === 'orig') === !!state.showOrig)); });
      if (!loadedBody) return;
      if (orig) {
        if (!renderedOrig) renderedOrig = renderBody(loadedBody.content_original);
      } else {
        if (!renderedZh) renderedZh = renderBody(loadedBody.content_zh);
      }
      var r = orig ? renderedOrig : renderedZh;
      var el = $('#articleBody');
      if (!el) return;
      el.classList.toggle('orig', !!orig);
      el.setAttribute('lang', orig ? (a.lang || 'en') : 'zh-CN');
      el.innerHTML = r.html;
      var tw = $('#tocWrap');
      if (tw) {
        tw.innerHTML = r.toc.length >= 3 ? '<details class="toc"><summary>' + t('toc')(r.toc.length) + '</summary><ol>' + r.toc.map(function (item) { return '<li class="lv' + item.lvl + '"><a href="#' + item.id + '" data-toc="' + item.id + '">' + esc(item.text) + '</a></li>'; }).join('') + '</ol></details>' : '';
        tw.querySelectorAll('a[data-toc]').forEach(function (l) {
          l.addEventListener('click', function (e) { e.preventDefault(); var target = document.getElementById(l.dataset.toc); if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
        });
      }
      var bw = $('#bodyWc');
      if (bw) bw.textContent = t('charsPlain')(((orig ? loadedBody.content_original : loadedBody.content_zh) || '').replace(/\s/g, '').length.toLocaleString(UI_LANG === 'en' ? 'en-US' : 'zh-CN'));
      updateProgress();
    }

    function fetchAndRenderBody() {
      var el = $('#articleBody');
      if (el && !loadedBody) el.innerHTML = '<p class="body-loading">' + esc(t('loadingBody')) + '</p>';
      loadArticleBody(a.id).then(function (body) {
        if (reqId !== articleReqSeq) return;
        loadedBody = body;
        // 同步缓存字数与阅读时长 / Sync cached char count and reading duration
        if (!a._chars && body.content_zh) {
          a._chars = body.content_zh.replace(/\s/g, '').length;
          var bc = $('#bylineChars');
          if (bc) bc.textContent = t('chars')(a._chars.toLocaleString(UI_LANG === 'en' ? 'en-US' : 'zh-CN'));
        }
        if (!a._minutes && body.content_zh) {
          a._minutes = readingMinutes(body.content_zh);
          var bmEl = $('#bylineMins');
          if (bmEl) bmEl.textContent = t('minRead')(a._minutes);
        }
        paintBody();
        // 后台预加载上一篇与下一篇正文 / Prefetch previous and next article bodies in background
        if (next) prefetchArticleBody(next.id);
        if (prev) prefetchArticleBody(prev.id);
      }, function () {
        if (reqId !== articleReqSeq) return;
        var bodyEl = $('#articleBody');
        if (bodyEl) {
          bodyEl.innerHTML = '<div class="body-error"><p>' + esc(t('loadBodyFailed')) + '</p><button class="btn" id="retryBody">' + esc(t('retry')) + '</button></div>';
          var rb = $('#retryBody');
          if (rb) rb.addEventListener('click', fetchAndRenderBody);
        }
      });
    }

    paintBody();
    if (loadedBody) {
      if (next) prefetchArticleBody(next.id);
      if (prev) prefetchArticleBody(prev.id);
    } else {
      fetchAndRenderBody();
    }

    main.querySelectorAll('.seg button').forEach(function (b) {
      b.addEventListener('click', function () { state.showOrig = b.dataset.lang === 'orig'; paintBody(); });
    });
    var cp = $('#copyLink');
    if (cp) cp.addEventListener('click', function () {
      var url = location.href;
      var done = function () { cp.textContent = t('copied'); setTimeout(function () { cp.textContent = t('copyLink'); }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { fallbackCopy(url); done(); });
      else { fallbackCopy(url); done(); }
    });
    var rr = $('#randomInReader');
    if (rr) rr.addEventListener('click', goRandom);
    document.title = titleOf(a) + ' · ' + siteTitle();
  }

  var prevView = null;
  function render(fromReplace) {
    if (!DATA_READY) return;
    var r = parseHash();
    if (prevView === 'list' && !fromReplace) listScroll = window.scrollY;
    if (r.view === 'article' && r.id !== state.id) {
      var na = BY_ID[r.id];
      state.showOrig = UI_LANG === 'en' && !!na && na.lang === 'en' && !!na._translated;
    }
    Object.assign(state, r);
    renderSidebar();
    if (state.view === 'article') renderArticle(); else renderList();
    syncSearchInputs();
    closeDrawer();
    if (state.view === 'article') window.scrollTo(0, 0);
    else if (prevView === 'article') window.scrollTo(0, listScroll || 0);
    else if (!fromReplace) window.scrollTo(0, 0);
    prevView = state.view;
    updateProgress();
  }

  var searchTimer = null;
  function setSearchInputs(v) { $('#searchInput').value = v; $('#searchInputM').value = v; updateClear(); }
  function syncSearchInputs() {
    if (document.activeElement !== $('#searchInput')) $('#searchInput').value = state.q;
    if (document.activeElement !== $('#searchInputM')) $('#searchInputM').value = state.q;
    updateClear();
  }
  function updateClear() {
    $('#searchClear').hidden = !$('#searchInput').value;
    $('#searchClearM').hidden = !$('#searchInputM').value;
  }
  function onSearchInput(e) {
    var v = e.target.value;
    var other = e.target.id === 'searchInput' ? $('#searchInputM') : $('#searchInput');
    other.value = v; updateClear();
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      if (state.view === 'list') listScroll = 0;
      go('list', { q: v.trim() }, true);
    }, 160);
  }
  $('#searchInput').addEventListener('input', onSearchInput);
  $('#searchInputM').addEventListener('input', onSearchInput);
  $('#searchClear').addEventListener('click', function () { setSearchInputs(''); go('list', { q: '' }, true); $('#searchInput').focus(); });
  $('#searchClearM').addEventListener('click', function () { setSearchInputs(''); go('list', { q: '' }, true); $('#searchInputM').focus(); });
  $('#searchBtn').addEventListener('click', function () {
    var ms = $('#mobileSearch');
    ms.hidden = !ms.hidden;
    if (!ms.hidden) $('#searchInputM').focus();
  });

  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    store('xlf-theme', t);
    $('#themeBtn').setAttribute('aria-label', t === 'dark' ? STR[UI_LANG].themeToLight : STR[UI_LANG].themeToDark);
    $('#themeBtn').setAttribute('title', STR[UI_LANG].themeTitle);
  }
  $('#themeBtn').addEventListener('click', function () {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });
  applyTheme(document.documentElement.getAttribute('data-theme') || 'light');

  function openDrawer() { $('#sidebar').classList.add('open'); $('#scrim').hidden = false; $('#menuBtn').setAttribute('aria-expanded', 'true'); }
  function closeDrawer() { $('#sidebar').classList.remove('open'); $('#scrim').hidden = true; $('#menuBtn').setAttribute('aria-expanded', 'false'); }
  $('#menuBtn').addEventListener('click', function () { $('#sidebar').classList.contains('open') ? closeDrawer() : openDrawer(); });
  $('#scrim').addEventListener('click', closeDrawer);

  var toTop = $('#toTop');
  toTop.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  function updateProgress() {
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var p = max > 0 ? Math.min(1, window.scrollY / max) : 0;
    $('#progress').style.width = (state.view === 'article' ? p * 100 : 0) + '%';
    toTop.hidden = window.scrollY < 600;
  }
  window.addEventListener('scroll', updateProgress, { passive: true });

  document.addEventListener('keydown', function (e) {
    var tag = (e.target.tagName || '').toLowerCase();
    var typing = tag === 'input' || tag === 'textarea';
    if (e.key === '/' && !typing) { e.preventDefault(); var inp; if ($('#searchInput').offsetParent) inp = $('#searchInput'); else { $('#mobileSearch').hidden = false; inp = $('#searchInputM'); } inp.focus(); inp.select(); }
    if (e.key === 'Escape') {
      closeDrawer();
      if (typing && e.target.value) { setSearchInputs(''); go('list', { q: '' }, true); }
    }
    if (state.view === 'article' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.key === 'ArrowLeft') { var p = $('.pager a.prev'); if (p) location.hash = p.getAttribute('href'); }
      if (e.key === 'ArrowRight') { var n = $('.pager a.next'); if (n) location.hash = n.getAttribute('href'); }
    }
  });

  // 随机阅读一篇文章：优先在当前筛选范围内抽选，避开当前篇与近期已抽篇目
  // Pick a random article: prefer current filtered scope and avoid current/recent picks
  var RECENT_RANDOM = [];
  function goRandom() {
    if (!DATA_READY || !ARTICLES.length) return;
    var curId = state.view === 'article' ? String(state.id) : '';
    var scoped = filterList(state);
    var useAll = !scoped.length || (scoped.length === 1 && String(scoped[0].id) === curId);
    var pool = useAll ? ARTICLES : scoped;
    var candidates = pool.filter(function (a) {
      var id = String(a.id);
      return id !== curId && RECENT_RANDOM.indexOf(id) < 0;
    });
    if (!candidates.length) {
      RECENT_RANDOM = [];
      candidates = pool.filter(function (a) { return String(a.id) !== curId; });
    }
    if (!candidates.length) candidates = pool;
    var pick = candidates[Math.floor(Math.random() * candidates.length)];
    if (!pick) return;
    RECENT_RANDOM.push(String(pick.id));
    var maxKeep = Math.min(20, Math.max(1, pool.length - 1));
    if (RECENT_RANDOM.length > maxKeep) RECENT_RANDOM.shift();
    if (useAll) go('article', { id: pick.id, cat: '', year: '', q: '' }, false);
    else go('article', { id: pick.id }, false);
  }
  var randomBtn = $('#randomBtn');
  if (randomBtn) randomBtn.addEventListener('click', goRandom);

  function applyBrand() {
    var title = siteTitle(), sub = '';
    if (UI_LANG !== 'en') {
      var parts = SITE_TITLE.split(/[｜|]/);
      if (parts.length > 1) { title = parts[0].trim(); sub = parts.slice(1).join(' ').trim(); }
    }
    $('.brand-title').innerHTML = formatBrandHTML(title);
    $('.brand-sub').textContent = sub;
    $('.brand-sub').hidden = !sub;
  }
  function applyUiLang() {
    document.documentElement.setAttribute('lang', UI_LANG === 'en' ? 'en' : 'zh-CN');
    var lb = $('#langBtn');
    if (lb) { lb.textContent = t('langBtn'); lb.setAttribute('aria-label', t('langAria')); lb.setAttribute('title', t('langAria')); }
    var rb = $('#randomBtn');
    if (rb) {
      rb.setAttribute('aria-label', t('randomAria'));
      rb.setAttribute('title', t('randomAria'));
      var rl = rb.querySelector('.random-label');
      if (rl) rl.textContent = t('random');
    }
    $('#menuBtn').setAttribute('aria-label', t('menuAria'));
    $('.brand').setAttribute('aria-label', t('homeAria'));
    ['#searchInput', '#searchInputM'].forEach(function (sel) {
      var inp = $(sel);
      inp.setAttribute('placeholder', t('searchPh'));
      inp.setAttribute('aria-label', t('searchAria'));
    });
    $('#searchClear').setAttribute('aria-label', t('clearSearch'));
    $('#searchClearM').setAttribute('aria-label', t('clearSearch'));
    $('#searchBtn').setAttribute('aria-label', t('searchBtnAria'));
    $('#sidebar').setAttribute('aria-label', t('sidebarAria'));
    $('#toTop').setAttribute('aria-label', t('toTopAria'));
    applyTheme(document.documentElement.getAttribute('data-theme') || 'light');
    applyBrand();
  }
  var langBtn = $('#langBtn');
  if (langBtn) langBtn.addEventListener('click', function () {
    UI_LANG = UI_LANG === 'en' ? 'zh' : 'en';
    store('xlf-ui-lang', UI_LANG);
    applyUiLang();
    if (state.view === 'article') {
      var a = BY_ID[state.id];
      state.showOrig = UI_LANG === 'en' && !!a && a.lang === 'en' && !!a._translated;
    }
    var y = window.scrollY;
    render(true);
    window.scrollTo(0, y);
  });
  applyUiLang();

  function loadIndex() {
    if (window.XLONGFORM_DATA) {
      initData(window.XLONGFORM_DATA);
      applyBrand();
      render(false);
      return;
    }
    main.innerHTML = '<div class="empty"><p>' + esc(t('loadingIndex')) + '</p></div>';
    fetch('data/index.json')
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function (raw) {
        // 兜底保护：将未加引号的 15 位以上数字 id 转为字符串，避免 JS 浮点精度丢失
        // Safeguard: quote bare 15+ digit numeric id fields before JSON.parse to prevent precision loss
        var safeJson = raw.replace(/([{,]\s*"id"\s*:\s*)(\d{15,})(?=\s*[,}])/g, '$1"$2"');
        return JSON.parse(safeJson);
      })
      .then(function (data) {
        initData(data);
        applyBrand();
        render(false);
      }, function () {
        var hint = location.protocol === 'file:' ? t('fileProtocolHint') : t('loadFailedDesc');
        main.innerHTML = '<div class="empty"><h3>' + esc(t('loadFailedTitle')) + '</h3><p>' + esc(hint) + '</p><button class="btn" id="retryIndex">' + esc(t('retry')) + '</button></div>';
        var rb = $('#retryIndex');
        if (rb) rb.addEventListener('click', loadIndex);
      });
  }

  window.addEventListener('hashchange', function () { render(false); });
  loadIndex();
})();
