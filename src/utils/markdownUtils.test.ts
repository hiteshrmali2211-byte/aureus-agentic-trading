import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatFormulaText,
  preprocessLatexFormulas,
  parseMarkdownToHtml,
} from './markdownUtils.ts';

test('formatFormulaText: normalizes fractions, text tags, and LaTeX symbols', () => {
  const input = '\\text{Lots} = \\frac{\\text{AccountBalance} \\times \\text{Risk}\\%}{\\text{SL Pips} \\times \\$10}';
  const result = formatFormulaText(input);
  assert.equal(result.includes('\\text'), false);
  assert.equal(result.includes('\\frac'), false);
  assert.equal(result.includes('×'), true);
  assert.equal(result.includes('Lots = (AccountBalance × Risk% / SL Pips × $10)'), true);
});

test('formatFormulaText: handles Greek and comparative symbols', () => {
  const input = 'V_{delta} \\ge 2.5 \\times \\sigma \\text{ and spread} \\le 2.0';
  const result = formatFormulaText(input);
  assert.equal(result.includes('≥'), true);
  assert.equal(result.includes('≤'), true);
  assert.equal(result.includes('σ'), true);
  assert.equal(result.includes('×'), true);
});

test('preprocessLatexFormulas: wraps display math in formula blocks', () => {
  const text = 'Before\n\n$$S_t = \\Delta P_{t-1} + \\text{OFI}_t$$\n\nAfter';
  const result = preprocessLatexFormulas(text);
  assert.equal(result.includes('class="quant-formula-block"'), true);
  assert.equal(result.includes('class="formula-tag"'), true);
  assert.equal(result.includes('S_t = Δ P_t-1 + OFI_t'), true);
});

test('parseMarkdownToHtml: formats headers, bold, lists, and tables with responsive wrappers', () => {
  const markdown = `# Title Heading

## Section 1
- **Item A**: Details here
- **Item B**: More details

| Metric | Target | Formula |
| :--- | :--- | :--- |
| **SL** | 1.5x | $\\text{Bid} - \\text{ATR}$ |

\`\`\`mql5
int OnInit() { return(0); }
\`\`\`
`;

  const html = parseMarkdownToHtml(markdown);
  // Headers
  assert.equal(html.includes('<h1'), true);
  assert.equal(html.includes('<h2'), true);
  // Lists and strong
  assert.equal(html.includes('<ul>'), true);
  assert.equal(html.includes('<li>'), true);
  assert.equal(html.includes('<strong>'), true);
  // Table with wrapper
  assert.equal(html.includes('<div class="table-wrapper"><table>'), true);
  assert.equal(html.includes('Metric</th>'), true);
  assert.equal(html.includes('</table></div>'), true);
  // Code block
  assert.equal(html.includes('<pre>'), true);
});
