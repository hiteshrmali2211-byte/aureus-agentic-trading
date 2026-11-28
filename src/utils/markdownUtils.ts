import { marked } from 'marked';

/**
 * Normalizes and converts raw LaTeX formulas into clean, readable mathematical typography
 */
export function formatFormulaText(rawFormula: string): string {
  if (!rawFormula) return '';
  let s = rawFormula.trim();

  // Strip \text{...} wrappers to extract plain labels
  s = s.replace(/\\text\{([^}]+)\}/g, '$1');

  // Convert LaTeX fractions \frac{numerator}{denominator} -> (numerator / denominator)
  s = s.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1 / $2)');

  // Mathematical and Greek symbol substitutions
  s = s.replace(/\\times/g, '×');
  s = s.replace(/\\cdot/g, '·');
  s = s.replace(/\\le(?![a-zA-Z])/g, '≤');
  s = s.replace(/\\ge(?![a-zA-Z])/g, '≥');
  s = s.replace(/\\Delta/g, 'Δ');
  s = s.replace(/\\sigma/g, 'σ');
  s = s.replace(/\\lambda/g, 'λ');
  s = s.replace(/\\gamma/g, 'γ');
  s = s.replace(/\\in(?![a-zA-Z])/g, '∈');
  s = s.replace(/\\mathbb\{R\}/g, 'ℝ');
  s = s.replace(/\\dots/g, '…');
  s = s.replace(/\\pm/g, '±');
  s = s.replace(/\\approx/g, '≈');
  s = s.replace(/\\neq/g, '≠');
  s = s.replace(/\\sum/g, 'Σ');
  s = s.replace(/\\prod/g, 'Π');

  // Brackets and grouping cleanup
  s = s.replace(/\\left\[/g, '[');
  s = s.replace(/\\right\]/g, ']');
  s = s.replace(/\\left\(/g, '(');
  s = s.replace(/\\right\)/g, ')');
  s = s.replace(/\\\{/g, '{');
  s = s.replace(/\\\}/g, '}');

  // Escaped currency and percent characters
  s = s.replace(/\\%/g, '%');
  s = s.replace(/\\\$/g, '$');
  // Subscripts and superscripts cleanup: _{delta} -> _delta, ^{0.5} -> ^0.5
  s = s.replace(/_\{([^}]+)\}/g, '_$1');
  s = s.replace(/\^\{([^}]+)\}/g, '^$1');

  // Clean remaining stray backslashes before plain words
  s = s.replace(/\\([a-zA-Z]+)/g, '$1');

  return s.trim();
}

/**
 * Pre-processes markdown text to convert $$...$$ and $...$ into formatted HTML tokens
 * prior to running through the Markdown parser.
 */
export function preprocessLatexFormulas(markdown: string): string {
  if (!markdown) return '';

  // 1. Process block display math $$...$$
  let processed = markdown.replace(/\$\$([\s\S]*?)\$\$/g, (_match, formula) => {
    const formatted = formatFormulaText(formula);
    return `\n\n<div class="quant-formula-block"><div class="formula-tag">QUANT FORMULATION</div><div class="formula-body">${formatted}</div></div>\n\n`;
  });

  // Protect escaped currency dollar signs (\$10 or \\$10) from prematurely closing inline math delimiter
  processed = processed.replace(/\\\\\$/g, '§DOLLAR§').replace(/\\\$([0-9])/g, '§DOLLAR§$1');

  // 2. Process inline math $...$
  // Guard: Avoid single dollar currency signs like $10 or $160 Billion
  processed = processed.replace(
    /\$([^\n$]*?(?:\\text|\\times|\\Delta|\\sigma|\\lambda|\\le|\\ge|\\frac|_t|_\{|=|\^|\/|§DOLLAR§)[^\n$]*?)\$/g,
    (_match, formula) => {
      const restored = formula.replace(/§DOLLAR§/g, '$');
      const formatted = formatFormulaText(restored);
      return `<code class="quant-inline-formula">${formatted}</code>`;
    }
  );

  // Restore any remaining standalone placeholders
  processed = processed.replace(/§DOLLAR§/g, '$');

  return processed;
}

/**
 * Compiles Markdown content into styled, balanced HTML with table wrappers
 */
export function parseMarkdownToHtml(markdown: string): string {
  if (!markdown) return '';

  // Configure marked for GitHub Flavored Markdown and breaks
  marked.setOptions({
    gfm: true,
    breaks: true,
  });

  // Step 1: Preprocess formulas
  const withFormulas = preprocessLatexFormulas(markdown);

  // Step 2: Parse markdown to HTML
  let html = marked.parse(withFormulas, { async: false }) as string;

  // Step 3: Wrap tables in responsive .table-wrapper containers
  html = html.replace(/<table>/g, '<div class="table-wrapper"><table>');
  html = html.replace(/<\/table>/g, '</table></div>');

  return html;
}
