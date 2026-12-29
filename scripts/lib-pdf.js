function esc(s) {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, (c) => {
      const map = { "é": "\\351", "è": "\\350", "ê": "\\352", "à": "\\340", "ç": "\\347", "ô": "\\364", "î": "\\356", "û": "\\373", "É": "\\311" };
      return map[c] || "?";
    });
}

function makePdf({ titre, nom, formation, date, numero }) {
  const lines = [
    { t: "TEK-UP UNIVERSITY", size: 22, y: 740 },
    { t: titre, size: 30, y: 650 },
    { t: "Il est certifie que", size: 14, y: 570 },
    { t: nom, size: 26, y: 520 },
    { t: formation, size: 14, y: 470 },
    { t: "Delivre le " + date, size: 12, y: 420 },
    { t: "Numero : " + numero, size: 12, y: 395 },
  ];
  const content = lines
    .map((l) => `BT /F1 ${l.size} Tf 70 ${l.y} Td (${esc(l.t)}) Tj ET`)
    .join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => (out += String(o).padStart(10, "0") + " 00000 n \n"));
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

module.exports = { makePdf };
