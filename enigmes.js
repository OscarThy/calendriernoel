export const NIVEAUX_CONFIG = {
  1: { max: 2000, min: 1000, tInfl: 60 },
  2: { max: 3500, min: 1500, tInfl: 120 },
  3: { max: 5000, min: 2250, tInfl: 180 }
};

export const ENIGMES = [
  {
    day: 1,
    level: 2,
    title: "Logique propositionnelle",
    lines: [
      "Si Alice n'aime pas Jordan, alors Brenda n'aime pas Dan.",
      "Si Brenda aime Jordan, alors Alice n'aime pas Jordan.",
      "Si Brenda n'aime pas Jordan, alors Brenda n'aime pas Dan.",
      "",
      "Brenda aime-t-elle Dan ? (Répondre par Oui ou Non)"
    ]
  },
  {
    day: 2,
    level: 1,
    title: "Calcul algébrique",
    lines: [
      "Calculer la valeur exacte de :",
      "",
      "101² - 91²"
    ]
  }
];

for (let d = 3; d <= 24; d++) {
  ENIGMES.push({
    day: d,
    level: ((d - 1) % 3) + 1,
    title: `Énigme du ${d} décembre`,
    lines: [`Énoncé mathématique du ${d} décembre.`]
  });
}