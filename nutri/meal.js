// Scores several products eaten together. Used by nutri.js; needs grade.js.
// The foods are scored as one mixed dish, which is how the formula treats a dish
// with several ingredients: add up the nutrients, then score 100 g of the mix.
// Drinks have a scale of their own, so they are mixed and scored apart.
(function (root) {
  const isWater = (item) => item.type === 'water';
  const isDrink = (item) => item.type === 'drink' || isWater(item);
  const weigh = (items) => items.reduce((total, item) => total + item.amount, 0);

  // How much of a nutrient the items hold. A missing value counts as zero.
  function total(items, key) {
    return items.reduce((sum, item) => sum + (item.per100[key] || 0) * item.amount / 100, 0);
  }

  // The special rules for cheese and red meat are for those products alone, not
  // for dishes with some in them. A mix is scored as a fat when most of it is.
  function mixType(items) {
    if (items.every((item) => item.type === items[0].type)) return items[0].type;
    const fats = weigh(items.filter((item) => item.type === 'fat'));
    return fats > weigh(items) / 2 ? 'fat' : 'food';
  }

  function scoreMix(items, type) {
    const amount = weigh(items);
    const per100 = (key) => total(items, key) / amount * 100;
    const values = { sweeteners: items.some((item) => item.sweeteners) };
    for (const key of ['energy', 'fat', 'saturated', 'sugars', 'salt', 'proteins', 'fiber']) values[key] = per100(key);
    // Olive oil counts as fruit when a fat is scored, but not in other dishes.
    values.fruits = total(type === 'fat' ? items : items.filter((item) => item.type !== 'fat'), 'fruits') / amount * 100;
    return root.nutriGrade(type, values);
  }

  // Each item: { type, amount, sweeteners, per100 }. type is one of grade.js's types
  // and amount is in g or ml. per100 holds grade.js's values, plus carbs.
  // food and drinks are null when the meal has none.
  root.nutriMeal = function (items) {
    const foods = items.filter((item) => !isDrink(item));
    const drinks = items.filter(isDrink);
    // Water would thin out a sugary drink and make it look better than it is.
    const counted = drinks.filter((item) => !isWater(item));

    const totals = {};
    for (const key of ['energy', 'proteins', 'fat', 'carbs', 'fiber', 'saturated', 'sugars', 'salt']) {
      // Labels of drinks seldom list fiber, because they have next to none.
      const among = key === 'fiber' ? foods : items;
      const unknown = among.some((item) => !isWater(item) && item.per100[key] === null);
      totals[key] = unknown ? null : total(items, key);
    }
    return {
      food: foods.length ? scoreMix(foods, mixType(foods)) : null,
      drinks: counted.length ? scoreMix(counted, 'drink') : drinks.length ? root.nutriGrade('water') : null,
      foodAmount: weigh(foods),
      drinkAmount: weigh(drinks),
      waterLeftOut: counted.length > 0 && counted.length < drinks.length,
      totals,
    };
  };
})(typeof window === 'undefined' ? globalThis : window);
