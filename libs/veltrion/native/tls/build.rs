use std::env;

fn main() {
    println!("cargo:rerun-if-changed=src/tls.c");
    let include =
        env::var("DEP_RUSTLS_FFI_INCLUDE").expect("rustls-ffi names its header directory");
    cc::Build::new()
        .file("src/tls.c")
        .define("DEFINE_AWS_LC_RS", None)
        .include(include)
        .warnings_into_errors(true)
        .compile("veltrion_tls_socket");
}
