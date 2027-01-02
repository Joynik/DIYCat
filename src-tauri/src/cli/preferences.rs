use super::*;

#[derive(Subcommand)]
pub(super) enum Preferences {
    /// Read interface and backup preferences.
    Get,
    /// Patch interface or backup.policy and backup.folder. Preview first. Repeat with --confirm TOKEN.
    Update {
        #[arg(long)]
        file: Option<PathBuf>,
        #[arg(long)]
        confirm: Option<String>,
    },
}
fn view(s: &Settings) -> Value {
    json!({"interface":s.interface,
        "backup":{"folder":s.backup.folder,"policy":s.backup.policy(s.library.as_ref())}})
}
fn patch(s: &mut Settings, input: &Value) -> Result<()> {
    for (section, data) in input.as_object().ok_or("Expected settings JSON")? {
        match section.as_str() {
            "interface" => s.patch_interface(data)?,
            "backup" => {
                for (key, v) in data.as_object().ok_or("Expected backup settings")? {
                    match key.as_str() {
                        "policy" => {
                            let mut policy = json!(s.backup.policy(s.library.as_ref()));
                            settings::merge(&mut policy, v)?;
                            s.backup
                                .set_policy(s.library.as_ref(), serde_json::from_value(policy)?);
                        }
                        "folder" => {
                            let path: Option<PathBuf> = serde_json::from_value(v.clone())?;
                            s.set_backup_folder(path)?;
                        }
                        _ => return Err("Unknown backup setting".into()),
                    }
                }
            }
            _ => return Err("Only interface and backup settings can be edited".into()),
        }
    }
    Ok(())
}

pub(super) fn run(file: &Path, cmd: Preferences) -> Result<Value> {
    let Preferences::Update {
        file: source,
        confirm,
    } = cmd
    else {
        return Ok(view(&Settings::read(file)?));
    };
    let body = input(source)?;
    let _guard = backup::lock(file)?;
    Settings::modify(file, None, confirm.is_some(), |s| {
        let state = |s: &Settings| {
            json!([
                s.interface,
                s.backup.folder,
                s.backup.policy(s.library.as_ref())
            ])
        };
        let before = view(s);
        let initial = state(s);
        patch(s, &body)?;
        let proposed = state(s);
        if initial == proposed {
            return Err("No preference changes".into());
        }
        let token = review_token(
            ("settings", file, &s.library, &initial, &proposed, &body),
            confirm.as_deref(),
        )?;
        Ok(
            json!({"operation":"settings","dryRun":confirm.is_none(),"token":token,
            "before":before,"after":view(s)}),
        )
    })
}
