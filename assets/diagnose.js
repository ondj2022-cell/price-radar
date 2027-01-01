/* 가격레이더 가격 진단 (price-diagnose-2027-01-01)
   정책 원칙: 쿠팡·네이버 페이지를 자동으로 열거나 수집하지 않는다.
   - 사용자가 붙여넣은 링크에서는 상품번호만 추출해 우리 딜 데이터와 대조한다.
   - 사용자가 직접 입력한 상품명·가격·용량만으로 단위가격을 계산한다.
   - 판정 근거는 가격레이더에 이미 올라온 딜(확인 시각·평소가·기록 최저가)뿐이다.
     기준 데이터가 없는 품목은 판정하지 않고 솔직히 표시한다. */
(function () {
  'use strict';

  var CFG = (typeof window !== 'undefined' && window.PRICE_RADAR_CONFIG) || {};

  /* ---------- 카테고리별 비교 요소 ----------
     unit: 단위가격 진단 가능 여부, checklist: 판정 근거가 없을 때 보여줄 비교 요소 */
  var CATEGORIES = [
    { id: 'water-drink', label: '생수·음료', emoji: '🥤', unit: 'L', unitLabel: '1L당',
      match: /생수|탄산수|콜라|사이다|토닉|에이드|이온음료|주스/,
      checklist: ['총 용량(L)으로 나눈 1L당 가격', '무료배송 여부(생수는 배송비가 단가를 크게 바꿈)', '와우·쿠폰 조건이 붙은 가격인지'] },
    { id: 'food', label: '식품·간편식', emoji: '🍚', unit: 'g100', unitLabel: '100g당',
      match: /쌀|만두|라면|즉석밥|떡|김|과자|초코|소시지|잼|쨈|바나나|머스타드|견과|닭가슴살/,
      checklist: ['총 중량(g)으로 나눈 100g당 가격', '묶음 개수보다 총 중량이 같은지', '로켓프레시·새벽배송 조건과 유통기한'] },
    { id: 'living-consumable', label: '생활 소모품', emoji: '🧺', unit: 'count', unitLabel: '1개당',
      match: /물티슈|휴지|화장지|세제|섬유유연제|핫팩|키친타월|배변패드|기저귀/,
      checklist: ['총 개수·매수로 나눈 1개(1매)당 가격', '두께·평량 같은 규격이 같은지', '묶음이 커질수록 단가가 실제로 내려가는지'] },
    { id: 'beauty', label: '뷰티·위생', emoji: '🧴', unit: 'ml100', unitLabel: '100ml당',
      match: /트리트먼트|샴푸|바디워시|선세럼|선크림|로션|클렌징|청결제|립밤/,
      checklist: ['총 용량(ml)으로 나눈 100ml당 가격', '같은 라인·같은 용량 옵션인지', '1+1·증정 구성은 총 용량에 합산했는지'] },
    { id: 'electronics', label: '전자기기', emoji: '🔌', unit: null, unitLabel: null,
      match: /노트북|전자레인지|스피커|키보드|음식물처리기|태블릿|이어폰|헤드폰|모니터|공유기|충전기|선풍기|가습기|히터|온풍기/,
      checklist: ['모델명·세대가 정확히 같은지(연식 차이로 가격이 크게 갈림)', '램·용량·화면 크기 같은 핵심 스펙', '국내 정식 수입·AS 가능 여부와 보증 기간', '신제품 출시 직전 재고 정리인지'] },
    { id: 'living-goods', label: '생활용품·주방', emoji: '🏠', unit: null, unitLabel: null,
      match: /전기요|전기매트|프라이팬|냄비|롤팬|텀블러|수납|건조대|선반|청소|시계/,
      checklist: ['크기·재질·구성품 수가 같은지', '브랜드와 코팅·열원(인덕션 가능 여부) 같은 핵심 사양', '겨울 온열용품은 시즌 한복판보다 시즌 전후가 싼 경우가 많음'] },
    { id: 'fashion', label: '의류·패션', emoji: '👕', unit: null, unitLabel: null,
      match: /패딩|자켓|재킷|셔츠|바지|신발|운동화|넥워머|장갑|양말|모자|코트|니트|후드/,
      checklist: ['브랜드·소재(다운 충전재, 원단 혼용률)가 같은 급인지', '시즌오프·이월 상품인지(겨울옷은 1~2월, 여름옷은 8~9월이 쌈)', '사이즈 재고가 남아 있는지와 반품 조건'] },
    { id: 'etc', label: '기타', emoji: '📦', unit: null, unitLabel: null,
      match: null,
      checklist: ['같은 모델·같은 규격끼리 비교하고 있는지', '배송비 포함 총액', '쿠폰·회원 조건이 붙은 가격인지'] }
  ];


  /* 단위가격 기준은 카테고리가 아니라 품목군으로 나눈다.
     생수(1L당 200원대)와 콜라(1L당 2,000원대)를 한 기준으로 섞으면 판정이 틀어진다. */
  var GROUPS = [
    { id: 'water', label: '생수', match: /생수/, unit: 'L', unitLabel: '1L당' },
    { id: 'coke-can', label: '콜라 캔', match: /콜라.*(\d+\s*ml|캔)/, unit: 'L', unitLabel: '1L당' },
    { id: 'ade-can', label: '에이드·탄산 캔', match: /(에이드|토닉|사이다).*(\d+\s*ml|캔)/, unit: 'L', unitLabel: '1L당' },
    { id: 'soda-bottle', label: '탄산음료 페트병', match: /(콜라|사이다|탄산수).*[\d.]+\s*L/, unit: 'L', unitLabel: '1L당' },
    { id: 'rice', label: '쌀', match: /햅쌀|백미|쌀\s*\d|쌀$/, unit: 'g100', unitLabel: '100g당' },
    { id: 'mandu', label: '만두', match: /만두/, unit: 'g100', unitLabel: '100g당' },
    { id: 'kim', label: '김', match: /도시락김|조미김|구운김/, unit: 'g100', unitLabel: '100g당' },
    { id: 'snack', label: '과자·간식', match: /초코송이|과자|쿠키|젤리|크런키/, unit: 'g100', unitLabel: '100g당' },
    { id: 'jam', label: '잼·소스', match: /딸기쨈|잼|머스타드|케첩|마요네즈/, unit: 'g100', unitLabel: '100g당' },
    { id: 'wetwipe', label: '물티슈', match: /물티슈/, unit: 'count', unitLabel: '1매당' },
    { id: 'hotpack', label: '핫팩', match: /핫팩/, unit: 'count', unitLabel: '1개당' },
    { id: 'detergent', label: '세제', match: /액체세제|세제|섬유유연제/, unit: 'ml100', unitLabel: '100ml당' },
    { id: 'hair', label: '헤어케어', match: /트리트먼트|샴푸|린스/, unit: 'ml100', unitLabel: '100ml당' },
    { id: 'sun', label: '선케어', match: /선세럼|선크림|선스틱/, unit: 'ml100', unitLabel: '100ml당' }
  ];
  function groupOf(text) {
    for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i].match.test(text || '')) return GROUPS[i];
    return null;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function won(n) {
    if (n == null || !isFinite(n)) return '-';
    return Math.round(n).toLocaleString('ko-KR') + '원';
  }
  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.]/g, ''));
    return isFinite(n) && n > 0 ? n : null;
  }

  /* ---------- 링크에서 상품번호만 추출 (페이지를 열지 않음) ---------- */
  function parseProductLink(text) {
    var s = String(text || '').trim();
    if (!s) return null;
    var m;
    if (/coupang\.com/i.test(s)) {
      m = s.match(/\/vp\/products\/(\d+)/) || s.match(/[?&]pageKey=(\d+)/) || s.match(/\/products\/(\d+)/);
      return { platform: 'coupang', productKey: m ? m[1] : null };
    }
    if (/naver\.com/i.test(s)) {
      m = s.match(/\/products\/(\d+)/) || s.match(/[?&]nvMid=(\d+)/) || s.match(/[?&]productNo=(\d+)/);
      return { platform: 'naver', productKey: m ? m[1] : null };
    }
    if (/^https?:\/\//i.test(s)) return { platform: 'etc', productKey: null };
    return null;
  }

  /* ---------- 딜 규격에서 총 수량 추출 ----------
     예: "2L × 30병" -> 60L, "100매 × 10팩" -> 1000매, "500g × 2개" -> 1000g */
  function dealTotalQty(deal, unit) {
    var text = (deal.name || '') + ' ' + (deal.spec || '');
    var m, per, cnt;
    if (unit === 'L') {
      m = text.match(/([\d.]+)\s*L\s*[×x]\s*(\d+)/i);
      if (m) return parseFloat(m[1]) * parseInt(m[2], 10);
      m = text.match(/(\d+)\s*ml\s*[×x]\s*(\d+)/i);
      if (m) return parseInt(m[1], 10) * parseInt(m[2], 10) / 1000;
      m = text.match(/([\d.]+)\s*L(?![a-z])/i);
      if (m) return parseFloat(m[1]);
    }
    if (unit === 'g100') {
      m = text.match(/([\d.]+)\s*kg\s*[×x]\s*(\d+)/i);
      if (m) return parseFloat(m[1]) * parseInt(m[2], 10) * 10; /* 100g 단위 수 */
      m = text.match(/([\d.]+)\s*kg/i);
      if (m) return parseFloat(m[1]) * 10;
      m = text.match(/(\d+)\s*g\s*[×x]\s*(\d+)\s*(?:개|봉|팩|박스)/i);
      if (m) return parseInt(m[1], 10) * parseInt(m[2], 10) / 100;
      m = text.match(/총\s*([\d,]+)\s*g/i);
      if (m) return parseFloat(m[1].replace(/,/g, '')) / 100;
      m = text.match(/(\d+)\s*g(?![a-z])/i);
      if (m) return parseInt(m[1], 10) / 100;
    }
    if (unit === 'ml100') {
      m = text.match(/([\d.]+)\s*L\s*[×x]\s*(\d+)/i);
      if (m) return parseFloat(m[1]) * parseInt(m[2], 10) * 10; /* 100ml 단위 수 */
      m = text.match(/([\d.]+)\s*L(?![a-z])/i);
      if (m) return parseFloat(m[1]) * 10;
      m = text.match(/(\d+)\s*ml\s*[×x]\s*(\d+)/i);
      if (m) return parseInt(m[1], 10) * parseInt(m[2], 10) / 100;
      m = text.match(/(\d+)\s*ml/i);
      if (m) return parseInt(m[1], 10) / 100;
    }
    if (unit === 'count') {
      m = text.match(/총\s*([\d,]+)\s*(?:매|개)/);
      if (m) return parseFloat(m[1].replace(/,/g, ''));
      m = text.match(/(\d+)\s*매\s*[×x]\s*(\d+)\s*팩/);
      if (m) return parseInt(m[1], 10) * parseInt(m[2], 10);
      m = text.match(/(\d+)\s*(?:개|롤|팩|봉)(?![a-z])/);
      if (m) return parseInt(m[1], 10);
    }
    return null;
  }

  /* 사용자 입력 수량을 카테고리 단위로 환산. qtyUnit: L/ml/kg/g/개/매 */
  function userQtyInUnit(qty, qtyUnit, unit) {
    if (!qty) return null;
    if (unit === 'L') return qtyUnit === 'ml' ? qty / 1000 : (qtyUnit === 'L' ? qty : null);
    if (unit === 'g100') return qtyUnit === 'kg' ? qty * 10 : (qtyUnit === 'g' ? qty / 100 : null);
    if (unit === 'ml100') return qtyUnit === 'L' ? qty * 10 : (qtyUnit === 'ml' ? qty / 100 : null);
    if (unit === 'count') return qtyUnit === '개' ? qty : null;
    return null;
  }

  function categoryOf(text) {
    for (var i = 0; i < CATEGORIES.length; i++) {
      var c = CATEGORIES[i];
      if (c.match && c.match.test(text || '')) return c;
    }
    return CATEGORIES[CATEGORIES.length - 1];
  }

  /* 카테고리 기준 단위가격: 우리 딜들의 단위가격 중 최저(핫딜 수준)와
     평소가(avgPrice) 기준 단위가격의 중앙값(보통 수준). 근거 건수를 함께 반환. */
  function benchmarkFor(group, deals) {
    if (!group || !group.unit) return null;
    var dealUnits = [], usualUnits = [], used = [];
    deals.forEach(function (d) {
      var g = groupOf((d.name || '') + ' ' + (d.spec || ''));
      if (!g || g.id !== group.id) return;
      var q = dealTotalQty(d, group.unit);
      if (!q || !d.price) return;
      dealUnits.push(d.price / q);
      used.push(d);
      var avg = d.priceHistory && d.priceHistory.avgPrice;
      if (avg) usualUnits.push(avg / q);
    });
    if (!dealUnits.length) return null;
    dealUnits.sort(function (a, b) { return a - b; });
    usualUnits.sort(function (a, b) { return a - b; });
    var median = function (arr) {
      if (!arr.length) return null;
      var mid = Math.floor(arr.length / 2);
      return arr.length % 2 ? arr[mid] : (arr[mid - 1] + arr[mid]) / 2;
    };
    return {
      hotUnit: dealUnits[0],
      usualUnit: median(usualUnits),
      count: used.length,
      deals: used
    };
  }

  /* 상품명 토큰 매칭으로 비슷한 딜 찾기 */
  function similarDeals(name, deals, limit) {
    var tokens = String(name || '').toLowerCase().split(/[^0-9a-z가-힣]+/)
      .filter(function (t) { return t.length >= 2 && !/^\d+(l|ml|g|kg|개|병|팩|매|롤)?$/.test(t); });
    if (!tokens.length) return [];
    var myCat = categoryOf(name).id;
    return deals.map(function (d) {
      var hay = ((d.name || '') + ' ' + (d.brand || '') + ' ' + (d.spec || '')).toLowerCase();
      var score = 0;
      tokens.forEach(function (t) { if (hay.indexOf(t) !== -1) score++; });
      if (myCat !== 'etc' && categoryOf((d.name || '') + ' ' + (d.spec || '')).id !== myCat) score = 0;
      return { deal: d, score: score };
    }).filter(function (x) { return x.score > 0; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, limit || 3)
      .map(function (x) { return x.deal; });
  }

  function verdictByUnit(userUnit, bench) {
    if (!bench || !userUnit) return null;
    if (userUnit <= bench.hotUnit * 1.1) return 'cheap';
    if (bench.usualUnit && userUnit <= bench.usualUnit) return 'normal';
    if (!bench.usualUnit && userUnit <= bench.hotUnit * 1.35) return 'normal';
    return 'expensive';
  }

  function verdictByDeal(price, deal) {
    if (!price || !deal || !deal.price) return null;
    var avg = deal.priceHistory && deal.priceHistory.avgPrice;
    if (price <= deal.price * 1.05) return 'cheap';
    if (avg && price <= avg) return 'normal';
    if (!avg && price <= deal.price * 1.2) return 'normal';
    return 'expensive';
  }

  var VERDICTS = {
    cheap: { emoji: '🟢', title: '싸요 — 핫딜 수준이에요', cls: 'diag--cheap' },
    normal: { emoji: '🟡', title: '보통이에요 — 평소 가격대예요', cls: 'diag--normal' },
    expensive: { emoji: '🔴', title: '비싼 편이에요 — 조금 기다려보세요', cls: 'diag--expensive' },
    unknown: { emoji: '⚪', title: '아직 판정할 기준이 없어요', cls: 'diag--unknown' }
  };

  function dealLink(d) {
    var key = d.productKey || (parseProductLink(d.url) || {}).productKey;
    if (d.platform === 'coupang' && CFG.COUPANG_PARTNERS_ENABLED !== false && key) {
      var tag = CFG.COUPANG_PARTNERS_TAG || 'AF9746612';
      var tpl = CFG.COUPANG_DEEPLINK_TEMPLATE || 'https://link.coupang.com/re/AFFSDP?lptag={tag}&pageKey={productKey}';
      return tpl.replace('{tag}', encodeURIComponent(tag)).replace('{productKey}', encodeURIComponent(key));
    }
    return d.url;
  }

  function similarHTML(list, heading) {
    if (!list.length) return '';
    var items = list.map(function (d) {
      var rel = d.platform === 'coupang' ? 'noopener noreferrer sponsored' : 'noopener noreferrer';
      var cond = d.priceNote ? ' · ' + esc(d.priceNote) : '';
      return '<li><a href="' + esc(dealLink(d)) + '" target="_blank" rel="' + rel + '">' +
        esc(d.emoji || '📦') + ' ' + esc(d.name) + '</a>' +
        '<span class="diag-sim-price">' + won(d.price) + cond + '</span></li>';
    }).join('');
    return '<div class="diag-sim"><h4>' + esc(heading) + '</h4><ul>' + items + '</ul>' +
      '<p class="diag-note">쿠팡 링크는 파트너스 제휴 링크로 구매 시 수수료를 제공받습니다. 네이버 링크는 수수료가 없습니다.</p></div>';
  }

  function checklistHTML(cat) {
    return '<div class="diag-check"><h4>' + cat.emoji + ' ' + esc(cat.label) + ' 비교할 때 볼 것</h4><ul>' +
      cat.checklist.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></div>';
  }

  /* ---------- 진단 실행 ---------- */
  function diagnose(input, deals, meta) {
    var link = parseProductLink(input.link);
    var price = num(input.price);
    var name = String(input.name || '').trim();
    var cat = CATEGORIES.filter(function (c) { return c.id === input.category; })[0] ||
      categoryOf(name);
    var out = { verdict: 'unknown', lines: [], similar: [], cat: cat, matched: null };

    /* 1) 링크 상품번호가 우리 딜에 있는 경우 */
    if (link && link.productKey) {
      var hit = deals.filter(function (d) {
        return String(d.productKey || '') === String(link.productKey) ||
          (d.url && d.url.indexOf(link.productKey) !== -1);
      })[0];
      if (hit) {
        out.matched = hit;
        out.cat = categoryOf((hit.name || '') + ' ' + (hit.spec || ''));
        var avg = hit.priceHistory && hit.priceHistory.avgPrice;
        var low = hit.priceHistory && hit.priceHistory.lowPrice;
        out.lines.push('가격레이더에 올라온 상품이에요: <b>' + esc(hit.name) + '</b> (' + esc(hit.spec || '') + ')');
        out.lines.push('우리가 확인한 가격 <b>' + won(hit.price) + '</b>' +
          (hit.priceNote ? ' (' + esc(hit.priceNote) + ')' : '') +
          (avg ? ' · 평소가 약 ' + won(avg) : '') +
          (low ? ' · 기록 최저 ' + won(low) : ''));
        if (price) {
          out.verdict = verdictByDeal(price, hit);
          out.lines.push('입력하신 ' + won(price) + '은(는) 우리 확인가 대비 ' +
            (price <= hit.price ? won(hit.price - price) + ' 더 싸요.' : won(price - hit.price) + ' 더 비싸요.') +
            ' 같은 옵션·구성인지 꼭 확인하세요.');
        } else {
          out.verdict = verdictByDeal(hit.price, hit);
          out.lines.push('지금 올라온 가격이 평소가와 기록 최저가 사이 어디쯤인지로 판정했어요. 판매처에서 본 가격을 입력하면 그 가격 기준으로 다시 진단해요.');
        }
        out.similar = similarDeals(hit.name, deals.filter(function (d) { return d.id !== hit.id; }), 3);
        return out;
      }
      out.lines.push('링크에서 상품번호를 확인했지만, 가격레이더에 아직 없는 상품이에요. 상품명과 가격을 입력하면 단위가격·비슷한 딜 기준으로 진단해요.');
    } else if (link) {
      out.lines.push('링크만으로는 상품을 특정하지 못했어요. 상품명과 가격을 입력해 주세요.');
    }

    /* 2) 상품명 매칭 */
    var sim = name ? similarDeals(name, deals, 3) : [];
    out.similar = sim;

    /* 3) 단위가격 진단 (소모품·식품·뷰티) */
    var qty = num(input.qty);
    var group = groupOf(name);
    var unitKind = group ? group.unit : cat.unit;
    var unitLabel = group ? group.unitLabel : cat.unitLabel;
    var userQty = unitKind ? userQtyInUnit(qty, input.qtyUnit, unitKind) : null;
    if (price && userQty && unitLabel) {
      var bench = group ? benchmarkFor(group, deals) : null;
      if (bench) {
        var userUnit = price / userQty;
        out.verdict = verdictByUnit(userUnit, bench);
        out.lines.push('입력하신 가격의 단위가격은 <b>' + unitLabel + ' ' + won(userUnit) + '</b>이에요.');
        out.lines.push('기준: 가격레이더 ' + esc(group.label) + ' 딜 ' + bench.count + '건 중 핫딜 수준은 ' +
          unitLabel + ' ' + won(bench.hotUnit) + ' 안팎' +
          (bench.usualUnit ? ', 평소 수준은 ' + won(bench.usualUnit) + ' 안팎이에요.' : '이에요.'));
        if (!out.similar.length) out.similar = bench.deals.slice(0, 3);
        return out;
      }
      out.lines.push('아직 이 품목군의 기준 딜이 없어 단위가격 판정은 못 해요. 단위가격은 ' +
        unitLabel + ' ' + won(price / userQty) + '이니, 다른 상품과 이 숫자로 비교해 보세요.');
      return out;
    }

    /* 4) 비슷한 딜 가격과 직접 비교 (전자기기·생활용품·의류 등) */
    if (price && sim.length) {
      var top = sim[0];
      var topAvg = top.priceHistory && top.priceHistory.avgPrice;
      out.lines.push('비슷한 딜 <b>' + esc(top.name) + '</b> (' + esc(top.spec || '') + ')은(는) ' +
        won(top.price) + (top.priceNote ? ' (' + esc(top.priceNote) + ')' : '') +
        (topAvg ? ', 평소가 약 ' + won(topAvg) : '') + '예요.');
      out.lines.push('모델·스펙·구성이 같을 때만 아래 판정이 맞아요. 다르면 참고만 하세요.');
      out.verdict = verdictByDeal(price, top);
      return out;
    }

    /* 5) 근거 없음 — 솔직히 표시 */
    if (!out.lines.length) {
      out.lines.push('이 품목은 아직 가격레이더에 기준 딜이 없어서 싸다·비싸다를 단정할 수 없어요. ' +
        '상품명을 더 구체적으로 적거나, 아래 비교 요소로 직접 대조해 보세요.');
    }
    return out;
  }

  function renderResult(el, result) {
    var v = VERDICTS[result.verdict] || VERDICTS.unknown;
    el.innerHTML =
      '<div class="diag-result ' + v.cls + '" role="status">' +
      '<p class="diag-verdict">' + v.emoji + ' ' + esc(v.title) + '</p>' +
      result.lines.map(function (l) { return '<p>' + l + '</p>'; }).join('') +
      checklistHTML(result.cat) +
      similarHTML(result.similar, '가격레이더의 비슷한 딜') +
      '</div>';
    el.hidden = false;
  }

  function init() {
    var form = document.getElementById('diagForm');
    if (!form) return;
    var resultEl = document.getElementById('diagResult');
    var catSel = document.getElementById('diagCategory');
    var qtyWrap = document.getElementById('diagQtyWrap');
    var deals = [], meta = null;

    CATEGORIES.forEach(function (c) {
      var o = document.createElement('option');
      o.value = c.id;
      o.textContent = c.emoji + ' ' + c.label;
      catSel.appendChild(o);
    });
    catSel.value = 'water-drink';

    function syncQty() {
      var cat = CATEGORIES.filter(function (c) { return c.id === catSel.value; })[0];
      qtyWrap.hidden = !cat.unit;
      var unitSel = document.getElementById('diagQtyUnit');
      var all = [['L', 'L (리터)'], ['ml', 'ml'], ['kg', 'kg'], ['g', 'g'], ['개', '개·매·롤']];
      var first = { L: 'L', g100: 'g', ml100: 'ml', count: '개' }[cat.unit];
      var opts = all.slice().sort(function (a, b) {
        return (a[0] === first ? -1 : 0) - (b[0] === first ? -1 : 0);
      });
      unitSel.innerHTML = opts.map(function (o) {
        return '<option value="' + o[0] + '">' + o[1] + '</option>';
      }).join('');
    }
    catSel.addEventListener('change', syncQty);
    syncQty();

    fetch(CFG.DATA_PATH || 'data/deals.json')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        deals = data.deals || [];
        meta = data.meta || null;
        var note = document.getElementById('diagBasis');
        if (note && meta) {
          note.textContent = '판정 기준은 가격레이더 딜 ' + deals.length + '건(최근 갱신 ' +
            String(meta.updatedAt || '').slice(0, 16).replace('T', ' ') + ')의 확인가·평소가·기록 최저가예요. ' +
            '쿠팡·네이버 페이지를 자동으로 열어 조회하지 않아요.';
        }
      })
      .catch(function () { /* 데이터 없으면 판정 불가로 안내 */ });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = {
        link: document.getElementById('diagLink').value,
        name: document.getElementById('diagName').value,
        category: catSel.value,
        price: document.getElementById('diagPrice').value,
        qty: document.getElementById('diagQty').value,
        qtyUnit: document.getElementById('diagQtyUnit').value
      };
      if (!input.link.trim() && !input.name.trim()) {
        resultEl.innerHTML = '<div class="diag-result diag--unknown" role="status">' +
          '<p class="diag-verdict">⚪ 상품 링크나 상품명을 먼저 넣어 주세요</p></div>';
        resultEl.hidden = false;
        return;
      }
      renderResult(resultEl, diagnose(input, deals, meta));
      resultEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      CATEGORIES: CATEGORIES, parseProductLink: parseProductLink,
      dealTotalQty: dealTotalQty, benchmarkFor: benchmarkFor,
      similarDeals: similarDeals, diagnose: diagnose, categoryOf: categoryOf, GROUPS: GROUPS, groupOf: groupOf
    };
  }
})();
