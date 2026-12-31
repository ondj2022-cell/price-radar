/* ==========================================================================
   가격레이더 (Price Radar) — 메인 레이더 앱
   - data/deals.json 로드 → 히어로 통계 / 오늘의 픽 / 카드 그리드 렌더
   - 카테고리·플랫폼 필터, 실시간 검색, 정렬, 찜(localStorage), 상세 모달, 공유
   - config.js 값에 따라 AdSense / 쿠팡 파트너스 / GA4 활성화
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.PRICE_RADAR_CONFIG || {};
  var PR = window.PR || { toast: function () {}, copyText: function () { return Promise.resolve(); }, ensureAdsense: function () { return false; } };

  var BANNER_AD_EVERY = 10; // 카드 10개마다 인피드 광고 1개

  /* ---------- 상태 ---------- */
  var state = {
    data: null,
    deals: [],
    catById: {},
    platById: {},
    cat: 'all',
    plat: 'all',
    view: 'all', // 'all' | 'bookmarks'
    q: '',
    sort: 'recommend',
    hideEnded: false,
    bookmarks: new Set(),
    modalId: null,
    lastFocused: null
  };

  /* ---------- 유틸 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function won(n) { return (Number(n) || 0).toLocaleString('ko-KR') + '원'; }
  function wonShort(n) {
    n = Number(n) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(1).replace(/\.0$/, '') + '억';
    if (n >= 10000) return Math.round(n / 10000).toLocaleString('ko-KR') + '만';
    return n.toLocaleString('ko-KR');
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  function track(name, params) {
    if (typeof window.gtag === 'function' && CFG.GA4_MEASUREMENT_ID) window.gtag('event', name, params || {});
  }
  function safeStorageGet(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function safeStorageSet(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage blocked */ }
  }

  /* ---------- 아이콘 ---------- */
  var I = {
    heartLine: '<svg class="ico-line" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12.6 12 20l-7.5-7.4a5 5 0 1 1 7.5-6.6 5 5 0 1 1 7.5 6.6Z"/></svg>',
    heartFill: '<svg class="ico-fill" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21c-.3 0-.6-.1-.8-.3C8.6 18.6 3.5 14.6 2.2 10.6 1 7 3.3 3.8 6.9 3.8c1.9 0 3.5.9 5.1 2.6 1.6-1.7 3.2-2.6 5.1-2.6 3.6 0 5.9 3.2 4.7 6.8-1.3 4-6.4 8-9 10.1-.2.2-.5.3-.8.3Z"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.4 13.4 7.2 4.2M15.6 6.4 8.4 10.6"/></svg>',
    shareFill: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.4 13.4 7.2 4.2M15.6 6.4 8.4 10.6"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:14px;height:14px"><path d="M7 17 17 7M9 7h8v8"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };

  var TAG_META = {
    allTimeLow: { label: '역대 최저가', badge: 'badge-tag--allTimeLow', ribbon: '🔥 역대 최저가', ribbonCls: 'ribbon' },
    hot: { label: '핫딜', badge: 'badge-tag--hot', ribbon: '오늘의 핫딜', ribbonCls: 'ribbon ribbon--hot' },
    todayPick: { label: '오늘의 픽', badge: 'badge-tag--todayPick', ribbon: '오늘의 픽', ribbonCls: 'ribbon ribbon--pick' },
    watch: { label: '지켜보기', badge: 'badge-tag--watch', ribbon: '지켜보기', ribbonCls: 'ribbon ribbon--watch' },
    tip: { label: '절약 팁', badge: 'badge-tag--tip', ribbon: '절약 팁', ribbonCls: 'ribbon ribbon--tip' },
    coupon: { label: '쿠폰 중복', badge: 'badge-tag--coupon', ribbon: '쿠폰 중복', ribbonCls: 'ribbon ribbon--pick' }
  };
  var TAG_ORDER = ['allTimeLow', 'todayPick', 'watch', 'hot', 'tip', 'coupon'];

  /* ---------- 상태 계산 ---------- */
  function getStatus(d) {
    var now = new Date();
    if (d.stock === 'soldout') return { key: 'soldout', label: '품절', tone: 'muted', ended: true, endedAt: Infinity };
    if (d.deadline) {
      var dl = new Date(d.deadline);
      var t = dl.getTime();
      if (!isNaN(t)) {
        if (t < now.getTime()) return { key: 'ended', label: '종료됨', tone: 'muted', ended: true, endedAt: t };
        if (sameDay(dl, now)) return { key: 'today', label: '오늘 마감', tone: 'urgent', ended: false, endedAt: t };
        var days = Math.ceil((t - now.getTime()) / 86400000);
        if (days <= 3) return { key: 'soon', label: 'D-' + days + ' 마감임박', tone: 'warn', ended: false, endedAt: t };
        return { key: 'open', label: 'D-' + days + ' 마감', tone: 'normal', ended: false, endedAt: t };
      }
    }
    if (d.stock === 'low' || d.stock === 'limited') return { key: 'stock', label: '재고 임박', tone: 'warn', ended: false, endedAt: Infinity };
    return { key: 'always', label: '상시 진행', tone: 'normal', ended: false, endedAt: Infinity };
  }

  /* 역대 최저가: tags뿐 아니라 isAllTimeLow/allTimeLow 필드로도 표시할 수 있다.
     근거 필드가 없으면 배지를 만들지 않는다(거짓 배지 금지). */
  function isAllTimeLow(d) {
    var ph = d.priceHistory || {};
    return (d.tags || []).indexOf('allTimeLow') !== -1 ||
      d.isAllTimeLow === true || d.allTimeLow === true || ph.isAllTimeLow === true;
  }

  function primaryTag(d) {
    if (isAllTimeLow(d)) return 'allTimeLow';
    for (var i = 0; i < TAG_ORDER.length; i++) {
      if (d.tags && d.tags.indexOf(TAG_ORDER[i]) !== -1) return TAG_ORDER[i];
    }
    return null;
  }

  /* productKey가 비어 있어도 상품 직링크(/vp/products/숫자)에서 자동 추출한다.
     검색 링크(/np/search)만 있는 딜은 태그를 넣어도 변환되지 않으므로,
     갱신 시 productKey 또는 상품 직링크를 채워야 파트너스 링크가 켜진다. */
  function productKeyOf(d) {
    if (d.productKey) return String(d.productKey);
    var m = /\/vp\/products\/(\d+)/.exec(d.url || '');
    return m ? m[1] : null;
  }

  function isAffiliate(d) {
    var map = CFG.AFFILIATE_URL_MAP || {};
    if (map[d.id]) return true;
    return d.platform === 'coupang' && !!CFG.COUPANG_PARTNERS_ENABLED && !!CFG.COUPANG_PARTNERS_TAG && !!productKeyOf(d);
  }

  function resolveUrl(d) {
    var map = CFG.AFFILIATE_URL_MAP || {};
    if (map[d.id]) return map[d.id];
    var key = productKeyOf(d);
    if (d.platform === 'coupang' && CFG.COUPANG_PARTNERS_ENABLED && CFG.COUPANG_PARTNERS_TAG && key && CFG.COUPANG_DEEPLINK_TEMPLATE) {
      return CFG.COUPANG_DEEPLINK_TEMPLATE
        .replace('{tag}', encodeURIComponent(CFG.COUPANG_PARTNERS_TAG))
        .replace('{productKey}', encodeURIComponent(key));
    }
    return d.url;
  }

  function relOf(d) {
    return isAffiliate(d) ? 'noopener noreferrer sponsored' : 'noopener noreferrer';
  }

  function saveAmount(d) {
    return d.originalPrice && d.originalPrice > d.price ? d.originalPrice - d.price : 0;
  }

  /* ---------- 가격 비교 미니 막대 그래프 ----------
     실제로 존재하는 가격 값만 사용한다(가짜 숫자 생성 금지).
     - originalPrice(정가)와 priceHistory.avgPrice(평소가·시세)가 서로 다르면 3단(정가/평소가/현재가),
       같거나 하나만 있으면 2단(평균·정가 → 현재가)으로 표시한다. */
  function priceCompare(d) {
    var cur = Number(d.price) || 0;
    if (!cur) return null;
    var ph = d.priceHistory || {};
    var orig = Number(d.originalPrice) || 0;
    var avg = Number(ph.avgPrice) || 0;
    var bases = [];
    if (orig && avg && Math.abs(orig - avg) > Math.max(1, Math.max(orig, avg) * 0.01)) {
      if (orig >= avg) {
        bases.push({ key: 'orig', label: '정가', value: orig });
        bases.push({ key: 'avg', label: '평소가', value: avg });
      } else {
        bases.push({ key: 'avg', label: '평소가', value: avg });
        bases.push({ key: 'orig', label: '정가', value: orig });
      }
    } else if (orig || avg) {
      var v = orig || avg;
      var lbl = (orig && avg) ? '평균·정가' : (avg ? '평소가' : '정가');
      bases.push({ key: 'base', label: lbl, value: v });
    }
    if (!bases.length) return null;
    var bars = bases.concat([{ key: 'now', label: '현재가', value: cur }]);
    var max = 0, ref = null;
    bars.forEach(function (b) { if (b.value > max) max = b.value; });
    bases.forEach(function (b) { if (!ref || b.value > ref.value) ref = b; });
    var diff = ref.value - cur;
    var pct = ref.value > 0 ? Math.round(Math.abs(diff) / ref.value * 100) : 0;
    return { bars: bars, max: max, ref: ref, diff: diff, pct: pct, cur: cur };
  }

  function priceChartHTML(d, variant) {
    var c = priceCompare(d);
    if (!c) return '';
    var isModal = variant === 'modal';
    var cols = c.bars.map(function (b) {
      var h = c.max > 0 ? Math.max(8, Math.round(b.value / c.max * 1000) / 10) : 100;
      return '<div class="pc-col pc-col--' + b.key + '">' +
        '<div class="pc-track"><div class="pc-fill" style="height:' + h + '%">' +
          '<span class="pc-val">' + won(b.value) + '</span>' +
        '</div></div>' +
        '<span class="pc-lbl">' + esc(b.label) + '</span>' +
      '</div>';
    }).join('');
    var foot = '';
    if (isModal) {
      if (c.diff > 0) {
        foot = '<div class="pc-foot"><span class="pc-save">▼ ' + won(c.diff) + ' 절약</span>' +
          '<span class="pc-pct">' + esc(c.ref.label) + ' 대비 ' + c.pct + '% 저렴</span></div>';
      } else if (c.diff < 0) {
        foot = '<div class="pc-foot"><span class="pc-up">▲ ' + won(-c.diff) + ' 높음</span>' +
          '<span class="pc-pct">' + esc(c.ref.label) + '보다 비쌈</span></div>';
      } else {
        foot = '<div class="pc-foot"><span class="pc-pct">' + esc(c.ref.label) + '와 같은 가격</span></div>';
      }
    }
    var aria = '가격 비교: ' + c.bars.map(function (b) { return b.label + ' ' + won(b.value); }).join(', ') +
      (c.diff > 0 ? '. ' + c.ref.label + ' 대비 ' + won(c.diff) + ' 저렴' : '');
    return '<div class="pc-chart pc-chart--' + (isModal ? 'modal' : 'mini') + '" role="img" aria-label="' + esc(aria) + '">' +
      '<div class="pc-bars">' + cols + '</div>' + foot + '</div>';
  }

  /* ---------- AdSense 슬롯 ---------- */
  function adSlotHTML(key, extraClass) {
    var slots = CFG.ADSENSE_SLOTS || {};
    var slotId = slots[key];
    var client = CFG.ADSENSE_CLIENT_ID;
    if (client && slotId) {
      return '<ins class="adsbygoogle" style="display:block" data-ad-client="' + esc(client) + '" data-ad-slot="' + esc(slotId) +
        '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
    }
    return '<div class="ad-ph"><b>광고 영역</b><span>' +
      (client ? '이 슬롯의 ID(ADSENSE_SLOTS.' + key + ')를 config.js에 입력하면 광고가 표시됩니다.' :
        'config.js에 ADSENSE_CLIENT_ID와 광고 슬롯 ID를 입력하면 이 자리에 실제 광고가 표시됩니다.') +
      '</span></div>';
  }

  function fillAdSlot(el) {
    if (!el) return;
    var key = el.getAttribute('data-ad-slot');
    var slots = CFG.ADSENSE_SLOTS || {};
    var live = !!(CFG.ADSENSE_CLIENT_ID && slots[key]);
    el.innerHTML = adSlotHTML(key, el.className);
    if (live) {
      PR.ensureAdsense();
      el.classList.add('is-live');
      el.style.border = 'none';
      el.style.background = 'transparent';
      el.style.padding = '0';
      el.style.minHeight = '0';
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* noop */ }
    }
  }

  function fillStaticAdSlots() {
    $all('.ad-slot[data-ad-slot]').forEach(function (el) {
      if (el.closest('#dealGrid') || el.closest('#modal')) return;
      fillAdSlot(el);
    });
  }

  /* ---------- 렌더: 칩 ---------- */
  function renderChips() {
    var catWrap = $('#categoryChips');
    var platWrap = $('#platformChips');
    if (!catWrap || !platWrap) return;

    var countAll = state.deals.length;
    var catCounts = {};
    state.deals.forEach(function (d) { catCounts[d.category] = (catCounts[d.category] || 0) + 1; });

    var catHtml = '';
    catHtml += '<button type="button" class="chip chip--bookmark' + (state.view === 'bookmarks' ? ' is-active' : '') + '" data-view="bookmarks" role="tab" aria-selected="' + (state.view === 'bookmarks') + '">' +
      '<span class="heart-ico" aria-hidden="true">♥</span> 찜한 딜 <span class="chip-count">' + state.bookmarks.size + '</span></button>';

    state.data.categories.forEach(function (c) {
      var active = state.view === 'all' && state.cat === c.id;
      var count = c.id === 'all' ? countAll : (catCounts[c.id] || 0);
      catHtml += '<button type="button" class="chip' + (active ? ' is-active' : '') + '" data-cat="' + esc(c.id) + '" role="tab" aria-selected="' + active + '">' +
        '<span aria-hidden="true">' + esc(c.emoji || '') + '</span> ' + esc(c.label) + ' <span class="chip-count">' + count + '</span></button>';
    });
    catWrap.innerHTML = catHtml;

    var platHtml = '';
    state.data.platforms.forEach(function (p) {
      var active = state.plat === p.id;
      var dot = p.id === 'all' ? '' : '<span class="plat-dot" style="--plat: var(--' + esc(p.id) + ')"></span>';
      platHtml += '<button type="button" class="chip' + (active ? ' is-active' : '') + '" data-plat="' + esc(p.id) + '" aria-pressed="' + active + '"' +
        (p.id === 'all' ? '' : ' style="--plat: var(--' + esc(p.id) + ')"') + '>' + dot + esc(p.short || p.label) + '</button>';
    });
    platWrap.innerHTML = platHtml;
  }

  /* ---------- 렌더: 카드 ---------- */
  function tagsBadges(d, exclude) {
    var html = (d.tags || []).filter(function (t) { return t !== exclude && TAG_META[t]; })
      .map(function (t) { return '<span class="badge ' + TAG_META[t].badge + '">' + esc(TAG_META[t].label) + '</span>'; })
      .join('');
    // 필드로만 역대 최저가가 표시된 딜도 배지가 보이게 한다 (리본과 중복되는 카드 상단에서는 exclude로 걸러짐)
    if (exclude !== 'allTimeLow' && isAllTimeLow(d) && (d.tags || []).indexOf('allTimeLow') === -1) {
      html = '<span class="badge badge-tag--allTimeLow">역대 최저가</span>' + html;
    }
    return html;
  }

  /* 구매 인기 지표: purchaseCount(오늘 구매 건수) / popularity(인기도 점수).
     데이터 갱신 작업이 이 필드를 채우면 인기 섹션이 그 순서로 정렬된다. */
  function purchaseCountOf(d) {
    var n = Number(d.purchaseCount);
    return isFinite(n) && n > 0 ? Math.round(n) : 0;
  }
  function popularityOf(d) {
    var n = Number(d.popularity);
    return isFinite(n) && n > 0 ? n : 0;
  }

  /* 가격 배지: 근거 필드가 있을 때만 표시한다.
     - lowestInMonths(또는 priceHistory.lowestInMonths): "N달 중 최저가"
     - vsAvgPct / usualDiscountRate: "평소보다 -XX%"
       (없으면 평소가 avgPrice가 정가와 실제로 다를 때만 계산 — 정가와 같으면 할인율과 중복이라 표시하지 않음)
     - purchaseCount: "오늘 N건 구매"
     역대 최저가는 카드 리본·태그 배지로 이미 표시되므로 여기서 중복하지 않는다. */
  function priceBadgeSpans(d) {
    var ph = d.priceHistory || {};
    var out = '';
    var months = Number(d.lowestInMonths != null ? d.lowestInMonths : ph.lowestInMonths);
    if (isFinite(months) && months >= 1 && months <= 60 && Math.round(months) === months && !isAllTimeLow(d)) {
      out += '<span class="badge badge-price--months">' + months + '달 중 최저가</span>';
    }
    var vsAvg = Number(d.vsAvgPct != null ? d.vsAvgPct : d.usualDiscountRate);
    if (!(isFinite(vsAvg) && vsAvg > 0 && vsAvg < 100)) {
      var avg = Number(ph.avgPrice) || 0;
      var orig = Number(d.originalPrice) || 0;
      var price = Number(d.price) || 0;
      vsAvg = 0;
      if (avg > price && price > 0 && (!orig || Math.abs(avg - orig) > Math.max(1, orig * 0.01))) {
        vsAvg = Math.round((1 - price / avg) * 100);
      }
    }
    if (vsAvg > 0 && vsAvg < 100) {
      out += '<span class="badge badge-price--vsavg">평소보다 -' + Math.round(vsAvg) + '%</span>';
    }
    var cnt = purchaseCountOf(d);
    if (cnt > 0) {
      out += '<span class="badge badge-price--bought">오늘 ' + cnt.toLocaleString('ko-KR') + '건 구매</span>';
    }
    return out;
  }
  function priceBadgesHTML(d) {
    var spans = priceBadgeSpans(d);
    return spans ? '<div class="price-badges">' + spans + '</div>' : '';
  }

  function cardHTML(d) {
    var cat = state.catById[d.category] || { label: d.category };
    var plat = state.platById[d.platform] || { label: d.platform };
    var st = getStatus(d);
    var ptag = primaryTag(d);
    var tm = ptag ? TAG_META[ptag] : null;
    var isBm = state.bookmarks.has(d.id);
    var save = saveAmount(d);
    var url = resolveUrl(d);
    var ph = d.priceHistory || {};
    var pct = Number(ph.changePct) || 0;
    var dir = ph.direction || 'flat';

    var minis = '';
    if (pct > 0 && dir === 'up') minis += '<span class="mini mini--up" title="' + esc(ph.note || '') + '">▲ ' + pct + '% 높음</span>';
    if (pct > 0 && dir !== 'up') minis += '<span class="mini mini--down" title="' + esc(ph.note || '') + '">▼ ' + pct + '% 하락</span>';
    if (d.unitPrice) minis += '<span class="mini">' + esc(d.unitPrice) + '</span>';
    minis += '<span class="mini mini--' + st.tone + '">' + esc(st.label) + '</span>';

    var priceRow = '';
    if (d.originalPrice) {
      priceRow += '<span class="discount">' + d.discountRate + '%</span>';
    }
    priceRow += '<span class="price">' + won(d.price) + '</span>';
    if (d.priceNote) priceRow += '<span class="price-note">' + esc(d.priceNote) + '</span>';

    var metaRow = '';
    if (d.originalPrice) {
      metaRow += '<s>' + won(d.originalPrice) + '</s>';
      if (save > 0) metaRow += '<span class="save">' + won(save) + ' 절약</span>';
    } else {
      metaRow += '<span class="price-note">정가 정보 없음 · 판매처 최종가 확인</span>';
    }

    return '' +
      '<article class="deal-card' + (isBm ? ' is-bookmarked' : '') + (st.ended ? ' is-ended' : '') + '" data-id="' + esc(d.id) + '" tabindex="0" role="button" aria-label="' + esc(d.name) + ' 상세 보기">' +
        '<div class="card-top">' +
          '<span class="badge badge-cat">' + esc(cat.label) + '</span>' +
          '<span class="badge badge-platform" style="--plat: var(--' + esc(d.platform) + ')">' + esc(plat.label) + '</span>' +
          tagsBadges(d, ptag) +
        '</div>' +
        '<button type="button" class="bookmark-btn js-bookmark' + (isBm ? ' is-on' : '') + '" data-id="' + esc(d.id) + '" aria-pressed="' + isBm + '" aria-label="' + (isBm ? '찜 해제' : '찜하기') + '" title="' + (isBm ? '찜 해제' : '찜하기') + '">' + I.heartLine + I.heartFill + '</button>' +
        '<div class="card-thumb" data-cat="' + esc(d.category) + '">' +
          '<span class="thumb-emoji" aria-hidden="true">' + esc(d.emoji || '🛍️') + '</span>' +
          (tm ? '<span class="' + tm.ribbonCls + '">' + esc(tm.ribbon) + '</span>' : '') +
        '</div>' +
        '<h3 class="card-title">' + esc(d.name) + '</h3>' +
        '<p class="card-spec">' + esc(d.brand) + ' · ' + esc(d.spec) + '</p>' +
        '<div class="price-row">' + priceRow + '</div>' +
        '<div class="price-meta">' + metaRow + '</div>' +
        priceBadgesHTML(d) +
        priceChartHTML(d, 'mini') +
        '<div class="mini-row">' + minis + '</div>' +
        '<div class="card-actions">' +
          '<button type="button" class="btn btn-sm btn-outline btn-icon js-share" data-id="' + esc(d.id) + '" aria-label="링크 공유" title="링크 공유">' + I.share + '</button>' +
          '<a class="btn btn-sm btn-hot js-go" href="' + esc(url) + '" target="_blank" rel="' + relOf(d) + '" data-id="' + esc(d.id) + '">딜 보러가기 ' + I.arrow + '</a>' +
        '</div>' +
      '</article>';
  }

  /* ---------- 렌더: 픽 (오늘의 핵심 최저가) ---------- */
  function renderPicks() {
    var wrap = $('#topPicks');
    if (!wrap) return;
    var picks = state.deals.filter(function (d) { return (d.tags || []).indexOf('todayPick') !== -1; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
    wrap.innerHTML = picks.map(function (d, i) {
      var plat = state.platById[d.platform] || { label: d.platform };
      var st = getStatus(d);
      return '<article class="pick" data-id="' + esc(d.id) + '" tabindex="0" role="button" aria-label="' + esc(d.name) + ' 오늘의 픽 상세 보기">' +
        '<span class="pick-rank">#' + (i + 1) + ' 오늘의 픽</span>' +
        '<div class="pick-top">' +
          '<span class="pick-thumb" data-cat="' + esc(d.category) + '" aria-hidden="true">' + esc(d.emoji || '🛍️') + '</span>' +
          '<div><span class="badge badge-platform" style="--plat: var(--' + esc(d.platform) + ')">' + esc(plat.label) + '</span>' +
          (d.originalPrice ? ' <span class="pick-disc">' + d.discountRate + '% ↓</span>' : '') +
          '<div class="pick-spec">' + esc(d.brand) + ' · ' + esc(d.spec) + '</div></div>' +
        '</div>' +
        '<h3 class="pick-name">' + esc(d.name) + '</h3>' +
        '<div class="pick-price-row">' +
          '<span class="pick-price">' + won(d.price) + '</span>' +
          (d.originalPrice ? '<span class="pick-orig">' + won(d.originalPrice) + '</span>' : '') +
          (d.priceNote ? '<span class="price-note">' + esc(d.priceNote) + '</span>' : '') +
        '</div>' +
        priceBadgesHTML(d) +
        priceChartHTML(d, 'mini') +
        '<p class="pick-reason">' + esc(d.summary) + '</p>' +
        '<div class="pick-foot">' +
          '<span class="mini mini--' + st.tone + '">' + esc(st.label) + '</span>' +
          '<span class="pick-more">자세히 보기 →</span>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  /* ---------- 렌더: 오늘 많이 구매한 딜 ----------
     purchaseCount/popularity 데이터가 있으면 그 순서, 없으면 할인율 큰 순 +
     역대 최저가 가산으로 자동 선별한다. 데이터가 없을 때는 섹션 설명에
     선별 기준을 그대로 밝혀 구매 건수처럼 보이지 않게 한다. */
  function renderPopular() {
    var wrap = $('#popularList');
    var section = $('#popularSection');
    if (!wrap || !section) return;
    var alive = state.deals.filter(function (d) { return !getStatus(d).ended; });
    var hasCount = alive.some(function (d) { return purchaseCountOf(d) > 0; });
    var hasPop = alive.some(function (d) { return popularityOf(d) > 0; });
    var list;
    if (hasCount || hasPop) {
      list = alive.slice().sort(function (a, b) {
        return (purchaseCountOf(b) - purchaseCountOf(a)) ||
          (popularityOf(b) - popularityOf(a)) ||
          ((b.discountRate || 0) - (a.discountRate || 0));
      }).slice(0, 5);
    } else {
      list = alive.filter(function (d) { return (d.tags || []).indexOf('todayPick') === -1; })
        .sort(function (a, b) {
          var sa = (a.discountRate || 0) + (isAllTimeLow(a) ? 15 : 0);
          var sb = (b.discountRate || 0) + (isAllTimeLow(b) ? 15 : 0);
          return (sb - sa) || ((b.score || 0) - (a.score || 0)) || (saveAmount(b) - saveAmount(a));
        }).slice(0, 5);
    }
    if (!list.length) { section.hidden = true; return; }
    section.hidden = false;

    var desc = $('#popularDesc');
    if (desc) {
      desc.textContent = hasCount
        ? '오늘 구매 건수가 많은 순서예요. 카드를 누르면 구매 팁과 주의사항이 열립니다.'
        : hasPop
          ? '인기도가 높은 순서예요. 카드를 누르면 구매 팁과 주의사항이 열립니다.'
          : '구매 건수 데이터가 아직 없어, 할인율이 크고 역대 최저가에 가까운 딜부터 골랐어요. 카드를 누르면 구매 팁과 주의사항이 열립니다.';
    }

    wrap.innerHTML = list.map(function (d, i) {
      var plat = state.platById[d.platform] || { label: d.platform };
      var st = getStatus(d);
      return '<li><article class="popular-item" data-id="' + esc(d.id) + '" tabindex="0" role="button" aria-label="' + esc(d.name) + ' 상세 보기">' +
        '<span class="popular-rank" aria-hidden="true">' + (i + 1) + '</span>' +
        '<span class="popular-thumb" data-cat="' + esc(d.category) + '" aria-hidden="true">' + esc(d.emoji || '🛍️') + '</span>' +
        '<div class="popular-main">' +
          '<h3 class="popular-name">' + esc(d.name) + '</h3>' +
          '<p class="popular-spec">' + esc(d.brand) + ' · ' + esc(d.spec) + ' · ' + esc(plat.label) + '</p>' +
          '<div class="popular-badges">' +
            (isAllTimeLow(d) ? '<span class="badge badge-tag--allTimeLow">역대 최저가</span>' : '') +
            priceBadgeSpans(d) +
            '<span class="mini mini--' + st.tone + '">' + esc(st.label) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="popular-price">' +
          (d.originalPrice ? '<span class="popular-disc">' + d.discountRate + '% ↓</span>' : '') +
          '<span class="popular-now">' + won(d.price) + '</span>' +
          (d.originalPrice ? '<s class="popular-orig">' + won(d.originalPrice) + '</s>' : '') +
        '</div>' +
      '</article></li>';
    }).join('');
  }

  /* ---------- 렌더: 통계 ---------- */
  function renderStats() {
    var wrap = $('#heroStats');
    if (!wrap) return;
    var deals = state.deals;
    var lowCount = deals.filter(function (d) { return isAllTimeLow(d); }).length;
    var maxDisc = deals.reduce(function (m, d) { return Math.max(m, Number(d.discountRate) || 0); }, 0);
    var maxDiscDeal = deals.slice().sort(function (a, b) { return (b.discountRate || 0) - (a.discountRate || 0); })[0];
    var maxSave = deals.reduce(function (m, d) { return Math.max(m, saveAmount(d)); }, 0);
    var maxSaveDeal = deals.slice().sort(function (a, b) { return saveAmount(b) - saveAmount(a); })[0];
    var platCount = {};
    deals.forEach(function (d) { platCount[d.platform] = 1; });
    var platN = Object.keys(platCount).length;

    var items = [
      { label: '📡 오늘 포착한 딜', value: deals.length, unit: '개', sub: platN + '개 플랫폼 · ' + deals.length + '개 상품' },
      { label: '🔥 역대 최저가', value: lowCount, unit: '개', sub: '가격 추적 기준 최저가 갱신' },
      { label: '💸 최고 할인율', value: maxDisc, unit: '%', sub: maxDiscDeal ? (maxDiscDeal.name.length > 20 ? maxDiscDeal.name.slice(0, 20) + '…' : maxDiscDeal.name) : '' },
      { label: '🪙 최대 절약액', value: maxSave.toLocaleString('ko-KR'), unit: '원', sub: '한 상품에서 아낄 수 있는 최대 금액' }
    ];
    wrap.innerHTML = items.map(function (it) {
      return '<div class="stat"><div class="stat-label">' + esc(it.label) + '</div>' +
        '<div class="stat-value">' + esc(String(it.value)) + '<small>' + esc(it.unit) + '</small></div>' +
        '<div class="stat-sub">' + esc(it.sub) + '</div></div>';
    }).join('');
  }

  /* ---------- 필터/정렬 ---------- */
  function haystack(d) {
    var cat = state.catById[d.category] || {};
    var plat = state.platById[d.platform] || {};
    var tagWords = (d.tags || []).map(function (t) { return TAG_META[t] ? TAG_META[t].label : t; }).join(' ');
    return [d.name, d.spec, d.brand, cat.label, plat.label, plat.short || '', d.summary, d.unitPrice || '', tagWords].join(' ').toLowerCase();
  }

  function visibleDeals() {
    var qParts = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var list = state.deals.map(function (d) {
      return { d: d, st: getStatus(d) };
    });

    list = list.filter(function (x) {
      var d = x.d;
      if (state.view === 'bookmarks' && !state.bookmarks.has(d.id)) return false;
      if (state.view === 'all' && state.cat !== 'all' && d.category !== state.cat) return false;
      if (state.plat !== 'all' && d.platform !== state.plat) return false;
      if (state.hideEnded && x.st.ended) return false;
      if (qParts.length) {
        var hs = haystack(d);
        for (var i = 0; i < qParts.length; i++) { if (hs.indexOf(qParts[i]) === -1) return false; }
      }
      return true;
    });

    var sort = state.sort;
    list.sort(function (a, b) {
      var da = a.d, db = b.d;
      if (sort === 'deadline') {
        if (a.st.ended !== b.st.ended) return a.st.ended ? 1 : -1;
        if (a.st.endedAt !== b.st.endedAt) return a.st.endedAt - b.st.endedAt;
        return (db.score || 0) - (da.score || 0);
      }
      if (a.st.ended !== b.st.ended) return a.st.ended ? 1 : -1;
      if (sort === 'discount') return ((db.discountRate || 0) - (da.discountRate || 0)) || ((db.score || 0) - (da.score || 0));
      if (sort === 'priceAsc') return (da.price - db.price) || ((db.score || 0) - (da.score || 0));
      if (sort === 'priceDesc') return (db.price - da.price) || ((db.score || 0) - (da.score || 0));
      // recommend
      return ((db.score || 0) - (da.score || 0)) || ((db.discountRate || 0) - (da.discountRate || 0));
    });

    return list.map(function (x) { return x.d; });
  }

  function renderGrid() {
    var grid = $('#dealGrid');
    var empty = $('#emptyState');
    if (!grid) return;
    var list = visibleDeals();

    if (!list.length) {
      grid.innerHTML = '';
      if (empty) {
        empty.hidden = false;
        var h = $('#emptyTitle'), p = $('#emptyDesc');
        if (state.view === 'bookmarks') {
          if (h) h.textContent = '아직 찜한 딜이 없어요';
          if (p) p.textContent = '카드의 ♥ 버튼을 누르면 마음에 드는 딜을 이곳에 모아 볼 수 있습니다.';
        } else {
          if (h) h.textContent = '조건에 맞는 딜이 없습니다';
          if (p) p.textContent = '검색어를 바꾸거나 필터를 초기화해 보세요.';
        }
      }
    } else {
      if (empty) empty.hidden = true;
      var html = '';
      list.forEach(function (d, i) {
        html += cardHTML(d);
        if ((i + 1) % BANNER_AD_EVERY === 0 && i !== list.length - 1) {
          html += '<div class="ad-slot is-infeed" data-ad-slot="INFEED" aria-label="광고"></div>';
        }
      });
      grid.innerHTML = html;
      $all('.ad-slot.is-infeed', grid).forEach(fillAdSlot);
    }

    // 결과 요약
    var countEl = $('#resultsCount');
    if (countEl) {
      var bits = [];
      if (state.view === 'bookmarks') bits.push('찜한 딜');
      else if (state.cat !== 'all') bits.push((state.catById[state.cat] || {}).label || state.cat);
      if (state.plat !== 'all') bits.push((state.platById[state.plat] || {}).label || state.plat);
      if (state.q.trim()) bits.push('“' + state.q.trim() + '” 검색');
      countEl.innerHTML = '총 <b>' + list.length + '</b>개 딜' + (bits.length ? ' · ' + esc(bits.join(' · ')) : '');
    }
    var resetBtn = $('#resetFilters');
    var dirty = state.cat !== 'all' || state.plat !== 'all' || state.q.trim() !== '' || state.view !== 'all' || state.sort !== 'recommend' || state.hideEnded;
    if (resetBtn) resetBtn.hidden = !dirty;
  }

  function render() {
    renderChips();
    renderGrid();
  }

  /* ---------- 찜(localStorage) ---------- */
  function loadBookmarks() {
    var arr = safeStorageGet(CFG.BOOKMARK_STORAGE_KEY || 'priceRadar.bookmarks.v1', []);
    state.bookmarks = new Set(Array.isArray(arr) ? arr : []);
  }
  function persistBookmarks() {
    safeStorageSet(CFG.BOOKMARK_STORAGE_KEY || 'priceRadar.bookmarks.v1', Array.from(state.bookmarks));
  }
  function syncBookmarkButtons(id) {
    var on = state.bookmarks.has(id);
    $all('.js-bookmark[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]').forEach(function (b) {
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
      var lab = on ? '찜 해제' : '찜하기';
      b.setAttribute('aria-label', lab);
      b.setAttribute('title', lab);
      if (b.classList.contains('btn-icon')) b.innerHTML = on ? I.heartFill.replace('class="ico-fill"', '') : I.heartLine.replace('class="ico-line"', '');
    });
    $all('.deal-card[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]').forEach(function (c) {
      c.classList.toggle('is-bookmarked', on);
    });
    // modal footer button
    var mb = $('#modalBookmark');
    if (mb && mb.getAttribute('data-id') === id) {
      mb.classList.toggle('is-on', on);
      mb.setAttribute('aria-pressed', String(on));
      mb.setAttribute('aria-label', on ? '찜 해제' : '찜하기');
      mb.innerHTML = on ? I.heartFill.replace('class="ico-fill"', '') : I.heartLine.replace('class="ico-line"', '');
    }
  }
  function toggleBookmark(id) {
    var deal = byId(id);
    if (!deal) return;
    var added = !state.bookmarks.has(id);
    if (added) state.bookmarks.add(id); else state.bookmarks.delete(id);
    persistBookmarks();
    syncBookmarkButtons(id);
    render();
    PR.toast(added ? '찜한 딜에 저장했습니다 ♥' : '찜을 해제했습니다');
    track(added ? 'add_to_bookmark' : 'remove_bookmark', { item_id: id, item_name: deal.name });
  }

  function byId(id) {
    for (var i = 0; i < state.deals.length; i++) if (state.deals[i].id === id) return state.deals[i];
    return null;
  }

  /* ---------- 공유 ---------- */
  function shareDeal(id) {
    var d = byId(id);
    if (!d) return;
    var url = location.origin + location.pathname + '?deal=' + encodeURIComponent(id);
    var text = d.name + ' — ' + won(d.price) + (d.discountRate ? ' (' + d.discountRate + '% 할인)' : '');
    if (navigator.share) {
      navigator.share({ title: d.name + ' | ' + (CFG.SITE_NAME || '가격레이더'), text: text, url: url })
        .then(function () { track('share', { method: 'native', item_id: id }); })
        .catch(function (err) {
          if (err && err.name === 'AbortError') return;
          PR.copyText(url).then(function () { PR.toast('링크가 복사되었습니다'); });
        });
      return;
    }
    PR.copyText(url).then(function () { PR.toast('링크가 복사되었습니다'); });
    track('share', { method: 'copy', item_id: id });
  }

  /* ---------- 상세 모달 ---------- */
  function modalHTML(d) {
    var cat = state.catById[d.category] || { label: d.category };
    var plat = state.platById[d.platform] || { label: d.platform };
    var st = getStatus(d);
    var ptag = primaryTag(d);
    var isBm = state.bookmarks.has(d.id);
    var save = saveAmount(d);
    var url = resolveUrl(d);
    var ph = d.priceHistory || {};
    var pct = Number(ph.changePct) || 0;
    var dir = ph.direction || 'flat';
    var avg = ph.avgPrice || d.originalPrice || null;
    var low = ph.lowPrice || d.price;

    var trend = '';
    if (pct > 0 && dir === 'up') trend += '<span class="mini mini--up">▲ ' + pct + '% 높음</span>';
    if (pct > 0 && dir !== 'up') trend += '<span class="mini mini--down">▼ ' + pct + '% 하락</span>';
    trend += priceBadgeSpans(d);
    trend += '<span class="mini mini--' + st.tone + '">' + esc(st.label) + '</span>';

    var disclosure;
    if (isAffiliate(d)) {
      disclosure = CFG.COUPANG_DISCLOSURE_TEXT || '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    } else if (d.platform === 'official') {
      disclosure = '공식 요금 안내 페이지로 이동합니다. 요금·조건은 공식 페이지에서 최종 확인하세요.';
    } else {
      disclosure = '외부 판매처로 이동합니다. 표시 가격은 업데이트 시점 기준이며, 결제 전 판매처에서 최종 금액을 확인하세요.';
    }
    if (isAffiliate(d) && CFG.COUPANG_PARTNERS_ENABLED) disclosure = '쿠팡 파트너스 제휴 링크입니다. ' + disclosure;

    var stats = '';
    if (avg) stats += '<div class="pp-stat"><span>평소가·시세</span><b>' + won(avg) + '</b></div>';
    stats += '<div class="pp-stat"><span>역대 최저가</span><b>' + won(low) + '</b></div>';
    stats += '<div class="pp-stat"><span>현재가</span><b>' + won(d.price) + '</b></div>';

    return '' +
      '<div class="modal-handle" aria-hidden="true"></div>' +
      '<div class="modal-head">' +
        '<div class="mh-main">' +
          '<div class="modal-badges">' +
            '<span class="badge badge-cat">' + esc(cat.label) + '</span>' +
            '<span class="badge badge-platform" style="--plat: var(--' + esc(d.platform) + ')">' + esc(plat.label) + '</span>' +
            tagsBadges(d, null) +
          '</div>' +
          '<h3 class="modal-title" id="modalTitle">' + esc(d.name) + '</h3>' +
          '<p class="modal-spec">' + esc(d.brand) + ' · ' + esc(d.spec) + '</p>' +
        '</div>' +
        '<button type="button" class="icon-btn modal-close" id="modalClose" aria-label="상세 닫기">' + I.close + '</button>' +
      '</div>' +
      '<div class="modal-body" id="modalBody">' +
        '<div class="price-panel">' +
          '<div class="pp-main">' +
            (d.originalPrice ? '<span class="pp-discount">' + d.discountRate + '%</span>' : '') +
            '<span class="pp-price">' + won(d.price) + '</span>' +
            (d.originalPrice ? '<s class="pp-orig">' + won(d.originalPrice) + '</s>' : '') +
            (save > 0 ? '<span class="pp-save">' + won(save) + ' 절약</span>' : '') +
            (d.priceNote ? '<span class="price-note">' + esc(d.priceNote) + '</span>' : '') +
          '</div>' +
          (d.unitPrice ? '<div class="unit-price">단위가격 · ' + esc(d.unitPrice) + '</div>' : '') +
          '<div class="pp-stats">' + stats + '</div>' +
          priceChartHTML(d, 'modal') +
          '<div class="pp-trend">' + trend + '<span>' + esc(ph.note || '') + '</span></div>' +
        '</div>' +
        '<div class="modal-section"><h4>🧭 왜 이 딜인가요</h4><p class="modal-summary">' + esc(d.summary) + '</p></div>' +
        '<div class="modal-section"><h4>✅ 구매 팁 체크포인트</h4><ul class="tip-list">' +
          (d.tips || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') +
        '</ul></div>' +
        '<div class="modal-section"><h4>⚠️ 주의사항</h4><ul class="caution-list">' +
          (d.cautions || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') +
        '</ul></div>' +
        '<div class="modal-section"><h4>📊 유사 가격 비교 메모</h4><div class="compare-box">' + esc(d.compare || '') + '</div></div>' +
        '<div class="modal-section ad-slot" data-ad-slot="DETAIL" aria-label="광고"></div>' +
        '<p class="modal-meta">기준 시각: ' + esc(formatUpdated(state.data.meta.updatedAt)) + ' 업데이트 · ' + esc(state.data.meta.dataNotice || '') + '</p>' +
      '</div>' +
      '<div class="modal-foot">' +
        '<div class="mf-actions">' +
          '<a class="btn btn-primary js-go" href="' + esc(url) + '" target="_blank" rel="' + relOf(d) + '" data-id="' + esc(d.id) + '">딜 보러가기 ' + I.arrow + '</a>' +
          '<button type="button" class="btn btn-outline btn-icon js-share" data-id="' + esc(d.id) + '" aria-label="링크 공유" title="링크 공유">' + I.shareFill + '</button>' +
          '<button type="button" class="btn btn-outline btn-icon' + (isBm ? ' is-on' : '') + '" id="modalBookmark" data-id="' + esc(d.id) + '" aria-pressed="' + isBm + '" aria-label="' + (isBm ? '찜 해제' : '찜하기') + '">' + (isBm ? I.heartFill.replace('class="ico-fill"', '') : I.heartLine.replace('class="ico-line"', '')) + '</button>' +
        '</div>' +
        '<p class="mf-disclosure">' + esc(disclosure) + '</p>' +
      '</div>';
  }

  /* meta.updatedAt 은 KST(+09:00) 기준 — 방문자 기기 시간대와 관계없이 KST로 표시 */
  function formatUpdated(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var k = new Date(d.getTime() + 9 * 3600 * 1000);
    return k.getUTCFullYear() + '.' + pad(k.getUTCMonth() + 1) + '.' + pad(k.getUTCDate()) + ' ' + pad(k.getUTCHours()) + ':' + pad(k.getUTCMinutes());
  }

  function openModal(id, opts) {
    var d = byId(id);
    if (!d || !modalEl) return;
    state.modalId = id;
    state.lastFocused = document.activeElement;
    modalEl.innerHTML = modalHTML(d);
    var adEl = modalEl.querySelector('.ad-slot[data-ad-slot="DETAIL"]');
    fillAdSlot(adEl);
    backdrop.hidden = false;
    // next frame → animate in
    requestAnimationFrame(function () { backdrop.classList.add('is-open'); });
    document.body.classList.add('modal-open');
    var closeBtn = modalEl.querySelector('#modalClose');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
    if (!opts || !opts.fromUrl) {
      try {
        var u = new URL(location.href);
        u.searchParams.set('deal', id);
        history.replaceState(null, '', u.toString());
      } catch (e) { /* noop */ }
    }
    track('view_item', { item_id: d.id, item_name: d.name });
  }

  function closeModal() {
    if (!modalEl || backdrop.hidden) return;
    backdrop.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    var id = state.modalId;
    state.modalId = null;
    try {
      var u = new URL(location.href);
      u.searchParams.delete('deal');
      history.replaceState(null, '', u.toString());
    } catch (e) { /* noop */ }
    setTimeout(function () { backdrop.hidden = true; modalEl.innerHTML = ''; }, 220);
    if (state.lastFocused && typeof state.lastFocused.focus === 'function') {
      try { state.lastFocused.focus({ preventScroll: true }); } catch (e2) { /* noop */ }
    }
    if (id) track('close_detail', { item_id: id });
  }

  /* ---------- 이벤트 연결 ---------- */
  var backdrop = null, modalEl = null;

  function onGridClick(e) {
    var go = e.target.closest('.js-go');
    if (go) {
      var gd = byId(go.getAttribute('data-id'));
      track('select_item', { item_id: go.getAttribute('data-id'), item_name: gd ? gd.name : '' });
      return; // 기본 동작(새 창 이동) 유지
    }
    var bm = e.target.closest('.js-bookmark');
    if (bm) { e.preventDefault(); e.stopPropagation(); toggleBookmark(bm.getAttribute('data-id')); return; }
    var sh = e.target.closest('.js-share');
    if (sh) { e.preventDefault(); e.stopPropagation(); shareDeal(sh.getAttribute('data-id')); return; }
    var card = e.target.closest('.deal-card');
    if (card) openModal(card.getAttribute('data-id'));
  }

  function bindEvents() {
    var grid = $('#dealGrid');
    if (grid) {
      grid.addEventListener('click', onGridClick);
      grid.addEventListener('keydown', function (e) {
        if (e.target.classList && e.target.classList.contains('deal-card') && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          openModal(e.target.getAttribute('data-id'));
        }
      });
    }

    var picks = $('#topPicks');
    if (picks) {
      var openPick = function (el) { if (el) openModal(el.getAttribute('data-id')); };
      picks.addEventListener('click', function (e) {
        var p = e.target.closest('.pick');
        if (p) openPick(p);
      });
      picks.addEventListener('keydown', function (e) {
        if (e.target.classList && e.target.classList.contains('pick') && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault(); openPick(e.target);
        }
      });
    }

    var popular = $('#popularList');
    if (popular) {
      popular.addEventListener('click', function (e) {
        var item = e.target.closest('.popular-item');
        if (item) openModal(item.getAttribute('data-id'));
      });
      popular.addEventListener('keydown', function (e) {
        if (e.target.classList && e.target.classList.contains('popular-item') && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault(); openModal(e.target.getAttribute('data-id'));
        }
      });
    }

    // 카테고리 / 찜 탭
    var catWrap = $('#categoryChips');
    if (catWrap) {
      catWrap.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        if (chip.hasAttribute('data-view')) {
          state.view = state.view === 'bookmarks' ? 'all' : 'bookmarks';
          if (state.view === 'bookmarks') { state.cat = 'all'; track('view_bookmarks'); }
        } else {
          state.view = 'all';
          state.cat = chip.getAttribute('data-cat');
        }
        render();
        var dealsEl = $('#deals');
        if (dealsEl && window.scrollY > dealsEl.offsetTop + 200) dealsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    // 플랫폼
    var platWrap = $('#platformChips');
    if (platWrap) {
      platWrap.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        state.plat = chip.getAttribute('data-plat');
        render();
      });
    }
    // 검색
    var input = $('#searchInput');
    var clearBtn = $('#searchClear');
    if (input) {
      var timer = null;
      input.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          state.q = input.value;
          if (clearBtn) clearBtn.hidden = !input.value;
          render();
        }, 110);
      });
      input.addEventListener('search', function () { state.q = input.value; render(); });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (input) { input.value = ''; input.focus(); }
        state.q = '';
        clearBtn.hidden = true;
        render();
      });
    }
    // 정렬
    var sortSel = $('#sortSelect');
    if (sortSel) {
      sortSel.addEventListener('change', function () { state.sort = sortSel.value; render(); });
    }
    // 종료 딜 숨기기
    var hideEnded = $('#hideEnded');
    if (hideEnded) {
      hideEnded.addEventListener('change', function () { state.hideEnded = hideEnded.checked; render(); });
    }
    // 필터 초기화
    var resetBtn = $('#resetFilters');
    if (resetBtn) {
      resetBtn.addEventListener('click', resetAll);
    }
    var emptyReset = $('#emptyReset');
    if (emptyReset) {
      emptyReset.addEventListener('click', function () {
        if (state.view === 'bookmarks') state.view = 'all';
        resetAll();
      });
    }

    // 모달
    backdrop = $('#modalBackdrop');
    modalEl = $('#modal');
    if (backdrop && modalEl) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) closeModal();
      });
      modalEl.addEventListener('click', function (e) {
        if (e.target.closest('#modalClose')) { closeModal(); return; }
        var go = e.target.closest('.js-go');
        if (go) { var gd = byId(go.getAttribute('data-id')); track('select_item', { item_id: go.getAttribute('data-id'), item_name: gd ? gd.name : '' }); return; }
        var sh = e.target.closest('.js-share');
        if (sh) { shareDeal(sh.getAttribute('data-id')); return; }
        var bm = e.target.closest('#modalBookmark');
        if (bm) { toggleBookmark(bm.getAttribute('data-id')); return; }
      });
      document.addEventListener('keydown', function (e) {
        if (backdrop.hidden) return;
        if (e.key === 'Escape') { closeModal(); return; }
        if (e.key === 'Tab') {
          var focusables = $all('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])', modalEl)
            .filter(function (el) { return el.offsetParent !== null; });
          if (!focusables.length) return;
          var first = focusables[0], last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      });
    }
  }

  function resetAll() {
    state.cat = 'all'; state.plat = 'all'; state.view = 'all'; state.q = ''; state.sort = 'recommend'; state.hideEnded = false;
    var input = $('#searchInput'); if (input) input.value = '';
    var clearBtn = $('#searchClear'); if (clearBtn) clearBtn.hidden = true;
    var sortSel = $('#sortSelect'); if (sortSel) sortSel.value = 'recommend';
    var hideEnded = $('#hideEnded'); if (hideEnded) hideEnded.checked = false;
    render();
  }

  /* ---------- 데이터 로드 ---------- */
  function hydrate(data) {
    state.data = data;
    state.deals = data.deals || [];
    (data.categories || []).forEach(function (c) { state.catById[c.id] = c; });
    (data.platforms || []).forEach(function (p) { state.platById[p.id] = p; });

    var meta = data.meta || {};
    var e1 = $('#heroEyebrowText');
    if (e1 && meta.dateLabel) e1.textContent = meta.dateLabel + ' · ' + formatUpdated(meta.updatedAt).slice(-5) + ' 기준 업데이트';
    var e2 = $('#dataNoticeText');
    if (e2 && meta.dataNotice) e2.textContent = meta.dataNotice;
    var e3 = $('#footerUpdated');
    if (e3 && meta.updatedAt) e3.textContent = '데이터 기준: ' + formatUpdated(meta.updatedAt) + ' 업데이트';

    renderStats();
    renderPicks();
    renderPopular();
    render();
  }

  function loadData() {
    var path = CFG.DATA_PATH || 'data/deals.json';
    return fetch(path, { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        hydrate(data);
      })
      .catch(function (err) {
        var grid = $('#dealGrid');
        if (grid) {
          grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1">' +
            '<div class="empty-emoji">📡</div><h3>딜 데이터를 불러오지 못했습니다</h3>' +
            '<p>' + esc(path) + ' 파일을 확인하거나, 로컬 파일(file://)로 열었다면 간단한 로컬 서버로 열어 주세요.<br>' +
            '<code>python3 -m http.server 8000</code> → <code>http://localhost:8000/</code></p></div>';
        }
        var countEl = $('#resultsCount');
        if (countEl) countEl.textContent = '데이터 로드 실패';
        if (window.console) console.error('[가격레이더] deals.json 로드 실패:', err);
      });
  }

  /* ---------- 부트 ---------- */
  function boot() {
    loadBookmarks();
    bindEvents();
    fillStaticAdSlots();
    loadData().then(function () {
      // 딥링크: ?deal=id → 상세 모달 열기 / ?q=검색어 → 검색 상태로 시작
      try {
        var params = new URLSearchParams(location.search);
        var qParam = params.get('q');
        if (qParam) {
          state.q = qParam;
          var inputEl = $('#searchInput');
          if (inputEl) inputEl.value = qParam;
          var clearEl = $('#searchClear');
          if (clearEl) clearEl.hidden = false;
          render();
        }
        var dealId = params.get('deal');
        if (dealId && byId(dealId)) openModal(dealId, { fromUrl: true });
      } catch (e) { /* noop */ }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
