// Compiled only into the temporary macOS measurement host.
static THUMBS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);

fn probe_home() -> PathBuf {
    PathBuf::from(std::env::var_os("WK_HOME").expect("Missing test directory"))
}

fn seed() -> Result<()> {
    use diycat_core::exchange::Scope;
    use std::fmt::Write;
    let home = probe_home();
    let file = settings_path(&home);
    for name in ["Second", "Catalog"] {
        let root = home.join(name);
        std::fs::create_dir(&root)?;
        connect(&file, &root, true)?;
    }
    let mut lib = Library::open(&home.join("Catalog"))?;
    lib.save_entry(serde_json::from_value(json!({
        "id":-1,"revision":0,"name":"Lab","kind":"category","slug":"lab"
    }))?)?;
    for range in [0..5000, 5000..9975] {
        let mut csv = String::from("name,slug,category_slug,article\n");
        for n in range {
            writeln!(csv, "Chip {n:05},chip-{n},lab,A{n}")?;
        }
        let plan = lib.import_csv(Scope::Products, &csv, None)?;
        lib.import_csv(Scope::Products, &csv, Some(&plan.token))?;
    }
    for n in 9975..10000 {
        let photo = std::fs::read_to_string(home.join(format!("p{}", n % 25)))?;
        lib.save_card(Part {
            id: -1,
            active: true,
            name: format!("Chip {n:05}"),
            article: format!("A{n}"),
            slug: format!("chip-{n}"),
            category: "Lab".into(),
            photos: vec![photo],
            ..Default::default()
        })?;
    }
    let mut project = None;
    for n in 1..=2 {
        let saved = lib.save_entry(serde_json::from_value(json!({
            "id":-1,"revision":0,"kind":"project","name":format!("Workspace {n}"),
            "lines":[{"component":10000-n,"quantity":n}]
        }))?)?;
        project = Some(saved.id);
    }
    if std::env::var_os("WK_WORKFLOWS").is_some() {
        for row in [
            json!({"id":-1,"revision":0,"name":"Initial","kind":"purchase","date":"2026-01-01",
                "status":"received","number":"ST-1","lines":[{"component":9999,"quantity":6,"currency":"UAH","rate":10000,"amount":500}]}),
            json!({"id":-1,"revision":0,"kind":"expense","date":"2026-01-02","name":"Assembly",
                "project":project,"lines":[{"component":9999,"quantity":2}]}),
            json!({"id":-1,"revision":0,"name":"Delivery","kind":"purchase","date":"2026-01-03",
                "status":"ordered","number":"ST-2","lines":[
                {"component":9999,"quantity":2,"currency":"UAH","rate":10000,"amount":125},
                {"component":9999,"quantity":3,"currency":"UAH","rate":10000,"amount":250}]}),
        ] {
            lib.save_entry(serde_json::from_value(row)?)?;
        }
    }
    assert_eq!(lib.cards()?.len(), 10000);
    Ok(())
}

fn require_hidden(window: &tauri::WebviewWindow) {
    assert_eq!(window.is_visible().ok(), Some(false));
}

#[tauri::command]
async fn pulse(window: tauri::WebviewWindow, data: Value, pause: u64) {
    require_hidden(&window);
    if !data.is_null() {
        let thumbs = THUMBS.load(std::sync::atomic::Ordering::Relaxed);
        println!("TRACE {}", json!({"data":data, "thumbs":thumbs}));
    }
    if pause > 0 {
        tauri::async_runtime::spawn_blocking(move || {
            std::thread::sleep(std::time::Duration::from_millis(pause))
        })
        .await
        .unwrap();
    }
}

#[tauri::command]
fn show_ready_window(window: tauri::WebviewWindow) {
    require_hidden(&window);
    static START: std::sync::Once = std::sync::Once::new();
    START.call_once(move || {
        let script = std::fs::read_to_string(probe_home().join("run.js")).unwrap();
        window.eval(script).unwrap();
    });
}
