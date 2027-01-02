"""Supply deterministic native dialog responses in the disposable workflow host."""

from run import replace_once


def install(crate):
    def replace(name, start, end, response):
        path = crate / "src" / name
        source = path.read_text()
        begin = source.index(start)
        stop = source.index(end, begin) + len(end)
        path.write_text(replace_once(source, source[begin:stop], response))

    picker = "rfd::AsyncFileDialog::new()"
    replace("main.rs", picker, ".await", 'crate::pick("export.csv")')
    replace("library_picker.rs", picker, ".await", 'crate::pick("New")')
    replace("backup.rs", picker, ".await", 'crate::pick("archive")')
    replace("backup.rs", picker, ".await", "crate::pick(&action)")
    replace(
        "backup.rs",
        "rfd::AsyncMessageDialog::new()",
        ".await",
        '{ confirmation.ok_or("Missing confirmation")?; rfd::MessageDialogResult::Ok }',
    )
    with (crate / "src/main.rs").open("a") as src:
        src.write("""
fn pick(name: &str) -> Option<rfd::FileHandle> {
    use std::sync::atomic::{AtomicBool, Ordering};
    static SAVE: AtomicBool = AtomicBool::new(false);
    static RESTORE: AtomicBool = AtomicBool::new(false);
    static CREATE: AtomicBool = AtomicBool::new(false);
    let home = probe_home();
    let path = match name {
        "export.csv" if !SAVE.swap(true, Ordering::SeqCst) => return None,
        "archive" if !RESTORE.swap(true, Ordering::SeqCst) => return None,
        "New" if !CREATE.swap(true, Ordering::SeqCst) => home.join("Occupied"),
        "archive" => {
            let mut files = std::fs::read_dir(home.join("destination")).unwrap()
                .map(|entry| entry.unwrap().path())
                .filter(|p| p.extension().is_some_and(|ext| ext == "zip"));
            let path = files.next().expect("No backup");
            assert!(files.next().is_none());
            path
        }
        "destination" | "restore" | "New" | "export.csv" => home.join(name),
        _ => panic!("Unexpected picker: {name}"),
    };
    Some(path.into())
}
""")
