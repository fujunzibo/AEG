use std::io::{self, BufRead, Write};

use aegis_shield::{check_calldata, decode_frontier, decode_note_record, empty_frontier, encode_frontier, keys_from_seed, scan, shield, transfer, unshield, UNIT_WEI, Address};

fn main() {
    let mut args = std::env::args().skip(1);
    let command = args.next().unwrap_or_default();
    let result = match command.as_str() {
        "genesis" => genesis(),
        "keys" => keys(&args.next().unwrap_or_default()),
        "shield" => shield_cmd(args),
        "transfer" => transfer_cmd(args),
        "unshield" => unshield_cmd(args),
        "scan" => scan_cmd(args),
        "serve" => serve(),
        _ => Err("用法: aegis-shield genesis | keys <种子> | shield <种子> <收款地址> <数量> <前沿> <备注> | transfer <种子> <票据> <收款地址> <前沿> | unshield <种子> <票据> <公开地址> <前沿> | scan <查看密钥> <前沿> <交易数据> | serve".into()),
    };
    if let Err(error) = result {
        eprintln!("{error}");
        std::process::exit(1);
    }
}

fn genesis() -> Result<(), String> {
    let frontier = empty_frontier();
    println!("{}", hex::encode(aegis_shield::anchor_of(&frontier).to_bytes()));
    println!("{}", hex::encode(encode_frontier(&frontier)));
    Ok(())
}

fn keys(seed_hex: &str) -> Result<(), String> {
    let seed = decode_hex(seed_hex)?;
    let keys = keys_from_seed(&seed)?;
    println!("{}", hex::encode(keys.address.to_raw_address_bytes()));
    println!("{}", hex::encode(keys.full_viewing.to_bytes()));
    println!("{}", hex::encode(keys.incoming.to_bytes()));
    Ok(())
}

fn shield_cmd(mut args: impl Iterator<Item = String>) -> Result<(), String> {
    let seed = decode_hex(&args.next().ok_or("缺少种子")?)?;
    let recipient = address_from(&args.next().ok_or("缺少收款地址")?)?;
    let amount: u64 = args.next().ok_or("缺少数量")?.parse().map_err(|_| "数量无效")?;
    let frontier = decode_frontier(&decode_hex(&args.next().ok_or("缺少前沿")?)?)?;
    let memo = args.next().unwrap_or_default();
    let (calldata, next) = shield(&seed, &recipient, amount, &memo, &frontier)?;
    println!("{}", hex::encode(calldata));
    println!("{}", hex::encode(encode_frontier(&next)));
    println!("{}", amount as u128 * UNIT_WEI);
    Ok(())
}

fn transfer_cmd(mut args: impl Iterator<Item = String>) -> Result<(), String> {
    let seed = decode_hex(&args.next().ok_or("缺少种子")?)?;
    let (note, path) = decode_note_record(&args.next().ok_or("缺少票据")?)?;
    let recipient = address_from(&args.next().ok_or("缺少收款地址")?)?;
    let frontier = decode_frontier(&decode_hex(&args.next().ok_or("缺少前沿")?)?)?;
    let (calldata, next) = transfer(&seed, &note, &path, &recipient, &frontier)?;
    println!("{}", hex::encode(calldata));
    println!("{}", hex::encode(encode_frontier(&next)));
    println!("0");
    Ok(())
}

fn unshield_cmd(mut args: impl Iterator<Item = String>) -> Result<(), String> {
    let seed = decode_hex(&args.next().ok_or("缺少种子")?)?;
    let (note, path) = decode_note_record(&args.next().ok_or("缺少票据")?)?;
    let payout = address20(&args.next().ok_or("缺少公开地址")?)?;
    let frontier = decode_frontier(&decode_hex(&args.next().ok_or("缺少前沿")?)?)?;
    let (calldata, next) = unshield(&seed, &note, &path, payout, &frontier)?;
    println!("{}", hex::encode(calldata));
    println!("{}", hex::encode(encode_frontier(&next)));
    println!("{}", note.value().inner() as u128 * UNIT_WEI);
    Ok(())
}

fn scan_cmd(mut args: impl Iterator<Item = String>) -> Result<(), String> {
    let incoming = decode_array::<64>(&args.next().ok_or("缺少查看密钥")?)?;
    let frontier = decode_frontier(&decode_hex(&args.next().ok_or("缺少前沿")?)?)?;
    let calldata = decode_hex(&args.next().ok_or("缺少交易数据")?)?;
    for note in scan(&incoming, &frontier, &calldata)? {
        println!("{}\t{}\t{}", note.value, note.memo, note.record);
    }
    Ok(())
}

fn serve() -> Result<(), String> {
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    for line in stdin.lock().lines() {
        let line = line.map_err(|error| error.to_string())?;
        let mut parts = line.split_whitespace();
        let response = match decode_hex(parts.next().unwrap_or("")) {
            Ok(payload) => {
                let value: u128 = parts.next().unwrap_or("0").parse().unwrap_or(0);
                match check_calldata(&payload, value) {
                    Ok(()) => "OK".to_string(),
                    Err(error) => format!("ERR {error}"),
                }
            }
            Err(error) => format!("ERR {error}"),
        };
        writeln!(stdout, "{response}").map_err(|error| error.to_string())?;
        stdout.flush().map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn address_from(text: &str) -> Result<Address, String> {
    let bytes = decode_array::<43>(text)?;
    Address::from_raw_address_bytes(&bytes).into_option().ok_or("屏蔽地址无效".into())
}

fn address20(text: &str) -> Result<[u8; 20], String> {
    let bytes = decode_hex(text)?;
    bytes.try_into().map_err(|_| "公开地址要是 20 字节".into())
}

fn decode_hex(text: &str) -> Result<Vec<u8>, String> {
    hex::decode(text.trim().trim_start_matches("0x")).map_err(|_| "不是十六进制".into())
}

fn decode_array<const N: usize>(text: &str) -> Result<[u8; N], String> {
    decode_hex(text)?.try_into().map_err(|_| "长度无效".into())
}
