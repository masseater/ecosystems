use std::collections::{BTreeMap, HashMap};

use rmcp::ServiceError;
use rmcp::model::{
    ClientCapabilities, ClientConfig, Implementation, JsonObject, ProtocolVersion,
    SKILLS_EXTENSION_ID, ServerPeerInfo,
};
use rmcp::service::{
    ClientInitializeError, ClientLifecycleMode, RoleClient, RunningService,
    serve_client_with_lifecycle,
};
use rmcp::transport::StreamableHttpClientTransport;
use rmcp::transport::streamable_http_client::StreamableHttpClientTransportConfig;

use crate::auth::Lookup;
use crate::embed::Config;
use crate::fail::Fail;
use crate::net::{self, Net};

pub type Client = RunningService<RoleClient, ClientConfig>;

pub struct Session {
    pub client: Client,
    pub net: Net,
    pub info: ServerPeerInfo,
}

fn client_config(config: &Config) -> ClientConfig {
    let mut capabilities = ClientCapabilities::default();
    let mut extensions = BTreeMap::new();
    extensions.insert(SKILLS_EXTENSION_ID.to_owned(), JsonObject::new());
    capabilities.extensions = Some(extensions);
    ClientConfig::new(
        capabilities,
        Implementation::new(config.name.clone(), env!("CARGO_PKG_VERSION")),
    )
}

fn transport(net: &Net) -> StreamableHttpClientTransport<reqwest::Client> {
    let headers: HashMap<_, _> = net
        .applied
        .headers
        .iter()
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect();
    let config = StreamableHttpClientTransportConfig::with_uri(net.applied.url.as_str())
        .custom_headers(headers);
    StreamableHttpClientTransport::with_client(net.client.clone(), config)
}

async fn handshake(config: &Config, net: &Net) -> Option<Client> {
    let auto = ClientLifecycleMode::Auto {
        preferred_versions: vec![ProtocolVersion::V_2026_07_28],
        legacy_version: Some(ProtocolVersion::LATEST_WITH_INITIALIZE),
    };
    match serve_client_with_lifecycle(client_config(config), transport(net), auto).await {
        Err(ClientInitializeError::NoCompatibleProtocolVersion { .. }) => {
            let legacy = client_config(config)
                .with_protocol_version(ProtocolVersion::LATEST_WITH_INITIALIZE);
            serve_client_with_lifecycle(legacy, transport(net), ClientLifecycleMode::Initialize)
                .await
                .ok()
        }
        other => other.ok(),
    }
}

pub async fn open(config: &Config, env: &Lookup<'_>) -> Result<Session, Fail> {
    let net = net::connect(config, env)?;
    let Some(client) = handshake(config, &net).await else {
        return Err(net.diagnose(config).await);
    };
    let Some(info) = client.peer_info() else {
        return Err(net.diagnose(config).await);
    };
    let info = (*info).clone();
    Ok(Session { client, net, info })
}

impl Session {
    pub const fn has_tools(&self) -> bool {
        self.info.capabilities.tools.is_some()
    }

    pub const fn has_resources(&self) -> bool {
        self.info.capabilities.resources.is_some()
    }

    pub const fn has_prompts(&self) -> bool {
        self.info.capabilities.prompts.is_some()
    }

    pub fn has_skills(&self) -> bool {
        self.info.capabilities.supports_skills()
    }

    pub async fn failed(&self, config: &Config, error: ServiceError, next: &str) -> Fail {
        match error {
            ServiceError::McpError(data) => Fail::new(
                format!("{}: {}", config.name, data.message),
                next.to_owned(),
            ),
            ServiceError::Timeout { .. } => Fail::new(
                format!("{}: the server did not answer in time.", config.name),
                next.to_owned(),
            ),
            _ => self.net.diagnose(config).await,
        }
    }

    pub async fn close(self) {
        let _ = self.client.cancel().await;
    }
}
