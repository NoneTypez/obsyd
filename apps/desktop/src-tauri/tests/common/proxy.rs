//! A local SOCKS5 proxy with a login and password (RFC 1928, RFC 1929) and a local target that answers 204, for the
//! proxy check of P05 (ADR 0072). The proxy remembers every login and password it was told; both run on threads
//! that end with the test process.

use std::io::{self, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;

pub type Seen = Arc<Mutex<Vec<(String, String)>>>;

/// A target that answers any request with `204 No Content`; returns its port.
pub fn target() -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").expect("binds");
    let port = listener.local_addr().expect("has an address").port();
    thread::spawn(move || {
        for mut stream in listener.incoming().flatten() {
            let mut head = Vec::new();
            let mut byte = [0u8; 1];
            while !head.ends_with(b"\r\n\r\n") && stream.read(&mut byte).unwrap_or(0) == 1 {
                head.push(byte[0]);
            }
            let _ = stream.write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
        }
    });
    port
}

/// A port nothing listens on.
pub fn closed_port() -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").expect("binds");
    listener.local_addr().expect("has an address").port()
}

fn take(stream: &mut TcpStream, count: usize) -> io::Result<Vec<u8>> {
    let mut bytes = vec![0u8; count];
    stream.read_exact(&mut bytes)?;
    Ok(bytes)
}

fn text(stream: &mut TcpStream) -> io::Result<String> {
    let length = take(stream, 1)?[0];
    Ok(String::from_utf8_lossy(&take(stream, usize::from(length))?).into_owned())
}

/// Copies both ways until either side closes.
fn pipe(client: TcpStream, upstream: TcpStream) -> io::Result<()> {
    let (mut client_in, mut upstream_out) = (client.try_clone()?, upstream.try_clone()?);
    thread::spawn(move || {
        let _ = io::copy(&mut client_in, &mut upstream_out);
        let _ = upstream_out.shutdown(Shutdown::Write);
    });
    let (mut upstream_in, mut client_out) = (upstream, client);
    io::copy(&mut upstream_in, &mut client_out)?;
    client_out.shutdown(Shutdown::Both)
}

fn serve(
    mut stream: TcpStream,
    (want, to): (&(String, String), Option<u16>),
    seen: &Seen,
) -> io::Result<()> {
    let count = take(&mut stream, 2)?[1];
    let methods = take(&mut stream, usize::from(count))?;
    if !methods.contains(&2) {
        return stream.write_all(&[5, 0xff]);
    }
    stream.write_all(&[5, 2])?;
    take(&mut stream, 1)?;
    let login = text(&mut stream)?;
    let password = text(&mut stream)?;
    let good = (login.as_str(), password.as_str()) == (want.0.as_str(), want.1.as_str());
    seen.lock().expect("not poisoned").push((login, password));
    stream.write_all(&[1, if good { 0 } else { 1 }])?;
    if !good {
        return Ok(());
    }
    let head = take(&mut stream, 4)?;
    match head[3] {
        1 => drop(take(&mut stream, 4)?),
        3 => drop(text(&mut stream)?),
        _ => drop(take(&mut stream, 16)?),
    }
    let port = take(&mut stream, 2)?;
    let asked = u16::from_be_bytes([port[0], port[1]]);
    let upstream = TcpStream::connect(("127.0.0.1", to.unwrap_or(asked)))?;
    stream.write_all(&[5, 0, 0, 1, 127, 0, 0, 1, 0, 0])?;
    pipe(stream, upstream)
}

/// A SOCKS5 proxy that takes only `login` and `password`; returns its port and what it was told.
pub fn socks5(login: &str, password: &str) -> (u16, Seen) {
    socks5_to(login, password, None)
}

/// `socks5`, carrying every connection to `127.0.0.1:to` whatever host and port it is asked for (PL02: the
/// fictional host of the example plugin reaches a local server).
pub fn socks5_to(login: &str, password: &str, to: Option<u16>) -> (u16, Seen) {
    let listener = TcpListener::bind("127.0.0.1:0").expect("binds");
    let port = listener.local_addr().expect("has an address").port();
    let seen: Seen = Arc::new(Mutex::new(Vec::new()));
    let want = (login.to_owned(), password.to_owned());
    let told = Arc::clone(&seen);
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let (want, told) = (want.clone(), Arc::clone(&told));
            thread::spawn(move || serve(stream, (&want, to), &told));
        }
    });
    (port, seen)
}
