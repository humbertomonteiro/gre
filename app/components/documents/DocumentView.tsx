import { DocumentModel, GAP } from "@/core/application/documents/documentTypes";

/** Renderiza um texto com as lacunas (GAP) sublinhadas. */
function TextWithGaps({ text }: { text: string }) {
  const parts = text.split(GAP);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 && (
            <span className="inline-block min-w-40 border-b border-slate-500 align-baseline" aria-label="campo para preenchimento manual">
              &nbsp;
            </span>
          )}
        </span>
      ))}
    </>
  );
}

/**
 * Renderização imprimível de um documento do aluno. O CSS de
 * impressão (na página) esconde o restante da interface; aqui só
 * entra o documento.
 */
export default function DocumentView({
  document,
  schoolName,
}: {
  document: DocumentModel;
  schoolName?: string;
}) {
  return (
    <article className="bg-white p-8 sm:p-10 print:p-0 rounded-2xl shadow-sm border border-slate-200 print:shadow-none print:border-none text-slate-800">
      <header className="text-center mb-8 pb-6 border-b border-slate-300">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-600">
          {schoolName?.trim() ? schoolName : <TextWithGaps text={GAP} />}
        </p>
        <h1 className="text-xl sm:text-2xl font-bold uppercase tracking-wide mt-3">
          {document.title}
        </h1>
        {document.subtitle && (
          <p className="text-slate-600 text-sm mt-1">{document.subtitle}</p>
        )}
        <p className="text-slate-600 text-sm mt-2">
          Aluno(a): <strong>{document.studentName}</strong>
        </p>
      </header>

      {document.sections.map((section, index) => (
        <section key={index} className="mb-6">
          {section.heading && (
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-600 mb-3">
              {section.heading}
            </h2>
          )}
          {section.paragraphs?.map((paragraph, i) => (
            <p key={i} className="leading-relaxed mb-3 text-justify">
              <TextWithGaps text={paragraph} />
            </p>
          ))}
          {section.items && section.items.length > 0 && (
            <ul className="list-disc list-inside space-y-1 mb-3 ml-2">
              {section.items.map((item, i) => (
                <li key={i} className="leading-relaxed">
                  <TextWithGaps text={item} />
                </li>
              ))}
            </ul>
          )}
          {section.fields && section.fields.length > 0 && (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 mb-3">
              {section.fields.map((field, i) => (
                <div key={i} className="flex gap-2">
                  <dt className="font-medium text-slate-600 shrink-0">
                    {field.label}:
                  </dt>
                  <dd>
                    <TextWithGaps text={field.value} />
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {section.table && (
            <div className="overflow-x-auto mb-3">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr>
                    {section.table.headers.map((header, i) => (
                      <th
                        key={i}
                        className="border border-slate-300 bg-slate-50 px-3 py-2 text-left font-semibold"
                      >
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {section.table.rows.map((row, i) => (
                    <tr
                      key={i}
                      className={
                        section.table!.highlightRowIndex === i
                          ? "bg-amber-50 font-semibold"
                          : undefined
                      }
                    >
                      {row.map((cell, j) => (
                        <td key={j} className="border border-slate-300 px-3 py-2">
                          <TextWithGaps text={cell} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                {section.table.total && (
                  <tfoot>
                    <tr>
                      <td
                        colSpan={section.table.headers.length - 1}
                        className="border border-slate-300 px-3 py-2 font-semibold text-right"
                      >
                        {section.table.total.label}
                      </td>
                      <td className="border border-slate-300 px-3 py-2 font-semibold">
                        {section.table.total.value}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </section>
      ))}

      <div className="border-t border-slate-300 pt-6 mt-8">
        <p className="text-center text-slate-700 mb-14">
          <TextWithGaps text={document.placeAndDate} />
        </p>
        <div
          className={`grid gap-12 ${
            document.signatures.length > 2 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2"
          }`}
        >
          {document.signatures.map((signature, i) => (
            <div key={i} className="text-center">
              <div className="border-b border-slate-500 mb-2 h-10" />
              <p className="text-sm font-medium">
                <TextWithGaps text={signature.name} />
              </p>
              <p className="text-xs text-slate-600">{signature.role}</p>
            </div>
          ))}
        </div>
        {document.footerNote && (
          <p className="text-xs text-slate-500 mt-10 text-center">
            {document.footerNote}
          </p>
        )}
      </div>
    </article>
  );
}
