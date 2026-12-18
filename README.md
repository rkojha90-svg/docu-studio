# DocuStudio

All-in-one offline-capable Android Material 3 styled document & image toolkit:

- **Document Scanner**: Windows WIA hardware scanner (`Start_DocuStudio.bat`), live Webcam capture, 4-corner perspective straightener, Magic Color / B&W Document / Grayscale filters, multi-page PDF export, and **OCR (Printed + Handwritten Text) -> Word / Excel**.
- **Image Resize & Editor**: Quick form presets (Passport, PAN/Aadhaar, Signature, Govt Exam, A4, HD, Full HD), smart target-KB compression (minimum 10 KB guarantee), interactive crop, rotate/flip, filters, text/watermark, brush draw.
- **Image -> PDF**: Merge & reorder multiple images into A4 / Letter / Legal / Fit PDF.
- **PDF -> Word (`.docx`)**: Smart text/headings/tables extraction or visual page mode.
- **Word (`.docx`) -> PDF**: Live A4 preview with clean page-break export & vector print.
- **Excel -> PDF**: Multi-sheet `.xlsx` / `.xls` / `.csv` vector PDF table export.
- **PDF -> Excel (`.xlsx` / `.csv`)**: Coordinate-based table reconstruction with live preview.

## Local Windows Launch
Double-click `Start_DocuStudio.bat` for desktop app mode + WIA Scanner & Windows OCR APIs.

## Web / Vercel Deployment
`node scripts/fetch-vendor.mjs` fetches all browser vendor bundles into `vendor/` during build.
