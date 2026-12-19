/* Quick Document, Application Letter & Bill/Invoice Maker -> PDF & Word (.docx) */
(function () {
  "use strict";

  const { setBusy, showToast, downloadBlob, formatBytes } = window.DocuApp;

  const tplSel = document.getElementById("ndTemplate");
  const titleInput = document.getElementById("ndTitle");
  const subInput = document.getElementById("ndSubtitle");
  const bodyInput = document.getElementById("ndBody");
  const footerInput = document.getElementById("ndFooter");
  const pdfBtn = document.getElementById("ndSavePdfBtn");
  const wordBtn = document.getElementById("ndSaveWordBtn");

  if (!tplSel || !titleInput || !bodyInput) return;

  const TEMPLATES = {
    notes: {
      title: "Meeting & Study Notes",
      sub: `Date: ${new Date().toLocaleDateString()}`,
      body: "1. Key Highlights:\n- All scanned and converted documents are stored cleanly offline.\n- Photos can be resized to 10KB+ for online applications.\n\n2. Action Items:\n- Review final PDF pages and sign before submitting.",
      footer: "Created with DocuStudio Pro",
    },
    letter: {
      title: "Leave / Formal Application",
      sub: `To: The Manager / Principal  |  Date: ${new Date().toLocaleDateString()}`,
      body: "Subject: Application for Leave / Official Request\n\nRespected Sir/Madam,\n\nI am writing to kindly request permission for leave from [Start Date] to [End Date] due to personal/family work. I will ensure all pending tasks are completed smoothly.\n\nThank you for your consideration.",
      footer: "Yours sincerely,\n[Your Name & Phone]",
    },
    invoice: {
      title: "TAX INVOICE / BILL",
      sub: `Invoice #INV-${Math.floor(1000 + Math.random() * 8999)}  |  Date: ${new Date().toLocaleDateString()}`,
      body: "Billed To: [Customer Name / Address]\n\nItem | Qty | Rate | Total\nDocument Scanning & Print | 10 | 20 | 200\nPassport Photo Sheet (24) | 1 | 100 | 100\nPDF Formatting Service | 1 | 150 | 150\n\nGrand Total: Rs. 450",
      footer: "Authorized Signatory",
    },
  };

  function loadTemplate(key) {
    const t = TEMPLATES[key] || TEMPLATES.notes;
    titleInput.value = t.title;
    subInput.value = t.sub;
    bodyInput.value = t.body;
    footerInput.value = t.footer;
  }

  tplSel.addEventListener("change", () => loadTemplate(tplSel.value));

  function sanitizeFilename(s) {
    return (s || "document").trim().replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "") || "document";
  }

  pdfBtn.addEventListener("click", () => {
    if (!window.jspdf) return;
    const title = (titleInput.value || "Document").trim();
    const sub = (subInput.value || "").trim();
    const body = (bodyInput.value || "").trim();
    const footer = (footerInput.value || "").trim();

    if (!title && !body) {
      showToast("Please write a title or content first.", "error");
      return;
    }

    setBusy(true, "Generating formatted PDF...");
    try {
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 18;
      let y = 22;

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(18);
      pdf.setTextColor(30, 41, 59);
      const titleLines = pdf.splitTextToSize(title, pageW - margin * 2);
      pdf.text(titleLines, margin, y);
      y += titleLines.length * 8 + 2;

      if (sub) {
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(10.5);
        pdf.setTextColor(100, 116, 139);
        const subLines = pdf.splitTextToSize(sub, pageW - margin * 2);
        pdf.text(subLines, margin, y);
        y += subLines.length * 5.5 + 3;
      }

      pdf.setDrawColor(203, 213, 225);
      pdf.line(margin, y, pageW - margin, y);
      y += 9;

      // Detect pipe-delimited table blocks for Invoice / structured tables
      const lines = body.split(/\r?\n/);
      let i = 0;
      while (i < lines.length) {
        if (lines[i].includes("|")) {
          const tableRows = [];
          while (i < lines.length && lines[i].includes("|")) {
            tableRows.push(lines[i].split("|").map((c) => c.trim()));
            i++;
          }
          if (tableRows.length >= 2 && pdf.autoTable) {
            pdf.autoTable({
              startY: y,
              head: [tableRows[0]],
              body: tableRows.slice(1),
              margin: { left: margin, right: margin },
              styles: { fontSize: 10, cellPadding: 4 },
              headStyles: { fillColor: [79, 70, 229], textColor: 255 },
            });
            y = (pdf.lastAutoTable && pdf.lastAutoTable.finalY ? pdf.lastAutoTable.finalY : y + 20) + 8;
            continue;
          } else {
            i -= tableRows.length;
          }
        }

        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(11.5);
        pdf.setTextColor(15, 23, 42);
        const text = lines[i];
        if (!text.trim()) {
          y += 5;
        } else {
          const wrapped = pdf.splitTextToSize(text, pageW - margin * 2);
          for (const wl of wrapped) {
            if (y > pageH - 25) {
              pdf.addPage();
              y = 20;
            }
            pdf.text(wl, margin, y);
            y += 6.2;
          }
        }
        i++;
      }

      if (footer) {
        if (y > pageH - 30) {
          pdf.addPage();
          y = 20;
        }
        y += 10;
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(10.5);
        pdf.setTextColor(71, 85, 105);
        const fLines = pdf.splitTextToSize(footer, pageW - margin * 2);
        pdf.text(fLines, margin, y);
      }

      const fname = `${sanitizeFilename(title)}.pdf`;
      downloadBlob(pdf.output("blob"), fname);
      showToast(`Saved ${fname}`, "success");
    } catch (err) {
      console.error(err);
      showToast(`PDF create failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });

  wordBtn.addEventListener("click", async () => {
    if (!window.docx) return;
    const title = (titleInput.value || "Document").trim();
    const sub = (subInput.value || "").trim();
    const body = (bodyInput.value || "").trim();
    const footer = (footerInput.value || "").trim();

    if (!title && !body) {
      showToast("Please write a title or content first.", "error");
      return;
    }

    setBusy(true, "Creating Word (.docx)...");
    try {
      const {
        Document,
        Packer,
        Paragraph,
        TextRun,
        HeadingLevel,
        Table,
        TableRow,
        TableCell,
        WidthType,
      } = window.docx;

      const children = [
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: [new TextRun({ text: title, bold: true })],
        }),
      ];
      if (sub) {
        children.push(
          new Paragraph({
            spacing: { after: 180 },
            children: [new TextRun({ text: sub, italics: true, color: "64748B", size: 22 })],
          })
        );
      }

      const lines = body.split(/\r?\n/);
      let i = 0;
      while (i < lines.length) {
        if (lines[i].includes("|")) {
          const tableRows = [];
          while (i < lines.length && lines[i].includes("|")) {
            tableRows.push(lines[i].split("|").map((c) => c.trim()));
            i++;
          }
          if (tableRows.length >= 2) {
            const cols = Math.max(1, ...tableRows.map((r) => r.length));
            children.push(
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: tableRows.map(
                  (row, rIdx) =>
                    new TableRow({
                      children: Array.from({ length: cols }, (_, cIdx) =>
                        new TableCell({
                          children: [
                            new Paragraph({
                              children: [
                                new TextRun({
                                  text: row[cIdx] || "",
                                  bold: rIdx === 0,
                                  size: 22,
                                }),
                              ],
                            }),
                          ],
                        })
                      ),
                    })
                ),
              })
            );
            children.push(new Paragraph({ text: "" }));
            continue;
          } else {
            i -= tableRows.length;
          }
        }
        children.push(
          new Paragraph({
            spacing: { after: 100 },
            children: [new TextRun({ text: lines[i], size: 24 })],
          })
        );
        i++;
      }

      if (footer) {
        footer.split(/\r?\n/).forEach((fl) => {
          children.push(
            new Paragraph({
              spacing: { before: 120 },
              children: [new TextRun({ text: fl, bold: true, size: 22 })],
            })
          );
        });
      }

      const doc = new Document({ sections: [{ properties: {}, children }] });
      const blob = await Packer.toBlob(doc);
      const fname = `${sanitizeFilename(title)}.docx`;
      downloadBlob(blob, fname);
      showToast(`Saved ${fname} (${formatBytes(blob.size)})`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Word export failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });
})();
