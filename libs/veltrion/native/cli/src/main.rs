mod argument;
mod auth;
#[cfg(test)]
mod e2e;
mod embed;
mod fail;
mod io;
mod macho;
mod net;
#[cfg(all(
    test,
    any(
        all(target_os = "linux", target_arch = "x86_64"),
        all(target_os = "macos", target_arch = "aarch64")
    )
))]
mod replay;
mod session;
mod synced;
mod wrap;
mod wrapped;

use std::io::Write as _;
use std::process::ExitCode;

use fail::Fail;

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
    let outcome = match embed::own_config() {
        Ok(Some(config)) => {
            install_panic_hook(&config.name);
            let mut out = std::io::stdout().lock();
            let mut input = std::io::stdin().lock();
            let env = |name: &str| std::env::var(name).ok();
            let mut io = io::Io {
                out: &mut out,
                input: &mut input,
                env: &env,
            };
            wrapped::run(&config, &args, &mut io)
        }
        Ok(None) => {
            install_panic_hook("veltrion");
            run_plain(&args)
        }
        Err(fail) => Err(fail),
    };
    match outcome {
        Ok(()) => ExitCode::SUCCESS,
        Err(fail) => {
            fail.print();
            ExitCode::from(fail.code)
        }
    }
}

fn run_plain(args: &[String]) -> Result<(), Fail> {
    match args.first().map(String::as_str) {
        Some("wrap") => wrap::run(&args[1..]),
        None | Some("--help" | "-h" | "help") => {
            println!("{USAGE}");
            Ok(())
        }
        Some("--version" | "-V") => {
            println!("veltrion {}", env!("CARGO_PKG_VERSION"));
            Ok(())
        }
        Some(other) => Err(Fail::new(
            format!("Unknown command `{other}`."),
            "veltrion --help",
        )),
    }
}

fn install_panic_hook(name: &str) {
    let name = name.to_owned();
    std::panic::set_hook(Box::new(move |_| {
        let mut stderr = std::io::stderr();
        let _ = writeln!(stderr, "{name}: internal error.\nNext: {name} --help");
        std::process::exit(1);
    }));
}
