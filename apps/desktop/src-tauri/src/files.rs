use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use tempfile::NamedTempFile;

const MIB: usize = 1024 * 1024;
pub const CHUNK_SIZE: usize = MIB;
const PROJECT_LIMIT: usize = 4 * MIB;

const PRESET_LIMIT: usize = 64 * 1024;

fn has_extension(path: &Path, ext: &str) -> bool {
    path.extension()
        .and_then(|s| s.to_str())
        .is_some_and(|s| s.eq_ignore_ascii_case(ext))
}

pub fn read_document(path: &Path) -> Result<String, String> {
    if !has_extension(path, "astralgraphics") && !has_extension(path, "json") {
        return Err("请选择 .astralgraphics 或 .json 文件".into());
    }
    read_text(path, PROJECT_LIMIT, "工程文件不能超过 4 MiB")
}

pub fn read_preset(path: &Path) -> Result<String, String> {
    if !has_extension(path, "agpreset") {
        return Err("请选择 .agpreset 文件".into());
    }
    read_text(path, PRESET_LIMIT, "预设文件不能超过 64 KiB")
}

fn read_text(path: &Path, limit: usize, message: &str) -> Result<String, String> {
    if !path.is_file() {
        return Err("请选择可读取的普通文件".into());
    }
    let file = File::open(path).map_err(|_| "无法打开文件，请检查文件是否存在及读取权限")?;
    // 读取时直接限流，文件即使在打开后增长也不会读入全部内容。
    let mut bytes = Vec::new();
    file.take((limit + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|_| "无法读取文件")?;
    if bytes.len() > limit {
        return Err(message.into());
    }
    let mut text = String::from_utf8(bytes).map_err(|_| "文件不是有效的 UTF-8 文本")?;
    if text.starts_with('\u{feff}') {
        text.remove(0);
    }
    Ok(text)
}

const EXPORT_EXTENSIONS: [&str; 5] = ["svg", "png", "json", "zip", "apng"];

// Web 只提供建议文件名，保存路径由系统对话框单独选择。
pub fn extension(name: &str) -> Result<&'static str, String> {
    if name == "AstralGraphics.astralgraphics" {
        return Ok("astralgraphics");
    }
    if name == "AstralGraphics.agpreset" {
        return Ok("agpreset");
    }
    let invalid = "文件名不符合图版导出格式";
    let (stem, ext) = name
        .strip_prefix("AstralGraphics-")
        .and_then(|s| s.split_once('.'))
        .ok_or(invalid)?;
    let number = match stem.split_once('-') {
        Some((number, id)) => {
            if ext != "json"
                || id.is_empty()
                || !id
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            {
                return Err(invalid.into());
            }
            number
        }
        None => stem,
    };
    if number.len() != 2 || !number.bytes().all(|b| b.is_ascii_digit()) {
        return Err(invalid.into());
    }
    EXPORT_EXTENSIONS
        .into_iter()
        .find(|&candidate| candidate == ext)
        .ok_or_else(|| invalid.into())
}

pub fn validate_size(ext: &str, size: usize) -> Result<(), String> {
    let limit = match ext {
        "astralgraphics" => PROJECT_LIMIT,
        "json" => MIB,
        "agpreset" => PRESET_LIMIT,
        _ if EXPORT_EXTENSIONS.contains(&ext) => 192 * MIB,
        _ => return Err("不支持该文件格式".into()),
    };
    if size == 0 {
        return Err("无法保存空文件".into());
    }
    if size > limit {
        if ext == "agpreset" {
            return Err("预设文件不能超过 64 KiB".into());
        }
        return Err(format!("文件不能超过 {} MiB", limit / MIB));
    }
    Ok(())
}

/// The destination stays native and immutable throughout the transfer.
/// Dropping a session before finish removes its same-directory staging file.
pub struct AtomicSave {
    path: PathBuf,
    temp: Option<NamedTempFile>,
    size: usize,
    written: usize,
    #[cfg(test)]
    pub(crate) before_persist: Option<Box<dyn FnOnce() + Send>>,
}

impl AtomicSave {
    pub fn new(path: &Path, ext: &str, size: usize) -> Result<Self, String> {
        validate_size(ext, size)?;
        if !has_extension(path, ext) {
            return Err(format!("保存文件名须以 .{ext} 结尾"));
        }
        if path.is_dir() {
            return Err("无法将文件保存到同名文件夹".into());
        }
        let parent = path.parent().ok_or("请选择保存文件的位置")?;
        let temp = NamedTempFile::new_in(parent).map_err(|_| "无法在目标文件夹中创建临时文件")?;
        Ok(Self {
            path: path.to_owned(),
            temp: Some(temp),
            size,
            written: 0,
            #[cfg(test)]
            before_persist: None,
        })
    }

