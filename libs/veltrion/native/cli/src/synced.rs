use std::fs::File;
use std::io::{Read as _, Seek as _, Write as _};
use std::path::Path;

pub struct Synced {
    file: File,
    names: Vec<String>,
}

fn rewrite(file: &mut File, names: &[String]) -> std::io::Result<()> {
    file.set_len(0)?;
    file.rewind()?;
    for name in names {
        writeln!(file, "{name}")?;
    }
    file.flush()
}

impl Synced {
    pub fn open(path: &Path) -> std::io::Result<Self> {
        let mut file = File::options()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(path)?;
        file.lock()?;
        let mut text = String::new();
        file.read_to_string(&mut text)?;
        Ok(Self {
            file,
            names: text.lines().map(str::to_owned).collect(),
        })
    }

    pub fn expect(&mut self, name: &str) -> std::io::Result<()> {
        if self.names.iter().any(|known| known == name) {
            return Ok(());
        }
        self.names.push(name.to_owned());
        rewrite(&mut self.file, &self.names)
    }

    pub fn others(&self, current: &[String]) -> Vec<String> {
        self.names
            .iter()
            .filter(|name| !current.contains(name))
            .cloned()
            .collect()
    }

    pub fn keep(mut self, current: &[String]) -> std::io::Result<()> {
        rewrite(&mut self.file, current)
    }
}
