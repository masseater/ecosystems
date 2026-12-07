use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock, PoisonError};

use opentelemetry::propagation::TextMapPropagator;
use opentelemetry::trace::TracerProvider as _;
use opentelemetry_otlp::SpanExporter as OtlpExporter;
use opentelemetry_sdk::Resource;
use opentelemetry_sdk::error::OTelSdkResult;
use opentelemetry_sdk::propagation::TraceContextPropagator;
use opentelemetry_sdk::trace::{SdkTracerProvider, SpanData, SpanExporter};
use tracing_opentelemetry::OpenTelemetrySpanExt;
use tracing_subscriber::layer::SubscriberExt;

const TARGET_KEYS: [&str; 5] = [
    "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT",
    "OTEL_EXPORTER_OTLP_ENDPOINT",
    "OTEL_EXPORTER_OTLP_TRACES_PROTOCOL",
    "OTEL_EXPORTER_OTLP_PROTOCOL",
    "OTEL_TRACES_EXPORTER",
];

type Target = [Option<String>; 5];

fn env(key: &str) -> Option<String> {
    std::env::var(key)
        .ok()
        .filter(|value| !value.trim().is_empty())
}

fn target() -> Option<Target> {
    let disabled =
        env("OTEL_SDK_DISABLED").is_some_and(|value| value.trim().eq_ignore_ascii_case("true"));
    let target = TARGET_KEYS.map(env);
    let endpoint = target[0].is_some() || target[1].is_some();
    let none = target[4].as_deref().is_some_and(|value| {
        value
            .split(',')
            .any(|part| part.trim().eq_ignore_ascii_case("none"))
    });
    (endpoint && !disabled && !none).then_some(target)
}

fn exporter_for(target: &Target, resource: Option<&Resource>) -> Option<OtlpExporter> {
    let [traces_endpoint, endpoint, traces_protocol, protocol, _] = target;
    let address = traces_endpoint
        .as_deref()
        .or(endpoint.as_deref())
        .unwrap_or_default();
    let protocol = traces_protocol.as_deref().or(protocol.as_deref());
    let grpc = protocol.map_or(address.contains(":4317"), |value| value == "grpc");
    let built = if grpc {
        OtlpExporter::builder().with_tonic().build()
    } else if protocol.is_none_or(|value| value == "http/protobuf") {
        OtlpExporter::builder().with_http().build()
    } else {
        return None;
    };
    let mut exporter = built.ok()?;
    if let Some(resource) = resource {
        exporter.set_resource(resource);
    }
    Some(exporter)
}

#[derive(Debug, Default)]
struct Current {
    target: Option<Target>,
    exporter: Option<Arc<OtlpExporter>>,
    resource: Option<Resource>,
}

#[derive(Debug, Clone, Default)]
struct Switching(Arc<Mutex<Current>>);

impl Switching {
    fn current(&self) -> std::sync::MutexGuard<'_, Current> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn point_at(&self, wanted: Option<Target>) {
        let mut current = self.current();
        if current.target == wanted {
            return;
        }
        current.exporter = wanted
            .as_ref()
            .and_then(|target| exporter_for(target, current.resource.as_ref()))
            .map(Arc::new);
        current.target = wanted;
    }

    fn exporting(&self) -> bool {
        self.current().exporter.is_some()
    }
}

impl SpanExporter for Switching {
    fn export(
        &self,
        batch: Vec<SpanData>,
    ) -> impl std::future::Future<Output = OTelSdkResult> + Send {
        let exporter = self.current().exporter.clone();
        async move {
            match exporter {
                Some(exporter) => exporter.export(batch).await,
                None => Ok(()),
            }
        }
    }

    fn set_resource(&mut self, resource: &Resource) {
        let mut current = self.current();
        current.resource = Some(resource.clone());
        if let Some(exporter) = current.exporter.as_mut().and_then(Arc::get_mut) {
            exporter.set_resource(resource);
        }
    }
}

struct Telemetry {
    provider: SdkTracerProvider,
    switching: Switching,
}

static TELEMETRY: OnceLock<Option<Telemetry>> = OnceLock::new();

fn start(service: &'static str, version: &'static str) -> Option<Telemetry> {
    let resource = init_tracing_opentelemetry::resource::DetectResource::default()
        .with_fallback_service_name(service)
        .with_fallback_service_version(version)
        .build();
    let switching = Switching::default();
    let provider = SdkTracerProvider::builder()
        .with_resource(resource)
        .with_batch_exporter(switching.clone())
        .build();
    let layer = tracing_opentelemetry::layer().with_tracer(provider.tracer(service));
    tracing::subscriber::set_global_default(tracing_subscriber::registry().with(layer)).ok()?;
    Some(Telemetry {
        provider,
        switching,
    })
}

fn started() -> Option<&'static Telemetry> {
    TELEMETRY.get().and_then(Option::as_ref)
}

pub fn init(service: &'static str, version: &'static str) {
    let wanted = target();
    let telemetry = match TELEMETRY.get() {
        Some(telemetry) => telemetry.as_ref(),
        None if wanted.is_some() => TELEMETRY.get_or_init(|| start(service, version)).as_ref(),
        None => None,
    };
    if let Some(telemetry) = telemetry {
        telemetry.switching.point_at(wanted);
    }
}

pub fn adopt(span: &tracing::Span, traceparent: Option<&str>) {
    let Some(traceparent) = traceparent else {
        return;
    };
    if !started().is_some_and(|telemetry| telemetry.switching.exporting()) {
        return;
    }
    let carrier = HashMap::from([("traceparent".to_owned(), traceparent.to_owned())]);
    let context = TraceContextPropagator::new().extract(&carrier);
    let _ = span.set_parent(context);
}

pub fn flush() {
    if let Some(telemetry) = started() {
        let _ = telemetry.provider.force_flush();
    }
}
