//! The binary format of the `sql` command, shared with packages/storage/src/tauri/wire.ts.
//! Little endian. Parameters borrow from the request body, so a large blob is never copied
//! before SQLite reads it.

use crate::error::CommandError;
use rusqlite::types::{Assign, ToSql, ValueRef};

pub const OP_ALL: u8 = 1;
pub const OP_RUN: u8 = 2;
pub const OP_RUN_MANY: u8 = 3;
pub const OP_EXEC: u8 = 4;

const TAG_NULL: u8 = 0;
const TAG_INT: u8 = 1;
const TAG_FLOAT: u8 = 2;
const TAG_TEXT: u8 = 3;
const TAG_BLOB: u8 = 4;

#[derive(Debug, PartialEq)]
pub enum Value<'a> {
    Null,
    Int(i64),
    Float(f64),
    Text(&'a str),
    Blob(&'a [u8]),
}

impl ToSql for Value<'_> {
    fn to_sql(&self, assign: Assign) -> rusqlite::Result<()> {
        let value = match self {
            Value::Null => ValueRef::Null,
            Value::Int(n) => ValueRef::Integer(*n),
            Value::Float(n) => ValueRef::Real(*n),
            Value::Text(text) => ValueRef::Text(text.as_bytes()),
            Value::Blob(bytes) => ValueRef::Blob(bytes),
        };
        value.to_sql(assign)
    }
}

#[derive(Debug, PartialEq)]
pub enum Request<'a> {
    All(&'a str, Vec<Value<'a>>),
    Run(&'a str, Vec<Value<'a>>),
    RunMany(&'a str, Vec<Vec<Value<'a>>>),
    Exec(&'a str),
}

struct Reader<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn take(&mut self, length: usize) -> Result<&'a [u8], CommandError> {
        let end = self
            .at
            .checked_add(length)
            .filter(|end| *end <= self.bytes.len())
            .ok_or_else(|| CommandError::invalid("Truncated request"))?;
        let slice = &self.bytes[self.at..end];
        self.at = end;
        Ok(slice)
    }

    fn u8(&mut self) -> Result<u8, CommandError> {
        Ok(self.take(1)?[0])
    }

    fn u32(&mut self) -> Result<usize, CommandError> {
        let bytes: [u8; 4] = self.take(4)?.try_into().expect("four bytes");
        Ok(u32::from_le_bytes(bytes) as usize)
    }

    fn eight(&mut self) -> Result<[u8; 8], CommandError> {
        Ok(self.take(8)?.try_into().expect("eight bytes"))
    }

    fn slice(&mut self) -> Result<&'a [u8], CommandError> {
        let length = self.u32()?;
        self.take(length)
    }

    fn text(&mut self) -> Result<&'a str, CommandError> {
        std::str::from_utf8(self.slice()?).map_err(|_| CommandError::invalid("Text is not UTF-8"))
    }

    fn value(&mut self) -> Result<Value<'a>, CommandError> {
        Ok(match self.u8()? {
            TAG_NULL => Value::Null,
            TAG_INT => Value::Int(i64::from_le_bytes(self.eight()?)),
            TAG_FLOAT => Value::Float(f64::from_le_bytes(self.eight()?)),
            TAG_TEXT => Value::Text(self.text()?),
            TAG_BLOB => Value::Blob(self.slice()?),
            tag => return Err(CommandError::invalid(format!("Unknown value tag {tag}"))),
        })
    }

    fn list(&mut self) -> Result<Vec<Value<'a>>, CommandError> {
        let count = self.u32()?;
        // Each value takes at least one byte, which bounds the allocation.
        if count > self.bytes.len() - self.at {
            return Err(CommandError::invalid("Truncated request"));
        }
        (0..count).map(|_| self.value()).collect()
    }
}

