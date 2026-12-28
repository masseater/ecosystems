use std::io::{self, ErrorKind, Read as _, Write as _};
use std::net::{SocketAddr, TcpStream};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use ureq::Error;
use ureq::unversioned::transport::{
    Buffers, ConnectionDetails, Connector, Either, LazyBuffers, NextTimeout, Transport,
};

const HURRIED_WAIT: Duration = Duration::from_millis(10);

#[derive(Debug, Default)]
pub struct Line {
    pub dialing: AtomicUsize,
    pub hurried: AtomicBool,
}

#[derive(Debug)]
pub struct Dial(pub Arc<Line>);

impl Connector for Dial {
    type Out = ();

    fn connect(
        &self,
        _details: &ConnectionDetails<'_>,
        _chained: Option<()>,
    ) -> Result<Option<()>, Error> {
        self.0.dialing.fetch_add(1, Ordering::Relaxed);
        Ok(None)
    }
}

#[derive(Debug)]
pub struct Dialed(pub Arc<Line>);

impl<In: Transport> Connector<In> for Dialed {
    type Out = In;

    fn connect(
        &self,
        _details: &ConnectionDetails<'_>,
        chained: Option<In>,
    ) -> Result<Option<In>, Error> {
        self.0.dialing.fetch_sub(1, Ordering::Relaxed);
        Ok(chained)
    }
}

#[derive(Debug)]
pub struct Open(pub Arc<Line>);

fn open(address: &SocketAddr, limit: Option<Duration>) -> io::Result<TcpStream> {
    let stream = match limit {
        Some(limit) if limit.is_zero() => return Err(ErrorKind::TimedOut.into()),
        Some(limit) => TcpStream::connect_timeout(address, limit)?,
        None => TcpStream::connect(address)?,
    };
    stream.set_nodelay(true)?;
    Ok(stream)
}

impl<In: Transport> Connector<In> for Open {
    type Out = Either<In, Socket>;

    fn connect(
        &self,
        details: &ConnectionDetails<'_>,
        chained: Option<In>,
    ) -> Result<Option<Self::Out>, Error> {
        if let Some(through) = chained {
            return Ok(Some(Either::A(through)));
        }
        let until = details
            .timeout
            .not_zero()
            .map(|limit| Instant::now() + *limit);
        let mut failed = Error::ConnectionFailed;
        for (index, address) in details.addrs.iter().enumerate() {
            let untried = (details.addrs.len() - index) as u32;
            let limit = until.map(|until| until.saturating_duration_since(Instant::now()));
            match open(address, limit.map(|limit| limit / untried)) {
                Ok(stream) => {
                    return Ok(Some(Either::B(Socket {
                        stream,
                        buffers: LazyBuffers::new(
                            details.config.input_buffer_size(),
                            details.config.output_buffer_size(),
                        ),
                        reads: None,
                        writes: None,
                        line: Arc::clone(&self.0),
                    })));
                }
                Err(error) => failed = late(error, &details.timeout),
            }
        }
        Err(failed)
    }
}

#[derive(Debug)]
pub struct Socket {
    stream: TcpStream,
    buffers: LazyBuffers,
    reads: Option<Duration>,
    writes: Option<Duration>,
    line: Arc<Line>,
}

fn late(error: io::Error, timeout: &NextTimeout) -> Error {
    match error.kind() {
        ErrorKind::WouldBlock | ErrorKind::TimedOut => Error::Timeout(timeout.reason),
        _ => error.into(),
    }
}

fn limit(
    kept: &mut Option<Duration>,
    timeout: &NextTimeout,
    set: impl FnOnce(Option<Duration>) -> io::Result<()>,
) -> Result<(), Error> {
    if timeout.after.is_zero() {
        return Err(Error::Timeout(timeout.reason));
    }
    let wanted = timeout.not_zero().map(|after| *after);
    if *kept != wanted {
        match set(wanted) {
            Ok(()) => *kept = wanted,
            Err(error) if error.kind() == ErrorKind::InvalidInput => {}
            Err(error) => return Err(error.into()),
        }
    }
    Ok(())
}

#[cfg(target_os = "linux")]
fn acknowledge(stream: &TcpStream) {
    use std::os::linux::net::TcpStreamExt as _;

    let _ = stream.set_quickack(true);
}

#[cfg(not(target_os = "linux"))]
const fn acknowledge(_stream: &TcpStream) {}

impl Transport for Socket {
    fn buffers(&mut self) -> &mut dyn Buffers {
        &mut self.buffers
    }

    fn transmit_output(&mut self, amount: usize, timeout: NextTimeout) -> Result<(), Error> {
        limit(&mut self.writes, &timeout, |wanted| {
            self.stream.set_write_timeout(wanted)
        })?;
        self.stream
            .write_all(&self.buffers.output()[..amount])
            .map_err(|error| late(error, &timeout))
    }

    fn await_input(&mut self, mut timeout: NextTimeout) -> Result<bool, Error> {
        if self.line.hurried.load(Ordering::Relaxed) {
            timeout.after = HURRIED_WAIT.into();
        }
        limit(&mut self.reads, &timeout, |wanted| {
            self.stream.set_read_timeout(wanted)
        })?;
        acknowledge(&self.stream);
        let amount = loop {
            match self.stream.read(self.buffers.input_append_buf()) {
                Err(error) if error.kind() == ErrorKind::Interrupted => {}
                read => break read.map_err(|error| late(error, &timeout))?,
            }
        };
        self.buffers.input_appended(amount);
        Ok(amount > 0)
    }

    fn is_open(&mut self) -> bool {
        let looked = self
            .stream
            .set_nonblocking(true)
            .and_then(|()| self.stream.peek(&mut [0]));
        looked.is_err_and(|error| error.kind() == ErrorKind::WouldBlock)
            && self.stream.set_nonblocking(false).is_ok()
    }
}
