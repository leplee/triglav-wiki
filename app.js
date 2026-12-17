"use strict";
const D = window.DB;
const $app = document.getElementById("app");

// ---------- helpers ----------
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (v, d = 2) => {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(+v.toFixed(d));
  return esc(v);
};
const pct = p => (p >= 0.1 ? (p * 100).toFixed(1) : p >= 0.001 ? (p * 100).toFixed(2) : (p * 100).toPrecision(2)) + "%";
const signed = v => (typeof v === "number" && v > 0 ? "+" : "") + fmt(v);
const cls = v => (typeof v === "number" ? (v > 0 ? "pos" : v < 0 ? "neg" : "") : "");

const STAT = {
  strength: ["Сила", "STR"], damageLow: ["Урон мин.", "DMG"], damageHigh: ["Урон макс.", "DMG"], defense: ["Защита", "DEF"],
  dexterity: ["Ловкость", "DEX"], vitality: ["Живучесть (HP)", "VIT"], leech: ["Вампиризм", "LCH"], reflect: ["Отражение", "RFL"],
  speed: ["Скорость бега", "SPD"], range: ["Дальность атаки", "RNG"], attackTime: ["Время атаки", "ATK T"],
  special: ["Спецатака (перезарядка)", "SA"], specialDamageAmp: ["Множитель урона спецатаки", "SA×"], missile: ["Снаряды", "MSL"],
  experience_incomeAmp: ["Бонус к опыту", "EXP×"], duration: ["Длительность, сек", "DUR"],
  sa_vitality_charge: ["Лечение при использовании", "HEAL"], sa_experience: ["Опыт при использовании", "EXP"],
  sa_gold: ["Золото при использовании", "G"], sa_strength: ["Сила при использовании", "STR"], sa_vitality: ["Живучесть при использовании", "VIT"],
  luck: ["Удача", "LCK"], healSpeed: ["Скорость лечения", "HEAL"], viewRadius: ["Радиус обзора", "VIEW"],
  attackDistance: ["Дальность атаки", "RNG"], territoryRadius: ["Радиус территории", "TER"], specialCharge: ["Заряд спецатаки", ""],
  specialAtkDistAmp: ["Множитель дальности спецатаки", ""], gold: ["Золото", "G"], damage_low: ["Урон мин.", ""], damage_high: ["Урон макс.", ""],
  isConsumable: ["Расходуемый", ""], isReturnToBase: ["Возврат на базу", ""], isNonDeathPenalty: ["Без штрафа за смерть", ""],
};
const statName = k => (STAT[k] ? STAT[k][0] : k);
const META = new Set(["iconName", "dispName", "dispName_jp", "dispName_cn", "dispName_tw", "itemType", "name", "defaultEnabled", "baseItemID",
  "colorOverride", "addonName_equip", "effectID", "effectPrefabName", "picture", "types", "classes", "shop", "sources"]);
const TYPE_RU = { Sword: "Меч", Axe: "Топор", Dagger: "Кинжал", Armor: "Броня", Helm: "Шлем", Shield: "Щит", Gloves: "Перчатки",
  Boots: "Сапоги", Mantle: "Мантия", Ring: "Кольцо", Puppet: "Кукла", Potion: "Зелье/расходник", Freshy: "Свежесть", Other: "Прочее",
  Ticket: "Билет", NoStorage: "не в хранилище", Nosave: "не сохраняется", ActiveAddon: "активный" };
const CLASS_RU = { sword: "Мечник (Sword Master)", axe: "Секироносец (Axe Master)", dagger: "Кинжальщик (Dagger Master)" };
const ABIL_RU = { boss: "босс", missile: "стреляет снарядами", boomerang: "бумеранг", mine: "ставит мины", dash: "рывок-атака",
  leap: "атака прыжком", healer: "лекарь", wander: "бродит", coward: "убегает при низком HP", suicide: "самоподрыв",
  wallthrough: "сквозь стены", runaway: "отбегает при ударе", stationary: "неподвижный", teleport: "телепорт-снаряды", spawnOnDeath: "призывает при смерти" };
const RARITY_RU = { Normal: "Обычный", Rare: "Редкий", Artifact: "Артефакт", artifact: "Артефакт" };

const items = D.items, enemies = D.enemies, floors = D.floors, drops = D.droplists, addons = D.addons;
const sceneIdx = {}; D.sceneOrder.forEach((s, i) => (sceneIdx[s] = i));

function img(key, c = "ico") {
  return key ? `<img class="${c}" loading="lazy" src="img/${esc(key)}.png" alt="" onerror="this.style.visibility='hidden'">` : "";
}
function itemIcon(it, c) { return it && it.iconName ? img("i_" + it.iconName, c) : ""; }
function itemLink(id, withIcon = true) {
  if (id && id.startsWith("gold,")) {
    const [, a, b] = id.split(",");
    return `<span class="r-Rare">Золото ${a === b ? a : a + "–" + b}</span>`;
  }
  const it = items[id];
  if (!it) return `<span class="muted">${esc(id)}</span>`;
  return `<a href="#/item/${encodeURIComponent(id)}" class="r-${esc(it.colorOverride || "")}">${withIcon ? itemIcon(it, "ico s") + " " : ""}${esc(it.dispName || id)}</a>`;
}
function enemyLink(slug, withImg = true) {
  const e = enemies[slug];
  if (!e) return esc(slug);
  return `<a href="#/enemy/${encodeURIComponent(slug)}">${withImg ? img(e.variants[0].img, "ico s") + " " : ""}${esc(e.name)}</a>${e.boss ? ' <span class="tag boss">босс</span>' : ""}`;
}
function floorTitle(sc) {
  const f = floors[sc];
  if (!f) return sc;
  return (f.name || sc);
}
function floorLink(sc) {
  return floors[sc] ? `<a class="floorlink" href="#/floor/${encodeURIComponent(sc)}">${esc(floorTitle(sc))}</a> <span class="muted small">${esc(sc)}</span>` : esc(sc);
}
function dropLink(n) { return drops[n] ? `<a href="#/drop/${encodeURIComponent(n)}">${esc(n)}</a>` : `<span class="muted">${esc(n || "—")}</span>`; }

