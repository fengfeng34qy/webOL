# -*- coding: utf-8 -*-
"""从灰背景女仙立绘抠出透明版：边缘 flood-fill + 羽化"""
import numpy as np
from PIL import Image
from collections import deque

SRC='public/assets/images/女仙.png'
OUT='generated-images/nvxia/nvxia_transparent.png'

im=Image.open(SRC).convert('RGB')
a=np.asarray(im).astype(np.int16)
H,W=a.shape[:2]
print('size',W,H)

# 背景是中性灰(RGB三通道接近)，亮度124-153；角色为彩色或亮白
# 判定背景候选：通道差小(中性) 且 亮度在 100~175
mx=a.max(axis=2); mn=a.min(axis=2)
neutral=(mx-mn)<=12
bright=(a.mean(axis=2)>=100)&(a.mean(axis=2)<=185)
cand=neutral&bright

# 从四边 flood fill，只在 cand 区域扩展，得到与边缘连通的背景
mask=np.zeros((H,W),dtype=bool)
q=deque()
for x in range(W):
    for y in (0,H-1):
        if cand[y,x] and not mask[y,x]: mask[y,x]=True; q.append((y,x))
for y in range(H):
    for x in (0,W-1):
        if cand[y,x] and not mask[y,x]: mask[y,x]=True; q.append((y,x))
print('seeds',len(q))
while q:
    y,x=q.popleft()
    for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
        ny,nx=y+dy,x+dx
        if 0<=ny<H and 0<=nx<W and cand[ny,nx] and not mask[ny,nx]:
            mask[ny,nx]=True; q.append((ny,nx))

# 羽化边缘：用 3x3 邻域统计做软 alpha
def erode(m,iters=2):
    r=m.copy()
    for _ in range(iters):
        p=np.pad(r,1,constant_values=False)
        r=(p[1:-1,1:-1]&p[:-2,1:-1]&p[2:,1:-1]&p[1:-1,:-2]&p[1:-1,2:])
    return r
core=erode(mask,2)
alpha=np.where(core,0.0, np.where(mask,0.5,1.0)).astype(np.float32)
# 3x3 box blur 两次近似高斯羽化
for _ in range(2):
    p=np.pad(alpha,1,mode='edge')
    alpha=(p[:-2,1:-1]+p[2:,1:-1]+p[1:-1,:-2]+p[1:-1,2:]+p[1:-1,1:-1]*4)/8
alpha=(alpha*255).astype(np.uint8)

rgba=np.dstack([np.asarray(im),alpha])
out=Image.fromarray(rgba,'RGBA')
out.save(OUT)
print('saved',OUT,'transparent px',int((alpha<10).sum()),'opaque px',int((alpha>245).sum()))
