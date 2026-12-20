// Yapay zeka cevaplarını gösterir: Markdown (başlık, liste, tablo) + $formül$ (KaTeX).
// react-markdown ham HTML'i işlemez (güvenli); bağlantılar yeni sekmede açılır.
import "katex/dist/katex.min.css";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { cx } from "../lib/cx";

const components: Components = {
  h1: ({ children }) => <h3 className="mt-4 mb-2 text-lg font-bold text-stone-900 first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-4 mb-2 text-base font-bold text-stone-900 first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-3 mb-1.5 font-semibold text-stone-900 first:mt-0">{children}</h4>,
  h4: ({ children }) => <h4 className="mt-3 mb-1 font-semibold text-stone-800 first:mt-0">{children}</h4>,
  p: ({ children }) => <p className="my-2 leading-relaxed first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-stone-900">{children}</strong>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline">{children}</a>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-4 border-stone-300 pl-3 text-stone-600">{children}</blockquote>,
  hr: () => <hr className="my-4 border-stone-200" />,
  code: ({ className, children }) => (
    /language-/.test(className ?? "")
      ? <code className="block">{children}</code>
      : <code className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[0.9em] text-stone-800">{children}</code>
  ),
  pre: ({ children }) => <pre className="my-2 overflow-x-auto rounded-lg bg-stone-900 p-3 font-mono text-sm text-stone-100">{children}</pre>,
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto rounded-lg ring-1 ring-stone-200">
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-stone-50">{children}</thead>,
  th: ({ children }) => <th className="border-b border-stone-200 px-3 py-2 text-left font-semibold text-stone-800">{children}</th>,
  td: ({ children }) => <td className="border-b border-stone-100 px-3 py-2 align-top">{children}</td>,
};

export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cx("text-stone-800 [&_.katex-display]:my-3 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden", className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
