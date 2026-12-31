/* ============================================================================
 * 가격레이더 (Price Radar) — 사이트 설정 파일
 * ----------------------------------------------------------------------------
 * 이 파일의 값만 채워 넣으면 애드센스 · 쿠팡 파트너스 · GA4 · 제휴 링크가
 * 즉시 활성화됩니다. 값이 비어 있으면 해당 기능은 자동으로 꺼진 상태로
 * 안전한 플레이스홀더(광고 영역)와 일반 검색 링크가 표시됩니다.
 *
 * ★ 수정 후에는 반드시 새로고침(캐시 삭제: Ctrl+Shift+R)으로 확인하세요.
 * ========================================================================== */
window.PRICE_RADAR_CONFIG = {
  /* ── 사이트 기본 정보 ─────────────────────────────────────────────── */
  SITE_NAME: "가격레이더",
  // 배포 후 실제 주소로 바꾸세요. (canonical·OG·공유 링크에 사용)
  SITE_URL: "https://ondj2022-cell.github.io/price-radar",

  /* ── Google AdSense ───────────────────────────────────────────────── */
  // 예: "ca-pub-1234567890123456"  (비워 두면 '광고 영역' 플레이스홀더 표시)
  ADSENSE_CLIENT_ID: "",
  // 애드센스 → 광고 단위 만들기에서 발급받은 슬롯 ID를 넣으세요.
  ADSENSE_SLOTS: {
    TOP_BANNER: "", // 히어로 아래 상단 배너
    INFEED: "",     // 딜 카드 사이 인피드 광고 (8개마다 1개)
    DETAIL: "",     // 상세 모달 안 광고
    BOTTOM: "",     // 리스트 하단 광고
  },

  /* ── 쿠팡 파트너스 ────────────────────────────────────────────────── */
  // true + COUPANG_PARTNERS_TAG 를 채우면 쿠팡 딜 링크가 파트너스 딥링크로 바뀝니다.
  COUPANG_PARTNERS_ENABLED: false,
  // 쿠팡 파트너스 → 내 정보 → 계정관리에서 확인하는 추적 코드(lptag). 예: "AF1234567"
  COUPANG_PARTNERS_TAG: "",
  COUPANG_DISCLOSURE_TEXT:
    "이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.",
  // deals.json 의 productKey(쿠팡 상품 ID)가 있을 때 자동으로 만들어지는 딥링크 형식
  COUPANG_DEEPLINK_TEMPLATE:
    "https://link.coupang.com/re/AFFSDP?lptag={tag}&pageKey={productKey}",
  // 딜 id 별로 직접 발급받은 제휴 링크(단축 링크 등)를 1:1 매핑합니다. (가장 우선 적용)
  // 예: "dyson-hd16": "https://link.coupang.com/a/abcdXYZ"
  AFFILIATE_URL_MAP: {},

  /* ── Google Analytics 4 ───────────────────────────────────────────── */
  // 예: "G-XXXXXXXXXX"  (비워 두면 GA 스크립트를 불러오지 않습니다)
  GA4_MEASUREMENT_ID: "",

  /* ── 운영 · 저장소 설정 ───────────────────────────────────────────── */
  CONTACT_EMAIL: "ondj2022@gmail.com", // contact.html / 푸터에 표시 (실제 주소로 바꾸세요)
  DATA_PATH: "data/deals.json",           // 자동 수집 스크립트가 갈아끼울 JSON 경로
  BOOKMARK_STORAGE_KEY: "priceRadar.bookmarks.v1",
  THEME_STORAGE_KEY: "priceRadar.theme",
};
