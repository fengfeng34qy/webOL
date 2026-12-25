import { CHAPTERS } from "../data/chapters";
import {
  instanceRequirementError,
  templateById,
  type EquipInstance,
  type EquipLoadout,
  type EquipSlot,
  type EquippedMap,
  loadoutBonuses,
} from "../data/equipment";
import { getConfig, getUserId } from "../data/configStore";
import { BAG_SIZE, emptyBag, itemById, type Bag } from "../data/items";
import {
  MAX_PET_NEIDANS, allNeidans, neidanExpToNext, aggregateNeidans, applyNeidanToStats,
  type PetNeidan, type NeidanInstance,
} from "../data/neidans";
import {
  ATTRIBUTE_KEYS,
  INITIAL_ATTRIBUTES,
  PLAYER_UNITS,
  expToNext,
  heroUnitById,
  heroUnitForRace,
  playerStatsAt,
  unitDisplayName,
  type AttributePoints,
  type HeroRace,
} from "../data/units";
import {
  initialSpellMasteryForUnit,
  isSpellForUnit,
  masteryCapForClass,
  type SpellMastery,
} from "../data/skills";

export type UnitKind = "hero" | "pet";
export type CurrencyCode = "silver";

export interface UnitProgress {
  unitId: string;
  kind: UnitKind;
  name?: string;
  level: number;
  exp: number;
  idle: boolean;
  /** 退出战斗后保留的当前气血/法力；升级、换装只钳制上限，不自动回满。 */
  hp: number;
  mp: number;
  attributes: AttributePoints;
  unallocatedPoints: number;
  /** 英雄按职业维护法术熟练度；召唤兽为空 */
  spellMastery: SpellMastery;
  /** 召唤兽实例成长率（未设置时用模板 PET_INITIAL.growth 兜底） */
  growth?: number;
  /** 召唤兽初值 */
  initial?: { hp: number; mp: number; atk: number; spd: number };
  /** 召唤兽亲密度 */
  affinity?: number;
  /** 召唤兽内丹（最多3个生效槽） */
  neidans?: PetNeidan[];
}

export interface CurrencyBalance {
  code: CurrencyCode;
  name: string;
  precision: number;
  amount: number;
}

export interface EquipmentState {
  /** 装备实例池；每个实例有唯一 instanceUid */
  owned: EquipInstance[];
  equipped: EquippedMap;
}

export interface BagState {
  capacity: number;
  slots: Bag;
}

export interface GameSessionState {
  sessionId: string;
  /** 用户标识：暂时取电脑唯一标识（见 /api/user-id） */
  userId: string;
  scenarioId: string;
  chapterId: number;
  clearedLevelIds: string[];
  levelStars: Record<string, number>;
  currencies: Record<CurrencyCode, CurrencyBalance>;
  units: UnitProgress[];
  equipment: EquipmentState;
  /** 召唤兽内丹实例池；背包格/已服内丹通过 instanceUid 关联 */
  neidanInstances: NeidanInstance[];
  bag: BagState;
}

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

const isInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