// generic sortable table
function table(cols, rows, opts = {}) {
  const id = "t" + Math.random().toString(36).slice(2);
  const limit = opts.limit || 400;
  const state = { col: opts.sort ?? -1, dir: opts.dir ?? 1, shown: limit };
  setTimeout(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const render = () => {
      let r = rows.slice();
      if (state.col >= 0) {
        const c = cols[state.col];
        const key = c.sort || c.v;
        r.sort((a, b) => {
          const x = key(a), y = key(b);
          if (x === y) return 0;
          if (x === undefined || x === null || x === "") return 1;
          if (y === undefined || y === null || y === "") return -1;
          return (x > y ? 1 : -1) * state.dir;
        });
      }
      const head = "<tr>" + cols.map((c, i) => `<th data-i="${i}" class="${c.n ? "n" : ""} ${c.nosort ? "nosort" : ""}">${c.t}${state.col === i ? (state.dir > 0 ? " ▲" : " ▼") : ""}</th>`).join("") + "</tr>";
      const body = r.slice(0, state.shown).map(row => "<tr>" + cols.map(c => `<td class="${c.n ? "n" : ""}">${c.h ? c.h(row) : fmt(c.v(row))}</td>`).join("") + "</tr>").join("");
      el.innerHTML = `<table>${head}${body}</table>` + (r.length > state.shown ? `<div class="more"><button>Показать ещё (${r.length - state.shown})</button></div>` : "") +
        `<div class="muted small">Строк: ${r.length}</div>`;
      el.querySelectorAll("th").forEach(th => th.onclick = () => {
        const i = +th.dataset.i;
        if (cols[i].nosort) return;
        state.dir = state.col === i ? -state.dir : (cols[i].n ? -1 : 1);
        state.col = i; render();
      });
      const b = el.querySelector(".more button");
      if (b) b.onclick = () => { state.shown += 1000; render(); };
    };
    render();
  });
  return `<div id="${id}"></div>`;
}

// ---------- drop math ----------
// dropper = [{list, weight, notEmpty}] ; returns [{list, share}] where share = P(this list rolled AND not empty)
function dropperShares(lists) {
  const W = lists.reduce((s, l) => s + (l.weight || 0), 0) || 1;
  return lists.map(l => ({ ...l, share: (l.weight || 0) / W * Math.min(100, l.notEmpty || 0) / 100 }));
}
function dropperTable(lists, showItems = true) {
  if (!lists || !lists.length) return '<p class="muted">Нет.</p>';
  const sh = dropperShares(lists);
  const total = sh.reduce((s, l) => s + l.share, 0);
  let h = `<p class="small muted">Шанс, что выпадет хоть что-то: <b>${pct(total)}</b>. Сначала по весу выбирается лист, затем с шансом «не пусто» — случайная строка листа.</p>`;
  h += "<table><tr><th class=nosort>Лист</th><th class='n nosort'>Вес</th><th class='n nosort'>Не пусто</th><th class='n nosort'>Итоговый шанс</th>" + (showItems ? "<th class=nosort>Самое вероятное</th>" : "") + "</tr>";
  for (const l of sh) {
    const d = drops[l.list];
    let top = "";
    if (showItems && d) {
      top = d.entries.slice(0, 4).map(([k, c]) => `${itemLink(k)} <span class="muted small">${pct(l.share * c / d.total)}</span>`).join("<br>");
      if (d.entries.length > 4) top += `<br><span class="muted small">…ещё ${d.entries.length - 4}</span>`;
    }
    h += `<tr><td>${dropLink(l.list)}</td><td class=n>${fmt(l.weight)}</td><td class=n>${fmt(l.notEmpty)}%</td><td class=n>${pct(l.share)}</td>${showItems ? `<td>${top}</td>` : ""}</tr>`;
  }
  return h + "</table>";
}

// usage index: droplist -> who uses it
function usedByHtml(u) {
  switch (u.type) {
    case "enemy": return u.slug ? enemyLink(u.slug) : esc(u.name);
    case "chest": return `Случайный сундук: ${floorLink(u.floor)}`;
    case "floorcommon": return `Общий дроп локации: ${floorLink(u.floor)}`;
    case "mfl": return `Мульти-этаж ${floorLink(u.floor)}, буст ≤ ${fmt(u.lvl)}`;
    case "mflboss": return `Мульти-этаж (босс) ${floorLink(u.floor)}, буст ≤ ${fmt(u.lvl)}`;
    default: return esc(JSON.stringify(u));
  }
}

// ---------- pages ----------
const routes = {};
routes[""] = () => {
  const nItems = Object.keys(items).length, nEn = Object.keys(enemies).length, nFl = Object.keys(floors).length;
  const bosses = Object.entries(enemies).filter(([, e]) => e.boss).length;
  return `<h1>Triglav — вики</h1>
  <p class="sub">Вики, собранная из файлов игры (версия 1.8.914). Все цифры взяты из данных и кода игры.</p>
  <div class="grid">
    <a class="card" href="#/mechanics"><h3>Механики</h3><span class="muted">Формула урона, ловкость против защиты, вампиризм и отражение, рост предметов, усиление монстров, шансы дропа.</span></a>
    <a class="card" href="#/classes"><h3>Классы</h3><span class="muted">Мечник, Секироносец, Кинжальщик: базовые параметры и слоты экипировки.</span></a>
    <a class="card" href="#/items"><h3>Предметы · ${nItems}</h3><span class="muted">Оружие, броня, кольца, куклы, расходники. Характеристики по классам, эффекты, где найти.</span></a>
    <a class="card" href="#/enemies"><h3>Монстры · ${nEn}</h3><span class="muted">Характеристики, способности, дроп, где встречаются. Боссов: ${bosses}.</span></a>
    <a class="card" href="#/floors"><h3>Локации · ${nFl}</h3><span class="muted">Этажи башни, подземный мир, луга. Монстры, сундуки, торговцы, переходы.</span></a>
    <a class="card" href="#/effects"><h3>Эффекты предметов · ${Object.keys(addons).length}</h3><span class="muted">Особые свойства экипировки: вампиризм, снаряды, баффы за убийства…</span></a>
    <a class="card" href="#/drops"><h3>Дроп-листы · ${Object.keys(drops).length}</h3><span class="muted">Таблицы выпадения с вероятностями и тем, кто их использует.</span></a>
    <a class="card" href="#/events"><h3>События</h3><span class="muted">Сезонные события (Рождество, Хэллоуин, Новый год…) и их награды.</span></a>
  </div>`;
};

