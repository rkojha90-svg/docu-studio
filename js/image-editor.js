/* Image Resize & Editor Module */
(function () {
  "use strict";

  const { setBusy, showToast, formatBytes, downloadBlob, stripExt, switchTab } = window.DocuApp;

  const fileInput = document.getElementById("ieFileInput");
  const dropzone = document.getElementById("ieDropzone");
  const canvasWrap = document.getElementById("ieCanvasWrap");
  const canvasContainer = document.getElementById("ieCanvasContainer");
  const canvas = document.getElementById("ieCanvas");
  const ctx = canvas.getContext("2d");

  const undoBtn = document.getElementById("ieUndoBtn");
  const resetBtn = document.getElementById("ieResetBtn");
  const sendToPdfBtn = document.getElementById("ieSendToPdfBtn");
  const downloadBtn = document.getElementById("ieDownloadBtn");
  const downloadBtn2 = document.getElementById("ieDownloadBtn2");

  const metaInfo = document.getElementById("ieMetaInfo");
  const estSizeEl = document.getElementById("ieEstSize");

  // Controls
  const widthInput = document.getElementById("ieWidth");
  const heightInput = document.getElementById("ieHeight");
  const dimUnitSel = document.getElementById("ieDimUnit");
  const lockAspect = document.getElementById("ieLockAspect");
  const scalePct = document.getElementById("ieScalePct");
  const scalePctVal = document.getElementById("ieScalePctVal");
  const applyResizeBtn = document.getElementById("ieApplyResizeBtn");
  const quickSaveBtn = document.getElementById("ieQuickSaveBtn");
  const batchInput = document.getElementById("ieBatchInput");
  const quickPresetSel = document.getElementById("ieQuickPreset");
  const targetKbInput = document.getElementById("ieTargetKb");
  const min10KbCb = document.getElementById("ieMin10Kb");
  const kbChips = Array.from(document.querySelectorAll(".ie-kb-chip"));

  const rotLeftBtn = document.getElementById("ieRotLeftBtn");
  const rotRightBtn = document.getElementById("ieRotRightBtn");
  const flipHBtn = document.getElementById("ieFlipHBtn");
  const flipVBtn = document.getElementById("ieFlipVBtn");
  const fineRotate = document.getElementById("ieFineRotate");
  const fineRotateVal = document.getElementById("ieFineRotateVal");

  // Crop
  const cropOverlay = document.getElementById("ieCropOverlay");
  const cropBox = document.getElementById("ieCropBox");
  const cropAspect = document.getElementById("ieCropAspect");
  const toggleCropBtn = document.getElementById("ieToggleCropBtn");
  const applyCropBtn = document.getElementById("ieApplyCropBtn");

  // Filters & Clean HD Enhance
  const hdCleanBtn = document.getElementById("ieHdCleanBtn");
  const hdModeSel = document.getElementById("ieHdMode");
  const hdScaleSel = document.getElementById("ieHdScale");
  const hdStrengthInput = document.getElementById("ieHdStrength");
  const hdStrengthVal = document.getElementById("ieHdStrengthVal");
  const applyHdBtn = document.getElementById("ieApplyHdBtn");
  const brightInput = document.getElementById("ieBright");
  const contrastInput = document.getElementById("ieContrast");
  const saturateInput = document.getElementById("ieSaturate");
  const blurInput = document.getElementById("ieBlur");
  const grayInput = document.getElementById("ieGray");
  const sepiaInput = document.getElementById("ieSepia");
  const invertInput = document.getElementById("ieInvert");

  // Text & Draw
  const textStr = document.getElementById("ieTextStr");
  const textSize = document.getElementById("ieTextSize");
  const textColor = document.getElementById("ieTextColor");
  const textPos = document.getElementById("ieTextPos");
  const textOpacity = document.getElementById("ieTextOpacity");
  const textOpVal = document.getElementById("ieTextOpVal");
  const applyTextBtn = document.getElementById("ieApplyTextBtn");

  const brushColor = document.getElementById("ieBrushColor");
  const brushSize = document.getElementById("ieBrushSize");
  const brushSizeVal = document.getElementById("ieBrushSizeVal");
  const toggleDrawBtn = document.getElementById("ieToggleDrawBtn");

  // Advanced Studio: BG Remover, Passport Print Sheet & Signature Pad
  const bgTolInput = document.getElementById("ieBgTolerance");
  const bgTolVal = document.getElementById("ieBgTolVal");
  const bgReplaceSel = document.getElementById("ieBgReplaceColor");
  const removeBgBtn = document.getElementById("ieRemoveBgBtn");
  const sscNameInput = document.getElementById("ieSscName");
  const sscDateInput = document.getElementById("ieSscDate");
  const applySscBtn = document.getElementById("ieApplySscBtn");
  const sheetLayoutSel = document.getElementById("ieSheetLayout");
  const makeSheetPngBtn = document.getElementById("ieMakeSheetPngBtn");
  const makeSheetPdfBtn = document.getElementById("ieMakeSheetPdfBtn");
  const sigCanvas = document.getElementById("ieSigCanvas");
  const sigColorSel = document.getElementById("ieSigColor");
  const sigClearBtn = document.getElementById("ieSigClearBtn");
  const sigLoadBtn = document.getElementById("ieSigLoadBtn");
  const sigStampBtn = document.getElementById("ieSigStampBtn");

  // Export
  const formatSelect = document.getElementById("ieFormat");
  const qualityInput = document.getElementById("ieQuality");
  const qualityVal = document.getElementById("ieQualityVal");
  const qualityGroup = document.getElementById("ieQualityGroup");
  const outNameInput = document.getElementById("ieOutName");

  // State
  let originalImage = null;
  let workingCanvas = document.createElement("canvas");
  let workingCtx = workingCanvas.getContext("2d");
  let history = [];
  let fineAngleDeg = 0;
  let cropActive = false;
  let drawActive = false;
  let cropRect = { x: 0, y: 0, w: 0, h: 0 }; // in displayed canvas CSS coords relative to canvasContainer
  let sizeEstimateTimer = null;
  let pendingDimEdit = false;

  function isImageFile(f) {
    if (!f) return false;
    if (f.type && f.type.startsWith("image/")) return true;
    return /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i.test(f.name || "");
  }

  function clampPx(n) {
    return Math.max(1, Math.min(12000, Math.round(Number(n) || 1)));
  }

  // Subtabs
  document.querySelectorAll(".subtab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.subtab;
      document.querySelectorAll(".subtab").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".subtab-pane").forEach((p) => {
        p.classList.toggle("active", p.dataset.pane === target);
      });
    });
  });

  // Load Image
  function handleFiles(files) {
    const file = files.find(isImageFile);
    if (!file) {
      showToast("Please select a valid image file.", "error");
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      originalImage = img;
      outNameInput.value = `${stripExt(file.name)}-edited`;
      resetAll(true);
      dropzone.classList.add("hidden");
      canvasWrap.classList.remove("hidden");
      [undoBtn, resetBtn, hdCleanBtn, sendToPdfBtn, downloadBtn, quickSaveBtn].forEach((b) => {
        if (b) b.disabled = false;
      });
      if (quickPresetSel && quickPresetSel.value) {
        applyQuickPresetValue(quickPresetSel.value);
      }
      URL.revokeObjectURL(url);
      showToast(`Loaded ${file.name} (${img.width}×${img.height})`, "success");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast("Could not decode this image.", "error");
    };
    img.src = url;
  }

  fileInput.addEventListener("change", () => {
    if (fileInput.files.length) handleFiles(Array.from(fileInput.files));
    fileInput.value = "";
  });
  window.DocuApp.wireDropzone(dropzone, handleFiles);
  window.DocuApp.imageEditorLoadHook = (file) => handleFiles([file]);

  function pushHistory() {
    const snap = document.createElement("canvas");
    snap.width = workingCanvas.width;
    snap.height = workingCanvas.height;
    snap.getContext("2d").drawImage(workingCanvas, 0, 0);
    history.push({
      canvas: snap,
      filters: getFilterState(),
      fineAngleDeg,
    });
    if (history.length > 15) history.shift();
    undoBtn.disabled = history.length === 0;
  }

  function getFilterState() {
    return {
      bright: Number(brightInput.value),
      contrast: Number(contrastInput.value),
      saturate: Number(saturateInput.value),
      blur: Number(blurInput.value),
      gray: Number(grayInput.value),
      sepia: Number(sepiaInput.value),
      invert: invertInput.checked,
    };
  }

  function setFilterState(f) {
    brightInput.value = f.bright;
    contrastInput.value = f.contrast;
    saturateInput.value = f.saturate;
    blurInput.value = f.blur;
    grayInput.value = f.gray;
    sepiaInput.value = f.sepia;
    invertInput.checked = f.invert;
    syncFilterLabels();
  }

  function resetFiltersOnly() {
    setFilterState({
      bright: 100,
      contrast: 100,
      saturate: 100,
      blur: 0,
      gray: 0,
      sepia: 0,
      invert: false,
    });
  }

  function syncFilterLabels() {
    document.getElementById("ieBrightVal").textContent = `${brightInput.value}%`;
    document.getElementById("ieContrastVal").textContent = `${contrastInput.value}%`;
    document.getElementById("ieSaturateVal").textContent = `${saturateInput.value}%`;
    document.getElementById("ieBlurVal").textContent = `${blurInput.value}px`;
    document.getElementById("ieGrayVal").textContent = `${grayInput.value}%`;
    document.getElementById("ieSepiaVal").textContent = `${sepiaInput.value}%`;
  }

  function buildFilterString() {
    const parts = [
      `brightness(${brightInput.value}%)`,
      `contrast(${contrastInput.value}%)`,
      `saturate(${saturateInput.value}%)`,
      `blur(${blurInput.value}px)`,
      `grayscale(${grayInput.value}%)`,
      `sepia(${sepiaInput.value}%)`,
    ];
    if (invertInput.checked) parts.push("invert(100%)");
    return parts.join(" ");
  }

  function renderDisplay(skipEstimate = false) {
    if (!originalImage) return;
    const w = workingCanvas.width;
    const h = workingCanvas.height;

    let outW = w;
    let outH = h;
    const rad = (fineAngleDeg * Math.PI) / 180;
    if (fineAngleDeg !== 0) {
      outW = Math.round(Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)));
      outH = Math.round(Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad)));
    }

    canvas.width = outW;
    canvas.height = outH;
    ctx.save();
    ctx.clearRect(0, 0, outW, outH);
    ctx.filter = buildFilterString();
    if (fineAngleDeg !== 0) {
      ctx.translate(outW / 2, outH / 2);
      ctx.rotate(rad);
      ctx.drawImage(workingCanvas, -w / 2, -h / 2);
    } else {
      ctx.drawImage(workingCanvas, 0, 0);
    }
    ctx.restore();

    metaInfo.textContent = `${outW} × ${outH} px`;
    if (document.activeElement !== widthInput && document.activeElement !== heightInput) {
      widthInput.value = pxToUnitVal(outW);
      heightInput.value = pxToUnitVal(outH);
      pendingDimEdit = false;
    }

    if (!skipEstimate) scheduleSizeEstimate();
  }

  function pxToUnitVal(px) {
    const u = dimUnitSel ? dimUnitSel.value : "px";
    if (u === "cm") return Math.round((px / 118.1102) * 100) / 100;
    if (u === "mm") return Math.round((px / 11.81102) * 10) / 10;
    if (u === "in") return Math.round((px / 300) * 100) / 100;
    return Math.round(px);
  }

  function unitValToPx(val) {
    const n = Number(val) || 0;
    const u = dimUnitSel ? dimUnitSel.value : "px";
    if (u === "cm") return Math.round(n * 118.1102);
    if (u === "mm") return Math.round(n * 11.81102);
    if (u === "in") return Math.round(n * 300);
    return Math.round(n);
  }

  if (dimUnitSel) {
    dimUnitSel.addEventListener("change", () => {
      if (!originalImage) return;
      widthInput.value = pxToUnitVal(canvas.width);
      heightInput.value = pxToUnitVal(canvas.height);
      pendingDimEdit = false;
    });
  }

  function scheduleSizeEstimate() {
    clearTimeout(sizeEstimateTimer);
    sizeEstimateTimer = setTimeout(async () => {
      if (!originalImage) return;
      const res = await buildOptimizedBlob(true);
      const blob = res && res.blob;
      if (blob) {
        const dimTxt = res.width && res.height && (res.width !== canvas.width || res.height !== canvas.height)
          ? ` (${res.width}×${res.height})`
          : "";
        estSizeEl.textContent = `Est. size: ${formatBytes(blob.size)}${dimTxt}`;
      } else {
        estSizeEl.textContent = "Est. size: —";
      }
    }, 180);
  }

  function canvasToBlobAsync(c, mime, q) {
    return new Promise((res) => c.toBlob(res, mime, q));
  }

  // Pad a JPEG safely using a standard JPEG COM (0xFF 0xFE) metadata marker so exact dimensions & quality are untouched
  async function padJpegToMinBytes(blob, minBytes) {
    if (!blob || blob.size >= minBytes) return blob;
    const orig = new Uint8Array(await blob.arrayBuffer());
    if (orig.length < 4 || orig[0] !== 0xff || orig[1] !== 0xd8) return blob;
    const need = Math.max(4, minBytes - orig.length);
    if (need > 65533) return blob;
    const segLen = need - 2; // includes 2-byte length field
    const out = new Uint8Array(orig.length + need);
    out[0] = 0xff;
    out[1] = 0xd8;
    out[2] = 0xff;
    out[3] = 0xfe;
    out[4] = (segLen >> 8) & 0xff;
    out[5] = segLen & 0xff;
    for (let i = 6; i < 6 + segLen - 2; i++) out[i] = 0x20;
    out.set(orig.slice(2), 2 + need);
    return new Blob([out], { type: "image/jpeg" });
  }

  function resizeCanvasCopy(src, w, h, targetMime) {
    const sc = document.createElement("canvas");
    sc.width = w;
    sc.height = h;
    const sctx = sc.getContext("2d");
    if (targetMime === "image/jpeg") {
      sctx.fillStyle = "#ffffff";
      sctx.fillRect(0, 0, w, h);
    }
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = "high";
    sctx.drawImage(src, 0, 0, w, h);
    return sc;
  }

  async function compressCanvasToTarget(baseCanvas, rawMime, targetKbVal, enforceMin10, qualityPct = 92, allowDownscale = true) {
    const hasTarget = targetKbVal > 0;
    let mime = rawMime || "image/jpeg";
    if (hasTarget && mime === "image/png") mime = "image/jpeg";
    const minBytes = enforceMin10 ? 10 * 1024 : 0;

    if (!hasTarget) {
      let blob = await canvasToBlobAsync(baseCanvas, mime, Number(qualityPct) / 100);
      if (enforceMin10 && blob && blob.size < minBytes) {
        if (mime === "image/jpeg" || mime === "image/webp") {
          blob = await canvasToBlobAsync(baseCanvas, mime, 1.0);
        }
        if (mime === "image/jpeg" && blob && blob.size < minBytes) {
          blob = await padJpegToMinBytes(blob, 10400);
        }
      }
      return { blob, mime, width: baseCanvas.width, height: baseCanvas.height };
    }

    const effectiveKb = Math.max(enforceMin10 ? 10 : 1, targetKbVal);
    const maxBytes = effectiveKb * 1024;
    const padTargetBytes = maxBytes <= 10240 ? 10240 : 10400;

    async function searchQualityRange(c, lo, hi, steps = 8) {
      let best = null;
      let low = lo;
      let high = hi;
      for (let i = 0; i < steps; i++) {
        const mid = (low + high) / 2;
        const b = await canvasToBlobAsync(c, mime, mid);
        if (!b) break;
        if (b.size <= maxBytes) {
          best = b;
          low = mid;
        } else {
          high = mid;
        }
      }
      return best;
    }

    // 1) Try max/high quality first [0.55 .. 0.96] at exact requested dimensions, short-circuiting if min quality still exceeds target
    async function bestQualityAtCanvas(c) {
      const top = await canvasToBlobAsync(c, mime, 0.96);
      if (top && top.size <= maxBytes) return top;
      const midCheck = await canvasToBlobAsync(c, mime, 0.55);
      if (midCheck && midCheck.size <= maxBytes) {
        return (await searchQualityRange(c, 0.55, 0.96, 6)) || midCheck;
      }
      const lowCheck = await canvasToBlobAsync(c, mime, 0.14);
      if (!lowCheck || lowCheck.size > maxBytes) {
        return lowCheck;
      }
      return (await searchQualityRange(c, 0.14, 0.55, 6)) || lowCheck;
    }

    let finalW = baseCanvas.width;
    let finalH = baseCanvas.height;
    let candidate = await bestQualityAtCanvas(baseCanvas);

    // 2) Only if even lowest quality on exact canvas exceeds maxBytes, downscale smoothly until <= maxBytes
    if (allowDownscale && candidate && candidate.size > maxBytes) {
      let scale = Math.min(0.86, Math.max(0.06, Math.sqrt(maxBytes / candidate.size) * 0.92));
      for (let step = 0; step < 12; step++) {
        const sw = Math.max(24, Math.round(baseCanvas.width * scale));
        const sh = Math.max(24, Math.round(baseCanvas.height * scale));
        const sc = resizeCanvasCopy(baseCanvas, sw, sh, mime);
        const quickLow = await canvasToBlobAsync(sc, mime, 0.14);
        if (quickLow && quickLow.size <= maxBytes) {
          const testBlob = await bestQualityAtCanvas(sc);
          if (testBlob) {
            candidate = testBlob;
            finalW = sw;
            finalH = sh;
            if (testBlob.size <= maxBytes) break;
          }
        } else if (quickLow) {
          candidate = quickLow;
          finalW = sw;
          finalH = sh;
        }
        scale = quickLow && quickLow.size > maxBytes
          ? Math.min(scale * 0.78, Math.max(0.04, scale * Math.sqrt(maxBytes / quickLow.size) * 0.9))
          : scale * 0.78;
      }
    }

    // Guarantee >= 10 KB if Min 10 KB is enabled
    if (enforceMin10 && candidate && candidate.size < minBytes) {
      const hi = await canvasToBlobAsync(baseCanvas, mime, 1.0);
      if (hi && hi.size >= minBytes && hi.size <= Math.max(maxBytes, 12288)) {
        candidate = hi;
        finalW = baseCanvas.width;
        finalH = baseCanvas.height;
      } else if (mime === "image/jpeg") {
        candidate = await padJpegToMinBytes(candidate, padTargetBytes);
      }
    }
    return { blob: candidate, mime, width: finalW, height: finalH };
  }

  async function buildOptimizedBlob(allowDownscale = true) {
    const targetKbVal = Number(targetKbInput.value);
    const hasTarget = targetKbVal > 0;
    let mime = formatSelect ? formatSelect.value : "image/jpeg";
    if (hasTarget && mime === "image/png") mime = "image/jpeg";

    let baseCanvas = exportFinalCanvas(mime);
    if (pendingDimEdit) {
      const pw = clampPx(unitValToPx(widthInput.value) || baseCanvas.width);
      const ph = clampPx(unitValToPx(heightInput.value) || baseCanvas.height);
      if (pw !== baseCanvas.width || ph !== baseCanvas.height) {
        baseCanvas = resizeCanvasCopy(baseCanvas, pw, ph, mime);
      }
    }
    const enforceMin10 = min10KbCb ? min10KbCb.checked : true;
    return compressCanvasToTarget(baseCanvas, mime, targetKbVal, enforceMin10, qualityInput.value, allowDownscale);
  }

  function exportFinalCanvas(targetMime = formatSelect ? formatSelect.value : "image/jpeg") {
    const out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const octx = out.getContext("2d");
    if (targetMime === "image/jpeg") {
      octx.fillStyle = "#ffffff";
      octx.fillRect(0, 0, out.width, out.height);
    }
    octx.drawImage(canvas, 0, 0);
    return out;
  }

  function resetAll(silent = false) {
    if (!originalImage) return;
    workingCanvas.width = originalImage.width;
    workingCanvas.height = originalImage.height;
    workingCtx.clearRect(0, 0, workingCanvas.width, workingCanvas.height);
    workingCtx.drawImage(originalImage, 0, 0);
    history = [];
    undoBtn.disabled = true;
    fineAngleDeg = 0;
    fineRotate.value = 0;
    fineRotateVal.textContent = "0°";
    scalePct.value = 100;
    scalePctVal.textContent = "100%";
    resetFiltersOnly();
    stopCropMode();
    stopDrawMode();
    renderDisplay();
    if (!silent) showToast("Image reset to original.", "info");
  }

  resetBtn.addEventListener("click", () => resetAll(false));

  undoBtn.addEventListener("click", () => {
    if (!history.length) return;
    const prev = history.pop();
    workingCanvas.width = prev.canvas.width;
    workingCanvas.height = prev.canvas.height;
    workingCtx.clearRect(0, 0, workingCanvas.width, workingCanvas.height);
    workingCtx.drawImage(prev.canvas, 0, 0);
    setFilterState(prev.filters);
    fineAngleDeg = prev.fineAngleDeg;
    fineRotate.value = fineAngleDeg;
    fineRotateVal.textContent = `${fineAngleDeg}°`;
    undoBtn.disabled = history.length === 0;
    renderDisplay();
  });

  // Resize Controls
  widthInput.addEventListener("input", () => {
    if (!originalImage) return;
    pendingDimEdit = true;
    if (lockAspect.checked) {
      const wPx = unitValToPx(widthInput.value);
      if (wPx > 0 && canvas.width > 0) {
        const hPx = Math.max(1, Math.round((wPx * canvas.height) / canvas.width));
        heightInput.value = pxToUnitVal(hPx);
      }
    }
    scheduleSizeEstimate();
  });

  heightInput.addEventListener("input", () => {
    if (!originalImage) return;
    pendingDimEdit = true;
    if (lockAspect.checked) {
      const hPx = unitValToPx(heightInput.value);
      if (hPx > 0 && canvas.height > 0) {
        const wPx = Math.max(1, Math.round((hPx * canvas.width) / canvas.height));
        widthInput.value = pxToUnitVal(wPx);
      }
    }
    scheduleSizeEstimate();
  });

  scalePct.addEventListener("input", () => {
    scalePctVal.textContent = `${scalePct.value}%`;
    if (!originalImage) return;
    pendingDimEdit = true;
    const ratio = Number(scalePct.value) / 100;
    const newW = clampPx(canvas.width * ratio);
    const newH = clampPx(canvas.height * ratio);
    widthInput.value = pxToUnitVal(newW);
    heightInput.value = pxToUnitVal(newH);
    metaInfo.textContent = `${newW} × ${newH} px`;
    scheduleSizeEstimate();
  });

  function applyPendingDimensions(silent = true) {
    if (!originalImage || !pendingDimEdit) return false;
    const targetW = clampPx(unitValToPx(widthInput.value) || canvas.width);
    const targetH = clampPx(unitValToPx(heightInput.value) || canvas.height);
    pendingDimEdit = false;
    if (targetW !== canvas.width || targetH !== canvas.height) {
      applyDimensionsResize(targetW, targetH, silent);
      return true;
    }
    return false;
  }

  [widthInput, heightInput].forEach((inp) => {
    inp.addEventListener("change", () => applyPendingDimensions(true));
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        applyPendingDimensions(false);
      }
    });
  });

  scalePct.addEventListener("change", () => applyPendingDimensions(false));

  function applyDimensionsResize(targetW, targetH, silent = false) {
    if (!originalImage) return;
    targetW = clampPx(targetW);
    targetH = clampPx(targetH);
    pendingDimEdit = false;
    pushHistory();
    bakeAngleAndFiltersIfNeeded();
    const tmp = document.createElement("canvas");
    tmp.width = targetW;
    tmp.height = targetH;
    const tctx = tmp.getContext("2d");
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = "high";
    tctx.drawImage(workingCanvas, 0, 0, targetW, targetH);
    workingCanvas.width = targetW;
    workingCanvas.height = targetH;
    workingCtx.clearRect(0, 0, targetW, targetH);
    workingCtx.drawImage(tmp, 0, 0);
    scalePct.value = 100;
    scalePctVal.textContent = "100%";
    widthInput.value = pxToUnitVal(targetW);
    heightInput.value = pxToUnitVal(targetH);
    renderDisplay();
    if (!silent) showToast(`Resized to ${targetW}×${targetH} px`, "success");
  }

  function applyQuickPresetValue(val) {
    if (!val) return;
    const [dimPart, kbPart] = val.split("|");
    if (kbPart) {
      targetKbInput.value = kbPart;
      syncKbChips(kbPart);
      if (formatSelect.value === "image/png") {
        formatSelect.value = "image/jpeg";
        qualityGroup.classList.remove("hidden");
      }
    }
    if (!originalImage) {
      showToast("Preset selected — ab image open karein!", "info");
      return;
    }
    let tw, th;
    if (dimPart.endsWith("%")) {
      const pct = parseFloat(dimPart) / 100;
      tw = Math.max(1, Math.round(canvas.width * pct));
      th = Math.max(1, Math.round(canvas.height * pct));
    } else {
      [tw, th] = dimPart.split("x").map(Number);
    }
    applyDimensionsResize(tw, th, true);
    showToast(`Applied ${tw}×${th} px${kbPart ? ` (~${kbPart} KB target)` : ""}`, "success");
  }

  if (quickPresetSel) {
    quickPresetSel.addEventListener("change", () => {
      if (quickPresetSel.value) applyQuickPresetValue(quickPresetSel.value);
    });
  }

  document.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => applyQuickPresetValue(btn.dataset.preset));
  });

  function syncKbChips(val) {
    kbChips.forEach((c) => c.classList.toggle("active", c.dataset.kb === String(val || "")));
  }

  kbChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const kb = chip.dataset.kb;
      targetKbInput.value = kb;
      syncKbChips(kb);
      if (kb && formatSelect.value === "image/png") {
        formatSelect.value = "image/jpeg";
        qualityGroup.classList.remove("hidden");
      }
      scheduleSizeEstimate();
    });
  });

  targetKbInput.addEventListener("input", () => {
    syncKbChips(targetKbInput.value);
    if (Number(targetKbInput.value) > 0 && formatSelect.value === "image/png") {
      formatSelect.value = "image/jpeg";
      qualityGroup.classList.remove("hidden");
    }
    scheduleSizeEstimate();
  });

  min10KbCb.addEventListener("change", scheduleSizeEstimate);

  function bakeAngleAndFiltersIfNeeded() {
    if (fineAngleDeg !== 0) {
      const tmp = document.createElement("canvas");
      tmp.width = canvas.width;
      tmp.height = canvas.height;
      const tctx = tmp.getContext("2d");
      tctx.save();
      tctx.translate(tmp.width / 2, tmp.height / 2);
      tctx.rotate((fineAngleDeg * Math.PI) / 180);
      tctx.drawImage(workingCanvas, -workingCanvas.width / 2, -workingCanvas.height / 2);
      tctx.restore();
      workingCanvas.width = tmp.width;
      workingCanvas.height = tmp.height;
      workingCtx.drawImage(tmp, 0, 0);
      fineAngleDeg = 0;
      fineRotate.value = 0;
      fineRotateVal.textContent = "0°";
    }
  }

  applyResizeBtn.addEventListener("click", () => {
    if (!originalImage) return showToast("Pehle ek image open karein.", "error");
    const targetW = clampPx(unitValToPx(widthInput.value) || canvas.width);
    const targetH = clampPx(unitValToPx(heightInput.value) || canvas.height);
    pendingDimEdit = false;
    applyDimensionsResize(targetW, targetH, false);
  });

  // Rotate & Flip
  function rotate90(dir) {
    if (!originalImage) return;
    pushHistory();
    bakeAngleAndFiltersIfNeeded();
    const tmp = document.createElement("canvas");
    tmp.width = workingCanvas.height;
    tmp.height = workingCanvas.width;
    const tctx = tmp.getContext("2d");
    tctx.translate(tmp.width / 2, tmp.height / 2);
    tctx.rotate((dir * Math.PI) / 2);
    tctx.drawImage(workingCanvas, -workingCanvas.width / 2, -workingCanvas.height / 2);
    workingCanvas.width = tmp.width;
    workingCanvas.height = tmp.height;
    workingCtx.drawImage(tmp, 0, 0);
    renderDisplay();
  }

  rotLeftBtn.addEventListener("click", () => rotate90(-1));
  rotRightBtn.addEventListener("click", () => rotate90(1));

  function flip(horiz) {
    if (!originalImage) return;
    pushHistory();
    const tmp = document.createElement("canvas");
    tmp.width = workingCanvas.width;
    tmp.height = workingCanvas.height;
    const tctx = tmp.getContext("2d");
    tctx.translate(horiz ? tmp.width : 0, horiz ? 0 : tmp.height);
    tctx.scale(horiz ? -1 : 1, horiz ? 1 : -1);
    tctx.drawImage(workingCanvas, 0, 0);
    workingCtx.clearRect(0, 0, workingCanvas.width, workingCanvas.height);
    workingCtx.drawImage(tmp, 0, 0);
    renderDisplay();
  }

  flipHBtn.addEventListener("click", () => flip(true));
  flipVBtn.addEventListener("click", () => flip(false));

  fineRotate.addEventListener("input", () => {
    fineAngleDeg = Number(fineRotate.value);
    fineRotateVal.textContent = `${fineAngleDeg}°`;
    renderDisplay();
  });

  // Clean & HD Photo / Document Converter
  if (hdStrengthInput && hdStrengthVal) {
    hdStrengthInput.addEventListener("input", () => {
      hdStrengthVal.textContent = `${hdStrengthInput.value}%`;
    });
  }

  function progressiveUpscaleCanvas(src, targetW, targetH) {
    let cur = src;
    let cw = src.width;
    let ch = src.height;
    while (cw < targetW || ch < targetH) {
      const nextW = cw < targetW ? Math.min(targetW, Math.round(cw * 1.45)) : targetW;
      const nextH = ch < targetH ? Math.min(targetH, Math.round(ch * 1.45)) : targetH;
      const stepC = resizeCanvasCopy(cur, Math.max(cw, nextW), Math.max(ch, nextH), "image/png");
      cur = stepC;
      cw = cur.width;
      ch = cur.height;
      if (cw === targetW && ch === targetH) break;
    }
    if (cur.width !== targetW || cur.height !== targetH) {
      cur = resizeCanvasCopy(cur, targetW, targetH, "image/png");
    }
    return cur;
  }

  async function runCleanAndHdEnhance() {
    if (!originalImage) return showToast("Pehle ek image open karein.", "error");
    applyPendingDimensions(true);
    const mode = hdModeSel ? hdModeSel.value : "photo";
    const scaleOpt = hdScaleSel ? hdScaleSel.value : "auto";
    const strength = Math.max(0.25, Math.min(1, Number(hdStrengthInput ? hdStrengthInput.value : 70) / 100));

    setBusy(true, "Cleaning & enhancing to HD...", 25);
    await new Promise((r) => setTimeout(r, 30));

    try {
      pushHistory();
      bakeAngleAndFiltersIfNeeded();

      const w0 = workingCanvas.width;
      const h0 = workingCanvas.height;
      const maxCur = Math.max(w0, h0);
      const CAP = 2880;
      let targetW = w0;
      let targetH = h0;

      if (scaleOpt === "2x") {
        const s = Math.min(2, CAP / maxCur);
        targetW = Math.max(w0, Math.round(w0 * s));
        targetH = Math.max(h0, Math.round(h0 * s));
      } else if (scaleOpt === "1920" && maxCur < 1920) {
        const s = Math.min(CAP / maxCur, 1920 / maxCur);
        targetW = Math.round(w0 * s);
        targetH = Math.round(h0 * s);
      } else if (scaleOpt === "auto" && maxCur < 1280) {
        const s = Math.min(CAP / maxCur, 1280 / maxCur);
        targetW = Math.round(w0 * s);
        targetH = Math.round(h0 * s);
      }

      const upscaled = (targetW !== w0 || targetH !== h0)
        ? progressiveUpscaleCanvas(workingCanvas, targetW, targetH)
        : resizeCanvasCopy(workingCanvas, w0, h0, "image/png");

      setBusy(true, "Removing grain & enhancing clarity...", 55);
      await new Promise((r) => setTimeout(r, 20));

      const w = upscaled.width;
      const h = upscaled.height;
      const uctx = upscaled.getContext("2d");
      const imgData = uctx.getImageData(0, 0, w, h);
      const src = imgData.data;
      const len = src.length;
      const denoised = new Uint8ClampedArray(len);

      // 1) Fast Edge-Preserving Bilateral Denoise (cleans noise/JPEG blocks without blurring edges)
      const noiseThr = mode === "doc" ? 32 + strength * 38 : 24 + strength * 32;
      const rowStride = w * 4;
      denoised.set(src);
      for (let y = 1; y < h - 1; y++) {
        const rowOff = y * rowStride;
        for (let x = 1; x < w - 1; x++) {
          const idx = rowOff + x * 4;
          if (src[idx + 3] === 0) continue;
          const r0 = src[idx], g0 = src[idx + 1], b0 = src[idx + 2];
          let sumR = r0 * 2.4, sumG = g0 * 2.4, sumB = b0 * 2.4, wSum = 2.4;

          for (let dy = -1; dy <= 1; dy++) {
            const nRow = (y + dy) * rowStride;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nIdx = nRow + (x + dx) * 4;
              const nr = src[nIdx], ng = src[nIdx + 1], nb = src[nIdx + 2];
              const diff = (Math.abs(r0 - nr) + Math.abs(g0 - ng) + Math.abs(b0 - nb)) * 0.3333;
              if (diff < noiseThr) {
                const wt = 1 - diff / noiseThr;
                sumR += nr * wt;
                sumG += ng * wt;
                sumB += nb * wt;
                wSum += wt;
              }
            }
          }
          denoised[idx] = Math.round(sumR / wSum);
          denoised[idx + 1] = Math.round(sumG / wSum);
          denoised[idx + 2] = Math.round(sumB / wSum);
        }
      }

      // 2) Histogram Auto-Levels + Tone Clarity / Document Whitening
      const hist = new Uint32Array(256);
      const totalPx = w * h;
      const sampleStep = Math.max(1, Math.floor(totalPx / 45000));
      let sampleCount = 0;
      for (let p = 0; p < totalPx; p += sampleStep) {
        const i = p * 4;
        if (denoised[i + 3] < 20) continue;
        const lum = Math.min(255, Math.max(0, Math.round(0.299 * denoised[i] + 0.587 * denoised[i + 1] + 0.114 * denoised[i + 2])));
        hist[lum]++;
        sampleCount++;
      }

      let loLum = 0, hiLum = 255;
      if (sampleCount > 100) {
        const loCut = sampleCount * (mode === "doc" ? 0.035 : 0.012);
        const hiCut = sampleCount * (mode === "doc" ? 0.86 : 0.988);
        let acc = 0;
        for (let b = 0; b < 256; b++) {
          acc += hist[b];
          if (acc >= loCut) { loLum = b; break; }
        }
        acc = 0;
        for (let b = 0; b < 256; b++) {
          acc += hist[b];
          if (acc >= hiCut) { hiLum = b; break; }
        }
      }
      const span = Math.max(32, hiLum - loLum);
      const toneBlend = mode === "doc" ? 0.82 + strength * 0.15 : 0.35 + strength * 0.35;
      const vibBoost = mode === "doc" ? 0 : 0.12 * strength;
      const gamma = mode === "doc" ? 0.88 : 0.94;

      const toned = new Uint8ClampedArray(len);
      for (let i = 0; i < len; i += 4) {
        toned[i + 3] = denoised[i + 3];
        if (denoised[i + 3] === 0) continue;
        let r = denoised[i], g = denoised[i + 1], b = denoised[i + 2];

        const stretchR = Math.min(255, Math.max(0, ((r - loLum) * 255) / span));
        const stretchG = Math.min(255, Math.max(0, ((g - loLum) * 255) / span));
        const stretchB = Math.min(255, Math.max(0, ((b - loLum) * 255) / span));

        // Subtle shadow clarity lift
        const liftR = 255 * Math.pow(stretchR / 255, gamma);
        const liftG = 255 * Math.pow(stretchG / 255, gamma);
        const liftB = 255 * Math.pow(stretchB / 255, gamma);

        r = r + (liftR - r) * toneBlend;
        g = g + (liftG - g) * toneBlend;
        b = b + (liftB - b) * toneBlend;

        if (vibBoost > 0) {
          const avg = (r + g + b) / 3;
          const mx = Math.max(r, g, b);
          const amt = vibBoost * (1 - Math.min(1, (mx - avg) / 128));
          r += (r - avg) * amt;
          g += (g - avg) * amt;
          b += (b - avg) * amt;
        }

        toned[i] = Math.min(255, Math.max(0, Math.round(r)));
        toned[i + 1] = Math.min(255, Math.max(0, Math.round(g)));
        toned[i + 2] = Math.min(255, Math.max(0, Math.round(b)));
      }

      setBusy(true, "Sharpening HD details...", 85);
      await new Promise((r) => setTimeout(r, 15));

      // 3) Adaptive Unsharp Mask for HD Crispness
      const sharpAmt = (mode === "doc" ? 0.65 : 0.45) + strength * 0.6;
      const out = new Uint8ClampedArray(toned);
      for (let y = 1; y < h - 1; y++) {
        const rowOff = y * rowStride;
        for (let x = 1; x < w - 1; x++) {
          const idx = rowOff + x * 4;
          if (toned[idx + 3] === 0) continue;
          const up = idx - rowStride;
          const dn = idx + rowStride;
          for (let c = 0; c < 3; c++) {
            const center = toned[idx + c];
            const blurVal = (
              toned[up - 4 + c] + toned[up + c] * 2 + toned[up + 4 + c] +
              toned[idx - 4 + c] * 2 + center * 4 + toned[idx + 4 + c] * 2 +
              toned[dn - 4 + c] + toned[dn + c] * 2 + toned[dn + 4 + c]
            ) * 0.0625;
            const detail = center - blurVal;
            if (Math.abs(detail) > 2.5) {
              out[idx + c] = Math.min(255, Math.max(0, Math.round(center + detail * sharpAmt)));
            }
          }
        }
      }

      imgData.data.set(out);
      uctx.putImageData(imgData, 0, 0);

      workingCanvas.width = w;
      workingCanvas.height = h;
      workingCtx.clearRect(0, 0, w, h);
      workingCtx.drawImage(upscaled, 0, 0);

      if (Number(qualityInput.value) < 95) {
        qualityInput.value = 95;
        qualityVal.textContent = "95%";
      }
      targetKbInput.value = "";
      syncKbChips("");
      pendingDimEdit = false;
      renderDisplay();
      showToast(`✨ Clean HD Ready (${w}×${h} px)!`, "success");
    } catch (err) {
      console.error(err);
      showToast(`HD Enhance failed: ${err.message}`, "error");
    } finally {
      setBusy(false);
    }
  }

  if (hdCleanBtn) hdCleanBtn.addEventListener("click", runCleanAndHdEnhance);
  if (applyHdBtn) applyHdBtn.addEventListener("click", runCleanAndHdEnhance);

  // Filters
  [brightInput, contrastInput, saturateInput, blurInput, grayInput, sepiaInput, invertInput].forEach((el) => {
    el.addEventListener("input", () => {
      syncFilterLabels();
      renderDisplay();
    });
  });

  document.querySelectorAll(".ie-filter-preset").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!originalImage) return;
      const preset = btn.dataset.filter;
      const map = {
        none: { bright: 100, contrast: 100, saturate: 100, blur: 0, gray: 0, sepia: 0, invert: false },
        vivid: { bright: 106, contrast: 122, saturate: 145, blur: 0, gray: 0, sepia: 0, invert: false },
        bw: { bright: 102, contrast: 118, saturate: 100, blur: 0, gray: 100, sepia: 0, invert: false },
        vintage: { bright: 105, contrast: 95, saturate: 85, blur: 0, gray: 10, sepia: 55, invert: false },
        warm: { bright: 104, contrast: 106, saturate: 125, blur: 0, gray: 0, sepia: 25, invert: false },
        cool: { bright: 102, contrast: 108, saturate: 90, blur: 0, gray: 15, sepia: 0, invert: false },
      };
      setFilterState(map[preset] || map.none);
      renderDisplay();
    });
  });

  // Interactive Crop
  function getCanvasDisplayRect() {
    const cRect = canvas.getBoundingClientRect();
    const pRect = canvasContainer.getBoundingClientRect();
    return {
      left: cRect.left - pRect.left,
      top: cRect.top - pRect.top,
      width: cRect.width,
      height: cRect.height,
    };
  }

  function updateCropBoxDom() {
    cropBox.style.left = `${cropRect.x}px`;
    cropBox.style.top = `${cropRect.y}px`;
    cropBox.style.width = `${cropRect.w}px`;
    cropBox.style.height = `${cropRect.h}px`;
  }

  function startCropMode() {
    if (!originalImage) return;
    stopDrawMode();
    cropActive = true;
    cropOverlay.classList.remove("hidden");
    toggleCropBtn.textContent = "✕ Cancel Crop";
    applyCropBtn.disabled = false;
    const r = getCanvasDisplayRect();
    const padX = r.width * 0.12;
    const padY = r.height * 0.12;
    cropRect = {
      x: r.left + padX,
      y: r.top + padY,
      w: Math.max(30, r.width - padX * 2),
      h: Math.max(30, r.height - padY * 2),
    };
    enforceCropAspect();
    updateCropBoxDom();
  }

  function stopCropMode() {
    cropActive = false;
    cropOverlay.classList.add("hidden");
    toggleCropBtn.textContent = "✂ Start Crop";
    applyCropBtn.disabled = true;
  }

  function enforceCropAspect() {
    const ratio = cropAspect.value === "free" ? null : parseFloat(cropAspect.value);
    if (!ratio) return;
    const r = getCanvasDisplayRect();
    let newH = cropRect.w / ratio;
    if (cropRect.y + newH > r.top + r.height) {
      newH = r.top + r.height - cropRect.y;
      cropRect.w = newH * ratio;
    }
    cropRect.h = Math.max(20, newH);
  }

  cropAspect.addEventListener("change", () => {
    if (cropActive) {
      enforceCropAspect();
      updateCropBoxDom();
    }
  });

  toggleCropBtn.addEventListener("click", () => {
    if (cropActive) stopCropMode();
    else startCropMode();
  });

  // Crop drag/resize pointer handling
  let dragMode = null;
  let dragStart = null;
  let startBox = null;

  cropBox.addEventListener("pointerdown", (e) => {
    if (!cropActive) return;
    e.preventDefault();
    const handle = e.target.dataset && e.target.dataset.handle;
    dragMode = handle || "move";
    dragStart = { x: e.clientX, y: e.clientY };
    startBox = { ...cropRect };
    if (cropBox.setPointerCapture) {
      try { cropBox.setPointerCapture(e.pointerId); } catch {}
    }
  });

  window.addEventListener("pointermove", (e) => {
    if (!dragMode || !cropActive) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    const r = getCanvasDisplayRect();
    const minSz = 24;
    const aspect = cropAspect.value === "free" ? null : parseFloat(cropAspect.value);

    if (dragMode === "move") {
      cropRect.x = Math.max(r.left, Math.min(r.left + r.width - startBox.w, startBox.x + dx));
      cropRect.y = Math.max(r.top, Math.min(r.top + r.height - startBox.h, startBox.y + dy));
    } else {
      let { x, y, w, h } = startBox;
      if (dragMode.includes("e")) w = Math.max(minSz, Math.min(r.left + r.width - x, startBox.w + dx));
      if (dragMode.includes("s")) h = Math.max(minSz, Math.min(r.top + r.height - y, startBox.h + dy));
      if (dragMode.includes("w")) {
        const nx = Math.max(r.left, Math.min(startBox.x + startBox.w - minSz, startBox.x + dx));
        w = startBox.w + (startBox.x - nx);
        x = nx;
      }
      if (dragMode.includes("n")) {
        const ny = Math.max(r.top, Math.min(startBox.y + startBox.h - minSz, startBox.y + dy));
        h = startBox.h + (startBox.y - ny);
        y = ny;
      }
      if (aspect) {
        h = Math.max(minSz, w / aspect);
        if (y + h > r.top + r.height) {
          h = r.top + r.height - y;
          w = h * aspect;
        }
      }
      cropRect = { x, y, w, h };
    }
    updateCropBoxDom();
  });

  window.addEventListener("pointerup", () => {
    dragMode = null;
  });

  applyCropBtn.addEventListener("click", () => {
    if (!cropActive || !originalImage) return;
    const r = getCanvasDisplayRect();
    const scaleX = canvas.width / r.width;
    const scaleY = canvas.height / r.height;
    const sx = Math.max(0, Math.round((cropRect.x - r.left) * scaleX));
    const sy = Math.max(0, Math.round((cropRect.y - r.top) * scaleY));
    const sw = Math.max(1, Math.min(canvas.width - sx, Math.round(cropRect.w * scaleX)));
    const sh = Math.max(1, Math.min(canvas.height - sy, Math.round(cropRect.h * scaleY)));

    pushHistory();
    bakeAngleAndFiltersIfNeeded();
    const tmp = document.createElement("canvas");
    tmp.width = sw;
    tmp.height = sh;
    tmp.getContext("2d").drawImage(workingCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    workingCanvas.width = sw;
    workingCanvas.height = sh;
    workingCtx.drawImage(tmp, 0, 0);
    stopCropMode();
    renderDisplay();
    showToast(`Cropped to ${sw}×${sh} px`, "success");
  });

  // Text Stamp
  textOpacity.addEventListener("input", () => {
    textOpVal.textContent = `${textOpacity.value}%`;
  });

  applyTextBtn.addEventListener("click", () => {
    if (!originalImage) return;
    const txt = textStr.value.trim();
    if (!txt) {
      showToast("Enter some text first.", "error");
      return;
    }
    pushHistory();
    bakeAngleAndFiltersIfNeeded();
    const sz = Math.max(10, Number(textSize.value) || 42);
    const pad = Math.max(20, Math.round(sz * 0.7));
    workingCtx.save();
    workingCtx.globalAlpha = Number(textOpacity.value) / 100;
    workingCtx.font = `700 ${sz}px "Segoe UI", Arial, sans-serif`;
    workingCtx.fillStyle = textColor.value;
    workingCtx.shadowColor = "rgba(0,0,0,0.45)";
    workingCtx.shadowBlur = 4;

    const pos = textPos.value;
    let x = workingCanvas.width / 2;
    let y = workingCanvas.height / 2;
    if (pos === "center") {
      workingCtx.textAlign = "center";
      workingCtx.textBaseline = "middle";
    } else if (pos === "top-left") {
      workingCtx.textAlign = "left";
      workingCtx.textBaseline = "top";
      x = pad; y = pad;
    } else if (pos === "top-right") {
      workingCtx.textAlign = "right";
      workingCtx.textBaseline = "top";
      x = workingCanvas.width - pad; y = pad;
    } else if (pos === "bottom-left") {
      workingCtx.textAlign = "left";
      workingCtx.textBaseline = "bottom";
      x = pad; y = workingCanvas.height - pad;
    } else {
      workingCtx.textAlign = "right";
      workingCtx.textBaseline = "bottom";
      x = workingCanvas.width - pad; y = workingCanvas.height - pad;
    }
    workingCtx.fillText(txt, x, y);
    workingCtx.restore();
    renderDisplay();
    showToast("Text stamped onto image!", "success");
  });

  // Freehand Draw
  brushSize.addEventListener("input", () => {
    brushSizeVal.textContent = `${brushSize.value}px`;
  });

  function stopDrawMode() {
    drawActive = false;
    canvas.style.cursor = "default";
    toggleDrawBtn.textContent = "✏️ Enable Draw Mode";
  }

  toggleDrawBtn.addEventListener("click", () => {
    if (!originalImage) return;
    if (drawActive) {
      stopDrawMode();
    } else {
      stopCropMode();
      drawActive = true;
      canvas.style.cursor = "crosshair";
      toggleDrawBtn.textContent = "✓ Finish Drawing";
      showToast("Draw directly on the image!", "info");
    }
  });

  let isDrawing = false;
  let lastPt = null;

  function toWorkingCoords(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * workingCanvas.width,
      y: ((clientY - r.top) / r.height) * workingCanvas.height,
    };
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (!drawActive || !originalImage) return;
    e.preventDefault();
    bakeAngleAndFiltersIfNeeded();
    pushHistory();
    isDrawing = true;
    lastPt = toWorkingCoords(e.clientX, e.clientY);
  });

  window.addEventListener("pointermove", (e) => {
    if (!isDrawing || !drawActive) return;
    const pt = toWorkingCoords(e.clientX, e.clientY);
    workingCtx.save();
    workingCtx.strokeStyle = brushColor.value;
    workingCtx.lineWidth = Number(brushSize.value) * (workingCanvas.width / canvas.getBoundingClientRect().width);
    workingCtx.lineCap = "round";
    workingCtx.lineJoin = "round";
    workingCtx.beginPath();
    workingCtx.moveTo(lastPt.x, lastPt.y);
    workingCtx.lineTo(pt.x, pt.y);
    workingCtx.stroke();
    workingCtx.restore();
    lastPt = pt;
    renderDisplay(true);
  });

  window.addEventListener("pointerup", () => {
    if (isDrawing) {
      isDrawing = false;
      scheduleSizeEstimate();
    }
  });

  // --- Advanced Studio: Remove White/Paper BG (Transparent PNG) ---
  if (bgTolInput && bgTolVal) {
    bgTolInput.addEventListener("input", () => {
      bgTolVal.textContent = `${bgTolInput.value}`;
    });
  }

  if (removeBgBtn) {
    removeBgBtn.addEventListener("click", () => {
      if (!originalImage) return showToast("Open an image or signature photo first.", "error");
      bakeAngleAndFiltersIfNeeded();
      pushHistory();
      const tol = Number(bgTolInput ? bgTolInput.value : 215);
      const feather = 28;
      const imgData = workingCtx.getImageData(0, 0, workingCanvas.width, workingCanvas.height);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (sat < 0.2 && lum >= tol) {
          d[i + 3] = 0;
        } else if (sat < 0.22 && lum >= tol - feather) {
          const keep = Math.max(0, Math.min(1, (tol - lum) / feather));
          d[i + 3] = Math.round(d[i + 3] * keep);
        }
      }
      workingCtx.putImageData(imgData, 0, 0);
      const fillCol = bgReplaceSel ? bgReplaceSel.value : "transparent";
      if (fillCol && fillCol !== "transparent") {
        const bgC = document.createElement("canvas");
        bgC.width = workingCanvas.width;
        bgC.height = workingCanvas.height;
        const bctx = bgC.getContext("2d");
        bctx.fillStyle = fillCol;
        bctx.fillRect(0, 0, bgC.width, bgC.height);
        bctx.drawImage(workingCanvas, 0, 0);
        workingCtx.clearRect(0, 0, workingCanvas.width, workingCanvas.height);
        workingCtx.drawImage(bgC, 0, 0);
        showToast("Background updated!", "success");
      } else {
        formatSelect.value = "image/png";
        qualityGroup.classList.add("hidden");
        targetKbInput.value = "";
        showToast("White/paper background removed! Format set to PNG.", "success");
      }
      renderDisplay(true);
      scheduleSizeEstimate();
    });
  }

  // --- Advanced Studio: SSC / Govt Exam Name & DOP Strip ---
  if (applySscBtn) {
    applySscBtn.addEventListener("click", () => {
      if (!originalImage) return showToast("Open a passport photo first.", "error");
      const nm = (sscNameInput ? sscNameInput.value : "").trim().toUpperCase();
      const dt = (sscDateInput ? sscDateInput.value : "").trim();
      if (!nm && !dt) return showToast("Enter Name or Date of Photo first.", "error");
      bakeAngleAndFiltersIfNeeded();
      pushHistory();
      const w = workingCanvas.width;
      const h = workingCanvas.height;
      const stripH = Math.max(38, Math.round(h * (nm && dt ? 0.17 : 0.11)));
      workingCtx.fillStyle = "#ffffff";
      workingCtx.fillRect(0, h - stripH, w, stripH);
      workingCtx.strokeStyle = "#cbd5e1";
      workingCtx.lineWidth = 1;
      workingCtx.beginPath();
      workingCtx.moveTo(0, h - stripH);
      workingCtx.lineTo(w, h - stripH);
      workingCtx.stroke();

      workingCtx.fillStyle = "#0f172a";
      workingCtx.textAlign = "center";
      workingCtx.textBaseline = "middle";
      const fontSize = Math.max(11, Math.min(28, Math.round(stripH * (nm && dt ? 0.34 : 0.52))));
      workingCtx.font = `700 ${fontSize}px Arial, sans-serif`;
      if (nm && dt) {
        workingCtx.fillText(nm, w / 2, h - stripH * 0.68, w - 12);
        workingCtx.fillText(`DOP: ${dt}`, w / 2, h - stripH * 0.28, w - 12);
      } else {
        workingCtx.fillText(nm || `DOP: ${dt}`, w / 2, h - stripH / 2, w - 12);
      }
      renderDisplay(true);
      scheduleSizeEstimate();
      showToast("Added Name & Date strip onto photo!", "success");
    });
  }

  // --- Advanced Studio: Batch Resize & Compress (Min 10KB Guaranteed) ---
  if (batchInput) {
    batchInput.addEventListener("change", async () => {
      const files = Array.from(batchInput.files || []).filter(isImageFile);
      batchInput.value = "";
      if (!files.length) return;
      const presetVal = quickPresetSel ? quickPresetSel.value : "";
      let pW = 0, pH = 0, pKb = Number(targetKbInput.value) || 0;
      if (presetVal && presetVal.includes("x")) {
        const [dPart, kPart] = presetVal.split("|");
        [pW, pH] = dPart.split("x").map(Number);
        if (!pKb && kPart) pKb = Number(kPart);
      }
      const enforceMin10 = min10KbCb ? min10KbCb.checked : true;

      setBusy(true, `Batch compressing ${files.length} images...`, 0);
      try {
        for (let i = 0; i < files.length; i++) {
          setBusy(true, `Processing ${i + 1} of ${files.length}: ${files[i].name}`, Math.round(((i + 1) / files.length) * 100));
          const url = URL.createObjectURL(files[i]);
          try {
            const img = await new Promise((res, rej) => {
              const im = new Image();
              im.onload = () => res(im);
              im.onerror = rej;
              im.src = url;
            });
            const targetW = pW > 0 ? pW : img.width;
            const targetH = pH > 0 ? pH : img.height;
            const c = resizeCanvasCopy(img, targetW, targetH, "image/jpeg");
            const res = await compressCanvasToTarget(c, "image/jpeg", pKb, enforceMin10, qualityInput.value, true);
            if (res && res.blob) {
              downloadBlob(res.blob, `${stripExt(files[i].name)}_resized.jpg`);
            }
          } finally {
            URL.revokeObjectURL(url);
          }
        }
        showToast(`Batch exported ${files.length} image(s)!`, "success");
      } catch (err) {
        console.error(err);
        showToast(`Batch failed: ${err.message}`, "error");
      } finally {
        setBusy(false);
      }
    });
  }

  // --- Advanced Studio: Printable Passport / Stamp Photo Sheet ---
  function buildPhotoSheetCanvas(layoutKey) {
    const src = exportFinalCanvas();
    const layouts = {
      "4x6-8": { w: 1200, h: 1800, cols: 2, rows: 4, label: "4x6_8_photos" },
      "a4-24": { w: 2480, h: 3508, cols: 4, rows: 6, label: "A4_24_passport" },
      "a4-35": { w: 2480, h: 3508, cols: 5, rows: 7, label: "A4_35_stamp" },
    };
    const cfg = layouts[layoutKey] || layouts["a4-24"];
    const c = document.createElement("canvas");
    c.width = cfg.w;
    c.height = cfg.h;
    const g = c.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, cfg.w, cfg.h);

    const padX = Math.round(cfg.w * 0.05);
    const padY = Math.round(cfg.h * 0.05);
    const gap = Math.round(cfg.w * 0.018);
    const cellW = Math.floor((cfg.w - padX * 2 - gap * (cfg.cols - 1)) / cfg.cols);
    const cellH = Math.floor((cfg.h - padY * 2 - gap * (cfg.rows - 1)) / cfg.rows);

    for (let r = 0; r < cfg.rows; r++) {
      for (let col = 0; col < cfg.cols; col++) {
        const x = padX + col * (cellW + gap);
        const y = padY + r * (cellH + gap);
        const scale = Math.min(cellW / src.width, cellH / src.height);
        const dw = Math.round(src.width * scale);
        const dh = Math.round(src.height * scale);
        const dx = x + Math.round((cellW - dw) / 2);
        const dy = y + Math.round((cellH - dh) / 2);
        g.drawImage(src, dx, dy, dw, dh);
        g.strokeStyle = "#cbd5e1";
        g.lineWidth = 2;
        g.strokeRect(dx, dy, dw, dh);
      }
    }
    return { canvas: c, label: cfg.label, isA4: layoutKey !== "4x6-8" };
  }

  if (makeSheetPngBtn) {
    makeSheetPngBtn.addEventListener("click", () => {
      if (!originalImage) return showToast("Open a passport/ID photo first.", "error");
      applyPendingDimensions(true);
      const { canvas: sheet, label } = buildPhotoSheetCanvas(sheetLayoutSel ? sheetLayoutSel.value : "a4-24");
      sheet.toBlob((blob) => {
        if (!blob) return;
        const fname = `${(outNameInput.value || "passport").trim()}_${label}.png`;
        downloadBlob(blob, fname);
        showToast(`Created print sheet ${fname} (${formatBytes(blob.size)})`, "success");
      }, "image/png");
    });
  }

  if (makeSheetPdfBtn) {
    makeSheetPdfBtn.addEventListener("click", () => {
      if (!originalImage || !window.jspdf) return showToast("Open a passport/ID photo first.", "error");
      applyPendingDimensions(true);
      const { canvas: sheet, label, isA4 } = buildPhotoSheetCanvas(sheetLayoutSel ? sheetLayoutSel.value : "a4-24");
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: isA4 ? "a4" : [101.6, 152.4],
      });
      const pw = pdf.internal.pageSize.getWidth();
      const ph = pdf.internal.pageSize.getHeight();
      pdf.addImage(sheet.toDataURL("image/jpeg", 0.94), "JPEG", 0, 0, pw, ph);
      const fname = `${(outNameInput.value || "passport").trim()}_${label}.pdf`;
      downloadBlob(pdf.output("blob"), fname);
      showToast(`Saved printable PDF ${fname}`, "success");
    });
  }

  // --- Advanced Studio: Live Digital Signature Pad ---
  if (sigCanvas) {
    const sCtx = sigCanvas.getContext("2d");
    let sigDrawing = false;
    let sigLast = null;
    let sigHasInk = false;

    const sigPos = (e) => {
      const r = sigCanvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / r.width) * sigCanvas.width,
        y: ((e.clientY - r.top) / r.height) * sigCanvas.height,
      };
    };

    sigCanvas.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      sigDrawing = true;
      sigHasInk = true;
      sigLast = sigPos(e);
      sigCanvas.setPointerCapture(e.pointerId);
    });

    sigCanvas.addEventListener("pointermove", (e) => {
      if (!sigDrawing) return;
      const pt = sigPos(e);
      sCtx.strokeStyle = sigColorSel ? sigColorSel.value : "#0f172a";
      sCtx.lineWidth = 4;
      sCtx.lineCap = "round";
      sCtx.lineJoin = "round";
      sCtx.beginPath();
      sCtx.moveTo(sigLast.x, sigLast.y);
      sCtx.lineTo(pt.x, pt.y);
      sCtx.stroke();
      sigLast = pt;
    });

    window.addEventListener("pointerup", () => {
      sigDrawing = false;
    });

    if (sigClearBtn) {
      sigClearBtn.addEventListener("click", () => {
        sCtx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
        sigHasInk = false;
      });
    }

    if (sigLoadBtn) {
      sigLoadBtn.addEventListener("click", () => {
        if (!sigHasInk) return showToast("Draw your signature in the box first.", "error");
        sigCanvas.toBlob((blob) => {
          if (!blob) return;
          const file = new File([blob], "signature.png", { type: "image/png" });
          handleFiles([file]);
          formatSelect.value = "image/png";
          qualityGroup.classList.add("hidden");
          showToast("Signature loaded into Editor! Set 15KB/JPG or download transparent PNG.", "success");
        }, "image/png");
      });
    }

    if (sigStampBtn) {
      sigStampBtn.addEventListener("click", () => {
        if (!originalImage) return showToast("Open an image/document first, or click 'Use as Image'.", "error");
        if (!sigHasInk) return showToast("Draw your signature in the box first.", "error");
        bakeAngleAndFiltersIfNeeded();
        pushHistory();
        const targetW = Math.round(workingCanvas.width * 0.28);
        const targetH = Math.round(targetW * (sigCanvas.height / sigCanvas.width));
        const margin = Math.round(workingCanvas.width * 0.04);
        workingCtx.drawImage(
          sigCanvas,
          workingCanvas.width - targetW - margin,
          workingCanvas.height - targetH - margin,
          targetW,
          targetH
        );
        renderDisplay(true);
        scheduleSizeEstimate();
        showToast("Signature stamped onto bottom-right of image!", "success");
      });
    }
  }

  // Export Settings & Actions
  formatSelect.addEventListener("change", () => {
    qualityGroup.classList.toggle("hidden", formatSelect.value === "image/png");
    scheduleSizeEstimate();
  });

  qualityInput.addEventListener("input", () => {
    qualityVal.textContent = `${qualityInput.value}%`;
    scheduleSizeEstimate();
  });

  let isExporting = false;
  async function doDownload() {
    if (!originalImage) return showToast("Pehle ek image open karein.", "error");
    if (isExporting) return;
    isExporting = true;
    try {
      applyPendingDimensions(true);
      const res = await buildOptimizedBlob(true);
      const blob = res && res.blob;
      if (!blob) return showToast("Export failed.", "error");
      const mime = res.mime || "image/jpeg";
      const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const fname = `${(outNameInput.value || "edited-image").trim()}.${ext}`;
      downloadBlob(blob, fname);
      showToast(`Saved ${fname} (${res.width}×${res.height} • ${formatBytes(blob.size)})`, "success");
    } finally {
      isExporting = false;
    }
  }

  downloadBtn.addEventListener("click", doDownload);
  if (downloadBtn2) downloadBtn2.addEventListener("click", doDownload);
  if (quickSaveBtn) {
    quickSaveBtn.addEventListener("click", doDownload);
  }

  sendToPdfBtn.addEventListener("click", () => {
    if (!originalImage || !window.DocuApp.imageToPdfQueueHook) return;
    applyPendingDimensions(true);
    exportFinalCanvas(formatSelect.value).toBlob(
      (blob) => {
        if (!blob) return;
        const fname = `${(outNameInput.value || "edited-image").trim()}.png`;
        const file = new File([blob], fname, { type: "image/png" });
        window.DocuApp.imageToPdfQueueHook([file]);
        switchTab("image-to-pdf");
        showToast("Edited image added to Image → PDF queue!", "success");
      },
      "image/png"
    );
  });
})();
