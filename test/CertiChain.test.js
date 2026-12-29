const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const M = require("../frontend/merkle.js");

const Status = { NotFound: 0n, Valid: 1n, Revoked: 2n };
const fakePdf = (name) => ethers.toUtf8Bytes(`%PDF-1.4 diplôme de ${name}`);
const hashOf = (name) => M.hashBytes(fakePdf(name));

describe("CertiChain", function () {
  async function deploy() {
    const [admin, issuer2, stranger] = await ethers.getSigners();
    const certi = await (await ethers.getContractFactory("CertiChain")).deploy(admin.address);
    return { certi, admin, issuer2, stranger };
  }

  describe("Rôles et contrôle d'accès", function () {
    it("l'admin est aussi émetteur au déploiement", async function () {
      const { certi, admin } = await loadFixture(deploy);
      expect(await certi.hasRole(await certi.ISSUER_ROLE(), admin.address)).to.equal(true);
      expect(await certi.hasRole(await certi.DEFAULT_ADMIN_ROLE(), admin.address)).to.equal(true);
    });

    it("un inconnu ne peut ni enregistrer, ni révoquer", async function () {
      const { certi, stranger } = await loadFixture(deploy);
      const h = hashOf("Amine");
      await expect(certi.connect(stranger).issue(h)).to.be.revertedWithCustomError(
        certi, "AccessControlUnauthorizedAccount");
      await expect(certi.connect(stranger).issueBatch(h, 1, "x")).to.be.revertedWithCustomError(
        certi, "AccessControlUnauthorizedAccount");
      await expect(certi.connect(stranger).revoke(h)).to.be.revertedWithCustomError(
        certi, "AccessControlUnauthorizedAccount");
      await expect(certi.connect(stranger).revokeBatch(h)).to.be.revertedWithCustomError(
        certi, "AccessControlUnauthorizedAccount");
    });

    it("l'admin peut ajouter puis retirer un émetteur", async function () {
      const { certi, admin, issuer2 } = await loadFixture(deploy);
      const role = await certi.ISSUER_ROLE();
      await certi.connect(admin).grantRole(role, issuer2.address);
      await certi.connect(issuer2).issue(hashOf("Sarra"));
      await certi.connect(admin).revokeRole(role, issuer2.address);
      await expect(certi.connect(issuer2).issue(hashOf("Karim"))).to.be.reverted;
    });

    it("un émetteur simple ne peut pas nommer d'autres émetteurs", async function () {
      const { certi, admin, issuer2, stranger } = await loadFixture(deploy);
      const role = await certi.ISSUER_ROLE();
      await certi.connect(admin).grantRole(role, issuer2.address);
      await expect(certi.connect(issuer2).grantRole(role, stranger.address)).to.be.reverted;
    });
  });

  describe("Diplôme unitaire", function () {
    it("enregistre puis vérifie (valide)", async function () {
      const { certi, admin } = await loadFixture(deploy);
      const h = hashOf("Amine");
      await expect(certi.issue(h)).to.emit(certi, "DiplomaIssued").withArgs(h, admin.address);
      const [status, issuer, issuedAt] = await certi.verify(h);
      expect(status).to.equal(Status.Valid);
      expect(issuer).to.equal(admin.address);
      expect(issuedAt).to.be.gt(0n);
    });

    it("un document jamais enregistré est introuvable", async function () {
      const { certi } = await loadFixture(deploy);
      const [status] = await certi.verify(hashOf("Inconnu"));
      expect(status).to.equal(Status.NotFound);
    });

    it("un PDF modifié d'un seul octet n'est plus reconnu (falsification)", async function () {
      const { certi } = await loadFixture(deploy);
      const original = fakePdf("Amine");
      await certi.issue(M.hashBytes(original));
      const forged = Uint8Array.from(original);
      forged[forged.length - 1] ^= 1;
      expect((await certi.verify(M.hashBytes(original)))[0]).to.equal(Status.Valid);
      expect((await certi.verify(M.hashBytes(forged)))[0]).to.equal(Status.NotFound);
    });

    it("refuse les doublons et l'empreinte nulle", async function () {
      const { certi } = await loadFixture(deploy);
      const h = hashOf("Amine");
      await certi.issue(h);
      await expect(certi.issue(h)).to.be.revertedWithCustomError(certi, "AlreadyRegistered");
      await expect(certi.issue(ethers.ZeroHash)).to.be.revertedWithCustomError(certi, "EmptyHash");
    });

    it("révocation : statut Revoked, pas de double révocation", async function () {
      const { certi, admin } = await loadFixture(deploy);
      const h = hashOf("Amine");
      await certi.issue(h);
      await expect(certi.revoke(h)).to.emit(certi, "DiplomaRevoked").withArgs(h, admin.address);
      expect((await certi.verify(h))[0]).to.equal(Status.Revoked);
      await expect(certi.revoke(h)).to.be.revertedWithCustomError(certi, "AlreadyRevoked");
    });
  });

  describe("Lot (arbre de Merkle)", function () {
    const noms = ["Amine", "Sarra", "Karim", "Nour", "Yassine"];

    async function withBatch() {
      const base = await deploy();
      const hashes = noms.map(hashOf);
      const tree = M.buildTree(hashes);
      await base.certi.issueBatch(tree.root, hashes.length, "Promotion SSIR 2026");
      return { ...base, hashes, tree };
    }

    it("enregistre une promotion avec UNE seule racine", async function () {
      const { certi, tree } = await loadFixture(withBatch);
      const b = await certi.getBatch(tree.root);
      expect(b.count).to.equal(5n);
      expect(b.label).to.equal("Promotion SSIR 2026");
      expect(b.revoked).to.equal(false);
    });

    it("chaque diplôme du lot est vérifiable avec sa preuve", async function () {
      const { certi, hashes, tree } = await loadFixture(withBatch);
      for (let i = 0; i < hashes.length; i++) {
        const proof = M.getProof(tree, i);
        const [status] = await certi.verifyInBatch(hashes[i], proof, tree.root);
        expect(status, `diplôme ${noms[i]}`).to.equal(Status.Valid);
      }
    });

    it("un diplôme falsifié ou hors lot est rejeté", async function () {
      const { certi, hashes, tree } = await loadFixture(withBatch);
      const proof = M.getProof(tree, 0);
      expect((await certi.verifyInBatch(hashOf("Pirate"), proof, tree.root))[0]).to.equal(Status.NotFound);
      expect((await certi.verifyInBatch(hashes[0], M.getProof(tree, 1), tree.root))[0]).to.equal(Status.NotFound);
      expect((await certi.verifyInBatch(hashes[0], proof, ethers.id("autre")))[0]).to.equal(Status.NotFound);
    });

    it("un noeud interne ne peut pas passer pour un diplôme (seconde pré-image)", async function () {
      const { certi, tree } = await loadFixture(withBatch);
      const fakeDoc = tree.levels[1][0];
      const proof = [tree.levels[1][1], tree.levels[2][1]];
      expect((await certi.verifyInBatch(fakeDoc, proof, tree.root))[0]).to.equal(Status.NotFound);
    });

    it("révoquer un diplôme du lot n'affecte pas les autres", async function () {
      const { certi, hashes, tree } = await loadFixture(withBatch);
      await certi.revoke(hashes[2]);
      expect((await certi.verifyInBatch(hashes[2], M.getProof(tree, 2), tree.root))[0]).to.equal(Status.Revoked);
      expect((await certi.verifyInBatch(hashes[1], M.getProof(tree, 1), tree.root))[0]).to.equal(Status.Valid);
      await expect(certi.revoke(hashes[2])).to.be.revertedWithCustomError(certi, "AlreadyRevoked");
    });

    it("révoquer le lot entier invalide tous les diplômes", async function () {
      const { certi, hashes, tree } = await loadFixture(withBatch);
      await certi.revokeBatch(tree.root);
      for (let i = 0; i < hashes.length; i++) {
        expect((await certi.verifyInBatch(hashes[i], M.getProof(tree, i), tree.root))[0]).to.equal(Status.Revoked);
      }
      await expect(certi.revokeBatch(tree.root)).to.be.revertedWithCustomError(certi, "AlreadyRevoked");
      await expect(certi.revokeBatch(ethers.id("inconnu"))).to.be.revertedWithCustomError(certi, "NotRegistered");
    });

    it("refuse un lot en double ou une racine nulle", async function () {
      const { certi, tree } = await loadFixture(withBatch);
      await expect(certi.issueBatch(tree.root, 5, "bis")).to.be.revertedWithCustomError(certi, "AlreadyRegistered");
      await expect(certi.issueBatch(ethers.ZeroHash, 1, "x")).to.be.revertedWithCustomError(certi, "EmptyHash");
    });
  });

  describe("Bibliothèque Merkle JS == contrat Solidity (tailles 1 à 17)", function () {
    it("toutes les preuves générées en JS sont acceptées par le contrat", async function () {
      const { certi } = await loadFixture(deploy);
      for (let n = 1; n <= 17; n++) {
        const hashes = Array.from({ length: n }, (_, i) => hashOf(`etudiant-${n}-${i}`));
        const tree = M.buildTree(hashes);
        await certi.issueBatch(tree.root, n, `lot ${n}`);
        for (let i = 0; i < n; i++) {
          const proof = M.getProof(tree, i);
          expect(M.verifyProof(hashes[i], proof, tree.root)).to.equal(true);
          const [status] = await certi.verifyInBatch(hashes[i], proof, tree.root);
          expect(status, `n=${n} i=${i}`).to.equal(Status.Valid);
        }
      }
    });
  });

  describe("Coût en gaz (information pour le rapport)", function () {
    it("un lot coûte comme un seul diplôme", async function () {
      const { certi } = await loadFixture(deploy);
      const g1 = (await (await certi.issue(hashOf("seul"))).wait()).gasUsed;
      const hashes = Array.from({ length: 200 }, (_, i) => hashOf(`promo-${i}`));
      const tree = M.buildTree(hashes);
      const g200 = (await (await certi.issueBatch(tree.root, 200, "200 diplômes")).wait()).gasUsed;
      console.log(`        gaz : 1 diplôme unitaire = ${g1} | lot de 200 diplômes = ${g200}`);
      console.log(`        => unitaire x200 = ${g1 * 200n} gaz, lot = ${g200} gaz (x${(g1 * 200n) / g200} moins cher)`);
      expect(g200).to.be.lt(g1 * 5n);
    });
  });
});
