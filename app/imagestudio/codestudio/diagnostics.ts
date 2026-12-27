import { syntaxTree, syntaxTreeAvailable } from "@codemirror/language";
import type { Diagnostic } from "@codemirror/lint";
import type { EditorState } from "@codemirror/state";

export function syntaxDiagnostics(state: EditorState, language: string): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (!syntaxTreeAvailable(state) || !state.doc.length) return diagnostics;

  function report(from: number, to: number, problem: string) {
    const line = state.doc.lineAt(from);
    const message = `Line ${line.number}, column ${from - line.from + 1} · ${problem}`;
    diagnostics.push({ from, to, severity: "error", message });
  }

  syntaxTree(state).iterate({
    enter(node) {
      const { from, to, name } = node;
      if (diagnostics.length >= 50) return false;
      if (node.type.isError) {
        const token = state.sliceDoc(from, Math.min(from + 12, state.doc.length)).match(/^\S+/)?.[0];
        const problem = token ? `Check the syntax before “${token}”.` : "Incomplete syntax. Check for a missing value or closing delimiter.";
        report(from, to, problem);
      } else if (name === "MismatchedCloseTag") {
        report(from, to, "Closing tag does not match the opening tag.");
      } else if (name === "JSXElement") {
        const opening = node.node.getChild("JSXOpenTag");
        const closing = node.node.getChild("JSXCloseTag");
        if (!opening || !closing) return;
        const tag = state.sliceDoc(opening.from + 1, opening.to).split(/[\s>]/)[0];
        if (state.sliceDoc(closing.from + 2, closing.to - 1).trim() !== tag) {
          report(closing.from, closing.to, `Expected </${tag}>.`);
        }
      } else if (language === "CSS" && name === "Declaration" && node.node.lastChild?.name === ":") {
        report(from, to, "Expected a value after the colon.");
      } else if (language === "SQL" && name === "Keyword" && state.sliceDoc(from, to).toUpperCase() === "FROM" &&
        !node.node.nextSibling && node.node.parent?.name === "Statement") {
        report(from, to, "Expected a table or expression after FROM.");
      } else if (language === "SQL" && name === "Keyword" && state.sliceDoc(from, to).toUpperCase() === "SELECT") {
        const next = node.node.nextSibling;
        if (next?.name === "Keyword" && state.sliceDoc(next.from, next.to).toUpperCase() === "FROM") {
          report(next.from, next.to, "Expected a column or expression before FROM.");
        }
      } else if ((language === "Bash" || language === "Shell") && name === "keyword" &&
        state.sliceDoc(from, to) === "then" && !state.sliceDoc(to).trim()) {
        report(from, to, "Expected a command and closing fi after then.");
      } else if ((language === "Bash" || language === "Shell") && name === "string") {
        const text = state.sliceDoc(from, to);
        if (/^['"]/.test(text) && text.length > 1 && !text.endsWith(text[0]) && to === state.doc.length) {
          report(from, to, "Unclosed quotation mark.");
        }
      }
    },
  });
  return diagnostics;
}
