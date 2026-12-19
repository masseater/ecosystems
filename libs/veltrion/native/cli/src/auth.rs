use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use reqwest::Url;
use reqwest::header::{AUTHORIZATION, COOKIE, HeaderMap, HeaderName, HeaderValue};
use serde::{Deserialize, Serialize};

use crate::fail::{EXIT_MISSING_ENV, Fail};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Auth {
    Bearer { env: String },
    Header { name: String, env: String },
    Basic { env: String },
    Cookie { name: String, env: String },
    Query { name: String, env: String },
}

const QUERY_NAME: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'~');

impl Auth {
    pub fn env(&self) -> &str {
        match self {
            Self::Bearer { env }
            | Self::Basic { env }
            | Self::Header { env, .. }
            | Self::Cookie { env, .. }
            | Self::Query { env, .. } => env,
        }
    }

    pub fn format(&self) -> String {
        match self {
            Self::Bearer { .. } => "Bearer".to_owned(),
            Self::Basic { .. } => "Basic".to_owned(),
            Self::Header { name, .. } => format!("Custom Header ({name})"),
            Self::Cookie { name, .. } => format!("Cookie ({name})"),
            Self::Query { name, .. } => format!("Query ({name})"),
        }
    }

    pub fn parse(flag: &str, value: &str) -> Result<Self, String> {
        let named = |kind: &str| -> Result<(String, String), String> {
            let (name, env) = value
                .split_once('=')
                .ok_or_else(|| format!("{flag} takes <{kind}>=<ENV>, got `{value}`"))?;
            if name.is_empty() {
                return Err(format!("{flag} needs a {kind} before `=`"));
            }
            Ok((name.to_owned(), checked_env(flag, env)?))
        };
        match flag {
            "--auth-bearer" => Ok(Self::Bearer {
                env: checked_env(flag, value)?,
            }),
            "--auth-basic" => Ok(Self::Basic {
                env: checked_env(flag, value)?,
            }),
            "--auth-header" => {
                let (name, env) = named("Header")?;
                let header = HeaderName::from_bytes(name.as_bytes())
                    .map_err(|_| format!("{flag}: `{name}` is not a valid header name"))?;
                if header == AUTHORIZATION || header == COOKIE {
                    return Err(format!(
                        "{flag}: use --auth-bearer, --auth-basic or --auth-cookie for {name}"
                    ));
                }
                Ok(Self::Header { name, env })
            }
            "--auth-cookie" => {
                let (name, env) = named("Name")?;
                if name.contains([';', ' ', '=', ',']) {
                    return Err(format!("{flag}: `{name}` is not a valid cookie name"));
                }
                Ok(Self::Cookie { name, env })
            }
            "--auth-query" => {
                let (name, env) = named("Param")?;
                Ok(Self::Query { name, env })
            }
            _ => Err(format!("unknown flag {flag}")),
        }
    }
}

pub fn is_env_name(env: &str) -> bool {
    let mut chars = env.chars();
    chars
        .next()
        .is_some_and(|first| first.is_ascii_uppercase() || first == '_')
        && chars.all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
}

fn checked_env(flag: &str, env: &str) -> Result<String, String> {
    if is_env_name(env) {
        Ok(env.to_owned())
    } else {
        Err(format!(
            "{flag} takes the name of an environment variable matching ^[A-Z_][A-Z0-9_]*$, not its value"
        ))
    }
}

pub fn check_set(auths: &[Auth]) -> Result<(), String> {
    let authorizations = auths
        .iter()
        .filter(|auth| matches!(auth, Auth::Bearer { .. } | Auth::Basic { .. }))
        .count();
    if authorizations > 1 {
        return Err("use only one of --auth-bearer and --auth-basic".to_owned());
    }
    let mut seen: Vec<String> = Vec::new();
    for auth in auths {
        let key = match auth {
            Auth::Header { name, .. } => format!("header:{}", name.to_ascii_lowercase()),
            Auth::Cookie { name, .. } => format!("cookie:{name}"),
            Auth::Query { name, .. } => format!("query:{name}"),
            Auth::Bearer { .. } | Auth::Basic { .. } => continue,
        };
        if seen.contains(&key) {
            return Err(format!("{key} is given twice"));
        }
        seen.push(key);
    }
    Ok(())
}

pub struct Requirement<'a> {
    pub auth: &'a Auth,
    pub present: bool,
}

pub type Lookup<'a> = dyn Fn(&str) -> Option<String> + 'a;

pub fn requirements<'a>(auths: &'a [Auth], env: &Lookup<'_>) -> Vec<Requirement<'a>> {
    auths
        .iter()
        .map(|auth| Requirement {
            auth,
            present: env(auth.env()).is_some(),
        })
        .collect()
}

pub fn describe(requirement: &Requirement<'_>, host: &str, with_state: bool) -> String {
    let state = if with_state {
        if requirement.present {
            " (present)"
        } else {
            " (missing)"
        }
    } else {
        ""
    };
    format!(
        "Placeholder env var: {}{state}\nAllowed hosts: {host}\nAuth format: {}",
        requirement.auth.env(),
        requirement.auth.format()
    )
}