pub fn decode(bytes: &[u8]) -> Result<Request<'_>, CommandError> {
    let mut reader = Reader { bytes, at: 0 };
    let op = reader.u8()?;
    let sql = reader.text()?;
    let request = match op {
        OP_ALL => Request::All(sql, reader.list()?),
        OP_RUN => Request::Run(sql, reader.list()?),
        OP_RUN_MANY => {
            let count = reader.u32()?;
            if count > bytes.len() {
                return Err(CommandError::invalid("Truncated request"));
            }
            Request::RunMany(
                sql,
                (0..count)
                    .map(|_| reader.list())
                    .collect::<Result<_, _>>()?,
            )
        }
        OP_EXEC => Request::Exec(sql),
        other => return Err(CommandError::invalid(format!("Unknown operation {other}"))),
    };
    if reader.at != bytes.len() {
        return Err(CommandError::invalid("Trailing bytes in request"));
    }
    Ok(request)
}

/// Writes an answer front to back.
#[derive(Default)]
pub struct Writer {
    pub bytes: Vec<u8>,
}

impl Writer {
    pub fn u32(&mut self, n: usize) -> Result<(), CommandError> {
        let n = u32::try_from(n).map_err(|_| CommandError::invalid("Value larger than 4 GB"))?;
        self.bytes.extend_from_slice(&n.to_le_bytes());
        Ok(())
    }

    /// Reserves a u32 to fill in later, e.g. the row count.
    pub fn placeholder(&mut self) -> usize {
        self.bytes.extend_from_slice(&[0; 4]);
        self.bytes.len() - 4
    }

    pub fn patch(&mut self, at: usize, n: usize) -> Result<(), CommandError> {
        let n = u32::try_from(n).map_err(|_| CommandError::invalid("Too many rows"))?;
        self.bytes[at..at + 4].copy_from_slice(&n.to_le_bytes());
        Ok(())
    }

    pub fn slice(&mut self, bytes: &[u8]) -> Result<(), CommandError> {
        self.u32(bytes.len())?;
        self.bytes.extend_from_slice(bytes);
        Ok(())
    }

    pub fn i64(&mut self, n: i64) {
        self.bytes.extend_from_slice(&n.to_le_bytes());
    }

