/** 回合状态机：stepRound 与全量模拟 simulateBattle。 */
import { SKILLS, learnedSpellsForUnit, petSpellsForLevel, spellMpCost, type SkillDef } from "../../data/skills";
import { itemById } from "../../data/items";
import { isPlayerAction, type UnitRuntime, type BattleState, type BattleEvent, type BattleSetup, type BattleResult, type EnemyCatalog, type PlayerAction, type BattleCommands } from "./types";
import { aliveOf, createBattleState, effectiveStat, hasStatus, spellMasteryValue, playerHeroUid } from "./units";
import { isValidManualTarget, chooseChaosTarget } from "./targeting";
import { performSkill, useBattleItem, emitSkillEvent, grantSpellMastery } from "./skill";
import { chooseEnemySkill, autoPlayerAction, autoPlayerCommands } from "./ai";

const POTION_MP = 40; // 蓝药回蓝量（回合末自然回蓝已移除）

function sleepBlocksAction(actor: UnitRuntime, action?: PlayerAction): boolean {
  if (!hasStatus(actor, "sleep")) return false;
  if (!action) return true;
  return action.kind !== "item" || (itemById(action.itemId)?.use?.hp ?? 0) <= 0;
}

/**
 * 推进一个完整回合：所有我方单位分别下令，再按速度统一结算。
 * 单动作旧签名动态映射到当前主角，其余我方单位按职业自动行动。
 */
