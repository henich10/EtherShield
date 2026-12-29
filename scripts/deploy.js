const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const { ethers, network, artifacts } = hre;
  const [deployer] = await ethers.getSigners();
  console.log(`Réseau : ${network.name} | déployeur (admin + émetteur) : ${deployer.address}`);

  const certi = await (await ethers.getContractFactory("CertiChain")).deploy(deployer.address);
  await certi.waitForDeployment();
  const address = await certi.getAddress();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  console.log(`CertiChain déployé à : ${address} (chainId ${chainId})`);

  const rpcUrl =
    network.name === "sepolia"
      ? process.env.PUBLIC_SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com"
      : "http://127.0.0.1:8545";

  const { abi } = await artifacts.readArtifact("CertiChain");
  const info = { network: network.name, address, chainId, rpcUrl, deployer: deployer.address };

  fs.mkdirSync(path.join(__dirname, "..", "deployments"), { recursive: true });
  fs.writeFileSync(
    path.join(__dirname, "..", "deployments", `${network.name}.json`),
    JSON.stringify({ ...info, abi }, null, 2)
  );
  fs.writeFileSync(
    path.join(__dirname, "..", "frontend", "config.js"),
    `window.CERTICHAIN = ${JSON.stringify({ ...info, abi }, null, 2)};\n`
  );
  console.log("Fichiers écrits : deployments/" + network.name + ".json et frontend/config.js");
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
