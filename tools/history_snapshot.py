"""Build a compact 90-day archive of published prices from git and the working copy."""
from pathlib import Path
import json, subprocess
from datetime import datetime, timedelta

root = Path(__file__).resolve().parents[1]
path = 'data/deals.json'
def git(*args):
    return subprocess.check_output(['git', *args], cwd=root)

def build():
    current = json.loads((root / path).read_text(encoding='utf8'))
    now = datetime.fromisoformat(current['meta']['updatedAt'])
    products = {d['id']: d for d in current['deals']}
    archive = {key: {} for key in products}
    for rev in git('rev-list', 'HEAD', '--', path).decode().split():
        item = json.loads(git('show', rev + ':' + path))
        date = datetime.fromisoformat(item['meta']['updatedAt'])
        if date < now - timedelta(days=90) or date > now:
            continue
        for d in item['deals']:
            p = products.get(d['id'])
            if p and all(p.get(k)==d.get(k) for k in ('platform','spec','url','name')):
                archive[d['id']].setdefault(date.isoformat(), d['price'])
    result = {}
    for key, prices in archive.items():
        prices[now.isoformat()] = products[key]['price']
        result[key] = [products[key]['url'], products[key]['spec'], sorted(prices.items())]
    (root/'data/history.json').write_text(json.dumps(result, ensure_ascii=False, indent=1)+'\n', encoding='utf8')
if __name__ == '__main__':
    build()
