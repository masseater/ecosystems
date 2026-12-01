use std::path::{Path, PathBuf};

use oxc_allocator::Allocator;
use oxc_parser::Parser;
use oxc_resolver::{ResolveOptions, Resolver, TsconfigDiscovery};
use oxc_span::SourceType;
use oxc_syntax::module_record::{ExportImportName, ModuleRecord};

use super::bindings;
use crate::entities::import::{Edge, Target, Use};
use crate::shared::text::Lines;

const EXTENSIONS: [&str; 9] = [
    ".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".json",
];
const CONDITIONS: [&str; 4] = ["types", "import", "node", "default"];

pub struct Analysis {
    pub edges: Vec<Edge>,
    pub uses: Vec<Use>,
}

pub struct Scripts {
    root: PathBuf,
    resolver: Resolver,
}

struct Request {
    specifier: String,
    offset: usize,
    wildcard: bool,
}

fn owned(items: &[&str]) -> Vec<String> {
    items.iter().map(|item| (*item).to_owned()).collect()
}

fn unquote(text: &str) -> Option<&str> {
    let first = text.chars().next()?;
    if !matches!(first, '"' | '\'' | '`') {
        return None;
    }
    let inner = text.strip_prefix(first)?.strip_suffix(first)?;
    (!inner.contains("${")).then_some(inner)
}

fn requests(record: &ModuleRecord, text: &str) -> Vec<Request> {
    let mut found: Vec<Request> = Vec::new();
    for (specifier, requested) in &record.requested_modules {
        for request in requested {
            found.push(Request {
                specifier: specifier.to_string(),
                offset: request.span.start as usize,
                wildcard: false,
            });
        }
    }
    let namespaces = record
        .indirect_export_entries
        .iter()
        .filter(|entry| matches!(entry.import_name, ExportImportName::All));
    for entry in record.star_export_entries.iter().chain(namespaces) {
        if let Some(request) = &entry.module_request {
            let offset = request.span.start as usize;
            match found.iter_mut().find(|known| known.offset == offset) {
                Some(known) => known.wildcard = true,
                None => found.push(Request {
                    specifier: request.name.to_string(),
                    offset,
                    wildcard: true,
                }),
            }
        }
    }
    for dynamic in &record.dynamic_imports {
        let span = dynamic.module_request;
        let raw = &text[span.start as usize..span.end as usize];
        if let Some(specifier) = unquote(raw.trim()) {
            found.push(Request {
                specifier: specifier.to_owned(),
                offset: span.start as usize,
                wildcard: false,
            });
        }
    }
    found.sort_by_key(|request| request.offset);
    found
}

impl Scripts {
    #[must_use]
    pub fn new(root: &Path) -> Self {
        let options = ResolveOptions {
            extensions: owned(&EXTENSIONS),
            extension_alias: vec![
                (".js".to_owned(), owned(&[".ts", ".tsx", ".js"])),
                (".mjs".to_owned(), owned(&[".mts", ".mjs"])),
                (".cjs".to_owned(), owned(&[".cts", ".cjs"])),
            ],
            condition_names: owned(&CONDITIONS),
            builtin_modules: true,
            tsconfig: Some(TsconfigDiscovery::Auto),
            ..ResolveOptions::default()
        };
        Self {
            root: root.to_path_buf(),
            resolver: Resolver::new(options),
        }
    }

    fn relative(&self, resolved: &Path) -> Option<String> {
        let relative = resolved.strip_prefix(&self.root).ok()?;
        let text = relative.to_str()?.replace('\\', "/");
        (!text.split('/').any(|part| part == "node_modules")).then_some(text)
    }

    #[must_use]
    pub fn analyze(&self, path: &str, text: &str) -> Analysis {
        let allocator = Allocator::default();
        let source_type = SourceType::from_path(path).unwrap_or_default();
        let parsed = Parser::new(&allocator, text, source_type).parse();
        let lines = Lines::new(text);
        Analysis {
            edges: self.edges(path, text, &lines, &parsed.module_record),
            uses: bindings::collect(
                path,
                &parsed.program,
                &parsed.module_record,
                &lines,
                &|specifier| self.resolve(path, specifier),
            ),
        }
    }

    fn resolve(&self, path: &str, specifier: &str) -> Option<String> {
        let resolved = self
            .resolver
            .resolve_file(self.root.join(path), specifier)
            .ok()?;
        self.relative(resolved.path())
    }