routes.mechanics = () => `
<h1>Механики</h1>
<p class="sub">Восстановлено по коду игры (класс <code>Judgement</code>, <code>CommonStats</code>, <code>FloatParameterSet</code>, <code>ItemDropController</code>).</p>
<h2>Урон</h2>
<div class="formula">урон = Random(STR / 2, STR) + DMG            // DMG — урон оружия (мин.–макс.)
если спецатака:  урон = урон × specialDamageAmp
снижение = max(0, DEF цели − DEX атакующего)
итог = max(1, урон − снижение)</div>
<ul>
<li><b>Промахов нет.</b> Каждая атака наносит хотя бы 1 урона.</li>
<li><b>Ловкость (DEX)</b> не даёт уклонения — она «пробивает» защиту цели: каждая единица DEX отменяет единицу DEF противника.</li>
<li>После расчёта срабатывают эффекты предметов (поглощение урона, доп. атаки и т.п.), затем урон ограничивается оставшимся HP цели.</li>
<li>За убийство атакующий получает <b>опыт</b>, равный параметру experience цели (с учётом бонусов к опыту).</li>
</ul>
<h2>Вампиризм и отражение</h2>
<div class="formula">отражено = max(0, RFL цели × итог − max(0, DEF атакующего − DEX цели))
изменение HP атакующего = LCH атакующего × итог − отражено</div>
<p>Вампиризм (leech) — доля нанесённого урона, возвращаемая в HP. Отражение (reflect) — доля урона, возвращаемая атакующему; от неё защищает собственная DEF атакующего (снова за вычетом DEX цели). Значения в предметах заданы долями: 0.03 = 3%.</p>
<h2>Рост характеристик предметов</h2>
<p>У части предметов есть поля вида <code>strength_killOn = 40</code>, <code>strength_killOn_killMax = 120</code> (или <code>_expOn</code> / <code>_expOn_expMax</code>). Код считает бонус так:</p>
<div class="formula">бонус = value × clamp(счётчик / (value × max), 0, 1)
       = +1 за каждые «max» убийств (или опыта), но не больше value</div>
<p>То есть характеристика растёт линейно и достигает полного значения после <b>|value × max|</b> убийств/опыта. Отрицательные значения работают так же (штраф нарастает). <span class="muted">Счётчик — накопленные убийства или опыт персонажа (EncedLong в статах).</span></p>
<h2>Усиление (Boost) монстров</h2>
<div class="formula">характеристика = база × (100 + rate × L) / 100</div>
<p>L — уровень усиления (Boost Level) монстра. У каждого монстра свои <code>boostupRate</code> для STR, DMG, DEF, DEX, VIT, вампиризма, отражения, скорости, опыта; время атаки уменьшается по той же схеме. Уровень усиления растёт в «мульти-этаже» (бесконечный цикл floor43c) после побед над боссами, а некоторые спавнеры задают его напрямую.</p>
<h2>Выпадение предметов</h2>
<div class="formula">1. лист выбирается случайно пропорционально весу (weight)
2. Random × 100 ≤ notEmptyWeight  → что-то выпадает, иначе пусто
3. из листа берётся случайная строка (повторы строки = больший шанс)</div>
<p>Строка <code>gold,a,b</code> означает золото от a до b. Помимо собственного листа монстр может использовать «общий дроп» локации (флаг isUseCommonDrop), а во время событий подключаются сезонные листы (CARD_*).</p>
<h2>Параметры персонажа</h2>
<table><tr><th class=nosort>Параметр</th><th class=nosort>Смысл</th></tr>
<tr><td>STR (Сила)</td><td>Базовый урон: случайно от STR/2 до STR.</td></tr>
<tr><td>DMG</td><td>Урон оружия, прибавляется к броску силы.</td></tr>
<tr><td>DEF (Защита)</td><td>Вычитается из входящего урона (за вычетом DEX атакующего).</td></tr>
<tr><td>DEX (Ловкость)</td><td>Игнорирует столько же DEF цели.</td></tr>
<tr><td>VIT (Живучесть)</td><td>Запас здоровья.</td></tr>
<tr><td>Attack Time</td><td>Интервал между атаками (меньше — чаще). У мечника 18, топорщика 25, кинжальщика 10.</td></tr>
<tr><td>Special</td><td>Перезарядка спецатаки (у всех классов 720). Отрицательные бонусы в предметах её сокращают.</td></tr>
<tr><td>Range</td><td>Дальность атаки.</td></tr>
<tr><td>Speed</td><td>Скорость передвижения.</td></tr>
<tr><td>Missile</td><td>Количество снарядов.</td></tr>
</table>`;

routes.classes = () => {
  let h = "<h1>Классы</h1><p class='sub'>Константы из классов SwordMasterInitial / AxeMasterInitial / DaggerMasterInitial.</p>";
  const keys = Object.keys(D.classes.sword.base);
  h += "<h2>Базовые параметры</h2><table><tr><th class=nosort>Параметр</th>" + Object.keys(D.classes).map(c => `<th class='n nosort'>${esc(D.classes[c].name)}</th>`).join("") + "</tr>";
  for (const k of keys) h += `<tr><td>${esc(statName(k))}</td>` + Object.keys(D.classes).map(c => `<td class=n>${fmt(D.classes[c].base[k])}</td>`).join("") + "</tr>";
  h += "</table><h2>Слоты экипировки</h2><p class='small muted'>Сколько предметов каждого типа можно надеть одновременно (0 — тип недоступен классу).</p><table><tr><th class=nosort>Тип</th>" + Object.keys(D.classes).map(c => `<th class='n nosort'>${esc(D.classes[c].name)}</th>`).join("") + "</tr>";
  for (const k of Object.keys(D.classes.sword.limits)) h += `<tr><td>${esc(TYPE_RU[k] || k)}</td>` + Object.keys(D.classes).map(c => { const v = D.classes[c].limits[k]; return `<td class="n ${v ? "" : "muted"}">${v}</td>`; }).join("") + "</tr>";
  h += `</table><div class="note">Мечник носит меч + щит, Секироносец — топор + мантию, Кинжальщик — два кинжала. У многих предметов характеристики различаются в зависимости от класса — смотрите вкладки на странице предмета.</div>`;
  return h;
};

// ---------- items ----------
function itemStatSummary(it) {
  const parts = [];
  if (it.damageLow !== undefined || it.damageHigh !== undefined) parts.push(`DMG ${fmt(it.damageLow)}–${fmt(it.damageHigh)}`);
  for (const k of ["strength", "defense", "dexterity", "vitality", "leech", "reflect", "speed", "range", "attackTime", "special", "sa_vitality_charge", "sa_experience"]) {
    if (it[k] !== undefined && it[k] !== 0) parts.push(`<span class="${cls(it[k])}">${STAT[k] ? STAT[k][1] : k} ${signed(it[k])}</span>`);
  }
  if (Object.keys(it).some(k => k.endsWith("_killOn") || k.endsWith("_expOn"))) parts.push('<span class="tag">растёт</span>');
  return parts.join(" · ");
}
const MAIN_TYPES = ["Sword", "Axe", "Dagger", "Shield", "Mantle", "Armor", "Helm", "Gloves", "Boots", "Ring", "Puppet", "Potion", "Freshy", "Other", "Ticket"];
function mainType(it) { return (it.types || []).find(t => MAIN_TYPES.includes(t)) || (it.types || [])[0] || ""; }