export function stepRound(st: BattleState, input: PlayerAction | BattleCommands): BattleEvent[] {
  const events: BattleEvent[] = [];
  if (st.winner) return events;
  const heroUid = playerHeroUid(st);
  const commands: BattleCommands = isPlayerAction(input)
    ? heroUid ? { [heroUid]: input } : {}
    : input;
  st.round += 1;
  st.defending.clear();
  st.guards = {};
  st.neidanCountered.clear();
  events.push({ t: "round", round: st.round });

  const { units, rng } = st;
  const playersAlive = () => aliveOf(units, "player");
  const enemiesAlive = () => aliveOf(units, "enemy");

  // 每回合按 SPD 降序；同 SPD 用开局固定的随机权重（第一回合随机、之后不变）
  const order = [...playersAlive(), ...enemiesAlive()].sort((a, b) => {
    const sa = effectiveStat(a, "spd");
    const sb = effectiveStat(b, "spd");
    if (sb !== sa) return sb - sa;
    return (st.speedTiebreak[b.uid] ?? 0) - (st.speedTiebreak[a.uid] ?? 0);
  });

  // 防御与保护从回合开始生效，避免高速敌人先手时绕过指令。
  for (const actor of order) {
    if (actor.side !== "player" || hasStatus(actor, "seal") || hasStatus(actor, "sleep") || hasStatus(actor, "chaos")) continue;
    const action = commands[actor.uid];
    if (action?.kind === "defend") st.defending.add(actor.uid);
    if (action?.kind === "protect") {
      const target = units.find((u) => u.uid === action.targetUid && u.alive && u.side === "player" && u.uid !== actor.uid);
      if (target) st.guards[target.uid] = actor.uid;
    }
  }

  for (const actor of order) {
    if (!actor.alive) continue;
    if (playersAlive().length === 0 || enemiesAlive().length === 0) break;
    events.push({ t: "turn", uid: actor.uid });
    const action = actor.side === "player" ? commands[actor.uid] : undefined;

    if (hasStatus(actor, "seal")) continue;
    if (hasStatus(actor, "chaos")) {
      const chaosTarget = chooseChaosTarget(actor, st);
      const targetUids = performSkill(actor, SKILLS.attack, st, events, chaosTarget);
      emitSkillEvent(actor, SKILLS.attack, targetUids, events);
      if (playersAlive().length === 0) st.winner = "enemy";
      else if (enemiesAlive().length === 0) st.winner = "player";
      continue;
    }
    if (sleepBlocksAction(actor, action)) continue;

    if (action?.kind === "defend") {
      st.defending.add(actor.uid);
      events.push({ t: "defend", uid: actor.uid });
      continue;
    }
    if (action?.kind === "protect") {
      const target = units.find((u) => u.uid === action.targetUid && u.alive && u.side === "player" && u.uid !== actor.uid);
      if (target) {
        st.guards[target.uid] = actor.uid;
        events.push({ t: "guard", uid: actor.uid, targetUid: target.uid });
      }
      continue;
    }
    if (action?.kind === "item") {
      if (useBattleItem(st, actor, action, events)) {
        const item = itemById(action.itemId)!;
        events.push({
          t: "skill", uid: actor.uid, skillId: "use_item", skillName: item.name,
          animKey: "wave", ultimate: false,
          targetUids: [action.targetUid ?? actor.uid], element: actor.element,
        });
      }
      continue;
    }

    // 蓝药：占用一回合，回蓝不攻击
    if (actor.side === "player" && action?.kind === "potion" && st.potions > 0 && actor.mp < actor.maxMp) {
      st.potions -= 1;
      actor.mp = Math.min(actor.maxMp, actor.mp + POTION_MP);
      events.push({ t: "mp", uid: actor.uid, value: actor.mp, max: actor.maxMp });
      events.push({
        t: "skill", uid: actor.uid, skillId: "potion", skillName: "服用蓝药",
        animKey: "wave", ultimate: false, targetUids: [actor.uid], element: actor.element,
      });
      continue;
    }

    // 逃跑：轮到主角才生效，成功率固定 86%（仍消费 1 次 rng 保持同 seed 可复现）
    if (actor.uid === heroUid && action?.kind === "flee") {
      const chance = 0.86;
      const success = rng() < chance;
      events.push({ t: "flee", uid: actor.uid, success, chance });
      if (success) {
        st.winner = "enemy";
        st.defending.clear();
        st.guards = {};
        events.push({ t: "end", winner: "enemy", rounds: st.round });
        return events;
      }
      continue;
    }

    let skill: SkillDef;
    let forcedTarget: string | undefined;
    const requestedAction = actor.side === "player"
      ? action ?? autoPlayerAction(actor, st)
      : undefined;
    if (actor.side === "player" && requestedAction) {
      const learned = actor.classId === "chongwu"
        ? petSpellsForLevel(actor.level).map((spell) => spell.id)
        : actor.classId ? learnedSpellsForUnit(actor.defId).map((spell) => spell.id) : [];
      const chosen = requestedAction.kind === "skill"
        ? SKILLS[requestedAction.skillId]
        : SKILLS.attack;
      if (!chosen) {
        events.push({ t: "fizzle", uid: actor.uid, reason: "invalid" });
        continue;
      }
      if (requestedAction.kind === "skill" && !learned.includes(chosen.id)) {
        events.push({ t: "fizzle", uid: actor.uid, reason: "unlearned" });
        continue;
      }
      if ((requestedAction.kind === "skill" || requestedAction.kind === "attack")
        && !isValidManualTarget(actor, chosen, st, requestedAction.targetUid)) {
        events.push({ t: "fizzle", uid: actor.uid, reason: "invalid" });
        continue;
      }
      const cost = spellMpCost(chosen, spellMasteryValue(actor, chosen));
      if (actor.mp < cost) {
        events.push({ t: "fizzle", uid: actor.uid, reason: "mp" });
        continue;
      }
      skill = chosen;
      if (requestedAction.kind === "skill" || requestedAction.kind === "attack") {
        forcedTarget = requestedAction.targetUid;
      }
      actor.mp = Math.max(0, actor.mp - cost);
      events.push({ t: "mp", uid: actor.uid, value: actor.mp, max: actor.maxMp });
    } else {
      skill = chooseEnemySkill(actor, rng);
      if (skill.id !== "attack") {
        const cost = spellMpCost(skill, spellMasteryValue(actor, skill));
        actor.mp = Math.max(0, actor.mp - cost);
        events.push({ t: "mp", uid: actor.uid, value: actor.mp, max: actor.maxMp });
      }
    }

    const targetUids = performSkill(actor, skill, st, events, forcedTarget);
    grantSpellMastery(actor, skill, targetUids, events);
    emitSkillEvent(actor, skill, targetUids, events);

    if (playersAlive().length === 0) st.winner = "enemy";
    else if (enemiesAlive().length === 0) st.winner = "player";
  }

  st.defending.clear();
  st.guards = {};

  // 回合末：Buff、控制与命中标记同步衰减；状态仅存在 BattleState，不进入会话。
  for (const u of units) {
    if (!u.alive) continue;
    u.buffs = u.buffs.filter((b) => {
      b.duration -= 1;
      return b.duration > 0;
    });
    // 控制状态照常递减（本回合刚施加的也消耗，即"从选择时起算"）；
    // 递减后发 status 事件（duration=剩余值，0 表示解除），供 UI 实时同步显示回合数。
    for (const status of u.statuses) status.duration -= 1;
    for (const status of u.statuses) {
      events.push({ t: "status", uid: u.uid, kind: status.kind, duration: Math.max(0, status.duration) });
    }
    u.statuses = u.statuses.filter((status) => status.duration > 0);
    u.empowerHitTurns = Math.max(0, u.empowerHitTurns - 1);
  }

  if (!st.winner) {
    if (playersAlive().length === 0) st.winner = "enemy";
    else if (enemiesAlive().length === 0) st.winner = "player";
    else if (st.round >= st.maxRounds) {
      const pHp = playersAlive().reduce((s, u) => s + u.hp, 0);
      const eHp = enemiesAlive().reduce((s, u) => s + u.hp, 0);
      st.winner = pHp >= eHp ? "player" : "enemy";
    }
  }
  if (st.winner) events.push({ t: "end", winner: st.winner, rounds: st.round });
  return events;
}

/** 全量模拟薄包装：保持旧签名兼容 sim/回放调用 */
export function simulateBattle(setup: BattleSetup, catalog: EnemyCatalog): BattleResult {
  const st = createBattleState(setup, catalog);
  const allEvents: BattleEvent[] = [];
  while (!st.winner) {
    allEvents.push(...stepRound(st, autoPlayerCommands(st)));
  }
  return {
    events: allEvents,
    winner: st.winner!,
    rounds: st.round,
    survivors: [...aliveOf(st.units, "player"), ...aliveOf(st.units, "enemy")].map((u) => u.uid),
  };
}
