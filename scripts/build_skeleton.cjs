#!/usr/bin/env node
/**
 * 生成灵儿 DragonBones 骨架数据（4.0 格式，配 dragonbones@1.0.2 runtime）。
 * 部件来自 scripts/split_parts.py，锚点为原图中的关节位置。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '../public/assets/units/hd/parts');
const POS = JSON.parse(fs.readFileSync(path.join(ROOT, 'positions.json'), 'utf8'));

// 部件 -> 骨骼 映射，及骨骼原点（原图像素坐标，即关节位置）
const PARTS = [
  { name: 'body',     bone: 'body',      origin: [400, 620] },
  { name: 'head',     bone: 'head',      origin: [400, 330] },
  { name: 'arm_draw', bone: 'arm_draw',  origin: [330, 420] },
  { name: 'arm_bow',  bone: 'arm_bow',   origin: [490, 420] },
  { name: 'bow',      bone: 'bow',       origin: [690, 450] },
];

const bones = [
  { name: 'root', length: 0, transform: {} },
  { name: 'body', parent: 'root', length: 100, transform: {} },
  { name: 'head', parent: 'body', length: 60, transform: {} },
  { name: 'arm_draw', parent: 'body', length: 80, transform: {} },
  { name: 'arm_bow', parent: 'body', length: 80, transform: {} },
  { name: 'bow', parent: 'arm_bow', length: 60, transform: {} },
];

const slots = PARTS.map(p => ({ name: p.name, parent: p.bone, z: PARTS.indexOf(p) }));

const skinSlots = PARTS.map(p => {
  const [px, py] = POS[p.name + '.png'];
  const [ox, oy] = p.origin;
  // display 相对骨骼原点的偏移 = 部件左上角 - 骨骼原点
  return {
    name: p.name,
    display: [{ type: 'image', name: 'parts/' + p.name, transform: { x: px - ox, y: py - oy, skX: 0, skY: 0, scX: 1, scY: 1 } }]
  };
});

// 关键帧工具：transform 里 skX/skY 是 shear（骨骼动画用旋转需转换），
// 这里用 x/y 位移 + scX/scY 缩放做小幅动作，避免 shear 旋转的复杂性。
function frame(duration, transform) {
  return { duration, tweenEasing: 0.5, transform: transform || {} };
}
function animTrack(boneName, frames) {
  return { name: boneName, frame: frames };
}

const animations = [
  {
    name: 'idle', duration: 60, playTimes: 0,
    bone: [
      animTrack('body', [frame(30, { y: 0, scX: 1, scY: 1 }), frame(30, { y: 3, scX: 1.01, scY: 0.99 })]),
      animTrack('head', [frame(30, { y: 0 }), frame(30, { y: -2 })]),
    ],
    slot: []
  },
  {
    name: 'bow_draw', duration: 30, playTimes: 1,
    bone: [
      // 拉弦臂向后拉（x 负方向）
      animTrack('arm_draw', [frame(0, { x: 0 }), frame(18, { x: -18 }), frame(12, { x: -18 })]),
      // 持弓臂微向前推
      animTrack('arm_bow', [frame(0, { x: 0 }), frame(18, { x: 6 }), frame(12, { x: 6 })]),
      animTrack('body', [frame(0, { scX: 1 }), frame(18, { scX: 1.02 }), frame(12, { scX: 1.02 })]),
    ],
    slot: []
  },
  {
    name: 'bow_release', duration: 24, playTimes: 1,
    bone: [
      // 放弦：拉弦臂快速回弹
      animTrack('arm_draw', [frame(0, { x: -18 }), frame(8, { x: 4 }), frame(16, { x: 0 })]),
      animTrack('arm_bow', [frame(0, { x: 6 }), frame(8, { x: -3 }), frame(16, { x: 0 })]),
      animTrack('bow', [frame(0, { x: 0 }), frame(8, { x: 5 }), frame(16, { x: 0 })]),
    ],
    slot: []
  },
];

const skeleton = {
  name: 'linger_skeleton',
  frameRate: 24,
  version: '4.0',
  armature: [{
    name: 'linger',
    bone: bones,
    slot: slots,
    skin: [{ name: '', slot: skinSlots }],
    animation: animations,
  }],
};

const out = path.join(ROOT, 'linger_ske.js');
fs.writeFileSync(out, 'var skeletonData = ' + JSON.stringify(skeleton) + ';');
console.log('生成', out, '骨骼', bones.length, '动画', animations.map(a => a.name).join(','));

// 纹理数据：引用原部件图（已在 ROOT 下）
const texNames = PARTS.map(p => 'parts/' + p.name);
const tex = { imagePath: 'texture.png', SubTexture: [] };
console.log('部件:', texNames.join(', '));
