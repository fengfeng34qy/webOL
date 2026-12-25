from PIL import Image, ImageDraw
from pathlib import Path

src = Path('generated-images/Q版萌宠游戏立绘_一只圆滚滚雪白色的可爱小灵狐幼崽_超大闪亮_2026-11-24T12-48-01.png')
out = Path('public/assets/units')
im = Image.open(src).convert('RGBA')
bbox = im.getbbox()
im = im.crop(bbox)
w, h = im.size

# 脸部区域（y 18%~58%），居中裁正方形
head = im.crop((0, round(h * 0.18), w, round(h * 0.58)))
side = min(head.width, head.height)
left = (head.width - side) // 2
top = (head.height - side) // 2
head = head.crop((left, top, left + side, top + side))

# 放大到 200 再裁圆形，抗锯齿
S = 200
head = head.resize((S, S), Image.LANCZOS)
mask = Image.new('L', (S, S), 0)
d = ImageDraw.Draw(mask)
d.ellipse((2, 2, S - 3, S - 3), fill=255)
# 收缩 6px 让脸完整在圆内
head = head.resize((176, 176), Image.LANCZOS)
mask = mask.resize((176, 176), Image.LANCZOS)
head.putalpha(mask)
head.save(out / 'portrait_xuetuan.png')

a = head.getchannel('A')
print('圆形头像 alpha', a.getextrema(), '角落', head.getpixel((2, 2)), '中心', head.getpixel((88, 88)))

# 深色底预览
bg = Image.new('RGBA', head.size, (10, 20, 32, 255))
bg.alpha_composite(head)
bg.convert('RGB').save('/tmp/pet_round_preview.png')
