export type ChefAnswer = {
  keywords: string[];
  answer: string;
};

/** Local sample answers. Swap `answerQuestion` in chefService to call an AI later. */
export const chefKnowledge: ChefAnswer[] = [
  {
    keywords: ['al dente', 'aldente', 'pasta done', 'when is the pasta'],
    answer: 'Taste a strand! It should be firm to the bite with a tiny bit of white in the center.',
  },
  {
    keywords: ['salt', 'how much salt', 'pasta water'],
    answer: 'Salt the water until it tastes like the sea. The pasta drinks that seasoning as it cooks.',
  },
  {
    keywords: ['ragù', 'ragu', 'bolognese', 'simmer'],
    answer: 'Keep the ragù at a bare simmer. A hard boil tightens the meat and dulls the sauce.',
  },
  {
    keywords: ['carbonara', 'cream', 'egg'],
    answer: 'Carbonara uses eggs, pecorino, and pasta water. Take the pan off the heat so the eggs stay creamy.',
  },
  {
    keywords: ['dough', 'roll', 'fresh pasta'],
    answer: 'Roll the dough into a thin sheet, about 1–2 mm. Rotate it and dust with flour so it does not stick.',
  },
  {
    keywords: ['soffritto'],
    answer: 'Cook onion, carrot, and celery gently in olive oil until soft and fragrant, before the meat goes in.',
  },
];

export const fallbackAnswer =
  'I can help with pasta, ragù, dough, and timing. Try asking when the pasta is al dente, or how long to simmer the ragù.';

export const sampleQuestion = 'How do I know when the pasta is al dente?';
export const sampleAnswer =
  'Taste a strand! It should be firm to the bite with a tiny bit of white in the center.';
