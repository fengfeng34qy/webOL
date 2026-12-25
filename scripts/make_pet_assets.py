from PIL import Image
from pathlib import Path

src = Path('generated-images/Q版萌宠游戏立绘_一只圆滚滚雪白色的可爱小灵狐幼崽_超大闪亮_2026-11-24T12-48-01.png')
out = Path('public/assets/units')
im = Image.open(src).convert('RGBA')
print('源图', im.size)

# 裁掉四周大面积透明边，保留主体
bbox = im.getbbox()
im = im.crop(bbox)
print('去透明边', im.size)

# 立绘：等比缩放到高 1024（宽度按比例），放中间
h = 1024
w = round(im.width * h / im.height)
standee = im.resize((w, h), Image.LANCZOS)
standee.save(out / 'xuetuan.png')
print('立绘', standee.size)

# 头像：取脸部区域（y 约 18%~58%，含眼/鼻/嘴），居中裁成正方形再缩到 176x176
head = im.crop((0, round(im.height * 0.18), im.width, round(im.height * 0.58)))
side = min(head.width, head.height)
left = (head.width - side) // 2
top = (head.height - side) // 2
head = head.crop((left, top, left + side, top + side))
portrait = head.resize((176, 176), Image.LANCZOS)
portrait.save(out / 'portrait_xuetuan.png')
print('头像', portrait.size)
