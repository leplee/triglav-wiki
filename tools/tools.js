/* Triglav вики — инструменты игрока: «Сравнение DPS» (#/dps) и «Эффективность предметов» (#/gear).
   Подключается после app.js и использует его общие функции (routes, table, itemLink, esc, fmt…).
   Расчёты — в engine.js (window.TGCalc). */
(function () {
  "use strict";
  if (typeof routes === "undefined" || !window.TGCalc) return;
  const TG = window.TGCalc, C = TG.create(D);
  const CLS_SHORT = { sword: "Мечник", axe: "Секироносец", dagger: "Кинжальщик" };
  const KEYS = ["sword", "axe", "dagger"];

  // ---------- состояние (localStorage, file:// тоже работает) ----------
  const LS = "triglav.tools.v1";
  const DEF_STATE = { cls: "sword", eq: { sword: {}, axe: {}, dagger: {} }, grown: false, special: true, others: 0,
    target: { key: "goblin|0", L: 0, ovr: {} }, floor: "floor04", bosses: true, minChance: 0.1, slot: "armor", ringSlot: "ring1",
    avail: false, pair: "same", gearTab: "slots" };
  let S;
  try { S = Object.assign({}, DEF_STATE, JSON.parse(localStorage.getItem(LS) || "{}")); } catch (e) { S = Object.assign({}, DEF_STATE); }
  for (const k of KEYS) S.eq[k] = S.eq[k] || {};
  S.target = Object.assign({}, DEF_STATE.target, S.target || {});
  S.target.ovr = S.target.ovr || {};
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { /* без сохранения */ } };

  // ---------- справочники ----------
  const optCache = {};
  function itemsOfType(klass, type) {
    const key = klass + "|" + type;
    if (optCache[key]) return optCache[key];
    const out = [];
    for (const id of Object.keys(items)) {
      const st = C.itemStats(id, klass);
      if (st && C.itemType(st) === type) out.push(id);
    }
    out.sort((a, b) => nameOf(a, klass).localeCompare(nameOf(b, klass)) || a.localeCompare(b));
    return (optCache[key] = out);
  }
  function nameOf(id, klass) { const st = C.itemStats(id, klass) || items[id] || {}; return st.dispName || (items[id] || {}).dispName || id; }
  // ссылка и иконка с учётом поклассовых данных (у таких предметов нет общих dispName/iconName)
  function anyStats(id, klass) { const it = items[id]; if (!it) return {}; if (!it.classes) return it; return it.classes[klass] || Object.values(it.classes)[0] || {}; }
  function iconOf(id, klass) { const st = anyStats(id, klass); return st.iconName ? img("i_" + st.iconName, "ico") : ""; }
  function linkOf(id, klass, withIcon) {
    const st = anyStats(id, klass), it = items[id];
    if (!it) return esc(id);
    return `<a href="#/item/${encodeURIComponent(id)}" class="r-${esc(st.colorOverride || it.colorOverride || "")}">${withIcon && st.iconName ? img("i_" + st.iconName, "ico s") + " " : ""}${esc(nameOf(id, klass))}</a>`;
  }
  const effName = n => esc((((addons[n] || {}).effects || [{}])[0] || {}).text_ru || n);
  function shortStats(st) {
    const p = [];
    if (st.damageHigh) p.push(`DMG ${st.damageLow || 0}–${st.damageHigh}`);
    const ab = { strength: "STR", defense: "DEF", dexterity: "DEX", vitality: "VIT", attackTime: "ATK T", specialDamageAmp: "SA×", missile: "MSL" };
    for (const [k, l] of Object.entries(ab)) if (st[k]) p.push(`${l} ${st[k] > 0 ? "+" : ""}${fmt(st[k])}`);
    if (st.special) { const s = TG.roundEven(st.special * TG.SAMPLING); p.push(`спецатака ${s > 0 ? "+" : ""}${s} с`); }
    if (st.leech) p.push(`LCH ${fmt(st.leech * 100, 1)}%`);
    if (st.reflect) p.push(`RFL ${fmt(st.reflect * 100, 1)}%`);
    if (Object.keys(st).some(k => /_(killOn|expOn)$/.test(k))) p.push("растёт");
    if (st.addonName_equip) p.push("эффект");
    return p.join(", ");
  }
  const growKeys = st => Object.keys(st).filter(k => /_(killOn|expOn)$/.test(k));
  function growText(st) {
    return growKeys(st).map(k => {
      const m = k.match(/^(.*)_(killOn|expOn)$/);
      const max = st[k + (m[2] === "killOn" ? "_killMax" : "_expMax")];
      return `${STAT[m[1]] ? STAT[m[1]][1] || m[1] : m[1]} ${signed(st[k])} за ${Math.abs(st[k] * max).toLocaleString("ru")} ${m[2] === "killOn" ? "убийств" : "опыта"}`;
    }).join("; ");
  }

  const enemyOptions = (() => {
    const out = [];
    for (const [slug, e] of Object.entries(enemies)) e.variants.forEach((v, i) => {
      const fl = (v.floors || []).slice(0, 4).map(f => floors[f] ? floorTitle(f) : f).join(", ") + ((v.floors || []).length > 4 ? "…" : "");
      out.push({ key: slug + "|" + i, label: `${e.name}${e.variants.length > 1 ? ` (вар. ${i + 1})` : ""}${e.boss ? " — босс" : ""}${fl ? " · " + fl : ""}` });
    });
    out.sort((a, b) => a.label.localeCompare(b.label));
    return out;
  })();
  function targetEnemy() {
    const [slug, vi] = S.target.key.split("|");
    const ovr = {};
    for (const k of ["DEF", "DEX", "VIT"]) { const v = S.target.ovr[k]; if (v !== undefined && v !== "" && !isNaN(+v)) ovr[k] = +v; }
    return C.enemyStats(slug, +vi || 0, +S.target.L || 0, ovr) || C.enemyStats("green_slime", 0, 0);
  }
  function variantForFloor(slug, sc) {
    const e = enemies[slug];
    const i = e.variants.findIndex(v => (v.floors || []).includes(sc));
    return i < 0 ? 0 : i;
  }
  function floorEnemies(sc) {
    const f = floors[sc];
    if (!f) return [];
    return f.enemies.filter(s => enemies[s] && (S.bosses || !enemies[s].boss)).map(s => C.enemyStats(s, variantForFloor(s, sc), +S.target.L || 0));
  }
  const floorOptions = D.sceneOrder.filter(sc => floors[sc] && floors[sc].enemies.length);

  // ---------- экипировка ----------
  function eqIds(klass, eq, overrideSlot, overrideId) {
    const ids = [];
    for (const s of C.slotsFor(klass)) {
      const id = s.key === overrideSlot ? overrideId : eq[s.key];
      if (id) ids.push(id);
    }
    return ids;
  }
  const curPlayer = (overSlot, overId) => C.buildPlayer(S.cls, eqIds(S.cls, S.eq[S.cls], overSlot, overId), S.grown);
  const fopts = () => ({ others: +S.others || 0, special: S.special });

  // ---------- общий блок: класс + экипировка + цель ----------
  const sel = (id, opts, cur, attrs = "") => `<select id="${id}" ${attrs}>${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  function buildPanel(withTarget) {
    const klass = S.cls, eq = S.eq[klass];
    let h = `<div class="tg-panel"><div class="tg-row">
      <label>Класс ${sel("tg_cls", KEYS.map(k => [k, CLASS_RU[k]]), klass)}</label>
      <label title="Рост от убийств/опыта (_killOn/_expOn)">Растущие предметы ${sel("tg_grown", [["0", "на старте"], ["1", "полностью прокачаны"]], S.grown ? "1" : "0")}</label>
      <label><input type="checkbox" id="tg_special" ${S.special ? "checked" : ""}> спецатака по готовности</label>
      <label title="Для снарядов, молний, сплэша и спецатаки по области">Ещё врагов рядом <input type="number" id="tg_others" min="0" max="10" value="${+S.others || 0}" class="tg-num"></label>
    </div><div class="tg-slots">`;
    const slots = C.slotsFor(klass);
    for (const s of slots.filter(s => !s.puppet)) h += slotSelect(klass, s, eq[s.key]);
    h += `</div><details class="tg-pup"${slots.some(s => s.puppet && eq[s.key]) ? " open" : ""}><summary>Куклы (${slots.filter(s => s.puppet && eq[s.key]).length}/8)</summary><div class="tg-slots">`;
    for (const s of slots.filter(s => s.puppet)) h += slotSelect(klass, s, eq[s.key]);
    h += `</div></details>`;
    if (withTarget) {
      const E = targetEnemy();
      const [slug, vi] = S.target.key.split("|");
      const raw = C.enemyStats(slug, +vi || 0, +S.target.L || 0) || E;
      h += `<div class="tg-row tg-target">
        <label>Цель ${sel("tg_target", enemyOptions.map(o => [o.key, o.label]), S.target.key, 'class="tg-wide"')}</label>
        <label title="Уровень усиления монстра (мульти-этаж, спавнеры)">Усиление L <input type="number" id="tg_L" min="0" max="999" value="${+S.target.L || 0}" class="tg-num"></label>
        <label>DEF <input type="number" id="tg_oDEF" class="tg-num" placeholder="${fmt(raw.DEF)}" value="${esc(S.target.ovr.DEF ?? "")}"></label>
        <label>DEX <input type="number" id="tg_oDEX" class="tg-num" placeholder="${fmt(raw.DEX)}" value="${esc(S.target.ovr.DEX ?? "")}"></label>
        <label>HP <input type="number" id="tg_oVIT" class="tg-num" placeholder="${fmt(raw.VIT)}" value="${esc(S.target.ovr.VIT ?? "")}"></label>
        <span class="muted small">${enemyLink(slug)} · STR ${fmt(E.STR)}, DMG ${fmt(E.DLo)}–${fmt(E.DHi)}, удар раз в ${fmt(E.AT, 2)} с${E.abilities.length ? ` · <span title="особые атаки не учитываются">${E.abilities.map(a => esc(ABIL_RU[a] || a)).join(", ")}</span>` : ""}</span>
      </div>`;
    }
    h += `<div class="tg-row"><button id="tg_clear">Снять всё с класса</button> <span class="muted small">Экипировка сохраняется в этом браузере отдельно для каждого класса.</span></div></div>`;
    return h;
  }
  function slotSelect(klass, s, cur) {
    const ids = itemsOfType(klass, s.type);
    const opts = [["", "— пусто —"]].concat(ids.map(id => [id, `${nameOf(id, klass)} · ${shortStats(C.itemStats(id, klass))} [${id}]`]));
    return `<label class="tg-slot"><span>${esc(s.title)}</span>${sel("tg_slot_" + s.key, opts, cur || "", `data-slot="${s.key}"`)}${cur ? ` <a href="#/item/${encodeURIComponent(cur)}" title="страница предмета">↗</a>` : ""}</label>`;
  }
  function bindPanel(root) {
    const on = (id, ev, fn) => { const el = root.querySelector("#" + id); if (el) el.addEventListener(ev, fn); };
    on("tg_cls", "change", e => { S.cls = e.target.value; save(); rerender(); });
    on("tg_grown", "change", e => { S.grown = e.target.value === "1"; save(); rerender(); });
    on("tg_special", "change", e => { S.special = e.target.checked; save(); rerender(); });
    on("tg_others", "change", e => { S.others = Math.max(0, Math.min(10, +e.target.value || 0)); save(); rerender(); });
    on("tg_target", "change", e => { S.target.key = e.target.value; S.target.ovr = {}; save(); rerender(); });
    on("tg_L", "change", e => { S.target.L = Math.max(0, +e.target.value || 0); save(); rerender(); });
    for (const k of ["DEF", "DEX", "VIT"]) on("tg_o" + k, "change", e => { S.target.ovr[k] = e.target.value; save(); rerender(); });
    on("tg_clear", "click", () => { S.eq[S.cls] = {}; save(); rerender(); });
    root.querySelectorAll("select[data-slot]").forEach(el => el.addEventListener("change", () => {
      S.eq[S.cls][el.dataset.slot] = el.value || undefined; save(); rerender();
    }));
    root.addEventListener("click", e => {
      const b = e.target.closest("[data-equip]");
      if (!b) return;
      S.eq[S.cls][b.dataset.slot || "weapon1"] = b.dataset.equip; save(); rerender(); window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  // ---------- вывод чисел ----------
  const f2 = v => (v === Infinity ? "∞" : fmt(v, 2));
  const f1 = v => (v === Infinity ? "∞" : fmt(v, 1));
  const sec = v => (v === Infinity ? "∞" : v >= 100 ? fmt(v, 0) + " с" : fmt(v, 1) + " с");
  const dPct = (a, b) => { if (a === b) return 0; if (!isFinite(a) || !isFinite(b) || b === 0) return a > b ? Infinity : -Infinity; return (a - b) / Math.abs(b) * 100; };
  const dHtml = (v, invert) => {
    if (v === 0 || isNaN(v)) return `<span class="muted">0</span>`;
    const good = invert ? v < 0 : v > 0;
    const t = !isFinite(v) ? (v > 0 ? "+∞" : "−∞") : (v > 0 ? "+" : "") + fmt(v, Math.abs(v) < 10 ? 1 : 0) + "%";
    return `<span class="${good ? "pos" : "neg"}">${t}</span>`;
  };

  // ---------- разбор боя текущей экипировки ----------
  function playerSummary(P) {
    return `<dl class="kv">
      <dt>Сила (STR)</dt><dd>${fmt(P.STR)} <span class="muted small">бросок ${fmt(P.STR / 2)}–${fmt(P.STR)}</span></dd>
      <dt>Урон оружия (DMG)</dt><dd>${fmt(P.DLo)}–${fmt(P.DHi)}${P.cls === "dagger" ? ' <span class="muted small">(сумма обоих кинжалов)</span>' : ""}</dd>
      <dt>Защита / ловкость</dt><dd>DEF ${fmt(P.DEF)} · DEX ${fmt(P.DEX)}</dd>
      <dt>HP (VIT)</dt><dd>${fmt(P.VIT)}</dd>
      <dt>Вампиризм / отражение</dt><dd>${fmt(P.LCH * 100, 1)}% · ${fmt(P.RFL * 100, 1)}%</dd>
      <dt>Время атаки</dt><dd>${fmt(P.ATf)} кадр. → взмах <b>${fmt(P.T, 3)} с</b>${P.cls === "dagger" ? " <span class='muted small'>(2 удара за взмах 2T)</span>" : ""}</dd>
      <dt>Спецатака</dt><dd>перезарядка ${fmt(P.SPs)} с · урон ×${fmt(P.SPamp, 2)}${TG.AREA_SPECIAL[P.cls] ? " · по области" : " · одна цель"}</dd>
      <dt>Снаряды (MSL)</dt><dd>${fmt(P.MSL)}</dd>
    </dl>`;
  }
  function fightBreakdown(P, E, f) {
    const procs = f.procRows.filter(r => !r.ignored);
    const ign = f.procRows.filter(r => r.ignored);
    let h = `<table class="tg-break"><tr><th class="nosort">Источник</th><th class="nosort">Как считается</th><th class="n nosort">Урон/с по цели</th><th class="n nosort">по соседям</th></tr>`;
    h += `<tr><td>Обычные удары</td><td class="small">${fmt(f.hitsPerSec, 2)} уд/с × ${fmt(f.En, 2)} (среднее max(1, бросок − ${fmt(f.R)}))</td><td class="n">${f2(f.parts.normal)}</td><td class="n muted">—</td></tr>`;
    if (S.special) h += `<tr><td>Спецатака</td><td class="small">раз в ${fmt(f.spCD, 1)} с${f.chargeRate ? ` (с зарядом от аддонов: +${fmt(f.chargeRate, 2)} с/с)` : ""} × ${fmt(f.Es, 2)} (среднее max(1, бросок × ${fmt(P.SPamp, 2)} − ${fmt(f.R)}))</td><td class="n">${f2(f.parts.special)}</td><td class="n">${f.others.special ? f2(f.others.special) : "—"}</td></tr>`;
    for (const r of procs) {
      const what = r.kind === "more" ? `ещё ${r.params.addAttackCount || 1} обычный удар` : r.kind === "charge" ? `+${fmt(r.params.charge)} с заряда спецатаки` :
        `${r.kind === "missile" ? "снаряд" : "удар"} ×${fmt(r.params.damageAmp, 2)} = ${fmt(r.Eh, 2)}; по цели ${fmt(r.mainShare, 2)}, по соседям ${fmt(r.otherHits, 2)}${r.params.isExceptPlayerTarget ? " (текущую цель пропускает)" : ""}`;
      h += `<tr><td>${linkOf(r.from, P.cls, true)}<div class="muted small">${esc(r.text || r.name)}</div></td><td class="small">шанс ${fmt(r.p * 100)}% (${{ Normal: "обычные", Special: "спецатака", Both: "все" }[r.attackType] || r.attackType}) → ${fmt(r.rate, 2)} раз/с; ${what}</td><td class="n">${r.kind === "charge" ? "—" : f2(r.main)}</td><td class="n">${r.others ? f2(r.others) : "—"}</td></tr>`;
    }
    if (f.reflectOut) h += `<tr><td>Отражение (RFL)</td><td class="small">${fmt(P.RFL * 100, 1)}% от удара монстра ${fmt(f.enemyHit, 2)} − max(0, DEF монстра − DEX)</td><td class="n">${f2(f.reflectOut)}</td><td class="n muted">—</td></tr>`;
    h += `<tr class="tg-total"><td><b>Итого</b></td><td class="small">${f.enemyHeal ? `монстр лечится вампиризмом ${f2(f.enemyHeal)} HP/с` : ""}</td><td class="n"><b>${f2(f.mainDps)}</b></td><td class="n">${f.othersDps ? f2(f.othersDps) : "—"}</td></tr></table>`;
    if (ign.length) h += `<p class="small muted">Не учитываются в DPS: ${ign.map(r => `${linkOf(r.from, P.cls, true)} — ${esc(r.text || r.name)}`).join("; ")}.</p>`;
    h += `<div class="cols"><div><dl class="kv">
        <dt>Цель</dt><dd>${esc(E.name)}: HP ${fmt(E.VIT)}, DEF ${fmt(E.DEF)}, DEX ${fmt(E.DEX)}${E.L ? `, L = ${E.L}` : ""}</dd>
        <dt>Снижение урона</dt><dd>max(0, ${fmt(E.DEF)} − ${fmt(P.DEX)}) = <b>${fmt(f.R)}</b></dd>
        <dt>Время убийства</dt><dd><b>${sec(f.ttk)}</b> <span class="muted small">(HP ÷ DPS)</span></dd>
        <dt>Вампиризм</dt><dd>${f2(f.leechHeal)} HP/с</dd></dl></div>
      <div><dl class="kv">
        <dt>Удар монстра</dt><dd>${fmt(f.enemyHit, 2)} <span class="muted small">(среднее max(1, бросок − max(0, ${fmt(P.DEF)} − ${fmt(E.DEX)})))</span> раз в ${fmt(E.AT, 2)} с</dd>
        <dt>Входящий урон</dt><dd>${f2(f.enemyDps)} /с${f.reflectIn ? ` + отражение монстра ${f2(f.reflectIn)}` : ""} − вампиризм ${f2(f.leechHeal)} = <b>${f2(Math.max(0, f.incoming))}</b> /с</dd>
        <dt>Продержитесь</dt><dd><b>${sec(f.ttd)}</b></dd>
        <dt>HP на убийство</dt><dd>${f.hpLossPerKill === Infinity ? "∞" : fmt(f.hpLossPerKill * 100, 1) + "% запаса HP"}</dd></dl></div></div>`;
    return h;
  }

  const FORMULAS = `<details class="tg-how"><summary><b>Как считается</b> — формулы из кода игры и допущения</summary>
<div class="formula">Интервал взмаха (PlayerController.mathAttackSwingTime):
  t = attackTime класса + Σ attackTime предметов        — в кадрах при 30 кадрах/с
  если t &lt; 8:  t = t + (8 − t)² / 20                  — мягкий предел: ниже 8 ускорение затухает
  T = max(2, t) / 30  секунд
  Мечник 18 → 0,6 с;  Секироносец 25 → 0,83 с;  Кинжальщик 10 → 0,33 с
Удары в секунду = 1 / T  (кинжальщик бьёт 2 раза за взмах, но взмах ждёт 2T)

Урон удара (Judgement.mathDamage):
  бросок = Random(STR/2, STR) + Random(DMG мин., DMG макс.)
  итог   = max(1, бросок − max(0, DEF цели − DEX))
  В таблицах — среднее значение «итога» с учётом того, что он не бывает меньше 1.
  У кинжальщика DMG обоих кинжалов складывается в один параметр — каждый удар бросает сумму.

Спецатака:
  перезарядка = round(720 × 0,0416) + Σ round(special предмета × 0,0416)  секунд  (у всех классов 30 с)
  урон = max(1, бросок × specialDamageAmp − снижение);  меч и кинжал бьют по области, топор — одну цель
  «+N к заряду спецатаки» (chargeSpecial) = +N секунд заряда за срабатывание

Особые эффекты (аддоны), каждый срабатывает с шансом procPercent на удар:
  Доп. атака (MoreAttack)                — ещё N обычных ударов (с вампиризмом, без новых срабатываний)
  Молния/огонь/сплэш (DirectLongRange)   — max(1, бросок − снижение) × damageAmp, до targetCountMax целей
  Снаряды (MissileLauncher)              — то же × damageAmp, но только по ДРУГИМ врагам (текущую цель пропускают);
                                           целей ≤ targetCountMax + (MSL − 1)
Вампиризм = LCH × урон обычных, спец- и доп. ударов (молнии и снаряды не лечат)
Отражение = RFL × урон по вам − max(0, DEF атакующего − DEX отражающего)

Монстр: удар раз в max(5, attackTime × (100 − rate·L)/100) / 30 с;  статы × (100 + rate·L)/100
Время убийства = HP цели ÷ DPS по цели;  продержитесь = ваш HP ÷ (входящий урон − вампиризм)</div>
<div class="note"><b>Допущения</b> (в коде не проверены или упрощены):
<ul>
<li>Спецатака нажимается сразу по готовности и не отнимает время у обычных ударов. Нижний предел её перезарядки (specialAttackTimeUnderLimit) в данных не найден — принят равным T.</li>
<li>Не учитываются подход к цели, перемещение и «оверкилл» (урон сверх остатка HP).</li>
<li>Монстр бьёт только обычной атакой; его особые атаки (снаряды, рывки, мины) и спецатака не учитываются.</li>
<li>Не учитываются эффекты-«заряды» (_charge_*), лечение и заряд за убийство, поглощение входящего урона.</li>
<li>Соседние враги считаются такими же, как цель, и все стоят в радиусе эффекта.</li>
</ul></div></details>`;

  // ---------- #/dps ----------
  routes.dps = (q) => {
    const p = new URLSearchParams(q || "");
    if (p.get("c") && KEYS.includes(p.get("c"))) S.cls = p.get("c");
    if (p.get("w") && items[p.get("w")]) {
      const id = p.get("w");
      if (!C.itemStats(id, S.cls) || C.itemType(C.itemStats(id, S.cls)) !== TG.WEAPON[S.cls]) {
        const k = KEYS.find(k => { const st = C.itemStats(id, k); return st && C.itemType(st) === TG.WEAPON[k]; });
        if (k) S.cls = k;
      }
      S.eq[S.cls].weapon1 = id; save();
      history.replaceState(null, "", "#/dps");
    }
    const P = curPlayer(), E = targetEnemy(), f = C.fight(P, E, fopts());
    let h = `<h1>Сравнение DPS оружия</h1><p class="sub">Урон в секунду по выбранному монстру с учётом силы, урона оружия, интервала атаки, спецатаки, снарядов, вампиризма и особых эффектов. Формулы восстановлены по коду игры — см. «Как считается» внизу.</p>`;
    h += buildPanel(true);
    h += `<h2>Текущая экипировка: ${esc(CLASS_RU[S.cls])}</h2><div class="cols"><div>${playerSummary(P)}</div><div>${f.mainDps ? `<div class="tg-big">${f2(f.mainDps)} <span>урона/с по цели</span></div><div class="tg-big">${sec(f.ttk)} <span>на убийство · продержитесь ${sec(f.ttd)}</span></div>` : ""}</div></div>`;
    h += fightBreakdown(P, E, f);
    h += weaponTable(P, E);
    h += FORMULAS.replace('<details class="tg-how">', '<details class="tg-how" open>');
    return `<div id="tg_root">${h}</div>`;
  };

  function weaponTable(P0, E) {
    const klass = S.cls, type = TG.WEAPON[klass], eq = S.eq[klass];
    const ids = itemsOfType(klass, type);
    const rows = ids.map(id => {
      const ov = { ...eq, weapon1: id };
      if (klass === "dagger") ov.weapon2 = S.pair === "same" ? id : S.pair === "none" ? undefined : eq.weapon2;
      const P = C.buildPlayer(klass, eqIds(klass, ov), S.grown);
      const f = C.fight(P, E, fopts());
      const st = C.itemStats(id, klass);
      return { id, st, P, f, addon: f.parts.more + f.parts.direct + f.parts.missile };
    });
    let h = `<h2>Все ${esc({ Sword: "мечи", Axe: "топоры", Dagger: "кинжалы" }[type])} для класса «${esc(CLASS_RU[klass])}» (${rows.length})</h2>
      <p class="small muted">Остальная экипировка — как выше; цель — ${esc(E.name)} (DEF ${fmt(E.DEF)}, HP ${fmt(E.VIT)}). Растущие предметы — ${S.grown ? "полностью прокачаны" : "на старте"}. Нажмите заголовок столбца для сортировки.</p>`;
    if (klass === "dagger") h += `<div class="filters"><label>Второй кинжал ${sel("tg_pair", [["same", "такой же"], ["eq", "из экипировки"], ["none", "без второго"]], S.pair)}</label></div>`;
    h += table([
      { t: "", nosort: true, h: r => iconOf(r.id, klass) },
      { t: "Оружие", v: r => nameOf(r.id, klass), h: r => `${linkOf(r.id, klass)}${r.id === eq.weapon1 ? ' <span class="tag">надето</span>' : ""}<div class="muted small">${esc(r.id)}${growKeys(r.st).length ? ` · растёт: ${esc(growText(r.st))}` : ""}</div>${r.st.addonName_equip ? `<div class="small"><a href="#/effect/${encodeURIComponent(r.st.addonName_equip)}">${effName(r.st.addonName_equip)}</a></div>` : ""}` },
      { t: "DMG", n: 1, v: r => ((r.st.damageLow || 0) + (r.st.damageHigh || 0)) / 2, h: r => r.st.damageHigh ? `${r.st.damageLow || 0}–${r.st.damageHigh}` : "" },
      { t: "STR", n: 1, v: r => r.st.strength || 0, h: r => r.st.strength ? signed(r.st.strength) : "" },
      { t: "Взмах, с", n: 1, v: r => r.P.T, h: r => `${fmt(r.P.T, 3)}<div class="muted small">${fmt(r.P.ATf)} к.</div>` },
      { t: "Удар", n: 1, v: r => r.f.En, h: r => fmt(r.f.En, 2) },
      { t: "Обычн./с", n: 1, v: r => r.f.parts.normal, h: r => f2(r.f.parts.normal) },
      { t: "Спец./с", n: 1, v: r => r.f.parts.special, h: r => `${f2(r.f.parts.special)}<div class="muted small">×${fmt(r.P.SPamp, 2)}, ${fmt(r.f.spCD, 0)} с</div>` },
      { t: "Эффекты/с", n: 1, v: r => r.addon, h: r => r.addon ? f2(r.addon) : (r.st.addonName_equip ? '<span class="muted" title="эффект не добавляет урон по текущей цели">0</span>' : "") },
      { t: "DPS", n: 1, v: r => r.f.mainDps, h: r => `<b>${f2(r.f.mainDps)}</b>` },
      { t: "Соседям/с", n: 1, v: r => r.f.othersDps, h: r => r.f.othersDps ? f2(r.f.othersDps) : "" },
      { t: "Убийство", n: 1, v: r => r.f.ttk, h: r => sec(r.f.ttk) },
      { t: "Вампир. HP/с", n: 1, v: r => r.f.leechHeal, h: r => r.f.leechHeal ? f2(r.f.leechHeal) : "" },
      { t: "", nosort: true, h: r => r.id === eq.weapon1 ? "" : `<button data-equip="${esc(r.id)}" data-slot="weapon1">Надеть</button>` },
    ], rows, { sort: 9, dir: -1, limit: 120 });
    return h;
  }

  // ---------- доступность предметов к этажу ----------
  const availCache = {};
  function availability(sc) {
    if (availCache[sc]) return availCache[sc];
    const maxIdx = sceneIdx[sc];
    const best = {};
    const put = (id, p, src) => { if (!items[id] || p <= 0) return; const b = best[id]; if (!b || p > b.p) best[id] = { p, src }; };
    const fromDropper = (lists, src) => {
      for (const l of dropperShares(lists || [])) {
        const d = drops[l.list];
        if (!d) continue;
        for (const [id, c] of d.entries) put(id, l.share * c / d.total, src);
      }
    };
    for (const s of D.sceneOrder) {
      if (sceneIdx[s] > maxIdx || !floors[s]) continue;
      const f = floors[s], ft = floorTitle(s);
      for (const ch of f.chests) if (ch.item) put(ch.item, 1, `сундук: ${ft}`);
      for (const rc of f.randomChests) fromDropper(rc, `случайный сундук: ${ft}`);
      if (f.commonDrops) fromDropper(f.commonDrops, `общий дроп: ${ft}`);
      for (const slug of f.enemies) {
        const e = enemies[slug];
        if (!e) continue;
        const v = e.variants[variantForFloor(slug, s)];
        fromDropper(v.drops, `${e.name} (${ft})`);
        if (v.fixedDrop) put(v.fixedDrop, 1, `${e.name}: гарантированно`);
        if (v.bossDrop) put(v.bossDrop, 1, `${e.name}: награда босса`);
      }
      for (const sp of f.shops) {
        const c = shopCandidates(sp);
        const p = c.ids.length ? Math.min(1, (sp.randomItemCount || c.ids.length) / c.ids.length) : 0;
        for (const id of c.ids) put(id, p, `торговец: ${ft}`);
      }
      if (f.mfl) {
        for (const d of f.mfl.drops || []) fromDropper(d.lists, `мульти-этаж: ${ft}`);
        for (const d of f.mfl.bossDrops || []) fromDropper(d.lists, `босс мульти-этажа: ${ft}`);
      }
    }
    return (availCache[sc] = best);
  }

  // ---------- #/gear ----------
  const GEAR_SLOTS = klass => C.slotsFor(klass).filter(s => !s.puppet || s.key === "puppet1").filter(s => s.key !== "ring2" && s.key !== "weapon2");
  function slotLabel(s) { return s.key === "ring1" ? "Кольца" : s.puppet ? "Куклы" : s.title; }
  function compareSlot(klass, s) {
    if (s.type === "Ring") return S.ringSlot === "ring2" ? "ring2" : "ring1";
    if (s.puppet) { for (let i = 1; i <= 8; i++) if (!S.eq[klass]["puppet" + i]) return "puppet" + i; return "puppet8"; }
    return s.key;
  }

  routes.gear = (q) => {
    const p = new URLSearchParams(q || "");
    let focus = p.get("item");
    if (p.get("c") && KEYS.includes(p.get("c"))) S.cls = p.get("c");
    if (focus && items[focus]) {
      let st = C.itemStats(focus, S.cls);
      if (!st) { const k = KEYS.find(k => C.itemStats(focus, k)); if (k) { S.cls = k; st = C.itemStats(focus, k); } }
      const sl = st && C.slotsFor(S.cls).find(s => s.type === C.itemType(st));
      if (sl) { S.slot = GEAR_SLOTS(S.cls).find(g => g.type === sl.type).key; S.gearTab = "slots"; }
      save();
    }
    if (p.get("floor") && floorOptions.includes(p.get("floor"))) { S.floor = p.get("floor"); save(); }
    const klass = S.cls;
    if (!floorOptions.includes(S.floor)) S.floor = floorOptions.includes("floor04") ? "floor04" : floorOptions[0];
    const set = floorEnemies(S.floor);
    const P = curPlayer();
    const base = C.fightMany(P, set, fopts());
    let h = `<h1>Эффективность предметов</h1><p class="sub">Насколько предмет усиливает персонажа против монстров выбранного этажа: прирост урона в секунду, сколько HP теряется на одно убийство и сколько монстров можно убить на полном запасе HP. Учитываются поклассовые значения предметов.</p>`;
    h += buildPanel(false);
    h += `<div class="tg-panel"><div class="tg-row">
      <label>Этаж ${sel("tg_floor", floorOptions.map(sc => [sc, `${floorTitle(sc)} (${sc})`]), S.floor, 'class="tg-wide"')}</label>
      <label><input type="checkbox" id="tg_bosses" ${S.bosses ? "checked" : ""}> учитывать боссов</label>
      <label title="Уровень усиления монстров">Усиление L <input type="number" id="tg_L2" min="0" max="999" value="${+S.target.L || 0}" class="tg-num"></label>
      <span class="muted small">Монстры: ${set.map(E => enemyLink(E.slug, false)).join(", ") || "нет"}</span></div></div>`;
    h += `<div class="tg-sum"><div class="tg-big">${f2(base.dps)} <span>DPS в среднем</span></div><div class="tg-big">${sec(base.ttk)} <span>на убийство</span></div>
      <div class="tg-big">${base.loss === Infinity ? "∞" : fmt(base.loss * 100, 1) + "%"} <span>HP на убийство</span></div><div class="tg-big">${base.killsPerHp === Infinity ? "∞" : fmt(base.killsPerHp, 1)} <span>убийств на запас HP</span></div></div>`;
    if (base.inf) h += `<p class="note">${base.inf} из ${base.n} монстров неуязвимы для текущей экипировки (урон по ним 0) — они не учтены в средних.</p>`;
    h += defenseBlock(P, set);
    h += `<div class="tg-tabs"><a href="javascript:void 0" data-tab="slots" class="${S.gearTab !== "floor" ? "on" : ""}">Сравнение по слотам</a><a href="javascript:void 0" data-tab="floor" class="${S.gearTab === "floor" ? "on" : ""}">Лучшее для этажа</a></div>`;
    h += S.gearTab === "floor" ? bestForFloor(P, set, base) : slotCompare(P, set, base, focus);
    h += FORMULAS.replace("<b>Как считается</b>", "<b>Как считается</b> (общая часть с разделом DPS)") +
      `<div class="note small">«HP на убийство» = время убийства ÷ время, за которое монстр убил бы вас (с учётом вампиризма). «Убийств на запас HP» = 1 ÷ «HP на убийство», среднее по монстрам этажа. «Польза на 1000 золота» = прирост «убийств на запас HP» в процентах ÷ цена × 1000. Цена покупки = price × mult (UIShopPanelController.getItemPrice).</div>`;
    return `<div id="tg_root">${h}</div>`;
  };

  function defenseBlock(P, set) {
    if (!set.length) return "";
    const rows = set.map(E => {
      const f = C.fight(P, E, fopts());
      const Rp = Math.max(0, P.DEF - E.DEX);
      // производная входящего урона по DEF: численно
      const P2 = { ...P, DEF: P.DEF + 1 };
      const f2_ = C.fight(P2, E, fopts());
      return { E, f, Rp, gain: f.enemyDps - f2_.enemyDps };
    });
    let h = `<h2>Ценность защиты (DEF) против этого этажа</h2><p class="small muted">DEF начинает снижать урон монстра, только когда превышает его ловкость (DEX): снижение = max(0, DEF − DEX врага). Ниже — сколько урона в секунду снимает каждая следующая единица DEF при текущей экипировке (DEF ${fmt(P.DEF)}).</p>`;
    h += table([
      { t: "Монстр", v: r => r.E.name, h: r => enemyLink(r.E.slug) },
      { t: "DEX врага", n: 1, v: r => r.E.DEX },
      { t: "Ваш DEF − DEX", n: 1, v: r => P.DEF - r.E.DEX, h: r => `<span class="${P.DEF - r.E.DEX > 0 ? "pos" : "neg"}">${fmt(P.DEF - r.E.DEX)}</span>` },
      { t: "Удар по вам", n: 1, v: r => r.f.enemyHit, h: r => `${fmt(r.f.enemyHit, 2)} <span class="muted small">/${fmt(r.E.AT, 2)} с</span>` },
      { t: "Урон/с по вам", n: 1, v: r => r.f.enemyDps, h: r => f2(r.f.enemyDps) },
      { t: "+1 DEF снимает", n: 1, v: r => r.gain, h: r => r.gain > 1e-6 ? `${fmt(r.gain, 3)} /с` : `<span class="muted">0${P.DEF < r.E.DEX ? ` (нужно DEF > ${fmt(r.E.DEX)})` : " (урон уже 1)"}</span>` },
      { t: "Продержитесь", n: 1, v: r => r.f.ttd, h: r => sec(r.f.ttd) },
    ], rows, { sort: 5, dir: -1 });
    return h;
  }

  function evalCandidates(klass, s, set, base, onlyAvail) {
    const slot = compareSlot(klass, s);
    const av = availability(S.floor);
    const cur = S.eq[klass][slot];
    const ids = itemsOfType(klass, s.type).filter(id => !onlyAvail || (av[id] && av[id].p * 100 >= S.minChance));
    const baseP = curPlayer();
    return ids.map(id => {
      const Pn = curPlayer(slot, id);
      const m = C.fightMany(Pn, set, fopts());
      const dKills = dPct(m.killsPerHp, base.killsPerHp);
      const price = C.buyPrice(id);
      return { id, st: C.itemStats(id, klass), m, cur: id === cur, slot,
        dDps: dPct(m.dps, base.dps), dTtk: dPct(m.ttk, base.ttk), dLoss: (m.loss - base.loss) * 100, dKills,
        price, value: price && isFinite(dKills) ? dKills / price * 1000 : (isFinite(dKills) ? null : dKills), av: av[id], dVit: Pn.VIT - baseP.VIT };
    });
  }
  function candCols(klass, withAvail) {
    const cols = [
      { t: "", nosort: true, h: r => iconOf(r.id, klass) },
      { t: "Предмет", v: r => nameOf(r.id, klass), h: r => `${linkOf(r.id, klass)}${r.cur ? ' <span class="tag">надето</span>' : ""}<div class="muted small">${esc(shortStats(r.st))}</div>` },
      { t: "DPS", n: 1, v: r => r.dDps, h: r => dHtml(r.dDps) },
      { t: "Убийство", n: 1, v: r => -r.dTtk, h: r => dHtml(r.dTtk, true) },
      { t: "HP на убийство", n: 1, v: r => -r.dLoss, h: r => isFinite(r.dLoss) ? (Math.abs(r.dLoss) < 0.05 ? '<span class="muted">0</span>' : `<span class="${r.dLoss < 0 ? "pos" : "neg"}">${r.dLoss > 0 ? "+" : ""}${fmt(r.dLoss, 1)} п.п.</span>`) : "" },
      { t: "Убийств на HP", n: 1, v: r => r.dKills, h: r => `${dHtml(r.dKills)}<div class="muted small">${r.m.killsPerHp === Infinity ? "∞" : fmt(r.m.killsPerHp, 1)}</div>` },
      { t: "Цена", n: 1, v: r => r.price, h: r => r.price ? fmt(r.price) : "" },
      { t: "Польза / 1000 з.", n: 1, v: r => r.value, h: r => r.value === null || r.value === undefined ? "" : !isFinite(r.value) ? dHtml(r.value) : `<span class="${r.value > 0 ? "pos" : r.value < 0 ? "neg" : "muted"}">${fmt(r.value, 2)}</span>` },
    ];
    if (withAvail) cols.push({ t: "Шанс / источник", n: 1, v: r => r.av ? r.av.p : 0, h: r => r.av ? `${r.av.p >= 1 ? "100%" : pct(r.av.p)}<div class="muted small">${esc(r.av.src)}</div>` : '<span class="muted">—</span>' });
    cols.push({ t: "", nosort: true, h: r => r.cur ? "" : `<button data-equip="${esc(r.id)}" data-slot="${r.slot}">Надеть</button>` });
    return cols;
  }

  function slotCompare(P, set, base, focus) {
    const klass = S.cls, gs = GEAR_SLOTS(klass);
    if (!gs.find(g => g.key === S.slot)) S.slot = "armor";
    const s = gs.find(g => g.key === S.slot);
    let h = `<div class="filters">${gs.map(g => `<button class="tg-slotbtn ${g.key === S.slot ? "on" : ""}" data-slotview="${g.key}">${esc(slotLabel(g))}</button>`).join("")}</div>
      <div class="filters">${s.type === "Ring" ? `<label>Заменять ${sel("tg_ringslot", [["ring1", "кольцо 1"], ["ring2", "кольцо 2"]], S.ringSlot)}</label>` : ""}
      ${s.puppet ? '<span class="small muted">Кукла сравнивается как добавленная в первый свободный слот.</span>' : ""}
      <label><input type="checkbox" id="tg_avail" ${S.avail ? "checked" : ""}> только доступные к этажу «${esc(floorTitle(S.floor))}»</label>
      <label>мин. шанс, % <input type="number" id="tg_minch" class="tg-num" step="0.1" min="0" value="${S.minChance}"></label></div>`;
    const rows = evalCandidates(klass, s, set, base, S.avail);
    if (focus) { const fr = rows.find(r => r.id === focus); if (fr) h += `<div class="note">Выбранный предмет ${linkOf(focus, klass, true)}: DPS ${dHtml(fr.dDps)}, время убийства ${dHtml(fr.dTtk, true)}, убийств на запас HP ${dHtml(fr.dKills)} — по сравнению с текущей экипировкой.</div>`; }
    h += `<p class="small muted">Изменения — относительно текущей экипировки (слот «${esc(slotLabel(s))}» заменяется кандидатом), против монстров этажа «${esc(floorTitle(S.floor))}». Сортировка — по приросту «убийств на запас HP».</p>`;
    h += table(candCols(klass, S.avail), rows, { sort: 5, dir: -1, limit: 100 });
    return h;
  }

  function bestForFloor(P, set, base) {
    const klass = S.cls;
    let h = `<p class="small muted">Предметы, которые можно получить к локации «${esc(floorTitle(S.floor))}» включительно (все сцены с номером в порядке игры не дальше выбранной): фиксированные и случайные сундуки, дроп монстров и общий дроп, ассортимент торговцев. Шанс — лучший из источников: за убийство, за сундук или вероятность появиться у торговца. Отброшено всё с шансом ниже порога.</p>
      <div class="filters"><label>мин. шанс, % <input type="number" id="tg_minch" class="tg-num" step="0.1" min="0" value="${S.minChance}"></label>
      ${sel("tg_ringslot", [["ring1", "кольца — вместо кольца 1"], ["ring2", "кольца — вместо кольца 2"]], S.ringSlot)}</div>`;
    for (const s of GEAR_SLOTS(klass)) {
      const rows = evalCandidates(klass, s, set, base, true).filter(r => !r.cur);
      rows.sort((a, b) => (b.dKills - a.dKills) || (b.dDps - a.dDps));
      const top = rows.slice(0, 5);
      const curId = S.eq[klass][compareSlot(klass, s)];
      h += `<h3>${esc(slotLabel(s))} <span class="muted small">сейчас: ${curId ? linkOf(curId, klass, true) : "пусто"} · доступно: ${rows.length}</span></h3>`;
      if (!top.length) { h += `<p class="muted small">Нет доступных предметов для этого слота.</p>`; continue; }
      h += table(candCols(klass, true), top, {});
    }
    return h;
  }

  function bindGear(root) {
    const on = (id, ev, fn) => { const el = root.querySelector("#" + id); if (el) el.addEventListener(ev, fn); };
    on("tg_floor", "change", e => { S.floor = e.target.value; save(); rerender(); });
    on("tg_bosses", "change", e => { S.bosses = e.target.checked; save(); rerender(); });
    on("tg_L2", "change", e => { S.target.L = Math.max(0, +e.target.value || 0); save(); rerender(); });
    on("tg_avail", "change", e => { S.avail = e.target.checked; save(); rerender(); });
    on("tg_minch", "change", e => { S.minChance = Math.max(0, +e.target.value || 0); save(); rerender(); });
    on("tg_ringslot", "change", e => { S.ringSlot = e.target.value; save(); rerender(); });
    root.querySelectorAll("[data-slotview]").forEach(b => b.addEventListener("click", () => { S.slot = b.dataset.slotview; save(); rerender(); }));
    root.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { S.gearTab = b.dataset.tab; save(); rerender(); }));
  }

  // ---------- перерисовка без смены адреса ----------
  let busy = false;
  function rerender() {
    if (busy) return;
    busy = true;
    const y = window.scrollY;
    const page = location.hash.replace(/^#\/?/, "").split("?")[0].split("/")[0];
    try { $app.innerHTML = routes[page === "gear" ? "gear" : "dps"](""); } catch (err) { $app.innerHTML = `<h1>Ошибка</h1><pre>${esc(err.stack)}</pre>`; }
    afterRender();
    window.scrollTo(0, y);
    busy = false;
  }
  function afterRender() {
    const root = document.getElementById("tg_root");
    if (!root || root.dataset.bound) return;
    root.dataset.bound = "1";
    bindPanel(root);
    bindGear(root);
    const pr = root.querySelector("#tg_pair");
    if (pr) pr.addEventListener("change", e => { S.pair = e.target.value; save(); rerender(); });
  }
  window.addEventListener("hashchange", () => setTimeout(afterRender));

  // ---------- блок на странице предмета ----------
  const origItem = routes.item;
  routes.item = (id) => {
    let h = origItem(id);
    try { h += itemToolsBlock(decodeURIComponent(id)); } catch (e) { /* блок не обязателен */ }
    return h;
  };
  function itemToolsBlock(id) {
    if (!items[id]) return "";
    const rows = [];
    for (const k of KEYS) {
      const st = C.itemStats(id, k);
      const t = st && C.itemType(st);
      if (!t) continue;
      const slot = C.slotsFor(k).find(s => s.type === t);
      if (!slot) continue;
      const isWeapon = t === TG.WEAPON[k];
      const E = targetEnemy();
      const slotKey = isWeapon ? "weapon1" : compareSlotForType(k, slot);
      const Pb = C.buildPlayer(k, eqIds(k, S.eq[k]), S.grown);
      const Pn = C.buildPlayer(k, eqIds(k, S.eq[k], slotKey, id), S.grown);
      const fb = C.fight(Pb, E, fopts()), fn = C.fight(Pn, E, fopts());
      rows.push(`<tr><td>${esc(CLASS_RU[k])}</td><td>${esc(TYPE_RU[t] || t)}</td><td class="n">${f2(fn.mainDps)} ${dHtml(dPct(fn.mainDps, fb.mainDps))}</td><td class="n">${sec(fn.ttd)} ${dHtml(dPct(fn.ttd, fb.ttd))}</td>
        <td>${isWeapon ? `<a href="#/dps?w=${encodeURIComponent(id)}&c=${k}">Сравнить DPS</a> · ` : ""}<a href="#/gear?item=${encodeURIComponent(id)}&c=${k}">Эффективность</a></td></tr>`);
    }
    if (!rows.length) return "";
    const E = targetEnemy();
    return `<h2>Инструменты игрока</h2><p class="small muted">Если надеть этот предмет вместо текущего в своём слоте (экипировка из раздела «Сравнение DPS», цель — ${esc(E.name)}). Изменение — относительно текущей экипировки.</p>
      <table><tr><th class="nosort">Класс</th><th class="nosort">Слот</th><th class="n nosort">DPS по цели</th><th class="n nosort">Продержитесь</th><th class="nosort">Разделы</th></tr>${rows.join("")}</table>`;
  }
  function compareSlotForType(k, slot) {
    if (slot.type === "Ring") return S.ringSlot === "ring2" ? "ring2" : "ring1";
    if (slot.puppet) { for (let i = 1; i <= 8; i++) if (!S.eq[k]["puppet" + i]) return "puppet" + i; return "puppet8"; }
    return slot.key;
  }

  // app.js уже отрисовал страницу до загрузки этого файла — перерисуем, если открыт наш раздел или предмет
  const page0 = location.hash.replace(/^#\/?/, "").split("?")[0].split("/")[0];
  if (page0 === "dps" || page0 === "gear" || page0 === "item") route();
  setTimeout(afterRender);
})();
