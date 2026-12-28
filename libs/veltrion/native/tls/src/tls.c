#include <errno.h>
#include <poll.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <time.h>

#include "rustls.h"

#define CLOSED 0
#define BROKEN -1
#define LATE -2

struct tls {
  int fd;
  struct rustls_connection *conn;
};

extern uint8_t *aws_lc_0_47_0_SHA256(const uint8_t *data, size_t len, uint8_t *out);

void veltrion_sha256(const uint8_t *data, size_t len, uint8_t *out, size_t room) {
  if (room >= 32) aws_lc_0_47_0_SHA256(data, len, out);
}

static int64_t now_ms(void) {
  struct timespec now;
  clock_gettime(CLOCK_MONOTONIC, &now);
  return (int64_t)now.tv_sec * 1000 + now.tv_nsec / 1000000;
}

static int wait_for(int fd, short events, int64_t until) {
  for (;;) {
    int64_t left = until < 0 ? -1 : until - now_ms();
    if (until >= 0 && left < 0) left = 0;
    struct pollfd one = {.fd = fd, .events = events};
    int found = poll(&one, 1, left > INT32_MAX ? INT32_MAX : (int)left);
    if (found > 0) return 1;
    if (found == 0) return LATE;
    if (errno != EINTR) return BROKEN;
  }
}

int32_t veltrion_readable(int32_t fd, int64_t within_ms) {
  return wait_for(fd, POLLIN, within_ms < 0 ? -1 : now_ms() + within_ms);
}

static rustls_io_result read_socket(void *from, uint8_t *out, size_t room, size_t *got) {
  ssize_t n = recv(((struct tls *)from)->fd, out, room, 0);
  if (n < 0) return errno;
  *got = (size_t)n;
  return 0;
}

static rustls_io_result write_socket(void *to, const uint8_t *data, size_t len, size_t *put) {
#ifdef MSG_NOSIGNAL
  ssize_t n = send(((struct tls *)to)->fd, data, len, MSG_NOSIGNAL);
#else
  ssize_t n = send(((struct tls *)to)->fd, data, len, 0);
#endif
  if (n < 0) return errno;
  *put = (size_t)n;
  return 0;
}

static int flush(struct tls *tls, int64_t until) {
  while (rustls_connection_wants_write(tls->conn)) {
    size_t put = 0;
    rustls_io_result failed = rustls_connection_write_tls(tls->conn, write_socket, tls, &put);
    if (failed == EAGAIN || failed == EWOULDBLOCK) {
      int ready = wait_for(tls->fd, POLLOUT, until);
      if (ready < 0) return ready;
    } else if (failed != 0 && failed != EINTR) {
      return BROKEN;
    }
  }
  return 1;
}

static int pull(struct tls *tls, int64_t until) {
  int ready = wait_for(tls->fd, POLLIN, until);
  if (ready < 0) return ready;
  size_t got = 0;
  rustls_io_result failed = rustls_connection_read_tls(tls->conn, read_socket, tls, &got);
  if (failed == EAGAIN || failed == EWOULDBLOCK || failed == EINTR) return 1;
  if (failed != 0) return BROKEN;
  if (rustls_connection_process_new_packets(tls->conn) != RUSTLS_RESULT_OK) {
    flush(tls, until);
    return BROKEN;
  }
  return got == 0 ? CLOSED : 1;
}

