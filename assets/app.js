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
    group: 'all', // 우선 품목 그룹: winter|food|living|other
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
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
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
    allTimeLow: { label: '기록 최저가', badge: 'badge-tag--allTimeLow', ribbon: '🔥 기록 최저가', ribbonCls: 'ribbon' },
    hot: { label: '핫딜', badge: 'badge-tag--hot', ribbon: '오늘의 핫딜', ribbonCls: 'ribbon ribbon--hot' },
    todayPick: { label: '오늘의 픽', badge: 'badge-tag--todayPick', ribbon: '오늘의 픽', ribbonCls: 'ribbon ribbon--pick' },
    watch: { label: '할인 중', badge: 'badge-tag--watch', ribbon: '할인 중', ribbonCls: 'ribbon ribbon--watch' },
    tip: { label: '절약 팁', badge: 'badge-tag--tip', ribbon: '절약 팁', ribbonCls: 'ribbon ribbon--tip' },
    coupon: { label: '쿠폰 중복', badge: 'badge-tag--coupon', ribbon: '쿠폰 중복', ribbonCls: 'ribbon ribbon--pick' }
  };
  var TAG_ORDER = ['allTimeLow', 'todayPick', 'watch', 'hot', 'tip', 'coupon'];

  /* ---------- 상태 계산 ---------- */
  var goalKey = 'priceRadar.goals.v1';
  var goals = new Map();
  var recent = [];
  function readGoals() {
    var rows = safeStorageGet(goalKey, []);
    if (Array.isArray(rows)) goals = new Map(rows.filter(function (r) {
      return Array.isArray(r) && typeof r[0] === 'string' && Number.isSafeInteger(r[1]) && r[1] > 0;
    }));
    try {
      var saved = JSON.parse(sessionStorage.getItem('priceRadar.recent') || '[]');
      if (Array.isArray(saved)) recent = saved.filter(function (id) {return typeof id === 'string';}).slice(0,12);
    } catch (e) { /* session storage unavailable */ }
  }
  function remember(d) {
    recent = [d.id].concat(recent.filter(function (id) { return id !== d.id; })).slice(0,12);
    try { sessionStorage.setItem('priceRadar.recent',JSON.stringify(recent)); } catch (e) { /* memory only */ }
    personalCounts();
  }
  function reached(d) {
    return goals.has(d.id) && !getStatus(d).ended && payable(d) <= goals.get(d.id);
  }
  function personalCounts() {
    var matches = state.deals.filter(reached).length;
    $('#myGoals').textContent = '목표가 ' + state.deals.filter(function (d) {return goals.has(d.id);}).length + (matches ? ' · 도달 ' + matches : '');
    $('#myGoals').classList.toggle('reached', matches > 0);
    $('#myRecent').textContent = '최근 본 상품 ' + recent.filter(byId).length;
    $('#myGoals').setAttribute('aria-pressed',String(state.view === 'goals'));
    $('#myRecent').setAttribute('aria-pressed',String(state.view === 'recent'));
  }
  function goalForm(d) {
    var value = goals.get(d.id);
    return '<form id="goalForm" class="records"><label for="goalPrice"><b>희망 구매가 설정</b></label>' +
      '<p>확인된 배송비를 더한 가격으로 비교합니다. 이 브라우저에서 사이트를 열 때 도달 여부를 확인하세요.</p>' +
      '<div class="goal-row"><input type="number" inputmode="numeric" id="goalPrice" min="1" max="999999999" step="1" required placeholder="목표 금액(원)" value="' + (value || '') + '">' +
      '<button type="submit" class="btn btn-primary btn-sm">저장</button><button type="button" id="goalRemove" class="text-btn"' + (value ? '' : ' hidden') + '>해제</button></div>' +
      '<p role="status" id="goalStatus">' + (value ? goalMessage(d) : '') + '</p></form>';
  }
  function goalMessage(d) {
    if (!goals.has(d.id)) return '목표가를 해제했습니다.';
    return '목표 ' + won(goals.get(d.id)) + ' · ' + (getStatus(d).ended ? '판매 종료' :
      reached(d) ? '목표가 도달' : won(payable(d) - goals.get(d.id)) + ' 더 내려가면 도달');
  }
  function changeGoal(remove) {
    var d = byId(state.modalId);
    var input = $('#goalPrice');
    if (!d || !input) return;
    if (remove) { goals.delete(d.id); input.value = ''; }
    else {
      if (!input.reportValidity()) return;
      goals.set(d.id, input.valueAsNumber);
    }
    var ok = safeStorageSet(goalKey, Array.from(goals.entries()));
    $('#goalRemove').hidden = remove;
    $('#goalStatus').textContent = goalMessage(d) + (ok ? '' : ' 저장이 제한되어 이번 화면에만 반영됩니다.');
    render();
  }
  function personalView(view) {
    var off = state.view === view;
    resetAll();
    state.view = off ? 'all' : view;
    render();
    $('#deals').scrollIntoView();
  }


  var archive = {};
  var closingTimer;
  // Category illustrations are intentionally generic, not seller photos.
  function artwork(d) {
    var shapes = [
      [/헤드폰|이어폰/, 'M10 34V26a22 22 0 0 1 44 0v8M14 29h7v24h-7q-7 0-7-8v-8q0-8 7-8ZM50 29h-7v24h7q7 0 7-8v-8q0-8-7-8Z'],
      [/노트북|키보드/, 'M10 42V12h44v30ZM4 44h56l-5 7H9ZM22 23h20M22 30h12'],
      [/세럼|워시|세제|청결제|클렌저|유연제/, 'M20 24q0-6 8-6h8q8 0 8 6v32H20ZM28 18v-7h8v7M32 11V5h13M20 29h24v17H20ZM29 37h6'],
      [/콜라|라떼|생수|에이드|토레타|주스|닥터페퍼|워터/, 'M26 5h12v8H26ZM27 13v5l-8 10v25q0 5 5 5h16q5 0 5-5V28l-8-10v-5M19 31h26v17H19ZM28 41l8-4'],
      [/우유|두유/, 'M13 23l9-12h23l6 12v32H13ZM22 11V6h23v5M13 23h38M37 55V23l8-12M20 34h10M20 41h6'],
      [/장갑|점퍼|패딩|셔츠/, 'M22 9l10 7 10-7 16 11-8 12-7-4v27H21V28l-7 4-8-12ZM32 16v39'],
      [/화장지/, 'M7 21a20 12 0 1 0 40 0a20 12 0 1 0-40 0M21 21a6 3 0 1 0 12 0a6 3 0 1 0-12 0M7 21v22q0 14 27 12V32M47 21v11l10 14-23 7'],
      [/만두|라면|떡|쌀/, 'M6 30h52Q54 51 32 51T6 30ZM21 55h22M19 23q5-5 0-9M30 23q6-7 0-15M41 23q5-5 0-9'],
      [/시계/, 'M22 17l2-12h16l2 12M22 47l2 12h16l2-12M14 32a18 18 0 1 0 36 0a18 18 0 1 0-36 0M32 21v12l8 4'],
      [/./, 'M7 18l25-12 25 12v28L32 58 7 46ZM7 18l25 12 25-12M32 30v28M20 12l25 12v10']
    ];
    var path = shapes.find(function (entry) { return entry[0].test(d.name); });
    var photo = /^assets\/products\/[\w-]+\.(webp|png|jpe?g)$/i.test(d.image || '') ?
      '<img src="' + esc(d.image) + '" loading="lazy" alt="">' : '';
    return '<span class="product-art" aria-hidden="true"><svg viewBox="0 0 64 64" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="' +
      (path ? path[1] : '') + '"/></svg>' + photo + '</span>';
  }


  function shipping(d) {
    return Number.isFinite(d.shippingFee) && d.shippingFee >= 0 ? d.shippingFee : null;
  }
  function payable(d) { return Number(d.price) + (shipping(d) || 0); }
  function comparable(d) { return d.originalPrice > d.price || (d.priceHistory || {}).avgPrice > d.price; }
  /* 클릭을 떨어뜨리는 부정 문구는 화면에서 걷어낸다. 실제 구매 조건(와우·쿠폰·배송)은 그대로 둔다. */
  function cleanText(t) {
    return String(t || '')
      .replace(/조건 표기 없음\s*\(결제 전 확인\)/g, '')
      .replace(/조건 표기 없음/g, '')
      .replace(/비교 ?자료 부족/g, '')
      .replace(/자료 부족/g, '')
      .replace(/\s*\(조건 확인\)/g, '')
      .replace(/확인일이 오래된 딜은 재확인 필요로 표시합니다\.?/g, '')
      .replace(/재확인 필요/g, '')
      .replace(/\s*·\s*·\s*/g, ' · ')
      .replace(/^[\s·,]+|[\s·,]+$/g, '')
      .trim();
  }
  function condition(d) {
    var note = cleanText(d.priceNote || '').split(' · ').map(function (part) {
      part = part.trim()
        .replace(/회원 등급별 금액 상이 가능/g, '회원 등급별 가격')
        .replace(/색상 옵션별 가격 상이/g, '색상 옵션별 가격')
        .replace(/모델·색상 옵션별 가격 상이/g, '모델·색상 옵션별 가격')
        .replace(/로켓배송 옵션 확인/g, '로켓배송 옵션')
        .replace(/,?\s*무료배송 표기 없음/g, '')
        .trim();
      if (!part) return '';
      if (part === '배송비 결제 전 확인' || part === '배송비 확인') return '상품가 기준';
      if (part === '기한 결제 전 확인' || part === '배송 기간 결제 전 확인') return '';
      return part;
    }).filter(Boolean).join(' · ');
    if (!note && /와우/.test(d.summary || '')) note = /쿠폰/.test(d.summary || '') ? '와우회원 쿠폰 적용가' : '와우회원가';
    if (!note && /쿠폰/.test(d.summary || '')) note = '쿠폰 적용가';
    if (shipping(d) > 0) return '상품 ' + won(d.price) + ' + 배송 ' + won(shipping(d)) + (note ? ' · ' + note : '');
    if (shipping(d) === 0 && note.indexOf('무료배송') === -1) note = note ? note + ' · 무료배송' : '무료배송';
    return note;
  }
  function popularityLabel(d) {
    var pop = String(d.popularity || '').trim();
    return pop && !/^\d+(\.\d+)?$/.test(pop) ? pop : '';
  }
  function usualDrop(d) {
    var avg = Number((d.priceHistory || {}).avgPrice);
    return avg > d.price && (avg !== d.originalPrice || /평균가/.test(d.priceHistory.note || '')) ? Math.round(100 * (1 - d.price / avg)) : 0;
  }
  /* 평소가(avgPrice)가 정가와 다르면 절약액은 평소가 기준으로만 계산한다.
     부풀린 정가 대비 할인율을 앞세우지 않기 위해서다. */
  function avgDiffers(d) {
    var avg = Number((d.priceHistory || {}).avgPrice) || 0;
    var orig = Number(d.originalPrice) || 0;
    return avg > 0 && orig > 0 && Math.abs(avg - orig) > Math.max(1, orig * 0.01);
  }
  function honestSave(d) {
    if (avgDiffers(d)) return Math.max(0, Number(d.priceHistory.avgPrice) - Number(d.price));
    return saveAmount(d);
  }
  function dealLabel(d) {
    var drop = usualDrop(d);
    if (drop >= 5) return '평소보다 ' + drop + '% 저렴';
    var wow = /와우(?:회원)?(?:할인)?가\s*([\d,]+)원/.exec(d.priceNote || '');
    if (wow && Number(wow[1].replace(/,/g, '')) < d.price) return '와우회원 ' + wow[1] + '원';
    if (avgDiffers(d)) return d.unitPrice || '오늘 확인한 특가';
    if (d.discountRate > 0 && d.originalPrice > d.price) return d.discountRate + '% 할인';
    if (d.unitPrice) return d.unitPrice;
    if (shipping(d) === 0) return '무료배송 특가';
    return '오늘 확인한 특가';
  }
  function showHistory(d) {
    var item = archive[d.id];
    var updated = state.data.meta.updatedAt;
    var points = item && Array.isArray(item[2]) && item[0] === d.url && item[1] === d.spec ? item[2].filter(function (p) {
      var age = Date.parse(updated) - Date.parse(p[0]);
      return age > 0 && age <= 90 * 86400000 && Number.isFinite(p[1]) && p[1] > 0;
    }) : [];
    points.push([updated, d.price]);
    var heading = '<section class="records"><h4>가격레이더 게시가 기록</h4>';
    if (points.length < 2) return heading + '<p>오늘 처음 포착한 가격이에요. 다음 갱신부터 흐름이 쌓입니다.</p></section>';
    var values = points.map(function (p) { return p[1]; });
    var min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    var first = Date.parse(points[0][0]), span = Date.parse(updated) - first;
    var line = points.map(function (p) {
      return (6 + 288 * (Date.parse(p[0]) - first) / span) + ',' + (max === min ? 28 : 49 - 42 * (p[1] - min) / (max - min));
    });
    return heading + '<p>' + formatUpdated(points[0][0]).slice(5) + ' – ' + formatUpdated(updated).slice(5) +
      ' · ' + (max === min ? '변동 없음' : '최저 ' + won(min) + ' / 최고 ' + won(max)) + '</p>' +
      '<svg viewBox="0 0 300 56" aria-hidden="true"><polyline fill="none" stroke="currentColor" stroke-width="2" points="' + line.join(' ') + '"/>' +
      line.map(function (xy) { return '<circle fill="currentColor" cx="' + xy.split(',')[0] + '" cy="' + xy.split(',')[1] + '" r="3"/>'; }).join('') +
      '</svg><details><summary>기록 ' + points.length + '건 보기 · 배송비 제외</summary>' +
      points.slice().reverse().map(function (p) { return '<p>' + formatUpdated(p[0]) + '　' + won(p[1]) + '</p>'; }).join('') + '</details></section>';
  }
  function reportLink(d) {
    var body = '상품명 ' + d.name + '\n표시가 ' + won(d.price) + '\n판매처 ' + d.url + '\n확인한 가격 또는 품절 여부 \n\n공개 게시물입니다. 개인정보를 적지 마세요.';
    return '<a class="report" target="_blank" rel="noopener noreferrer" href="https://github.com/ondj2022-cell/price-radar/issues/new?title=' +
      encodeURIComponent('[가격 신고] ' + d.name) + '&amp;body=' + encodeURIComponent(body) + '">가격·품절 신고 ↗</a> <small>GitHub 공개 글 · 로그인 필요 · 개인정보 입력 금지</small>';
  }
  /* 카드별 가격 확인 시점: checkedAt 필드 우선, 없으면 설명 문구의 확인 날짜를 읽는다.
     사이트 갱신 시각(meta.updatedAt)과 섞지 않는다. */
  function checkedAtOf(d) {
    if (d.checkedAt) return String(d.checkedAt);
    var text = ((d.priceHistory || {}).note || '') + ' ' + (d.summary || '');
    var m = /가격 확인:?\s*(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?)/.exec(text) ||
      /(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?)\s*(?:밤\s*)?확인/.exec(text) ||
      /(\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2})?)/.exec(text);
    return m ? m[1] : '';
  }
  function checkedLabel(d) {
    var raw = checkedAtOf(d);
    if (!raw) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(raw);
    if (!m) return '';
    var today = formatUpdated(Date.now());
    var day = m[1] + '.' + m[2] + '.' + m[3];
    if (day === today.slice(0, 10)) return '✅ 오늘' + (m[4] ? ' ' + m[4] + ':' + m[5] : '') + ' 확인';
    var y = new Date(Date.now() - 86400000);
    if (day === formatUpdated(y).slice(0, 10)) return '어제 확인';
    return Number(m[2]) + '/' + Number(m[3]) + ' 확인';
  }
  function checkedAgeDays(d) {
    var raw = checkedAtOf(d);
    var t = Date.parse(raw.length <= 10 ? raw + 'T23:59:59+09:00' : raw.replace(' ', 'T') + (raw.indexOf('+') === -1 ? '+09:00' : ''));
    return isNaN(t) ? Infinity : (Date.now() - t) / 86400000;
  }
  function freshness() {
    var stamp = state.data.meta.updatedAt;
    var mins = Math.floor((Date.now() - Date.parse(stamp)) / 60000);
    var el = $('#heroEyebrowText');
    el.textContent = '사이트 갱신: ' + formatUpdated(stamp) + ' KST · ' + (mins < 0 ? '갱신 시각 확인 필요' : mins < 60 ? mins + '분 전' : mins < 180 ? Math.floor(mins/60) + '시간 전' : '카드별 확인 시각 참고');
    el.parentElement.classList.toggle('stale', mins >= 180 || mins < 0);
  }
  function applyQuickFilters(d, st) {
    return (!$('#under10').checked || payable(d) <= 10000) &&
      (!$('#freeOnly').checked || shipping(d) === 0) &&
      (!$('#lowOnly').checked || isAllTimeLow(d)) &&
      (!$('#todayOnly').checked || (!st.ended && st.endedAt - Date.now() <= 86400000));
  }


  function countdownLabel(t) {
    var left = t - Date.now();
    if (left <= 0) return '마감';
    var mins = Math.floor(left / 60000);
    if (mins < 60) return '⏰ ' + Math.max(1, mins) + '분 남음';
    var hrs = Math.floor(mins / 60);
    return '⏰ ' + hrs + '시간 ' + (mins % 60) + '분 남음';
  }
  function statusMini(st) {
    if (!st.label) return '';
    var attr = st.deadline && st.key === 'today' ? ' data-deadline="' + esc(st.deadline) + '"' : '';
    return '<span class="mini mini--' + st.tone + '"' + attr + '>' + esc(st.label) + '</span>';
  }
  function tickCountdowns() {
    $all('[data-deadline]').forEach(function (el) {
      var t = Date.parse(el.getAttribute('data-deadline'));
      if (!isNaN(t)) el.textContent = countdownLabel(t);
    });
  }
  function getStatus(d) {
    var now = new Date();
    if (d.stock === 'soldout') return { key: 'soldout', label: '품절', tone: 'muted', ended: true, endedAt: Infinity };
    if (d.deadline) {
      var dl = new Date(d.deadline);
      var t = dl.getTime();
      if (!isNaN(t)) {
        if (t < now.getTime()) return { key: 'ended', label: '종료됨', tone: 'muted', ended: true, endedAt: t };
        var left = t - now.getTime();
        if (left <= 86400000) return { key: 'today', label: countdownLabel(t), tone: 'urgent', ended: false, endedAt: t, deadline: d.deadline };
        var days = Math.ceil(left / 86400000);
        if (days <= 3) return { key: 'soon', label: '⏰ D-' + days + ' 마감임박', tone: 'warn', ended: false, endedAt: t, deadline: d.deadline };
        return { key: 'open', label: 'D-' + days + ' 마감', tone: 'normal', ended: false, endedAt: t, deadline: d.deadline };
      }
    }
    if (d.stock === 'low' || d.stock === 'limited') return { key: 'stock', label: '재고 임박', tone: 'warn', ended: false, endedAt: Infinity };
    return { key: 'always', label: '', tone: 'normal', ended: false, endedAt: Infinity };
  }

  /* 기록 최저가: tags뿐 아니라 isAllTimeLow/allTimeLow 필드로도 표시할 수 있다.
     근거 필드가 없으면 배지를 만들지 않는다(거짓 배지 금지). */
  function isAllTimeLow(d) {
    var ph = d.priceHistory || {};
    return (d.tags || []).indexOf('allTimeLow') !== -1 ||
      d.isAllTimeLow === true || d.allTimeLow === true || ph.isAllTimeLow === true;
  }

  function lowLabel(d) {
    var ph = d.priceHistory || {};
    var period = /([0-9]+)일(?: 내)?(?: 와우)? 최저가/.exec((d.summary || '') + ' ' + (ph.note || ''));
    return period ? period[1] + '일 최저가' : '기록 최저가';
  }

  function primaryTag(d) {
    if (isAllTimeLow(d) && comparable(d)) return 'allTimeLow';
    for (var i = 0; i < TAG_ORDER.length; i++) {
      var t = TAG_ORDER[i];
      if (t === 'allTimeLow') continue;
      if (d.tags && d.tags.indexOf(t) !== -1) {
        if (t === 'watch' && !(d.discountRate >= 10 && d.originalPrice > d.price)) continue;
        return t;
      }
    }
    return null;
  }
  function tagLabel(d, t) {
    if (t === 'allTimeLow') return lowLabel(d);
    if (t === 'watch') return d.discountRate >= 10 && d.originalPrice > d.price ? d.discountRate + '% 할인 중' : '';
    return TAG_META[t] ? TAG_META[t].label : t;
  }
  function tagRibbon(d, t) {
    if (t === 'allTimeLow') return TAG_META[t].ribbon;
    if (t === 'watch') return d.discountRate >= 10 && d.originalPrice > d.price ? d.discountRate + '% 할인 중' : '';
    return TAG_META[t] ? TAG_META[t].ribbon : '';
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


  /* ---------- 쿠팡 파트너스 검색 추천 (cp-partners-2027-01-01) ----------
     딜 그리드 인피드(12개마다 1개, 최대 3개)와 상세 모달 하단 박스.
     딜 카드와 구분되게 '광고' 배지와 대가성 문구를 항상 표시한다. */
  var CP_SEARCH_POOLS = {
    all: [
      { emoji: '🧺', title: '생활용품 인기 검색', desc: '세제·휴지·수납 등 자주 사는 생활용품을 검색으로 비교해보세요.', q: '생활용품' },
      { emoji: '🍚', title: '식품 인기 검색', desc: '쌀·라면·간식 등 장보기 품목을 검색으로 확인해보세요.', q: '식품' },
      { emoji: '🔌', title: '가전 인기 검색', desc: '소형가전·주방가전 인기 상품을 검색으로 확인해보세요.', q: '소형가전' }
    ],
    electronics: [
      { emoji: '🔌', title: '소형가전 인기 검색', desc: '생활가전·주방가전을 검색으로 비교해보세요.', q: '소형가전' },
      { emoji: '🍳', title: '주방가전 인기 검색', desc: '에어프라이어·전기포트 등 주방가전을 검색으로 확인해보세요.', q: '주방가전' },
      { emoji: '💻', title: '디지털 기기 인기 검색', desc: '노트북 액세서리·충전기 등 디지털 기기를 검색으로 확인해보세요.', q: '디지털 기기' }
    ],
    'living-food': [
      { emoji: '🧺', title: '생활용품 인기 검색', desc: '세제·휴지·수납 등 자주 사는 생활용품을 검색으로 비교해보세요.', q: '생활용품' },
      { emoji: '🍚', title: '식품 인기 검색', desc: '쌀·라면·간식 등 장보기 품목을 검색으로 확인해보세요.', q: '식품' },
      { emoji: '🧴', title: '생필품 인기 검색', desc: '매일 쓰는 생필품을 검색으로 한 번에 확인해보세요.', q: '생필품' }
    ],
    'beauty-health': [
      { emoji: '💄', title: '뷰티 인기 검색', desc: '스킨케어·메이크업 인기 상품을 검색으로 확인해보세요.', q: '뷰티' },
      { emoji: '🧴', title: '건강용품 인기 검색', desc: '생활 건강용품을 검색으로 비교해보세요.', q: '건강용품' },
      { emoji: '🪥', title: '생활 건강 인기 검색', desc: '구강·위생용품 등 매일 쓰는 품목을 검색으로 확인해보세요.', q: '생활 건강' }
    ],
    'fashion-life': [
      { emoji: '👕', title: '패션 인기 검색', desc: '의류·잡화 인기 상품을 검색으로 확인해보세요.', q: '패션' },
      { emoji: '🧦', title: '생활 패션 인기 검색', desc: '양말·속옷 등 자주 사는 품목을 검색으로 비교해보세요.', q: '생활 패션' },
      { emoji: '🧺', title: '생활용품 인기 검색', desc: '수납·청소 등 집안 생활용품을 검색으로 확인해보세요.', q: '생활용품' }
    ]
  };
  function cpPool(cat) { return CP_SEARCH_POOLS[cat] || CP_SEARCH_POOLS.all; }
  function cpSearchUrl(q) {
    return 'https://www.coupang.com/np/search?q=' + encodeURIComponent(q) +
      '&lptag=' + encodeURIComponent(CFG.COUPANG_PARTNERS_TAG || 'AF9746612');
  }
  function cpDisclosureHTML() {
    return '<p class="cp-disclosure partners-disclosure">' +
      esc(CFG.COUPANG_DISCLOSURE_TEXT || '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.') + '</p>';
  }
  function cpEnabled() { return !!(CFG.COUPANG_PARTNERS_ENABLED && CFG.COUPANG_PARTNERS_TAG); }
  function cpInfeedHTML(idx) {
    if (!cpEnabled()) return '';
    var pool = cpPool(state.cat);
    var it = pool[idx % pool.length];
    return '<article class="cp-infeed" aria-label="광고 · ' + esc(it.title) + '">' +
      '<div class="card-top"><span class="badge badge-ad">광고</span>' +
      '<span class="badge badge-cat">쿠팡 파트너스 추천</span></div>' +
      '<div class="cp-infeed-emoji" aria-hidden="true">' + it.emoji + '</div>' +
      '<h3 class="card-title">' + esc(it.title) + '</h3>' +
      '<p class="card-spec cp-infeed-desc">' + esc(it.desc) + ' 딜이 아닌 쿠팡 검색 결과로 이동합니다.</p>' +
      cpDisclosureHTML() +
      '<div class="card-actions"><a class="btn btn-sm btn-hot cp-go" href="' + esc(cpSearchUrl(it.q)) +
      '" target="_blank" rel="noopener sponsored">쿠팡에서 검색하기 ↗</a></div></article>';
  }
  function cpModalBoxHTML(d) {
    if (!cpEnabled()) return '';
    var rows = cpPool(d.category).slice(0, 3).map(function (it) {
      return '<a class="cp-item" href="' + esc(cpSearchUrl(it.q)) + '" target="_blank" rel="noopener sponsored">' +
        '<span class="cp-emoji" aria-hidden="true">' + it.emoji + '</span>' +
        '<span class="cp-main"><b>' + esc(it.title) + '</b><small>' + esc(it.desc) + '</small></span>' +
        '<span class="cp-item-go">쿠팡에서 보기 ↗</span></a>';
    }).join('');
    return '<div class="cp-box" aria-label="광고 · 함께 보면 좋은 검색">' +
      '<div class="cp-head"><span class="badge badge-ad">광고</span><h4>함께 보면 좋은 검색</h4></div>' +
      '<div class="cp-list">' + rows + '</div>' + cpDisclosureHTML() + '</div>';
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
      var lbl = (orig && avg) ? '비교가' : (avg ? '평소가' : '정가');
      bases.push({ key: 'base', label: lbl, value: v });
    }
    if (!bases.length) return null;
    var bars = bases.concat([{ key: 'now', label: '현재가', value: cur }]);
    var max = 0, ref = null;
    bars.forEach(function (b) { if (b.value > max) max = b.value; });
    bases.forEach(function (b) { if (b.key === 'avg') ref = b; else if (!ref) ref = b; });
    var diff = ref.value - cur;
    var pct = ref.value > 0 ? Math.round(Math.abs(diff) / ref.value * 100) : 0;
    return { bars: bars, max: max, ref: ref, diff: diff, pct: pct, cur: cur };
  }

  function priceChartHTML(d, variant) {
    if (!comparable(d) || shipping(d)) return '';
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
      } else if (Math.abs(c.diff) <= c.ref.value * 0.01) {
        foot = '<div class="pc-foot"><span class="pc-pct">' + esc(c.ref.label) + ' 수준의 가격</span></div>';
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
    return '';
  }

  function fillAdSlot(el) {
    if (!el) return;
    var key = el.getAttribute('data-ad-slot');
    var slots = CFG.ADSENSE_SLOTS || {};
    var live = !!(CFG.ADSENSE_CLIENT_ID && slots[key]);
    el.hidden = !live;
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
    if (!catWrap || !platWrap || !state.data) return;

    var countAll = state.deals.length;
    var catCounts = {};
    state.deals.forEach(function (d) { catCounts[d.category] = (catCounts[d.category] || 0) + 1; });

    var catHtml = '';
    catHtml += '<button type="button" class="chip chip--bookmark' + (state.view === 'bookmarks' ? ' is-active' : '') + '" data-view="bookmarks" role="tab" aria-selected="' + (state.view === 'bookmarks') + '">' +
      '<span class="heart-ico" aria-hidden="true">♥</span> 찜한 딜 <span class="chip-count">' + state.deals.filter(function (item) { return state.bookmarks.has(item.id); }).length + '</span></button>';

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

    var groupWrap = $('#groupChips');
    if (groupWrap) {
      var groupCounts = { all: state.deals.length, winter: 0, food: 0, living: 0 };
      state.deals.forEach(function (d) { var g = priorityGroup(d); if (groupCounts[g] != null) groupCounts[g]++; });
      var groupOrder = [
        { id: 'all', label: '우선 품목 전체', emoji: '⭐' },
        { id: 'winter', label: GROUP_META.winter.label, emoji: GROUP_META.winter.emoji },
        { id: 'food', label: GROUP_META.food.label, emoji: GROUP_META.food.emoji },
        { id: 'living', label: GROUP_META.living.label, emoji: GROUP_META.living.emoji }
      ];
      groupWrap.innerHTML = groupOrder.map(function (g) {
        var active = state.group === g.id;
        return '<button type="button" class="chip chip--group' + (active ? ' is-active' : '') + '" data-group="' + g.id + '" aria-pressed="' + active + '">' +
          '<span aria-hidden="true">' + g.emoji + '</span> ' + esc(g.label) + ' <span class="chip-count">' + groupCounts[g.id] + '</span></button>';
      }).join('');
    }
  }

  /* ---------- 렌더: 카드 ---------- */
  function tagsBadges(d, exclude) {
    var html = (d.tags || []).filter(function (t) { return t !== exclude && TAG_META[t] && tagLabel(d, t) && (t !== 'allTimeLow' || comparable(d)); })
      .map(function (t) { return '<span class="badge ' + TAG_META[t].badge + '">' + esc(tagLabel(d, t)) + '</span>'; })
      .join('');
    if (exclude !== 'allTimeLow' && isAllTimeLow(d) && comparable(d) && (d.tags || []).indexOf('allTimeLow') === -1) {
      html = '<span class="badge badge-tag--allTimeLow">' + esc(lowLabel(d)) + '</span>' + html;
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

  /* ---------- 우선 배치: 판매 인기 품목 그룹 ----------
     식품·생활용품은 늘, 온열·방한은 겨울(11~2월)에 가중치를 크게 줘
     첫 화면 추천·인기 목록·기본 정렬에서 먼저 보이게 한다.
     데이터 파일이 시간마다 갱신돼도 유지되도록 이름·규격 키워드로 판정한다. */
  var GROUP_META = {
    winter: { label: '겨울 온열·방한', emoji: '❄️', cls: 'badge-group--winter' },
    food: { label: '식품', emoji: '🍚', cls: 'badge-group--food' },
    living: { label: '생활용품', emoji: '🧺', cls: 'badge-group--living' },
    other: { label: '기타', emoji: '📦', cls: 'badge-group--other' }
  };
  var GROUP_KEYWORDS = {
    winter: ['핫팩','전기요','온수매트','전기매트','전기장판','탄소매트','카본매트','온열','넥워머','방한','패딩','기모','수면양말','장갑','귀마개','바라클라바','히터','온풍기','컨벡터','전기담요','목도리','점퍼','비니','털모자','방한화','손난로','찜질'],
    food: ['만두','콜라','라면','햅쌀','백미','도시락김','김치','우유','바나나','떡볶이','커피','이온음료','레몬주스','토마토주스','자몽에이드','딸기쨈','머스타드','소시지','초코','버터링','신짱','크런키','밀카','콜라비','떡국떡','토닉워터','두유','탄산','과자','시리얼','카레','치킨너겟','분유','햄','참치','오트밀','음료','라떼','피자','감자'],
    living: ['물티슈','화장지','세제','생수','섬유유연제','수세미','청소','휴지','키친타월','칫솔','치약','생리대','기저귀','렌즈세정액','설거지','리빙박스','수납함','수납박스','롤팬','프라이팬','팬 세트','냄비','주방','전자레인지','텀블러','의자','선반','청소솔','세정티슈','고무장갑']
  };
  function priorityGroup(d) {
    if (d.priorityGroup && GROUP_META[d.priorityGroup]) return d.priorityGroup;
    var text = ((d.name || '') + ' ' + (d.spec || '')).toLowerCase();
    var order = ['winter', 'food', 'living'];
    for (var i = 0; i < order.length; i++) {
      var words = GROUP_KEYWORDS[order[i]];
      for (var j = 0; j < words.length; j++) if (text.indexOf(words[j]) !== -1) return order[i];
    }
    return 'other';
  }
  function isWinterSeason() {
    var m = new Date().getMonth() + 1;
    return m >= 11 || m <= 2;
  }
  function groupWeight(d) {
    var g = priorityGroup(d);
    if (g === 'winter') return isWinterSeason() ? 30 : 8;
    if (g === 'food') return 22;
    if (g === 'living') return 18;
    return 0;
  }
  function popularityBonus(d) {
    var bonus = 0;
    if (purchaseCountOf(d) > 0) bonus += 8;
    var pop = String(d.popularity || '');
    if (/만\s*명|만명/.test(pop)) bonus += 8;
    else if (/구매평|상품평|리뷰/.test(pop)) bonus += 6;
    else if (/인기/.test(pop)) bonus += 5;
    else if (/골드박스/.test(pop)) bonus += 4;
    var n = popularityOf(d);
    if (n > 0) bonus += Math.min(10, n / 10);
    return bonus;
  }
  /* 우선 배치 점수: 기본 점수 + 품목 그룹 가중치 + 실제 인기 지표 보너스 */
  function priorityScore(d) {
    return (Number(d.score) || 0) + groupWeight(d) + popularityBonus(d) +
      ((d.tags || []).indexOf('todayPick') !== -1 ? 4 : 0);
  }
  function byPriority(a, b) {
    return (priorityScore(b) - priorityScore(a)) || (checkedAgeDays(a) - checkedAgeDays(b));
  }
  function groupBadge(d) {
    var g = priorityGroup(d);
    if (g === 'other') return '';
    var meta = GROUP_META[g];
    return '<span class="badge badge-group ' + meta.cls + '">' + meta.emoji + ' ' + esc(meta.label) + '</span>';
  }
  /* 추천 3칸: 겨울 온열·방한 / 식품 / 생활용품에서 한 개씩 먼저 뽑아
     인기 품목이 첫 화면에 골고루 보이게 하고, 모자라면 우선 점수순으로 채운다. */
  function pickDeals(alive) {
    var sorted = alive.slice().sort(byPriority);
    var picks = [];
    ['winter', 'food', 'living'].forEach(function (g) {
      var found = sorted.filter(function (d) { return priorityGroup(d) === g && picks.indexOf(d) === -1; })[0];
      if (found) picks.push(found);
    });
    sorted.forEach(function (d) {
      if (picks.length < 3 && picks.indexOf(d) === -1) picks.push(d);
    });
    return picks.slice(0, 3).sort(byPriority);
  }

  /* 가격 배지: 근거 필드가 있을 때만 표시한다.
     - lowestInMonths(또는 priceHistory.lowestInMonths): "N달 중 최저가"
     - vsAvgPct / usualDiscountRate: "평소보다 -XX%"
       (없으면 평소가 avgPrice가 정가와 실제로 다를 때만 계산 — 정가와 같으면 할인율과 중복이라 표시하지 않음)
     - purchaseCount: "오늘 N건 구매"
     기록 최저가는 카드 리본·태그 배지로 이미 표시되므로 여기서 중복하지 않는다. */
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
    if (vsAvg > 0 && vsAvg < 100 && !usualDrop(d)) {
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
    var save = honestSave(d);
    var url = resolveUrl(d);
    var minis = '';
    if (goals.has(d.id)) minis += '<span class="mini mini--down">' + (reached(d) ? '목표가 도달' : '목표 ' + won(goals.get(d.id))) + '</span>';
    if (checkedLabel(d)) minis += '<span class="mini mini--checked">' + esc(checkedLabel(d)) + '</span>';
    if (d.unitPrice && dealLabel(d) !== d.unitPrice) minis += '<span class="mini mini--unit">' + esc(d.unitPrice) + '</span>';
    if (typeof d.popularity === 'string' && d.popularity) minis += '<span class="mini mini--pop">⭐ ' + esc(d.popularity) + '</span>';
    minis += statusMini(st);

    var priceRow = '<span class="basis">' + dealLabel(d) + '</span>';
    if (save > 0) priceRow += '<span class="save-pill">−' + won(save) + '</span>';
    priceRow += '<span class="price">' + won(payable(d)) + '</span>';
    if (condition(d)) priceRow += '<span class="price-note">' + esc(condition(d)) + '</span>';

    var metaRow = '';
    if (save > 0 && !shipping(d)) metaRow = '비교가 <s>' + won(d.originalPrice) + '</s>';
    return '' +
      '<article class="deal-card' + (isBm ? ' is-bookmarked' : '') + (st.ended ? ' is-ended' : '') + '" data-id="' + esc(d.id) + '" tabindex="0" role="button" aria-label="' + esc(d.name) + ' 상세 보기">' +
        '<div class="card-top">' +
          '<span class="badge badge-cat">' + esc(cat.label) + '</span>' + groupBadge(d) +
          '<span class="badge badge-platform" style="--plat: var(--' + esc(d.platform) + ')">' + esc(plat.label) + '</span>' +
          tagsBadges(d, ptag) +
        '</div>' +
        '<button type="button" class="bookmark-btn js-bookmark' + (isBm ? ' is-on' : '') + '" data-id="' + esc(d.id) + '" aria-pressed="' + isBm + '" aria-label="' + (isBm ? '찜 해제' : '찜하기') + '" title="' + (isBm ? '찜 해제' : '찜하기') + '">' + I.heartLine + I.heartFill + '</button>' +
        '<div class="card-thumb" data-cat="' + esc(d.category) + '">' +
          artwork(d) +
          (tm && tagRibbon(d, ptag) ? '<span class="' + tm.ribbonCls + '">' + esc(tagRibbon(d, ptag)) + '</span>' : '') +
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
          '<a class="btn btn-sm btn-hot js-go" href="' + esc(url) + '" target="_blank" rel="' + relOf(d) + '" data-id="' + esc(d.id) + '">' + esc(plat.label) + '에서 가격 보기 ' + I.arrow + '</a>' +
        '</div>' +
      '</article>';
  }

  /* ---------- 렌더: 픽 (오늘의 핵심 최저가) ---------- */
  function renderPicks() {
    var wrap = $('#topPicks');
    if (!wrap) return;
    var alive = state.deals.filter(function (d) { return !getStatus(d).ended && (comparable(d) || d.unitPrice || popularityLabel(d)) && checkedAgeDays(d) <= 2; });
    var picks = pickDeals(alive);
    wrap.closest('section').hidden = !picks.length;
    wrap.innerHTML = picks.map(function (d, i) {
      var plat = state.platById[d.platform] || { label: d.platform };
      var st = getStatus(d);
      return '<article class="pick" data-id="' + esc(d.id) + '" tabindex="0" role="button" aria-label="' + esc(d.name) + ' 오늘의 픽 상세 보기">' +
        '<span class="pick-rank">#' + (i + 1) + ' ' + GROUP_META[priorityGroup(d)].emoji + ' ' + esc(GROUP_META[priorityGroup(d)].label) + '</span>' +
        '<div class="pick-top">' +
          '<span class="pick-thumb" data-cat="' + esc(d.category) + '" aria-hidden="true">' + artwork(d) + '</span>' +
          '<div><span class="badge badge-platform" style="--plat: var(--' + esc(d.platform) + ')">' + esc(plat.label) + '</span>' +
          ' <span class="pick-disc">' + esc(dealLabel(d)) + '</span>' +
          '<div class="pick-spec">' + esc(d.brand) + ' · ' + esc(d.spec) + '</div></div>' +
        '</div>' +
        '<h3 class="pick-name">' + esc(d.name) + '</h3>' +
        '<div class="pick-price-row">' +
          '<span class="pick-price">' + won(payable(d)) + '</span>' +
          (honestSave(d) > 0 ? '<span class="save-pill">−' + won(honestSave(d)) + '</span>' : '') +
          (d.originalPrice ? '<span class="pick-orig">' + won(d.originalPrice) + '</span>' : '') +
          (condition(d) ? '<span class="price-note">' + esc(condition(d)) + '</span>' : '') +
        '</div>' +
        priceBadgesHTML(d) +
        priceChartHTML(d, 'mini') +
        '<p class="pick-reason">' + esc(cleanText(d.summary)) + '</p>' +
        (typeof d.popularity === 'string' && d.popularity ? '<p class="pick-pop">⭐ ' + esc(d.popularity) + '</p>' : '') +
        '<div class="pick-foot">' +
          statusMini(st) +
          (checkedLabel(d) ? '<span class="mini mini--checked">' + esc(checkedLabel(d)) + '</span>' : '') +
          '<span class="pick-more">왜 싼지 보기 →</span>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  /* ---------- 렌더: 오늘 많이 구매한 딜 ----------
     purchaseCount/popularity 데이터가 있으면 그 순서, 없으면 할인율 큰 순 +
     기록 최저가 가산으로 자동 선별한다. 데이터가 없을 때는 섹션 설명에
     선별 기준을 그대로 밝혀 구매 건수처럼 보이지 않게 한다. */
  function listItemHTML(d, i) {
    var plat = state.platById[d.platform] || { label: d.platform };
    var st = getStatus(d);
    return '<li><article class="popular-item" data-id="' + esc(d.id) + '" tabindex="0" role="button" aria-label="' + esc(d.name) + ' 상세 보기">' +
      '<span class="popular-rank" aria-hidden="true">' + (i + 1) + '</span>' +
      '<span class="popular-thumb" data-cat="' + esc(d.category) + '" aria-hidden="true">' + artwork(d) + '</span>' +
      '<div class="popular-main">' +
        '<h3 class="popular-name">' + esc(d.name) + '</h3>' +
        '<p class="popular-spec">' + esc(d.brand) + ' · ' + esc(d.spec) + ' · ' + esc(plat.label) +
          (typeof d.popularity === 'string' && d.popularity ? ' · ⭐ ' + esc(d.popularity) : '') + '</p>' +
        '<div class="popular-badges">' + groupBadge(d) +
          (isAllTimeLow(d) ? '<span class="badge badge-tag--allTimeLow">' + esc(lowLabel(d)) + '</span>' : '') +
          priceBadgeSpans(d) +
          statusMini(st) +
          (checkedLabel(d) ? '<span class="mini mini--checked">' + esc(checkedLabel(d)) + '</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="popular-price">' +
        '<span class="popular-disc">' + esc(dealLabel(d)) + '</span>' +
        '<span class="popular-now">' + won(payable(d)) + '</span>' +
        (!shipping(d) && d.originalPrice ? '<s class="popular-orig">' + won(d.originalPrice) + '</s>' : '') +
      '</div>' +
    '</article></li>';
  }

  function renderPopular() {
    var wrap = $('#popularList');
    var section = $('#popularSection');
    if (!wrap || !section) return;
    var alive = state.deals.filter(function (d) { return !getStatus(d).ended && (comparable(d) || d.unitPrice || popularityLabel(d)) && checkedAgeDays(d) <= 2; });
    var pickIds = pickDeals(alive).map(function (d) { return d.id; });
    var list = alive.filter(function (d) { return pickIds.indexOf(d.id) === -1; })
      .sort(byPriority).slice(0, 6);
    if (!list.length) { section.hidden = true; return; }
    section.hidden = false;
    $('#popularTitle').textContent = '🔥 지금 많이 찾는 인기 품목';
    var desc = $('#popularDesc');
    if (desc) {
      desc.textContent = (isWinterSeason() ? '겨울 온열·방한, ' : '') +
        '식품·생활용품처럼 자주 사는 품목을 먼저 보여줘요. 구매 건수·상품평 같은 인기 지표가 있으면 함께 반영합니다.';
    }
    wrap.innerHTML = list.map(listItemHTML).join('');
  }

  /* ---------- 겨울 온열·방한 섹션 ---------- */
  function renderSeason() {
    var wrap = $('#seasonList');
    var section = $('#seasonSection');
    if (!wrap || !section) return;
    if (!isWinterSeason()) { section.hidden = true; return; }
    var list = state.deals.filter(function (d) {
      return !getStatus(d).ended && priorityGroup(d) === 'winter'; // 할인 없는 겨울 품목도 시즌 섹션에는 보여준다
    }).sort(function (a, b) {
      var sa = priorityScore(a) - (checkedAgeDays(a) > 2 ? 100 : 0);
      var sb = priorityScore(b) - (checkedAgeDays(b) > 2 ? 100 : 0);
      return sb - sa;
    }).slice(0, 6);
    if (!list.length) { section.hidden = true; return; }
    section.hidden = false;
    wrap.innerHTML = list.map(listItemHTML).join('');
  }

  /* ---------- 오늘 기준 요약 (첫 화면) ---------- */
  function renderTodayStrip() {
    var wrap = $('#todayStrip');
    if (!wrap) return;
    var now = Date.now();
    var today = formatUpdated(now).slice(0, 10);
    var alive = state.deals.filter(function (d) { return !getStatus(d).ended; });
    var soon = alive.filter(function (d) { return getStatus(d).endedAt - now <= 86400000; }).length;
    var checkedToday = alive.filter(function (d) { return formatUpdated(checkedAtOf(d)).slice(0, 10) === today; }).length;
    var maxDisc = alive.reduce(function (m, d) { return Math.max(m, Number(d.discountRate) || 0); }, 0);
    var under10 = alive.filter(function (d) { return payable(d) <= 10000; }).length;
    wrap.innerHTML =
      '<button type="button" class="today-chip today-chip--hot" id="todaySoon">⏰ 24시간 내 마감 <b>' + soon + '개</b></button>' +
      '<button type="button" class="today-chip" id="todayDisc">🔥 최대 <b>' + maxDisc + '% 할인</b>부터 보기</button>' +
      '<button type="button" class="today-chip" id="todayUnder">💸 1만원 이하 <b>' + under10 + '개</b></button>' +
      '<span class="today-chip">✅ 오늘 가격 확인 <b>' + checkedToday + '개</b></span>';
    var goDeals = function () { var sec = $('#deals'); if (sec) sec.scrollIntoView({ behavior: 'smooth' }); };
    var btn = $('#todaySoon');
    if (btn) btn.addEventListener('click', function () {
      var box = $('#todayOnly'); if (box) box.checked = true;
      render(); goDeals();
    });
    var discBtn = $('#todayDisc');
    if (discBtn) discBtn.addEventListener('click', function () {
      state.sort = 'discount';
      var sel = $('#sortSelect'); if (sel) sel.value = 'discount';
      render(); goDeals();
    });
    var underBtn = $('#todayUnder');
    if (underBtn) underBtn.addEventListener('click', function () {
      var box = $('#under10'); if (box) box.checked = true;
      render(); goDeals();
    });
  }
  function shareSite() {
    var url = location.origin + location.pathname;
    var text = '가격레이더 — 오늘의 쿠팡·네이버 핫딜·최저가';
    if (navigator.share) {
      navigator.share({ title: text, text: text, url: url }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        PR.copyText(url).then(function (ok) { PR.toast(ok === false ? '복사하지 못했습니다.' : '링크가 복사되었습니다'); });
      });
      return;
    }
    PR.copyText(url).then(function (ok) { PR.toast(ok === false ? '복사하지 못했습니다.' : '링크가 복사되었습니다'); });
  }

  /* ---------- 렌더: 통계 ---------- */
  /* 인기 검색어 칩: 실제 딜이 있는 키워드만 건수와 함께 보여줘 바로 눌러 찾게 한다. */
  function renderKeywordChips() {
    var wrap = $('#keywordChips');
    if (!wrap) return;
    var words = ['핫팩', '전기요', '생수', '라면', '물티슈', '세제', '커피', '휴지', '쌀', '샴푸', '넥워머', '콜라'];
    var alive = state.deals.filter(function (d) { return !getStatus(d).ended; });
    var chips = words.map(function (w) {
      var n = alive.filter(function (d) { return (d.name + ' ' + d.spec).indexOf(w) !== -1; }).length;
      return n ? '<button type="button" class="kw-chip" data-kw="' + esc(w) + '">' + esc(w) + ' <b>' + n + '</b></button>' : '';
    }).join('');
    wrap.innerHTML = chips ? '<span class="kw-label">많이 찾는 품목</span>' + chips : '';
  }
  function renderStats() {
    var wrap = $('#heroStats');
    if (!wrap) return;
    var deals = state.deals.filter(function(d){ return !getStatus(d).ended; });
    var lowCount = deals.filter(function (d) { return isAllTimeLow(d); }).length;
    var maxDisc = deals.reduce(function (m, d) { return Math.max(m, Number(d.discountRate) || 0); }, 0);
    var maxDiscDeal = deals.slice().sort(function (a, b) { return (b.discountRate || 0) - (a.discountRate || 0); })[0];
    var maxSave = deals.reduce(function (m, d) { return Math.max(m, honestSave(d)); }, 0);
    var platCount = {};
    deals.forEach(function (d) { platCount[d.platform] = 1; });
    var platN = Object.keys(platCount).length;

    var items = [
      { label: '📡 진행 중인 딜', value: deals.length, unit: '개', sub: platN + '개 플랫폼 · ' + deals.length + '개 상품' },
      { label: '🔥 기록 최저가', value: lowCount, unit: '개', sub: '상품별 추적 기간 기준' },
      { label: '💸 비교가 기준 최대 할인', value: maxDisc, unit: '%', sub: maxDiscDeal ? (maxDiscDeal.name.length > 20 ? maxDiscDeal.name.slice(0, 20) + '…' : maxDiscDeal.name) : '' },
      { label: '🪙 상품가 최대 차액', value: maxSave.toLocaleString('ko-KR'), unit: '원', sub: '배송비 제외 · 비교가 기준' }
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
    var tagWords = (d.tags || []).map(function (t) { return tagLabel(d, t); }).join(' ');
    return [d.name, d.spec, d.brand, cat.label, GROUP_META[priorityGroup(d)].label, plat.label, plat.short || '', d.summary, condition(d), d.unitPrice || '', tagWords, isAllTimeLow(d) ? lowLabel(d) + ' 역대 최저가' : ''].join(' ').toLowerCase();
  }

  function visibleDeals() {
    var qParts = state.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var list = state.deals.map(function (d) {
      return { d: d, st: getStatus(d) };
    });

    list = list.filter(function (x) {
      var d = x.d;
      if (state.view === 'recent' && recent.indexOf(d.id) < 0) return false;
      if (state.view === 'goals' && !goals.has(d.id)) return false;
      if (state.view === 'bookmarks' && !state.bookmarks.has(d.id)) return false;
      if (state.view === 'all' && state.cat !== 'all' && d.category !== state.cat) return false;
      if (state.group !== 'all' && priorityGroup(d) !== state.group) return false;
      if (state.plat !== 'all' && d.platform !== state.plat) return false;
      if (!applyQuickFilters(d, x.st)) return false;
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
      if (sort === 'recommend' && state.view === 'recent') return recent.indexOf(da.id) - recent.indexOf(db.id);
      if (sort === 'recommend' && state.view === 'goals' && reached(da) !== reached(db)) return reached(da) ? -1 : 1;
      if (sort === 'deadline') {
        if (a.st.ended !== b.st.ended) return a.st.ended ? 1 : -1;
        if (a.st.endedAt !== b.st.endedAt) return a.st.endedAt - b.st.endedAt;
        return (db.score || 0) - (da.score || 0);
      }
      if (a.st.ended !== b.st.ended) return a.st.ended ? 1 : -1;
      if (sort === 'usual') return usualDrop(db) - usualDrop(da);
      if (sort === 'save') return (honestSave(db) - honestSave(da)) || ((db.discountRate || 0) - (da.discountRate || 0));
      if (sort === 'discount') return ((shipping(db) ? 0 : db.discountRate || 0) - (shipping(da) ? 0 : da.discountRate || 0)) || ((db.score || 0) - (da.score || 0));
      if (sort === 'priceAsc') return (payable(da) - payable(db)) || ((db.score || 0) - (da.score || 0));
      if (sort === 'priceDesc') return (payable(db) - payable(da)) || ((db.score || 0) - (da.score || 0));
      // recommend: 인기 품목(겨울 온열·방한/식품/생활용품) 우선, 확인일 2일 초과는 뒤로
      var sa = priorityScore(da) - (checkedAgeDays(da) > 2 ? 100 : 0);
      var sb = priorityScore(db) - (checkedAgeDays(db) > 2 ? 100 : 0);
      return (sb - sa) || ((db.discountRate || 0) - (da.discountRate || 0));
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
        if (state.view === 'recent' && !recent.filter(byId).length) {
          h.textContent = '최근 본 상품이 없습니다';
          p.textContent = '상품을 열면 이 탭에서 최근 12개까지 모아 볼 수 있습니다.';
        } else if (state.view === 'goals' && !state.deals.some(function (d) {return goals.has(d.id);})) {
          h.textContent = '목표가를 설정한 상품이 없습니다';
          p.textContent = '상품 상세에서 희망 구매가를 저장하면 여기에 표시됩니다.';
        } else if (state.view === 'bookmarks' && !state.deals.some(function(item) { return state.bookmarks.has(item.id); })) {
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
        if (CFG.ADSENSE_CLIENT_ID && (CFG.ADSENSE_SLOTS || {}).INFEED && (i + 1) % BANNER_AD_EVERY === 0 && i !== list.length - 1) {
          html += '<div class="ad-slot is-infeed" data-ad-slot="INFEED" aria-label="광고"></div>';
        }
        if ((i + 1) % 12 === 0 && i < 36 && i !== list.length - 1) {
          html += cpInfeedHTML((i + 1) / 12 - 1);
        }
      });
      grid.innerHTML = html;
      $all('.ad-slot.is-infeed', grid).forEach(fillAdSlot);
    }

    // 결과 요약
    var countEl = $('#resultsCount');
    if (countEl) {
      var bits = [];
      if (state.view === 'goals') bits.push('목표가 설정 상품');
      if (state.view === 'recent') bits.push('최근 본 상품');
      if (state.view === 'bookmarks') bits.push('찜한 딜');
      else if (state.cat !== 'all') bits.push((state.catById[state.cat] || {}).label || state.cat);
      if (state.group !== 'all') bits.push(GROUP_META[state.group].label);
      if (state.plat !== 'all') bits.push((state.platById[state.plat] || {}).label || state.plat);
      if (state.q.trim()) bits.push('“' + state.q.trim() + '” 검색');
      countEl.innerHTML = '총 <b>' + list.length + '</b>개 딜' + (bits.length ? ' · ' + esc(bits.join(' · ')) : '');
    }
    var resetBtn = $('#resetFilters');
    var dirty = !!$('.quick input:checked') || state.cat !== 'all' || state.group !== 'all' || state.plat !== 'all' || state.q.trim() !== '' || state.view !== 'all' || state.sort !== 'recommend' || state.hideEnded;
    if (resetBtn) resetBtn.hidden = !dirty;
  }

  function render() {
    personalCounts();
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
    var text = d.name + ' · ' + won(payable(d)) + (condition(d) ? ' (' + condition(d) + ')' : '');
    if (navigator.share) {
      navigator.share({ title: d.name + ' | ' + (CFG.SITE_NAME || '가격레이더'), text: text, url: url })
        .then(function () { track('share', { method: 'native', item_id: id }); })
        .catch(function (err) {
          if (err && err.name === 'AbortError') return;
          PR.copyText(url).then(function (ok) { PR.toast(ok === false ? '복사하지 못했습니다. 상세 주소를 복사해 주세요.' : '링크가 복사되었습니다'); });
        });
      return;
    }
    PR.copyText(url).then(function (ok) { PR.toast(ok === false ? '복사하지 못했습니다. 상세 주소를 복사해 주세요.' : '링크가 복사되었습니다'); });
    track('share', { method: 'copy', item_id: id });
  }

  /* ---------- 상세 모달 ---------- */
  function modalHTML(d) {
    var cat = state.catById[d.category] || { label: d.category };
    var plat = state.platById[d.platform] || { label: d.platform };
    var st = getStatus(d);
    var isBm = state.bookmarks.has(d.id);
    var save = honestSave(d);
    var url = resolveUrl(d);
    var ph = d.priceHistory || {};
    var avg = comparable(d) && (ph.avgPrice !== d.originalPrice || /평균가/.test(ph.note || '')) ? ph.avgPrice : null;
    var low = ph.lowPrice && (ph.lowPrice < d.price || isAllTimeLow(d)) ? ph.lowPrice : null;

    var trend = '';
    trend += priceBadgeSpans(d);
    trend += statusMini(st);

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
    if (low) stats += '<div class="pp-stat"><span>기록 최저가</span><b>' + won(low) + '</b></div>';
    stats += '<div class="pp-stat"><span>상품가</span><b>' + won(d.price) + '</b></div>';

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
            '<span class="basis">' + dealLabel(d) + '</span>' +
            '<span class="pp-price">' + won(payable(d)) + '</span>' +
            (save > 0 && !shipping(d) ? '<s class="pp-orig">' + won(d.originalPrice) + '</s>' : '') +
            (save > 0 && !shipping(d) ? '<span class="pp-save">' + won(save) + ' 아껴요</span>' : '') +
            (condition(d) ? '<span class="price-note">' + esc(condition(d)) + '</span>' : '') +
          '</div>' +
          (d.unitPrice ? '<div class="unit-price">단위가격 · ' + esc(d.unitPrice) + '</div>' : '') +
          '<div class="pp-stats">' + stats + '</div>' +
          (checkedLabel(d) ? '<p class="checked-line">' + esc(checkedLabel(d)) + '</p>' : '') +
          priceChartHTML(d, 'modal') + showHistory(d) + goalForm(d) +
          '<div class="pp-trend">' + trend + '<span>' + esc(ph.note || '') + '</span></div>' +
        '</div>' +
        '<div class="modal-section"><h4>🧭 왜 이 딜인가요</h4><p class="modal-summary">' + esc(cleanText(d.summary)) + '</p></div>' +
        '<div class="modal-section"><h4>✅ 구매 팁 체크포인트</h4><ul class="tip-list">' +
          (d.tips || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') +
        '</ul></div>' +
        '<div class="modal-section"><h4>📌 사기 전 체크</h4><ul class="caution-list">' +
          (d.cautions || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') +
        '</ul></div>' +
        (cleanText(d.compare || '') ? '<div class="modal-section"><h4>📊 가격 포인트</h4><div class="compare-box">' + esc(cleanText(d.compare)) + '</div></div>' : '') +
        cpModalBoxHTML(d) +
        (CFG.ADSENSE_CLIENT_ID && (CFG.ADSENSE_SLOTS || {}).DETAIL ? '<div class="modal-section ad-slot" data-ad-slot="DETAIL" aria-label="광고"></div>' : '') +
        reportLink(d) + '<p class="modal-meta">사이트 갱신: ' + esc(formatUpdated(state.data.meta.updatedAt)) + ' · ' + esc(checkedLabel(d)) + ' · ' + esc(cleanText(state.data.meta.dataNotice || '')) + '</p>' +
      '</div>' +
      '<div class="modal-foot">' +
        '<div class="mf-actions">' +
          '<a class="btn btn-primary js-go" href="' + esc(url) + '" target="_blank" rel="' + relOf(d) + '" data-id="' + esc(d.id) + '">' + esc(plat.label) + '에서 가격 보기 ' + I.arrow + '</a>' +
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
    remember(d);
    clearTimeout(closingTimer);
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
    if (!modalEl || backdrop.hidden || !state.modalId) return;
    backdrop.classList.remove('is-open');
    document.body.classList.remove('modal-open');
    var id = state.modalId;
    state.modalId = null;
    try {
      var u = new URL(location.href);
      u.searchParams.delete('deal');
      history.replaceState(null, '', u.toString());
    } catch (e) { /* noop */ }
    closingTimer = setTimeout(function () { backdrop.hidden = true; modalEl.innerHTML = ''; }, 220);
    if (state.view === 'recent') renderGrid();
    if (state.lastFocused && !state.lastFocused.isConnected) {
      state.lastFocused = $all('.deal-card').find(function (card) {return card.getAttribute('data-id') === id;}) || $('#searchInput');
    }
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
    var shareBtn = $('#shareSite'); if (shareBtn) shareBtn.addEventListener('click', shareSite);
    var kwWrap = $('#keywordChips');
    if (kwWrap) kwWrap.addEventListener('click', function (e) {
      var chip = e.target.closest('.kw-chip');
      if (!chip) return;
      var kw = chip.getAttribute('data-kw');
      resetAll();
      state.q = $('#quickQuery').value = $('#searchInput').value = kw;
      var clr = $('#searchClear'); if (clr) clr.hidden = false;
      render();
      var sec = $('#deals'); if (sec) sec.scrollIntoView({ behavior: 'smooth' });
    });
    setInterval(tickCountdowns, 30000);
    $('#myGoals').addEventListener('click', function () { personalView('goals'); });
    $('#myRecent').addEventListener('click', function () { personalView('recent'); });
    $('.quick').addEventListener('change', render);
    $('#quickSearch').addEventListener('submit', function (event) {
      event.preventDefault();
      var query = $('#quickQuery').value.trim();
      resetAll();
      state.q = $('#quickQuery').value = $('#searchInput').value = query;
      $('#searchClear').hidden = !query;
      render();
      $('#deals').scrollIntoView();
      $('#searchInput').focus({preventScroll:true});
    });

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
    // 우선 품목 그룹 (겨울 온열·방한/식품/생활용품)
    var groupWrap = $('#groupChips');
    if (groupWrap) {
      groupWrap.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        state.group = chip.getAttribute('data-group');
        if (state.group !== 'all') state.view = 'all';
        render();
      });
    }
    var season = $('#seasonList');
    if (season) {
      season.addEventListener('click', function (e) {
        var item = e.target.closest('.popular-item');
        if (item) openModal(item.getAttribute('data-id'));
      });
      season.addEventListener('keydown', function (e) {
        if (e.target.classList && e.target.classList.contains('popular-item') && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault(); openModal(e.target.getAttribute('data-id'));
        }
      });
    }
    var seasonBtn = $('#seasonFilterBtn');
    if (seasonBtn) seasonBtn.addEventListener('click', function () {
      state.group = 'winter'; state.view = 'all';
      render();
      var sec = $('#deals'); if (sec) sec.scrollIntoView({ behavior: 'smooth' });
    });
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
          state.q = $('#quickQuery').value = input.value;
          if (clearBtn) clearBtn.hidden = !input.value;
          render();
        }, 110);
      });
      input.addEventListener('search', function () { state.q = $('#quickQuery').value = input.value; render(); });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (input) { input.value = ''; input.focus(); }
        state.q = $('#quickQuery').value = '';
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
      modalEl.addEventListener('submit', function (e) {
        if (e.target.id === 'goalForm') { e.preventDefault(); changeGoal(false); }
      });
      modalEl.addEventListener('click', function (e) {
        if (e.target.closest('#goalRemove')) { changeGoal(true); return; }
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
          var focusables = $all('a[href], button:not([disabled]), input, select, textarea, summary, [tabindex]:not([tabindex="-1"])', modalEl)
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
    $all('.quick input').forEach(function (input) { input.checked = false; });
    $('#quickQuery').value = '';
    state.cat = 'all'; state.group = 'all'; state.plat = 'all'; state.view = 'all'; state.q = ''; state.sort = 'recommend'; state.hideEnded = false;
    var input = $('#searchInput'); if (input) input.value = '';
    var clearBtn = $('#searchClear'); if (clearBtn) clearBtn.hidden = true;
    var sortSel = $('#sortSelect'); if (sortSel) sortSel.value = 'recommend';
    var hideEnded = $('#hideEnded'); if (hideEnded) hideEnded.checked = false;
    render();
  }

  /* ---------- 데이터 로드 ---------- */
  function hydrate(data) {
    state.data = data;
    $('#myGoals').disabled = $('#myRecent').disabled = false;
    state.deals = data.deals || [];
    (data.categories || []).forEach(function (c) { state.catById[c.id] = c; });
    (data.platforms || []).forEach(function (p) { state.platById[p.id] = p; });

    var meta = data.meta || {};
    var e1 = $('#heroEyebrowText');
    if (e1 && meta.updatedAt) e1.textContent = '사이트 갱신: ' + formatUpdated(meta.updatedAt) + ' KST';
    var e2 = $('#dataNoticeText');
    if (e2 && meta.dataNotice) e2.textContent = cleanText(meta.dataNotice);
    var e3 = $('#footerUpdated');
    if (e3 && meta.updatedAt) e3.textContent = '사이트 갱신: ' + formatUpdated(meta.updatedAt) + ' KST · 카드별 가격 확인일은 각 카드에 표시';

    freshness();
    var day = formatUpdated(Date.now()).slice(0,10);
    var next = function () { return state.deals.filter(function(d){return getStatus(d).ended;}).length; };
    var expired = next();
    setInterval(function () {
      freshness();
      var today = formatUpdated(Date.now()).slice(0,10);
      if (day !== today || expired !== next()) {
        expired = next(); day = today;
        renderTodayStrip(); renderKeywordChips(); renderStats(); renderPicks(); renderPopular(); renderSeason(); render();
        if (state.modalId) {
          var previousFocus = state.lastFocused;
          openModal(state.modalId, {fromUrl:true});
          state.lastFocused = previousFocus;
        }
      }
    }, 30000);
    renderTodayStrip();
    renderKeywordChips();
    renderStats();
    renderPicks();
    renderPopular();
    renderSeason();
    render();
  }

  function loadData() {
    var path = CFG.DATA_PATH || 'data/deals.json';
    // Only check the published local catalog. Leave open dialogs and filters intact.
    $('#newDeals').addEventListener('click', function () { location.reload(); });
    setInterval(function () {
      if (document.hidden || !state.data || !$('#newDeals').hidden) return;
      fetch(path, {cache:'no-cache'}).then(function (res) {
        if (res.ok) return res.json();
      }).then(function (next) {
        if (next && next.meta && Date.parse(next.meta.updatedAt) > Date.parse(state.data.meta.updatedAt)) {
          $('#newDeals').hidden = false;
        }
      }).catch(function () { /* keep the last good snapshot */ });
    }, 600000);
    var records = fetch('data/history.json', {cache:'no-cache'}).then(function(r){return r.json();}).catch(function(){return {};});
    return fetch(path, { cache: 'no-cache' })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        hydrate(data);
        records.then(function (rows) {
          archive = rows || {};
          var view = modalEl && modalEl.querySelector('.records');
          if (state.modalId && view) view.outerHTML = showHistory(byId(state.modalId));
        });
      })
      .catch(function (err) {
        var grid = $('#dealGrid');
        if (grid) {
          grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1">' +
            '<div class="empty-emoji">📡</div><h3>딜 데이터를 불러오지 못했습니다</h3>' +
            '<p>연결을 확인한 뒤 다시 시도해 주세요.</p><button class="btn btn-primary" id="retry">다시 불러오기</button></div>';
          $('#retry').addEventListener('click', function () { location.reload(); });
        }
        var countEl = $('#resultsCount');
        if (countEl) countEl.textContent = '데이터 로드 실패';
        if (window.console) console.error('[가격레이더] deals.json 로드 실패:', err);
      });
  }

  /* ---------- 부트 ---------- */
  function boot() {
    document.addEventListener('error', function (e) {
      if (e.target.matches && e.target.matches('.product-art img')) e.target.remove();
    }, true);
    loadBookmarks();
    readGoals();
    bindEvents();
    fillStaticAdSlots();
    loadData().then(function () {
      // 딥링크: ?deal=id → 상세 모달 열기 / ?q=검색어 → 검색 상태로 시작
      try {
        var params = new URLSearchParams(location.search);
        var qParam = params.get('q');
        if (qParam) {
          state.q = $('#quickQuery').value = qParam;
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