    pub fn append(&mut self, offset: usize, bytes: &[u8]) -> Result<(), String> {
        // A failed write may have advanced the file cursor. Discard the
        // staging file immediately on any error and never allow a retry.
        let mut temp = self.temp.take().ok_or("保存已中止")?;
        if offset != self.written {
            return Err("文件分段顺序错误".into());
        }
        if bytes.is_empty() || bytes.len() > CHUNK_SIZE || bytes.len() > self.size - self.written {
            return Err("文件分段长度错误".into());
        }
        temp.write_all(bytes)
            .map_err(|_| "写入失败，请检查磁盘空间和写入权限")?;
        self.written += bytes.len();
        self.temp = Some(temp);
        Ok(())
    }

    pub fn finish(self) -> Result<(), String> {
        let temp = self.temp.ok_or("保存已中止")?;
        if self.written != self.size {
            return Err("文件尚未传输完整".into());
        }
        temp.as_file()
            .sync_all()
            .map_err(|_| "同步失败，请检查磁盘空间和写入权限")?;
        #[cfg(test)]
        if let Some(pause) = self.before_persist {
            pause();
        }
        temp.persist(self.path)
            .map_err(|_| "保存失败，请检查文件是否被占用及写入权限")?;
        Ok(())
    }
}

pub fn stage_document(path: &Path, ext: &str, bytes: &[u8]) -> Result<AtomicSave, String> {
    let mut save = AtomicSave::new(path, ext, bytes.len())?;
    for (i, chunk) in bytes.chunks(CHUNK_SIZE).enumerate() {
        save.append(i * CHUNK_SIZE, chunk)?;
    }
    Ok(save)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    fn write_document(path: &Path, ext: &str, bytes: &[u8]) -> Result<(), String> {
        stage_document(path, ext, bytes)?.finish()
    }

    #[test]
    fn publishes_only_after_the_last_chunk_and_commit() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("分段.ZIP");
        fs::write(&path, b"original").unwrap();
        let mut save = AtomicSave::new(&path, "zip", CHUNK_SIZE + 3).unwrap();
        let mut bytes = vec![0xfe; CHUNK_SIZE];
        save.append(0, &bytes).unwrap();
        save.append(CHUNK_SIZE, b"end").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"original");
        save.finish().unwrap();
        bytes.extend_from_slice(b"end");
        assert_eq!(fs::read(&path).unwrap(), bytes);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn interruption_or_premature_commit_discards_the_staging_file() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("分段.apng");
        for commit in [false, true] {
            let mut save = AtomicSave::new(&path, "apng", 10).unwrap();
            save.append(0, b"part").unwrap();
            if commit {
                assert!(save.finish().is_err());
            } else {
                drop(save);
            }
            assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
        }
    }

    #[test]
    fn malformed_chunks_abort_the_entire_save() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("分段.png");
        fs::write(&path, b"original").unwrap();
        for (size, offset, length) in [
            (4, 0, 2),
            (4, 3, 1),
            (4, usize::MAX, 1),
            (4, 2, 0),
            (4, 2, 3),
            (CHUNK_SIZE + 3, 2, CHUNK_SIZE + 1),
            (2, 2, 1),
        ] {
            let mut save = AtomicSave::new(&path, "png", size).unwrap();
            save.append(0, b"ok").unwrap();
            assert!(save.append(offset, &vec![0; length]).is_err());
            assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
            assert!(save.append(2, b"ok").is_err());
            assert!(save.finish().is_err());
            assert_eq!(fs::read(&path).unwrap(), b"original");
        }
    }

    #[test]
    fn validates_declared_sizes_before_creating_a_file() {
        let dir = tempdir().unwrap();
        for (ext, max) in [
            ("zip", 192 * MIB),
            ("json", MIB),
            ("astralgraphics", PROJECT_LIMIT),
            ("agpreset", PRESET_LIMIT),
        ] {
            let path = dir.path().join(format!("文件.{ext}"));
            assert!(validate_size(ext, max).is_ok());
            for size in [0, max + 1, usize::MAX] {
                assert!(AtomicSave::new(&path, ext, size).is_err());
            }
        }
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
    }

    #[test]
    fn opens_utf8_documents_with_or_without_a_bom() {
        let dir = tempdir().unwrap();
        let text = r#"{"name":"图版"}"#;
        for (name, prefix) in [("工程.astralgraphics", ""), ("图版.JSON", "\u{feff}")] {
            let path = dir.path().join(name);
            fs::write(&path, format!("{prefix}{text}")).unwrap();
            assert_eq!(read_document(&path).unwrap(), text);
        }
    }

    #[test]
    fn limits_reads_to_four_mib_including_the_bom() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("文档.json");
        let mut bytes = vec![b' '; 4 * 1024 * 1024];
        fs::write(&path, &bytes).unwrap();
        assert_eq!(read_document(&path).unwrap().len(), bytes.len());
        bytes[..3].copy_from_slice(b"\xef\xbb\xbf");
        bytes.push(b' ');
        fs::write(&path, bytes).unwrap();
        assert!(read_document(&path).is_err());
    }

    #[test]
    fn rejects_non_documents_and_invalid_utf8() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("图版.json");
        assert!(read_document(&path).is_err());
        fs::write(&path, [0xff]).unwrap();
        assert!(read_document(&path).is_err());
        let image = dir.path().join("图版.svg");
        fs::write(&image, "<svg/>").unwrap();
        assert!(read_document(&image).is_err());
        let folder = dir.path().join("目录.json");
        fs::create_dir(&folder).unwrap();
        assert!(read_document(&folder).is_err());
    }

    #[test]
    fn isolates_preset_files_and_limits_reads_and_writes() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("收藏.AGPRESET");
        let bytes = vec![b' '; PRESET_LIMIT + 1];
        assert_eq!(extension("AstralGraphics.agpreset").unwrap(), "agpreset");
        assert!(extension("../AstralGraphics.agpreset").is_err());
        assert!(extension("AstralGraphics-01.agpreset").is_err());
        write_document(&path, "agpreset", &bytes[..PRESET_LIMIT]).unwrap();
        assert!(write_document(&path, "agpreset", &bytes).is_err());
        assert_eq!(read_preset(&path).unwrap().len(), PRESET_LIMIT);
        assert!(read_document(&path).is_err());
        fs::write(&path, bytes).unwrap();
        assert!(read_preset(&path).is_err());
        let other = dir.path().join("其他.json");
        fs::write(&other, "{}").unwrap();
        assert!(read_preset(&other).is_err());
        assert!(write_document(&other, "agpreset", b"{}").is_err());
    }

    #[test]
    fn recognizes_only_web_export_names() {
        for (name, ext) in [
            ("AstralGraphics.astralgraphics", "astralgraphics"),
            ("AstralGraphics-01.svg", "svg"),
            ("AstralGraphics-02.png", "png"),
            ("AstralGraphics-03.json", "json"),
            ("AstralGraphics-04.zip", "zip"),
            ("AstralGraphics-22.apng", "apng"),
            ("AstralGraphics-05-hud-lines2.json", "json"),
        ] {
            assert_eq!(extension(name).unwrap(), ext);
        }
        for name in [
            "../AstralGraphics-01.png",
            r"C:\AstralGraphics.astralgraphics",
            r"AstralGraphics-01-a\b.json",
            "AstralGraphics-01-a/b.json",
            "AstralGraphics-01-a:b.json",
            "AstralGraphics-1.svg",
            "AstralGraphics-123.png",
            "AstralGraphics-图.json",
            "AstralGraphics-01-.json",
            "AstralGraphics-01-Waves.json",
            "AstralGraphics-01-waves.png",
            "AstralGraphics-01.astralgraphics",
            "AstralGraphics-01.png.exe",
            "AstralGraphics-01..png",
            "AstralGraphics-01.png\0",
        ] {
            assert!(extension(name).is_err(), "{name:?}");
        }
    }

    #[test]
    fn writes_binary_exports_and_replaces_existing_files() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("自选名称.PNG");
        write_document(&path, "png", b"original").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"original");
        write_document(&path, "png", &[0, 0xff]).unwrap();
        assert_eq!(fs::read(&path).unwrap(), [0, 0xff]);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[cfg(windows)]
    #[test]
    fn failed_replacement_preserves_original_and_cleans_up_temp_file() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = tempdir().unwrap();
        let path = dir.path().join("锁定.json");
        fs::write(&path, b"original").unwrap();
        let lock = File::options()
            .read(true)
            .share_mode(0)
            .open(&path)
            .unwrap();
        assert!(write_document(&path, "json", b"replacement").is_err());
        drop(lock);
        assert_eq!(fs::read(&path).unwrap(), b"original");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn never_changes_the_chosen_suffix_or_writes_unknown_formats() {
        let dir = tempdir().unwrap();
        for (name, ext) in [
            ("图版", "svg"),
            ("图版.png", "apng"),
            ("图版.svg.txt", "svg"),
            ("图版.exe", "exe"),
            ("图版.", ""),
        ] {
            let path = dir.path().join(name);
            assert!(write_document(&path, ext, b"data").is_err(), "{name}");
        }
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 0);
        let folder = dir.path().join("图版.svg");
        fs::create_dir(&folder).unwrap();
        assert!(write_document(&folder, "svg", b"data").is_err());
        assert!(folder.is_dir());
    }

    #[test]
    fn applies_write_limits_without_truncating_valid_documents() {
        let dir = tempdir().unwrap();
        for (ext, max) in [("json", 1024 * 1024), ("astralgraphics", 4 * 1024 * 1024)] {
            let path = dir.path().join(format!("文档.{ext}"));
            let data = vec![b' '; max + 1];
            write_document(&path, ext, &data[..max]).unwrap();
            assert!(write_document(&path, ext, &data).is_err());
            assert!(write_document(&path, ext, &[]).is_err());
            assert_eq!(read_document(&path).unwrap().len(), max);
        }
        let path = dir.path().join("序列.zip");
        assert!(write_document(&path, "zip", &vec![0; 192 * 1024 * 1024 + 1]).is_err());
        assert!(!path.exists());
    }
}
