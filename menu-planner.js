(function (root) {
  const slots = [
    ["breakfast", "Завтрак"],
    ["lunch", "Обед"],
    ["dinner", "Ужин"],
    ["side", "Гарнир / салат"],
    ["snack", "Десерт / перекус"],
  ];
  const defaultTimes = Object.freeze({
    breakfast: "08:00",
    lunch: "13:00",
    dinner: "19:00",
  });
  const modes = {
    economy: { cost: 5, repeat: 7, variety: 4, heat: 2 },
    balanced: { cost: 3, repeat: 10, variety: 6, heat: 1 },
    variety: { cost: 1, repeat: 15, variety: 9, heat: 0.6 },
  };
  const date = (start, offset) => {
    const day = new Date(start + "T12:00:00Z");
    day.setUTCDate(day.getUTCDate() + offset);
    return day.toISOString().slice(0, 10);
  };
  function hash(value) {
    let h = 2166136261;
    for (const ch of value) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return (h >>> 0) / 4294967296;
  }

  function build({
    start,
    days = 7,
    mode = "balanced",
    serial = 0,
    existing = {},
    recipes = [],
    excluded = [],
    history = [],
    ready = {},
    portions = 1,
    meals = 3,
    cookDays = 4,
    repeatGap = 3,
    budget = 1500,
    locks = {},
    keepManual = true,
  }) {
    const weights = modes[mode] || modes.balanced;
    const plan = {},
      issues = [],
      counts = new Map(),
      last = new Map();
    const available = new Map(Object.entries(ready));
    const prior = new Map();
    const historyFrom = date(start, -30);
    for (const row of history)
      if (
        typeof row.date === "string" &&
        row.date >= historyFrom &&
        row.date <= start
      ) {
        prior.set(row.name, (prior.get(row.name) || 0) + 1);
      }
    const blocked = new Set(excluded);
    const lookup = new Map(recipes.map((recipe) => [recipe.name, recipe]));
    const workDays = Math.max(1, Math.min(7, cookDays));
    const duration = Math.min(3, Math.max(1, Math.ceil(7 / workDays)));
    const selections = {};
    const lastIndex = new Map();
    const batches = {};
    let costSlots = 0,
      plannedSlots = 0;
    for (let i = 0; i < days; i++) {
      const day = date(start, i);
      const old = existing[day] || {};
      const row = { ...old };
      const useSlots =
        meals === 1
          ? ["dinner"]
          : meals === 2
            ? ["breakfast", "dinner"]
            : ["breakfast", "lunch", "dinner"];
      if (i % 2 === 0) useSlots.push("side");
      if (i % 2 === 1 || days === 1) useSlots.push("snack");
      for (const [slot] of slots) {
        const fixed =
          locks[day]?.[slot] ||
          (keepManual && old[slot] && !old.generated?.[slot]);
        if (fixed) {
          if (row[slot]) {
            const fixedRecipe = lookup.get(row[slot]);
            if (blocked.has(row[slot]) || fixedRecipe?.blocked)
              issues.push({ day, slot, reason: "locked" });
            counts.set(row[slot], (counts.get(row[slot]) || 0) + 1);
          }
          continue;
        }
        row.generated = { ...row.generated, [slot]: true };
        row[slot] = "";
        if (!useSlots.includes(slot)) continue;
        const category =
          slot === "breakfast"
            ? 0
            : slot === "side"
              ? 2
              : slot === "snack"
                ? 3
                : 1;
        const yesterday = last.get(slot);
        const prepared = selections[slot];
        const repeats =
          (slot === "dinner" || slot === "lunch") &&
          prepared &&
          prepared.until >= i &&
          !blocked.has(prepared.name);
        let selected;
        if (repeats) selected = lookup.get(prepared.name);
        else {
          const candidates = recipes.filter(
            (item) =>
              item.category === category &&
              !item.blocked &&
              !blocked.has(item.name) &&
              !slots.some(
                ([other]) => other !== slot && row[other] === item.name,
              ),
          );
          const newEnough = candidates.filter(
            (item) =>
              !counts.has(item.name) ||
              i - (lastIndex.get(item.name) ?? -100) >= repeatGap,
          );
          const shortlist = newEnough.length ? newEnough : candidates;
          const previous = lookup.get(old[slot]);
          const score = (item) => {
            const cost = Number.isFinite(item.cost)
              ? item.cost / (budget / Math.max(1, meals * 7))
              : 0;
            const staple =
              slot === "breakfast" && /сэндвич|тост|каша/i.test(item.name)
                ? 2
                : 0;
            const nutrition =
              Number.isFinite(item.protein) && category === 1
                ? Math.min(item.protein, 32) * 0.09
                : 0;
            return (
              (item.stock || 0) * 6 +
              (item.expiry || 0) * 2 +
              (item.preference || 0) * 0.35 +
              staple +
              nutrition +
              (i === 0
                ? Math.min(portions, available.get(item.name) || 0) * 8
                : 0) -
              weights.repeat * (counts.get(item.name) || 0) -
              Math.log1p(prior.get(item.name) || 0) * weights.repeat * 0.6 -
              (item.main && item.main === yesterday?.main
                ? weights.variety
                : 0) -
              (item.method && item.method === yesterday?.method
                ? weights.variety * 0.45
                : 0) -
              (item.garnish && item.garnish === yesterday?.garnish
                ? weights.variety * 0.55
                : 0) -
              (item.name === previous?.name && serial > 0
                ? weights.repeat * 1.65
                : 0) -
              cost * weights.cost -
              ((item.minutes || 0) / 30) * weights.heat +
              hash([day, slot, serial, item.name].join("|")) * weights.variety
            );
          };
          selected = [...shortlist].sort(
            (a, b) => score(b) - score(a) || a.name.localeCompare(b.name, "ru"),
          )[0];
        }
        if (!selected) {
          issues.push({ day, slot, reason: "unavailable" });
          continue;
        }
        plannedSlots++;
        if (Number.isFinite(selected.cost)) costSlots++;
        row[slot] = selected.name;
        const readyNow =
          i === 0 ? Math.min(portions, available.get(selected.name) || 0) : 0;
        if (readyNow)
          available.set(
            selected.name,
            (available.get(selected.name) || 0) - readyNow,
          );
        row.reheat = {
          ...row.reheat,
          [slot]: !!repeats || readyNow >= portions,
        };
        row.batch = { ...row.batch, [slot]: 1 };
        if (!repeats) {
          counts.set(selected.name, (counts.get(selected.name) || 0) + 1);
          last.set(slot, selected);
          lastIndex.set(selected.name, i);
          const safeDuration = selected.batchDays || 1;
          if (
            (slot === "dinner" || slot === "lunch") &&
            safeDuration > 1 &&
            duration > 1 &&
            readyNow < portions
          ) {
            selections[slot] = {
              name: selected.name,
              until: i + Math.min(safeDuration, duration) - 1,
            };
            row.batch[slot] = Math.min(safeDuration, duration, days - i);
            batches[day] = { ...batches[day], [slot]: row.batch[slot] };
          }
        }
      }
      plan[day] = row;
    }
    return {
      plan,
      issues,
      batches,
      costCoverage: plannedSlots
        ? Math.round((costSlots / plannedSlots) * 100)
        : 0,
    };
  }
  root.RationPlanner = { build, slots, modes, defaultTimes };
  if (typeof module !== "undefined") module.exports = root.RationPlanner;
})(globalThis);
