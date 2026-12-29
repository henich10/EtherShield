const fs = require("fs");
const path = require("path");
const { makePdf } = require("./lib-pdf");

const etudiants = [
  ["Amine Ben Salah", "SSIR-2026-001"],
  ["Sarra Trabelsi", "SSIR-2026-002"],
  ["Karim Mejri", "SSIR-2026-003"],
  ["Nour Gharbi", "SSIR-2026-004"],
  ["Yassine Jlassi", "SSIR-2026-005"],
];

const dir = path.join(__dirname, "..", "samples", "promotion-2026");
fs.mkdirSync(dir, { recursive: true });

for (const [nom, numero] of etudiants) {
  const pdf = makePdf({
    titre: "DIPLOME D'INGENIEUR",
    nom,
    formation: "Systemes et Securite Informatique et Reseaux (SSIR)",
    date: "15/07/2026",
    numero,
  });
  fs.writeFileSync(path.join(dir, `diplome_${numero}.pdf`), pdf);
}

const faux = makePdf({
  titre: "DIPLOME D'INGENIEUR",
  nom: "Pirate Informatique",
  formation: "Systemes et Securite Informatique et Reseaux (SSIR)",
  date: "15/07/2026",
  numero: "SSIR-2026-999",
});
fs.writeFileSync(path.join(__dirname, "..", "samples", "diplome_FALSIFIE.pdf"), faux);

console.log(`${etudiants.length} diplômes générés dans samples/promotion-2026/ + samples/diplome_FALSIFIE.pdf`);
