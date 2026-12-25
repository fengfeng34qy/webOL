# -*- coding: utf-8 -*-
"""程序生成女仙 DragonBones 6.0 数据：真实父子层级骨架 + 网格 + 平滑权重 + cast/idle 关键帧
层级世界矩阵: G[i] = G[parent] · L[i]，L[i]=T(local)·R(theta)
蒙皮公式: v' = Σ w·(G_cur[i] · G_bind[i]⁻¹ · v)
"""
import json, math

OUT='demo/data/nvxia/nvxia_ske.json'
W,H=1280,1920

# ---------- 真实父子层级骨骼：(名称, 父骨骼, 绑定全局x, 绑定全局y) ----------
# 全局坐标用于权重分配；写入数据时转成相对父骨骼的局部坐标（DragonBones 规范）
BONES_G=[
 ('root',      None,       0,    0),
 ('hip',       'root',    670,  900),
 ('spine1',    'hip',     670,  790),
 ('spine2',    'spine1',  670,  670),
 ('chest',     'spine2',  670,  545),
 ('neck',      'chest',   670,  470),
 ('head',      'neck',    670,  340),
 # 持剑侧（画面左 = 角色右）：上臂→前臂→手 真实关节链
 ('armUp-R',   'chest',   548,  545),
 ('armDown-R', 'armUp-R', 455,  720),
 ('hand-R',    'armDown-R',400, 895),
 # 结印侧：上臂→前臂→手
 ('armUp-L',   'chest',   792,  545),
 ('armDown-L', 'armUp-L', 845,  720),
 ('hand-L',    'armDown-L',810, 960),
 # 腿：大腿→小腿
 ('thigh-R',   'hip',     630,  960),
 ('leg-R',     'thigh-R', 625, 1330),
 ('thigh-L',   'hip',     715,  960),
 ('leg-L',     'thigh-L', 720, 1330),
 # 飘带链（右）：挂 chest，三节串联
 ('ribbon-1',  'chest',   850,  620),
 ('ribbon-2',  'ribbon-1',1030, 830),
 ('ribbon-3',  'ribbon-2',1160,1100),
 # 飘带链（左）
 ('ribbon-L1', 'chest',   430,  640),
 ('ribbon-L2', 'ribbon-L1',250, 900),
 # 头发链：挂 head
 ('hair-1',    'head',    740,  380),
 ('hair-2',    'hair-1',  830,  520),
 # 裙摆：挂 hip
 ('skirt-1',   'hip',     590, 1180),
 ('skirt-2',   'hip',     790, 1180),
]
NAME2IDX={n:i for i,(n,_,_,_) in enumerate(BONES_G)}
GLOBAL_POS=[(x,y) for _,_,x,y in BONES_G]
# 转局部坐标：local = global - parent_global（绑定姿态 skX=0 时）
BONES=[]
for i,(n,p,gx,gy) in enumerate(BONES_G):
    if p is None:
        lx,ly=gx,gy
    else:
        px,py=GLOBAL_POS[NAME2IDX[p]]
        lx,ly=gx-px, gy-py
    BONES.append((n,p,lx,ly))
POS=GLOBAL_POS  # 权重/bonePose 用全局绑定坐标

