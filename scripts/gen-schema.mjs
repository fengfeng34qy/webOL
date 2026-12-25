/**
 * 从前端配置数据源生成 xiantu 库的完整 schema（建表 + 回填配置表）。
 * 用途：db/data 被重新初始化后，一键重建 17 张表并灌回配置数据。
 * 输出：db/schema.sql（幂等：CREATE TABLE IF NOT EXISTS + INSERT IGNORE）
 *
 * 数据源：
 *   - src/data/mock.json  → cfg_source / cfg_equip_template / cfg_equip_source_allow / item_catalog
 *   - src/data/neidans.ts → cfg_neidan_template（解析 NEIDAN_SEED）
 * 用户数据表（user_* / character*）只建表结构，不灌数据。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const mock = JSON.parse(fs.readFileSync(path.join(root, "src/data/mock.json"), "utf8"));
const neidanSrc = fs.readFileSync(path.join(root, "src/data/neidans.ts"), "utf8");

const sqlStr = (v) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const num = (v) => (v == null ? "NULL" : String(v));

/** 从 neidans.ts 解析 NEIDAN_SEED 的每条记录（用正则逐个对象提取，避免执行 TS） */
function parseNeidans() {
  const block = neidanSrc.slice(neidanSrc.indexOf("NEIDAN_SEED"), neidanSrc.indexOf("];", neidanSrc.indexOf("NEIDAN_SEED")));
  const out = [];
  // 每条内丹占一整行，逐行解析，避免 mkParams({...}) 里的括号截断正则
  for (const line of block.split("\n")) {
    if (!line.includes("neidanId:")) continue;
    const pick = (key) => {
      const r = new RegExp(`${key}:\\s*"([^"]*)"`).exec(line);
      return r ? r[1] : "";
    };
    const maxLevel = /maxLevel:\s*(\d+)/.exec(line)?.[1] ?? "100";
    const params = mkParamsFrom(line);
    out.push({
      neidanId: pick("neidanId"), name: pick("name"), realm: pick("realm"),
      category: pick("category"), attrType: pick("attrType"), skillType: pick("skillType"),
      valueParams: params, description: pick("description"), maxLevel: Number(maxLevel),
    });
  }
  return out;
}

/** 复刻 neidans.ts 的 mkParams：ratePerLevel=rateBase/100, powerPerLevel=powerBase/100, attrPerLevel=attrBase/100 */
function mkParamsFrom(obj) {
  const inner = /mkParams\(\{([^}]*)\}\)/.exec(obj)?.[1] ?? "";
  const get = (k) => Number((new RegExp(`${k}:\\s*([0-9.]+)`).exec(inner)?.[1]) ?? 0);
  const rateBase = get("rateBase"), powerBase = get("powerBase"), attrBase = get("attrBase");
  return {
    rateBase, ratePerLevel: rateBase / 100,
    powerBase, powerPerLevel: powerBase / 100,
    attrBase, attrPerLevel: attrBase / 100,
  };
}

const neidans = parseNeidans();

const L = [];
L.push("-- xiantu 库完整 schema（由 scripts/gen-schema.mjs 从前端配置数据源自动生成）");
L.push("-- 重新执行本脚本会覆盖本文件；在 DB 上执行请用: mysql -uroot -p < db/schema.sql");
L.push("SET NAMES utf8mb4;");
L.push("");

