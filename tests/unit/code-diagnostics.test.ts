import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { syntaxDiagnostics } from "../../app/imagestudio/codestudio/diagnostics";

describe("Code Studio syntax diagnostics", () => {
  it.each([
    ["JavaScript", "const x = ;", "const x = 1;"],
    ["TypeScript", "let x: = 2", "let x: number = 2"],
    ["JSX", "<div></p>", "<div></div>"],
    ["TSX", "<Item></Other>", "<Item />"],
    ["Python", "def foo(:", "def foo():\n  pass"],
    ["C", "int x = ;", "int x = 1;"],
    ["C++", "int x = ;", "int x = 1;"],
    ["Java", "class A {", "class A {}"],
    ["Go", "func main( {", "func main() {}"],
    ["Rust", "fn main( {", "fn main() {}"],
    ["HTML", "<div></span>", "<div></div>"],
    ["CSS", "a { color: red;", "a { color: red; }"],
    ["CSS", "a { color: ; }", "a { color: red; }"],
    ["SQL", "SELECT * FROM", "SELECT * FROM users"],
    ["Bash", "if true; then", "if true; then echo yes; fi"],
    ["JSON", '{"a":}', '{"a":1}'],
    ["YAML", "a: [1,", "a: [1, 2]"],
    ["SQL", "SELECT FROM users", "SELECT * FROM users"],
    ["Bash", 'echo "hello', 'echo "hello"'],
  ])("flags malformed %s and accepts the corrected snippet", async (name, invalid, valid) => {
    const support = await LanguageDescription.matchLanguageName(languages, name, false)!.load();
    const check = (doc: string) => syntaxDiagnostics(EditorState.create({ doc, extensions: support }), name);
    expect(check(invalid).length).toBeGreaterThan(0);
    expect(check(valid)).toEqual([]);
  });

  it("allows Markdown prose and plain text", async () => {
    const markdown = await LanguageDescription.matchLanguageName(languages, "Markdown", false)!.load();
    const doc = "An unfinished **word";
    expect(syntaxDiagnostics(EditorState.create({ doc, extensions: markdown }), "Markdown")).toEqual([]);
    expect(syntaxDiagnostics(EditorState.create({ doc }), "Plain text")).toEqual([]);
  });
});
