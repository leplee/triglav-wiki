/* Triglav вики — движок расчёта DPS и эффективности предметов.
   Формулы восстановлены по ARM-коду игры, см. tools/dps_findings.md.
   Файл не зависит от DOM: в браузере кладёт объект в window.TGCalc, в node — module.exports. */
(function (root) {
  "use strict";

  const SAMPLING = 0.0416;          // PlayerController.special_originalSamplingTime: special хранится в «кадрах» ~24 FPS
  const SWING_FPS = 30;             // mathAttackSwingTime: attackTime / 30 = секунды
  const SWING_LIMIT = 2;            // startSwingTimer передаёт limit = 2.0 кадра
  const ENEMY_AT_LIMIT = 5;         // CommonStats.enemyAttackTimeUnderLimit
  const KEYFRAMES = { sword: 1, axe: 1, dagger: 2 };   // SpriteAnimation атаки (resources.assets: PlayerSword/Axe/Dagger)
  const AREA_SPECIAL = { sword: true, axe: false, dagger: true }; // doSpecial: doAreaAttack у меча и кинжала

  // Слоты экипировки и типы предметов в них
  const SLOT_DEFS = [
    { key: "weapon1", type: null, title: "Оружие" },
    { key: "weapon2", type: "Dagger", title: "Второй кинжал", only: "dagger" },
    { key: "shield", type: "Shield", title: "Щит", only: "sword" },
    { key: "mantle", type: "Mantle", title: "Мантия", only: "axe" },
    { key: "armor", type: "Armor", title: "Броня" },
    { key: "helm", type: "Helm", title: "Шлем" },
    { key: "gloves", type: "Gloves", title: "Перчатки" },
    { key: "boots", type: "Boots", title: "Сапоги" },
    { key: "ring1", type: "Ring", title: "Кольцо 1" },
    { key: "ring2", type: "Ring", title: "Кольцо 2" },
  ];
  for (let i = 1; i <= 8; i++) SLOT_DEFS.push({ key: "puppet" + i, type: "Puppet", title: "Кукла " + i, puppet: true });
  const WEAPON = { sword: "Sword", axe: "Axe", dagger: "Dagger" };

  function slotsFor(cls) {
    return SLOT_DEFS.filter(s => !s.only || s.only === cls).map(s => ({ ...s, type: s.type || WEAPON[cls] }));
  }

  // Банковское округление, как Math.Round в .NET
  function roundEven(x) {
    const r = Math.round(x);
    if (Math.abs(x % 1) === 0.5) return 2 * Math.round(x / 2);
    return r;
  }

  function create(DB) {
    const items = DB.items, enemies = DB.enemies, addons = DB.addons, classes = DB.classes;

    // ItemStatsDataSetClassSet.getItemStats: общий набор, а если его нет — набор класса
    function itemStats(id, cls) {
      const it = items[id];
      if (!it) return null;
      if (it.classes) return it.classes[cls] || null;
      return it;
    }
    function itemType(st) { return st && typeof st.itemType === "string" ? st.itemType : null; }

    // Значение стата с учётом роста (_killOn / _expOn): «на старте» = 0, «прокачан» = полное value
    function grow(st, key, grown, conv) {
      let v = 0;
      if (!grown) return 0;
      for (const kind of ["_killOn", "_expOn"]) {
        const g = st[key + kind];
        if (typeof g === "number" && g !== 0) v += conv ? conv(g) : g;
      }
      return v;
    }
    const specConv = v => roundEven(v * SAMPLING);

    // Собрать характеристики персонажа
    function buildPlayer(cls, ids, grown) {
      const base = classes[cls].base;
      const P = {
        cls, STR: base.strength || 0, DLo: 0, DHi: 0, DEF: base.defense || 0, DEX: base.dexterity || 0,
        VIT: base.vitality || 0, LCH: base.leech || 0, RFL: base.reflect || 0,
        ATf: base.attackTime, SPs: roundEven(base.special * SAMPLING), SPamp: base.specialDamageAmp,
        MSL: base.missile || 1, items: [], addons: [], growing: [],
      };
      for (const id of ids) {
        if (!id) continue;
        const st = itemStats(id, cls);
        if (!st) continue;
        P.items.push(id);
        const n = k => (typeof st[k] === "number" ? st[k] : 0);
        P.STR += n("strength") + grow(st, "strength", grown);
        // doEquip: при damageHigh ≥ 1 — +damageLow к базе и +случайно(0..high−low); при ≤ −1 — штраф
        const hi = n("damageHigh"), lo = n("damageLow");
        if (hi !== 0) { P.DLo += lo; P.DHi += hi; }
        P.DEF += n("defense") + grow(st, "defense", grown);
        P.DEX += n("dexterity") + grow(st, "dexterity", grown);
        P.VIT += n("vitality") + grow(st, "vitality", grown);
        P.LCH += n("leech");
        P.RFL += n("reflect");
        P.ATf += n("attackTime") + grow(st, "attackTime", grown);
        P.SPs += specConv(n("special")) + grow(st, "special", grown, specConv);
        P.SPamp += n("specialDamageAmp");
        P.MSL += n("missile");
        if (Object.keys(st).some(k => /_(killOn|expOn)$/.test(k))) P.growing.push(id);
        if (st.addonName_equip) P.addons.push({ name: st.addonName_equip, from: id });
      }
      P.T = swingTime(P.ATf);
      return P;
    }

    // PlayerController.mathAttackSwingTime: секунды между взмахами
    function swingTime(frames) {
      let t = frames;
      if (8 - t > 0) t += (8 - t) * (8 - t) / 20;
      t = Math.max(SWING_LIMIT, t);
      return t / SWING_FPS;
    }

    // Монстр: вариант + уровень усиления L
    function enemyStats(slug, vi, L, ovr) {
      const e = enemies[slug];
      if (!e) return null;
      const v = e.variants[Math.min(vi || 0, e.variants.length - 1)];
      const s = v.stats, b = v.boost || {};
      L = L || 0;
      const up = (x, r) => x * (100 + (r || 0) * L) / 100;
      const E = {
        slug, vi: vi || 0, name: e.name, boss: !!e.boss, L,
        STR: up(s.strength || 0, b.strength), DLo: up(s.damage_low || 0, b.damage), DHi: up(s.damage_high || 0, b.damage),
        DEF: up(s.defense || 0, b.defense), DEX: up(s.dexterity || 0, b.dexterity), VIT: up(s.vitality || 0, b.vitality),
        LCH: up(s.leech || 0, b.leech), RFL: up(s.reflect || 0, b.reflect),
        ATf: Math.max(ENEMY_AT_LIMIT, (s.attackTime || 0) * Math.max(0, 100 - (b.attackTime || 0) * L) / 100),
        EXP: s.experience || 0, abilities: v.abilities || [],
      };
      if (ovr) for (const k of ["DEF", "DEX", "VIT"]) if (typeof ovr[k] === "number" && !isNaN(ovr[k])) E[k] = ovr[k];
      E.AT = E.ATf / SWING_FPS;
      return E;
    }

    // Ожидание max(1, amp·(U(STR/2, STR) + U(lo, hi)) − R)
    function expHit(STR, lo, hi, amp, R) {
      const N = 64;
      const sLo = STR * 0.5, sHi = STR;
      let acc = 0;
      for (let i = 0; i < N; i++) {
        const s = STR > 0 ? sLo + (sHi - sLo) * (i + 0.5) / N : 0;
        acc += innerHit(s, lo, Math.max(lo, hi), amp, R);
      }
      return acc / N;
    }
    function innerHit(s, lo, hi, a, R) {
      const g = d => a * (s + d) - R;
      if (hi - lo < 1e-9) return Math.max(1, g(lo));
      if (a <= 0) return 1;
      const d0 = (1 + R) / a - s;
      if (d0 <= lo) return g((lo + hi) / 2);
      if (d0 >= hi) return 1;
      const w = hi - lo;
      const below = (d0 - lo) / w;
      const above = (a * (s * (hi - d0) + (hi * hi - d0 * d0) / 2) - R * (hi - d0)) / w;
      return below + above;
    }

    // Разбор аддонов: Equip_Proc_Attack → SubProc
    function addonProcs(name) {
      const a = addons[name];
      const out = [];
      if (!a) return out;
      for (const e of a.effects || []) {
        const ch = e.chain || [];
        const head = ch[0], sub = ch[1];
        if (!head) continue;
        if (head.class !== "Equip_Proc_Attack" || !sub) { out.push({ kind: "other", name, head: head.class, text: e.text_ru || e.text_en }); continue; }
        const p = (head.params.procPercent || 0) / 100;
        const base = { name, p, procType: head.params.procType, attackType: head.params.attackType, sub: sub.class, params: sub.params, text: e.text_ru || e.text_en };
        if (head.params.procType !== "Attacking") { out.push({ ...base, kind: "other" }); continue; }
        if (sub.class === "SubProc_MoreAttack") out.push({ ...base, kind: "more" });
        else if (sub.class === "SubProc_DirectLongRangeAttack") out.push({ ...base, kind: "direct" });
        else if (sub.class === "SubProc_MissileLauncher") out.push({ ...base, kind: "missile" });
        else if (sub.class === "SubProc_chargeSpecial") out.push({ ...base, kind: "charge" });
        else out.push({ ...base, kind: "other" });
      }
      return out;
    }

    /* Бой персонажа P против монстра E.
       opts.others — сколько ещё таких же монстров рядом (для снарядов, молний, сплэша, спецатаки по области);
       opts.special — использовать спецатаку сразу по готовности. */
    function fight(P, E, opts) {
      opts = opts || {};
      const K = Math.max(0, opts.others || 0);
      const useSp = opts.special !== false;
      const R = Math.max(0, E.DEF - P.DEX);                 // снижение урона по монстру
      const hitsPerSec = 1 / P.T;                            // меч/топор: 1 удар за T; кинжал: 2 удара за 2T
      const En = expHit(P.STR, P.DLo, P.DHi, 1, R);
      const Es = expHit(P.STR, P.DLo, P.DHi, P.SPamp, R);

      const procs = [];
      for (const a of P.addons) for (const pr of addonProcs(a.name)) procs.push({ ...pr, from: a.from });

      // Заряд спецатаки от аддонов (+c секунд за срабатывание)
      let chargeRate = 0;
      for (const pr of procs) if (pr.kind === "charge" && (pr.attackType === "Normal" || pr.attackType === "Both"))
        chargeRate += pr.p * (pr.params.charge || 0) * hitsPerSec;
      let spCD = Math.max(P.SPs, P.T) / (1 + chargeRate);
      spCD = Math.max(spCD, P.T);
      const spRate = useSp ? 1 / spCD : 0;

      const parts = { normal: hitsPerSec * En, special: spRate * Es, more: 0, direct: 0, missile: 0 };
      const others = { special: 0, direct: 0, missile: 0 };
      let leechable = parts.normal + parts.special;          // урон, от которого работает вампиризм
      const procRows = [];
      for (const pr of procs) {
        const at = pr.attackType;
        const rate = (at === "Normal" ? hitsPerSec : at === "Special" ? spRate : hitsPerSec + spRate) * pr.p;
        if (pr.kind === "more") {
          const d = rate * (pr.params.addAttackCount || 1) * En;
          parts.more += d; leechable += d;
          procRows.push({ ...pr, rate, main: d, others: 0 });
        } else if (pr.kind === "direct" || pr.kind === "missile") {
          const amp = pr.params.damageAmp || 1;
          const spFlag = pr.kind === "direct" && pr.params.isSpecialAttack;
          const Eh = expHit(P.STR, P.DLo, P.DHi, spFlag ? P.SPamp : 1, R) * amp;
          let tmax = pr.params.targetCountMax || 1;
          if (pr.kind === "missile") tmax += Math.max(0, P.MSL - 1);
          const except = !!pr.params.isExceptPlayerTarget;
          const mainShare = except ? 0 : Math.min(1, tmax / (K + 1));
          const otherHits = except ? Math.min(K, tmax) : Math.max(0, Math.min(K + 1, tmax) - mainShare);
          parts[pr.kind] += rate * mainShare * Eh;
          others[pr.kind] += rate * otherHits * Eh;
          procRows.push({ ...pr, rate, Eh, mainShare, otherHits, main: rate * mainShare * Eh, others: rate * otherHits * Eh });
        } else if (pr.kind === "charge") {
          procRows.push({ ...pr, rate, main: 0, others: 0 });
        } else procRows.push({ ...pr, rate: 0, main: 0, others: 0, ignored: true });
      }
      if (AREA_SPECIAL[P.cls]) { others.special = spRate * Es * K; leechable += others.special; }

      // Монстр бьёт персонажа
      const Rp = Math.max(0, P.DEF - E.DEX);
      const Eeh = expHit(E.STR, E.DLo, E.DHi, 1, Rp);
      const eRate = 1 / E.AT;
      const enemyDps = Eeh * eRate;
      // Отражение: персонаж возвращает RFL × урон, за вычетом max(0, DEF монстра − DEX персонажа)
      const reflectOut = Math.max(0, P.RFL * Eeh - Math.max(0, E.DEF - P.DEX)) * eRate;
      // Отражение монстра бьёт по персонажу за каждый наш удар с вампиризмом/отражением
      const myHitRate = hitsPerSec + spRate + procRows.filter(r => r.kind === "more").reduce((s, r) => s + r.rate, 0);
      const avgMyHit = myHitRate > 0 ? (parts.normal + parts.special + parts.more) / myHitRate : 0;
      const reflectIn = Math.max(0, E.RFL * avgMyHit - Math.max(0, P.DEF - E.DEX)) * myHitRate;
      const leechHeal = P.LCH * leechable;
      const enemyHeal = E.LCH * Eeh * eRate;

      const mainDps = parts.normal + parts.special + parts.more + parts.direct + parts.missile + reflectOut;
      const netDps = Math.max(0, mainDps - enemyHeal);
      const ttk = netDps > 1e-9 ? E.VIT / netDps : Infinity;
      const incoming = enemyDps + reflectIn - leechHeal;
      const ttd = incoming > 1e-9 ? P.VIT / incoming : Infinity;
      const othersDps = others.special + others.direct + others.missile;
      return {
        R, Rp, hitsPerSec, En, Es, spCD, spRate, chargeRate, parts, others, othersDps, procRows,
        mainDps, netDps, ttk, enemyHit: Eeh, enemyRate: eRate, enemyDps, reflectOut, reflectIn, leechHeal, enemyHeal,
        incoming, ttd, hpLossPerKill: ttk === Infinity ? Infinity : (ttd === Infinity ? 0 : ttk / ttd),
      };
    }

    // Сводка против набора монстров (этаж): среднее время убийства и доля HP, теряемая на убийство
    function fightMany(P, list, opts) {
      let sTtk = 0, sLoss = 0, sDps = 0, n = 0, inf = 0;
      for (const E of list) {
        const f = fight(P, E, opts);
        n++;
        if (f.ttk === Infinity) { inf++; continue; }
        sTtk += f.ttk; sLoss += Math.min(f.hpLossPerKill, 50); sDps += f.mainDps;
      }
      const ok = n - inf;
      const loss = ok ? sLoss / ok : Infinity;
      return { n, inf, ttk: ok ? sTtk / ok : Infinity, loss, dps: ok ? sDps / ok : 0, killsPerHp: loss > 1e-9 ? 1 / loss : Infinity };
    }

    function buyPrice(id) {
      const s = items[id] && items[id].shop;
      return s ? s.price * s.mult : null;
    }

    return { itemStats, itemType, buildPlayer, swingTime, enemyStats, expHit, addonProcs, fight, fightMany, buyPrice, slotsFor };
  }

  const api = { create, roundEven, SAMPLING, SWING_FPS, SWING_LIMIT, ENEMY_AT_LIMIT, KEYFRAMES, AREA_SPECIAL, SLOT_DEFS, WEAPON, slotsFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TGCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
