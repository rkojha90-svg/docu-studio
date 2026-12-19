/* Excel (.xlsx/.xls/.csv) to PDF Converter Module */
(function () {
  "use strict";

  const {
    readFileAsArrayBuffer,
    setBusy,
    showToast,
    downloadBlob,
    stripExt,
    wireDropzone,
    escapeHtml,
  } = window.DocuApp;

  const fileInput = document.getElementById("e2pFileInput");
  const dropzone = document.getElementById("e2pDropzone");
  const previewWrap = document.getElementById("e2pPreviewWrap");
  const fileInfoEl = document.getElementById("e2pFileInfo");
  const previewSheetSel = document.getElementById("e2pPreviewSheet");
  const tablePreview = document.getElementById("e2pTablePreview");
  const convertBtn = document.getElementById("e2pConvertBtn");

  const sheetModeSel = document.getElementById("e2pSheetMode");
  const pageSizeSel = document.getElementById("e2pPageSize");
  const orientSel = document.getElementById("e2pOrientation");
  const themeSel = document.getElementById("e2pTheme");
  const fontSizeInput = document.getElementById("e2pFontSize");
  const fontSizeVal = document.getElementById("e2pFontSizeVal");
  const headerRowCb = document.getElementById("e2pHeaderRow");
  const fitWidthCb = document.getElementById("e2pFitWidth");

  let workbook = null;
  let currentFileName = "workbook.xlsx";

  fontSizeInput.addEventListener("input", () => {
    fontSizeVal.textContent = `${fontSizeInput.value}pt`;
  });

  function getSheetMatrix(sheetName) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) return [];
    const raw = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false });
    // Trim trailing completely empty rows
    while (raw.length && raw[raw.length - 1].every((c) => String(c).trim() === "")) {
      raw.pop();
    }
    if (!raw.length) return [];
    const maxCols = Math.max(1, ...raw.map((r) => r.length));
    return raw.map((r) => {
      const padded = [];
      for (let c = 0; c < maxCols; c++) {
        padded.push(r[c] !== undefined && r[c] !== null ? String(r[c]) : "");
      }
      return padded;
    });
  }

  function renderPreview(sheetName) {
    const rows = getSheetMatrix(sheetName);
    if (!rows.length) {
      tablePreview.innerHTML = `<div style="padding:18px;" class="hint">Sheet "${escapeHtml(sheetName)}" is empty.</div>`;
      return;
    }
    const useHeader = headerRowCb.checked;
    const maxPreview = Math.min(rows.length, 150);
    let html = `<table class="data-table">`;

    if (useHeader && rows.length > 0) {
      html += `<thead><tr>${rows[0].map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr></thead>`;
    }
    const startIdx = useHeader ? 1 : 0;
    html += `<tbody>`;
    for (let r = startIdx; r < maxPreview; r++) {
      html += `<tr>${rows[r].map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`;
    }
    html += `</tbody></table>`;
    if (rows.length > maxPreview) {
      html += `<div style="padding:10px;" class="hint">Showing first ${maxPreview} of ${rows.length} rows in preview (all rows will export to PDF).</div>`;
    }
    tablePreview.innerHTML = html;
  }

  previewSheetSel.addEventListener("change", () => {
    if (workbook) renderPreview(previewSheetSel.value);
  });
  headerRowCb.addEventListener("change", () => {
    if (workbook) renderPreview(previewSheetSel.value);
  });

  async function handleFiles(files) {
    const file = files[0];
    if (!file) return;
    setBusy(true, "Reading spreadsheet...");
    try {
      const buf = await readFileAsArrayBuffer(file);
      workbook = window.XLSX.read(buf, { type: "array" });
      currentFileName = file.name;

      if (!workbook.SheetNames.length) {
        throw new Error("No sheets found in workbook.");
      }

      previewSheetSel.innerHTML = workbook.SheetNames.map(
        (name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`
      ).join("");

      fileInfoEl.textContent = `${file.name} (${workbook.SheetNames.length} sheet${workbook.SheetNames.length === 1 ? "" : "s"})`;
      renderPreview(workbook.SheetNames[0]);
      dropzone.classList.add("hidden");
      previewWrap.classList.remove("hidden");
      convertBtn.disabled = false;
      showToast(`Loaded ${file.name}`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Failed to read Excel/CSV: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  fileInput.addEventListener("change", () => {
    if (fileInput.files.length) handleFiles(Array.from(fileInput.files));
    fileInput.value = "";
  });
  wireDropzone(dropzone, handleFiles);

  convertBtn.addEventListener("click", () => {
    if (!workbook || !window.jspdf) return;
    setBusy(true, "Generating PDF from Excel...");
    try {
      const { jsPDF } = window.jspdf;
      const targetSheets =
        sheetModeSel.value === "current" ? [previewSheetSel.value] : workbook.SheetNames;

      const pageSize = pageSizeSel.value;
      const orientPref = orientSel.value;
      const theme = themeSel.value;
      const fontSize = Number(fontSizeInput.value) || 9;
      const useHeader = headerRowCb.checked;

      // Determine orientation for initial document
      const firstMatrix = getSheetMatrix(targetSheets[0]);
      const firstCols = firstMatrix.length ? firstMatrix[0].length : 1;
      const firstOrient =
        orientPref === "auto" ? (firstCols > 6 ? "landscape" : "portrait") : orientPref;

      const pdf = new jsPDF({
        orientation: firstOrient,
        unit: "pt",
        format: pageSize,
      });

      let addedAnyPage = false;

      targetSheets.forEach((sheetName) => {
        const matrix = getSheetMatrix(sheetName);
        if (!matrix.length) return;

        const cols = matrix[0].length;
        const fitWidth = !fitWidthCb || fitWidthCb.checked;
        const sheetOrient =
          orientPref === "auto" ? (cols > 5 ? "landscape" : "portrait") : orientPref;

        if (addedAnyPage) {
          pdf.addPage(pageSize, sheetOrient);
        }
        addedAnyPage = true;

        pdf.setFontSize(12);
        pdf.setTextColor(30, 41, 59);
        pdf.text(sheetName, 28, 28);

        const head = useHeader ? [matrix[0]] : undefined;
        const body = useHeader ? matrix.slice(1) : matrix;

        // Compute proportional column widths when preserving sheet format
        let columnStyles = undefined;
        let effFontSize = fontSize;
        if (fitWidth && cols > 0) {
          const usableW = pdf.internal.pageSize.getWidth() - 48;
          const colMaxChars = new Array(cols).fill(4);
          matrix.slice(0, 120).forEach((row) => {
            for (let c = 0; c < cols; c++) {
              colMaxChars[c] = Math.max(colMaxChars[c], Math.min(36, String(row[c] || "").length));
            }
          });
          const totalChars = colMaxChars.reduce((a, b) => a + b, 0) || cols;
          columnStyles = {};
          for (let c = 0; c < cols; c++) {
            columnStyles[c] = { cellWidth: Math.max(24, (colMaxChars[c] / totalChars) * usableW) };
          }
          if (cols > 8) effFontSize = Math.min(fontSize, 7);
        }

        pdf.autoTable({
          startY: 38,
          head,
          body,
          theme,
          margin: { top: 38, left: 24, right: 24, bottom: 28 },
          tableWidth: fitWidth ? "wrap" : "auto",
          horizontalPageBreak: !fitWidth,
          columnStyles,
          styles: {
            fontSize: effFontSize,
            cellPadding: cols > 8 ? 2.5 : 4,
            overflow: "linebreak",
          },
          headStyles: {
            fillColor: [79, 70, 229],
            textColor: 255,
            fontStyle: "bold",
          },
          didDrawPage: (data) => {
            const pageH = pdf.internal.pageSize.getHeight();
            pdf.setFontSize(8);
            pdf.setTextColor(120);
            pdf.text(
              `${sheetName} — Page ${data.pageNumber}`,
              24,
              pageH - 12
            );
          },
        });
      });

      if (!addedAnyPage) {
        showToast("Selected sheet(s) have no data to export.", "error");
        return;
      }

      const outName = `${stripExt(currentFileName)}.pdf`;
      const pdfBlob = pdf.output("blob");
      downloadBlob(pdfBlob, outName);
      showToast(`Exported ${outName}`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Excel → PDF failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });
})();