// ---------- 建表 ----------
L.push("-- ========== 配置表 ==========");
L.push(`CREATE TABLE IF NOT EXISTS cfg_source (
  \`key\` VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  bound_by_default TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS cfg_equip_template (
  template_id VARCHAR(64) NOT NULL PRIMARY KEY,
  slot VARCHAR(32) NOT NULL,
  requirement_level INT NULL,
  requirement_gender VARCHAR(16) NULL,
  requirement_text VARCHAR(255) NOT NULL DEFAULT '',
  stackable TINYINT(1) NOT NULL DEFAULT 0,
  base_desc TEXT,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS cfg_equip_source_allow (
  template_id VARCHAR(64) NOT NULL,
  source_key VARCHAR(64) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  PRIMARY KEY (template_id, source_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS item_catalog (
  item_id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  kind VARCHAR(32) NOT NULL,
  color INT NOT NULL DEFAULT 0,
  description VARCHAR(512) NOT NULL DEFAULT '',
  stack INT NOT NULL DEFAULT 1,
  use_hp INT NULL,
  use_mp INT NULL,
  equip_template_id VARCHAR(64) NULL,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS cfg_neidan_template (
  neidan_id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(128) NOT NULL,
  realm VARCHAR(32) NOT NULL,
  category VARCHAR(32) NOT NULL,
  attr_type VARCHAR(32) NOT NULL,
  skill_type VARCHAR(32) NOT NULL,
  value_params JSON NOT NULL,
  description VARCHAR(512) NOT NULL DEFAULT '',
  max_level INT NOT NULL DEFAULT 100,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push("");
L.push("-- ========== 用户数据表（只建结构，不灌数据）==========");
L.push(`CREATE TABLE IF NOT EXISTS \`user\` (
  user_id VARCHAR(128) NOT NULL PRIMARY KEY,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS \`character\` (
  character_id VARCHAR(160) NOT NULL PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  name VARCHAR(128) NOT NULL DEFAULT '',
  unit_id VARCHAR(64) NOT NULL DEFAULT 'xuanjiane',
  unit_name VARCHAR(128) NOT NULL DEFAULT '',
  scenario_id VARCHAR(64) NOT NULL DEFAULT 'new-game',
  chapter_id INT NOT NULL DEFAULT 1,
  silver BIGINT NOT NULL DEFAULT 0,
  level INT NOT NULL DEFAULT 0,
  exp BIGINT NOT NULL DEFAULT 0,
  hp INT NOT NULL DEFAULT 0,
  mp INT NOT NULL DEFAULT 0,
  constitution INT NOT NULL DEFAULT 0,
  spirit INT NOT NULL DEFAULT 0,
  strength INT NOT NULL DEFAULT 0,
  agility INT NOT NULL DEFAULT 0,
  unallocated_points INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_character_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS character_pet (
  pet_id VARCHAR(200) NOT NULL PRIMARY KEY,
  character_id VARCHAR(160) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  name VARCHAR(128) NOT NULL DEFAULT '',
  level INT NOT NULL DEFAULT 0,
  exp BIGINT NOT NULL DEFAULT 0,
  idle TINYINT(1) NOT NULL DEFAULT 0,
  hp INT NOT NULL DEFAULT 0,
  mp INT NOT NULL DEFAULT 0,
  constitution INT NOT NULL DEFAULT 0,
  spirit INT NOT NULL DEFAULT 0,
  strength INT NOT NULL DEFAULT 0,
  agility INT NOT NULL DEFAULT 0,
  unallocated_points INT NOT NULL DEFAULT 0,
  initial_hp INT NOT NULL DEFAULT 0,
  initial_mp INT NOT NULL DEFAULT 0,
  initial_atk INT NOT NULL DEFAULT 0,
  initial_spd INT NOT NULL DEFAULT 0,
  growth DECIMAL(10,4) NOT NULL DEFAULT 1,
  affinity DECIMAL(10,4) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_pet_character (character_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS character_pet_neidan (
  pet_id VARCHAR(200) NOT NULL,
  neidan_id VARCHAR(64) NOT NULL,
  instance_uid VARCHAR(160) NULL,
  level INT NOT NULL DEFAULT 1,
  exp BIGINT NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  PRIMARY KEY (pet_id, neidan_id),
  CONSTRAINT fk_cpn_pet FOREIGN KEY (pet_id) REFERENCES character_pet(pet_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS user_equip_instance (
  instance_uid VARCHAR(160) NOT NULL PRIMARY KEY,
  character_id VARCHAR(160) NOT NULL,
  template_id VARCHAR(64) NOT NULL,
  bonuses JSON NOT NULL,
  requirements JSON NOT NULL,
  display_name VARCHAR(128) NOT NULL DEFAULT '',
  source VARCHAR(64) NOT NULL DEFAULT 'mock',
  bound TINYINT(1) NOT NULL DEFAULT 0,
  obtained_from VARCHAR(255) NULL,
  obtained_at VARCHAR(64) NULL,
  roll_seed BIGINT NOT NULL DEFAULT 0,
  note VARCHAR(512) NULL,
  KEY idx_uei_character (character_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS user_neidan_instance (
  instance_uid VARCHAR(160) NOT NULL PRIMARY KEY,
  character_id VARCHAR(160) NOT NULL,
  template_id VARCHAR(64) NOT NULL,
  level INT NOT NULL DEFAULT 1,
  exp BIGINT NOT NULL DEFAULT 0,
  source VARCHAR(64) NOT NULL DEFAULT 'mock',
  bound TINYINT(1) NOT NULL DEFAULT 0,
  obtained_from VARCHAR(255) NULL,
  obtained_at VARCHAR(64) NULL,
  KEY idx_uni_character (character_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS user_equipment_slot (
  character_id VARCHAR(160) NOT NULL,
  slot VARCHAR(32) NOT NULL,
  instance_uid VARCHAR(160) NOT NULL,
  PRIMARY KEY (character_id, slot)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS user_bag_slot (
  character_id VARCHAR(160) NOT NULL,
  slot_index INT NOT NULL,
  slot_kind VARCHAR(16) NOT NULL DEFAULT 'item',
  item_id VARCHAR(64) NOT NULL,
  display_name VARCHAR(128) NOT NULL DEFAULT '',
  \`count\` INT NOT NULL DEFAULT 1,
  instance_uid VARCHAR(160) NULL,
  PRIMARY KEY (character_id, slot_index)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS user_level_progress (
  character_id VARCHAR(160) NOT NULL,
  level_id VARCHAR(64) NOT NULL,
  stars INT NOT NULL DEFAULT 0,
  PRIMARY KEY (character_id, level_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

L.push(`CREATE TABLE IF NOT EXISTS user_spell_mastery (
  character_id VARCHAR(160) NOT NULL,
  unit_id VARCHAR(64) NOT NULL,
  spell_id VARCHAR(64) NOT NULL,
  mastery INT NOT NULL DEFAULT 0,
  PRIMARY KEY (character_id, unit_id, spell_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);

// ---------- 回填配置数据 ----------
L.push("");
L.push("-- ========== 回填配置数据（INSERT IGNORE，可重复执行）==========");
L.push("INSERT IGNORE INTO cfg_source (`key`,name,bound_by_default,sort_order) VALUES");
L.push(mock.sources.map((s, i) => `  (${sqlStr(s.key)},${sqlStr(s.name)},${s.boundByDefault ? 1 : 0},${i})`).join(",\n") + ";");

L.push("");
L.push("INSERT IGNORE INTO cfg_equip_template (template_id,slot,requirement_level,requirement_gender,requirement_text,stackable,base_desc,sort_order) VALUES");
L.push(mock.equipTemplates.map((t, i) => {
  const lv = t.requirements?.level ?? null;
  const gd = t.requirements?.gender ?? null;
  return `  (${sqlStr(t.templateId)},${sqlStr(t.slot)},${num(lv)},${sqlStr(gd)},${sqlStr(t.requirementText ?? "")},${t.stackable ? 1 : 0},${sqlStr(t.baseDesc ?? "")},${i})`;
}).join(",\n") + ";");

L.push("");
L.push("INSERT IGNORE INTO cfg_equip_source_allow (template_id,source_key,sort_order) VALUES");
const allowRows = [];
for (const t of mock.equipTemplates) {
  (t.sourceAllow ?? []).forEach((s, i) => allowRows.push(`  (${sqlStr(t.templateId)},${sqlStr(s)},${i})`));
}
L.push(allowRows.join(",\n") + ";");

L.push("");
L.push("INSERT IGNORE INTO item_catalog (item_id,name,kind,color,description,stack,use_hp,use_mp,equip_template_id,sort_order) VALUES");
L.push(mock.items.map((it, i) => {
  const useHp = it.use?.hp ?? null, useMp = it.use?.mp ?? null;
  return `  (${sqlStr(it.id)},${sqlStr(it.name)},${sqlStr(it.kind)},${num(it.color)},${sqlStr(it.desc ?? "")},${num(it.stack ?? 1)},${num(useHp)},${num(useMp)},${sqlStr(it.equipmentId ?? null)},${i})`;
}).join(",\n") + ";");

L.push("");
L.push("-- 每个装备模板必须在 item_catalog 有对应行（server readConfig 唯一真理），补齐 mock.items 缺失的模板项");
const itemIds = new Set(mock.items.map((i) => i.id));
const missingTemplateItems = mock.equipTemplates.filter((t) => !itemIds.has(t.templateId));
if (missingTemplateItems.length) {
  L.push("INSERT IGNORE INTO item_catalog (item_id,name,kind,color,description,stack,use_hp,use_mp,equip_template_id,sort_order) VALUES");
  L.push(missingTemplateItems.map((t, i) => `  (${sqlStr(t.templateId)},${sqlStr(t.name)},'equipment',${num(t.color)},${sqlStr(t.baseDesc ?? "")},1,NULL,NULL,${sqlStr(t.templateId)},${1000 + i})`).join(",\n") + ";");
}

L.push("");
L.push("INSERT IGNORE INTO cfg_neidan_template (neidan_id,name,realm,category,attr_type,skill_type,value_params,description,max_level,sort_order) VALUES");
L.push(neidans.map((n, i) => `  (${sqlStr(n.neidanId)},${sqlStr(n.name)},${sqlStr(n.realm)},${sqlStr(n.category)},${sqlStr(n.attrType)},${sqlStr(n.skillType)},${sqlStr(JSON.stringify(n.valueParams))},${sqlStr(n.description)},${n.maxLevel},${i})`).join(",\n") + ";");

L.push("");
L.push(`-- 生成统计：来源 ${mock.sources.length} / 模板 ${mock.equipTemplates.length} / 目录道具 ${mock.items.length} + 补齐模板 ${missingTemplateItems.length} / 内丹 ${neidans.length}`);

const outPath = path.join(root, "db/schema.sql");
fs.writeFileSync(outPath, L.join("\n") + "\n", "utf8");
console.log("已生成", outPath);
console.log(`来源=${mock.sources.length} 模板=${mock.equipTemplates.length} 目录道具=${mock.items.length} 补齐模板=${missingTemplateItems.length} 内丹=${neidans.length}`);
if (!neidans.length) console.error("警告：内丹解析为空，请检查 neidans.ts");
