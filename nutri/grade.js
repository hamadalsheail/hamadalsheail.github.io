// Works out an A-E grade with the Nutri-Score formula (2023 version), for
// products the database has no score for. Used by nutri.js.
// Source: Santé publique France, updated algorithm for food and beverages.
(function (root) {
  const steps = (size, count) => Array.from({ length: count }, (_, i) => (i + 1) * size);
  const SALT = steps(0.2, 20);
  const SATURATED = steps(1, 10);
  const FIBER = [3, 4.1, 5.2, 6.3, 7.4];

  // Each value earns one point per limit it is above.
  const FOOD_LIMITS = {
    energy: steps(335, 10),
    sugars: [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51],
    proteins: [2.4, 4.8, 7.2, 9.6, 12, 14, 17],
    fruits: [40, 60, 80, 80, 80],
  };
  const DRINK_LIMITS = {
    energy: [30, 90, 150, 210, 240, 270, 300, 330, 360, 390],
    sugars: [0.5, 2, 3.5, 5, 6, 7, 8, 9, 10, 11],
    proteins: [1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3],
    fruits: [40, 40, 60, 60, 80, 80],
  };
  const SATURATED_ENERGY = steps(120, 10);
  const SATURATED_SHARE = [10, 16, 22, 28, 34, 40, 46, 52, 58, 64];
  const SWEETENER_POINTS = 4;
  const RED_MEAT_PROTEIN_MAX = 2;

  // Highest score for A, B, C and D. Among drinks, only plain water gets an A.
  const LIMITS = { drink: [-Infinity, 2, 6, 9], fat: [-6, 2, 10, 18], other: [0, 2, 10, 18] };

  // Rounding first keeps 0.2 * 3 from counting as more than 0.6.
  const round = (value) => Math.round(value * 1e6) / 1e6;
  const over = (value, limits) => limits.filter((limit) => round(value) > round(limit)).length;
  const sum = (parts) => parts.reduce((total, part) => total + part.points, 0);

  // The database's categories that settle a product's type, checked in this order.
  // "Seeds" is left out on purpose: the database also files oats and lentils there.
  const has = (tags, names) => names.some((name) => tags.includes('en:' + name));
  const TYPES = [
    ['water', ['waters']],
    ['cheese', ['cheeses']],
    ['drink', ['beverages', 'beverage-preparations', 'milks']],
    ['fat', ['fats', 'nuts', 'nut-butters', 'oilseed-purees', 'sunflower-seeds', 'pumpkin-seeds']],
    ['meat', ['beef', 'lamb', 'veal']],
    ['food', ['poultries']],
  ];
  const NOT_PLAIN = ['flavored-waters', 'flavoured-waters', 'sweetened-beverages', 'artificially-sweetened-beverages'];
  const MEAT = ['meats', 'meats-and-their-products']; // red or not is unknown
  const FOOD = ['plant-based-foods', 'dairies', 'snacks', 'meals', 'condiments', 'sauces', 'spreads', 'desserts', 'breakfasts', 'canned-foods', 'frozen-foods', 'seafood', 'eggs'];

  // Returns one of the types below, or '' when the categories do not settle it.
  root.nutriType = function (tags) {
    for (const [type, names] of TYPES) {
      if (type === 'water' && has(tags, NOT_PLAIN)) continue;
      if (has(tags, names)) return type;
    }
    return has(tags, FOOD) && !has(tags, MEAT) ? 'food' : '';
  };

  // type: food, drink, water, cheese, meat (red meat) or fat (oils, nuts, seeds).
  // v holds amounts per 100 g or 100 ml: energy in kJ, fruits in %, the rest in g.
  // Returns the same shape as the database's nutriscore_data.
  root.nutriGrade = function (type, v) {
    if (type === 'water') return { grade: 'a', score: 0, is_water: 1, is_beverage: 1, components: { negative: [], positive: [] } };

    const drink = type === 'drink';
    const table = drink ? DRINK_LIMITS : FOOD_LIMITS;
    const part = (id, value, points, unit) => ({ id, value, points, unit });

    const negative = [
      part('sugars', v.sugars, over(v.sugars, table.sugars), 'g'),
      part('salt', v.salt, over(v.salt, SALT), 'g'),
    ];
    if (type === 'fat') {
      const energy = v.saturated * 37;
      const share = v.fat > 0 ? v.saturated / v.fat * 100 : 0;
      negative.push(
        part('energy_from_saturated_fat', energy, over(energy, SATURATED_ENERGY), 'kJ'),
        // This one table counts from the limit itself: exactly 10% is a point.
        part('saturated_fat_ratio', share, SATURATED_SHARE.filter((limit) => round(share) >= limit).length, '%')
      );
    } else {
      negative.push(
        part('energy', v.energy, over(v.energy, table.energy), 'kJ'),
        part('saturated_fat', v.saturated, over(v.saturated, SATURATED), 'g')
      );
    }
    if (drink) negative.push(part('non_nutritive_sweeteners', null, v.sweeteners ? SWEETENER_POINTS : 0, 'number'));

    const lost = sum(negative);
    const proteins = over(v.proteins, table.proteins);
    const positive = [
      part('fiber', v.fiber, over(v.fiber, FIBER), 'g'),
      part('fruits_vegetables_legumes', v.fruits, over(v.fruits, table.fruits), '%'),
    ];
    // Protein cannot make up for a food that already lost many points.
    if (drink || type === 'cheese' || lost < (type === 'fat' ? 7 : 11)) {
      positive.push(part('proteins', v.proteins, type === 'meat' ? Math.min(proteins, RED_MEAT_PROTEIN_MAX) : proteins, 'g'));
    }

    const score = lost - sum(positive);
    const limits = LIMITS[drink ? 'drink' : type === 'fat' ? 'fat' : 'other'];
    const place = limits.findIndex((limit) => score <= limit);
    return { grade: 'abcde'[place < 0 ? 4 : place], score, is_beverage: drink ? 1 : 0, components: { negative, positive } };
  };
})(typeof window === 'undefined' ? globalThis : window);
