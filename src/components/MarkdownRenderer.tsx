import React, { useMemo, useState } from 'react';
import { parseMarkdownToHtml } from '../utils/markdownUtils.ts';
import { Copy, Check, FileText } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  className?: string;
  showCopyButton?: boolean;
  compact?: boolean;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  className = '',
  showCopyButton = false,
  compact = false,
}) => {
  const [copied, setCopied] = useState(false);

  const parsedHtml = useMemo(() => {
    return parseMarkdownToHtml(content || '');
  }, [content]);

  const handleCopy = () => {
    if (!content) return;
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`relative group ${className}`}>
      {showCopyButton && content && (
        <button
          onClick={handleCopy}
          className="absolute top-2 right-2 z-10 flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-800/90 hover:bg-slate-700 text-slate-300 border border-slate-700/80 shadow-md transition-all cursor-pointer opacity-70 group-hover:opacity-100"
          title="Copy Markdown Source"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      )}

      <div
        className={`quant-markdown-content ${compact ? 'compact-mode' : ''}`}
        dangerouslySetInnerHTML={{ __html: parsedHtml }}
      />
    </div>
  );
};
