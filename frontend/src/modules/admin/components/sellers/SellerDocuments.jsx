import React from "react";

/**
 * What a seller gave when he registered: GST number and the documents (photos / PDFs) with a View button.
 * `files` is the list the server makes (sellerAdminUtils.formatSellerDocumentFiles): { key, label, url, isViewable, fileType }
 */
const SellerDocuments = ({ gstNumber = "", files = [] }) => {
  const list = Array.isArray(files) ? files : [];
  return (
    <div data-testid="seller-documents-box">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 mb-2">
        <p className="text-xs font-bold text-slate-700" data-testid="seller-gst-line">
          GST No: {gstNumber ? <span className="tracking-wide">{gstNumber}</span> : <span className="text-rose-500">not given</span>}
        </p>
        <p className="text-[11px] font-medium text-slate-400">{list.length} document{list.length === 1 ? "" : "s"}</p>
      </div>
      {list.length === 0 ? (
        <p className="text-xs font-medium text-slate-400" data-testid="seller-documents-empty">No documents were saved for this seller.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {list.map((doc) => (
            <div key={doc.key} data-testid={`seller-doc-${doc.key}`} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-white px-3 py-2">
              <div className="min-w-0">
                <p className="text-xs font-bold leading-tight text-slate-800 break-words">{doc.label}</p>
                <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{doc.fileType === "pdf" ? "PDF" : "Photo"}</p>
              </div>
              {doc.isViewable ? (
                <a
                  href={doc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white hover:bg-slate-700"
                >
                  View
                </a>
              ) : (
                <span className="shrink-0 text-[10px] font-semibold text-amber-600">No file</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SellerDocuments;