    fn edges(&self, path: &str, text: &str, lines: &Lines, record: &ModuleRecord) -> Vec<Edge> {
        requests(record, text)
            .into_iter()
            .filter_map(|request| {
                let target = self.resolve(path, &request.specifier)?;
                let (line, column) = lines.position(request.offset);
                Some(Edge {
                    from: path.to_owned(),
                    specifier: request.specifier,
                    target: Target::File(target),
                    line,
                    column,
                    wildcard: request.wildcard,
                })
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::Scripts;
    use crate::entities::import::Target;
    use crate::shared::fixture::Tree;

    const SOURCE: &str = "import a from \"./a.ts\";
import type { B } from \"./b.js\";
export * from \"./c.ts\";
export { d } from \"./d\";
import fs from \"node:fs\";
import pkg from \"pkg\";
import \"./missing.ts\";
import { inner } from \"#/shared/inner.ts\";
const e = await import(\"./e.ts\");
const f = await import(`./f${a}.ts`);
";

    fn tree() -> Tree {
        Tree::new(&[
            (
                "kit/package.json",
                r##"{ "imports": { "#/*": "./src/*" } }"##,
            ),
            ("kit/src/index.ts", SOURCE),
            ("kit/src/a.ts", ""),
            ("kit/src/b.ts", ""),
            ("kit/src/c.ts", ""),
            ("kit/src/d.ts", ""),
            ("kit/src/e.ts", ""),
            ("kit/src/shared/inner.ts", ""),
            (
                "kit/node_modules/pkg/package.json",
                r#"{ "name": "pkg", "main": "index.js" }"#,
            ),
            ("kit/node_modules/pkg/index.js", ""),
        ])
    }

    #[test]
    fn resolves_static_dynamic_and_subpath_imports_to_repository_files() {
        let tree = tree();
        let found: Vec<(String, usize, usize, bool)> = Scripts::new(&tree.root)
            .analyze("kit/src/index.ts", SOURCE)
            .edges
            .into_iter()
            .map(|edge| match edge.target {
                Target::File(path) => (path, edge.line, edge.column, edge.wildcard),
                Target::Module(path) => (path.join("::"), edge.line, edge.column, edge.wildcard),
            })
            .collect();
        assert_eq!(
            found,
            vec![
                ("kit/src/a.ts".to_owned(), 1, 15, false),
                ("kit/src/b.ts".to_owned(), 2, 24, false),
                ("kit/src/c.ts".to_owned(), 3, 15, true),
                ("kit/src/d.ts".to_owned(), 4, 19, false),
                ("kit/src/shared/inner.ts".to_owned(), 8, 23, false),
                ("kit/src/e.ts".to_owned(), 9, 24, false),
            ]
        );
    }

    #[test]
    fn keeps_the_written_specifier() {
        let tree = tree();
        let specifiers: Vec<String> = Scripts::new(&tree.root)
            .analyze("kit/src/index.ts", SOURCE)
            .edges
            .into_iter()
            .map(|edge| edge.specifier)
            .collect();
        assert_eq!(
            specifiers,
            vec![
                "./a.ts",
                "./b.js",
                "./c.ts",
                "./d",
                "#/shared/inner.ts",
                "./e.ts"
            ]
        );
    }

    #[test]
    fn parses_tsx_and_ignores_files_that_do_not_parse() {
        let tree = Tree::new(&[("app/view.tsx", ""), ("app/a.ts", "")]);
        let scripts = Scripts::new(&tree.root);
        let tsx = scripts.analyze(
            "app/view.tsx",
            "import a from \"./a.ts\";\nexport const View = () => <div>{a}</div>;\n",
        );
        assert_eq!(tsx.edges.len(), 1);
        assert_eq!(scripts.analyze("app/view.tsx", "import {{{").edges.len(), 0);
    }

    #[test]
    fn resolves_the_path_aliases_of_the_nearest_tsconfig() {
        let tree = Tree::new(&[
            ("kit/package.json", "{}"),
            (
                "kit/tsconfig.json",
                r#"{ "compilerOptions": { "baseUrl": "./src", "paths": { "@/*": ["./*"] } } }"#,
            ),
            ("kit/src/entities/user/index.ts", ""),
        ]);
        let found: Vec<String> = Scripts::new(&tree.root)
            .analyze(
                "kit/src/app/index.ts",
                "import { user } from \"@/entities/user\";\n",
            )
            .edges
            .into_iter()
            .map(|edge| match edge.target {
                Target::File(path) => path,
                Target::Module(path) => path.join("::"),
            })
            .collect();
        assert_eq!(found, vec!["kit/src/entities/user/index.ts".to_owned()]);
    }

    #[test]
    fn marks_namespace_re_exports_as_wildcards() {
        let tree = Tree::new(&[("kit/src/a.ts", ""), ("kit/src/b.ts", "")]);
        let found: Vec<bool> = Scripts::new(&tree.root)
            .analyze(
                "kit/src/index.ts",
                "export * as a from \"./a.ts\";\nexport { b } from \"./b.ts\";\n",
            )
            .edges
            .into_iter()
            .map(|edge| edge.wildcard)
            .collect();
        assert_eq!(found, vec![true, false]);
    }

    const USES_SOURCE: &str = "import { a, b as c } from \"./slice/index.ts\";
import def from \"./slice/index.ts\";
import * as ns from \"./slice/index.ts\";
import type { T } from \"./slice/index.ts\";
import { Kind } from \"./slice/index.ts\";
import pkg from \"pkg\";
export const first = () => a() + c();
export function second() {
  return ns.x + def;
}
class Third {
  member = pkg;
}
const shadowed = (a: number) => a;
let anyType: T;
type Alias = Kind;
";

    fn used(source: &str) -> Vec<(String, String, bool, usize, usize)> {
        let tree = Tree::new(&[
            ("kit/package.json", "{}"),
            ("kit/src/slice/index.ts", ""),
            ("kit/src/other/index.ts", ""),
            ("kit/src/view.tsx", ""),
            ("kit/src/main.ts", ""),
        ]);
        Scripts::new(&tree.root)
            .analyze("kit/src/main.ts", source)
            .uses
            .into_iter()
            .map(|usage| {
                (
                    usage.declaration,
                    usage.name,
                    usage.type_only,
                    usage.line,
                    usage.column,
                )
            })
            .collect()
    }

    fn row(
        declaration: &str,
        name: &str,
        type_only: bool,
        line: usize,
        column: usize,
    ) -> (String, String, bool, usize, usize) {
        (
            declaration.to_owned(),
            name.to_owned(),
            type_only,
            line,
            column,
        )
    }

    #[test]
    fn records_which_declaration_uses_which_imported_name() {
        assert_eq!(
            used(USES_SOURCE),
            vec![
                row("first", "a", false, 7, 28),
                row("first", "b", false, 7, 34),
                row("second", "*", false, 9, 10),
                row("second", "default", false, 9, 17),
                row("anyType", "T", true, 15, 14),
                row("Alias", "Kind", true, 16, 14),
            ]
        );
    }

    #[test]
    fn resolves_the_target_to_the_repository_file() {
        let tree = Tree::new(&[
            ("kit/package.json", "{}"),
            ("kit/src/slice/index.ts", ""),
            ("kit/src/main.ts", ""),
        ]);
        let uses = Scripts::new(&tree.root)
            .analyze(
                "kit/src/main.ts",
                "import { a } from \"./slice/index.ts\";\nexport const x = a;\n",
            )
            .uses;
        assert_eq!(uses.len(), 1);
        assert_eq!(uses[0].from, "kit/src/main.ts");
        assert_eq!(uses[0].target, "kit/src/slice/index.ts");
    }

    #[test]
    fn counts_jsx_components_and_names_default_exports() {
        let tree = Tree::new(&[("kit/src/slice/index.ts", ""), ("kit/src/view.tsx", "")]);
        let uses = Scripts::new(&tree.root)
            .analyze(
                "kit/src/view.tsx",
                "import { DropZone } from \"./slice/index.ts\";
export default function Page() {
  return <DropZone />;
}
export const Other = () => <div />;
",
            )
            .uses;
        assert_eq!(uses.len(), 1);
        assert_eq!(uses[0].declaration, "Page");
        assert_eq!(uses[0].name, "DropZone");
    }

    #[test]
    fn names_statements_that_have_no_name() {
        let found = used(
            "import { a } from \"./slice/index.ts\";
a();
export { a };
export { b } from \"./slice/index.ts\";
export default a;
",
        );
        assert_eq!(
            found,
            vec![
                row("<statement@2>", "a", false, 2, 1),
                row("<export>", "a", false, 3, 10),
                row("<export>", "b", false, 4, 10),
                row("default", "a", false, 5, 16),
            ]
        );
    }

    #[test]
    fn ignores_names_that_are_shadowed_or_do_not_resolve_to_a_repository_file() {
        let found = used(
            "import { a } from \"./slice/index.ts\";
import pkg from \"pkg\";
import { gone } from \"./gone.ts\";
export const f = (a: number) => a + pkg + gone;
export function g() {
  const a = 1;
  return a;
}
",
        );
        assert_eq!(found, Vec::new());
    }
}