export function validateSession(session: GameSessionState): string[] {
  const errors: string[] = [];
  if (!session || typeof session !== "object") return ["会话结构无效"];
  if (!CHAPTERS.some((item) => item.id === session.chapterId)) errors.push("chapterId 无效");
  if (!session.sessionId || !session.scenarioId || !session.userId) errors.push("会话元数据不完整");

  const silver = session.currencies?.silver;
  if (!silver || silver.code !== "silver" || silver.precision !== 0 || !isInteger(silver.amount)) {
    errors.push("银两余额无效");
  }

  const unitIds = new Set<string>();
  const units = Array.isArray(session.units) ? session.units : [];
  if (!Array.isArray(session.units)) errors.push("单位列表无效");
  for (const unit of units) {
    if (!unit || typeof unit !== "object") {
      errors.push("单位数据无效");
      continue;
    }
    const def = PLAYER_UNITS[unit.unitId];
    if (!def) errors.push(`未知单位 ${unit.unitId}`);
    if (unitIds.has(unit.unitId)) errors.push(`重复单位 ${unit.unitId}`);
    unitIds.add(unit.unitId);
    const expectedKind = def?.classId === "chongwu" ? "pet" : "hero";
    if (unit.kind !== expectedKind) errors.push(`单位类型错误 ${unit.unitId}`);
    if (unit.name !== undefined && (typeof unit.name !== "string" || unit.name.length > 12
      || !/^[\p{L}·]+$/u.test(unit.name))) {
      errors.push(`角色名无效 ${unit.unitId}`);
    }
    if (!isInteger(unit.level) || !isInteger(unit.exp) || unit.exp >= expToNext(unit.level)) {
      errors.push(`等级或经验无效 ${unit.unitId}`);
    }
    const attrs = unit.attributes;
    if (!attrs || Object.keys(attrs).length !== ATTRIBUTE_KEYS.length
      || !ATTRIBUTE_KEYS.every((key) => isInteger(attrs[key]))) {
      errors.push(`属性点无效 ${unit.unitId}`);
    } else if (isInteger(unit.level) && isInteger(unit.unallocatedPoints)) {
      const autoGrowthValid = ATTRIBUTE_KEYS.every((key) => attrs[key] >= unit.level);
      const totalValid = ATTRIBUTE_KEYS.reduce(
        (sum, key) => sum + attrs[key], unit.unallocatedPoints,
      ) === unit.level * 8;
      if (!autoGrowthValid || !totalValid) errors.push(`属性点不守恒 ${unit.unitId}`);
    }
    if (!isInteger(unit.unallocatedPoints)) {
      errors.push(`可分配属性点无效 ${unit.unitId}`);
    }
    const mastery = unit.spellMastery;
    if (!mastery || typeof mastery !== "object" || Array.isArray(mastery)) {
      errors.push(`法术熟练度无效 ${unit.unitId}`);
    } else {
      const classId = def?.classId;
      if (classId === "chongwu") {
        if (Object.keys(mastery).length > 0) {
          errors.push(`召唤兽法术熟练度必须为空 ${unit.unitId}`);
        }
      } else if (classId && unit.kind === "hero") {
        const masteryCap = isInteger(unit.level) ? masteryCapForClass(classId, unit.level) : undefined;
        for (const [skillId, value] of Object.entries(mastery)) {
          if (!isSpellForUnit(skillId, unit.unitId) || !isInteger(value) || value < 1
            || (masteryCap !== undefined && value > masteryCap)) {
            errors.push(`法术熟练度无效 ${unit.unitId}:${skillId}`);
          }
        }
      }
    }
    // 召唤兽内丹：仅 pet 可带、≤3、模板合法、等级/经验合法、同宠不重复
    const neidans = unit.neidans;
    if (neidans !== undefined) {
      if (unit.kind !== "pet") {
        errors.push(`主角不可携带内丹 ${unit.unitId}`);
      } else if (!Array.isArray(neidans)) {
        errors.push(`内丹数据无效 ${unit.unitId}`);
      } else {
        if (neidans.length > MAX_PET_NEIDANS) errors.push(`内丹超过 ${MAX_PET_NEIDANS} 个 ${unit.unitId}`);
        const seen = new Set<string>();
        const templates = allNeidans();
        for (const nd of neidans) {
          if (!nd || typeof nd.neidanId !== "string" || seen.has(nd.neidanId)) {
            errors.push(`内丹重复或无效 ${unit.unitId}`);
            continue;
          }
          seen.add(nd.neidanId);
          const tpl = templates.find((t) => t.neidanId === nd.neidanId);
          if (!tpl) { errors.push(`未知内丹 ${nd.neidanId}`); continue; }
          if (!isInteger(nd.level) || nd.level < 1 || nd.level > tpl.maxLevel) {
            errors.push(`内丹等级无效 ${unit.unitId}:${nd.neidanId}`);
          }
          if (!isInteger(nd.exp) || nd.exp < 0 || nd.exp >= neidanExpToNext(nd.level)) {
            errors.push(`内丹经验无效 ${unit.unitId}:${nd.neidanId}`);
          }
        }
      }
    }
    if (def?.classId) {
      const max = unitMaxStats(session, unit.unitId);
      if (!isInteger(unit.hp) || unit.hp < 0 || unit.hp > max.hp) {
        errors.push(`当前气血无效 ${unit.unitId}`);
      }
      if (!isInteger(unit.mp) || unit.mp < 0 || unit.mp > max.mp) {
        errors.push(`当前法力无效 ${unit.unitId}`);
      }
    }
  }

  const owned = Array.isArray(session.equipment?.owned) ? session.equipment.owned : [];
  if (!Array.isArray(session.equipment?.owned)) errors.push("装备实例池无效");
  const ownedUids = new Set<string>();
  for (const instance of owned) {
    if (!instance || typeof instance !== "object" || !instance.instanceUid) {
      errors.push("装备实例数据无效");
      continue;
    }
    if (ownedUids.has(instance.instanceUid)) errors.push(`重复装备实例 ${instance.instanceUid}`);
    ownedUids.add(instance.instanceUid);
    const template = templateById(instance.templateId);
    if (!template) {
      errors.push(`装备模板无效 ${instance.templateId}`);
      continue;
    }
    if (!template.sourceAllow.includes(instance.source)) {
      errors.push(`装备来源无效 ${instance.instanceUid}`);
    }
    // 属性全部存在实例 bonuses 上（官方装备不固定），仅做基础合法性校验
    if (!instance.bonuses || typeof instance.bonuses !== "object") {
      errors.push(`装备属性无效 ${instance.instanceUid}`);
    } else {
      for (const [key, value] of Object.entries(instance.bonuses)) {
        if (typeof value === "number") {
          if (!Number.isFinite(value)) errors.push(`装备属性数值无效 ${instance.instanceUid}.${key}`);
        } else if (value && typeof value === "object") {
          for (const [sub, v] of Object.entries(value)) {
            if (typeof v !== "number" || !Number.isFinite(v)) {
              errors.push(`装备属性数值无效 ${instance.instanceUid}.${key}.${sub}`);
            }
          }
        } else {
          errors.push(`装备属性数值无效 ${instance.instanceUid}.${key}`);
        }
      }
    }
  }
  const heroes = units.filter((unit) => unit.kind === "hero");
  if (heroes.length !== 1) errors.push("会话必须且只能包含一个主角");
  const hero = heroes[0];
  for (const [slot, instanceUid] of Object.entries(session.equipment?.equipped ?? {})) {
    const instance = instanceUid ? owned.find((entry) => entry.instanceUid === instanceUid) : undefined;
    const template = instance ? templateById(instance.templateId) : undefined;
    if (!instance || !template || template.slot !== slot) {
      errors.push(`穿戴装备实例无效 ${slot}`);
    } else if (hero) {
      const requirementError = instanceRequirementError(
        instanceUid!, owned, hero, PLAYER_UNITS[hero.unitId]?.gender,
      );
      if (requirementError) errors.push(`${template.name}不满足佩戴要求：${requirementError}`);
    }
  }
  const slots = Array.isArray(session.bag?.slots) ? session.bag.slots : [];
  if (session.bag?.capacity !== BAG_SIZE || !Array.isArray(session.bag?.slots) || slots.length !== BAG_SIZE) {
    errors.push("背包容量无效");
  }
  const bagEquipmentUids = new Set<string>();
  for (const slot of slots) {
    if (!slot) continue;
    if (typeof slot !== "object") {
      errors.push("背包槽位无效");
      continue;
    }
    const def = itemById(slot.itemId);
    if (!def || !isInteger(slot.count) || slot.count < 1 || slot.count > def.stack) {
      errors.push(`背包道具无效 ${slot.itemId}`);
      continue;
    }
    if (def.kind === "equipment") {
      const uid = slot.instanceUid;
      const instance = uid ? owned.find((entry) => entry.instanceUid === uid) : undefined;
      const template = instance ? templateById(instance.templateId) : undefined;
      if (!uid || !instance || !template || template.templateId !== slot.itemId
        || slot.count !== 1) {
        errors.push(`背包装备实例无效 ${slot.itemId}`);
      } else if (bagEquipmentUids.has(uid)) {
        errors.push(`背包装备实例重复 ${uid}`);
      } else {
        bagEquipmentUids.add(uid);
      }
    } else if (slot.itemId === "pet_neidan") {
      const uid = slot.instanceUid;
      const pool = Array.isArray(session.neidanInstances) ? session.neidanInstances : [];
      const instance = uid ? pool.find((entry) => entry.instanceUid === uid) : undefined;
      if (!uid || !instance || slot.count !== 1) {
        errors.push(`背包内丹实例无效 ${uid ?? "(无uid)"}`);
      } else if (bagEquipmentUids.has(uid)) {
        errors.push(`内丹实例 uid 重复 ${uid}`);
      } else {
        bagEquipmentUids.add(uid);
      }
    }
  }
  for (const instanceUid of Object.values(session.equipment?.equipped ?? {})) {
    if (instanceUid && bagEquipmentUids.has(instanceUid)) {
      errors.push(`装备同时出现在背包和穿戴栏 ${instanceUid}`);
    }
  }

  const validLevelIds = new Set(CHAPTERS.flatMap((item) => item.levels.map((level) => level.id)));
  const cleared = Array.isArray(session.clearedLevelIds) ? session.clearedLevelIds : [];
  if (!Array.isArray(session.clearedLevelIds)) errors.push("通关记录无效");
  if (new Set(cleared).size !== cleared.length) errors.push("通关记录重复");
  for (const levelId of cleared) {
    if (!validLevelIds.has(levelId)) errors.push(`未知通关关卡 ${levelId}`);
  }
  for (const [levelId, stars] of Object.entries(session.levelStars ?? {})) {
    if (!validLevelIds.has(levelId) || !isInteger(stars) || stars > 3) {
      errors.push(`星级无效 ${levelId}`);
    }
  }

  return errors;
}

