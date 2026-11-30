//! A request checked against the registry: which set, which rows, which columns (in the order of the set).

use std::collections::BTreeSet;

use crate::db::{ExportSet, Gate, set_def};

use super::types::{ExportError, ExportPeriod, ExportRequest, SetChoice};

#[derive(Debug, Clone)]
pub struct Plan {
    pub set: ExportSet,
    /// `None` is every row.
    pub ids: Option<Vec<String>>,
    /// Positions in the columns of the set, ascending.
    pub columns: Vec<usize>,
    /// `None` is all time (or a set without a time).
    pub period: Option<ExportPeriod>,
}

impl Plan {
    pub fn keys(&self) -> Vec<&'static str> {
        let def = set_def(self.set);
        self.columns.iter().map(|&i| def.columns[i].key).collect()
    }

    /// The chosen columns that need the password and the word.
    pub fn gated_keys(&self) -> Vec<&'static str> {
        let def = set_def(self.set);
        self.columns
            .iter()
            .map(|&i| &def.columns[i])
            .filter(|column| matches!(column.gate, Gate::Secret(_)))
            .map(|column| column.key)
            .collect()
    }
}

fn plan_of(choice: &SetChoice) -> Result<Plan, ExportError> {
    let def = set_def(choice.set);
    let columns = match &choice.columns {
        None => (0..def.columns.len()).collect(),
        Some(keys) if keys.is_empty() => return Err(ExportError::NothingChosen),
        Some(keys) => {
            let positions: Result<BTreeSet<usize>, ExportError> = keys
                .iter()
                .map(|key| {
                    def.columns
                        .iter()
                        .position(|column| column.key == key)
                        .ok_or(ExportError::UnknownColumn)
                })
                .collect();
            positions?.into_iter().collect()
        }
    };
    Ok(Plan {
        set: choice.set,
        ids: choice.rows.clone(),
        columns,
        period: choice.period,
    })
}

/// One plan per chosen set; no set, no column, an unknown column or a set chosen twice is refused.
pub fn plans(request: &ExportRequest) -> Result<Vec<Plan>, ExportError> {
    if request.sets.is_empty() {
        return Err(ExportError::NothingChosen);
    }
    let mut seen = BTreeSet::new();
    request
        .sets
        .iter()
        .map(|choice| {
            if seen.insert(choice.set) {
                plan_of(choice)
            } else {
                Err(ExportError::UnknownColumn)
            }
        })
        .collect()
}