pub struct Applied {
    pub headers: HeaderMap,
    pub url: String,
}

pub fn apply(
    auths: &[Auth],
    url: &str,
    host: &str,
    cli: &str,
    env: &Lookup<'_>,
) -> Result<Applied, Fail> {
    let missing: Vec<String> = requirements(auths, env)
        .iter()
        .filter(|requirement| !requirement.present)
        .map(|requirement| describe(requirement, host, false))
        .collect();
    if !missing.is_empty() {
        return Err(Fail::new(
            format!(
                "{cli}: a required environment variable is not set.\n{}",
                missing.join("\n")
            ),
            format!("{cli} auth"),
        )
        .with_code(EXIT_MISSING_ENV));
    }
    let mut headers = HeaderMap::new();
    let mut cookies: Vec<String> = Vec::new();
    let mut url = Url::parse(url).map_err(|_| Fail::bare(format!("{cli}: invalid URL {url}.")))?;
    for auth in auths {
        let Some(value) = env(auth.env()) else {
            continue;
        };
        match auth {
            Auth::Bearer { .. } => {
                headers.insert(
                    AUTHORIZATION,
                    header_value(&format!("Bearer {value}"), auth, cli)?,
                );
            }
            Auth::Basic { .. } => {
                headers.insert(
                    AUTHORIZATION,
                    header_value(&format!("Basic {value}"), auth, cli)?,
                );
            }
            Auth::Header { name, .. } => {
                let header = HeaderName::from_bytes(name.as_bytes())
                    .map_err(|_| Fail::bare(format!("{cli}: invalid header name {name}.")))?;
                headers.insert(header, header_value(&value, auth, cli)?);
            }
            Auth::Cookie { name, .. } => cookies.push(format!("{name}={value}")),
            Auth::Query { name, .. } => {
                let pair = format!("{}={value}", utf8_percent_encode(name, QUERY_NAME));
                let query = match url.query() {
                    Some(query) if !query.is_empty() => format!("{query}&{pair}"),
                    _ => pair,
                };
                url.set_query(Some(&query));
            }
        }
    }
    if !cookies.is_empty() {
        let joined = cookies.join("; ");
        let mut value = HeaderValue::from_str(&joined).map_err(|_| {
            Fail::new(
                format!("{cli}: a cookie value has characters a header cannot carry."),
                format!("{cli} auth"),
            )
        })?;
        value.set_sensitive(true);
        headers.insert(COOKIE, value);
    }
    Ok(Applied {
        headers,
        url: url.into(),
    })
}

fn header_value(raw: &str, auth: &Auth, cli: &str) -> Result<HeaderValue, Fail> {
    let mut value = HeaderValue::from_str(raw).map_err(|_| {
        Fail::new(
            format!(
                "{cli}: the value of {} has characters a header cannot carry.",
                auth.env()
            ),
            format!("{cli} auth"),
        )
    })?;
    value.set_sensitive(true);
    Ok(value)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_variable_names() {
        assert!(is_env_name("MCP_ACCESS_CLIENT_SECRET"));
        assert!(is_env_name("_TOKEN2"));
        assert!(!is_env_name("$MCP_TOKEN"));
        assert!(!is_env_name("mcp_token"));
        assert!(!is_env_name("2TOKEN"));
        assert!(!is_env_name(""));
        assert!(!is_env_name("Bearer abc"));
    }

    #[test]
    fn parses_every_format() {
        assert_eq!(
            Auth::parse("--auth-header", "CF-Access-Client-Id=CF_ID").unwrap(),
            Auth::Header {
                name: "CF-Access-Client-Id".to_owned(),
                env: "CF_ID".to_owned()
            }
        );
        assert!(Auth::parse("--auth-bearer", "TOKEN").is_ok());
        assert!(Auth::parse("--auth-basic", "BASIC").is_ok());
        assert!(Auth::parse("--auth-cookie", "session=SESSION").is_ok());
        assert!(Auth::parse("--auth-query", "api key=KEY").is_ok());
        assert!(Auth::parse("--auth-bearer", "sk-live-123").is_err());
        assert!(Auth::parse("--auth-header", "X-Key=$KEY").is_err());
        assert!(Auth::parse("--auth-header", "Authorization=KEY").is_err());
    }

    #[test]
    fn rejects_two_authorizations() {
        let auths = [
            Auth::Bearer {
                env: "A".to_owned(),
            },
            Auth::Basic {
                env: "B".to_owned(),
            },
        ];
        assert!(check_set(&auths).is_err());
    }

    #[test]
    fn puts_a_query_credential_before_the_fragment() {
        let auths = [Auth::Query {
            name: "api key".to_owned(),
            env: "KEY".to_owned(),
        }];
        let applied = apply(
            &auths,
            "https://h.example/mcp?x=1#part",
            "h.example",
            "cli",
            &|_| Some("q%2F+v".to_owned()),
        )
        .unwrap();
        assert_eq!(
            applied.url,
            "https://h.example/mcp?x=1&api%20key=q%2F+v#part"
        );
    }
}
