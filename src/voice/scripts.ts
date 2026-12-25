/** Teleprompter text that ships with the app. Luca edits his copy in Chef Studio; that copy is kept in the database. */
type Words = { en: string; it: string };

/** Keys are scene ids: see scenes.ts. */
export const CARBONARA: Record<string, Words> = {
  'recipe-page': {
    en: "Ciao! I am Chef Luca. Today we make Spaghetti alla Carbonara. Let's start cooking by putting all our ingredients on the counter. Let's go!",
    it: 'Ciao! Sono lo Chef Luca. Oggi facciamo gli Spaghetti alla Carbonara. Cominciamo mettendo tutti gli ingredienti sul piano di lavoro. Andiamo!',
  },
  welcome: {
    en: "Ciao, bella gente! Welcome to The Sound of Love.\nI'm Luca, and today we're going to prepare an authentic Italian Carbonara.\nAre you ready? Andiamo!",
    it: 'Ciao, bella gente! Benvenuti a The Sound of Love.\nSono Luca, e oggi prepariamo una vera Carbonara italiana.\nSiete pronti? Andiamo!',
  },
  prepare: {
    en: "Let's prepare our ingredients. Spaghetti, guanciale, Pecorino Romano, eggs and black pepper.\nAnd please, no cream! We're making a real Carbonara!",
    it: 'Prepariamo i nostri ingredienti. Spaghetti, guanciale, Pecorino Romano, uova e pepe nero.\nE per favore, niente panna! Facciamo una vera Carbonara!',
  },
  'cut-guanciale': {
    en: 'Take your guanciale and cut it into small strips.\nRemember, guanciale, not bacon! Trust me, it makes all the difference.',
    it: 'Prendete il guanciale e tagliatelo a listarelle.\nRicordate: guanciale, non bacon! Fidatevi, fa tutta la differenza.',
  },
  'crisp-guanciale': {
    en: "Place the guanciale in a cold pan and slowly increase the heat.\nLet it release its beautiful fat until it's golden and crispy.\nListen to that sound!",
    it: 'Mettete il guanciale in una padella fredda e alzate il fuoco piano piano.\nLasciate che sciolga il suo bel grasso, finché è dorato e croccante.\nSentite che suono!',
  },
  'mix-eggs': {
    en: 'Mix your egg yolks with grated Pecorino Romano and freshly ground black pepper.\nWe want a beautiful, smooth and creamy mixture.',
    it: 'Mescolate i tuorli con il Pecorino Romano grattugiato e il pepe nero macinato fresco.\nVogliamo una crema bella, liscia e vellutata.',
  },
  'cook-pasta': {
    en: "Cook your spaghetti until al dente.\nAnd remember, save some pasta water. That's our liquid gold!",
    it: "Cuocete gli spaghetti al dente.\nE ricordate: tenete da parte un po' di acqua di cottura. È il nostro oro liquido!",
  },
  emulsify: {
    en: "Now comes the magic! Turn off the heat, add your egg mixture and gently toss everything together.\nAdd a little pasta water and listen carefully.\nThat's the sound of love!",
    it: "Adesso arriva la magia! Spegnete il fuoco, aggiungete la crema di uova e mantecate tutto con delicatezza.\nUn po' di acqua di cottura, e ascoltate bene.\nQuesto è il suono dell'amore!",
  },
  serve: {
    en: 'Mamma mia! Look at this beautiful Carbonara!\nFinish with Pecorino and black pepper.\nMade with passion, served with love.\nBuon appetito!',
    it: 'Mamma mia! Guardate che bella Carbonara!\nFinite con Pecorino e pepe nero.\nFatta con passione, servita con amore.\nBuon appetito!',
  },
  conclusion: {
    en: "Thank you for cooking with me today.\nCall everybody to the table, because Carbonara does not wait!\nCiao, and see you soon in my kitchen.",
    it: 'Grazie di aver cucinato con me oggi.\nChiamate tutti a tavola, perché la Carbonara non aspetta!\nCiao, e a presto nella mia cucina.',
  },
  'ingredient-spaghetti': {
    en: 'Spaghetti is the Roman classic for Carbonara. Cook it al dente, and save a cup of starchy pasta water. That water makes the sauce silky.',
    it: "Gli spaghetti sono il classico romano per la Carbonara. Cuoceteli al dente e tenete da parte una tazza di acqua di cottura. È l'acqua che rende la salsa vellutata.",
  },
  'ingredient-guanciale': {
    en: "Guanciale gives real Carbonara its silky fat. Use pancetta if you can't find it, but never smoked bacon!",
    it: 'Il guanciale dà alla vera Carbonara il suo grasso morbido. Se non lo trovate usate la pancetta, ma mai il bacon affumicato!',
  },
  'ingredient-egg-yolks': {
    en: 'The extra yolk makes the sauce creamy without any cream. Let it come to room temperature, so it blends smoothly.',
    it: 'Il tuorlo in più rende la salsa cremosa senza panna. Portatelo a temperatura ambiente, così si amalgama bene.',
  },
  'ingredient-whole-egg': {
    en: 'For two, one whole egg and one yolk. For every other friend at the table, one more whole egg. No milk and no cream!',
    it: 'Per due, un uovo intero e un tuorlo. Per ogni amico in più a tavola, un altro uovo intero. Niente latte e niente panna!',
  },
  'ingredient-pecorino-romano': {
    en: 'Pecorino Romano is salty and sharp, the true Roman cheese. Parmigiano can stand in, but then use a little less salt.',
    it: "Il Pecorino Romano è sapido e deciso, il vero formaggio romano. Potete usare il Parmigiano, ma allora mettete un po' meno sale.",
  },
  'ingredient-black-pepper': {
    en: 'Toast whole peppercorns if you can, then grind them generously. In Carbonara you should really taste the pepper.',
    it: 'Se potete, tostate il pepe in grani e poi macinatelo con generosità. Nella Carbonara il pepe si deve sentire.',
  },
  'ingredient-white-wine': {
    en: 'A dry white wine from Lazio, like a Frascati, is lovely with Carbonara. Serve it cold. It goes in the glass, not in the pan!',
    it: 'Un bianco secco del Lazio, come un Frascati, è perfetto con la Carbonara. Servitelo freddo. Va nel bicchiere, non in padella!',
  },
  'tip-1': {
    en: 'Take the pan off the heat before adding the eggs, so they turn creamy, not scrambled.',
    it: 'Togliete la padella dal fuoco prima di aggiungere le uova, così diventano una crema e non una frittata.',
  },
  'tip-2': {
    en: 'Guanciale is traditional. Pancetta is the usual substitute.',
    it: 'La tradizione vuole il guanciale. La pancetta è il sostituto più comune.',
  },
  'common-mistakes': {
    en: 'The most common mistake? Eggs on a hot flame. They scramble!\nAnd the second one is cream. In Carbonara, never.',
    it: "L'errore più comune? Le uova sul fuoco acceso. Diventano una frittata!\nE il secondo è la panna. Nella Carbonara, mai.",
  },
  substitutions: {
    en: 'No guanciale? Use pancetta, never smoked bacon.\nNo Pecorino? Parmigiano works, with a little less salt.',
    it: "Niente guanciale? Usate la pancetta, mai il bacon affumicato.\nNiente Pecorino? Va bene il Parmigiano, con un po' meno sale.",
  },
};

/** Said when a visitor gets something right in Practice, for every recipe. */
export const CHEERS: Words[] = [
  { en: "Bravissimo! You're cooking like an Italian!", it: 'Bravissimo! Cucini come un vero italiano!' },
  { en: 'Perfetto! Just like that. Keep going!', it: 'Perfetto! Proprio così. Continua!' },
  { en: 'Mamma mia, that looks good already!', it: 'Mamma mia, è già bellissimo!' },
];
