use tauri::State;

use crate::Failure;
use crate::media_notes::MediaNotes;
use crate::protocol::McpAccess;

#[tauri::command]
#[specta::specta]
#[expect(
    clippy::needless_pass_by_value,
    reason = "Tauri hands managed state to commands by value"
)]
pub fn mcp_access(notes: State<'_, MediaNotes>) -> Result<McpAccess, Failure> {
    Ok(notes.mcp.clone())
}
