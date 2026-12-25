"use client";

const HALF = "M29 14 Q29 6.5 21.5 6.5 A10 10 0 0 0 11.5 18 A15.5 15.5 0 0 0 11.5 46 A10 10 0 0 0 21.5 57.5 Q29 57.5 29 50 Z";
const Half = ({ second }: { second?: boolean }) => <svg viewBox="0 0 64 64" aria-hidden="true" className={second ? "is-second" : undefined}>
  <path d={HALF} fill={second ? "#ff6b35" : "none"} stroke="#111113" strokeWidth="4.4" strokeLinejoin="round" transform={second ? "matrix(-1 0 0 1 64 0)" : undefined} />
</svg>;

/** The first start: the two halves of the app's mark meet above a running line. */
export function StartLoading() {
  return <div className="sb-start" role="status" aria-label="Wissenssammlung wird geladen">
    <div className="sb-start-mark"><Half /><Half second /></div>
    <LoadingLine />
  </div>;
}

export const LoadingLine = ({ className = "" }: { className?: string }) => <div className={"sb-line " + className} aria-hidden="true"><i /></div>;

/** A view whose program part is still on its way. Appears only when that takes a moment. */
export const ViewLoading = () => <div className="sb-view-loading" role="status" aria-label="Ansicht wird geladen"><LoadingLine /></div>;
