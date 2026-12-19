/* PDF to Excel (.xlsx / .csv) Converter Module */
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
  } = window.DocuApp;

  const fileInput = document.getElementById("p2eFileInput");
  const dropzone = document.getElementById("p2eDropzone");
  const previewWrap = document.getElementById("p2ePreviewWrap");
  const fileInfoEl = document.getElementById("p2eFileInfo");
  const previewPageSel = document.getElementById("p2ePreviewPage");
  const tablePreview = document.getElementById("p2eTablePreview");
  const csvBtn = document.getElementById("p2eCsvBtn");
  const convertBtn = document.getElementById("p2eConvertBtn");

  const sheetModeSel = document.getElementById("p2eSheetMode");
  const rowTolInput = document.getElementById("p2eRowTol");
  const rowTolVal = document.getElementById("p2eRowTolVal");
  const colGapInput = document.getElementById("p2eColGap");
  const colGapVal = document.getElementById("p2eColGapVal");
  const autoNumbersCb = document.getElementById("p2eAutoNumbers");
  const keepColWidthsCb = document.getElementById("p2eKeepColWidths");

  let rawPageItems = []; // Array per page of [{ x, y, width, str }]
  let parsedMatrices = []; // Array per page of 2D arrays
  let currentFileName = "table.pdf";

  function maybeParseNumber(val) {
    if (!autoNumbersCb.checked) return val;
    const s = String(val).trim();
    if (!s) return "";
    // Match integer or decimal with optional thousand commas
    if (/^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(s)) {
      const n = Number(s.replace(/,/g, ""));
      if (!Number.isNaN(n) && Number.isFinite(n)) return n;
    }
    return s;
  }

  function buildPageMatrix(items, rowTol, colGap) {
    if (!items.length) return [];
    const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);

    // 1. Group into rows
    const rows = [];
    for (const it of sorted) {
      let row = rows.find((r) => Math.abs(r.y - it.y) <= rowTol);
      if (!row) {
        row = { y: it.y, items: [] };
        rows.push(row);
      }
      row.items.push(it);
    }

    // 2. Merge adjacent items within each row if gap < colGap
    const tokenizedRows = rows.map((r) => {
      r.items.sort((a, b) => a.x - b.x);
      const tokens = [];
      let cur = null;
      for (const it of r.items) {
        if (!cur) {
          cur = { x: it.x, endX: it.x + it.width, text: it.str };
        } else {
          const gap = it.x - cur.endX;
          if (gap <= colGap) {
            cur.text += (gap > 1.5 ? " " : "") + it.str;
            cur.endX = Math.max(cur.endX, it.x + it.width);
          } else {
            tokens.push({ x: cur.x, text: cur.text.replace(/\s+/g, " ").trim() });
            cur = { x: it.x, endX: it.x + it.width, text: it.str };
          }
        }
      }
      if (cur) {
        tokens.push({ x: cur.x, text: cur.text.replace(/\s+/g, " ").trim() });
      }
      return tokens.filter((t) => t.text.length > 0);
    }).filter((r) => r.length > 0);

    if (!tokenizedRows.length) return [];

    // 3. Cluster column X anchors across all rows
    const allX = [];
    tokenizedRows.forEach((r) => r.forEach((t) => allX.push(t.x)));
    allX.sort((a, b) => a - b);

    const anchorTol = Math.max(colGap, 15);
    const anchors = [];
    for (const x of allX) {
      const match = anchors.find((a) => Math.abs(a.mean - x) <= anchorTol);
      if (!match) {
        anchors.push({ sum: x, count: 1, mean: x });
      } else {
        match.sum += x;
        match.count += 1;
        match.mean = match.sum / match.count;
      }
    }
    anchors.sort((a, b) => a.mean - b.mean);

    // 4. Map each row's tokens onto column anchors
    const matrix = tokenizedRows.map((r) => {
      const rowArr = new Array(anchors.length).fill("");
      for (const t of r) {
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < anchors.length; i++) {
          const d = Math.abs(anchors[i].mean - t.x);
          if (d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        rowArr[bestIdx] = rowArr[bestIdx] ? `${rowArr[bestIdx]} ${t.text}` : t.text;
      }
      return rowArr.map(maybeParseNumber);
    });

    // 5. Remove completely empty columns
    const nonEmptyCols = [];
    for (let c = 0; c < anchors.length; c++) {
      if (matrix.some((row) => String(row[c]).trim() !== "")) {
        nonEmptyCols.push(c);
      }
    }
    return matrix.map((row) => nonEmptyCols.map((c) => row[c]));
  }

  function recomputeAndPreview() {
    if (!rawPageItems.length) return;
    const rowTol = Number(rowTolInput.value) || 4;
    const colGap = Number(colGapInput.value) || 14;
    parsedMatrices = rawPageItems.map((items) => buildPageMatrix(items, rowTol, colGap));
    renderPagePreview(Number(previewPageSel.value) || 0);
  }

  function renderPagePreview(pageIdx) {
    const matrix = parsedMatrices[pageIdx] || [];
    if (!matrix.length) {
      tablePreview.innerHTML = `<div style="padding:18px;" class="hint">No selectable table/text found on page ${pageIdx + 1}.</div>`;
      return;
    }
    const maxRows = Math.min(matrix.length, 150);
    let html = `<table class="data-table">`;
    html += `<thead><tr>${matrix[0].map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr></thead>`;
    html += `<tbody>`;
    for (let r = 1; r < maxRows; r++) {
      html += `<tr>${matrix[r].map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`;
    }
    html += `</tbody></table>`;
    if (matrix.length > maxRows) {
      html += `<div style="padding:10px;" class="hint">Showing first ${maxRows} of ${matrix.length} rows on this page.</div>`;
    }
    tablePreview.innerHTML = html;
  }

  rowTolInput.addEventListener("input", () => {
    rowTolVal.textContent = `${rowTolInput.value}px`;
    recomputeAndPreview();
  });
  colGapInput.addEventListener("input", () => {
    colGapVal.textContent = `${colGapInput.value}px`;
    recomputeAndPreview();
  });
  autoNumbersCb.addEventListener("change", recomputeAndPreview);
  previewPageSel.addEventListener("change", () => {
    renderPagePreview(Number(previewPageSel.value) || 0);
  });

  async function handleFiles(files) {
    const file = files.find((f) => f.name.toLowerCase().endsWith(".pdf") || f.type === "application/pdf");
    if (!file) {
      showToast("Please select a valid PDF file.", "error");
      return;
    }
    setBusy(true, "Extracting coordinates from PDF...");
    try {
      const buf = await readFileAsArrayBuffer(file);
      const pdf = await getPdfDocument(new Uint8Array(buf));
      currentFileName = file.name;
      rawPageItems = [];

      for (let p = 1; p <= pdf.numPages; p++) {
        setBusy(true, `Scanning page ${p} of ${pdf.numPages}...`);
        const page = await pdf.getPage(p);
        const tc = await page.getTextContent();
        const items = tc.items
          .filter((it) => it.str && it.str.trim().length > 0)
          .map((it) => ({
            x: it.transform[4],
            y: it.transform[5],
            width: it.width || 0,
            str: it.str,
          }));
        rawPageItems.push(items);
      }

      previewPageSel.innerHTML = rawPageItems
        .map((_, idx) => `<option value="${idx}">Page ${idx + 1}</option>`)
        .join("");

      fileInfoEl.textContent = `${file.name} (${pdf.numPages} page${pdf.numPages === 1 ? "" : "s"})`;
      recomputeAndPreview();
      dropzone.classList.add("hidden");
      previewWrap.classList.remove("hidden");
      csvBtn.disabled = false;
      convertBtn.disabled = false;
      showToast(`Extracted ${pdf.numPages} page(s) for Excel export`, "success");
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

  function applySheetColWidths(ws, matrix) {
    if ((keepColWidthsCb && !keepColWidthsCb.checked) || !matrix.length) return;
    const cols = Math.max(1, ...matrix.map((r) => r.length));
    const widths = new Array(cols).fill(10);
    matrix.forEach((row) => {
      for (let c = 0; c < cols; c++) {
        widths[c] = Math.max(widths[c], Math.min(55, String(row[c] ?? "").length + 3));
      }
    });
    ws["!cols"] = widths.map((wch) => ({ wch }));
  }

  function buildWorkbook() {
    const XLSX = window.XLSX;
    const wb = XLSX.utils.book_new();
    if (sheetModeSel.value === "single") {
      const combined = [];
      parsedMatrices.forEach((m, idx) => {
        if (!m.length) return;
        if (combined.length) combined.push([]);
        if (parsedMatrices.length > 1) combined.push([`--- Page ${idx + 1} ---`]);
        combined.push(...m);
      });
      const data = combined.length ? combined : [["No data extracted"]];
      const ws = XLSX.utils.aoa_to_sheet(data);
      applySheetColWidths(ws, data);
      XLSX.utils.book_append_sheet(wb, ws, "Extracted_Data");
    } else {
      parsedMatrices.forEach((m, idx) => {
        const data = m.length ? m : [["No data on page"]];
        const ws = XLSX.utils.aoa_to_sheet(data);
        applySheetColWidths(ws, data);
        XLSX.utils.book_append_sheet(wb, ws, `Page_${idx + 1}`);
      });
    }
    return wb;
  }

  convertBtn.addEventListener("click", () => {
    if (!parsedMatrices.length || !window.XLSX) return;
    try {
      const wb = buildWorkbook();
      const outName = `${stripExt(currentFileName)}.xlsx`;
      const wbOut = window.XLSX.write(wb, { bookType: "xlsx", type: "array" });
      downloadBlob(
        new Blob([wbOut], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        outName
      );
      showToast(`Saved ${outName}`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Excel export failed: ${err.message}`, "error");
    }
  });

  csvBtn.addEventListener("click", () => {
    if (!parsedMatrices.length || !window.XLSX) return;
    try {
      const combined = parsedMatrices.flat();
      const ws = window.XLSX.utils.aoa_to_sheet(combined.length ? combined : [["No data"]]);
      const csv = window.XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const outName = `${stripExt(currentFileName)}.csv`;
      window.DocuApp.downloadBlob(blob, outName);
      showToast(`Saved ${outName}`, "success");
    } catch (err) {
      console.error(err);
      showToast(`CSV export failed: ${err.message}`, "error");
    }
  });
})();
