/** 默认布阵：仅玄剑娥出战 */

import type { GameSessionState } from "./session";

export interface FormationSlot {
  unitId: string;
  row: number;
  col: number;
}

/**
 * 斜 30° 五人站阵的 5 个槽位（从最后排到最前排，视觉沿 "/" 从左下到右上）。
 * 每个槽位对应一组 row/col，保持引擎与关卡数据不变；默认三人占中间 1/2/3 槽。
 */
export const DIAG_CELLS: ReadonlyArray<{ row: number; col: number }> = [
  { row: 0, col: 2 }, // 槽0 最后
  { row: 1, col: 0 }, // 槽1
  { row: 1, col: 1 }, // 槽2 中
  { row: 1, col: 2 }, // 槽3
  { row: 2, col: 0 }, // 槽4 最前
];

/**
 * 按队伍人数把第 index 个成员放到指定槽位。
 * 人数→槽位：1→[2]、2→[2,3]、3→[1,2,3]、4→[1,2,3,4]、5→[0,1,2,3,4]。
 * 单人站中间的槽2（画面正中），人数增加向两侧铺开，满员占满 0..4。
 */
const SLOT_BY_COUNT: ReadonlyArray<ReadonlyArray<number>> = [
  [],
  [2],
  [2, 3],
  [1, 2, 3],
  [1, 2, 3, 4],
  [0, 1, 2, 3, 4],
];
export function slotForCount(index: number, count: number): number {
  const slots = SLOT_BY_COUNT[Math.min(Math.max(count, 1), 5)];
  return slots[Math.min(Math.max(index, 0), slots.length - 1)];
}

/** 把 row/col 映射到斜排槽位索引 0..4 */
export function diagSlot(row: number, col: number): number {
  const i = DIAG_CELLS.findIndex((d) => d.row === row && d.col === col);
  if (i >= 0) return i;
  // 非标准格：按 col 兜底到最接近的槽
  if (col === 0) return row === 0 ? 0 : row === 2 ? 4 : 1;
  if (col === 2) return row === 0 ? 0 : row === 2 ? 4 : 3;
  return 2;
}

export const DEFAULT_FORMATION: FormationSlot[] = [
  { unitId: "xuanjiane", row: 1, col: 1 },
  { unitId: "xuetuan", row: 1, col: 2 },
];

/** 按会话中的实际英雄与宠物生成布阵，避免继续把玄剑娥写入其他种族阵容。 */
export function formationForSession(session: GameSessionState): FormationSlot[] {
  const units = [
    ...session.units.filter((unit) => unit.kind === "hero"),
    ...session.units.filter((unit) => unit.kind === "pet"),
  ];
  return units.map((unit, index) => {
    const { row, col } = DIAG_CELLS[slotForCount(index, units.length)];
    return { unitId: unit.unitId, row, col };
  });
}

/** 保证 3×3 内不重叠地放下玩家；若目标格被占则找最近空位 */
export function placeUnit(
  slots: FormationSlot[],
  unitId: string,
  row: number,
  col: number,
): FormationSlot[] {
  const next = slots.map((s) => ({ ...s }));
  const me = next.find((s) => s.unitId === unitId);
  if (!me) return next;
  const occupant = next.find((s) => s.unitId !== unitId && s.row === row && s.col === col);
  if (occupant) {
    // 交换
    occupant.row = me.row;
    occupant.col = me.col;
  }
  me.row = row;
  me.col = col;
  return next;
}
