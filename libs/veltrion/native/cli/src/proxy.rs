use std::net::IpAddr;

use ipnet::IpNet;
use url::Url;

use crate::io::Lookup;

fn set(env: &Lookup<'_>, name: &str) -> Option<String> {
    [name.to_owned(), name.to_ascii_lowercase()]
        .iter()
        .find_map(|name| env(name).filter(|value| !value.is_empty()))
}

fn skips(entry: &str, host: &str) -> bool {
    if entry == "*" {
        return true;
    }
    if let Ok(address) = host.trim_matches(['[', ']']).parse::<IpAddr>() {
        return entry
            .parse::<IpNet>()
            .is_ok_and(|network| network.contains(&address))
            || entry.parse() == Ok(address);
    }
    let domain = entry.strip_prefix('.').unwrap_or(entry);
    !domain.is_empty()
        && host.len() >= domain.len()
        && host.is_char_boundary(host.len() - domain.len())
        && host[host.len() - domain.len()..].eq_ignore_ascii_case(domain)
        && (host.len() == domain.len() || host.as_bytes()[host.len() - domain.len() - 1] == b'.')
}

pub fn for_url(url: &Url, env: &Lookup<'_>) -> Option<String> {
    let host = url.host_str()?;
    let skipped = set(env, "NO_PROXY").unwrap_or_default();
    if skipped.split(',').any(|entry| skips(entry.trim(), host)) {
        return None;
    }
    let own = if url.scheme() == "https" {
        "HTTPS_PROXY"
    } else {
        "HTTP_PROXY"
    };
    set(env, own).or_else(|| set(env, "ALL_PROXY"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn picked(url: &str, set: &[(&str, &str)]) -> Option<String> {
        let env = |name: &str| {
            set.iter()
                .find(|(known, _)| *known == name)
                .map(|(_, value)| (*value).to_owned())
        };
        for_url(&Url::parse(url).unwrap(), &env)
    }

    #[test]
    fn follows_the_variable_of_the_scheme() {
        let set = [
            ("HTTPS_PROXY", "http://s:1"),
            ("http_proxy", "http://p:2"),
            ("ALL_PROXY", "http://a:3"),
        ];
        assert_eq!(picked("https://h.example/", &set).unwrap(), "http://s:1");
        assert_eq!(picked("http://h.example/", &set).unwrap(), "http://p:2");
        assert_eq!(
            picked("https://h.example/", &set[2..]).unwrap(),
            "http://a:3"
        );
        assert_eq!(picked("https://h.example/", &set[1..2]), None);
    }

    #[test]
    fn leaves_out_what_no_proxy_names() {
        let skipped = |entries: &str, url: &str| {
            picked(url, &[("NO_PROXY", entries), ("ALL_PROXY", "http://a:3")]).is_none()
        };
        assert!(skipped("a.example, h.example", "https://h.example/"));
        assert!(skipped("h.example", "https://sub.H.example/"));
        assert!(skipped(".h.example", "https://h.example/"));
        assert!(skipped("*", "https://h.example/"));
        assert!(skipped("10.0.0.0/8", "https://10.2.3.4/"));
        assert!(skipped("::1", "http://[::1]:80/"));
        assert!(!skipped("example", "https://h.examples/"));
        assert!(!skipped("h.example", "https://oh.example/"));
        assert!(!skipped("", "https://h.example/"));
        assert!(!skipped("10.0.0.0/8", "https://11.2.3.4/"));
    }
}
