use aegis_shield::{
    decode_frontier, decode_note_record, encode_frontier, keys_from_seed, scan, scan_transactions, shield,
    transfer, transfer_amount, unshield, unshield_amount, Address, MerklePath, Note, UNIT_WEI,
};
use wasm_bindgen::prelude::*;

fn decode_hex(text: &str) -> Result<Vec<u8>, String> {
    hex::decode(text.trim().trim_start_matches("0x")).map_err(|_| "不是十六进制".to_string())
}

fn decode_array<const N: usize>(text: &str) -> Result<[u8; N], String> {
    decode_hex(text)?.try_into().map_err(|_| "长度无效".to_string())
}

fn shield_address(text: &str) -> Result<Address, String> {
    let bytes = decode_array::<43>(text)?;
    Address::from_raw_address_bytes(&bytes)
        .into_option()
        .ok_or_else(|| "屏蔽地址无效".to_string())
}

fn payout_address(text: &str) -> Result<[u8; 20], String> {
    decode_array::<20>(text)
}

fn note_records(text: &str) -> Result<Vec<(Note, MerklePath)>, String> {
    let mut notes = Vec::new();
    for record in text.split(',').map(str::trim).filter(|item| !item.is_empty()) {
        notes.push(decode_note_record(record)?);
    }
    if notes.is_empty() {
        return Err("没有可花费的隐私余额".into());
    }
    Ok(notes)
}

fn notes_json(notes: &[aegis_shield::FoundNote]) -> String {
    let mut out = String::from("[");
    for (index, note) in notes.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        let memo = note.memo.replace('\\', "\\\\").replace('"', "\\\"");
        out.push_str(&format!(
            "{{\"value\":\"{}\",\"memo\":\"{}\",\"record\":\"{}\"}}",
            note.value, memo, note.record
        ));
    }
    out.push(']');
    out
}

fn proof_json(calldata: Vec<u8>, next: &aegis_shield::OrchardFrontier, value_wei: u128) -> String {
    format!(
        "{{\"calldata\":\"{}\",\"frontier\":\"{}\",\"valueWei\":\"{}\"}}",
        hex::encode(calldata),
        hex::encode(encode_frontier(next)),
        value_wei
    )
}

#[wasm_bindgen]
pub fn shield_keys(seed_hex: &str) -> Result<String, String> {
    let keys = keys_from_seed(&decode_hex(seed_hex)?)?;
    Ok(format!(
        "{{\"spend\":\"{}\",\"view\":\"{}\",\"incoming\":\"{}\",\"address\":\"{}\"}}",
        hex::encode(keys.spending.to_bytes()),
        hex::encode(keys.full_viewing.to_bytes()),
        hex::encode(keys.incoming.to_bytes()),
        hex::encode(keys.address.to_raw_address_bytes())
    ))
}

#[wasm_bindgen]
pub fn shield_prove(seed_hex: &str, recipient_hex: &str, amount: u64, memo: &str, frontier_hex: &str) -> Result<String, String> {
    let seed = decode_hex(seed_hex)?;
    let recipient = shield_address(recipient_hex)?;
    let frontier = decode_frontier(&decode_hex(frontier_hex)?)?;
    let (calldata, next) = shield(&seed, &recipient, amount, memo, &frontier)?;
    Ok(proof_json(calldata, &next, amount as u128 * UNIT_WEI))
}

#[wasm_bindgen]
pub fn transfer_prove(seed_hex: &str, note_hex: &str, recipient_hex: &str, frontier_hex: &str) -> Result<String, String> {
    let seed = decode_hex(seed_hex)?;
    let (note, path) = decode_note_record(note_hex)?;
    let recipient = shield_address(recipient_hex)?;
    let frontier = decode_frontier(&decode_hex(frontier_hex)?)?;
    let (calldata, next) = transfer(&seed, &note, &path, &recipient, &frontier)?;
    Ok(proof_json(calldata, &next, 0))
}

#[wasm_bindgen]
pub fn unshield_prove(seed_hex: &str, note_hex: &str, payout_hex: &str, frontier_hex: &str) -> Result<String, String> {
    let seed = decode_hex(seed_hex)?;
    let (note, path) = decode_note_record(note_hex)?;
    let payout = payout_address(payout_hex)?;
    let frontier = decode_frontier(&decode_hex(frontier_hex)?)?;
    let value_wei = note.value().inner() as u128 * UNIT_WEI;
    let (calldata, next) = unshield(&seed, &note, &path, payout, &frontier)?;
    Ok(proof_json(calldata, &next, value_wei))
}

#[wasm_bindgen]
pub fn transfer_amount_prove(
    seed_hex: &str,
    notes_hex: &str,
    recipient_hex: &str,
    amount: u64,
    memo: &str,
    frontier_hex: &str,
) -> Result<String, String> {
    let seed = decode_hex(seed_hex)?;
    let notes = note_records(notes_hex)?;
    let recipient = shield_address(recipient_hex)?;
    let frontier = decode_frontier(&decode_hex(frontier_hex)?)?;
    let (calldata, next) = transfer_amount(&seed, &notes, &recipient, amount, memo, &frontier)?;
    Ok(proof_json(calldata, &next, 0))
}

#[wasm_bindgen]
pub fn unshield_amount_prove(
    seed_hex: &str,
    notes_hex: &str,
    payout_hex: &str,
    amount: u64,
    frontier_hex: &str,
) -> Result<String, String> {
    let seed = decode_hex(seed_hex)?;
    let notes = note_records(notes_hex)?;
    let payout = payout_address(payout_hex)?;
    let frontier = decode_frontier(&decode_hex(frontier_hex)?)?;
    let (calldata, next) = unshield_amount(&seed, &notes, amount, payout, &frontier)?;
    Ok(proof_json(calldata, &next, amount as u128 * UNIT_WEI))
}

#[wasm_bindgen]
pub fn scan_chain(incoming_hex: &str, frontier_hex: &str, calldatas: &str) -> Result<String, String> {
    let incoming = decode_array::<64>(incoming_hex)?;
    let frontier = decode_frontier(&decode_hex(frontier_hex)?)?;
    let mut transactions = Vec::new();
    for item in calldatas.split(',').map(str::trim).filter(|item| !item.is_empty()) {
        transactions.push(decode_hex(item)?);
    }
    let (notes, next) = scan_transactions(&incoming, &frontier, &transactions)?;
    Ok(format!(
        "{{\"frontier\":\"{}\",\"notes\":{}}}",
        hex::encode(encode_frontier(&next)),
        notes_json(&notes)
    ))
}

#[wasm_bindgen]
pub fn note_nullifier(seed_hex: &str, note_hex: &str) -> Result<String, String> {
    let keys = keys_from_seed(&decode_hex(seed_hex)?)?;
    let (note, _) = decode_note_record(note_hex)?;
    Ok(hex::encode(note.nullifier(&keys.full_viewing).to_bytes()))
}

#[wasm_bindgen]
pub fn scan_notes(incoming_hex: &str, frontier_hex: &str, calldata_hex: &str) -> Result<String, String> {
    let incoming = decode_array::<64>(incoming_hex)?;
    let frontier = decode_frontier(&decode_hex(frontier_hex)?)?;
    let calldata = decode_hex(calldata_hex)?;
    let notes = scan(&incoming, &frontier, &calldata)?;
    Ok(notes_json(&notes))
}
