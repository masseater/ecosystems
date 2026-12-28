mod argument;
mod auth;
mod content;
#[cfg(test)]
mod e2e;
mod embed;
mod events;
mod fail;
mod http;
mod io;
mod json;
mod listings;
mod macho;
mod model;
mod net;
mod params;
mod proxy;
#[cfg(test)]
mod random;
mod refusal;
#[cfg(test)]
mod replay;
mod requests;
mod session;
mod skills;
mod socket;
mod synced;
mod tools;
mod wire;
mod wrap;
mod wrapped;

use std::io::{BufWriter, Write};
use std::process::ExitCode;

use embed::Config;
use fail::Fail;
use io::{say, written};

#[global_allocator]
static ALLOCATOR: mimalloc::MiMalloc = mimalloc::MiMalloc;

const USAGE: &str = "Usage:
  veltrion wrap --name <cli-name> --url <mcp-url> [auth flags...] --out <path>

Auth flags (each <ENV> is the name of an environment variable, never its value):
  --auth-bearer <ENV>             Authorization: Bearer <value>
  --auth-header <Header>=<ENV>    <Header>: <value> (repeatable)
  --auth-basic <ENV>              Authorization: Basic <value>, sent as is
  --auth-cookie <Name>=<ENV>      Cookie: <Name>=<value> (repeatable)
  --auth-query <Param>=<ENV>      ?<Param>=<value> on the URL (repeatable)

The output is one executable that talks only to <mcp-url>. Run `<cli-name> --help` next.";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let outcome = embed::own_config().and_then(|config| {
        let name = config.as_ref().map_or("veltrion", |config| &config.name);
        install_panic_hook(name);
        let mut out = BufWriter::new(std::io::stdout().lock());
        match &config {
            Some(config) => run_wrapped(config, &args, &mut out),
            None => run_plain(&args, &mut out),
        }
    });
    match outcome {
        Ok(()) => ExitCode::SUCCESS,
        Err(fail) => {
            fail.print();
            ExitCode::from(fail.code)
        }
    }
}

fn run_wrapped(config: &Config, args: &[String], out: &mut dyn Write) -> Result<(), Fail> {
    let env = |name: &str| std::env::var(name).ok();
    wrapped::run(
        config,
        args,
        io::Io {
            out,
            input: &mut std::io::stdin().lock(),
            env: &env,
            wire: &mut http::Http::new(&env),
        },
    )
}

fn run_plain(args: &[String], out: &mut dyn Write) -> Result<(), Fail> {
    match args.first().map(String::as_str) {
        Some("wrap") => wrap::run(&args[1..], out)?,
        None | Some("--help" | "-h" | "help") => say!(out, "{USAGE}"),
        Some("--version" | "-V") => say!(out, "veltrion {}", env!("CARGO_PKG_VERSION")),
        Some(other) => {
            return Err(Fail::new(
                format!("Unknown command `{other}`."),
                "veltrion --help",
            ));
        }
    }
    written(out.flush())
}

fn install_panic_hook(name: &str) {
    let name = name.to_owned();
    std::panic::set_hook(Box::new(move |_| {
        let mut stderr = std::io::stderr();
        let _ = writeln!(stderr, "{name}: internal error.\nNext: {name} --help");
        std::process::exit(1);
    }));
}
