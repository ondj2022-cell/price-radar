#!/usr/bin/env python3
"""데이터 스냅샷 검증: JSON 구조, 필수 필드, 마감일, 링크 형식 점검.
사용법: python3 tools/validate_data.py
종료 코드 0=정상, 1=오류 있음. 갱신 후 커밋 전에 반드시 실행한다."""
import json, pathlib, re, sys
from datetime import datetime
ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = {"price-radar": ("data/deals.json", "deals"),
        "grant-radar": ("data/grants.json", "grants"),
        "deuktem-note": ("data/events.json", "events")}
name = ROOT.name
path, key = DATA[name]
d = json.loads((ROOT / path).read_text(encoding="utf-8"))
items = d.get(key, [])
errors, warnings = [], []
if not d.get("meta", {}).get("updatedAt"): errors.append("meta.updatedAt 없음")
ids = [x.get("id") for x in items]
if len(ids) != len(set(ids)): errors.append("중복 id 있음")
for x in items:
    if not x.get("id") or not (x.get("name") or x.get("title")):
        errors.append(f"필수 필드 누락: {x.get('id')}")
    url = x.get("url") or x.get("applyUrl") or ""
    if url and not url.startswith("https://"):
        warnings.append(f"{x.get('id')}: https 아닌 링크 {url[:60]}")
if name == "price-radar":
    # checkedAt 신선도: 전 딜이 이번 갱신에서 재확인됐는지 검사한다.
    try:
        updated = datetime.fromisoformat(d.get("meta", {}).get("updatedAt", ""))
    except ValueError:
        updated = None
        errors.append("meta.updatedAt 형식 오류")
    for x in items:
        raw = x.get("checkedAt") or ""
        try:
            checked = datetime.fromisoformat(raw)
            if checked.tzinfo is None: raise ValueError
        except ValueError:
            errors.append(f"{x.get('id')}: checkedAt 없음/형식 오류 ({raw})")
            continue
        if updated and abs((updated - checked).total_seconds()) > 2 * 3600:
            errors.append(f"{x.get('id')}: checkedAt이 갱신 시각과 2시간 넘게 차이남 ({raw}) - 재확인하거나 제거")
    coupang = [x for x in items if x.get("platform") == "coupang"]
    convertible = [x for x in coupang if x.get("productKey") or re.search(r"/vp/products/\d+", x.get("url") or "")]
    print(f"쿠팡 딜 {len(coupang)}건 중 파트너스 변환 가능 {len(convertible)}건 "
          f"(나머지는 productKey/상품 직링크 필요)")
print(f"{name}: {len(items)}건, 오류 {len(errors)}, 경고 {len(warnings)}")
for e in errors: print("ERROR", e)
for w in warnings: print("WARN", w)
sys.exit(1 if errors else 0)
