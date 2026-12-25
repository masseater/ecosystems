use std::path::{Path, PathBuf};

use crate::auth::{self, Auth};
use crate::embed::{self, Config};
use crate::fail::Fail;
use crate::macho;

const NEXT: &str = "veltrion --help";

struct Request {
    name: String,
    url: String,
    auth: Vec<Auth>,
    out: PathBuf,
}

fn value<'a>(args: &mut impl Iterator<Item = &'a String>, flag: &str) -> Result<String, Fail> {
    args.next()
        .cloned()
        .ok_or_else(|| Fail::new(format!("{flag} needs a value."), NEXT))
}

fn parse(args: &[String]) -> Result<Request, Fail> {
    let mut name = None;
    let mut url = None;
    let mut out = None;
    let mut auths = Vec::new();
    let mut rest = args.iter();
    while let Some(arg) = rest.next() {
        let (flag, inline) = match arg.split_once('=') {
            Some((flag, inline)) if flag.starts_with("--") && !flag.starts_with("--auth-") => {
                (flag, Some(inline.to_owned()))
            }
            _ => (arg.as_str(), None),
        };
        let mut take = |flag: &str| match &inline {
            Some(inline) => Ok(inline.clone()),
            None => value(&mut rest, flag),
        };
        match flag {
            "--name" => name = Some(take(flag)?),
            "--url" => url = Some(take(flag)?),
            "--out" => out = Some(PathBuf::from(take(flag)?)),
            "--auth-bearer" | "--auth-header" | "--auth-basic" | "--auth-cookie"
            | "--auth-query" => {
                let given = take(flag)?;
                auths.push(Auth::parse(flag, &given).map_err(|message| Fail::new(message, NEXT))?);
            }
            other => return Err(Fail::new(format!("Unknown flag `{other}`."), NEXT)),
        }
    }
    let name = name.ok_or_else(|| Fail::new("--name is required.", NEXT))?;
    let url = url.ok_or_else(|| Fail::new("--url is required.", NEXT))?;
    let out = out.ok_or_else(|| Fail::new("--out is required.", NEXT))?;
    auth::check_set(&auths).map_err(|message| Fail::new(message, NEXT))?;
    check_name(&name)?;
    check_url(&url)?;
    check_query_names(&url, &auths)?;
    Ok(Request {
        name,
        url,
        auth: auths,
        out,
    })
}

fn check_name(name: &str) -> Result<(), Fail> {
    let valid = !name.is_empty()
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.');
    if valid {
        Ok(())
    } else {
        Err(Fail::new(
            "--name may contain only letters, digits, `-`, `_` and `.`.",
            NEXT,
        ))
    }
}

fn check_url(url: &str) -> Result<(), Fail> {
    let parsed =
        reqwest::Url::parse(url).map_err(|_| Fail::new("--url is not a valid URL.", NEXT))?;
    let host = parsed
        .host_str()
        .ok_or_else(|| Fail::new("--url has no host.", NEXT))?;
    let loopback = matches!(host, "localhost" | "127.0.0.1" | "[::1]");
    match parsed.scheme() {
        "https" => Ok(()),
        "http" if loopback => Ok(()),
        _ => Err(Fail::new(
            "--url must be https (http only for localhost).",
            NEXT,
        )),
    }
}

fn check_query_names(url: &str, auths: &[Auth]) -> Result<(), Fail> {
    let parsed =
        reqwest::Url::parse(url).map_err(|_| Fail::new("--url is not a valid URL.", NEXT))?;
    for auth in auths {
        if let Auth::Query { name, .. } = auth
            && parsed.query_pairs().any(|(key, _)| key == name.as_str())
        {
            return Err(Fail::new(
                format!("query:{name} is given twice, in --url and in --auth-query"),
                NEXT,
            ));
        }
    }
    Ok(())
}

