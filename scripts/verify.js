const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");
const M = require("../frontend/merkle.js");

const args = process.argv.slice(2);
const netIdx = args.indexOf("--network");
const network = netIdx >= 0 ? args.splice(netIdx, 2)[1] : "localhost";
const [pdfPath, proofsPath] = args;
if (!pdfPath) {
  console.error("Usage : node scripts/verify.js <fichier.pdf> [preuves.json] [--network localhost|sepolia]");
  process.exit(2);
}

(async () => {
  const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "deployments", `${network}.json`), "utf8"));
  const certi = new ethers.Contract(dep.address, dep.abi, new ethers.JsonRpcProvider(dep.rpcUrl));
  const docHash = M.hashBytes(fs.readFileSync(pdfPath));
  console.log(`Fichier   : ${pdfPath}\nEmpreinte : ${docHash}`);

  const NAMES = ["NON TROUVÉ (document non authentique)", "VALIDE", "RÉVOQUÉ"];
  let [status, issuer, issuedAt] = await certi.verify(docHash);

  if (status === 0n && proofsPath) {
    const p = JSON.parse(fs.readFileSync(proofsPath, "utf8"));
    const entry = p.diplomes.find((d) => d.docHash.toLowerCase() === docHash.toLowerCase());
    if (entry) [status, issuer, issuedAt] = await certi.verifyInBatch(docHash, entry.proof, p.root);
    else console.log("Ce fichier ne figure pas dans le fichier de preuves fourni.");
  }

  console.log(`Résultat  : ${NAMES[Number(status)]}`);
  if (status !== 0n) {
    console.log(`Émetteur  : ${issuer}\nDate      : ${new Date(Number(issuedAt) * 1000).toLocaleString("fr-FR")}`);
  }
  process.exitCode = status === 1n ? 0 : 1;
})().catch((e) => { console.error("Erreur :", e.shortMessage || e.message); process.exit(3); });
