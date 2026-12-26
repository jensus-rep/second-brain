"use client";
import { Children, isValidElement, memo, useMemo } from "react";
import ReactMarkdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Diagram } from "./diagram";
import { Figure } from "./visual";
import { GlossaryTerm, rehypeGlossary, useGlossary } from "./glossary-context";
import { isPrivateImage } from "@/lib/brain/media";
import { GLOSSARY_TAG } from "@/lib/brain/glossary";
import { rehypeTranslations, TRANSLATION_LINK, TRANSLATION_TAG } from "@/lib/brain/translations";
import { TranslationProvider, TranslationTerm } from "./translation-term";
import { rehypeSpoken, SPOKEN_TAG } from "@/lib/brain/spoken";
import { SpokenTerm, useLexicon } from "./spoken";
import { blockKind } from "@/lib/brain/content-blocks";
import { LearningBlock } from "./learning-blocks";

type MarkdownNode = { type: string; children?: MarkdownNode[]; data?: { hProperties?: Record<string, unknown> } };
function remarkHeadingIds({ prefix }: { prefix?: string }) {
  return (tree: unknown) => {
    if (!prefix) return;
    let index = 0;
    const visit = (node: MarkdownNode) => {
      if (node.type === "heading") node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id: `${prefix}-${index++}` } };
      node.children?.forEach(visit);
    };
    visit(tree as MarkdownNode);
  };
}

const glossaryComponents = { [GLOSSARY_TAG]: GlossaryTerm, [TRANSLATION_TAG]: TranslationTerm, [SPOKEN_TAG]: SpokenTerm } as Components;

/** With `linkTerms`, concepts from note titles open a short preview. `skipTermNoteId` keeps one concept unlinked, e.g. the answer of an unrevealed card. */
export const Markdown = memo(function Markdown({ content, headingPrefix, linkTerms = false, skipTermNoteId = null, translations = true }: { content: string; headingPrefix?: string; linkTerms?: boolean; skipTermNoteId?: string | null; translations?: boolean }) {
  const { glossary, everySection } = useGlossary() ?? {}, lexicon = useLexicon();
  const rehypePlugins = useMemo<Options["rehypePlugins"]>(() => {
    const plugins: NonNullable<Options["rehypePlugins"]> = [];
    if (lexicon) plugins.push([rehypeSpoken, { lexicon }]);
    if (translations) plugins.push(rehypeTranslations);
    if (linkTerms && glossary) plugins.push([rehypeGlossary, { glossary, skipNoteId: skipTermNoteId, everySection }]);
    return plugins;
  }, [linkTerms, glossary, everySection, skipTermNoteId, translations, lexicon]);
  return <TranslationProvider><div className="prose-brain"><ReactMarkdown remarkPlugins={[remarkGfm, [remarkHeadingIds, { prefix: headingPrefix }]]} rehypePlugins={rehypePlugins} skipHtml
    urlTransform={(url, key) => key === "src" ? (isPrivateImage(url) ? url : "") : url === TRANSLATION_LINK || /^https?:\/\//i.test(url) ? url : ""}
    components={{
      ...glossaryComponents,
      img: ({ src, alt, title }) => <Figure src={typeof src === "string" ? src : ""} alt={alt || "Abbildung"} caption={title ?? ""} />,
      a: ({ href, title, children }) => href === TRANSLATION_LINK
        ? translations && title?.trim() ? <TranslationTerm translation={title}>{children}</TranslationTerm> : <span>{children}</span>
        : href ? <a href={href} title={title} target="_blank" rel="noreferrer noopener">{children}</a> : <span>{children}</span>,
      p: ({ node, children }) => node?.children.some(child => child.type === "element" && child.tagName === "img") ? <div className="figure-paragraph">{children}</div> : <p>{children}</p>,
      pre: ({ children }) => {
        const child = Children.toArray(children)[0];
        if (isValidElement<{ className?: string; children?: unknown }>(child) && child.props.className === "language-mermaid") return <Diagram source={String(child.props.children ?? "").trim()} />;
        const kind = isValidElement<{ className?: string; children?: unknown }>(child) ? blockKind(child.props.className) : null;
        if (kind && isValidElement<{ children?: unknown }>(child)) return <LearningBlock kind={kind} source={String(child.props.children ?? "").trim()} />;
        return <pre>{children}</pre>;
      },
      table: ({ children }) => <div className="markdown-table-scroll" role="region" aria-label="Tabelle, bei Bedarf horizontal scrollen" tabIndex={0}><table>{children}</table></div>,
    }}>{content}</ReactMarkdown></div></TranslationProvider>;
});
