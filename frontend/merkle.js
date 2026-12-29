(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("ethers"));
  } else {
    root.CertiMerkle = factory(root.ethers);
  }
})(typeof self !== "undefined" ? self : this, function (ethers) {
  const { keccak256, concat } = ethers;

  function hashBytes(bytes) {
    return keccak256(bytes);
  }

  function leafOf(docHash) {
    return keccak256(docHash);
  }

  function hashPair(a, b) {
    return a.toLowerCase() <= b.toLowerCase()
      ? keccak256(concat([a, b]))
      : keccak256(concat([b, a]));
  }

  function buildTree(docHashes) {
    if (!docHashes.length) throw new Error("Liste vide : aucun document.");
    const unique = new Set(docHashes.map((h) => h.toLowerCase()));
    if (unique.size !== docHashes.length) throw new Error("Deux documents identiques dans le lot.");

    const levels = [docHashes.map(leafOf)];
    while (levels[levels.length - 1].length > 1) {
      const cur = levels[levels.length - 1];
      const next = [];
      for (let i = 0; i < cur.length; i += 2) {
        next.push(i + 1 < cur.length ? hashPair(cur[i], cur[i + 1]) : cur[i]);
      }
      levels.push(next);
    }
    return { root: levels[levels.length - 1][0], levels, docHashes };
  }

  function getProof(tree, index) {
    const proof = [];
    let i = index;
    for (let l = 0; l < tree.levels.length - 1; l++) {
      const sibling = i % 2 === 0 ? i + 1 : i - 1;
      if (sibling < tree.levels[l].length) proof.push(tree.levels[l][sibling]);
      i = Math.floor(i / 2);
    }
    return proof;
  }

  function verifyProof(docHash, proof, root) {
    let h = leafOf(docHash);
    for (const p of proof) h = hashPair(h, p);
    return h.toLowerCase() === root.toLowerCase();
  }

  return { hashBytes, leafOf, buildTree, getProof, verifyProof };
});
