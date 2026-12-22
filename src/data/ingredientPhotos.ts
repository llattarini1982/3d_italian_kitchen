/** A real photo for an ingredient card. `credit` is required wherever the licence asks for it (CC BY). */
export type IngredientPhoto = { source: number; credit?: string };

/** Keyed by the ingredient's exact name in recipes.json. Ingredients without an entry show no photo. */
export const INGREDIENT_PHOTOS: Record<string, IngredientPhoto> = {
  // CC0: rawpixel.com/image/6020243
  Spaghetti: { source: require('../../assets/images/ingredients/spaghetti.jpg') },
  // CC BY 2.0: flickr.com/photos/58003213@N00/52116028389
  Guanciale: {
    source: require('../../assets/images/ingredients/guanciale.jpg'),
    credit: 'Guanciale by Key West Wedding Photography',
  },
  // CC0: rawpixel.com/image/5902122
  'Egg yolks': { source: require('../../assets/images/ingredients/egg-yolks.jpg') },
  // CC0: stocksnap.io/photo/brown-eggs-MGWWJDK49D
  'Whole egg': { source: require('../../assets/images/ingredients/whole-egg.jpg') },
  // CC BY 2.0: flickr.com/photos/9084427@N07/3465375856
  'Pecorino Romano': {
    source: require('../../assets/images/ingredients/pecorino-romano.jpg'),
    credit: 'Fave e Pecorino by Yellow.Cat',
  },
  // CC BY 2.0: flickr.com/photos/47592968@N00/4422070187
  'Black pepper': {
    source: require('../../assets/images/ingredients/black-pepper.jpg'),
    credit: 'Black Peppercorns by Ryan Snyder',
  },
};
