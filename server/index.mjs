/**
 * 仙途 · 运行时服务
 *
 * 用途：
 *   - POST /api/game  从 MySQL 读取配置 + 用户数据（前端启动时一次加载）
 *   - PUT   /api/session  保存用户数据
 *
 * 所有数据（配置 + 用户数据）都来自数据库，前端无静态配置副本。
 * 用法：npm run server
 */
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import mysql from "mysql2/promise";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
dotenv.config({ path: path.join(root, ".env") });

const {
  DB_HOST = "127.0.0.1",
  DB_PORT = "3306",
  DB_NAME = "xiantu",
  DB_USER = "xiantu_app",
  DB_PASSWORD = "Xiantu_Test_2026!",
  API_PORT = "3001",
} = process.env;

if (!DB_PASSWORD || DB_PASSWORD === "change_me_strong_password") {
  console.error("✗ 请先在 .env 中设置 DB_PASSWORD");
  process.exit(1);
}

const pool = mysql.createPool({
  host: DB_HOST,
  port: Number(DB_PORT),
  user: DB_USER,
  password: DB_PASSWORD,
  allowPublicKeyRetrieval: true,
  database: DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
});

/** 主角模板 id → 模板名称（与前端 PLAYER_UNITS 一致；用于 character.unit_name 快照） */
const HERO_UNIT_NAMES = {
  jianxiake: "飞剑侠",
  feijiannv: "飞剑女",
  hutouguai: "虎头怪",
  humeiren: "狐美人",
  shentianbing: "神天兵",
  xuanjiane: "玄剑娥",
};

/** 把 DB JSON 里的点号键（resistances.fire / attributes.spirit）还原成嵌套结构 */
function normalizeBonuses(raw) {
  const out = {};
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (key.includes(".") && typeof value === "number") {
      const [parent, child] = key.split(".");
      (out[parent] ??= {})[child] = value;
    } else out[key] = value;
  }
  return out;
}


/** DB 行 → 可选 instanceUid 字段（无 uid 时不产生该键，保持原有 JSON 形状） */
function withInstanceUid(row) {
  return row.instance_uid ? { instanceUid: row.instance_uid } : {};
}

/** 从范式配置表组装 GameConfig（与原 mock.json 同结构，前端零改动） */
async function readConfig() {
  const [sources, templates, sourceAllows, items, neidans] = await Promise.all([
    pool.query("SELECT * FROM cfg_source ORDER BY sort_order,`key`"),
    pool.query("SELECT * FROM cfg_equip_template ORDER BY sort_order,template_id"),
    pool.query("SELECT * FROM cfg_equip_source_allow ORDER BY template_id,sort_order"),
    pool.query("SELECT * FROM item_catalog ORDER BY sort_order,item_id"),
    pool.query("SELECT * FROM cfg_neidan_template ORDER BY sort_order,neidan_id").catch(() => [[]]),
  ]);

  const group = (rows, key) => rows.reduce((m, r) => {
    (m[r[key]] ??= []).push(r);
    return m;
  }, {});

  const srcByTpl = group(sourceAllows[0], "template_id");

  // 装备模板的 name/iconKey/color 从 item_catalog 取（唯一真理）
  const itemByTemplate = new Map(
    items[0].filter((i) => i.equip_template_id).map((i) => [i.equip_template_id, i]),
  );

  const equipTemplates = templates[0].map((t) => {
    const it = itemByTemplate.get(t.template_id);
    if (!it) throw new Error(`模板缺少 item_catalog 行: ${t.template_id}`);
    const hasReq = t.requirement_level != null || t.requirement_gender != null;
    return {
      templateId: t.template_id, name: it.name, slot: t.slot,
      iconKey: it.icon_key ?? it.iconKey ?? `tmpl.${t.template_id}`,
      color: Number(it.color),
      requirements: hasReq ? {
        ...(t.requirement_level != null ? { level: t.requirement_level } : {}),
        ...(t.requirement_gender ? { gender: t.requirement_gender } : {}),
      } : null,
      requirementText: t.requirement_text,
      sourceAllow: (srcByTpl[t.template_id] ?? []).map((s) => s.source_key),
      stackable: Boolean(t.stackable),
      baseDesc: t.base_desc,
    };
  });

  const itemDefs = items[0].map((it) => {
    const d = {
      id: it.item_id, name: it.name, kind: it.kind, color: Number(it.color),
      desc: it.description, stack: it.stack,
    };
    if (it.use_hp != null || it.use_mp != null) {
      d.use = {};
      if (it.use_hp != null) d.use.hp = it.use_hp;
      if (it.use_mp != null) d.use.mp = it.use_mp;
    }
    if (it.equip_template_id) d.equipmentId = it.equip_template_id;
    return d;
  });

  return {
    sources: sources[0].map((s) => ({ key: s.key, name: s.name, boundByDefault: Boolean(s.bound_by_default) })),
    equipTemplates,
    // 初始装备/道具/等级已取消：新用户一切为空/零，由管理员通过 user_* 表配置
    equipInstances: [],
    starterEquipmentUids: [],
    items: itemDefs,
    neidanTemplates: (neidans[0] ?? []).map((n) => ({
      neidanId: n.neidan_id, name: n.name, realm: n.realm, category: n.category,
      attrType: n.attr_type, skillType: n.skill_type,
      valueParams: typeof n.value_params === "string" ? JSON.parse(n.value_params) : (n.value_params ?? {}),
      description: n.description, maxLevel: Number(n.max_level),
    })),
    initialSession: {
      silver: 0, heroLevel: 0,
      heroAttributes: { constitution: 0, spirit: 0, strength: 0, agility: 0 },
      heroUnallocatedPoints: 0, petLevel: 0, starterBagItems: [],
    },
  };
}

