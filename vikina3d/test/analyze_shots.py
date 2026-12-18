# analyze_shots.py — быстрая проверка скриншотов: доминирующие цвета по зонам
from PIL import Image
from collections import Counter
import sys, os

SHOTS = os.path.join(os.path.dirname(__file__), 'shots')

def zone_stats(img, box):
    x0, y0, x1, y1 = box
    crop = img.crop((x0, y0, x1, y1)).resize((40, 30))
    c = Counter(crop.getdata())
    total = sum(c.values())
    return [(f'#{r:02x}{g:02x}{b:02x}', n / total) for (r, g, b), n in c.most_common(3)]

for name in sorted(os.listdir(SHOTS)):
    if not name.endswith('.png'):
        continue
    img = Image.open(os.path.join(SHOTS, name)).convert('RGB')
    W, H = img.size
    print(f'\n=== {name} ({W}x{H}) ===')
    print('  верх (небо):  ', zone_stats(img, (0, 0, W, H // 6)))
    print('  центр:        ', zone_stats(img, (W // 4, H // 3, 3 * W // 4, 2 * H // 3)))
    print('  низ (земля):  ', zone_stats(img, (0, 5 * H // 6, W, H)))
    # уникальность цветов во всём кадре
    small = img.resize((160, 100))
    uniq = len(set(small.getdata()))
    print(f'  уникальных цветов (160x100): {uniq}')