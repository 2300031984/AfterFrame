import { useEffect, useRef, useState } from "react";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { indentUnit, LanguageDescription, syntaxHighlighting, syntaxTree, syntaxTreeAvailable } from "@codemirror/language";
import { diagnosticCount, linter, lintKeymap } from "@codemirror/lint";
import { syntaxDiagnostics } from "./diagnostics";
import { languages } from "@codemirror/language-data";
import { tagHighlighter, tags } from "@lezer/highlight";
import { reactMascot } from "../../../components/mascot-companion";

export const sample = `function createSomethingBeautiful() {
  return {
    idea: "Make it simple.",
    design: "Make it beautiful.",
    share: true,
  };
}

createSomethingBeautiful();`;

export const highlighter = tagHighlighter([
  { tag: [tags.keyword, tags.bool, tags.null], class: "keyword" },
  { tag: [tags.string, tags.regexp], class: "string" },
  { tag: [tags.number, tags.atom], class: "number" },
  { tag: [tags.function(tags.variableName), tags.definition(tags.variableName), tags.typeName], class: "name" },
  { tag: [tags.propertyName, tags.attributeName], class: "property" },
  { tag: tags.comment, class: "comment" },
]);

function detect(code: string) {
  if (/^\s*(def |from \S+ import |class \w+:|if (?:True|False|None)\s*:)/m.test(code)) return "Python";
  if (/^\s*(?:<!doctype html|<html|<div)/i.test(code)) return "HTML";
  if (/^\s*(?:SELECT|INSERT INTO|CREATE TABLE)\b/i.test(code)) return "SQL";
  if (/^\s*[{[]/.test(code)) {
    try {
      JSON.parse(code);
      return "JSON";
    } catch { /* Fall back to the filename for incomplete JSON. */ }
  }
  return null;
}

export default function Editor({ language, filename, numbers, wrap, tabSize, onReady, onProblems, onCheckStatus }: {
  language: string;
  filename: string;
  numbers: boolean;
  wrap: boolean;
  tabSize: number;
  onReady: (view: EditorView | null) => void;
  onProblems: (count: number) => void;
  onCheckStatus: (name: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const [grammar] = useState(() => new Compartment());
  const [changes] = useState(() => new Compartment());
  const [options] = useState(() => new Compartment());

  useEffect(() => {
    const editor = new EditorView({
      parent: host.current!,
      doc: sample,
      extensions: [
        history(), keymap.of([...defaultKeymap, ...historyKeymap, ...lintKeymap, indentWithTab]),
        EditorView.contentAttributes.of({ "aria-label": "Code", spellcheck: "false" }),
        EditorView.updateListener.of(({ state, startState }) => {
          const count = diagnosticCount(state);
          if (count !== diagnosticCount(startState)) onProblems(count);
        }),
        syntaxHighlighting(highlighter), grammar.of([]), options.of([]), changes.of([]),
        EditorView.domEventHandlers({ paste: () => { reactMascot("excited"); } }),
      ],
    });
    view.current = editor;
    onReady(editor);
    return () => {
      editor.destroy();
      view.current = null;
      onReady(null);
    };
  }, [grammar, options, changes, onReady, onProblems]);

  useEffect(() => {
    view.current?.dispatch({ effects: options.reconfigure([
      numbers ? lineNumbers() : [],
      wrap ? EditorView.lineWrapping : [],
      EditorState.tabSize.of(tabSize),
      indentUnit.of(" ".repeat(tabSize)),
    ]) });
  }, [numbers, wrap, tabSize, options]);

  useEffect(() => {
    const editor = view.current!;
    let cancelled = false;
    let current = "";
    function update() {
      const detected = language === "Auto" ? detect(editor.state.sliceDoc(0, 4096)) : language;
      const name = detected ?? LanguageDescription.matchFilename(languages, filename)?.name ?? "Plain text";
      const isSample = editor.state.doc.length === sample.length && editor.state.doc.toString() === sample;
      const key = detected ? name : isSample ? "sample" : "guess:" + name;
      if (key === current) return;
      current = key;
      const unchecked = name === "Plain text" || name === "Markdown" || isSample;
      onCheckStatus(unchecked ? "" : detected ? "Checking syntax…" : `Auto · ${name} · Select a language to check syntax`);
      const description = LanguageDescription.matchLanguageName(languages, name, false);
      editor.dispatch({ effects: grammar.reconfigure([]) });
      description?.load().then(support => {
        if (cancelled || current !== key) return;
        editor.dispatch({ effects: grammar.reconfigure([
          support,
          detected && name !== "Markdown" ? linter(({ state }) => {
            const ready = syntaxTreeAvailable(state);
            const limited = ["SQL", "CSS", "Bash", "Shell"].includes(name);
            onCheckStatus(!ready ? "Syntax check incomplete" : limited ? `Limited ${name} checks` : "");
            return syntaxDiagnostics(state, name);
          }, {
            delay: 500,
            needsRefresh: update => syntaxTree(update.state) !== syntaxTree(update.startState),
          }) : [],
        ]) });
      }).catch(() => {
        if (!cancelled && current === key) {
          current = "";
          onCheckStatus("Syntax check unavailable");
        }
      });
    }
    update();
    const listener = EditorView.updateListener.of(event => {
      if (event.docChanged && language === "Auto") queueMicrotask(() => { if (!cancelled) update(); });
    });
    editor.dispatch({ effects: changes.reconfigure(listener) });
    return () => {
      cancelled = true;
    };
  }, [language, filename, grammar, changes, onCheckStatus]);

  return <div ref={host} />;
}