/**
 * 从范式表组装 GameSessionState（前端接口契约不变）。
 * characterId 为角色存档 id；账号/角色/hero/pet 三层分表读取后合并为 units 数组。
 * 返回 null 表示该角色尚未初始化。
 */
async function readSession(characterId) {
  const [charRows] = await pool.query("SELECT * FROM `character` WHERE character_id = ?", [characterId]);
  if (!charRows.length) return null;
  const ch = charRows[0];

  const [petRows, instanceRows, equippedRows, bagRows, progressRows, masteryRows, neidanRows, neidanInstRows] =
    await Promise.all([
      pool.query("SELECT * FROM character_pet WHERE character_id = ? ORDER BY created_at, pet_id", [characterId]),
      pool.query("SELECT * FROM user_equip_instance WHERE character_id = ? ORDER BY instance_uid", [characterId]),
      pool.query("SELECT * FROM user_equipment_slot WHERE character_id = ?", [characterId]),
      pool.query("SELECT * FROM user_bag_slot WHERE character_id = ? ORDER BY slot_index", [characterId]),
      pool.query("SELECT * FROM user_level_progress WHERE character_id = ?", [characterId]),
      pool.query("SELECT * FROM user_spell_mastery WHERE character_id = ?", [characterId]),
      pool.query(`SELECT n.* FROM character_pet_neidan n
        JOIN character_pet p ON p.pet_id = n.pet_id
        WHERE p.character_id = ? ORDER BY n.pet_id, n.sort_order`, [characterId]).catch(() => [[]]),
      pool.query("SELECT * FROM user_neidan_instance WHERE character_id = ? ORDER BY instance_uid", [characterId]).catch(() => [[]]),
    ]);

  const masteryByUnit = new Map();
  for (const m of masteryRows[0]) {
    if (!masteryByUnit.has(m.unit_id)) masteryByUnit.set(m.unit_id, {});
    masteryByUnit.get(m.unit_id)[m.spell_id] = m.mastery;
  }
  // 单位数组：主角在前，召唤兽在后；前端用 unitId 定位（多宠时 pet_id 作为 unitId）
  const neidanByPet = new Map();
  for (const n of (neidanRows[0] ?? [])) {
    if (!neidanByPet.has(n.pet_id)) neidanByPet.set(n.pet_id, []);
    neidanByPet.get(n.pet_id).push({
      neidanId: n.neidan_id, level: Number(n.level), exp: Number(n.exp ?? 0),
      ...withInstanceUid(n),
    });
  }
  const fromRow = (unitId, kind, r, neidans) => ({
    unitId, kind,
    ...(r.name ? { name: r.name } : {}),
    level: r.level, exp: Number(r.exp), idle: Boolean(r.idle),
    hp: r.hp, mp: r.mp,
    attributes: {
      constitution: r.constitution, spirit: r.spirit,
      strength: r.strength, agility: r.agility,
    },
    unallocatedPoints: r.unallocated_points,
    spellMastery: masteryByUnit.get(unitId) ?? {},
    ...(kind === "pet" ? {
      growth: Number(r.growth ?? 0) || undefined,
      initial: {
        hp: Number(r.initial_hp ?? 0), mp: Number(r.initial_mp ?? 0),
        atk: Number(r.initial_atk ?? 0), spd: Number(r.initial_spd ?? 0),
      },
      affinity: Number(r.affinity ?? 0),
      neidans: neidans ?? [],
    } : {}),
  });
  const units = [];
  // 主角字段已合并进 character 行；idle 对主角恒 false（原表也无此列）
  units.push(fromRow(ch.unit_id, "hero", { ...ch, idle: false }));
  // pet_id 全局唯一（characterId:模板id），但对外仍返回模板 unit_id，前端契约不变
  for (const p of petRows[0]) units.push(fromRow(p.unit_id, "pet", p, neidanByPet.get(p.pet_id) ?? []));

  const equipped = {};
  for (const e of equippedRows[0]) equipped[e.slot] = e.instance_uid;
  const slots = Array.from({ length: 24 }, () => null);
  for (const b of bagRows[0]) {
    if (b.slot_index >= 0 && b.slot_index < 24) {
      slots[b.slot_index] = {
        itemId: b.item_id, count: b.count,
        ...(b.display_name ? { displayName: b.display_name } : {}),
        ...withInstanceUid(b),
      };
    }
  }

  const levelStars = {};
  const clearedLevelIds = [];
  for (const p of progressRows[0]) {
    levelStars[p.level_id] = p.stars;
    if (p.stars > 0) clearedLevelIds.push(p.level_id);
  }

  return {
    sessionId: `db-${characterId}`,
    userId: characterId, // 前端 session.userId 语义为"角色存档 id"，契约不变
    scenarioId: ch.scenario_id,
    chapterId: ch.chapter_id,
    clearedLevelIds,
    levelStars,
    currencies: {
      silver: { code: "silver", name: "银两", precision: 0, amount: Number(ch.silver) },
    },
    units,
    equipment: {
      owned: instanceRows[0].map((i) => ({
        instanceUid: i.instance_uid, templateId: i.template_id,
        displayName: i.display_name,
        bonuses: normalizeBonuses(i.bonuses),
        requirements: normalizeBonuses(i.requirements),
        source: i.source, bound: Boolean(i.bound),
        obtainedFrom: i.obtained_from, obtainedAt: i.obtained_at,
        rollSeed: i.roll_seed, note: i.note,
      })),
      equipped,
    },
    neidanInstances: (neidanInstRows[0] ?? []).map((n) => ({
      instanceUid: n.instance_uid, templateId: n.template_id,
      level: Number(n.level), exp: Number(n.exp ?? 0),
      source: n.source, bound: Boolean(n.bound),
      obtainedFrom: n.obtained_from, obtainedAt: n.obtained_at,
    })),
    bag: { capacity: 24, slots },
  };
}

