/** 会话 fixture：Mock 满级会话与新用户初始会话。 */
import { unitMaxStats } from "./helpers";
import { GameSessionState } from "./types";
import { getConfig, getUserId } from "../../data/configStore";
import { BAG_SIZE, emptyBag } from "../../data/items";
import type { HeroRace } from "../../data/units";
import { INITIAL_ATTRIBUTES, heroUnitById, heroUnitForRace } from "../../data/units";
import { initialSpellMasteryForUnit } from "../../data/skills";
let sessionSequence = 0;

export function createMockSession(
  scenarioId = "new-game",
  heroRace: HeroRace = "xian",
  heroUnitId?: string,
  heroName?: string,
): GameSessionState {
  sessionSequence += 1;
  const hero = heroUnitById(heroUnitId ?? heroUnitForRace(heroRace).id);
  if (!hero?.classId || hero.classId === "chongwu" || hero.heroRace !== heroRace) {
    throw new Error(`主角角色无效: ${heroRace}/${heroUnitId ?? "default"}`);
  }
  const name = heroName?.trim() || hero.name;
  if (name.length > 12 || !/^[\p{L}·]+$/u.test(name)) {
    throw new Error("角色名须为1至12个汉字或字母");
  }
  // 从运行时配置读取（API 加载后为 MySQL 数据，否则为构建期种子）
  const config = getConfig();
  const INITIAL_SESSION = config.initialSession;
  const bag = emptyBag();
  INITIAL_SESSION.starterBagItems.forEach((entry, i) => {
    if (i < bag.length) bag[i] = { itemId: entry.itemId, count: entry.count };
  });
  // 初始装备实例：紧接消耗品之后装入（5 件 14 级装备 + 同名变体演示）
  const ownedInstances = config.equipInstances.map((item) => structuredClone(item));
  const equipStart = INITIAL_SESSION.starterBagItems.length;
  config.starterEquipmentUids.forEach((uid, i) => {
    const instance = ownedInstances.find((entry) => entry.instanceUid === uid);
    if (!instance) return;
    bag[equipStart + i] = { itemId: instance.templateId, count: 1, instanceUid: uid };
  });

  const session: GameSessionState = {
    sessionId: `mock-session-${sessionSequence}`,
    userId: getUserId(),
    scenarioId,
    chapterId: 1,
    clearedLevelIds: [],
    levelStars: {},
    currencies: {
      silver: { code: "silver", name: "银两", precision: 0, amount: INITIAL_SESSION.silver },
    },
    units: [
      {
        unitId: hero.id,
        kind: "hero",
        name,
        level: INITIAL_SESSION.heroLevel,
        exp: 0,
        idle: false,
        hp: 0,
        mp: 0,
        attributes: { ...INITIAL_SESSION.heroAttributes },
        unallocatedPoints: INITIAL_SESSION.heroUnallocatedPoints,
        spellMastery: initialSpellMasteryForUnit(hero.id, INITIAL_SESSION.heroLevel),
      },
      {
        unitId: "xuetuan",
        kind: "pet",
        level: INITIAL_SESSION.petLevel,
        exp: 0,
        idle: false,
        hp: 0,
        mp: 0,
        attributes: { ...INITIAL_ATTRIBUTES },
        unallocatedPoints: 0,
        spellMastery: {},
      },
    ],
    equipment: {
      owned: ownedInstances,
      equipped: {},
    },
    neidanInstances: [],
    bag: { capacity: BAG_SIZE, slots: bag },
  };
  for (const unit of session.units) {
    const max = unitMaxStats(session, unit.unitId);
    unit.hp = max.hp;
    unit.mp = max.mp;
  }
  return session;
}

/**
 * 生产环境的新用户初始会话：一切为空/零。
 * 背包空、装备空、银两 0、人物等级 0、四属性 0、自由点 0、法术熟练度空。
 * 装备、道具、人物等级都由管理员通过 user_* 表配置，不在初始化时预发。
 *
 * createMockSession() 保留满级数据，仅供 sim-battle 数值回归使用。
 */
export function createInitialSession(
  scenarioId = "new-game",
  heroRace: HeroRace = "xian",
  heroUnitId?: string,
  heroName?: string,
): GameSessionState {
  const session = createMockSession(scenarioId, heroRace, heroUnitId, heroName);
  // 清空背包与装备池
  session.bag.slots = emptyBag();
  session.equipment.owned = [];
  session.equipment.equipped = {};
  // 银两与进度清零
  session.currencies.silver.amount = 0;
  session.chapterId = 1;
  session.clearedLevelIds = [];
  session.levelStars = {};
  // 人物/召唤兽：等级与属性清零，熟练度清空
  for (const unit of session.units) {
    unit.level = 0;
    unit.exp = 0;
    unit.attributes = { constitution: 0, spirit: 0, strength: 0, agility: 0 };
    unit.unallocatedPoints = 0;
    unit.spellMastery = {};
    unit.idle = false;
    const max = unitMaxStats(session, unit.unitId);
    unit.hp = max.hp;
    unit.mp = max.mp;
  }
  return session;
}

export interface SessionFixtureSource {
  create(scenarioId: string): GameSessionState;
}

export class MockSessionSource implements SessionFixtureSource {
  create(scenarioId: string): GameSessionState {
    // 保留满级 fixture 供 sim-battle 数值回归；生产新用户由 main.ts 显式用 createInitialSession()
    return createMockSession(scenarioId);
  }
}
