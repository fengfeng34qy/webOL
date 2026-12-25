from PIL import Image
from pathlib import Path
from collections import deque

src = Path('generated-images/Q版萌宠游戏立绘_一只圆滚滚雪白色的可爱小灵狐幼崽_超大闪亮_2026-11-24T12-48-01.png')
out = Path('public/assets/units')
im = Image.open(src).convert('RGBA')
bbox = im.getbbox()
im = im.crop(bbox)
w, h = im.size
px = im.load()

BG = (249, 249, 249)
def near_bg(r, g, b, tol=9):
    return abs(r - BG[0]) < tol and abs(g - BG[1]) < tol and abs(b - BG[2]) < tol

# 从四边洪水填充：只去掉与边缘连通的背景（狐狸内部白色被描边保护）
visited = bytearray(w * h)
q = deque()
for x in range(w):
    for y in (0, h - 1):
        idx = y * w + x
        if not visited[idx]:
            visited[idx] = 1
            q.append((x, y))
for y in range(h):
    for x in (0, w - 1):
        idx = y * w + x
        if not visited[idx]:
            visited[idx] = 1
            q.append((x, y))

alpha = Image.new('L', (w, h), 255)
ap = alpha.load()
while q:
    x, y = q.popleft()
    r, g, b, _ = px[x, y]
    if not near_bg(r, g, b):
        continue
    ap[x, y] = 0
    for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
        nx, ny = x + dx, y + dy
        if 0 <= nx < w and 0 <= ny < h:
            idx = ny * w + nx
            if not visited[idx]:
                visited[idx] = 1
                q.append((nx, ny))

im.putalpha(alpha)

# 立绘
im.resize((683, 1024), Image.LANCZOS).save(out / 'xuetuan.png')

# 头像：脸部区域（y 18%~58%），居中裁方
head = im.crop((0, round(h * 0.18), w, round(h * 0.58)))
side = min(head.width, head.height)
left = (head.width - side) // 2
top = (head.height - side) // 2
head.crop((left, top, left + side, top + side)).resize((176, 176), Image.LANCZOS).save(out / 'portrait_xuetuan.png')

a = Image.open(out / 'xuetuan.png').convert('RGBA').getchannel('A')
print('立绘 alpha', a.getextrema())
pa = Image.open(out / 'portrait_xuetuan.png').convert('RGBA').getchannel('A')
print('头像 alpha', pa.getextrema())
