import re, glob

LIMITS = {'short': 80, 'subtitle': 30, 'promo': 170, 'full': 4000}

for f in sorted(glob.glob('stores/metadata-*.md')):
    t = open(f).read()
    # each metadata field is a bullet line right after its heading
    bullets = re.findall(r'## ([^\n]+)\n- (.+)', t)
    fields = {}
    for head, val in bullets:
        h = head.lower()
        if '짧은' in h or 'short description' in h or '簡単な説明' in h or '简短说明' in h or '簡短說明' in h:
            fields['short'] = val
        elif '부제' in h or 'subtitle' in h or 'サブタイトル' in h or '副标题' in h or '副標題' in h:
            fields['subtitle'] = val
        elif '프로모션' in h or 'promotional' in h or 'プロモーション' in h or '促销' in h or '促銷' in h:
            fields['promo'] = val
    # full description is prose between its heading and the next '## '
    m = re.search(r'## (?:전체 설명|Full Description|詳細な説明|完整说明|完整說明)[^\n]*\n(.*?)(?=\n## )', t, re.S)
    if m:
        fields['full'] = m.group(1).strip()
    print(f)
    all_ok = True
    for k in ('short', 'subtitle', 'promo', 'full'):
        v = fields.get(k)
        if v is None:
            print(f'  {k}: MISSING')
            all_ok = False
            continue
        over = len(v) > LIMITS[k]
        if over:
            all_ok = False
        print(f'  {k}: {len(v)}/{LIMITS[k]} {"OVER" if over else "OK"} | {v[:60]}')
    print('  =>', 'OK' if all_ok else 'FAIL')