    pub fn value(&mut self, value: ValueRef<'_>) -> Result<(), CommandError> {
        match value {
            ValueRef::Null => self.bytes.push(TAG_NULL),
            ValueRef::Integer(n) => {
                self.bytes.push(TAG_INT);
                self.i64(n);
            }
            ValueRef::Real(n) => {
                self.bytes.push(TAG_FLOAT);
                self.bytes.extend_from_slice(&n.to_le_bytes());
            }
            ValueRef::Text(text) => {
                self.bytes.push(TAG_TEXT);
                self.slice(text)?;
            }
            ValueRef::Blob(bytes) => {
                self.bytes.push(TAG_BLOB);
                self.slice(bytes)?;
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value as Json;

    /// The same vectors the TypeScript side checks.
    const VECTORS: &str =
        include_str!("../../../../../packages/storage/src/tauri/wire-vectors.json");

    fn hex(text: &str) -> Vec<u8> {
        (0..text.len())
            .step_by(2)
            .map(|i| u8::from_str_radix(&text[i..i + 2], 16).unwrap())
            .collect()
    }

    fn owned(described: &Json) -> (u8, Vec<u8>, i64, f64) {
        let (kind, raw) = described.as_object().unwrap().iter().next().unwrap();
        match kind.as_str() {
            "int" => (TAG_INT, vec![], raw.as_str().unwrap().parse().unwrap(), 0.0),
            "float" => (TAG_FLOAT, vec![], 0, raw.as_f64().unwrap()),
            "text" => (TAG_TEXT, raw.as_str().unwrap().as_bytes().to_vec(), 0, 0.0),
            "blob" => (TAG_BLOB, hex(raw.as_str().unwrap()), 0, 0.0),
            _ => (TAG_NULL, vec![], 0, 0.0),
        }
    }

    fn matches(value: &Value<'_>, described: &Json) -> bool {
        let (tag, bytes, int, float) = owned(described);
        match value {
            Value::Null => tag == TAG_NULL,
            Value::Int(n) => tag == TAG_INT && *n == int,
            Value::Float(n) => tag == TAG_FLOAT && *n == float,
            Value::Text(text) => tag == TAG_TEXT && text.as_bytes() == bytes.as_slice(),
            Value::Blob(blob) => tag == TAG_BLOB && *blob == bytes.as_slice(),
        }
    }

    fn vectors() -> Json {
        serde_json::from_str(VECTORS).unwrap()
    }

    #[test]
    fn decodes_the_requests_typescript_writes() {
        for vector in vectors()["requests"].as_array().unwrap() {
            let bytes = hex(vector["hex"].as_str().unwrap());
            let sql = vector["sql"].as_str().unwrap();
            let params = vector["params"].as_array().unwrap();
            let all = |list: &[Value<'_>], described: &[Json]| {
                list.len() == described.len()
                    && list.iter().zip(described).all(|(v, d)| matches(v, d))
            };
            match decode(&bytes).unwrap() {
                Request::All(s, list) | Request::Run(s, list) => {
                    assert_eq!(s, sql);
                    assert!(all(&list, params), "{}", vector["name"]);
                }
                Request::RunMany(s, lists) => {
                    assert_eq!(s, sql);
                    assert_eq!(lists.len(), params.len());
                    for (list, described) in lists.iter().zip(params) {
                        assert!(all(list, described.as_array().unwrap()));
                    }
                }
                Request::Exec(s) => assert_eq!(s, sql),
            }
        }
    }

    #[test]
    fn writes_the_answers_typescript_reads() {
        let vectors = vectors();
        let answers = vectors["answers"].as_array().unwrap();
        let table = &answers[0];
        let mut writer = Writer::default();
        let columns = table["columns"].as_array().unwrap();
        writer.u32(columns.len()).unwrap();
        for column in columns {
            writer.slice(column.as_str().unwrap().as_bytes()).unwrap();
        }
        let count = writer.placeholder();
        let rows = table["rows"].as_array().unwrap();
        for row in rows {
            for described in row.as_array().unwrap() {
                let (tag, bytes, int, float) = owned(described);
                let value = match tag {
                    TAG_INT => ValueRef::Integer(int),
                    TAG_FLOAT => ValueRef::Real(float),
                    TAG_TEXT => ValueRef::Text(&bytes),
                    TAG_BLOB => ValueRef::Blob(&bytes),
                    _ => ValueRef::Null,
                };
                writer.value(value).unwrap();
            }
        }
        writer.patch(count, rows.len()).unwrap();
        assert_eq!(writer.bytes, hex(table["hex"].as_str().unwrap()));

        let mut changes = Writer::default();
        changes.i64(answers[1]["changes"].as_str().unwrap().parse().unwrap());
        assert_eq!(changes.bytes, hex(answers[1]["hex"].as_str().unwrap()));
    }

    #[test]
    fn refuses_malformed_requests() {
        let error = |bytes: &[u8]| decode(bytes).unwrap_err().code;
        assert_eq!(error(&[]), "invalid");
        assert_eq!(error(&[9, 0, 0, 0, 0]), "invalid");
        // A blob that claims more bytes than the request has.
        assert_eq!(
            error(&[2, 0, 0, 0, 0, 1, 0, 0, 0, 4, 255, 255, 255, 255]),
            "invalid"
        );
        // A list that claims more values than could fit.
        assert_eq!(error(&[2, 0, 0, 0, 0, 255, 255, 255, 255]), "invalid");
        assert_eq!(error(&[4, 1, 0, 0, 0, 0xff]), "invalid");
        assert_eq!(error(&[4, 0, 0, 0, 0, 0]), "invalid");
    }
}
