const HERO_PLATES = [
  {
    id: "looking",
    index: "01",
    marginaliaLeft: "Journey",
    marginaliaSub: "Alt. title: Reflection",
    posterTitle: "Looking",
    posterMark: "*",
    marginaliaRight: "*Looking for self",
    marginaliaDate: "01 / 03",
    image: "/images/editorial/ep-hero-character.png?v=2",
    artworkVariant: "character",
    imageAlt:
      "Minimalist black ink figure leaning upside-down across a delicate sweeping horizon line, raising one open hand and reaching downward with the other on warm butter-cream paper.",
    thought:
      "Pause beside an ordinary morning before habit turns the room invisible.",
    themeLabel: "Mind & Thoughts",
    themeHref: "/topic/mind-thoughts",
  },
  {
    id: "perspective",
    index: "02",
    marginaliaLeft: "Journey",
    marginaliaSub: "Inspiration",
    posterTitle: "Perspective",
    posterMark: "",
    marginaliaRight: "Searching for ideas",
    marginaliaDate: "02 / 03",
    image: "/images/editorial/ep-poster-perspective.jpg",
    imageAlt:
      "Two giant black ink silhouette hands framing a small contemplative seated figure beside a floating vermilion thought cloud on butter-cream paper.",
    thought:
      "Change the frame you hold around a problem and the entire horizon shifts.",
    themeLabel: "Choices & Freedom",
    themeHref: "/topic/choices-freedom",
  },
  {
    id: "stillness",
    index: "03",
    marginaliaLeft: "Journey",
    marginaliaSub: "Daily Weight",
    posterTitle: "Stillness",
    posterMark: "*",
    marginaliaRight: "*unhurried time",
    marginaliaDate: "03 / 03",
    image: "/images/editorial/ep-poster-stillness.jpg",
    imageAlt:
      "Minimalist black ink figure leaning calmly across a thin curved horizon line beside a floating vermilion cloud on butter-cream paper.",
    thought:
      "Rest is not the absence of purpose; it is where honest attention returns.",
    themeLabel: "Happiness & Emotions",
    themeHref: "/topic/happiness-emotions",
  },
];

const DAILY_QUESTIONS = [
  {
    index: "01",
    question: "Why do ordinary mornings hold our clearest thoughts?",
    invitation: "Attention, perception & the hidden architecture of daily habits",
    topicLabel: "Mind & Thoughts",
    href: "/topic/mind-thoughts",
    accent: "ink",
    motif: "labyrinth",
  },
  {
    index: "02",
    question: "What makes a choice truly ours when every path costs another?",
    invitation: "Freedom, hesitation & the quiet courage of commitment",
    topicLabel: "Choices & Freedom",
    href: "/topic/choices-freedom",
    accent: "vermilion",
    motif: "doorway",
  },
  {
    index: "03",
    question: "How do two people ever really understand one another?",
    invitation: "Listening, empathy & the fragile bridges between solitudes",
    topicLabel: "Relationships & People",
    href: "/topic/relationships-people",
    accent: "ink",
    motif: "bridge",
  },
  {
    index: "04",
    question: "Who are you when nobody is keeping score?",
    invitation: "Solitude, selfhood & the quiet weight of inner measure",
    topicLabel: "Self & Identity",
    href: "/topic/self-identity",
    accent: "vermilion",
    motif: "mirror",
  },
];

const PHILOSOPHY_ATLAS = {
  branches: [
    {
      code: "I",
      name: "Ethics & The Good Life",
      everydayQuestion: "How should we live with integrity and care?",
      href: "/topic/success-society",
    },
    {
      code: "II",
      name: "Phenomenology & Mind",
      everydayQuestion: "How does attention shape what we notice?",
      href: "/topic/mind-thoughts",
    },
    {
      code: "III",
      name: "Existentialism & Freedom",
      everydayQuestion: "How do we choose when nothing is guaranteed?",
      href: "/topic/choices-freedom",
    },
    {
      code: "IV",
      name: "Identity & Selfhood",
      everydayQuestion: "What endures as we quietly change over time?",
      href: "/topic/self-identity",
    },
  ],
  thinkers: [
    {
      name: "Marcus Aurelius",
      school: "Stoicism",
      era: "121–180 CE",
      everydayIdea: "Distinguish what rests in your control from the noise outside it.",
      href: "/search?q=stoicism",
    },
    {
      name: "Simone de Beauvoir",
      school: "Existentialism",
      era: "1908–1986",
      everydayIdea: "Freedom only becomes real when placed in service of concrete commitments.",
      href: "/search?q=freedom",
    },
    {
      name: "Maurice Merleau-Ponty",
      school: "Phenomenology",
      era: "1908–1961",
      everydayIdea: "Look again at familiar rooms before habit makes them invisible.",
      href: "/search?q=perception",
    },
    {
      name: "Zhuangzi",
      school: "Classical Daoism",
      era: "c. 369–286 BCE",
      everydayIdea: "Soften rigid certainty and move with the grain of ordinary life.",
      href: "/search?q=daoism",
    },
    {
      name: "Martha Nussbaum",
      school: "Ethics of Care & Flourishing",
      era: "b. 1947",
      everydayIdea: "Measure a society by the human dignity and imagination it makes possible.",
      href: "/search?q=society",
    },
    {
      name: "Aristotle",
      school: "Virtue Ethics",
      era: "384–322 BCE",
      everydayIdea: "Character is shaped through small daily practices and true friendship.",
      href: "/search?q=friendship",
    },
  ],
};

const EDITORIAL_COLLECTIONS = [
  {
    folio: "Collection 01",
    title: "Quiet Mornings & Unhurried Time",
    description:
      "Essays on reclaiming attention, slowing the internal clock, and discovering joy inside ordinary hours.",
    image: "/images/editorial/ep-poster-stillness.jpg",
    imageAlt: "Black ink silhouette leaning calmly over a thin horizon line beside a vermilion cloud.",
    href: "/topic/happiness-emotions",
    linkLabel: "Read collection",
  },
  {
    folio: "Collection 02",
    title: "Perspective & Everyday Choice",
    description:
      "Reflections on seeing familiar dilemmas through fresh frames, freedom, and quiet commitment.",
    image: "/images/editorial/ep-poster-perspective.jpg",
    imageAlt: "Two black ink hands framing a contemplative seated silhouette beside a vermilion cloud.",
    href: "/topic/choices-freedom",
    linkLabel: "Read collection",
  },
  {
    folio: "Collection 03",
    title: "Looking Inward & Selfhood",
    description:
      "Meditations on perception, solitude, identity, and who we become when nobody is watching.",
    image: "/images/editorial/ep-poster-reflection.jpg",
    imageAlt: "Black ink silhouette kneeling above water ripples beneath a vermilion starburst sun.",
    href: "/topic/self-identity",
    linkLabel: "Read collection",
  },
];

module.exports = {
  HERO_PLATES,
  DAILY_QUESTIONS,
  PHILOSOPHY_ATLAS,
  EDITORIAL_COLLECTIONS,
};
