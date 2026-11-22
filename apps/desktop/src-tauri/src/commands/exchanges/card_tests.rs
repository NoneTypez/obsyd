//! The rights a card shows come back from the words the key check stored (E02, E03).

use super::card::rights_of;
use super::manage::rights_text;
use super::*;

#[test]
fn stored_rights_read_back_as_the_check_reported_them() {
    for rights in [
        KeyPermissions {
            read: true,
            spot: Some(true),
            withdraw: Some(true),
        },
        KeyPermissions {
            read: true,
            spot: Some(false),
            withdraw: Some(false),
        },
        KeyPermissions {
            read: true,
            spot: None,
            withdraw: None,
        },
        KeyPermissions {
            read: false,
            spot: Some(true),
            withdraw: None,
        },
    ] {
        assert_eq!(rights_of(&rights_text(rights)), rights);
    }
    assert_eq!(
        rights_of(""),
        KeyPermissions {
            read: false,
            spot: Some(false),
            withdraw: Some(false)
        }
    );
}
