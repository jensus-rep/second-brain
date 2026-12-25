import { useEffect, useState, type RefObject } from "react";

export type Heading = { id: string; title: string; level: number };

/** The headings of an entry that is shown, the one being read and the way to each of them. Without a scroll container of its own the page scrolls. */
export function useOutline(articleRef: RefObject<HTMLElement | null>, prefix: string, content: string, scrollRef?: RefObject<HTMLElement | null>) {
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [active, setActive] = useState("");
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const items = Array.from(articleRef.current?.querySelectorAll<HTMLElement>(`[id^="${prefix}-"]`) ?? []);
      setHeadings(items.map(element => ({ id: element.id, title: element.textContent ?? "", level: Number(element.tagName.slice(1)) })));
      setActive(items[0]?.id ?? "");
    });
    return () => cancelAnimationFrame(frame);
  }, [articleRef, prefix, content]);
  useEffect(() => {
    if (!headings.length || scrollRef && !scrollRef.current) return;
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActive(visible[0].target.id);
    }, { root: scrollRef?.current ?? null, rootMargin: "-5% 0px -65% 0px" });
    for (const heading of headings) {
      const element = articleRef.current?.querySelector(`[id="${heading.id}"]`);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [articleRef, scrollRef, headings]);
  function jump(id: string) {
    const element = articleRef.current?.querySelector<HTMLElement>(`[id="${id}"]`);
    element?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
    element?.setAttribute("tabindex", "-1");
    element?.focus({ preventScroll: true });
    setActive(id);
  }
  return { headings, active, jump };
}