routes.items = (q) => {
  const p = new URLSearchParams(q || "");
  const type = p.get("type") || "", rar = p.get("r") || "", txt = (p.get("q") || "").toLowerCase(), eff = p.get("eff") === "1", cl = p.get("cl") || "";
  const all = Object.entries(items).map(([id, it]) => ({ id, it }));
  const rows = all.filter(({ id, it }) =>
    (!type || (it.types || []).includes(type)) && (!rar || (it.colorOverride || "").toLowerCase() === rar.toLowerCase()) &&
    (!eff || it.addonName_equip) && (!cl || (it.classes && it.classes[cl])) &&
    (!txt || (it.dispName || "").toLowerCase().includes(txt) || id.toLowerCase().includes(txt) || (it.dispName_jp || "").includes(txt)));
  const opt = (v, l, cur) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`;
  let h = `<h1>Предметы</h1><div class="filters">
    <input id="f_q" placeholder="название или ID" value="${esc(p.get("q") || "")}">
    <select id="f_type">${opt("", "Все типы", type)}${MAIN_TYPES.map(t => opt(t, TYPE_RU[t] || t, type)).join("")}</select>
    <select id="f_r">${opt("", "Любая редкость", rar)}${["Normal", "Rare", "Artifact"].map(t => opt(t, RARITY_RU[t], rar)).join("")}</select>
    <select id="f_cl">${opt("", "Классовые отличия: все", cl)}${Object.keys(CLASS_RU).map(c => opt(c, "отличается для: " + CLASS_RU[c], cl)).join("")}</select>
    <label><input type="checkbox" id="f_eff" ${eff ? "checked" : ""}> с особым эффектом</label></div>`;
  h += table([
    { t: "", nosort: true, h: r => itemIcon(r.it) },
    { t: "Название", v: r => r.it.dispName || r.id, h: r => `${itemLink(r.id, false)}<div class="muted small">${esc(r.id)}</div>` },
    { t: "Тип", v: r => TYPE_RU[mainType(r.it)] || mainType(r.it) },
    { t: "Характеристики", nosort: true, h: r => itemStatSummary(r.it) + (r.it.addonName_equip ? ` <span class="tag">эффект</span>` : "") },
    { t: "DEF", n: 1, v: r => r.it.defense },
    { t: "STR", n: 1, v: r => r.it.strength },
    { t: "Ранг", n: 1, v: r => r.it.shop ? r.it.shop.rank : undefined },
    { t: "Цена", n: 1, v: r => r.it.shop ? r.it.shop.price : undefined },
  ], rows, { limit: 300 });
  setTimeout(() => {
    const upd = () => {
      const np = new URLSearchParams();
      const g = id => document.getElementById(id);
      if (g("f_q").value) np.set("q", g("f_q").value);
      if (g("f_type").value) np.set("type", g("f_type").value);
      if (g("f_r").value) np.set("r", g("f_r").value);
      if (g("f_cl").value) np.set("cl", g("f_cl").value);
      if (g("f_eff").checked) np.set("eff", "1");
      location.hash = "#/items?" + np.toString();
    };
    ["f_type", "f_r", "f_cl", "f_eff"].forEach(i => document.getElementById(i).onchange = upd);
    const fq = document.getElementById("f_q"); fq.onchange = upd;
    if (txt) { fq.focus(); fq.setSelectionRange(fq.value.length, fq.value.length); }
  });
  return h;
};

function statsRows(obj) {
  const rows = [];
  if (obj.damageLow !== undefined || obj.damageHigh !== undefined) rows.push(["Урон оружия (DMG)", `${fmt(obj.damageLow)} – ${fmt(obj.damageHigh)}`]);
  for (const [k, v] of Object.entries(obj)) {
    if (META.has(k) || k.startsWith("description_") || k.startsWith("dispName") || k === "damageLow" || k === "damageHigh") continue;
    if (/_(killOn|expOn)(_(killMax|expMax))?$/.test(k)) continue;
    if (typeof v === "boolean") { if (v) rows.push([statName(k), "да"]); continue; }
    let val = signed(v);
    if ((k === "leech" || k === "reflect" || k === "experience_incomeAmp" || k === "specialDamageAmp") && typeof v === "number") val += ` <span class="muted small">(${signed(+(v * 100).toFixed(1))}%)</span>`;
    rows.push([statName(k), `<span class="${cls(v)}">${val}</span>`]);
  }
  for (const [k, v] of Object.entries(obj)) {
    const m = k.match(/^(.*)_(killOn|expOn)$/);
    if (!m) continue;
    const max = obj[k + "_" + (m[2] === "killOn" ? "killMax" : "expMax")];
    const what = m[2] === "killOn" ? "убийств" : "опыта";
    const full = Math.abs(v * max);
    rows.push([statName(m[1]) + " (растёт)", `<span class="${cls(v)}">${signed(v)}</span> <span class="muted small">— 1 ед. за каждые ${fmt(Math.abs(max))} ${what}, полностью после ${full.toLocaleString("ru")} ${what}</span>`]);
  }
  return rows;
}
function kvTable(rows) { return rows.length ? `<dl class="kv">${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${b}</dd>`).join("")}</dl>` : '<p class="muted">—</p>'; }

function effectHtml(name) {
  const a = addons[name];
  if (!a) return `<p class="muted">${esc(name)}</p>`;
  const eff = (a.effects || []).map(e => `<div>${esc(e.text_ru || e.text_en || "")}${e.text_ru && e.text_en ? `<div class="muted small">${esc(e.text_en)}</div>` : ""}</div>`).join("");
  return `${eff || '<span class="muted">(без описания)</span>'} <a class="small" href="#/effect/${encodeURIComponent(name)}">${esc(name)} →</a>`;
}

routes.item = (id) => {
  id = decodeURIComponent(id);
  const it = items[id];
  if (!it) return `<h1>Нет предмета ${esc(id)}</h1>`;
  const desc = it.description_ru || it.description_en;
  let h = `<div class="hero"><div class="pic">${itemIcon(it)}</div><div>
    <h1 class="r-${esc(it.colorOverride || "")}">${esc(it.dispName || id)}</h1>
    <div class="sub">${esc(it.dispName_jp || "")} ${it.dispName_cn ? "· " + esc(it.dispName_cn) : ""}</div>
    <div style="margin-top:6px">${(it.types || []).map(t => `<span class="tag">${esc(TYPE_RU[t] || t)}</span>`).join("")}
      ${it.colorOverride ? `<span class="tag r-${esc(it.colorOverride)}">${esc(RARITY_RU[it.colorOverride] || it.colorOverride)}</span>` : ""}
      <span class="tag">ID: ${esc(id)}</span></div>
    ${desc ? `<p>${esc(desc)}</p>` : ""}
  </div></div>`;
  h += `<div class="cols"><div><h2>Характеристики</h2>${kvTable(statsRows(it))}`;
  if (it.addonName_equip) h += `<h3>Особый эффект</h3>${effectHtml(it.addonName_equip)}`;
  if (it.baseItemID) h += `<p class="small muted">Базовый предмет: ${itemLink(it.baseItemID)}</p>`;
  h += `</div><div>`;
  if (it.classes) {
    h += `<h2>Отличия по классам</h2><p class="small muted">Общего набора у предмета нет — игра берёт набор своего класса. В «Характеристиках» выше — значения, одинаковые для всех классов; здесь — только отличающиеся.</p>`;
    for (const [c, full] of Object.entries(it.classes)) {
      h += `<h3>${esc(CLASS_RU[c] || c)}</h3>`;
      const o = Object.fromEntries(Object.entries(full).filter(([k, v]) => JSON.stringify(it[k]) !== JSON.stringify(v)));
      const o2 = { ...o }; const aname = o2.addonName_equip; delete o2.dispName; delete o2.iconName; delete o2.itemType;
      if (o.dispName && o.dispName !== it.dispName) h += `<div class="small">Название: ${esc(o.dispName)}</div>`;
      h += kvTable(statsRows(o2));
      if (aname && aname !== it.addonName_equip) h += `<div class="small">Эффект: ${effectHtml(aname)}</div>`;
    }
  }
  if (it.shop) {
    const s = it.shop;
    h += `<h2>Торговля</h2><dl class="kv"><dt>Цена</dt><dd>${fmt(s.price)}</dd><dt>Множитель цены</dt><dd>×${fmt(s.mult)}</dd><dt>Ранг магазина</dt><dd>${fmt(s.rank)}</dd><dt>Продаётся у торговцев</dt><dd>${s.marketing ? "да" : "нет"}</dd></dl>`;
  }
  h += `</div></div>`;
  // sources
  const src = it.sources || [];
  if (src.length) {
    h += `<h2>Где найти</h2>`;
    const chests = src.filter(s => s.chest);
    if (chests.length) h += `<h3>Фиксированные сундуки</h3><ul>${[...new Set(chests.map(c => c.chest))].map(c => `<li>${floorLink(c)}</li>`).join("")}</ul>`;
    const en = src.filter(s => s.enemy);
    if (en.length) h += `<h3>Гарантированный дроп</h3><ul>${[...new Set(en.map(c => c.enemy))].map(c => `<li>${enemyLink(c)}</li>`).join("")}</ul>`;
    const lists = src.filter(s => s.list);
    if (lists.length) {
      h += `<h3>Дроп-листы</h3><table><tr><th class=nosort>Лист</th><th class="n nosort">Шанс внутри листа</th><th class=nosort>Кто использует</th></tr>`;
      for (const s of lists.sort((a, b) => b.count / b.total - a.count / a.total)) {
        const d = drops[s.list];
        const users = (d ? d.usedBy : []).slice(0, 12).map(usedByHtml).join(", ") + (d && d.usedBy.length > 12 ? ` <span class="muted">…ещё ${d.usedBy.length - 12}</span>` : "");
        h += `<tr><td>${dropLink(s.list)}</td><td class=n>${pct(s.count / s.total)} <span class="muted small">(${s.count}/${s.total})</span></td><td>${users || '<span class="muted">—</span>'}</td></tr>`;
      }
      h += `</table>`;
    }
  } else h += `<h2>Где найти</h2><p class="muted">Не найден ни в одном дроп-листе или сундуке (возможно — награда за событие, крафт, магазин или не используется).</p>`;
  // used as base for
  const derived = Object.entries(items).filter(([, x]) => x.baseItemID === id).map(([k]) => k);
  if (derived.length) h += `<h2>Предметы на его основе</h2><p>${derived.map(k => itemLink(k)).join(" · ")}</p>`;
  return h;
};

// ---------- enemies ----------
const range = (vs, f) => { const a = vs.map(f).filter(x => x !== undefined); if (!a.length) return ""; const mn = Math.min(...a), mx = Math.max(...a); return mn === mx ? fmt(mn) : `${fmt(mn)}–${fmt(mx)}`; };
routes.enemies = (q) => {
  const p = new URLSearchParams(q || "");
  const onlyBoss = p.get("boss") === "1";
  const rows = Object.entries(enemies).map(([s, e]) => ({ s, e })).filter(r => !onlyBoss || r.e.boss);
  let h = `<h1>Монстры</h1><div class="filters"><label><input type="checkbox" id="f_boss" ${onlyBoss ? "checked" : ""}> только боссы</label>
    <span class="muted small">Диапазоны — если у монстра несколько вариантов (на разных этажах они могут быть сильнее).</span></div>`;
  h += table([
    { t: "", nosort: true, h: r => img(r.e.variants[0].img) },
    { t: "Имя", v: r => r.e.name, h: r => enemyLink(r.s, false) + `<div class="muted small">${esc(r.e.name_jp || "")}</div>` },
    { t: "HP", n: 1, v: r => Math.max(...r.e.variants.map(v => v.stats.vitality)), h: r => range(r.e.variants, v => v.stats.vitality) },
    { t: "STR", n: 1, v: r => r.e.variants[0].stats.strength, h: r => range(r.e.variants, v => v.stats.strength) },
    { t: "DMG", n: 1, v: r => r.e.variants[0].stats.damage_high, h: r => range(r.e.variants, v => v.stats.damage_low) + " / " + range(r.e.variants, v => v.stats.damage_high) },
    { t: "DEF", n: 1, v: r => r.e.variants[0].stats.defense, h: r => range(r.e.variants, v => v.stats.defense) },
    { t: "DEX", n: 1, v: r => r.e.variants[0].stats.dexterity, h: r => range(r.e.variants, v => v.stats.dexterity) },
    { t: "Опыт", n: 1, v: r => Math.max(...r.e.variants.map(v => v.stats.experience)), h: r => range(r.e.variants, v => v.stats.experience) },
    { t: "Локации", v: r => Math.min(...r.e.variants.flatMap(v => v.floors.map(f => sceneIdx[f] ?? 999))), h: r => { const fl = [...new Set(r.e.variants.flatMap(v => v.floors))].sort((a, b) => sceneIdx[a] - sceneIdx[b]); return fl.slice(0, 3).map(f => `<a href="#/floor/${f}">${esc(floorTitle(f))}</a>`).join(", ") + (fl.length > 3 ? ` <span class="muted">+${fl.length - 3}</span>` : ""); } },
  ], rows, { sort: 8, dir: 1 });
  setTimeout(() => { document.getElementById("f_boss").onchange = e => location.hash = "#/enemies" + (e.target.checked ? "?boss=1" : ""); });
  return h;
};

const ESTAT = [["vitality", "HP (VIT)"], ["strength", "STR"], ["damage_low", "DMG мин."], ["damage_high", "DMG макс."], ["defense", "DEF"], ["dexterity", "DEX"],
  ["leech", "Вампиризм"], ["reflect", "Отражение"], ["speed", "Скорость"], ["attackTime", "Время атаки"], ["attackDistance", "Дальность атаки"],
  ["viewRadius", "Радиус обзора"], ["territoryRadius", "Территория"], ["specialDamageAmp", "Множ. спецатаки"], ["healSpeed", "Регенерация"],
  ["missile", "Снаряды"], ["experience", "Опыт"], ["gold", "Золото"]];
routes.enemy = (slug) => {
  slug = decodeURIComponent(slug);
  const e = enemies[slug];
  if (!e) return `<h1>Нет монстра ${esc(slug)}</h1>`;
  const vs = e.variants;
  let h = `<div class="hero"><div class="pic">${img(vs[0].img)}</div><div><h1>${esc(e.name)} ${e.boss ? '<span class="tag boss">босс</span>' : ""}</h1>
    <div class="sub">${esc(e.name_jp || "")} ${vs[0].name_cn ? "· " + esc(vs[0].name_cn) : ""}</div>
    <div style="margin-top:6px">${[...new Set(vs.flatMap(v => v.abilities))].filter(a => a !== "boss").map(a => `<span class="tag">${esc(ABIL_RU[a] || a)}</span>`).join("")}</div>
    <p class="small muted">Вариантов: ${vs.length}. Префабы: ${esc([...new Set(vs.flatMap(v => v.prefabs))].join(", "))}</p></div></div>`;
  h += `<h2>Характеристики</h2><div style="overflow:auto"><table><tr><th class=nosort>Параметр</th>${vs.map((v, i) => `<th class="n nosort">Вар. ${i + 1}</th>`).join("")}</tr>`;
  for (const [k, l] of ESTAT) {
    const vals = vs.map(v => v.stats[k]);
    if (vals.every(x => x === 0 || x === undefined) && !["vitality", "experience"].includes(k)) continue;
    h += `<tr><td>${l}</td>${vals.map(x => `<td class=n>${fmt(x)}</td>`).join("")}</tr>`;
  }
  h += `<tr><td>Локации</td>${vs.map(v => `<td class="small">${v.floors.sort((a, b) => sceneIdx[a] - sceneIdx[b]).map(f => `<a href="#/floor/${f}">${esc(floorTitle(f))}</a>`).join("<br>") || '<span class="muted">—</span>'}</td>`).join("")}</tr>`;
  h += `</table></div>`;
  h += `<h2>Рост при усилении (Boost)</h2><p class="small muted">Процент прибавки к характеристике за каждый уровень усиления: стат × (100 + rate·L)%. Время атаки — уменьшается.</p>
    <table><tr><th class=nosort>Параметр</th>${vs.map((v, i) => `<th class="n nosort">Вар. ${i + 1}</th>`).join("")}</tr>`;
  for (const k of Object.keys(vs[0].boost)) {
    const vals = vs.map(v => v.boost[k]);
    if (vals.every(x => !x)) continue;
    h += `<tr><td>${esc(statName(k) || k)}</td>${vals.map(x => `<td class=n>${x ? fmt(x) + "%" : "—"}</td>`).join("")}</tr>`;
  }
  h += `</table><h2>Добыча</h2>`;
  vs.forEach((v, i) => {
    if (vs.length > 1) h += `<h3>Вариант ${i + 1} <span class="muted small">${esc(v.floors.slice(0, 4).map(floorTitle).join(", "))}</span></h3>`;
    if (v.fixedDrop) h += `<p>Гарантированно: ${itemLink(v.fixedDrop)}</p>`;
    if (v.bossDrop) h += `<p>Особая награда босса: ${itemLink(v.bossDrop)}</p>`;
    h += dropperTable(v.drops);
  });
  return h;
};

// ---------- floors ----------
function floorGroup(sc) {
  if (sc.startsWith("underworld")) return "Подземный мир";
  if (sc.startsWith("grasslands")) return "Луга (Grasslands)";
  if (sc.startsWith("floor43c_")) return "Мульти-этаж (цикл floor43c)";
  if (sc.startsWith("floor")) return "Башня";
  return "Прочее";
}
routes.floors = () => {
  const groups = {};
  for (const sc of D.sceneOrder) { if (!floors[sc]) continue; (groups[floorGroup(sc)] ||= []).push(sc); }
  let h = `<h1>Локации</h1><p class="sub">Сцены игры в порядке сборки. Название — внутриигровое (из FloorNameDefine).</p>`;
  for (const [g, list] of Object.entries(groups)) {
    h += `<h2>${esc(g)}</h2>`;
    h += table([
      { t: "Сцена", v: r => sceneIdx[r], h: r => `<span class="muted">${esc(r)}</span>` },
      { t: "Название", v: r => floorTitle(r), h: r => `<a href="#/floor/${r}">${esc(floorTitle(r))}</a>` },
      { t: "Монстры", n: 1, v: r => floors[r].enemies.length },
      { t: "Боссы", v: r => floors[r].enemies.filter(s => enemies[s] && enemies[s].boss).length, h: r => floors[r].enemies.filter(s => enemies[s] && enemies[s].boss).map(s => enemyLink(s)).join(", ") },
      { t: "Сундуки", n: 1, v: r => floors[r].chests.length + floors[r].randomChests.length },
      { t: "Торговцы", n: 1, v: r => floors[r].shops.length },
      { t: "Переходы", nosort: true, h: r => floors[r].jumps.map(j => `<a href="#/floor/${j}">${esc(floorTitle(j))}</a>`).join(", ") },
    ], list, { limit: 200 });
  }
  return h;
};
function shopCandidates(sp) {
  const out = [];
  const TF = { 1: "Other", 4: "Potion", 8: "Puppet", 16: "Ring", 32: "Armor", 64: "Helm", 128: "Gloves", 256: "Boots", 512: "Sword", 1024: "Shield", 2048: "Axe", 4096: "Mantle", 8192: "Dagger", 32768: "Freshy", 262144: "Ticket" };
  const types = Object.entries(TF).filter(([f]) => sp.itemTypes & +f).map(([, n]) => n);
  for (const [id, it] of Object.entries(items)) {
    const s = it.shop;
    if (!s || !s.marketing || s.rank < sp.rankL || s.rank > sp.rankH) continue;
    if (!(it.types || []).some(t => types.includes(t))) continue;
    out.push(id);
  }
  return { types, ids: out };
}
routes.floor = (sc) => {
  sc = decodeURIComponent(sc);
  const f = floors[sc];
  if (!f) return `<h1>Нет локации ${esc(sc)}</h1>`;
  let h = `<h1>${esc(floorTitle(sc))}</h1><div class="sub">${esc(f.name_jp || "")} · сцена <code>${esc(sc)}</code>${f.storage ? ' · <span class="tag">хранилище</span>' : ""}</div>`;
  const back = Object.values(floors).filter(x => x.jumps.includes(sc)).map(x => x.scene);
  h += `<div class="cols"><div><h2>Переходы</h2><p><b>Отсюда:</b> ${f.jumps.map(floorLink).join(", ") || "—"}</p><p><b>Сюда ведут:</b> ${back.map(floorLink).join(", ") || "—"}</p>`;
  if (f.traps) h += `<p>Ловушек: ${f.traps} (урон за тик: ${[...new Set(f.trapDamage)].map(fmt).join(", ")})</p>`;
  if (f.spawnBoost) h += `<p>Спавнеры задают уровень усиления монстров: ${f.spawnBoost.join(", ")}</p>`;
  h += `</div><div><h2>Монстры</h2>${f.enemies.length ? f.enemies.map(s => enemyLink(s)).join("<br>") : '<p class="muted">Нет.</p>'}</div></div>`;
  if (f.chests.length) {
    h += `<h2>Сундуки</h2><ul>`;
    for (const c of f.chests) h += `<li>${c.gold ? `Золото ${c.gold[0]}–${c.gold[1]}` : c.item ? itemLink(c.item) : '<span class="muted">пустой / по скрипту</span>'}</li>`;
    h += `</ul>`;
  }
  f.randomChests.forEach((rc, i) => { h += `<h2>Случайный сундук ${f.randomChests.length > 1 ? i + 1 : ""}</h2>${dropperTable(rc)}`; });
  if (f.commonDrops) h += `<h2>Общий дроп локации</h2><p class="small muted">Используется монстрами с флагом «общий дроп».</p>${dropperTable(f.commonDrops)}`;
  for (const sp of f.shops) {
    const c = shopCandidates(sp);
    h += `<h2>Торговец: ${esc(sp.shopName)}</h2><p class="small">Ранг товаров ${sp.rankL}–${sp.rankH}, типы: ${c.types.map(t => TYPE_RU[t] || t).join(", ")}; предметов в ассортименте: ${sp.randomItemCount}${sp.isSalePrice ? ", цены со скидкой" : ""}${sp.infinite ? ", бесконечный запас" : ""}.</p>
      <details><summary class="small">Возможный ассортимент (${c.ids.length}) — выборка подходящих по рангу и типу</summary><p>${c.ids.map(id => itemLink(id)).join(" · ")}</p></details>`;
  }
  if (f.mfl) {
    const m = f.mfl;
    h += `<h2>Мульти-этаж</h2><p>Тип: ${["вход", "обычный (zako)", "босс", "отдых"][m.type] || m.type}. Сцены монстров: ${(m.zako || []).map(floorLink).join(", ")}</p><p>Сцены боссов: ${(m.boss || []).map(floorLink).join(", ")}. Отдых: ${(m.rest || []).map(floorLink).join(", ")}</p>
      <p class="small muted">Порядок цикла: ${(m.loop || []).map(x => ["монстры", "босс", "отдых"][x]).join(" → ")}. Усиление растёт после ${m.autoBoost} побед над боссом.</p>`;
    for (const d of m.drops || []) h += `<h3>Дроп при усилении ≤ ${d.maxLevel}</h3>${dropperTable(d.lists)}`;
    for (const d of m.bossDrops || []) h += `<h3>Дроп босса при усилении ≤ ${d.maxLevel}</h3>${dropperTable(d.lists)}`;
  }
  return h;
};

// ---------- drops ----------
routes.drops = () => {
  const rows = Object.entries(drops).map(([n, d]) => ({ n, d }));
  return `<h1>Дроп-листы</h1><p class="sub">Каждая строка листа — один исход; повторы увеличивают шанс.</p>` + table([
    { t: "Лист", v: r => r.n, h: r => dropLink(r.n) },
    { t: "Строк", n: 1, v: r => r.d.total },
    { t: "Разных", n: 1, v: r => r.d.entries.length },
    { t: "Пример", nosort: true, h: r => r.d.entries.slice(0, 3).map(([k]) => itemLink(k)).join(", ") },
    { t: "Используют", n: 1, v: r => r.d.usedBy.length },
  ], rows, { limit: 300 });
};
routes.drop = (n) => {
  n = decodeURIComponent(n);
  const d = drops[n];
  if (!d) return `<h1>Нет листа ${esc(n)}</h1>`;
  let h = `<h1>Дроп-лист ${esc(n)}</h1><p class="sub">Строк: ${d.total}, разных исходов: ${d.entries.length}</p>`;
  h += `<h2>Кто использует</h2>${d.usedBy.length ? "<ul>" + d.usedBy.map(u => `<li>${usedByHtml(u)}</li>`).join("") + "</ul>" : '<p class="muted">Ссылок из сцен не найдено (используется из кода: события, гэмбл, торговцы и т.п.).</p>'}`;
  h += `<h2>Содержимое</h2>` + table([
    { t: "", nosort: true, h: r => items[r[0]] ? itemIcon(items[r[0]]) : "" },
    { t: "Исход", v: r => (items[r[0]] || {}).dispName || r[0], h: r => itemLink(r[0], false) + `<div class="muted small">${esc(r[0])}</div>` },
    { t: "Тип", v: r => items[r[0]] ? TYPE_RU[mainType(items[r[0]])] || mainType(items[r[0]]) : "" },
    { t: "Строк", n: 1, v: r => r[1] },
    { t: "Шанс в листе", n: 1, v: r => r[1] / d.total, h: r => `${pct(r[1] / d.total)}<div class="bar"><i style="width:${Math.max(2, r[1] / d.entries[0][1] * 100)}%"></i></div>` },
  ], d.entries, { sort: 3, dir: -1, limit: 500 });
  return h;
};

// ---------- effects ----------
routes.effects = () => {
  const rows = Object.entries(addons).map(([n, a]) => ({ n, a }));
  return `<h1>Эффекты предметов</h1><p class="sub">Особые свойства экипировки (аддоны). Числа подставлены из параметров компонента.</p>` + table([
    { t: "Эффект", v: r => (r.a.effects?.[0]?.text_ru || r.a.effects?.[0]?.text_en || r.n), h: r => `<a href="#/effect/${encodeURIComponent(r.n)}">${esc(r.a.effects?.[0]?.text_ru || r.a.effects?.[0]?.text_en || r.n)}</a><div class="muted small">${esc(r.n)}</div>` },
    { t: "Предметов", n: 1, v: r => r.a.items.length },
    { t: "Примеры", nosort: true, h: r => r.a.items.slice(0, 4).map(i => itemLink(i)).join(", ") },
  ], rows, { sort: 1, dir: -1 });
};
routes.effect = (n) => {
  n = decodeURIComponent(n);
  const a = addons[n];
  if (!a) return `<h1>Нет эффекта ${esc(n)}</h1>`;
  let h = `<h1>${esc(a.effects?.[0]?.text_ru || a.effects?.[0]?.text_en || n)}</h1><div class="sub">${esc(n)}</div>`;
  for (const e of a.effects || []) {
    h += `<h2>Описание</h2><p>${esc(e.text_ru || "")}</p><p class="muted">${esc(e.text_en || "")}</p><p class="small muted">Шаблон: <code>${esc(e.raw_en || "")}</code></p>`;
    h += `<h3>Цепочка компонентов</h3><table><tr><th class=nosort>Компонент</th><th class=nosort>Параметры</th></tr>` +
      e.chain.map(c => `<tr><td><code>${esc(c.class)}</code></td><td class="small">${Object.entries(c.params).map(([k, v]) => `${esc(k)} = <b>${fmt(v)}</b>`).join(", ")}</td></tr>`).join("") + `</table>`;
  }
  h += `<h2>Предметы с эффектом (${a.items.length})</h2>` + table([
    { t: "", nosort: true, h: id => itemIcon(items[id]) },
    { t: "Предмет", v: id => (items[id] || {}).dispName, h: id => itemLink(id, false) + `<div class="muted small">${esc(id)}</div>` },
    { t: "Тип", v: id => items[id] ? TYPE_RU[mainType(items[id])] : "" },
    { t: "Характеристики", nosort: true, h: id => items[id] ? itemStatSummary(items[id]) : "" },
  ], a.items);
  return h;
};

// ---------- events ----------
routes.events = () => {
  const ev = Object.entries(drops).filter(([n]) => n.startsWith("CARD_"));
  const NAMES = { CARD_xmas: "Рождество", CARD_xmas_trade: "Рождество (обмен)", CARD_aprilfool: "1 апреля", CARD_festival: "Фестиваль", CARD_anniversary: "Годовщина",
    CARD_pumpkin: "Хэллоуин", CARD_pumpkin_head: "Хэллоуин (Тыквоголовый)", CARD_lunar: "Лунный Новый год", CARD_newyear: "Новый год", CARD_valentine: "День святого Валентина",
    CARD_nightmare: "Кошмар", CARD_nightmare_set: "Кошмар (набор)", CARD_lunatic_syen: "Lunatic Syen", CARD_shard: "Осколки", CARD_shard_talisman: "Осколок талисмана",
    CARD_talisman: "Талисман", CARD_ticket_set: "Набор билетов", CARD_fatty_ticket: "Билет толстяка", CARD_fatman: "Fatman", CARD_doppel: "Доппельгангер" };
  let h = `<h1>События</h1><p class="sub">Сезонные дроп-листы (CARD_*). Во время события они добавляются к обычному дропу (в коде — «seasonal lists» в ItemDropController). Сами карточки событий приходят с сервера игры, поэтому даты здесь не указаны.</p>`;
  h += table([
    { t: "Событие", v: r => NAMES[r[0]] || r[0], h: r => `<a href="#/drop/${r[0]}">${esc(NAMES[r[0]] || r[0])}</a><div class="muted small">${esc(r[0])}</div>` },
    { t: "Строк", n: 1, v: r => r[1].total },
    { t: "Награды", nosort: true, h: r => r[1].entries.slice(0, 8).map(([k, c]) => `${itemLink(k)} <span class="muted small">${pct(c / r[1].total)}</span>`).join("<br>") },
  ], ev);
  return h;
};

// ---------- search ----------
const index = [];
for (const [id, it] of Object.entries(items)) index.push({ k: "Предмет", t: it.dispName || id, s: ((it.dispName || "") + " " + id + " " + (it.dispName_jp || "")).toLowerCase(), h: "#/item/" + encodeURIComponent(id), i: it.iconName ? "i_" + it.iconName : null });
for (const [s, e] of Object.entries(enemies)) index.push({ k: e.boss ? "Босс" : "Монстр", t: e.name, s: (e.name + " " + (e.name_jp || "")).toLowerCase(), h: "#/enemy/" + encodeURIComponent(s), i: e.variants[0].img });
for (const [sc, f] of Object.entries(floors)) index.push({ k: "Локация", t: floorTitle(sc), s: (floorTitle(sc) + " " + sc + " " + (f.name_jp || "")).toLowerCase(), h: "#/floor/" + sc });
for (const [n, a] of Object.entries(addons)) { const t = a.effects?.[0]?.text_ru || a.effects?.[0]?.text_en || n; index.push({ k: "Эффект", t, s: (t + " " + n + " " + (a.effects?.[0]?.text_en || "")).toLowerCase(), h: "#/effect/" + encodeURIComponent(n) }); }
for (const n of Object.keys(drops)) index.push({ k: "Дроп-лист", t: n, s: n.toLowerCase(), h: "#/drop/" + encodeURIComponent(n) });

const $q = document.getElementById("q"), $qr = document.getElementById("qres");
let qsel = 0;
function doSearch() {
  const v = $q.value.trim().toLowerCase();
  if (!v) { $qr.hidden = true; return; }
  const seen = new Set();
  const res = index.filter(x => x.s.includes(v)).sort((a, b) => (a.s.startsWith(v) ? 0 : 1) - (b.s.startsWith(v) ? 0 : 1) || a.t.length - b.t.length)
    .filter(x => { const key = x.k + x.t; if (x.k === "Предмет" && seen.has(key)) return false; seen.add(key); return true; }).slice(0, 30);
  qsel = 0;
  $qr.innerHTML = res.map((x, i) => `<a href="${x.h}" class="${i === 0 ? "sel" : ""}">${x.i ? img(x.i, "ico s") : ""}<span>${esc(x.t)}</span><span class="k">${x.k}</span></a>`).join("") || '<div class="muted" style="padding:8px">Ничего не найдено</div>';
  $qr.hidden = false;
}
$q.addEventListener("input", doSearch);
$q.addEventListener("keydown", e => {
  const a = [...$qr.querySelectorAll("a")];
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!a.length) return; a[qsel]?.classList.remove("sel"); qsel = (qsel + (e.key === "ArrowDown" ? 1 : a.length - 1)) % a.length; a[qsel].classList.add("sel"); a[qsel].scrollIntoView({ block: "nearest" }); }
  if (e.key === "Enter" && a[qsel]) { location.hash = a[qsel].getAttribute("href"); $qr.hidden = true; $q.blur(); }
  if (e.key === "Escape") { $qr.hidden = true; }
});
document.addEventListener("click", e => { if (!$qr.contains(e.target) && e.target !== $q) $qr.hidden = true; });
$qr.addEventListener("click", () => { $qr.hidden = true; });

// ---------- router ----------
function route() {
  const h = location.hash.replace(/^#\/?/, "");
  const [path, query] = h.split("?");
  const [page, ...rest] = path.split("/");
  const fn = routes[page] || routes[""];
  try { $app.innerHTML = fn(rest.join("/") || query, query); }
  catch (err) { $app.innerHTML = `<h1>Ошибка</h1><pre>${esc(err.stack)}</pre>`; }
  document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("on", a.getAttribute("href") === "#/" + page || (page === "item" && a.getAttribute("href") === "#/items") || (page === "enemy" && a.getAttribute("href") === "#/enemies") || (page === "floor" && a.getAttribute("href") === "#/floors") || (page === "effect" && a.getAttribute("href") === "#/effects") || (page === "drop" && a.getAttribute("href") === "#/drops")));
  const title = $app.querySelector("h1");
  document.title = (title ? title.textContent + " — " : "") + "Triglav вики";
  if (!query) window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
route();
