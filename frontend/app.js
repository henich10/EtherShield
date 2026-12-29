(function () {
  "use strict";
  const { ethers } = window;
  const M = window.CertiMerkle;
  const CFG = window.CERTICHAIN;
  const $ = (s) => document.querySelector(s);

  function el(tag, attrs, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") n.className = v;
      else n.setAttribute(k, v);
    }
    for (const c of children) n.append(c && c.nodeType ? c : document.createTextNode(c ?? ""));
    return n;
  }
  const readBytes = async (file) => new Uint8Array(await file.arrayBuffer());
  const fmtDate = (ts) => new Date(Number(ts) * 1000).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
  const setMsg = (node, text, kind) => { node.textContent = text; node.className = "msg" + (kind ? " " + kind : ""); };

  function revertName(e) {
    if (!e) return undefined;
    const direct = (e.revert && e.revert.name) || e.errorName;
    if (direct) return direct;
    if (!CFG) return undefined;
    const iface = new ethers.Interface(CFG.abi);
    const candidates = [e.data, e.error && e.error.data, e.info && e.info.error && e.info.error.data];
    for (const c of candidates) {
      const hex = typeof c === "string" ? c
        : c && typeof c.data === "string" ? c.data
        : c && c.originalError && typeof c.originalError.data === "string" ? c.originalError.data : null;
      if (hex && hex.startsWith("0x") && hex.length >= 10) {
        try { const parsed = iface.parseError(hex); if (parsed) return parsed.name; } catch (_) {  }
      }
    }
    return undefined;
  }

  function explain(e) {
    if (e && (e.code === "ACTION_REJECTED" || e.code === 4001)) return "Transaction refusée dans MetaMask.";
    const map = {
      AlreadyRegistered: "Ce document (ou ce lot) est déjà enregistré.",
      AccessControlUnauthorizedAccount: "Ce compte n’a pas le rôle d’émetteur.",
      AlreadyRevoked: "Déjà révoqué.",
      NotRegistered: "Ce lot n’existe pas sur la blockchain.",
      EmptyHash: "Empreinte vide.",
    };
    return map[revertName(e)] || (e && (e.shortMessage || e.message)) || String(e);
  }

  const tabs = { verify: [$("#tab-verify"), $("#panel-verify")], issuer: [$("#tab-issuer"), $("#panel-issuer")] };
  function showTab(name) {
    for (const [k, [btn, panel]] of Object.entries(tabs)) {
      btn.setAttribute("aria-selected", String(k === name));
      panel.hidden = k !== name;
    }
  }
  tabs.verify[0].addEventListener("click", () => showTab("verify"));
  tabs.issuer[0].addEventListener("click", () => showTab("issuer"));

  const footer = $("#net-info");
  if (window.CERTICHAIN_MISSING || !CFG) {
    footer.textContent = "Contrat non déployé : lancez « npm run deploy » puis rechargez la page.";
  } else {
    footer.textContent = `Contrat ${CFG.address} · réseau « ${CFG.network} » (chainId ${CFG.chainId})`;
  }
  const reader = () => new ethers.Contract(CFG.address, CFG.abi, new ethers.JsonRpcProvider(CFG.rpcUrl));

  function makeDrop(zone, input, onFiles) {
    zone.addEventListener("click", () => input.click());
    zone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    ["dragenter", "dragover"].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.add("over"); }));
    ["dragleave", "drop"].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.remove("over"); }));
    zone.addEventListener("drop", (e) => onFiles([...e.dataTransfer.files]));
    input.addEventListener("change", () => { onFiles([...input.files]); input.value = ""; });
  }

  const resultBox = $("#result");

  function renderResult({ tone, title, text, rows }) {
    const stampText = { valid: "Authentique", revoked: "Révoqué", invalid: "Non authentifié" }[tone];
    const stamp = el("div", { class: "stamp " + tone, "aria-hidden": "true" }, stampText);
    const dl = el("dl");
    for (const [k, v, mono] of rows || []) {
      dl.append(el("dt", {}, k), el("dd", mono ? { class: "mono" } : {}, v));
    }
    resultBox.replaceChildren(stamp, el("div", { class: "details" }, el("h3", {}, title), el("p", {}, text), dl));
    resultBox.hidden = false;
  }

  async function verifyFiles(files) {
    if (!CFG) return renderResult({ tone: "invalid", title: "Contrat introuvable", text: "Déployez d’abord le contrat (npm run deploy) puis rechargez la page." });

    const pdf = files.find((f) => /\.pdf$/i.test(f.name));
    const jsonFile = files.find((f) => /\.json$/i.test(f.name));
    if (!pdf) return renderResult({ tone: "invalid", title: "Aucun PDF reçu", text: "Déposez le diplôme au format PDF." });

    try {
      const docHash = M.hashBytes(await readBytes(pdf));
      const rows = [["Fichier", pdf.name], ["Empreinte", docHash, true]];
      const certi = reader();

      let [status, issuer, issuedAt] = await certi.verify(docHash);
      let mode = "Enregistrement unitaire";
      let batchLabel = null;
      let notInProofs = false;

      if (Number(status) === 0 && jsonFile) {
        const proofs = JSON.parse(await jsonFile.text());
        const entry = (proofs.diplomes || []).find((d) => d.docHash.toLowerCase() === docHash.toLowerCase());
        if (!entry) notInProofs = true;
        else {
          [status, issuer, issuedAt] = await certi.verifyInBatch(docHash, entry.proof, proofs.root);
          mode = "Lot (arbre de Merkle)";
          if (Number(status) !== 0) {
            batchLabel = (await certi.getBatch(proofs.root)).label;
            rows.push(["Racine du lot", proofs.root, true]);
          }
        }
      }

      status = Number(status);
      if (status !== 0) {
        rows.push(["Émetteur", issuer, true], ["Enregistré le", fmtDate(issuedAt)], ["Mode", mode]);
        if (batchLabel) rows.push(["Lot", batchLabel]);
      }

      if (status === 1) renderResult({ tone: "valid", title: "Diplôme authentique", text: "Cette empreinte a été enregistrée par l’université et n’a pas été révoquée. Le fichier n’a pas été modifié.", rows });
      else if (status === 2) renderResult({ tone: "revoked", title: "Diplôme révoqué", text: "Ce diplôme a bien été délivré, mais l’émetteur l’a annulé depuis.", rows });
      else {
        const hint = notInProofs
          ? "Ce PDF ne figure pas dans le fichier de preuves fourni."
          : jsonFile
          ? "Cette empreinte est inconnue de la blockchain."
          : "Aucune trace de ce fichier. S’il a été délivré dans une promotion, ajoutez aussi le fichier de preuves (.json). Sinon, le document a été modifié ou n’a jamais été enregistré.";
        renderResult({ tone: "invalid", title: "Authenticité non prouvée", text: hint, rows });
      }
    } catch (e) {
      renderResult({
        tone: "invalid", title: "Vérification impossible",
        text: "Impossible de lire la blockchain (" + explain(e) + "). Le nœud est-il démarré ? (npm run node)",
      });
    }
  }
  makeDrop($("#drop-verify"), $("#file-verify"), verifyFiles);

  let signer = null, writer = null;
  const walletStatus = $("#wallet-status");

  async function connect() {
    if (!CFG) return setMsg(walletStatus, "Contrat non déployé (npm run deploy).", "err");
    if (!window.ethereum) return setMsg(walletStatus, "MetaMask est introuvable : installez l’extension et ouvrez cette page via http://localhost:3000.", "err");
    try {
      const hexChain = "0x" + CFG.chainId.toString(16);
      await window.ethereum.request({ method: "eth_requestAccounts" });
      try {
        await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hexChain }] });
      } catch (err) {
        if (err.code === 4902 || (err.data && err.data.originalError && err.data.originalError.code === 4902)) {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [{ chainId: hexChain, chainName: "CertiChain (" + CFG.network + ")", rpcUrls: [CFG.rpcUrl], nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 } }],
          });
        } else throw err;
      }
      const provider = new ethers.BrowserProvider(window.ethereum);
      signer = await provider.getSigner();
      writer = new ethers.Contract(CFG.address, CFG.abi, signer);
      const addr = await signer.getAddress();
      const isIssuer = await writer.hasRole(await writer.ISSUER_ROLE(), addr);
      setMsg(walletStatus, `Connecté : ${addr} — ${isIssuer ? "compte émetteur autorisé." : "ce compte n’est pas autorisé à enregistrer des diplômes."}`, isIssuer ? "ok" : "err");
      refreshButtons();
    } catch (e) {
      setMsg(walletStatus, explain(e), "err");
    }
  }
  $("#btn-connect").addEventListener("click", connect);

  const state = { issueHash: null, batch: null, revokeHash: null, lastProofs: null };
  function refreshButtons() {
    $("#btn-issue").disabled = !(writer && state.issueHash);
    $("#btn-batch").disabled = !(writer && state.batch);
    $("#btn-revoke").disabled = !(writer && state.revokeHash);
  }

  $("#issue-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    state.issueHash = f ? M.hashBytes(await readBytes(f)) : null;
    const h = $("#issue-hash");
    h.hidden = !state.issueHash; h.textContent = state.issueHash ? "Empreinte : " + state.issueHash : "";
    setMsg($("#issue-msg"), "");
    refreshButtons();
  });
  $("#btn-issue").addEventListener("click", async () => {
    const msg = $("#issue-msg");
    try {
      setMsg(msg, "Signature dans MetaMask…");
      const tx = await writer.issue(state.issueHash);
      setMsg(msg, "Transaction envoyée, en attente de confirmation…");
      await tx.wait();
      setMsg(msg, "Diplôme enregistré. Transaction : " + tx.hash, "ok");
    } catch (e) { setMsg(msg, explain(e), "err"); }
  });

  $("#batch-files").addEventListener("change", async (e) => {
    const files = [...e.target.files];
    const info = $("#batch-info");
    if (!files.length) { state.batch = null; info.hidden = true; return refreshButtons(); }
    try {
      const hashes = [];
      for (const f of files) hashes.push(M.hashBytes(await readBytes(f)));
      const tree = M.buildTree(hashes);
      state.batch = { files, hashes, tree };
      info.hidden = false;
      info.textContent = `${files.length} diplôme(s). Racine de Merkle : ${tree.root}`;
      setMsg($("#batch-msg"), "");
    } catch (err) {
      state.batch = null; info.hidden = true; setMsg($("#batch-msg"), explain(err), "err");
    }
    $("#btn-proofs").hidden = true;
    refreshButtons();
  });
  $("#btn-batch").addEventListener("click", async () => {
    const msg = $("#batch-msg");
    const { files, hashes, tree } = state.batch;
    const label = $("#batch-label").value.trim() || "Lot sans nom";
    try {
      setMsg(msg, "Signature dans MetaMask…");
      const tx = await writer.issueBatch(tree.root, files.length, label);
      setMsg(msg, "Transaction envoyée, en attente de confirmation…");
      const rcpt = await tx.wait();
      state.lastProofs = {
        contract: CFG.address, chainId: CFG.chainId, root: tree.root, label, count: files.length,
        diplomes: files.map((f, i) => ({ file: f.name, docHash: hashes[i], proof: M.getProof(tree, i) })),
      };
      setMsg(msg, `Promotion enregistrée (${files.length} diplômes, ${rcpt.gasUsed} gaz). Téléchargez le fichier de preuves et remettez-le aux diplômés.`, "ok");
      $("#btn-proofs").hidden = false;
    } catch (e) { setMsg(msg, explain(e), "err"); }
  });
  $("#btn-proofs").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state.lastProofs, null, 2)], { type: "application/json" });
    const a = el("a", { href: URL.createObjectURL(blob), download: "preuves-" + state.lastProofs.label.replace(/\W+/g, "-").toLowerCase() + ".json" });
    document.body.append(a); a.click(); a.remove();
  });

  $("#revoke-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    state.revokeHash = f ? M.hashBytes(await readBytes(f)) : null;
    refreshButtons();
  });
  $("#btn-revoke").addEventListener("click", async () => {
    const msg = $("#revoke-msg");
    try {
      setMsg(msg, "Signature dans MetaMask…");
      const tx = await writer.revoke(state.revokeHash);
      await tx.wait();
      setMsg(msg, "Diplôme révoqué. Transaction : " + tx.hash, "ok");
    } catch (e) { setMsg(msg, explain(e), "err"); }
  });
  $("#btn-revoke-batch").addEventListener("click", async () => {
    const msg = $("#revoke-msg");
    const root = $("#revoke-root").value.trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(root)) return setMsg(msg, "La racine doit être une valeur hexadécimale de 64 caractères (0x…).", "err");
    if (!writer) return setMsg(msg, "Connectez d’abord MetaMask.", "err");
    try {
      setMsg(msg, "Signature dans MetaMask…");
      const tx = await writer.revokeBatch(root);
      await tx.wait();
      setMsg(msg, "Lot révoqué. Transaction : " + tx.hash, "ok");
    } catch (e) { setMsg(msg, explain(e), "err"); }
  });
})();
