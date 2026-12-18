/* PDF to Word (.docx) Converter Module */
(function () {
  "use strict";

  const {
    getPdfDocument,
    readFileAsArrayBuffer,
    setBusy,
    showToast,
    downloadBlob,
    stripExt,
    wireDropzone,
    escapeHtml,
    formatBytes,
  } = window.DocuApp;

  const fileInput = document.getElementById("p2wFileInput");
  const dropzone = document.getElementById("p2wDropzone");
  const previewWrap = document.getElementById("p2wPreviewWrap");
  const fileInfoEl = document.getElementById("p2wFileInfo");
  const pageCountEl = document.getElementById("p2wPageCount");
  const previewContent = document.getElementById("p2wPreviewContent");
  const convertBtn = document.getElementById("p2wConvertBtn");

  const modeSel = document.getElementById("p2wMode");
  const pageBreaksCb = document.getElementById("p2wPageBreaks");
  const scaleSel = document.getElementById("p2wImageScale");
  const scaleField = document.getElementById("p2wScaleField");

  let currentPdfBytes = null;
  let currentFileName = "document.pdf";
  let parsedPages = []; // [{ pageNum, lines, medianSize }]

  function syncModeUi() {
    scaleField.style.opacity = modeSel.value === "visual" ? "1" : "0.55";
  }
  modeSel.addEventListener("change", syncModeUi);
  syncModeUi();

  async function handleFiles(files) {
    const file = files.find((f) => f.name.toLowerCase().endsWith(".pdf") || f.type === "application/pdf");
    if (!file) {
      showToast("Please select a valid PDF file.", "error");
      return;
    }
    setBusy(true, "Reading PDF structure...");
    try {
      const buf = await readFileAsArrayBuffer(file);
      currentPdfBytes = new Uint8Array(buf);
      currentFileName = file.name;
      const pdf = await getPdfDocument(currentPdfBytes.slice());
      parsedPages = await extractAllPages(pdf);

      fileInfoEl.textContent = file.name;
      pageCountEl.textContent = `${pdf.numPages} page${pdf.numPages === 1 ? "" : "s"}`;
      renderPreview(parsedPages);

      dropzone.classList.add("hidden");
      previewWrap.classList.remove("hidden");
      convertBtn.disabled = false;
      showToast(`Loaded PDF (${pdf.numPages} pages)`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Failed to read PDF: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  fileInput.addEventListener("change", () => {
    if (fileInput.files.length) handleFiles(Array.from(fileInput.files));
    fileInput.value = "";
  });
  wireDropzone(dropzone, handleFiles);
  window.DocuApp.pdfToWordLoadHook = (file) => handleFiles([file]);

  async function extractAllPages(pdf) {
    const pages = [];
    const allFontSizes = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const styles = tc.styles || {};

      const rawItems = tc.items
        .filter((it) => it.str && it.str.trim().length > 0)
        .map((it) => {
          const x = it.transform[4];
          const y = it.transform[5];
          const size = Math.max(6, Math.round((Math.hypot(it.transform[0], it.transform[1]) || it.height || 11) * 10) / 10);
          const fontDesc = `${it.fontName || ""} ${(styles[it.fontName] && styles[it.fontName].fontFamily) || ""}`;
          const bold = /bold|black|heavy|semibold/i.test(fontDesc);
          const italic = /italic|oblique/i.test(fontDesc);
          allFontSizes.push(size);
          return { x, y, width: it.width || 0, size, str: it.str, bold, italic };
        });

      // Group into lines by Y descending
      rawItems.sort((a, b) => b.y - a.y || a.x - b.x);
      const lines = [];
      for (const item of rawItems) {
        const tol = Math.max(3, item.size * 0.45);
        let line = lines.find((l) => Math.abs(l.y - item.y) <= tol);
        if (!line) {
          line = { y: item.y, size: item.size, items: [] };
          lines.push(line);
        }
        line.items.push(item);
        line.size = Math.max(line.size, item.size);
      }

      // Split each line into column segments if wide gaps exist
      for (const line of lines) {
        line.items.sort((a, b) => a.x - b.x);
        const cells = [];
        let curCell = null;
        for (const it of line.items) {
          if (!curCell) {
            curCell = { x: it.x, endX: it.x + it.width, runs: [it] };
          } else {
            const gap = it.x - curCell.endX;
            if (gap > Math.max(18, it.size * 1.8)) {
              cells.push(curCell);
              curCell = { x: it.x, endX: it.x + it.width, runs: [it] };
            } else {
              curCell.runs.push(it);
              curCell.endX = Math.max(curCell.endX, it.x + it.width);
            }
          }
        }
        if (curCell) cells.push(curCell);
        line.cells = cells;
        line.text = cells.map((c) => c.runs.map((r) => r.str).join(" ").replace(/\s+/g, " ").trim()).join("   ");
      }

      pages.push({ pageNum: p, lines });
    }

    allFontSizes.sort((a, b) => a - b);
    const medianSize = allFontSizes.length ? allFontSizes[Math.floor(allFontSizes.length / 2)] : 11;
    pages.forEach((pg) => (pg.medianSize = medianSize));
    return pages;
  }

  function renderPreview(pages) {
    if (!pages.length) return;
    const html = pages
      .slice(0, 8)
      .map((pg) => {
        const body = pg.lines.length
          ? pg.lines.map((l) => `<div>${escapeHtml(l.text)}</div>`).join("")
          : "<em>(No selectable text detected on this page — will embed page image)</em>";
        return `<div class="doc-page-block"><div class="doc-page-label">Page ${pg.pageNum}</div>${body}</div>`;
      })
      .join("");
    const extra = pages.length > 8 ? `<div class="hint">Showing first 8 of ${pages.length} pages in preview...</div>` : "";
    previewContent.innerHTML = html + extra;
  }

  async function renderPageToPngBuffer(pdf, pageNum, scale) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
    return {
      bytes: new Uint8Array(await blob.arrayBuffer()),
      width: canvas.width,
      height: canvas.height,
    };
  }

  function makeTextRuns(runs, fontSizePt, docxLib) {
    const { TextRun } = docxLib;
    const out = [];
    runs.forEach((r, idx) => {
      const text = (idx > 0 ? " " : "") + r.str;
      out.push(
        new TextRun({
          text,
          bold: r.bold,
          italics: r.italic,
          size: Math.max(16, Math.min(56, Math.round(fontSizePt * 2))),
        })
      );
    });
    return out;
  }

  function buildSmartBlocksForPage(pg, docxLib) {
    const { Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle } = docxLib;
    const blocks = [];
    const lines = pg.lines;
    const med = pg.medianSize || 11;

    let i = 0;
    while (i < lines.length) {
      // Detect consecutive multi-cell lines -> Table
      if (lines[i].cells.length >= 2) {
        const tableLines = [];
        while (i < lines.length && lines[i].cells.length >= 2) {
          tableLines.push(lines[i]);
          i++;
        }
        if (tableLines.length >= 2) {
          // Cluster X positions across tableLines to align columns
          const colCenters = [];
          for (const tl of tableLines) {
            for (const c of tl.cells) {
              const existing = colCenters.find((cx) => Math.abs(cx - c.x) < 28);
              if (!existing) colCenters.push(c.x);
            }
          }
          colCenters.sort((a, b) => a - b);
          const colCount = Math.max(2, colCenters.length);

          const rows = tableLines.map((tl) => {
            const buckets = Array.from({ length: colCount }, () => []);
            for (const c of tl.cells) {
              let bestIdx = 0;
              let bestDist = Infinity;
              colCenters.forEach((cx, idx) => {
                const d = Math.abs(cx - c.x);
                if (d < bestDist) {
                  bestDist = d;
                  bestIdx = idx;
                }
              });
              buckets[bestIdx].push(...c.runs);
            }
            return new TableRow({
              children: buckets.map(
                (runs) =>
                  new TableCell({
                    width: { size: Math.floor(100 / colCount), type: WidthType.PERCENTAGE },
                    children: [
                      new Paragraph({
                        children: runs.length
                          ? makeTextRuns(runs, tl.size, docxLib)
                          : [new TextRun("")],
                      }),
                    ],
                  })
              ),
            });
          });

          blocks.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
                bottom: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
                left: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
                right: { style: BorderStyle.SINGLE, size: 1, color: "CBD5E1" },
                insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: "E2E8F0" },
                insideVertical: { style: BorderStyle.SINGLE, size: 1, color: "E2E8F0" },
              },
              rows,
            })
          );
          blocks.push(new Paragraph({ text: "" }));
          continue;
        } else {
          // Single 2-col line: fall back to paragraph
          i -= tableLines.length;
        }
      }

      const line = lines[i];
      const txt = line.text.trim();
      const allRuns = line.cells.flatMap((c, idx) =>
        idx === 0 ? c.runs : [{ str: "   ", bold: false, italic: false }, ...c.runs]
      );

      if (line.size >= med * 1.45) {
        blocks.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 180, after: 80 },
            children: makeTextRuns(allRuns, line.size, docxLib),
          })
        );
      } else if (line.size >= med * 1.2) {
        blocks.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 140, after: 60 },
            children: makeTextRuns(allRuns, line.size, docxLib),
          })
        );
      } else if (/^[\u2022\-\*•▪◦]\s+/.test(txt)) {
        const cleaned = txt.replace(/^[\u2022\-\*•▪◦]\s+/, "");
        blocks.push(
          new Paragraph({
            bullet: { level: 0 },
            children: [new TextRun({ text: cleaned, size: Math.round(line.size * 2) })],
          })
        );
      } else {
        blocks.push(
          new Paragraph({
            spacing: { after: 90 },
            children: makeTextRuns(allRuns, line.size, docxLib),
          })
        );
      }
      i++;
    }
    return blocks;
  }

  convertBtn.addEventListener("click", async () => {
    if (!currentPdfBytes || !window.docx) return;
    const docxLib = window.docx;
    const { Document, Packer, Paragraph, ImageRun, PageBreak } = docxLib;

    setBusy(true, "Converting PDF to Word (.docx)...");
    try {
      const pdf = await getPdfDocument(currentPdfBytes.slice());
      const mode = modeSel.value;
      const keepBreaks = pageBreaksCb.checked;
      const scale = parseFloat(scaleSel.value) || 2;
      const children = [];

      for (let p = 1; p <= pdf.numPages; p++) {
        setBusy(true, `Building Word page ${p} of ${pdf.numPages}...`);
        const pgData = parsedPages[p - 1];
        const needsVisual = mode === "visual" || !pgData || pgData.lines.length === 0;

        if (needsVisual) {
          const img = await renderPageToPngBuffer(pdf, p, scale);
          const maxW = 590;
          const ratio = Math.min(1, maxW / img.width);
          const targetW = Math.round(img.width * ratio);
          const targetH = Math.round(img.height * ratio);
          children.push(
            new Paragraph({
              children: [
                new ImageRun({
                  data: img.bytes,
                  transformation: { width: targetW, height: targetH },
                }),
              ],
            })
          );
        } else {
          children.push(...buildSmartBlocksForPage(pgData, docxLib));
        }

        if (keepBreaks && p < pdf.numPages) {
          children.push(new Paragraph({ children: [new PageBreak()] }));
        }
      }

      const doc = new Document({
        sections: [{ properties: {}, children }],
      });
      const blob = await Packer.toBlob(doc);
      const outName = `${stripExt(currentFileName)}.docx`;
      downloadBlob(blob, outName);
      showToast(`Converted to ${outName} (${formatBytes(blob.size)})`, "success");
    } catch (err) {
      console.error(err);
      showToast(`PDF → Word failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });
})();
