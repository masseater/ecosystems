import type { Reader } from "#/document/index.ts";

import { docReader } from "./doc.ts";
import { MAIL_READERS } from "./mbox.ts";
import { notebookReader } from "./notebook.ts";
import { imageReaderOf } from "./ocr.ts";
import type { OcrOptions } from "./ocr.ts";
import { OFFICE_READERS } from "./office.ts";
import { outlookReader } from "./outlook.ts";
import { pdfReaderOf } from "./pdf.ts";
import { pptReader } from "./ppt.ts";
import { SPREADSHEET_READERS } from "./spreadsheet.ts";

/**
 * Every document reader the library knows, with OCR set up as the caller asks for PDFs and images.
 */
export const readersWith = (ocr: OcrOptions): readonly Reader[] => [
  pdfReaderOf(ocr),
  imageReaderOf(ocr),
  ...OFFICE_READERS,
  ...SPREADSHEET_READERS,
  notebookReader,
  outlookReader,
  docReader,
  pptReader,
  ...MAIL_READERS,
];

/**
 * Every document reader, running OCR with the default languages and worker settings.
 * @hime5 injection-bisect.readers.default-readers
 */
export const DEFAULT_READERS = readersWith({});
