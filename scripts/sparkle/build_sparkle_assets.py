#!/usr/bin/env python3
"""근육 반짝 피날레 에셋 생성 (개발용, 앱 실행에는 필요 없음)
입력: source-front.jpg (720x1280 정면 일러스트), polys.py (근육별 손 폴리곤, 576x1024 좌표)
      여자 버전: source-front-female.jpg + polys_female.py → assets/celebrate/female/sparkle/, points-female.json
출력: assets/celebrate/sparkle/  (여자: assets/celebrate/female/sparkle/)
  art.jpg        원본 일러스트
  art-lit.jpg    분홍-금빛으로 미리 밝힌 일러스트 (근육 마스크로 잘라 겹쳐 씀 → 런타임 CSS filter 불필요)
  m_<근육>.png   채움 마스크 (흰색+알파), e_<근육>.png 경계 림, b_<근육>.png 몸 밖 오라(몸 안쪽은 약하게)
  aura.png       몸 전체 실루엣 오라 (뒷근육만 한 날 등 대체 연출)
  (scripts/sparkle/points.json) 근육별 중심·bbox·스파클 샘플 위치(0~1), 얼굴·주먹 금지 영역 → workoutSparkleFinale.js POINTS에 그대로 넣는다
필요: python3, numpy, scipy, pillow.   실행: python3 scripts/sparkle/build_sparkle_assets.py [male|female]
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
VARIANT = sys.argv[1] if len(sys.argv) > 1 else 'male'
if VARIANT == 'female':
    from polys_female import P, KEEPOUT  # noqa: E402
    OUT = os.path.join(HERE, '..', '..', 'assets', 'celebrate', 'female', 'sparkle')
    SRC, POINTS_FILE = 'source-front-female.jpg', 'points-female.json'
else:
    from polys import P  # noqa: E402
    KEEPOUT = [[300, 88, 422, 248],   # 얼굴·머리
               [196, 150, 294, 214],  # 왼쪽 주먹
               [446, 150, 530, 214]]  # 오른쪽 주먹
    OUT = os.path.join(HERE, '..', '..', 'assets', 'celebrate', 'sparkle')
    SRC, POINTS_FILE = 'source-front.jpg', 'points.json'
os.makedirs(OUT, exist_ok=True)
W, H = 720, 1280
src = Image.open(os.path.join(HERE, SRC)).convert('RGB').resize((W, H))
a = np.asarray(src).astype(float)

# 1) 몸 실루엣: 진한 외곽선을 벽으로 보고 바깥에서 flood-fill → 나머지가 몸
lum = a @ [.299, .587, .114]
bar = ndi.binary_dilation(lum < 120, iterations=2)
lab, _ = ndi.label(~bar)
seeds = set(lab[0:H:40, 3]) | set(lab[3, 0:W:40]) | set(lab[0:H:40, W - 4]) | set(lab[H - 4, 0:W:40])
seeds.discard(0)
body = ndi.binary_fill_holes(~np.isin(lab, list(seeds)))
body = ndi.binary_opening(body, iterations=2)
l2, n2 = ndi.label(body)
body = l2 == (1 + int(np.argmax(ndi.sum(body, l2, range(1, n2 + 1)))))
bodyf = ndi.gaussian_filter(ndi.binary_erosion(body, iterations=1).astype(float), 1.0)

# 2) 분홍-금빛 미리 밝힌 일러스트: 살짝 밝게 + 채도 + 위 분홍→아래 금빛 soft-light 틴트 (하얗게 뜨지 않게 밝기는 낮게)
def soft_light(b, s):
    return np.where(s <= .5, b - (1 - 2 * s) * b * (1 - b), b + (2 * s - 1) * ((np.where(b <= .25, ((16 * b - 12) * b + 4) * b, np.sqrt(b))) - b))
x = a / 255
gray = x @ [.299, .587, .114]
x = gray[..., None] + (x - gray[..., None]) * 1.25        # 채도 ↑ (밝기는 거의 그대로 → 하얗게 뜨지 않음)
yy = np.linspace(0, 1, H)[:, None, None]
gain = (1 - yy) * np.array([1.06, .92, 1.05]) + yy * np.array([1.07, .99, .90])   # 위 분홍 → 아래 금빛
x = x * gain
l2 = x @ [.299, .587, .114]
hi = np.clip((l2 - .55) / .35, 0, 1)[..., None]            # 하이라이트만 윤기 있게
x = x + hi * hi * np.array([.10, .07, .05])
x = np.clip(x, 0, 1)
lit = Image.fromarray((x * 255).astype('uint8'))
lit.save(os.path.join(OUT, 'art-lit.jpg'), quality=84, optimize=True, progressive=True)
src.save(os.path.join(OUT, 'art.jpg'), quality=84, optimize=True, progressive=True)

def save_alpha(arr, name, size):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype('uint8')).resize(size, Image.LANCZOS)
    rgba = Image.new('LA', size, (255, 0)); rgba.putalpha(im)
    rgba.save(os.path.join(OUT, name), optimize=True)

MS = (432, 768); BS = (216, 384)
rng = np.random.default_rng(7)
pts = {'_keepout': [], '_size': [576, 1024]}
for k, polys in P.items():
    m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
    for p in polys: d.polygon([(px * 1.25, py * 1.25) for px, py in p], fill=255)
    f = ndi.gaussian_filter(np.asarray(m).astype(float) / 255, 5.5)
    al = np.clip(f * bodyf * 1.25, 0, 1); al[al < .04] = 0
    save_alpha(al, f'm_{k}.png', MS)
    rim = np.clip(ndi.gaussian_filter(al, 1.5) - ndi.gaussian_filter(al, 5), 0, 1) * 3.5 * (bodyf > .5)
    save_alpha(rim, f'e_{k}.png', MS)
    big = ndi.gaussian_filter(ndi.binary_dilation(al > .3, iterations=6).astype(float), 13)
    big = np.clip(big * 1.15, 0, 1) * (1 - .82 * bodyf)          # 몸 안쪽은 약하게 → 여러 근육이 켜져도 피부가 하얗게 뜨지 않음
    save_alpha(big, f'b_{k}.png', BS)
    ys, xs = np.nonzero(al > .6)
    idx = rng.choice(len(xs), size=min(16, len(xs)), replace=False)
    pts[k] = {'c': [round(float(xs.mean() / W), 4), round(float(ys.mean() / H), 4)],
              'bbox': [round(xs.min() / W, 4), round(ys.min() / H, 4), round(xs.max() / W, 4), round(ys.max() / H, 4)],
              'p': [[round(xs[i] / W, 4), round(ys[i] / H, 4)] for i in idx]}
aura = ndi.gaussian_filter(ndi.binary_dilation(body, iterations=8).astype(float), 16) * (1 - .8 * bodyf)
save_alpha(np.clip(aura * 1.2, 0, 1), 'aura.png', BS)
# 얼굴·주먹 금지 영역 (0~1, x0,y0,x1,y1) — +N 글자가 겹치지 않게
pts['_keepout'] = [[round(v, 4) for v in (x0 / 576, y0 / 1024, x1 / 576, y1 / 1024)] for x0, y0, x1, y1 in KEEPOUT]
json.dump(pts, open(os.path.join(HERE, POINTS_FILE), 'w'), separators=(',', ':'))
# 모듈(workoutSparkleFinale.js)의 POINTS(여자: POINTS_FEMALE) 상수도 이 값과 같아야 한다 (test-workout-sparkle-finale.js가 확인)
print('ok', sorted(os.listdir(OUT)))
