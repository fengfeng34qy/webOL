/**
 * 为 A-pose 角色图生成 Phaser Mesh2D 网格数据（顶点 + 三角形）。
 * 网格顶点按权重绑定到虚拟骨骼区域，供运行时骨骼变形使用。
 */
const fs = require('fs');
const path = require('path');

const W = 1024, H = 1536;
const COLS = 14, ROWS = 20;

const vertices = [];   // x, y, u, v
const indices = [];    // a, b, c, page

for (let row = 0; row <= ROWS; row++) {
  for (let col = 0; col <= COLS; col++) {
    const x = Math.round(col * W / COLS);
    const y = Math.round(row * H / ROWS);
    const u = col / COLS;
    const v = row / ROWS;
    vertices.push(x, y, u, v);
  }
}

const stride = COLS + 1;
for (let row = 0; row < ROWS; row++) {
  for (let col = 0; col < COLS; col++) {
    const a = row * stride + col;
    const b = a + 1;
    const c = a + stride;
    const d = c + 1;
    indices.push(a, b, c, 0, b, d, c, 0);
  }
}

const out = path.join(__dirname, '../prototypes/linger-mesh/data/mesh.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({
  width: W, height: H, cols: COLS, rows: ROWS,
  vertices, indices
}));
console.log('生成', out, '顶点', vertices.length / 4, '三角形', indices.length / 4);
