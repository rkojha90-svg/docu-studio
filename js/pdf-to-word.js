/* PDF to Word (.docx) Converter Module — Clean Layout, Smart Tables, Paragraph Merge & OCR Mode */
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
  const textQualityBadge = document.getElementById("p2wQualityBadge");
  const previewContent = document.getElementById("p2wPreviewContent");
  const convertBtn = document.getElementById("p2wConvertBtn");

  const modeSel = document.getElementById("p2wMode");
  const exactFormatCb = document.getElementById("p2wExactFormat");
  const ocrLangSel = document.getElementById("p2wOcrLang");
  const ocrLangField = document.getElementById("p2wOcrField");
  const autoTablesCb = document.getElementById("p2wAutoTables");
  const mergeLinesCb = document.getElementById("p2wMergeLines");
  const pageBreaksCb = document.getElementById("p2wPageBreaks");
  const scaleSel = document.getElementById("p2wImageScale");
  const scaleField = document.getElementById("p2wScaleField");

  let currentPdfBytes = null;
  let currentFileName = "document.pdf";
  let parsedPages = []; // [{ pageNum, width, height, lines, medianSize, minX, maxX, garbled }]

  const isLocalServer =
    window.location.protocol === "http:" &&
    (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost");

  function syncModeUi() {
    const exact = exactFormatCb && exactFormatCb.checked;
    if (exact) {
      modeSel.value = "visual";
      modeSel.disabled = true;
    } else {
      modeSel.disabled = false;
    }
    const mode = modeSel.value;
    if (scaleField) scaleField.classList.toggle("hidden", mode === "smart");
    if (ocrLangField) ocrLangField.classList.toggle("hidden", mode !== "ocr");
  }
  modeSel.addEventListener("change", syncModeUi);
  if (exactFormatCb) exactFormatCb.addEventListener("change", syncModeUi);
  syncModeUi();

  // Sanitize ligatures and illegal XML 1.0 characters so Word (.docx) opens cleanly every time
  function cleanPdfText(str) {
    return String(str || "")
      .replace(/\uFB00/g, "ff")
      .replace(/\uFB01/g, "fi")
      .replace(/\uFB02/g, "fl")
      .replace(/\uFB03/g, "ffi")
      .replace(/\uFB04/g, "ffl")
      .replace(/\u00A0/g, " ")
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFE\uFFFF]/g, "");
  }

  function isTextGarbled(text) {
    if (!text || text.length < 8) return false;
    const weird = (text.match(/[\uFFFD\uE000-\uF8FF]/g) || []).length;
    return weird / text.length > 0.15;
  }

  function isPunctuationLeading(str) {
    return /^[,.;:!?\)\]\}\u2019\u201D%]+/.test(str);
  }

  function isOpeningBracketTrailing(str) {
    return /[\(\[\{\u2018\u201C]+$/.test(str);
  }

  async function extractAllPages(pdf) {
    const pages = [];
    const allFontSizes = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      setBusy(true, `Analyzing PDF page ${p} of ${pdf.numPages}...`, Math.round((p / pdf.numPages) * 100));
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const styles = tc.styles || {};

      const rawItems = [];
      for (const it of tc.items) {
        const cleaned = cleanPdfText(it.str);
        if (!cleaned || !cleaned.trim()) continue;
        // Transform PDF coordinates into top-down display coordinates (handles 90/180/270 rotated PDFs)
        const tx = window.pdfjsLib.Util.transform(vp.transform, it.transform);
        const x = tx[4];
        const y = tx[5];
        const size = Math.max(
          6,
          Math.min(
            72,
            Math.round((Math.hypot(tx[0], tx[1]) || Math.hypot(it.transform[0], it.transform[1]) || it.height || 11) * 10) / 10
          )
        );
        const fontDesc = `${it.fontName || ""} ${(styles[it.fontName] && styles[it.fontName].fontFamily) || ""}`;
        const bold = /bold|black|heavy|semibold/i.test(fontDesc);
        const italic = /italic|oblique/i.test(fontDesc);
        const width = Math.max(0, Math.abs(it.width || 0));
        allFontSizes.push(size);
        rawItems.push({ x, y, width, size, str: cleaned, bold, italic });
      }

      // Sort top-to-bottom (y ascending in viewport space), then left-to-right (x ascending)
      rawItems.sort((a, b) => a.y - b.y || a.x - b.x);

      // Group into horizontal lines
      const lines = [];
      for (const item of rawItems) {
        const tol = Math.max(3.2, item.size * 0.42);
        let line = lines.find((l) => Math.abs(l.y - item.y) <= tol);
        if (!line) {
          line = { y: item.y, size: item.size, items: [] };
          lines.push(line);
        }
        line.items.push(item);
        line.size = Math.max(line.size, item.size);
      }

      let minX = vp.width;
      let maxX = 0;

      for (const line of lines) {
        line.items.sort((a, b) => a.x - b.x);
        const cells = [];
        let curCell = null;

        for (const it of line.items) {
          minX = Math.min(minX, it.x);
          maxX = Math.max(maxX, it.x + it.width);

          if (!curCell) {
            curCell = { x: it.x, endX: it.x + it.width, runs: [{ ...it, gapBefore: 0 }] };
          } else {
            const gap = it.x - curCell.endX;
            const colSplitThresh = Math.max(22, it.size * 2.2);
            if (gap > colSplitThresh) {
              cells.push(curCell);
              curCell = { x: it.x, endX: it.x + it.width, runs: [{ ...it, gapBefore: 0 }] };
            } else {
              curCell.runs.push({ ...it, gapBefore: gap });
              curCell.endX = Math.max(curCell.endX, it.x + it.width);
            }
          }
        }
        if (curCell) cells.push(curCell);

        line.cells = cells;
        line.startX = cells.length ? cells[0].x : 0;
        line.endX = cells.length ? cells[cells.length - 1].endX : 0;
        line.text = cells.map((c) => joinRunsAsString(c.runs)).join("   ").trim();
      }

      const nonEmptyLines = lines.filter((l) => l.text.length > 0);
      const joinedPageTxt = nonEmptyLines.map((l) => l.text).join("\n");
      pages.push({
        pageNum: p,
        width: vp.width,
        height: vp.height,
        lines: nonEmptyLines,
        minX,
        maxX,
        garbled: isTextGarbled(joinedPageTxt),
      });
    }

    allFontSizes.sort((a, b) => a - b);
    const medianSize = allFontSizes.length ? allFontSizes[Math.floor(allFontSizes.length / 2)] : 11;
    pages.forEach((pg) => (pg.medianSize = medianSize));
    return pages;
  }

  function joinRunsAsString(runs) {
    let out = "";
    for (let i = 0; i < runs.length; i++) {
      const r = runs[i];
      const s = r.str;
      if (i > 0) {
        const prev = out;
        const needGapSpace = r.gapBefore > Math.max(1.8, r.size * 0.16);
        const alreadySpaced = /\s$/.test(prev) || /^\s/.test(s);
        if (needGapSpace && !alreadySpaced && !isPunctuationLeading(s) && !isOpeningBracketTrailing(prev)) {
          out += " ";
        }
      }
      out += s;
    }
    return out.replace(/[ \t]+/g, " ").trim();
  }

  function makeTextRuns(runs, fontSizePt, docxLib) {
    const { TextRun } = docxLib;
    const out = [];
    let builtText = "";
    const halfPts = Math.max(16, Math.min(56, Math.round(fontSizePt * 2)));

    for (let i = 0; i < runs.length; i++) {
      const r = runs[i];
      let chunk = r.str;
      if (i > 0) {
        const needGapSpace = r.gapBefore > Math.max(1.8, r.size * 0.16);
        const alreadySpaced = /\s$/.test(builtText) || /^\s/.test(chunk);
        if (needGapSpace && !alreadySpaced && !isPunctuationLeading(chunk) && !isOpeningBracketTrailing(builtText)) {
          chunk = " " + chunk;
        }
      }
      builtText += chunk;
      // Merge consecutive runs with identical style to produce cleaner Word XML
      const prevRun = out[out.length - 1];
      if (prevRun && prevRun._bold === r.bold && prevRun._italic === r.italic) {
        prevRun._text += chunk;
      } else {
        out.push({ _text: chunk, _bold: r.bold, _italic: r.italic });
      }
    }

    return out.map(
      (part) =>
        new TextRun({
          text: part._text,
          bold: Boolean(part._bold),
          italics: Boolean(part._italic),
          size: halfPts,
        })
    );
  }

  function renderPreview(pages) {
    if (!pages.length) return;
    const totalLines = pages.reduce((acc, p) => acc + p.lines.length, 0);
    const hasGarbled = pages.some((p) => p.garbled);

    if (textQualityBadge) {
      if (totalLines === 0) {
        textQualityBadge.textContent = "Scanned / Image PDF — Try OCR Mode!";
        modeSel.value = "ocr";
        syncModeUi();
      } else if (hasGarbled) {
        textQualityBadge.textContent = "Custom Font Detected — OCR or Visual Recommended";
      } else {
        textQualityBadge.textContent = "Clean Selectable Text ✓";
      }
    }

    const html = pages
      .slice(0, 8)
      .map((pg) => {
        const body = pg.lines.length
          ? pg.lines.map((l) => `<div>${escapeHtml(l.text)}</div>`).join("")
          : "<em>(No selectable text — switch to OCR Mode for editable text, or Visual Mode)</em>";
        return `<div class="doc-page-block"><div class="doc-page-label">Page ${pg.pageNum}</div>${body}</div>`;
      })
      .join("");
    const extra = pages.length > 8 ? `<div class="hint">Showing first 8 of ${pages.length} pages in preview...</div>` : "";
    previewContent.innerHTML = html + extra;
  }

  async function handleFiles(files) {
    const file = files.find((f) => f.name.toLowerCase().endsWith(".pdf") || f.type === "application/pdf");
    if (!file) {
      showToast("Please select a valid PDF file.", "error");
      return;
    }
    setBusy(true, "Reading PDF structure...", 5);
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
      canvas,
      bytes: new Uint8Array(await blob.arrayBuffer()),
      width: canvas.width,
      height: canvas.height,
    };
  }

  // Check if consecutive multi-cell lines actually share aligned columns (prevents false tables!)
  function clusterTableColumns(tableLines) {
    const colCenters = [];
    for (const tl of tableLines) {
      for (const c of tl.cells) {
        const existing = colCenters.find((cx) => Math.abs(cx.mean - c.x) <= 22);
        if (!existing) {
          colCenters.push({ sum: c.x, count: 1, mean: c.x });
        } else {
          existing.sum += c.x;
          existing.count += 1;
          existing.mean = existing.sum / existing.count;
        }
      }
    }
    colCenters.sort((a, b) => a.mean - b.mean);
    // Require at least 2 columns and >= 2 aligned hits to qualify as a true table
    const validCols = colCenters.filter((c) => c.count >= 2).map((c) => c.mean);
    return validCols.length >= 2 ? validCols : null;
  }

  function detectLineAlignment(line, pageWidth, docxLib) {
    const { AlignmentType } = docxLib;
    if (!AlignmentType || !pageWidth) return undefined;
    const mid = (line.startX + line.endX) / 2;
    const leftMargin = line.startX;
    const rightMargin = pageWidth - line.endX;
    if (Math.abs(mid - pageWidth / 2) <= 22 && leftMargin > 70 && rightMargin > 70) {
      return AlignmentType.CENTER;
    }
    if (rightMargin <= 75 && leftMargin > pageWidth * 0.48) {
      return AlignmentType.RIGHT;
    }
    return AlignmentType.LEFT;
  }

  function buildSmartBlocksForPage(pg, docxLib) {
    const { Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle } = docxLib;
    const blocks = [];
    const lines = pg.lines;
    const med = pg.medianSize || 11;
    const useTables = !autoTablesCb || autoTablesCb.checked;
    const mergeWrapped = !mergeLinesCb || mergeLinesCb.checked;
    const pageSpan = Math.max(200, (pg.maxX || pg.width) - (pg.minX || 40));

    let i = 0;
    while (i < lines.length) {
      // 1. Table Detection (strict column alignment)
      if (useTables && lines[i].cells.length >= 2) {
        const tableLines = [];
        let j = i;
        while (j < lines.length && lines[j].cells.length >= 2) {
          tableLines.push(lines[j]);
          j++;
        }
        const colCenters = tableLines.length >= 2 ? clusterTableColumns(tableLines) : null;
        if (colCenters && colCenters.length >= 2) {
          const colCount = colCenters.length;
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
              if (buckets[bestIdx].length) {
                buckets[bestIdx].push({ str: " ", gapBefore: 0, size: tl.size, bold: false, italic: false });
              }
              buckets[bestIdx].push(...c.runs);
            }
            return new TableRow({
              children: buckets.map(
                (runs) =>
                  new TableCell({
                    width: { size: Math.floor(100 / colCount), type: WidthType.PERCENTAGE },
                    children: [
                      new Paragraph({
                        children: runs.length ? makeTextRuns(runs, tl.size, docxLib) : [new TextRun("")],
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
          i = j;
          continue;
        }
      }

      const line = lines[i];
      const txt = line.text.trim();

      const flattenLineRuns = (ln) =>
        ln.cells.flatMap((c, idx) =>
          idx === 0 ? c.runs : [{ str: "   ", gapBefore: 0, size: ln.size, bold: false, italic: false }, ...c.runs]
        );

      const isHeading1 = line.size >= med * 1.45;
      const isHeading2 = !isHeading1 && line.size >= med * 1.2;
      const isBullet = /^[\u2022\-\*•▪◦]\s+/.test(txt);

      if (isHeading1) {
        blocks.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            alignment: detectLineAlignment(line, pg.width, docxLib),
            spacing: { before: 180, after: 80 },
            children: makeTextRuns(flattenLineRuns(line), line.size, docxLib),
          })
        );
        i++;
        continue;
      }

      if (isHeading2) {
        blocks.push(
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            alignment: detectLineAlignment(line, pg.width, docxLib),
            spacing: { before: 140, after: 60 },
            children: makeTextRuns(flattenLineRuns(line), line.size, docxLib),
          })
        );
        i++;
        continue;
      }

      if (isBullet) {
        const cleaned = txt.replace(/^[\u2022\-\*•▪◦]\s+/, "");
        blocks.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 60 },
            children: [new TextRun({ text: cleaned, size: Math.round(line.size * 2) })],
          })
        );
        i++;
        continue;
      }

      // 2. Paragraph Line Reconstruction: merge wrapped lines that belong to the same paragraph
      const mergedRuns = [...flattenLineRuns(line)];
      let prev = line;
      let k = i + 1;

      if (mergeWrapped && line.cells.length === 1) {
        while (k < lines.length) {
          const nxt = lines[k];
          const nxtTxt = nxt.text.trim();
          const dy = nxt.y - prev.y;
          const prevTxt = prev.text.trim();
          const sameSize = Math.abs(nxt.size - prev.size) <= 1.5;
          const sameLeft = Math.abs(nxt.startX - line.startX) <= 18;
          const tightSpacing = dy > 0 && dy <= Math.max(20, prev.size * 1.95);
          const nextIsSpecial =
            nxt.size >= med * 1.2 ||
            nxt.cells.length >= 2 ||
            /^[\u2022\-\*•▪◦]\s+/.test(nxtTxt);
          const prevLooksComplete = /[.!?:]$/.test(prevTxt) && (prev.endX - prev.startX) < pageSpan * 0.72;

          if (!sameSize || !sameLeft || !tightSpacing || nextIsSpecial || prevLooksComplete) {
            break;
          }
          // Handle hyphenated word split across line break
          const lastRun = mergedRuns[mergedRuns.length - 1];
          if (lastRun && /[A-Za-z]-$/.test(lastRun.str)) {
            lastRun.str = lastRun.str.slice(0, -1);
            mergedRuns.push(...flattenLineRuns(nxt));
          } else {
            mergedRuns.push({ str: " ", gapBefore: 0, size: nxt.size, bold: false, italic: false }, ...flattenLineRuns(nxt));
          }
          prev = nxt;
          k++;
        }
      }

      blocks.push(
        new Paragraph({
          alignment: detectLineAlignment(line, pg.width, docxLib),
          spacing: { after: 110, line: 276 },
          children: makeTextRuns(mergedRuns, line.size, docxLib),
        })
      );
      i = k;
    }
    return blocks;
  }

  async function runOcrOnCanvas(canvas, langChoice) {
    const dataUrl = canvas.toDataURL("image/png");
    if (langChoice === "win" && isLocalServer) {
      const r = await fetch("/api/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl }),
      });
      const res = await r.json();
      if (res.ok) return cleanPdfText(res.text || "");
    }
    if (!window.Tesseract) throw new Error("Tesseract OCR not loaded.");
    const lang = langChoice === "tess-hin" ? "eng+hin" : "eng";
    const result = await window.Tesseract.recognize(dataUrl, lang);
    return cleanPdfText((result.data && result.data.text) || "");
  }

  convertBtn.addEventListener("click", async () => {
    if (!currentPdfBytes || !window.docx) return;
    const docxLib = window.docx;
    const { Document, Packer, Paragraph, TextRun, ImageRun, PageBreak } = docxLib;

    const exactLock = Boolean(exactFormatCb && exactFormatCb.checked);
    const mode = exactLock ? "visual" : modeSel.value;
    const keepBreaks = pageBreaksCb.checked;
    const scale = exactLock ? Math.max(2.2, parseFloat(scaleSel.value) || 2.2) : (parseFloat(scaleSel.value) || 2);
    const ocrLang = ocrLangSel ? ocrLangSel.value : "tess-eng";

    setBusy(true, exactLock ? "Locking exact PDF layout into Word..." : "Converting PDF to Word (.docx)...", 2);
    try {
      const pdf = await getPdfDocument(currentPdfBytes.slice());

      if (exactLock) {
        const sections = [];
        for (let p = 1; p <= pdf.numPages; p++) {
          setBusy(true, `Preserving exact layout page ${p} of ${pdf.numPages}...`, Math.round((p / pdf.numPages) * 100));
          const pageObj = await pdf.getPage(p);
          const vp1 = pageObj.getViewport({ scale: 1 });
          const img = await renderPageToPngBuffer(pdf, p, scale);
          // Exact PDF page points -> Word 96-DPI pixels (1 pt = 96/72 px) & twips (1 pt = 20 twips)
          const pxW = Math.max(100, Math.round((vp1.width * 96) / 72));
          const pxH = Math.max(100, Math.round((vp1.height * 96) / 72));
          sections.push({
            properties: {
              page: {
                size: {
                  width: Math.max(2000, Math.round(vp1.width * 20)),
                  height: Math.max(2000, Math.round(vp1.height * 20)),
                },
                margin: { top: 0, right: 0, bottom: 0, left: 0 },
              },
            },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0 },
                children: [
                  new ImageRun({
                    data: img.bytes,
                    transformation: { width: pxW, height: pxH },
                  }),
                ],
              }),
            ],
          });
        }
        const doc = new Document({ sections });
        const blob = await Packer.toBlob(doc);
        const outName = `${stripExt(currentFileName)}_exact.docx`;
        downloadBlob(blob, outName);
        showToast(`Saved ${outName} (100% Exact Format • ${formatBytes(blob.size)})`, "success");
        return;
      }

      const children = [];
      const firstW = (parsedPages[0] && parsedPages[0].width) || 595.28;
      const firstH = (parsedPages[0] && parsedPages[0].height) || 841.89;

      for (let p = 1; p <= pdf.numPages; p++) {
        setBusy(
          true,
          mode === "ocr"
            ? `Running OCR on page ${p} of ${pdf.numPages}...`
            : `Building Word page ${p} of ${pdf.numPages}...`,
          Math.round((p / pdf.numPages) * 100)
        );
        const pgData = parsedPages[p - 1];

        if (mode === "ocr") {
          const rendered = await renderPageToPngBuffer(pdf, p, scale);
          const ocrText = await runOcrOnCanvas(rendered.canvas, ocrLang);
          const ocrLines = ocrText.split(/\r?\n/);
          ocrLines.forEach((ln) => {
            children.push(
              new Paragraph({
                spacing: { after: 90 },
                children: [new TextRun({ text: ln, size: 22 })],
              })
            );
          });
        } else if (mode === "visual" || !pgData || pgData.lines.length === 0) {
          const img = await renderPageToPngBuffer(pdf, p, scale);
          const ratio = Math.min(1, 680 / img.width, 930 / img.height);
          children.push(
            new Paragraph({
              children: [
                new ImageRun({
                  data: img.bytes,
                  transformation: {
                    width: Math.max(40, Math.round(img.width * ratio)),
                    height: Math.max(40, Math.round(img.height * ratio)),
                  },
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
        sections: [
          {
            properties: {
              page: {
                size: {
                  width: Math.max(2000, Math.round(firstW * 20)),
                  height: Math.max(2000, Math.round(firstH * 20)),
                },
                margin: { top: 720, right: 720, bottom: 720, left: 720 },
              },
            },
            children,
          },
        ],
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
