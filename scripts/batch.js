const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
const M = require("../frontend/merkle.js");

async function main() {
  const { ethers, network } = hre;
  const dir = path.resolve(process.env.DIR || "samples/promotion-2026");
  const label = process.env.LABEL || "Promotion SSIR 2026";
  const dep = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "deployments", `${network.name}.json`), "utf8"));

  const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".pdf")).sort();
  if (!files.length) throw new Error(`Aucun PDF dans ${dir}`);

  const docHashes = files.map((f) => M.hashBytes(fs.readFileSync(path.join(dir, f))));
  const tree = M.buildTree(docHashes);

  const certi = await ethers.getContractAt("CertiChain", dep.address);
  const tx = await certi.issueBatch(tree.root, files.length, label);
  const rcpt = await tx.wait();
  console.log(`Lot "${label}" enregistré : ${files.length} diplômes, racine ${tree.root}`);
  console.log(`Transaction ${rcpt.hash} | gaz utilisé : ${rcpt.gasUsed}`);

  const proofs = {
    contract: dep.address,
    chainId: dep.chainId,
    root: tree.root,
    label,
    count: files.length,
    diplomes: files.map((f, i) => ({ file: f, docHash: docHashes[i], proof: M.getProof(tree, i) })),
  };
  const out = path.join(path.dirname(dir), `proofs-${path.basename(dir)}.json`);
  fs.writeFileSync(out, JSON.stringify(proofs, null, 2));
  console.log(`Preuves écrites dans ${path.relative(process.cwd(), out)}`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
