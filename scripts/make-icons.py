# 틴톨 앱 아이콘 생성 — 디자인 토큰은 lib/tokens.ts(#23374a/#804324/#f8ede3)와 동일
# 렌더: 아이보리 배경 + 남색 달력 카드 + 러스트 헤더(DEC) + 도트 그리드 + 러스트 원 안의 "14"
from PIL import Image, ImageDraw, ImageFont
import glob

IVORY = (248, 237, 227, 255)
NAVY = (35, 55, 74, 255)
RUST = (128, 67, 36, 255)
WHITE = (255, 255, 255, 255)
DOT = (248, 237, 227, 110)

DEJAVU = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def render_mark(px, card_c=NAVY, hdr_c=RUST, dot_c=DOT, num_c=WHITE):
    """달력 마크만 투명 배경에 렌더링. 디자인 기준 캔버스 1024, 카드 700x640 중앙."""
    im = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    u = px / 1024.0
    card = [int(162 * u), int(192 * u), int(862 * u), int(832 * u)]
    r = int(120 * u)
    d.rounded_rectangle(card, r, fill=card_c)
    hdr_h = int(160 * u)
    d.rounded_rectangle([card[0], card[1], card[2], card[1] + hdr_h], r, fill=hdr_c)
    d.rectangle([card[0], card[1] + hdr_h - r, card[2], card[1] + hdr_h], fill=hdr_c)
    f_hdr = ImageFont.truetype(DEJAVU, int(84 * u))
    d.text(((card[0] + card[2]) / 2, card[1] + hdr_h / 2), 'DEC',
           font=f_hdr, fill=num_c, anchor='mm')
    body_top = card[1] + hdr_h + int(40 * u)
    body_bot = card[3] - int(50 * u)
    n = 4
    cw = (card[2] - card[0]) / n
    for i in range(n):
        for j in range(n):
            cx = card[0] + cw * (i + 0.5)
            cy = body_top + (body_bot - body_top) * (j + 0.5) / n
            if j * n + i == 9:  # 지난 10년의 오늘 — 강조 셀
                rr = int(56 * u)
                d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=hdr_c)
                d.text((cx, cy), '14', font=ImageFont.truetype(DEJAVU, int(64 * u)),
                       fill=num_c, anchor='mm')
            else:
                rr = int(18 * u)
                d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=dot_c)
    return im


def with_bg(mark, bg):
    im = Image.new('RGBA', mark.size, bg)
    im.alpha_composite(mark)
    return im


# 1) assets/icon.png — 1024x1024 아이보리 배경
icon = with_bg(render_mark(1024), IVORY)
icon.convert('RGB').save('assets/icon.png')

# 2) 안드로이드 적응형: foreground(마크 66% 중앙, 투명) / background(단색 아이보리) / monochrome(흰색)
fg = render_mark(1024).resize((676, 676), Image.LANCZOS)
fg_im = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
fg_im.alpha_composite(fg, (174, 174))
fg_im.save('assets/android-icon-foreground.png')
Image.new('RGBA', (1024, 1024), IVORY).convert('RGB').save('assets/android-icon-background.png')
mono = render_mark(1024, card_c=WHITE, hdr_c=WHITE, dot_c=(255, 255, 255, 200),
                   num_c=NAVY).resize((676, 676), Image.LANCZOS)
mono_im = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
mono_im.alpha_composite(mono, (174, 174))
mono_im.save('assets/android-icon-monochrome.png')

# 3) splash-icon(마크 중앙) / favicon(48)
splash = with_bg(render_mark(1024), IVORY)
splash.convert('RGB').save('assets/splash-icon.png')
icon.convert('RGB').resize((48, 48), Image.LANCZOS).save('assets/favicon.png')

for f in ('icon.png', 'android-icon-foreground.png', 'android-icon-background.png',
          'android-icon-monochrome.png', 'splash-icon.png', 'favicon.png'):
    im = Image.open(f'assets/{f}')
    print(f, im.size, im.mode)
print('ICONS_OK')
