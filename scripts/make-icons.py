# 틴톨 앱 아이콘 — 라인아트 리디자인 (심플·선명)
# 달력 외곽선 + 바인더 링 2개 + 구분선 + 도트 그리드 + 강조 도트 1개
# 통일 스트로크(1024 기준 48px), 라운드 캡, 그라데이션·음영 없음, 텍스트 없음
from PIL import Image, ImageDraw

W = 48          # 메인 스트로크
CARD = (212, 300, 812, 822)
R = 110
RING_X = (392, 632)
RING_TOP = 196
DOTS = [(322, 596), (512, 596), (702, 596), (322, 726), (512, 726), (702, 726)]
DOT_R = 26
ACCENT = DOTS[0]
ACCENT_R = 58

COBALT = (43, 79, 224, 255)
CORAL = (255, 77, 64, 255)
AMBER = (255, 196, 0, 255)
TEAL = (0, 168, 150, 255)
WHITE = (255, 255, 255, 255)
IVORY = (250, 245, 235, 255)


def rounded_cap_line(d, p1, p2, c, w=W):
    d.line([p1, p2], fill=c, width=w)
    r = w // 2
    for (x, y) in (p1, p2):
        d.ellipse([x - r, y - r, x + r, y + r], fill=c)


def render_mark(px, line_c, dot_c, accent_c, bg=None):
    """라인아트 달력 마크. bg=None이면 투명."""
    im = Image.new('RGBA', (px, px), (0, 0, 0, 0) if bg is None else bg)
    d = ImageDraw.Draw(im)
    u = px / 1024.0
    card = [int(v * u) for v in CARD]
    w = max(8, int(W * u))
    d.rounded_rectangle(card, radius=int(R * u), outline=line_c, width=w)
    for x in RING_X:
        rounded_cap_line(d, (int(x * u), int(RING_TOP * u)),
                         (int(x * u), int(CARD[1] * u + 70 * u)), line_c, w)
    d.rectangle([card[0] + w // 2, int(470 * u), card[2] - w // 2, int(470 * u) + w],
                fill=line_c)  # 헤더 구분선(카드 내부, 버트 캡)
    for i, (cx, cy) in enumerate(DOTS):
        c = accent_c if (cx, cy) == ACCENT else dot_c
        r = int((ACCENT_R if (cx, cy) == ACCENT else DOT_R) * u)
        d.ellipse([cx * u - r, cy * u - r, cx * u + r, cy * u + r], fill=c)
    return im


def with_bg(mark, bg):
    im = Image.new('RGBA', mark.size, bg)
    im.alpha_composite(mark)
    return im


VARIANTS = {
    'A-white-cobalt': dict(line=COBALT, dot=COBALT, accent=CORAL, bg=WHITE),
    'B-cobalt-white': dict(line=WHITE, dot=WHITE, accent=AMBER, bg=COBALT),
    'C-ivory-teal': dict(line=TEAL, dot=TEAL, accent=CORAL, bg=IVORY),
}

import os
os.makedirs('agent-runs/icon-variants', exist_ok=True)
marks = {}
for name, v in VARIANTS.items():
    im = with_bg(render_mark(1024, v['line'], v['dot'], v['accent'], v['bg']), v['bg'])
    im.convert('RGB').save(f'agent-runs/icon-variants/{name}-1024.png')
    marks[name] = render_mark(1024, v['line'], v['dot'], v['accent'])  # 투명 마크 보관

# 다운스케일 스트립: 변형 3행 × 1024/180/48열, 회색 바탕
GAP, COLS = 40, [1024, 180, 48]
rows = [im.convert('RGB') for im in
        (with_bg(marks[n], VARIANTS[n]['bg']) for n in VARIANTS)]
strip = Image.new('RGB', (1024 + 180 + 48 + GAP * 4,
                          (1024 + GAP) * 3 + GAP), (120, 120, 120))
for r_i, (name, row) in enumerate(zip(VARIANTS, rows)):
    y = GAP + r_i * (1024 + GAP)
    x = GAP
    for s in COLS:
        cell = row.resize((s, s), Image.LANCZOS)
        strip.paste(cell, (x, y))
        x += s + GAP
strip.save('agent-runs/icon-variants/downscale-strip.png')
print('VARIANTS_OK', list(VARIANTS))

# ── 적용 단계: 기본 변형을 assets/에 반영 (바꾸려면 CHOICE만 수정) ──
CHOICE = 'A-white-cobalt'
sel = VARIANTS[CHOICE]
mark = marks[CHOICE]
with_bg(mark, sel['bg']).convert('RGB').save('assets/icon.png')
fg = mark.resize((676, 676), Image.LANCZOS)
fg_im = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
fg_im.alpha_composite(fg, (174, 174))
fg_im.save('assets/android-icon-foreground.png')
Image.new('RGBA', (1024, 1024), sel['bg']).convert('RGB').save('assets/android-icon-background.png')
mono = render_mark(1024, WHITE, WHITE, WHITE).resize((676, 676), Image.LANCZOS)
mono_im = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
mono_im.alpha_composite(mono, (174, 174))
mono_im.save('assets/android-icon-monochrome.png')
with_bg(mark, sel['bg']).convert('RGB').save('assets/splash-icon.png')
with_bg(mark, sel['bg']).convert('RGB').resize((48, 48), Image.LANCZOS).save('assets/favicon.png')
print('APPLIED', CHOICE)
