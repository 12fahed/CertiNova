//! Native SQLite for the storage package's `SqlDriver`. One connection, used by one call at a
//! time: the TypeScript side sends calls one after another and keeps transactions apart.

pub mod wire;

use crate::error::{CommandError, CommandResult};
use rusqlite::{Connection, OpenFlags, params_from_iter};
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;
use tauri::Manager;
use tauri::ipc::{InvokeBody, Request, Response};
use wire::Writer;

/// The storage package's file name (packages/storage/src/constants.ts).
pub const DATABASE_FILENAME: &str = "certinova.sqlite3";

#[derive(Default)]
pub struct Database {
    connection: Mutex<Option<Connection>>,
}

impl Database {
    /// Opens the file once. Later calls (a reload of the page) reuse the connection and roll
    /// back a transaction the old page left open.
    pub fn open(&self, path: &Path) -> CommandResult<()> {
        let mut slot = self.lock();
        if let Some(connection) = slot.as_ref() {
            if !connection.is_autocommit() {
                connection.execute_batch("ROLLBACK")?;
            }
            return Ok(());
        }
        let connection = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_WRITE
                | OpenFlags::SQLITE_OPEN_CREATE
                | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        configure(&connection)?;
        *slot = Some(connection);
        Ok(())
    }

    pub fn close(&self) -> CommandResult<()> {
        if let Some(connection) = self.lock().take() {
            connection.close().map_err(|(_, error)| error)?;
        }
        Ok(())
    }

    /// Runs one encoded call and returns the encoded answer.
    pub fn execute(&self, request: &[u8]) -> CommandResult<Vec<u8>> {
        let request = wire::decode(request)?;
        let slot = self.lock();
        let connection = slot.as_ref().ok_or_else(CommandError::closed)?;
        run(connection, request)
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Option<Connection>> {
        // A panic while holding the lock leaves SQLite consistent; keep using it.
        self.connection
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

fn configure(connection: &Connection) -> CommandResult<()> {
    connection.busy_timeout(Duration::from_secs(5))?;
    connection.set_prepared_statement_cache_capacity(128);
    // journal_mode answers with a row, so it is read rather than executed.
    let mode: String = connection.query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))?;
    if !mode.eq_ignore_ascii_case("wal") {
        return Err(CommandError::new(
            "sql",
            format!("Could not use WAL mode ({mode})"),
        ));
    }
    connection.execute_batch(
        "PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA temp_store = MEMORY;",
    )?;
    Ok(())
}

fn run(connection: &Connection, request: wire::Request<'_>) -> CommandResult<Vec<u8>> {
    let mut out = Writer::default();
    match request {
        wire::Request::All(sql, params) => {
            let mut statement = connection.prepare_cached(sql)?;
            let columns = statement.column_count();
            out.u32(columns)?;
            for name in statement.column_names() {
                out.slice(name.as_bytes())?;
            }
            let count = out.placeholder();
            let mut rows = statement.query(params_from_iter(params.iter()))?;
            let mut n = 0;
            while let Some(row) = rows.next()? {
                for i in 0..columns {
                    out.value(row.get_ref(i)?)?;
                }
                n += 1;
            }
            out.patch(count, n)?;
        }
        wire::Request::Run(sql, params) => {
            out.i64(run_one(connection, sql, &params)?);
        }
        wire::Request::RunMany(sql, lists) => {
            let mut total = 0;
            for params in &lists {
                total += run_one(connection, sql, params)?;
            }
            out.i64(total);
        }
        wire::Request::Exec(sql) => connection.execute_batch(sql)?,
    }
    Ok(out.bytes)
}

/// Steps through any rows (e.g. RETURNING), like `run` in node:sqlite, and counts the changes.
fn run_one(connection: &Connection, sql: &str, params: &[wire::Value<'_>]) -> CommandResult<i64> {
    let mut statement = connection.prepare_cached(sql)?;
    let mut rows = statement.query(params_from_iter(params.iter()))?;
    while rows.next()?.is_some() {}
    Ok(connection.changes() as i64)
}

fn raw_body<'a>(request: &'a Request<'_>) -> CommandResult<&'a [u8]> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes),
        InvokeBody::Json(_) => Err(CommandError::invalid("Expected raw bytes")),
    }
}

#[tauri::command(async)]
pub fn sql_open(app: tauri::AppHandle, db: tauri::State<'_, Database>) -> CommandResult<()> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    db.open(&dir.join(DATABASE_FILENAME))
}

