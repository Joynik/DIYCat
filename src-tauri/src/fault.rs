//! Translate internal failures to a stable UI code. CLI diagnostics stay independent.
use std::{error::Error, io};

pub fn message(err: &(dyn Error + 'static)) -> String {
    if let Some(io) = err.downcast_ref::<io::Error>() {
        return match io.kind() {
            io::ErrorKind::NotFound => "noFile",
            io::ErrorKind::AlreadyExists => "exists",
            io::ErrorKind::StorageFull => "space",
            io::ErrorKind::PermissionDenied => "access",
            _ => "unknown",
        }
        .into();
    }
    if err.is::<toml::de::Error>() {
        return "settings".into();
    }
    if let Some(e) = err.downcast_ref::<tempfile::PersistError>() {
        return message(&e.error);
    }
    let text = err.to_string();
    if let Some((row, reason)) = text.strip_prefix("CSV ").and_then(|s| s.split_once(": "))
        && let Ok(n) = row.parse::<u64>()
    {
        return format!("CSV {n}: {}", describe(reason));
    }
    describe(&text)
}

fn describe(text: &str) -> String {
    for (prefix, code) in [
        ("Missing value: ", "value"),
        ("Unknown specification: ", "rules"),
        ("Unknown category column: ", "csvHeader"),
        ("Unknown component column: ", "csvHeader"),
        ("Missing spec:", "csvHeader"),
        ("Conflicting inherited field in ", "rules"),
    ] {
        if let Some(field) = text.strip_prefix(prefix) {
            return format!("{code}|{field}");
        }
    }
    if let Some((field, part)) = text.split_once(": incompatible with existing component ") {
        return format!("conflict|{field} · {part}");
    }
    if let Some(part) = text
        .strip_prefix("Clear saved number signs on ")
        .and_then(|s| s.strip_suffix(" before removing the field"))
    {
        return format!("clearSigns|{part}");
    }
    if let Some((part, field)) = text.split_once(" already contains ") {
        return format!("conflict|{part} · {field}");
    }
    if text.starts_with("CSV error:") || text.starts_with("CSV parse error:") {
        return "csvFormat".into();
    }
    if let Some((field, cause)) = text.rsplit_once(": ") {
        let key = code(cause);
        if key != "unknown" {
            return format!("{key}|{field}");
        }
    }
    code(text).into()
}
fn code(text: &str) -> &'static str {
    match text {
        "Remote catalog changed" => "remoteChanged",
        "Service unavailable" => "provider",
        "Missing folder" | "Missing config directory" | "No configuration folder" => "noFile",
        "Invalid path" => "access",
        "Choose an empty folder" => "emptyFolder",
        "Invalid library folder"
        | "Expected a catalog file"
        | "Invalid library ID"
        | "Missing library root" => "invalidLibrary",
        "The configured folder contains a different library" => "differentLibrary",
        "Unsupported library format" | "Invalid schema" => "libraryVersion",
        "Library unavailable" | "Library changed" | "Library changed. Reopen the catalog." => {
            "libraryMissing"
        }
        "Library busy. Retry shortly." | "Settings lock unavailable" | "database is locked" => {
            "busy"
        }
        "Notes changed. Refresh the library and try again."
        | "Record changed. Reopen the library."
        | "Reference list changed. Reopen the library."
        | "This component has changed. Reload the library before saving."
        | "Record or stock changed. Refresh the library and review again."
        | "Stock is read-only or has changed" => "stale",
        "Invalid language or accent in settings.toml" => "settings",
        "Choose a folder outside the active library"
        | "Select a backup folder outside the library"
        | "Choose a backup folder first" => "backupLocation",
        "Choose a folder without a DIYCat Library subfolder" | "Choose another folder" => {
            "destination"
        }
        "Invalid retention or hour" | "Missing policy" => "backupPolicy",
        "Backup checksum mismatch"
        | "Backup identity mismatch"
        | "Invalid archive index"
        | "Invalid archive name"
        | "Invalid backup manifest"
        | "Invalid backup path"
        | "Unsupported backup format"
        | "Invalid attachment"
        | "Unsupported attachment"
        | "Unsupported filename" => "archive",
        "Inconsistent library documents"
        | "Inconsistent stock movement"
        | "Missing stock movement"
        | "Damaged database"
        | "database disk image is malformed" => "damaged",
        "Choose a PNG, JPEG or WebP up to 36 MiB"
        | "Image too large"
        | "Invalid image file"
        | "Missing photo data" => "image",
        "Image checksum mismatch"
        | "Image list changed or damaged. Check images again."
        | "Invalid image directory"
        | "Invalid image path" => "photos",
        "Insufficient stock" | "Removing this receipt would make stock negative." => "stock",
        "Remove component references from projects, purchases and expenses first." => {
            "componentLinks"
        }
        "An expense still refers to this project." => "projectLinks",
        "Move subcategories and components first." => "moveFirst",
        "Category tree changed. Review the current tree and try again."
        | "Parent category not found"
        | "Unexpected parent category" => "tree",
        "Unknown category. Refresh the library." | "Unknown category. Assign a category first." => {
            "tree"
        }
        "Category cycle" => "cycle",
        "Category already exists" | "Another category already uses this name." => "categoryName",
        "Name required" | "Missing name" => "name",
        "Check the component name and category" | "Missing category" => "part",
        "Invalid date" => "date",
        "Invalid web link" => "link",
        "Price overflow" | "Invalid quantity or price" => "quantity",
        "Invalid currency or rate" | "Unsupported currency" => "currency",
        "Choose a project" => "project",
        "Add a component"
        | "Duplicate component"
        | "Unknown component"
        | "Unexpected positions" => "line",
        "Invalid crop" => "crop",
        "Invalid document" => "document",
        "Choose a new document outside the library" => "documentDestination",
        "Unknown version" => "stale",
        "Invalid organizer layout" => "organizer",
        "Conflicting reference rename" => "renameConflict",
        "Add a status" | "Invalid status settings" | "Invalid purchase status" => "status",
        "Received is a reserved status" => "reserved",
        "Select a default from the current list" => "default",
        "Use unique field names up to 120 characters" | "Use unique names up to 120 characters" => {
            "names"
        }
        "Expected a finite number" | "Invalid number format" | "invalid float literal" => "number",
        "Minimum exceeds maximum" | "Number outside limits" | "Only numbers accept limits" => {
            "bounds"
        }
        "Invalid dimensions" => "dimensions",
        "Both dimensions are required" | "Both range limits are required" => "both",
        "Reversed range" => "order",
        "Value required" => "value",
        "Unknown unit" | "Unexpected unit" | "Unit without a field" => "units",
        "Invalid number sign" => "sign",
        "Unknown option"
        | "Check selected options"
        | "Check the available choices"
        | "Expected distinct, nonempty options and units" => "choices",
        "Expected true or false" | "Invalid is_active" => "bool",
        "Invalid fields"
        | "Unknown field definition"
        | "Invalid field rename"
        | "Unknown category field" => "rules",
        "Duplicate or invalid slug"
        | "Invalid slug"
        | "Slug already in use"
        | "Reserved local identifier" => "slug",
        "Duplicate name. Check slug." => "duplicate",
        "Save the category before renaming a field" => "rename",
        "Expected 1 to 5000 records"
        | "Maximum 5000 records"
        | "CSV exceeds 8 MiB"
        | "Export exceeds 8 MiB or 5000 records"
        | "Too many CSV cells"
        | "CSV header too large" => "csvSize",
        "Unclosed quoted CSV field" | "Invalid CSV quoting or character" => "csvFormat",
        "Empty or duplicate header" | "Missing name or category_slug header" => "csvHeader",
        "Choose a .csv filename" => "csvName",
        "Select a CSV with one component" | "Slug does not match selected component" => "csvCard",
        "Change category fields in the editor first"
        | "Change field rules in the editor first"
        | "Change the category in the editor first"
        | "Rename categories in the editor first" => "csvCategory",
        "Unknown parent. Put parents first." => "csvParent",
        "Unknown category slug"
        | "Unknown local category identifier"
        | "Unknown local component identifier" => "csvId",
        "Preview expired. Review again." => "preview",
        "Nothing to export" => "nothing",
        _ => "unknown",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn errors_keep_row_and_field_but_not_system_details() {
        assert_eq!(describe("Voltage: Unknown unit"), "units|Voltage");
        let e: Box<dyn Error> = "CSV 14: Voltage: Unknown unit".into();
        assert_eq!(message(e.as_ref()), "CSV 14: units|Voltage");
        assert_eq!(
            message(&io::Error::new(
                io::ErrorKind::PermissionDenied,
                "/private/example"
            )),
            "access"
        );
        assert_eq!(describe("unexpected private input"), "unknown");
    }
}
