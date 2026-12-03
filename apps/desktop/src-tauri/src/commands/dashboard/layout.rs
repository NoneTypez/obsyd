//! The rules a dashboard layout must keep (B02, ADR 0104): every widget known and on the board once, its size
//! inside the bounds of its size presets, inside the 12 columns and the rows of the grid, no two widgets on one
//! cell. The widgets come from the window's own list (`modules/dashboard/layout/widgets.json`), built in here, so
//! the window and the core judge a layout by one file.

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use serde::{Deserialize, Serialize};
use specta::Type;

use super::LayoutItem;

const WIDGETS: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../src/modules/dashboard/layout/widgets.json"
));

/// Why a layout was refused.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum LayoutRefusal {
    /// A widget the dashboard does not have.
    UnknownWidget,
    /// A widget twice.
    Duplicate,
    /// A width or height outside the widget's bounds.
    Size,
    /// Past the 12 columns or the rows of the grid.
    OutOfGrid,
    /// Two widgets on one cell.
    Overlap,
}

#[derive(Deserialize)]
struct WidgetData {
    id: String,
    sizes: Vec<(String, u32, u32)>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GridData {
    cols: u32,
    max_rows: u32,
    widgets: Vec<WidgetData>,
}

struct Bounds {
    min: (u32, u32),
    max: (u32, u32),
}

struct Grid {
    cols: u32,
    max_rows: u32,
    widgets: HashMap<String, Bounds>,
}

fn bounds(sizes: &[(String, u32, u32)]) -> Bounds {
    let ws = sizes.iter().map(|s| s.1);
    let hs = sizes.iter().map(|s| s.2);
    Bounds {
        min: (ws.clone().min().unwrap_or(1), hs.clone().min().unwrap_or(1)),
        max: (ws.max().unwrap_or(1), hs.max().unwrap_or(1)),
    }
}

fn grid() -> &'static Grid {
    static GRID: OnceLock<Grid> = OnceLock::new();
    GRID.get_or_init(|| {
        let data: GridData =
            serde_json::from_str(WIDGETS).expect("widgets.json is the window's own list");
        Grid {
            cols: data.cols,
            max_rows: data.max_rows,
            widgets: data
                .widgets
                .into_iter()
                .map(|w| (w.id, bounds(&w.sizes)))
                .collect(),
        }
    })
}

fn overlaps(a: &LayoutItem, b: &LayoutItem) -> bool {
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

fn check_item(grid: &Grid, item: &LayoutItem) -> Result<(), LayoutRefusal> {
    let bounds = grid
        .widgets
        .get(&item.id)
        .ok_or(LayoutRefusal::UnknownWidget)?;
    let width_ok = (bounds.min.0..=bounds.max.0).contains(&item.w);
    let height_ok = (bounds.min.1..=bounds.max.1).contains(&item.h);
    if !width_ok || !height_ok {
        return Err(LayoutRefusal::Size);
    }
    if item.x + item.w > grid.cols || item.y + item.h > grid.max_rows {
        return Err(LayoutRefusal::OutOfGrid);
    }
    Ok(())
}

/// Judges a whole layout; the first broken rule is the answer.
pub fn check_layout(items: &[LayoutItem]) -> Result<(), LayoutRefusal> {
    let grid = grid();
    let mut seen = HashSet::new();
    for item in items {
        check_item(grid, item)?;
        if !seen.insert(item.id.as_str()) {
            return Err(LayoutRefusal::Duplicate);
        }
    }
    for (i, a) in items.iter().enumerate() {
        if items[i + 1..].iter().any(|b| overlaps(a, b)) {
            return Err(LayoutRefusal::Overlap);
        }
    }
    Ok(())
}