# ---------- 顶点权重：区域 + 距离平滑 ----------
def assign(x,y):
    """返回 [(boneName, weight), ...]，最多 3 根"""
    # 头/冠
    if y<470 and 570<x<790:
        return [('head',0.9),('neck',0.1)]
    # 持剑臂（画面左）：按到手臂折线的距离
    if x<560 and 470<=y<1000:
        if y<640: return [('armUp-R',0.8),('chest',0.2)]
        if y<820: return [('armUp-R',0.3),('armDown-R',0.6),('hand-R',0.1)]
        return [('armDown-R',0.5),('hand-R',0.5)]
    # 结印臂（画面右）
    if x>800 and 470<=y<1050:
        if y<640: return [('armUp-L',0.8),('chest',0.2)]
        if y<840: return [('armUp-L',0.3),('armDown-L',0.6),('hand-L',0.1)]
        return [('armDown-L',0.5),('hand-L',0.5)]
    # 剑（画面左下斜向）
    if x<420 and y>=850:
        return [('hand-R',0.85),('armDown-R',0.15)]
    # 右侧大飘带
    if x>1000 and 600<y<1500:
        if y<950: return [('ribbon-2',0.7),('ribbon-1',0.3)]
        return [('ribbon-3',0.8),('ribbon-2',0.2)]
    if 830<x<=1000 and 500<y<1200 and y<1050:
        return [('ribbon-1',0.6),('ribbon-2',0.4)]
    # 左侧飘带
    if x<320 and 550<y<1500:
        if y<1000: return [('ribbon-L2',0.7),('ribbon-L1',0.3)]
        return [('ribbon-L1',0.8),('ribbon-L2',0.2)]
    if 320<=x<460 and 500<y<1000:
        return [('ribbon-L1',0.7),('armUp-R',0.3)]
    # 头发（画面右侧黑发）
    if x>760 and 300<y<600:
        if y<450: return [('hair-1',0.7),('head',0.3)]
        return [('hair-2',0.8),('hair-1',0.2)]
    # 腿/脚
    if 540<x<760 and y>1280:
        return [('leg-R' if x<670 else 'leg-L',0.7),('hip',0.3)]
    if 540<x<760 and 1000<y<=1280:
        return [('thigh-R' if x<670 else 'thigh-L',0.7),('hip',0.3)]
    # 裙摆
    if y>1050:
        if y<1400: return [('skirt-1' if x<670 else 'skirt-2',0.8),('hip',0.2)]
        return [('skirt-1' if x<670 else 'skirt-2',0.9),('ribbon-3' if x>=670 else 'ribbon-L2',0.1)]
    # 躯干
    if y<600: return [('chest',0.7),('spine2',0.3)]
    if y<720: return [('spine2',0.6),('spine1',0.4)]
    if y<860: return [('spine1',0.6),('hip',0.4)]
    return [('hip',0.8),('spine1',0.2)]

# ---------- 网格：规则网格 ----------
GX,GY=24,36   # 24列×36行 -> 25×37 顶点
verts=[]; uvs=[]; tris=[]
for j in range(GY+1):
    for i in range(GX+1):
        x=W*i/GX; y=H*j/GY
        verts += [round(x,2),round(y,2)]
        uvs += [round(i/GX,5),round(j/GY,5)]
for j in range(GY):
    for i in range(GX):
        a=j*(GX+1)+i; b=a+1; c=a+GX+1; d=c+1
        tris += [a,b,d, a,d,c]

NV=len(verts)//2
# 扁平权重 [count, boneIdx, weight, ...]
weights=[]; used=set()
for v in range(NV):
    x=verts[v*2]; y=verts[v*2+1]
    ws=assign(x,y)
    tot=sum(w for _,w in ws)
    weights.append(len(ws))
    for n,w in ws:
        bi=NAME2IDX[n]; weights += [bi, round(w/tot,5)]; used.add(bi)

# bonePose = 骨骼全局绑定矩阵的逆 [bi, a,b,c,d,tx,ty]
# 绑定姿态所有 skX=0，G_bind[i]=T(global_pos)，其逆=T(-global_pos)
bpose=[]
for bi in sorted(used):
    gx,gy=POS[bi]
    bpose += [bi, 1.0,0.0,0.0,1.0, round(-gx,2), round(-gy,2)]

# ---------- 关键帧 ----------
def frames(keys):
    """keys: [(frame, deltaDeg), ...] -> rotateFrame，首帧duration=到下帧间隔"""
    out=[]
    for i,(f,d) in enumerate(keys):
        dur=(keys[i+1][0]-f) if i+1<len(keys) else 1
        out.append({'duration':dur,'rotate':round(d,3),'tweenEasing':0})
    return out

