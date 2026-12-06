(() => {
  const section = document.createElement("section");
  const heading = document.createElement("h2");
  heading.textContent = "Мои рецепты";
  section.append(heading);
  document.getElementById("recipes").append(section);
  section.id = "customRecipes";
  const data = Ration.features().customRecipes;
  for (const [name, recipe] of Object.entries(data)) {
    if (
      !recipe ||
      !recipe.ingredients ||
      !Array.isArray(recipe.steps) ||
      Object.hasOwn(window.rationRecipes, name)
    )
      continue;
    const quantities = Object.entries(recipe.ingredients).filter(
      ([id, qty]) =>
        /^\d+$/.test(id) &&
        document.getElementById("s" + id) &&
        Number.isFinite(qty) &&
        qty > 0,
    );
    if (!quantities.length) continue;
    window.rationRecipes[name] = Object.fromEntries(quantities);
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = name;
    details.append(summary);
    const line = document.createElement("p");
    line.textContent = quantities
      .map(
        ([id, qty]) =>
          qty +
          " · " +
          document.getElementById("s" + id).parentElement.querySelector("span")
            .textContent,
      )
      .join(" / ");
    details.append(line);
    const guide = document.createElement("div");
    guide.className = "guide";
    for (const step of recipe.steps) {
      const row = document.createElement("div");
      row.className = "step";
      const title = document.createElement("b");
      const desc = document.createElement("p");
      title.textContent = step.equipment || "Шаг";
      desc.textContent = step.text;
      row.append(title, desc);
      if (step.minutes) {
        const timer = document.createElement("button");
        timer.type = "button";
        timer.className = "starttimer";
        timer.dataset.min = step.minutes;
        timer.textContent = "Таймер " + step.minutes + " мин";
        row.append(timer);
      }
      guide.append(row);
    }
    details.append(guide);
    const cook = document.createElement("div");
    cook.className = "cook";
    cook.dataset.recipe = name;
    const qty = document.createElement("input");
    Object.assign(qty, {
      type: "number",
      min: "1",
      max: "10",
      value: "1",
      className: "qty",
    });
    qty.setAttribute("aria-label", "Порции");
    const action = document.createElement("button");
    action.type = "button";
    action.className = "cookbtn";
    action.textContent = "Приготовлено";
    const note = document.createElement("p");
    note.className = "availability";
    cook.append(qty, action, note);
    details.append(cook);
    section.append(details);
  }
})();