static const struct rustls_client_config *configured(const uint8_t *roots, size_t len) {
  const struct rustls_client_config *config = NULL;
  const struct rustls_root_cert_store *store = NULL;
  struct rustls_server_cert_verifier *verifier = NULL;
  struct rustls_client_config_builder *builder = NULL;
  const struct rustls_crypto_provider *provider = rustls_aws_lc_rs_crypto_provider();
  rustls_result made = rustls_client_config_builder_new_custom(
      provider, RUSTLS_DEFAULT_VERSIONS, RUSTLS_DEFAULT_VERSIONS_LEN, &builder);
  if (made != RUSTLS_RESULT_OK) {
    rustls_crypto_provider_free(provider);
    return NULL;
  }
  if (len == 0) {
    made = rustls_platform_server_cert_verifier_try_with_provider(provider, &verifier);
  } else {
    struct rustls_root_cert_store_builder *trusted = rustls_root_cert_store_builder_new();
    rustls_root_cert_store_builder_add_pem(trusted, roots, len, false);
    made = rustls_root_cert_store_builder_build(trusted, &store);
    rustls_root_cert_store_builder_free(trusted);
    if (made == RUSTLS_RESULT_OK) {
      struct rustls_web_pki_server_cert_verifier_builder *checks =
          rustls_web_pki_server_cert_verifier_builder_new_with_provider(provider, store);
      made = rustls_web_pki_server_cert_verifier_builder_build(checks, &verifier);
      rustls_web_pki_server_cert_verifier_builder_free(checks);
      rustls_root_cert_store_free(store);
    }
  }
  rustls_crypto_provider_free(provider);
  if (made != RUSTLS_RESULT_OK) {
    rustls_client_config_builder_free(builder);
    return NULL;
  }
  rustls_client_config_builder_set_server_verifier(builder, verifier);
  rustls_server_cert_verifier_free(verifier);
  const uint8_t http[] = "http/1.1";
  const struct rustls_slice_bytes protocol = {.data = http, .len = sizeof http - 1};
  rustls_client_config_builder_set_alpn_protocols(builder, &protocol, 1);
  if (rustls_client_config_builder_build(builder, &config) != RUSTLS_RESULT_OK) return NULL;
  return config;
}

void veltrion_tls_close(uint64_t handle) {
  struct tls *tls = (struct tls *)(uintptr_t)handle;
  if (tls == NULL) return;
  rustls_connection_send_close_notify(tls->conn);
  flush(tls, now_ms());
  rustls_connection_free(tls->conn);
  free(tls);
}

uint64_t veltrion_tls_open(int32_t fd, const uint8_t *host, size_t host_len, const uint8_t *roots,
                           size_t roots_len, int64_t within_ms) {
  const struct rustls_client_config *config = configured(roots, roots_len);
  struct tls *tls = calloc(1, sizeof *tls);
  char *name = calloc(1, host_len + 1);
  uint64_t opened = 0;
  if (config != NULL && tls != NULL && name != NULL) {
    memcpy(name, host, host_len);
    tls->fd = fd;
    if (rustls_client_connection_new(config, name, &tls->conn) == RUSTLS_RESULT_OK) {
      int64_t until = now_ms() + within_ms;
      int going = 1;
      while (going > 0 && rustls_connection_is_handshaking(tls->conn)) {
        going = flush(tls, until);
        if (going > 0 && rustls_connection_wants_read(tls->conn)) going = pull(tls, until);
      }
      if (going > 0) going = flush(tls, until);
      if (going > 0) {
        opened = (uint64_t)(uintptr_t)tls;
      } else {
        rustls_connection_free(tls->conn);
      }
    }
  }
  if (opened == 0) free(tls);
  free(name);
  rustls_client_config_free(config);
  return opened;
}

int32_t veltrion_tls_send(uint64_t handle, const uint8_t *data, size_t len) {
  struct tls *tls = (struct tls *)(uintptr_t)handle;
  while (len > 0) {
    size_t put = 0;
    if (rustls_connection_write(tls->conn, data, len, &put) != RUSTLS_RESULT_OK) return BROKEN;
    data += put;
    len -= put;
    if (flush(tls, -1) < 0) return BROKEN;
  }
  return 0;
}

int64_t veltrion_tls_recv(uint64_t handle, uint8_t *out, size_t room, int64_t within_ms) {
  struct tls *tls = (struct tls *)(uintptr_t)handle;
  int64_t until = within_ms < 0 ? -1 : now_ms() + within_ms;
  for (;;) {
    size_t got = 0;
    rustls_result read = rustls_connection_read(tls->conn, out, room, &got);
    if (read == RUSTLS_RESULT_OK) return (int64_t)got;
    if (read != RUSTLS_RESULT_PLAINTEXT_EMPTY) return BROKEN;
    int pulled = pull(tls, until);
    if (pulled < 0) return pulled;
    if (pulled == CLOSED) return CLOSED;
  }
}