fn sealed(base: &[u8], config: &Config) -> Result<Vec<u8>, Fail> {
    let payload =
        serde_json::to_vec(config).map_err(|_| Fail::bare("Cannot encode the settings."))?;
    let mut bytes = base.to_vec();
    let is_macho = macho::is_macho(&bytes);
    if is_macho {
        macho::strip_signature(&mut bytes)
            .map_err(|reason| Fail::bare(format!("Cannot wrap this macOS binary: {reason}.")))?;
    }
    bytes.extend(embed::footer_for(&payload));
    if is_macho {
        macho::extend_linkedit(&mut bytes)
            .map_err(|reason| Fail::bare(format!("Cannot wrap this macOS binary: {reason}.")))?;
    }
    Ok(bytes)
}

fn write_executable(path: &Path, bytes: &[u8]) -> Result<(), Fail> {
    let failed = |_| Fail::bare(format!("Cannot write {}.", path.display()));
    if let Some(parent) = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
    {
        std::fs::create_dir_all(parent).map_err(failed)?;
    }
    let partial = path.with_extension("veltrion-partial");
    std::fs::write(&partial, bytes).map_err(failed)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;
        std::fs::set_permissions(&partial, std::fs::Permissions::from_mode(0o755))
            .map_err(failed)?;
    }
    std::fs::rename(&partial, path).map_err(failed)
}

#[cfg(target_os = "macos")]
fn sign(path: &Path) -> Result<(), Fail> {
    let status = std::process::Command::new("/usr/bin/codesign")
        .args(["--force", "--sign", "-"])
        .arg(path)
        .stdout(std::process::Stdio::null())
        .status()
        .map_err(|_| Fail::bare("Cannot run /usr/bin/codesign."))?;
    if status.success() {
        Ok(())
    } else {
        Err(Fail::bare(format!(
            "/usr/bin/codesign could not sign {}.",
            path.display()
        )))
    }
}

#[cfg(not(target_os = "macos"))]
#[expect(clippy::unnecessary_wraps, reason = "signing is needed on macOS only")]
const fn sign(_path: &Path) -> Result<(), Fail> {
    Ok(())
}

pub fn run(args: &[String]) -> Result<(), Fail> {
    if args.iter().any(|arg| arg == "--help" || arg == "-h") {
        println!("{}", crate::USAGE);
        return Ok(());
    }
    let request = parse(args)?;
    let config = Config {
        name: request.name,
        url: request.url,
        auth: request.auth,
    };
    let base = embed::own_bytes()?;
    let bytes = sealed(&base, &config)?;
    write_executable(&request.out, &bytes)?;
    sign(&request.out)?;
    println!("Wrote {}.", request.out.display());
    println!("Next: {} --help", request.out.display());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|arg| (*arg).to_owned()).collect()
    }

    #[test]
    fn refuses_values_in_place_of_names() {
        let given = args(&[
            "--name",
            "x-cli",
            "--url",
            "https://mcp.example.com/mcp",
            "--auth-bearer",
            "sk-123",
            "--out",
            "x",
        ]);
        assert!(parse(&given).is_err());
    }

    #[test]
    fn refuses_a_query_credential_the_url_already_names() {
        let with = |url: &str| {
            args(&[
                "--name",
                "x-cli",
                "--url",
                url,
                "--auth-query",
                "api key=KEY",
                "--out",
                "x",
            ])
        };
        assert!(parse(&with("https://mcp.example.com/mcp?api%20key=a")).is_err());
        assert!(parse(&with("https://mcp.example.com/mcp?other=a")).is_ok());
    }

    #[test]
    fn refuses_plain_http_to_other_hosts() {
        assert!(check_url("http://mcp.example.com/mcp").is_err());
        assert!(check_url("http://127.0.0.1:8080/mcp").is_ok());
        assert!(check_url("https://mcp.example.com/mcp").is_ok());
    }

    #[test]
    fn seals_settings_that_read_back() {
        let config = Config {
            name: "x-cli".to_owned(),
            url: "https://mcp.example.com/mcp".to_owned(),
            auth: vec![Auth::Header {
                name: "CF-Access-Client-Id".to_owned(),
                env: "CF_ID".to_owned(),
            }],
        };
        let bytes = sealed(&[1, 2, 3], &config).unwrap();
        let read: Config = serde_json::from_slice(embed::payload_of(&bytes).unwrap()).unwrap();
        assert_eq!(read, config);
    }
}
