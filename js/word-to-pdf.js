/* Word (.docx) to PDF Converter Module */
(function () {
  "use strict";

  const {
    readFileAsArrayBuffer,
    setBusy,
    showToast,
    downloadBlob,
    stripExt,
    wireDropzone,
  } = window.DocuApp;

  const fileInput = document.getElementById("w2pFileInput");
  const dropzone = document.getElementById("w2pDropzone");
  const previewWrap = document.getElementById("w2pPreviewWrap");
  const fileInfoEl = document.getElementById("w2pFileInfo");
  const statusBadge = document.getElementById("w2pStatusBadge");
  const renderStage = document.getElementById("w2pRenderStage");
  const printBtn = document.getElementById("w2pPrintBtn");
  const convertBtn = document.getElementById("w2pConvertBtn");

  const pageSizeSel = document.getElementById("w2pPageSize");
  const marginSel = document.getElementById("w2pMargin");
  const fontScaleInput = document.getElementById("w2pFontScale");
  const fontScaleVal = document.getElementById("w2pFontScaleVal");
  const keepFormatCb = document.getElementById("w2pKeepFormat");

  let currentFileName = "document.docx";
  let hasDoc = false;

  function applyStageStyles() {
    const scale = Number(fontScaleInput.value) / 100;
    const marginMm = Number(marginSel.value) || 15;
    const pxPerMm = 3.78;
    renderStage.style.fontSize = `${Math.round(14 * scale)}px`;
    renderStage.style.padding = `${Math.round(marginMm * pxPerMm)}px`;
  }

  fontScaleInput.addEventListener("input", () => {
    fontScaleVal.textContent = `${fontScaleInput.value}%`;
    applyStageStyles();
  });
  marginSel.addEventListener("change", applyStageStyles);

  async function handleFiles(files) {
    const file = files[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".doc") && !lower.endsWith(".docx")) {
      showToast("Legacy .doc binary format is not supported directly; please save as .docx first.", "error", 5000);
      return;
    }
    if (!lower.endsWith(".docx")) {
      showToast("Please select a Word (.docx) file.", "error");
      return;
    }

    setBusy(true, "Rendering Word document...");
    try {
      const arrayBuffer = await readFileAsArrayBuffer(file);
      const result = await window.mammoth.convertToHtml({ arrayBuffer });
      currentFileName = file.name;
      renderStage.innerHTML = result.value || "<p><em>(Empty document)</em></p>";
      applyStageStyles();
      hasDoc = true;

      fileInfoEl.textContent = file.name;
      statusBadge.textContent = `${result.messages.length ? "Loaded with minor notices" : "Ready"}`;
      dropzone.classList.add("hidden");
      previewWrap.classList.remove("hidden");
      printBtn.disabled = false;
      convertBtn.disabled = false;
      showToast(`Loaded ${file.name}`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Could not parse .docx: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  fileInput.addEventListener("change", () => {
    if (fileInput.files.length) handleFiles(Array.from(fileInput.files));
    fileInput.value = "";
  });
  wireDropzone(dropzone, handleFiles);

  printBtn.addEventListener("click", () => {
    if (!hasDoc) return;
    window.print();
  });

  // Find a clean whitespace row near targetY so text lines aren't sliced across pages
  function findCleanBreakY(ctx, width, targetY, minY) {
    const searchUp = Math.min(70, Math.max(0, targetY - minY - 40));
    if (searchUp <= 0) return targetY;
    const startY = Math.floor(targetY - searchUp);
    const height = Math.floor(searchUp) + 2;
    const imgData = ctx.getImageData(0, startY, width, height).data;

    for (let row = height - 1; row >= 0; row--) {
      let isWhite = true;
      const rowOffset = row * width * 4;
      for (let x = 0; x < width; x += 4) {
        const i = rowOffset + x * 4;
        if (imgData[i] < 245 || imgData[i + 1] < 245 || imgData[i + 2] < 245) {
          isWhite = false;
          break;
        }
      }
      if (isWhite) {
        return startY + row;
      }
    }
    return targetY;
  }

  convertBtn.addEventListener("click", async () => {
    if (!hasDoc || !window.html2canvas || !window.jspdf) return;
    setBusy(true, "Rendering Word pages to PDF...");
    try {
      const { jsPDF } = window.jspdf;
      const pageFormat = pageSizeSel.value;
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: pageFormat });
      const pdfW = pdf.internal.pageSize.getWidth();
      const pdfH = pdf.internal.pageSize.getHeight();

      const canvas = await window.html2canvas(renderStage, {
        scale: keepFormatCb && keepFormatCb.checked ? 2.5 : 2,
        backgroundColor: "#ffffff",
        useCORS: true,
        logging: false,
      });

      const ctx = canvas.getContext("2d");
      const pxPerMm = canvas.width / pdfW;
      const pageSliceH = Math.floor(pdfH * pxPerMm);

      let curY = 0;
      let pageIndex = 0;
      while (curY < canvas.height) {
        let nextY = Math.min(canvas.height, curY + pageSliceH);
        if (nextY < canvas.height) {
          nextY = findCleanBreakY(ctx, canvas.width, nextY, curY);
          if (nextY <= curY + 20) nextY = Math.min(canvas.height, curY + pageSliceH);
        }

        const sliceH = nextY - curY;
        const pageCanvas = document.createElement("canvas");
        pageCanvas.width = canvas.width;
        pageCanvas.height = sliceH;
        const pCtx = pageCanvas.getContext("2d");
        pCtx.fillStyle = "#ffffff";
        pCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        pCtx.drawImage(canvas, 0, curY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);

        const imgData = pageCanvas.toDataURL("image/jpeg", 0.94);
        if (pageIndex > 0) pdf.addPage(pageFormat, "portrait");
        const sliceMmH = sliceH / pxPerMm;
        pdf.addImage(imgData, "JPEG", 0, 0, pdfW, sliceMmH);

        curY = nextY;
        pageIndex++;
      }

      const outName = `${stripExt(currentFileName)}.pdf`;
      const pdfBlob = pdf.output("blob");
      downloadBlob(pdfBlob, outName);
      showToast(`Saved ${outName} (${pageIndex} page${pageIndex === 1 ? "" : "s"})`, "success");
    } catch (err) {
      console.error(err);
      showToast(`Word → PDF failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  });
})();
