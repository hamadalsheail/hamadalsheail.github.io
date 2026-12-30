// Common foods that have no barcode, for the meal in nutri.js.
// Values: USDA National Nutrient Database for Standard Reference, Legacy (2018), which
// is in the public domain, read from the tempo-food-db package by TempoLife (CC BY 4.0).
// They are for plain food: cooking salt, oil and ghee are foods of their own here.
// The amounts of the portions are rounded.
(function (root) {
  root.nutriFoods = [
    // [[group in English, Arabic], [
    //   [id, grade.js type, English, Arabic,
    //    per 100 g or ml: [kcal, protein, carbs, fat, fiber, sugars, saturated fat, salt],
    //    fruit, vegetable or legume %, [portion in g or ml, English, Arabic]]]]
    [['Rice, bread and pasta', 'الأرز والخبز والمعكرونة'], [
      ['white-rice', 'food', 'White rice, cooked', 'أرز أبيض مطبوخ', [130, 2.7, 28.2, 0.3, 0.4, 0.1, 0.08, 0.003], 0, [160, '1 cup', 'كوب']],
      ['brown-rice', 'food', 'Brown rice, cooked', 'أرز بني مطبوخ', [123, 2.7, 25.6, 1, 1.6, 0.2, 0.26, 0.01], 0, [200, '1 cup', 'كوب']],
      ['bulgur', 'food', 'Bulgur, cooked', 'برغل مطبوخ', [83, 3.1, 18.6, 0.2, 4.5, 0.1, 0.04, 0.013], 0, [180, '1 cup', 'كوب']],
      ['couscous', 'food', 'Couscous, cooked', 'كسكس مطبوخ', [112, 3.8, 23.2, 0.2, 1.4, 0.1, 0.03, 0.013], 0, [155, '1 cup', 'كوب']],
      ['pasta', 'food', 'Pasta, cooked', 'معكرونة مطبوخة', [158, 5.8, 30.9, 0.9, 1.8, 0.6, 0.18, 0.003], 0, [140, '1 cup', 'كوب']],
      ['oats', 'food', 'Oats, cooked with water', 'شوفان مطبوخ بالماء', [71, 2.5, 12, 1.5, 1.7, 0.3, 0.31, 0.01], 0, [235, '1 cup', 'كوب']],
      ['pita-white', 'food', 'White flat bread', 'خبز عربي أبيض', [275, 9.1, 55.7, 1.2, 2.2, 1.3, 0.17, 1.34], 0, [60, '1 large loaf', 'رغيف كبير']],
      ['pita-brown', 'food', 'Whole-wheat flat bread', 'خبز عربي أسمر', [262, 9.8, 55.9, 1.7, 6.1, 2.9, 0.21, 1.053], 0, [60, '1 large loaf', 'رغيف كبير']],
    ]],
    [['Meat, fish and eggs', 'اللحوم والأسماك والبيض'], [
      ['chicken-breast', 'food', 'Chicken breast, no skin', 'صدر دجاج بلا جلد', [165, 31, 0, 3.6, 0, 0, 1.01, 0.185], 0, [120, '1 small breast', 'صدر صغير']],
      ['chicken-skin', 'food', 'Chicken with skin, roasted', 'دجاج مشوي بالجلد', [239, 27.3, 0, 13.6, 0, 0, 3.79, 0.205], 0, [150, '1 quarter of a small chicken', 'ربع دجاجة صغيرة']],
      ['lamb', 'meat', 'Lamb, cooked', 'لحم غنم مطبوخ', [294, 24.5, 0, 20.9, 0, 0, 8.83, 0.18], 0, [100, 'the size of your palm', 'بحجم راحة اليد']],
      ['goat', 'meat', 'Goat meat, roasted', 'لحم ماعز مشوي', [143, 27.1, 0, 3, 0, 0, 0.93, 0.215], 0, [100, 'the size of your palm', 'بحجم راحة اليد']],
      ['beef-lean', 'meat', 'Lean beef, cooked', 'لحم بقر قليل الدهن مطبوخ', [190, 36.1, 0, 4, 0, 0, 1.37, 0.113], 0, [100, 'the size of your palm', 'بحجم راحة اليد']],
      ['beef-ground', 'meat', 'Ground beef, cooked', 'لحم بقر مفروم مطبوخ', [270, 25.8, 0, 17.8, 0, 0, 6.76, 0.188], 0, [85, '1 burger patty', 'قرص برجر']],
      ['grouper', 'food', 'Grouper (hamour), cooked', 'هامور مطبوخ', [118, 24.8, 0, 1.3, 0, 0, 0.3, 0.133], 0, [150, '1 fillet', 'شريحة فيليه']],
      ['tilapia', 'food', 'Tilapia, cooked', 'بلطي مطبوخ', [128, 26.2, 0, 2.7, 0, 0, 0.94, 0.14], 0, [90, '1 fillet', 'شريحة فيليه']],
      ['salmon', 'food', 'Salmon, cooked', 'سلمون مطبوخ', [206, 22.1, 0, 12.4, 0, 0, 2.4, 0.153], 0, [150, '1 fillet', 'شريحة فيليه']],
      ['egg-boiled', 'food', 'Boiled egg', 'بيض مسلوق', [155, 12.6, 1.1, 10.6, 0, 1.1, 3.27, 0.31], 0, [50, '1 large egg', 'بيضة كبيرة']],
      ['egg-fried', 'food', 'Fried egg', 'بيض مقلي', [196, 13.6, 0.8, 14.8, 0, 0.4, 4.32, 0.518], 0, [46, '1 large egg', 'بيضة كبيرة']],
    ]],
    [['Legumes', 'البقوليات'], [
      ['fava', 'food', 'Fava beans (foul), boiled', 'فول مسلوق', [110, 7.6, 19.7, 0.4, 5.4, 1.8, 0.07, 0.013], 100, [170, '1 cup', 'كوب']],
      ['lentils', 'food', 'Lentils, boiled', 'عدس مسلوق', [116, 9, 20.1, 0.4, 7.9, 1.8, 0.05, 0.005], 100, [200, '1 cup', 'كوب']],
      ['chickpeas', 'food', 'Chickpeas, boiled', 'حمص حب مسلوق', [164, 8.9, 27.4, 2.6, 7.6, 4.8, 0.27, 0.018], 100, [165, '1 cup', 'كوب']],
      ['kidney-beans', 'food', 'Kidney beans, boiled', 'فاصوليا حمراء مسلوقة', [127, 8.7, 22.8, 0.5, 6.4, 0.3, 0.07, 0.003], 100, [175, '1 cup', 'كوب']],
    ]],
    [['Vegetables', 'الخضار'], [
      ['tomato', 'food', 'Tomato', 'طماطم', [18, 0.9, 3.9, 0.2, 1.2, 2.6, 0.03, 0.013], 100, [120, '1 medium', 'حبة متوسطة']],
      ['cucumber', 'food', 'Cucumber', 'خيار', [15, 0.7, 3.6, 0.1, 0.5, 1.7, 0.04, 0.005], 100, [100, '1 small', 'حبة صغيرة']],
      ['lettuce', 'food', 'Lettuce', 'خس', [17, 1.2, 3.3, 0.3, 2.1, 1.2, 0.04, 0.02], 100, [50, '1 cup, shredded', 'كوب مقطّع']],
      ['onion', 'food', 'Onion', 'بصل', [40, 1.1, 9.3, 0.1, 1.7, 4.2, 0.04, 0.01], 100, [110, '1 medium', 'حبة متوسطة']],
      ['carrot', 'food', 'Carrot', 'جزر', [41, 0.9, 9.6, 0.2, 2.8, 4.7, 0.03, 0.173], 100, [60, '1 medium', 'حبة متوسطة']],
      ['pepper', 'food', 'Green pepper', 'فلفل أخضر حلو', [20, 0.9, 4.6, 0.2, 1.7, 2.4, 0.06, 0.008], 100, [120, '1 medium', 'حبة متوسطة']],
      ['eggplant', 'food', 'Eggplant, cooked', 'باذنجان مطبوخ', [35, 0.8, 8.7, 0.2, 2.5, 3.2, 0.04, 0.003], 100, [100, '1 cup', 'كوب']],
      ['zucchini', 'food', 'Zucchini, cooked', 'كوسا مطبوخة', [15, 1.1, 2.7, 0.4, 1, 1.7, 0.07, 0.008], 100, [180, '1 cup', 'كوب']],
      ['okra', 'food', 'Okra, cooked', 'بامية مطبوخة', [22, 1.9, 4.5, 0.2, 2.5, 2.4, 0.05, 0.015], 100, [160, '1 cup', 'كوب']],
      ['spinach', 'food', 'Spinach, cooked', 'سبانخ مطبوخة', [23, 3, 3.8, 0.3, 2.4, 0.4, 0.04, 0.175], 100, [180, '1 cup', 'كوب']],
      ['broccoli', 'food', 'Broccoli, cooked', 'بروكلي مطبوخ', [35, 2.4, 7.2, 0.4, 3.3, 1.4, 0.08, 0.103], 100, [155, '1 cup', 'كوب']],
      ['potato-boiled', 'food', 'Potato, boiled', 'بطاطس مسلوقة', [86, 1.7, 20, 0.1, 1.8, 0.9, 0.03, 0.013], 0, [170, '1 medium', 'حبة متوسطة']],
      ['potato-baked', 'food', 'Potato, baked', 'بطاطس مشوية بالفرن', [93, 2.5, 21.2, 0.1, 2.2, 1.2, 0.03, 0.025], 0, [170, '1 medium', 'حبة متوسطة']],
      ['fries', 'food', 'French fries, salted', 'بطاطس مقلية مملحة', [312, 3.4, 41.4, 14.7, 3.8, 0.3, 2.34, 0.525], 0, [115, '1 medium serving', 'حصة متوسطة']],
    ]],
    [['Fruit', 'الفواكه'], [
      ['dates', 'food', 'Dates', 'تمر', [282, 2.5, 75, 0.4, 8, 63.4, 0.03, 0.005], 100, [24, '3 small dates', '3 تمرات صغيرة']],
      ['banana', 'food', 'Banana', 'موز', [89, 1.1, 22.8, 0.3, 2.6, 12.2, 0.11, 0.003], 100, [120, '1 medium', 'حبة متوسطة']],
      ['apple', 'food', 'Apple', 'تفاح', [52, 0.3, 13.8, 0.2, 2.4, 10.4, 0.03, 0.003], 100, [180, '1 medium', 'حبة متوسطة']],
      ['orange', 'food', 'Orange', 'برتقال', [47, 0.9, 11.8, 0.1, 2.4, 9.4, 0.02, 0], 100, [130, '1 medium', 'حبة متوسطة']],
      ['grapes', 'food', 'Grapes', 'عنب', [69, 0.7, 18.1, 0.2, 0.9, 15.5, 0.05, 0.005], 100, [150, '1 cup', 'كوب']],
      ['watermelon', 'food', 'Watermelon', 'بطيخ', [30, 0.6, 7.6, 0.2, 0.4, 6.2, 0.02, 0.003], 100, [150, '1 cup, cubed', 'كوب مكعبات']],
      ['mango', 'food', 'Mango', 'مانجو', [60, 0.8, 15, 0.4, 1.6, 13.7, 0.09, 0.003], 100, [165, '1 cup, cubed', 'كوب مكعبات']],
      ['strawberries', 'food', 'Strawberries', 'فراولة', [32, 0.7, 7.7, 0.3, 2, 4.9, 0.02, 0.003], 100, [150, '1 cup', 'كوب']],
    ]],
    [['Dairy', 'الألبان'], [
      ['yogurt', 'food', 'Plain yogurt, full fat', 'زبادي كامل الدسم', [61, 3.5, 4.7, 3.3, 0, 4.7, 2.1, 0.115], 0, [170, '1 small tub', 'علبة صغيرة']],
      ['feta', 'cheese', 'Feta cheese', 'جبن فيتا', [265, 14.2, 3.9, 21.5, 0, 0, 13.3, 2.848], 0, [30, '1 slice', 'شريحة']],
      ['milk', 'drink', 'Milk, full fat', 'حليب كامل الدسم', [61, 3.2, 4.8, 3.3, 0, 5.1, 1.87, 0.108], 0, [240, '1 cup', 'كوب']],
    ]],
    [['Oils, nuts and additions', 'الزيوت والمكسرات والإضافات'], [
      ['olive-oil', 'fat', 'Olive oil', 'زيت زيتون', [884, 0, 0, 100, 0, 0, 13.81, 0.005], 100, [14, '1 tablespoon', 'ملعقة طعام']],
      ['sunflower-oil', 'fat', 'Sunflower oil', 'زيت دوار الشمس', [884, 0, 0, 100, 0, 0, 10.3, 0], 0, [14, '1 tablespoon', 'ملعقة طعام']],
      ['ghee', 'fat', 'Ghee', 'سمن', [900, 0, 0, 100, 0, 0, 60, 0], 0, [13, '1 tablespoon', 'ملعقة طعام']],
      ['butter', 'fat', 'Butter, unsalted', 'زبدة غير مملحة', [717, 0.9, 0.1, 81.1, 0, 0.1, 50.49, 0.028], 0, [14, '1 tablespoon', 'ملعقة طعام']],
      ['tahini', 'fat', 'Tahini', 'طحينة', [595, 17, 21.2, 53.8, 9.3, 0.5, 7.53, 0.288], 0, [15, '1 tablespoon', 'ملعقة طعام']],
      ['almonds', 'fat', 'Almonds', 'لوز', [579, 21.2, 21.6, 49.9, 12.5, 4.4, 3.8, 0.003], 0, [28, '1 small handful', 'حفنة صغيرة']],
      ['walnuts', 'fat', 'Walnuts', 'جوز', [654, 15.2, 13.7, 65.2, 6.7, 2.6, 6.13, 0.005], 0, [28, '1 small handful', 'حفنة صغيرة']],
      ['salt', 'food', 'Salt', 'ملح', [0, 0, 0, 0, 0, 0, 0, 100], 0, [1.5, 'a quarter teaspoon', 'ربع ملعقة شاي']],
      ['sugar', 'food', 'Sugar', 'سكر', [387, 0, 100, 0, 0, 99.8, 0, 0.003], 0, [4, '1 teaspoon', 'ملعقة شاي']],
      ['honey', 'food', 'Honey', 'عسل', [304, 0.3, 82.4, 0, 0.2, 82.1, 0, 0.01], 0, [21, '1 tablespoon', 'ملعقة طعام']],
    ]],
    [['Drinks', 'المشروبات'], [
      ['water', 'water', 'Water', 'ماء', [0, 0, 0, 0, 0, 0, 0, 0], 0, [240, '1 cup', 'كوب']],
      ['tea', 'drink', 'Tea, no sugar', 'شاي بلا سكر', [1, 0, 0.3, 0, 0, 0, 0, 0.008], 0, [240, '1 cup', 'كوب']],
      ['coffee', 'drink', 'Coffee, no sugar', 'قهوة بلا سكر', [1, 0.1, 0, 0, 0, 0, 0, 0.005], 0, [240, '1 cup', 'كوب']],
      ['orange-juice', 'drink', 'Fresh orange juice', 'عصير برتقال طازج', [45, 0.7, 10.4, 0.2, 0.2, 8.4, 0.02, 0.003], 100, [240, '1 cup', 'كوب']],
    ]],
  ];
})(window);
