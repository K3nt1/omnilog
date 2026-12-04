/**
 * Tutoriel d'un import : étapes numérotées, temps à prévoir, ce qui est repris (et ce qui ne l'est pas), et quoi faire
 * si ça bloque (replié).
 */
export function ImportGuide({
  time,
  steps,
  imported,
  notImported,
  help,
}: {
  time: string;
  steps: React.ReactNode[];
  imported: string;
  notImported?: string;
  help?: React.ReactNode[];
}) {
  return (
    <div className="mb-4 space-y-3 text-sm">
      <p className="text-xs text-white/50">⏱ {time}</p>
      <ol className="list-decimal space-y-1.5 pl-5 text-white/85">
        {steps.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
      <p className="text-xs text-white/60">
        <strong className="text-white/80">Repris :</strong> {imported}
        {notImported && (
          <>
            {" "}
            <strong className="text-white/80">Pas repris :</strong> {notImported}
          </>
        )}
      </p>
      {help && help.length > 0 && (
        <details className="rounded-lg bg-white/5 px-3 py-2 text-xs text-white/70">
          <summary className="cursor-pointer text-white/80">Ça bloque ?</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {help.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** Lien externe d'un tutoriel. */
export function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">
      {children}
    </a>
  );
}

/** Nom d'un bouton ou d'un menu, tel qu'il apparaît sur le site. */
export function Ui({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold text-white">« {children} »</strong>;
}
