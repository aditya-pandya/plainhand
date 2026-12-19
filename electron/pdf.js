'use strict';

function pdfFilename(name) {
  const base = (typeof name === 'string' ? name : '')
    .replace(/[\\/:\x00-\x1f\x7f]/g, '_')
    .replace(/\.(?:md|markdown|txt|html?|pdf)$/i, '')
    .trim()
    .slice(0, 140);
  return (base || 'Untitled') + '.pdf';
}

function pdfOptions({ name, headerFooter } = {}) {
  const displayHeaderFooter = headerFooter === true;
  const title = pdfFilename(name).slice(0, -4).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));

  return {
    displayHeaderFooter,
    printBackground: false,
    pageSize: 'Letter',
    margins: { top: 0.7, bottom: 0.7, left: 0.6, right: 0.6 },
    ...(displayHeaderFooter && {
      headerTemplate: `<div style="font-size:9px;width:100%;margin:0 0.6in;color:#555">${title}</div>`,
      footerTemplate: '<div style="font-size:9px;width:100%;text-align:center;color:#555"><span class="pageNumber"></span> / <span class="totalPages"></span></div>'
    })
  };
}

module.exports = { pdfFilename, pdfOptions };
