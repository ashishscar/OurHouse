import {reviewReceiptDocument} from './label-document.mjs';

const scanner = window.OurHouseReceipts;
if (scanner) {
  const {documentFrom} = scanner;
  scanner.documentFrom = (pages, source, options) => reviewReceiptDocument(documentFrom, pages, source, options);
}
