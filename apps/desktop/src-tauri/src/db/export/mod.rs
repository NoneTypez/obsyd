//! The export registry: data sets, their columns and the queries that read them (O01, ADR 0033).

#[cfg(test)]
mod coverage;
mod decimal;
#[cfg(test)]
mod exclusions;
mod reader;
mod registry;
mod sets_exchanges;
mod sets_other;
mod sets_people;
mod sets_projects;

pub use reader::{ExportRow, Exports, RawCell};
pub use registry::{ALL_SETS, ColumnDef, ExportSet, Format, Gate, Reading, SetDef, set_def};

#[cfg(test)]
mod coverage_tests;
#[cfg(test)]
mod decimal_tests;
#[cfg(test)]
pub(crate) mod fixture;
#[cfg(test)]
pub(crate) mod journal_fixture;
#[cfg(test)]
mod registry_tests;
#[cfg(test)]
mod test_render;
#[cfg(test)]
mod tests_people;
#[cfg(test)]
mod tests_rows;
#[cfg(test)]
mod tests_sets;