const LEGACY_SAVE_KEYS = ["xiantu.save.v1", "xiantu.save.v1.bak"] as const;

export class SessionProvider {
  private current: GameSessionState | null = null;
  private listeners = new Set<() => void>();
  private legacyStorageCleared = false;

  constructor(private readonly source: SessionFixtureSource = new MockSessionSource()) {}

  start(scenarioId = "new-game"): GameSessionState {
    if (this.current) return this.current;
    this.clearLegacyStorageOnce();
    this.current = this.createSession(scenarioId);
    this.persistCurrent();
    this.notifyChanged();
    return this.current;
  }

  reset(scenarioId = "new-game"): GameSessionState {
    this.clearLegacyStorageOnce();
    this.current = this.createSession(scenarioId);
    this.persistCurrent();
    this.notifyChanged();
    return this.current;
  }

  selectHero(race: HeroRace, unitId = heroUnitForRace(race).id, name?: string): GameSessionState {
    const current = this.current ?? this.start();
    const definition = heroUnitById(unitId);
    if (!definition || definition.heroRace !== race || definition.classId === "chongwu") {
      throw new Error(`所选角色与职业不符: ${race}/${unitId}`);
    }
    const currentHero = current.units.find((unit) => unit.kind === "hero");
    const selectedName = name?.trim()
      || (currentHero?.unitId === unitId ? currentHero.name : undefined)
      || definition.name;
    if (currentHero?.unitId === unitId && currentHero.name === selectedName) return current;
    const next = createMockSession(current.scenarioId, race, unitId, selectedName);
    const errors = validateSession(next);
    if (errors.length > 0) throw new Error(`切换主角失败: ${errors.join("; ")}`);
    this.clearLegacyStorageOnce();
    this.current = next;
    this.persistCurrent();
    this.notifyChanged();
    return next;
  }

