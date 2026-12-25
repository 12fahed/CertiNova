const MM_PER_INCH = 25.4

export function mmToPx(mm: number, dpi = 96): number {
  return (mm / MM_PER_INCH) * dpi
}

export { RECORD_PDF_SAVE_OPTIONS, attachRecordToPdf, savePdfWithRecord } from './pdf-record.ts'
