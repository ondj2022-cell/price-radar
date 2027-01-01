# 가격레이더 갱신 파이프라인

## 원칙 (금지 사항)
- 쿠팡·네이버·11번가 등 쇼핑몰을 반복 순회하는 자동 스크래핑 금지 (쿠팡 정책상 계정 제재 위험).
- 폴센트·싼타임 등 외부 서비스의 데이터를 긁어와 그대로 재배포 금지. 후보 확인용 참고 신호로만 사용.

## 수집 기준
1. 폴센트 '역대급최저가' 표시 딜 우선.
2. 싼타임 기준: 네이버 최저가보다 실제로 싼 딜만 남긴다.
3. 그 외 핫딜 커뮤니티·가격추적 공개 페이지에서 후보를 확인하고, 가격·옵션은 판매처에서 1건씩 직접 확인.

## 절차 (60분마다)
0. **전 품목 재확인**: 기존 딜을 전부 다시 확인한다. 확인한 딜만 `checkedAt`을 이번 갱신 시각(시간대 포함 ISO 형식, 예: 2027-01-01T15:02:00+09:00)으로 갱신한다. 가격이 바뀌면 수정하고, 품절·종료·확인 불가 딜은 제거한다. 확인하지 않은 딜의 `checkedAt`을 임의로 새 시각으로 바꾸지 않는다. 오래된 확인 표시(어제 확인 등)가 남는 딜은 게시하지 않는다.
1. 후보 수집 (위 기준) → 중복·종료 딜 제거.
2. `data/deals.json` 갱신: id, name, price, originalPrice, platform, url, tags(allTimeLow/hot/todayPick), deadline, priceHistory, checkedAt(이번 갱신에서 실제로 재확인한 시각).
   - 쿠팡 딜은 `productKey`(상품 ID) 또는 상품 직링크(`/vp/products/숫자`)를 반드시 채운다.
     검색 링크만 있으면 파트너스 태그를 넣어도 수수료 링크로 변환되지 않는다.
3. `meta.updatedAt`, `meta.dateLabel`, `meta.totalDeals`, `meta.sources` 갱신.
4. `python tools/history_snapshot.py` → `python tools/validate_data.py` → `node tools/check_price_radar.cjs` 순서로 실행하고 오류가 없는지 확인합니다.
5. 커밋·푸시 → GitHub Pages 자동 반영 (수 분 소요).

## 파트너스 켜는 법
`config.js`에서 `COUPANG_PARTNERS_ENABLED: true` + `COUPANG_PARTNERS_TAG: "AF..."`(본인 lptag) 입력.
productKey/직링크 있는 쿠팡 딜만 딥링크로 변환되고 sponsored 표시가 붙는다.
개별 단축 링크는 `AFFILIATE_URL_MAP`에 딜 id로 매핑하면 최우선 적용.

### 가격 비교와 게시 기록
- 배송비가 확인되면 상품에 정수 shippingFee(원)를 넣습니다. 무조건 무료인 경우에만 0을 넣고, 미확인·조건부는 생략합니다.
- 같은 옵션의 가격 기록을 유지하려면 전체 Git 이력이 있는 작업 폴더에서 데이터 변경 후 python tools/history_snapshot.py 를 실행해 data/history.json도 함께 커밋합니다. 같은 시각의 수정은 한 건으로 처리합니다.
- 사용 허가를 받은 사진은 assets/products/에 저장하고 상품 image에 상대 경로를 지정합니다.