  /**
   * 注入一个已存在的用户会话（从数据库加载）。必须在 start() 之前调用。
   * 用于按 userId 隔离的用户数据：注入后 start() 直接返回这份会话。
   */
  adoptSession(session: GameSessionState): void {
    const errors = validateSession(session);
    if (errors.length > 0) throw new Error(`注入会话无效: ${errors.join("; ")}`);
    this.current = session;
  }

  /** 会话提交钩子：每次 commit 成功后调用，用于把数据写回数据库 */
  private commitHook: ((session: GameSessionState) => void) | null = null;
  setCommitHook(hook: ((session: GameSessionState) => void) | null): void {
    this.commitHook = hook;
  }

  commit(next: GameSessionState): boolean {
    if (!this.current || validateSession(next).length > 0) return false;
    Object.assign(this.current, next);
    this.persistCurrent();
    return true;
  }

  /** 当前会话有变更时触发写回钩子 */
  private persistCurrent(): void {
    if (this.current) this.commitHook?.(this.current);
  }

  private createSession(scenarioId: string): GameSessionState {
    const session = this.source.create(scenarioId);
    const errors = validateSession(session);
    if (errors.length > 0) throw new Error(`会话数据无效: ${errors.join("; ")}`);
    return session;
  }

  getCurrent(): GameSessionState | null {
    return this.current;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notifyChanged(): void {
    for (const listener of this.listeners) listener();
  }

  private clearLegacyStorageOnce(): void {
    if (this.legacyStorageCleared) return;
    this.legacyStorageCleared = true;
    try {
      for (const key of LEGACY_SAVE_KEYS) localStorage.removeItem(key);
    } catch {
      return;
    }
  }
}

export const sessionProvider = new SessionProvider();

export function sessionHero(session: GameSessionState): { id: string; name: string } {
  const hero = session.units.find((unit) => unit.kind === "hero");
  if (!hero) throw new Error("会话缺少主角");
  return { id: hero.unitId, name: unitDisplayName(hero) };
}

export function silverAmount(session: GameSessionState): number {
  return session.currencies.silver.amount;
}

export function cloneBag(bag: Bag): Bag {
  return bag.map((slot) => slot ? { ...slot } : null);
}

export function equipmentLoadout(session: GameSessionState): EquipLoadout {
  return {
    equipped: session.equipment.equipped,
    instances: session.equipment.owned,
  };
}

export function unitMaxStats(session: GameSessionState, unitId: string): ReturnType<typeof playerStatsAt> {
  const unit = session.units.find((entry) => entry.unitId === unitId);
  const classId = PLAYER_UNITS[unitId]?.classId;
  if (!unit || !classId) throw new Error(`unknown player unit: ${unitId}`);
  // 召唤兽不穿人物装备，避免继承人物装备属性（防御/气血等）
  const bonus = classId === "chongwu" ? loadoutBonuses({}) : loadoutBonuses(equipmentLoadout(session));
  const base = playerStatsAt(classId, unit.level, unit.attributes, bonus);
  return classId === "chongwu" ? applyNeidanToStats(base, aggregateNeidans(unit.neidans)) : base;
}

export interface UnitVitals {
  hp: number;
  mp: number;
  maxHp: number;
  maxMp: number;
}

export function unitVitals(session: GameSessionState, unitId: string): UnitVitals {
  const unit = session.units.find((entry) => entry.unitId === unitId);
  const max = unitMaxStats(session, unitId);
  return {
    hp: Math.max(0, Math.min(max.hp, unit?.hp ?? max.hp)),
    mp: Math.max(0, Math.min(max.mp, unit?.mp ?? max.mp)),
    maxHp: max.hp,
    maxMp: max.mp,
  };
}

export function clampUnitVitals(session: GameSessionState): void {
  for (const unit of session.units) {
    const max = unitMaxStats(session, unit.unitId);
    unit.hp = Math.max(0, Math.min(max.hp, Math.floor(unit.hp ?? max.hp)));
    unit.mp = Math.max(0, Math.min(max.mp, Math.floor(unit.mp ?? max.mp)));
  }
}

export function isEquipSlot(value: string): value is EquipSlot {
  return ["cloak", "helm", "weapon", "armor", "trinket", "shoes", "mask", "necklace", "lring", "rring", "belt", "amulet"].includes(value);
}

/**
 * 读取当前会话快照：mutate 会整体替换会话对象，闭包里的 session 是旧快照。
 * 面板在换装/加点后需要读最新值时统一走这里。
 */
export function liveSession(fallback: GameSessionState): GameSessionState {
  return sessionProvider.getCurrent() ?? fallback;
}

/** 从背包格解析内丹实例摘要（保留 pet_neidan + instanceUid 双守卫，兼容旧存档） */
export function neidanBriefOfSlot(
  session: GameSessionState,
  slot: NonNullable<Bag[number]>,
): { templateId: string; level: number } | undefined {
  if (slot.itemId !== "pet_neidan" || !slot.instanceUid) return undefined;
  const inst = (session.neidanInstances ?? []).find((e) => e.instanceUid === slot.instanceUid);
  return inst ? { templateId: inst.templateId, level: inst.level } : undefined;
}
