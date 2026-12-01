use std::collections::HashMap;

use oxc_ast::ast::{Declaration, ExportDefaultDeclarationKind, Program, Statement};
use oxc_semantic::SemanticBuilder;
use oxc_span::{GetSpan, Span};
use oxc_syntax::module_record::{ExportImportName, ImportImportName, ModuleRecord};

use crate::entities::import::Use;
use crate::shared::text::Lines;

const NAMESPACE: &str = "*";
const DEFAULT: &str = "default";
const EXPORT: &str = "<export>";

struct Found {
    target: String,
    name: String,
    offset: usize,
    type_only: bool,
}

fn declared<'a>(declaration: &'a Declaration<'_>) -> Option<&'a str> {
    match declaration {
        Declaration::FunctionDeclaration(function) => {
            function.id.as_ref().map(|id| id.name.as_str())
        }
        Declaration::ClassDeclaration(class) => class.id.as_ref().map(|id| id.name.as_str()),
        Declaration::VariableDeclaration(variable) => variable
            .declarations
            .first()
            .and_then(|declarator| declarator.id.get_identifier_name())
            .map(|name| name.as_str()),
        Declaration::TSTypeAliasDeclaration(alias) => Some(alias.id.name.as_str()),
        Declaration::TSInterfaceDeclaration(interface) => Some(interface.id.name.as_str()),
        Declaration::TSEnumDeclaration(declaration) => Some(declaration.id.name.as_str()),
        _ => None,
    }
}

fn declaration_of(statement: &Statement<'_>, lines: &Lines) -> String {
    let named = match statement {
        Statement::ExportDeclaration(export) => {
            Some(declared(&export.declaration).unwrap_or(EXPORT))
        }
        Statement::ExportNamedDeclaration(_) | Statement::ExportFromDeclaration(_) => Some(EXPORT),
        Statement::ExportDefaultDeclaration(export) => Some(match &export.declaration {
            ExportDefaultDeclarationKind::FunctionDeclaration(function) => {
                function.id.as_ref().map_or(DEFAULT, |id| id.name.as_str())
            }
            ExportDefaultDeclarationKind::ClassDeclaration(class) => {
                class.id.as_ref().map_or(DEFAULT, |id| id.name.as_str())
            }
            _ => DEFAULT,
        }),
        other => other.as_declaration().and_then(declared),
    };
    named.map_or_else(
        || {
            let (line, _) = lines.position(statement.span().start as usize);
            format!("<statement@{line}>")
        },
        str::to_owned,
    )
}

fn statement_at<'a, 'b>(program: &'b Program<'a>, span: Span) -> Option<&'b Statement<'a>> {
    program
        .body
        .iter()
        .find(|statement| statement.span().start <= span.start && span.end <= statement.span().end)
}

fn imported(name: &ImportImportName<'_>) -> String {
    match name {
        ImportImportName::Name(name) => name.name.to_string(),
        ImportImportName::NamespaceObject => NAMESPACE.to_owned(),
        ImportImportName::Default(_) => DEFAULT.to_owned(),
    }
}

pub fn collect(
    path: &str,
    program: &Program<'_>,
    record: &ModuleRecord<'_>,
    lines: &Lines,
    resolve: &impl Fn(&str) -> Option<String>,
) -> Vec<Use> {
    let semantic = SemanticBuilder::new()
        .with_build_nodes(true)
        .build(program)
        .semantic;
    let scoping = semantic.scoping();
    let nodes = semantic.nodes();
    let mut found: HashMap<(String, String, String), Found> = HashMap::new();
    for entry in &record.import_entries {
        let Some(target) = resolve(entry.module_request.name.as_str()) else {
            continue;
        };
        let Some(symbol) = scoping.get_root_binding(entry.local_name.name.into()) else {
            continue;
        };
        let name = imported(&entry.import_name);
        for reference in scoping.get_resolved_references(symbol) {
            let span = nodes.get_node(reference.node_id()).span();
            let Some(statement) = statement_at(program, span) else {
                continue;
            };
            let key = (
                declaration_of(statement, lines),
                target.clone(),
                name.clone(),
            );
            let type_only = entry.is_type || !reference.is_value();
            found
                .entry(key)
                .and_modify(|known| {
                    known.offset = known.offset.min(span.start as usize);
                    known.type_only &= type_only;
                })
                .or_insert(Found {
                    target: target.clone(),
                    name: name.clone(),
                    offset: span.start as usize,
                    type_only,
                });
        }
    }
    for entry in &record.indirect_export_entries {
        let (Some(request), ExportImportName::Name(imported)) =
            (&entry.module_request, &entry.import_name)
        else {
            continue;
        };
        let Some(target) = resolve(request.name.as_str()) else {
            continue;
        };
        let key = (EXPORT.to_owned(), target.clone(), imported.name.to_string());
        found.entry(key).or_insert(Found {
            target,
            name: imported.name.to_string(),
            offset: imported.span.start as usize,
            type_only: entry.is_type,
        });
    }
    let mut uses: Vec<(usize, Use)> = found
        .into_iter()
        .map(|((declaration, _, _), found)| {
            let (line, column) = lines.position(found.offset);
            (
                found.offset,
                Use {
                    from: path.to_owned(),
                    declaration,
                    target: found.target,
                    name: found.name,
                    type_only: found.type_only,
                    line,
                    column,
                },
            )
        })
        .collect();
    uses.sort_by(|left, right| {
        left.0
            .cmp(&right.0)
            .then_with(|| left.1.declaration.cmp(&right.1.declaration))
            .then_with(|| left.1.name.cmp(&right.1.name))
    });
    uses.into_iter().map(|(_, usage)| usage).collect()
}