# cast: 30帧 / 1秒
CAST={
 'armUp-R':   [(0,0),(6,-12),(15,-38),(21,-8),(30,0)],
 'armDown-R': [(0,0),(6,-18),(15,-50),(21,-12),(30,0)],
 'hand-R':    [(0,0),(6,-8),(15,-22),(21,-6),(30,0)],
 'armUp-L':   [(0,0),(6,18),(15,42),(21,14),(30,0)],
 'armDown-L': [(0,0),(6,28),(15,58),(21,20),(30,0)],
 'hand-L':    [(0,0),(6,12),(15,30),(21,10),(30,0)],
 'chest':     [(0,0),(6,-2),(15,4),(21,1),(30,0)],
 'spine2':    [(0,0),(6,-1),(15,3),(21,1),(30,0)],
 'head':      [(0,0),(6,-2),(15,3),(21,1),(30,0)],
 # 飘带延迟 1-2 帧，幅度大
 'ribbon-1':  [(0,0),(8,10),(17,-28),(23,15),(30,0)],
 'ribbon-2':  [(0,0),(9,15),(18,-38),(24,18),(30,0)],
 'ribbon-3':  [(0,0),(10,20),(19,-45),(25,22),(30,0)],
 'ribbon-L1': [(0,0),(8,-10),(17,26),(23,-14),(30,0)],
 'ribbon-L2': [(0,0),(9,-16),(18,36),(24,-18),(30,0)],
 'hair-1':    [(0,0),(7,6),(16,-14),(22,8),(30,0)],
 'hair-2':    [(0,0),(8,8),(17,-18),(23,10),(30,0)],
 'skirt-1':   [(0,0),(8,-4),(17,10),(23,-5),(30,0)],
 'skirt-2':   [(0,0),(8,4),(17,-10),(23,5),(30,0)],
}
# idle: 75帧 / 2.5秒，微幅呼吸摇晃，剑与手稳定
def sine_keys(amp,period,phase=0):
    ks=[]
    for f in range(0,76,5):
        ks.append((f,round(amp*math.sin(2*math.pi*f/period+phase),2)))
    return ks
IDLE={
 'chest': sine_keys(1.5,75),
 'spine2': sine_keys(1.0,75),
 'head': sine_keys(1.2,75,0.5),
 'ribbon-1': sine_keys(5,75),
 'ribbon-2': sine_keys(6,75,0.3),
 'ribbon-3': sine_keys(7,75,0.6),
 'ribbon-L1': sine_keys(4,75,0.8),
 'ribbon-L2': sine_keys(5,75,1.0),
 'hair-1': sine_keys(3,75,0.4),
 'hair-2': sine_keys(3.5,75,0.7),
}

# ---------- 世界角度 → 局部角度转换 ----------
# CAST/IDLE 里定义的是"世界旋转目标"；层级骨骼需要存相对父的局部旋转：
#   local[i] = world[i] - world[parent[i]]
def sample(keys, f, total):
    """在帧 f 处采样世界角度（线性插值，keys 首尾含 total）"""
    pts = [(0, 0.0)] + [(a, b) for a, b in keys]
    if pts[-1][0] < total:
        pts.append((total, 0.0))
    for i in range(len(pts) - 1):
        f0, v0 = pts[i]; f1, v1 = pts[i + 1]
        if f <= f1:
            if f1 == f0: return v1
            return v0 + (v1 - v0) * (f - f0) / (f1 - f0)
    return pts[-1][1]

def to_local(world_dict, total):
    """把世界角度关键帧字典转成局部角度关键帧字典"""
    def world_at(name, f):
        return sample(world_dict[name], f, total) if name in world_dict else 0.0
    out = {}
    for name, keys in world_dict.items():
        parent = next((p for n, p, _, _ in BONES_G if n == name), None)
        # 用原始关键帧的时间点（补上 0 和 total）
        times = sorted(set([0, total] + [t for t, _ in keys]))
        local_keys = []
        for t in times:
            la = world_at(name, t) - (world_at(parent, t) if parent else 0.0)
            local_keys.append((t, round(la, 3)))
        out[name] = local_keys
    return out

def anim_bone_local(world_dict, total):
    loc = to_local(world_dict, total)
    return [{'name': n, 'rotateFrame': frames(k)} for n, k in loc.items() if any(abs(v) > 1e-6 for _, v in k)]

armature={
 'name':'nvxia',
 'bone':[{'name':n, **({'parent':p} if p else {}),
          'transform':{'x':x,'y':y,'skX':0,'skY':0,'scX':1,'scY':1}}
         for n,p,x,y in BONES],
 'skin':[{'name':'skin','slot':[{'name':'body','display':[{
     'name':'nvxia_tex','type':2,
     'vertices':verts,'uvs':uvs,'triangles':tris,
     'weights':weights,'bonePose':bpose,
     'slotPose':[1,0,0,1,0,0],
     'transform':{'x':0,'y':0,'skX':0,'skY':0,'scX':1,'scY':1}
 }]}]}],
 'animation':[
     {'name':'cast','duration':30,'bone':anim_bone_local(CAST, 30)},
     {'name':'idle','duration':75,'bone':anim_bone_local(IDLE, 75)},
 ]
}
data={'data':{'name':'nvxia','frameRate':30,'version':'6.0'},'armature':[armature]}
json.dump(data,open(OUT,'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print('written',OUT)
print('bones',len(BONES),'verts',NV,'tris',len(tris)//3,'weights',len(weights))
print('used bones',sorted(used))