#[tauri::command(async)]
pub fn sql(request: Request<'_>, db: tauri::State<'_, Database>) -> CommandResult<Response> {
    Ok(Response::new(db.execute(raw_body(&request)?)?))
}

#[tauri::command(async)]
pub fn sql_close(db: tauri::State<'_, Database>) -> CommandResult<()> {
    db.close()
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Encoder(Vec<u8>);

    impl Encoder {
        fn new(op: u8, sql: &str) -> Self {
            let mut bytes = vec![op];
            bytes.extend_from_slice(&(sql.len() as u32).to_le_bytes());
            bytes.extend_from_slice(sql.as_bytes());
            Self(bytes)
        }
        fn count(mut self, n: usize) -> Self {
            self.0.extend_from_slice(&(n as u32).to_le_bytes());
            self
        }
        fn int(mut self, n: i64) -> Self {
            self.0.push(1);
            self.0.extend_from_slice(&n.to_le_bytes());
            self
        }
        fn text(mut self, text: &str) -> Self {
            self.0.push(3);
            self = self.count(text.len());
            self.0.extend_from_slice(text.as_bytes());
            self
        }
        fn blob(mut self, bytes: &[u8]) -> Self {
            self.0.push(4);
            self = self.count(bytes.len());
            self.0.extend_from_slice(bytes);
            self
        }
    }

    fn exec(db: &Database, sql: &str) -> CommandResult<Vec<u8>> {
        db.execute(&Encoder::new(wire::OP_EXEC, sql).0)
    }

    fn changes(answer: Vec<u8>) -> i64 {
        i64::from_le_bytes(answer.try_into().unwrap())
    }

    /// Reads an `all` answer of one integer column.
    fn ints(answer: &[u8]) -> Vec<i64> {
        let name_length = u32::from_le_bytes(answer[4..8].try_into().unwrap()) as usize;
        let mut at = 8 + name_length;
        let count = u32::from_le_bytes(answer[at..at + 4].try_into().unwrap());
        at += 4;
        (0..count)
            .map(|_| {
                assert_eq!(answer[at], 1);
                at += 9;
                i64::from_le_bytes(answer[at - 8..at].try_into().unwrap())
            })
            .collect()
    }

    fn values(db: &Database) -> Vec<i64> {
        ints(
            &db.execute(
                &Encoder::new(wire::OP_ALL, "SELECT v FROM t ORDER BY v")
                    .count(0)
                    .0,
            )
            .unwrap(),
        )
    }

    fn open(dir: &Path) -> Database {
        let db = Database::default();
        db.open(&dir.join(DATABASE_FILENAME)).unwrap();
        exec(
            &db,
            "CREATE TABLE IF NOT EXISTS t (v INTEGER PRIMARY KEY, b BLOB)",
        )
        .unwrap();
        db
    }

    fn scratch(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("certinova-sql-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn opens_the_file_in_wal_mode_with_foreign_keys() {
        let dir = scratch("open");
        let db = open(&dir);
        let pragma = |name: &str| {
            db.execute(
                &Encoder::new(wire::OP_ALL, &format!("PRAGMA {name}"))
                    .count(0)
                    .0,
            )
            .unwrap()
        };
        assert!(String::from_utf8_lossy(&pragma("journal_mode")).contains("wal"));
        assert_eq!(ints(&pragma("foreign_keys")), vec![1]);
        assert!(dir.join(DATABASE_FILENAME).exists());
        db.close().unwrap();
        assert_eq!(exec(&db, "SELECT 1").unwrap_err(), CommandError::closed());
    }

    #[test]
    fn runs_statements_and_counts_changes() {
        let dir = scratch("run");
        let db = open(&dir);
        let insert = Encoder::new(wire::OP_RUN, "INSERT INTO t (v) VALUES (?)")
            .count(1)
            .int(1);
        assert_eq!(changes(db.execute(&insert.0).unwrap()), 1);
        let many = Encoder::new(wire::OP_RUN_MANY, "INSERT INTO t (v) VALUES (?)")
            .count(2)
            .count(1)
            .int(2)
            .count(1)
            .int(3);
        assert_eq!(changes(db.execute(&many.0).unwrap()), 2);
        let returning = Encoder::new(wire::OP_RUN, "DELETE FROM t WHERE v > ? RETURNING v")
            .count(1)
            .int(1);
        assert_eq!(changes(db.execute(&returning.0).unwrap()), 2);
        assert_eq!(values(&db), vec![1]);
    }

    #[test]
    fn keeps_transactions_and_savepoints() {
        let dir = scratch("tx");
        let db = open(&dir);
        exec(&db, "BEGIN IMMEDIATE").unwrap();
        exec(&db, "INSERT INTO t (v) VALUES (1)").unwrap();
        exec(&db, "SAVEPOINT sp_1_0").unwrap();
        exec(&db, "INSERT INTO t (v) VALUES (2)").unwrap();
        exec(&db, "ROLLBACK TO sp_1_0; RELEASE sp_1_0").unwrap();
        exec(&db, "SAVEPOINT sp_1_1").unwrap();
        exec(&db, "INSERT INTO t (v) VALUES (3)").unwrap();
        exec(&db, "RELEASE sp_1_1").unwrap();
        exec(&db, "COMMIT").unwrap();
        assert_eq!(values(&db), vec![1, 3]);

        exec(&db, "BEGIN IMMEDIATE").unwrap();
        exec(&db, "INSERT INTO t (v) VALUES (4)").unwrap();
        exec(&db, "ROLLBACK").unwrap();
        assert_eq!(values(&db), vec![1, 3]);
    }

    #[test]
    fn rolls_back_what_a_reloaded_page_left_open() {
        let dir = scratch("reload");
        let db = open(&dir);
        exec(&db, "BEGIN IMMEDIATE").unwrap();
        exec(&db, "INSERT INTO t (v) VALUES (1)").unwrap();
        db.open(&dir.join(DATABASE_FILENAME)).unwrap();
        assert_eq!(values(&db), Vec::<i64>::new());
    }

    #[test]
    fn stores_and_reads_large_blobs_and_text() {
        let dir = scratch("blob");
        let db = open(&dir);
        let blob = vec![7u8; 8 << 20];
        let insert = Encoder::new(wire::OP_RUN, "INSERT INTO t (v, b) VALUES (?, ?)")
            .count(2)
            .int(1)
            .blob(&blob);
        db.execute(&insert.0).unwrap();
        let read = Encoder::new(wire::OP_ALL, "SELECT b, 'ünï' AS s FROM t WHERE v = ?")
            .count(1)
            .int(1);
        let answer = db.execute(&read.0).unwrap();
        let header = 4 + 4 + 1 + 4 + 1 + 4;
        assert_eq!(answer[header], 4);
        let length = u32::from_le_bytes(answer[header + 1..header + 5].try_into().unwrap());
        assert_eq!(length as usize, blob.len());
        assert_eq!(
            &answer[header + 5..header + 5 + blob.len()],
            blob.as_slice()
        );
        assert!(
            answer.ends_with(
                &[
                    &[3u8][..],
                    &("ünï".len() as u32).to_le_bytes(),
                    "ünï".as_bytes()
                ]
                .concat()
            )
        );
    }

    #[test]
    fn reports_sqlite_errors_with_their_text() {
        let dir = scratch("errors");
        let db = open(&dir);
        let insert = || {
            db.execute(
                &Encoder::new(wire::OP_RUN, "INSERT INTO t (v) VALUES (?)")
                    .count(1)
                    .int(1)
                    .0,
            )
        };
        insert().unwrap();
        let error = insert().unwrap_err();
        assert_eq!(error.code, "sql");
        assert!(
            error.message.contains("UNIQUE constraint failed"),
            "{}",
            error.message
        );
        let syntax = exec(&db, "SELEC 1").unwrap_err();
        assert_eq!(syntax.code, "sql");
        let bad = db.execute(&Encoder::new(wire::OP_ALL, "SELECT ?").count(1).text("x").0);
        assert!(bad.is_ok());
        let wrong_count = db.execute(&Encoder::new(wire::OP_ALL, "SELECT ?").count(0).0);
        assert_eq!(wrong_count.unwrap_err().code, "sql");
        // The connection still works after errors.
        assert_eq!(values(&db), vec![1]);
    }

    #[test]
    fn enforces_foreign_keys() {
        let dir = scratch("fk");
        let db = open(&dir);
        exec(
            &db,
            "CREATE TABLE parent (id INTEGER PRIMARY KEY);
             CREATE TABLE child (id INTEGER PRIMARY KEY, parent INTEGER REFERENCES parent(id));",
        )
        .unwrap();
        let error = exec(&db, "INSERT INTO child VALUES (1, 99)").unwrap_err();
        assert!(error.message.contains("FOREIGN KEY"), "{}", error.message);
    }
}