/** 把 GameSessionState 按三层表写回（事务，先清后写） */
async function writeSession(characterId, s, accountId) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    // 账号行：建档时创建（打开网页不写库，只有这里会插入 user）
    if (accountId) {
      await conn.query("INSERT IGNORE INTO `user` (user_id) VALUES (?)", [accountId]);
    }
    const hero = (s.units ?? []).find((u) => u.kind === "hero");
    const heroUnitId = hero?.unitId ?? "xuanjiane";
    // 角色行：角色级进度 + 主角字段（已合并），一次 upsert 完成
    await conn.query(
      `INSERT INTO \`character\`
       (character_id,user_id,name,unit_id,unit_name,scenario_id,chapter_id,silver,
        level,exp,hp,mp,constitution,spirit,strength,agility,unallocated_points)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON DUPLICATE KEY UPDATE
        name=VALUES(name),unit_id=VALUES(unit_id),unit_name=VALUES(unit_name),
        scenario_id=VALUES(scenario_id),chapter_id=VALUES(chapter_id),silver=VALUES(silver),
        level=VALUES(level),exp=VALUES(exp),hp=VALUES(hp),mp=VALUES(mp),
        constitution=VALUES(constitution),spirit=VALUES(spirit),strength=VALUES(strength),
        agility=VALUES(agility),unallocated_points=VALUES(unallocated_points)`,
      [characterId, accountId, hero?.name ?? "", heroUnitId,
       HERO_UNIT_NAMES[heroUnitId] ?? "",
       s.scenarioId ?? "new-game", s.chapterId ?? 1,
       s.currencies?.silver?.amount ?? 0,
       hero?.level ?? 0, Number(hero?.exp ?? 0), hero?.hp ?? 0, hero?.mp ?? 0,
       hero?.attributes?.constitution ?? 0, hero?.attributes?.spirit ?? 0,
       hero?.attributes?.strength ?? 0, hero?.attributes?.agility ?? 0,
       hero?.unallocatedPoints ?? 0],
    );

    // 子表先删后插（外键级联也会处理，显式清理更可控）
    for (const table of ["user_spell_mastery", "user_equipment_slot",
      "user_bag_slot", "user_equip_instance", "user_neidan_instance", "user_level_progress", "character_pet"]) {
      await conn.query(`DELETE FROM ${table} WHERE character_id = ?`, [characterId]);
    }
    // character_pet_neidan 通过 pet_id 外键 ON DELETE CASCADE，随 pet 删除自动清理

    for (const unit of s.units ?? []) {
      if (unit.kind !== "hero") {
        await conn.query(
          `INSERT INTO character_pet
           (pet_id,character_id,unit_id,name,level,exp,idle,hp,mp,
            constitution,spirit,strength,agility,unallocated_points,
            initial_hp,initial_mp,initial_atk,initial_spd,growth,affinity)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [`${characterId}:${unit.unitId}`, characterId, unit.unitId, unit.name ?? "", unit.level ?? 0,
           unit.exp ?? 0, unit.idle ? 1 : 0, unit.hp ?? 0, unit.mp ?? 0,
           unit.attributes?.constitution ?? 0, unit.attributes?.spirit ?? 0,
           unit.attributes?.strength ?? 0, unit.attributes?.agility ?? 0,
           unit.unallocatedPoints ?? 0,
           unit.initial?.hp ?? 0, unit.initial?.mp ?? 0, unit.initial?.atk ?? 0,
           unit.initial?.spd ?? 0, unit.growth ?? 1, unit.affinity ?? 0],
        );
        // 召唤兽内丹：按槽位顺序写入（最多3个；旧行随 pet 删除级联清理）
        const petId = `${characterId}:${unit.unitId}`;
        for (const [idx, nd] of (unit.neidans ?? []).slice(0, 3).entries()) {
          await conn.query(
            `INSERT INTO character_pet_neidan (pet_id,neidan_id,instance_uid,level,exp,sort_order)
             VALUES (?,?,?,?,?,?)`,
            [petId, nd.neidanId, nd.instanceUid ?? null, Number(nd.level) || 1, Number(nd.exp) || 0, idx],
          );
        }
      }
      for (const [spellId, mastery] of Object.entries(unit.spellMastery ?? {})) {
        await conn.query("INSERT INTO user_spell_mastery VALUES (?,?,?,?)",
          [characterId, unit.unitId, spellId, Number(mastery) || 0]);
      }
    }

    for (const i of s.equipment?.owned ?? []) {
      await conn.query(
        `INSERT INTO user_equip_instance
         (instance_uid,character_id,template_id,bonuses,requirements,display_name,source,bound,obtained_from,obtained_at,roll_seed,note)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [i.instanceUid, characterId, i.templateId, JSON.stringify(i.bonuses ?? {}),
         JSON.stringify(i.requirements ?? {}), i.displayName ?? "",
         i.source ?? "mock", i.bound ? 1 : 0, i.obtainedFrom ?? null, i.obtainedAt ?? null, i.rollSeed ?? 0, i.note ?? null],
      );
    }
    for (const n of s.neidanInstances ?? []) {
      await conn.query(
        `INSERT INTO user_neidan_instance
         (instance_uid,character_id,template_id,level,exp,source,bound,obtained_from,obtained_at)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [n.instanceUid, characterId, n.templateId, Number(n.level) || 1, Number(n.exp) || 0,
         n.source ?? "mock", n.bound ? 1 : 0, n.obtainedFrom ?? null, n.obtainedAt ?? null],
      );
    }
    for (const [slot, uid] of Object.entries(s.equipment?.equipped ?? {})) {
      if (uid) await conn.query("INSERT INTO user_equipment_slot VALUES (?,?,?)", [characterId, slot, uid]);
    }
    for (const [idx, slot] of (s.bag?.slots ?? []).entries()) {
      if (!slot) continue;
      // 召唤兽内丹是 item 格但带 instanceUid；装备格也带 uid（CHECK 约束见 schema）
      const slotKind = slot.itemId === "pet_neidan" ? "item" : (slot.instanceUid ? "equipment" : "item");
      await conn.query(
        `INSERT INTO user_bag_slot
          (character_id,slot_index,slot_kind,item_id,display_name,count,instance_uid)
          VALUES (?,?,?,?,?,?,?)`,
        [characterId, idx, slotKind, slot.itemId, slot.displayName ?? "", slot.count, slot.instanceUid ?? null],
      );
    }
    for (const [levelId, stars] of Object.entries(s.levelStars ?? {})) {
      await conn.query("INSERT INTO user_level_progress VALUES (?,?,?)", [characterId, levelId, stars]);
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

const app = express();
app.use(express.json({ limit: "2mb" }));

/** 列账号下的角色（character 表 1:N；含同种族多角色） */
app.get("/api/roles", async (req, res) => {
  const accountId = String(req.query.accountId ?? "");
  if (!accountId) return res.status(400).json({ error: "缺少 accountId" });
  try {
    const [rows] = await pool.query(
      `SELECT character_id, name, unit_id, unit_name, level, chapter_id, created_at, updated_at
       FROM \`character\`
       WHERE user_id = ?
       ORDER BY created_at, character_id`,
      [accountId],
    );
    res.json({
      roles: rows.map((r) => ({
        roleId: r.character_id,
        heroUnitId: r.unit_id ?? null,
        unitName: r.unit_name ?? "",
        heroName: r.name ?? "",
        level: Number(r.level ?? 0),
        chapterId: Number(r.chapter_id),
        updatedAt: r.updated_at,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 健康检查
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/** 角色会话读取（从三层范式表组装） */
app.get("/api/session", async (req, res) => {
  const characterId = String(req.query.characterId ?? req.query.userId ?? "");
  if (!characterId) return res.status(400).json({ error: "缺少 characterId" });
  try {
    res.json({ session: await readSession(characterId) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** 角色会话保存（拆写三层范式表） */
app.put("/api/session", async (req, res) => {
  const { session } = req.body ?? {};
  const characterId = String(req.body?.characterId ?? req.body?.userId ?? "");
  const accountId = String(req.body?.accountId ?? "");
  if (!characterId || !session || typeof session !== "object") {
    return res.status(400).json({ error: "需要 characterId 与 session" });
  }
  try {
    await writeSession(characterId, session, accountId);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * 一次拿全部：POST {characterId, accountId?}，返回 { config, session }。
 * config 从配置表组装，session 从角色三层表组装。
 */
app.post("/api/game", async (req, res) => {
  const characterId = String(req.body?.characterId ?? req.body?.userId ?? "");
  if (!characterId) return res.status(400).json({ error: "缺少 characterId" });
  try {
    const [config, session] = await Promise.all([readConfig(), readSession(characterId)]);
    res.json({ config, session });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(Number(API_PORT), () => {
  console.log(`✓ 仙途数据 API 运行于 http://localhost:${API_PORT}`);
  console.log("  GET /api/health  — 健康检查");
  console.log("  GET  /api/roles?accountId= — 列账号下角色");
  console.log("  POST /api/game  {characterId} — 读取配置 + 该角色数据");
  console.log("  GET  /api/session?characterId= — 读取该角色会话");
  console.log("  PUT  /api/session {characterId,accountId,session} — 保存角色会话并按需建账号");
});
