use std::sync::OnceLock;

use incrementalmerkletree::frontier::{CommitmentTree, Frontier};
use incrementalmerkletree::witness::IncrementalWitness;
use incrementalmerkletree::{Hashable, Position};
use orchard::builder::{BundleType, Builder};
use orchard::bundle::{Authorized, Bundle, BundleVersion};
use orchard::circuit::{ProvingKey, VerifyingKey};
use orchard::keys::{FullViewingKey, IncomingViewingKey, Scope, SpendAuthorizingKey, SpendingKey};
use orchard::note::{ExtractedNoteCommitment, Nullifier, RandomSeed, Rho};
use orchard::note_encryption::ENC_CIPHERTEXT_SIZE;
use orchard::tree::{Anchor, MerkleHashOrchard};
pub use orchard::tree::MerklePath;
use orchard::value::{NoteValue, ValueCommitment};
use orchard::{Action, NoteVersion, Proof, NOTE_COMMITMENT_TREE_DEPTH};
pub use orchard::Note;
use orchard::primitives::redpallas::{self, Binding, SpendAuth};
use blake2b_simd::Params;

pub use orchard::Address;

pub const COIN_TYPE: u32 = 2_000_251;
pub const UNIT_WEI: u128 = 1_000_000_000;
pub const SELECTOR: [u8; 4] = [0xe7, 0x50, 0x87, 0x2d];
const DEPTH: u8 = 32;

pub type OrchardFrontier = Frontier<MerkleHashOrchard, DEPTH>;

pub struct ShieldKeys {
    pub spending: SpendingKey,
    pub full_viewing: FullViewingKey,
    pub incoming: IncomingViewingKey,
    pub address: Address,
}

pub struct FoundNote {
    pub value: u64,
    pub memo: String,
    pub record: String,
}

pub fn keys_from_seed(seed: &[u8]) -> Result<ShieldKeys, String> {
    let account = zip32::AccountId::try_from(0).map_err(|_| "账户编号无效".to_string())?;
    let spending = SpendingKey::from_zip32_seed(seed, COIN_TYPE, account).map_err(|_| "种子不能导出屏蔽花费密钥".to_string())?;
    let full_viewing = FullViewingKey::from(&spending);
    let incoming = full_viewing.to_ivk(Scope::External);
    let address = full_viewing.address_at(0u32, Scope::External);
    Ok(ShieldKeys { spending, full_viewing, incoming, address })
}

pub fn empty_frontier() -> OrchardFrontier {
    OrchardFrontier::empty()
}

pub fn anchor_of(frontier: &OrchardFrontier) -> Anchor {
    let bytes = frontier.root().to_bytes();
    Anchor::from_bytes(bytes).into_option().expect("空树或已追加的根是合法锚点")
}

pub fn encode_frontier(frontier: &OrchardFrontier) -> Vec<u8> {
    let Some(parts) = frontier.clone().take() else {
        return vec![0];
    };
    let (position, leaf, ommers) = parts.into_parts();
    let mut out = Vec::with_capacity(1 + 8 + 32 + 4 + ommers.len() * 32);
    out.push(1);
    out.extend_from_slice(&u64::from(position).to_le_bytes());
    out.extend_from_slice(&leaf.to_bytes());
    out.extend_from_slice(&(ommers.len() as u32).to_le_bytes());
    for ommer in ommers {
        out.extend_from_slice(&ommer.to_bytes());
    }
    out
}

pub fn decode_frontier(bytes: &[u8]) -> Result<OrchardFrontier, String> {
    if bytes == [0] {
        return Ok(OrchardFrontier::empty());
    }
    if bytes.first() != Some(&1) || bytes.len() < 1 + 8 + 32 + 4 {
        return Err("前沿数据无效".into());
    }
    let position = Position::from(u64::from_le_bytes(bytes[1..9].try_into().unwrap()));
    let leaf = hash_from(&bytes[9..41])?;
    let count = u32::from_le_bytes(bytes[41..45].try_into().unwrap()) as usize;
    if bytes.len() != 45 + count * 32 {
        return Err("前沿长度无效".into());
    }
    let mut ommers = Vec::with_capacity(count);
    for chunk in bytes[45..].chunks(32) {
        ommers.push(hash_from(chunk)?);
    }
    OrchardFrontier::from_parts(position, leaf, ommers).map_err(|_| "前沿无法还原".to_string())
}

pub fn shield(seed: &[u8], recipient: &Address, amount: u64, memo: &str, previous: &OrchardFrontier) -> Result<(Vec<u8>, OrchardFrontier), String> {
    if amount == 0 {
        return Err("屏蔽数量要大于 0".into());
    }
    let keys = keys_from_seed(seed)?;
    let mut memo_bytes = [0u8; 512];
    let raw = memo.as_bytes();
    if raw.len() > 512 {
        return Err("备注最长 512 字节".into());
    }
    memo_bytes[..raw.len()].copy_from_slice(raw);
    let version = BundleVersion::orchard_v2();
    let mut builder = Builder::new(
        BundleType::Transactional { bundle_required: true, pad_to_minimum: None },
        version,
        version.default_flags(),
        anchor_of(previous),
    ).map_err(|error| format!("不能建立屏蔽交易: {error:?}"))?;
    builder.add_output(
        Some(keys.full_viewing.to_ovk(Scope::External)),
        *recipient,
        NoteValue::from_raw(amount),
        memo_bytes,
    ).map_err(|error| format!("不能添加屏蔽输出: {error:?}"))?;
    let (unauthorized, _) = builder.build::<i64>(rand::rng()).map_err(|error| format!("不能组装屏蔽交易: {error:?}"))?.ok_or("没有生成屏蔽交易")?;
    let proving = proving_key();
    let proven = unauthorized.create_proof(proving, rand::rng()).map_err(|error| format!("不能生成证明: {error:?}"))?;
    let (next, calldata) = finish(proven, previous, [0u8; 20], &[])?;
    Ok((calldata, next))
}

pub const MAX_SPENDS: usize = 8;

fn memo_bytes(memo: &str) -> Result<[u8; 512], String> {
    let raw = memo.as_bytes();
    if raw.len() > 512 {
        return Err("备注最长 512 字节".into());
    }
    let mut out = [0u8; 512];
    out[..raw.len()].copy_from_slice(raw);
    Ok(out)
}

fn spend_total(keys: &ShieldKeys, spends: &[(Note, MerklePath)]) -> Result<u64, String> {
    if spends.is_empty() {
        return Err("没有可花费的隐私余额".into());
    }
    if spends.len() > MAX_SPENDS {
        return Err("一次最多花费 8 张票据，请先把较小的金额转给自己合并".into());
    }
    let mut total = 0u64;
    for (note, _) in spends {
        if note.recipient() != keys.address {
            return Err("这张票据不属于当前隐私账户".into());
        }
        total = total.checked_add(note.value().inner()).ok_or("数量超出范围")?;
    }
    Ok(total)
}

fn prove_spend(
    keys: &ShieldKeys,
    spends: &[(Note, MerklePath)],
    outputs: &[(&Address, u64, [u8; 512])],
    payout: [u8; 20],
    previous: &OrchardFrontier,
    build_error: &str,
) -> Result<(Vec<u8>, OrchardFrontier), String> {
    let version = BundleVersion::orchard_v2();
    let mut builder = Builder::new(
        BundleType::Transactional { bundle_required: true, pad_to_minimum: None },
        version,
        version.default_flags(),
        anchor_of(previous),
    ).map_err(|error| format!("{build_error}: {error:?}"))?;
    for (note, path) in spends {
        builder.add_spend(keys.full_viewing.clone(), *note, path.clone()).map_err(|error| format!("不能花费屏蔽票据: {error:?}"))?;
    }
    for (recipient, amount, memo) in outputs {
        builder.add_output(Some(keys.full_viewing.to_ovk(Scope::External)), **recipient, NoteValue::from_raw(*amount), *memo)
            .map_err(|error| format!("不能添加收款: {error:?}"))?;
    }
    let (unauthorized, _) = builder.build::<i64>(rand::rng()).map_err(|error| format!("不能组装屏蔽交易: {error:?}"))?.ok_or("没有生成屏蔽交易")?;
    let proven = unauthorized.create_proof(proving_key(), rand::rng()).map_err(|error| format!("不能生成证明: {error:?}"))?;
    let ask = SpendAuthorizingKey::from(&keys.spending);
    finish(proven, previous, payout, &[ask]).map(|(next, calldata)| (calldata, next))
}

pub fn transfer(seed: &[u8], note: &Note, path: &MerklePath, recipient: &Address, previous: &OrchardFrontier) -> Result<(Vec<u8>, OrchardFrontier), String> {
    transfer_amount(seed, &[(*note, path.clone())], recipient, note.value().inner(), "", previous)
}

pub fn transfer_amount(
    seed: &[u8],
    spends: &[(Note, MerklePath)],
    recipient: &Address,
    amount: u64,
    memo: &str,
    previous: &OrchardFrontier,
) -> Result<(Vec<u8>, OrchardFrontier), String> {
    if amount == 0 {
        return Err("数量要大于 0".into());
    }
    let keys = keys_from_seed(seed)?;
    let total = spend_total(&keys, spends)?;
    if total < amount {
        return Err("隐私余额不足".into());
    }
    let mut outputs = vec![(recipient, amount, memo_bytes(memo)?)];
    let change = total - amount;
    if change > 0 {
        outputs.push((&keys.address, change, [0u8; 512]));
    }
    prove_spend(&keys, spends, &outputs, [0u8; 20], previous, "不能建立屏蔽转账")
}

pub fn unshield(seed: &[u8], note: &Note, path: &MerklePath, payout: [u8; 20], previous: &OrchardFrontier) -> Result<(Vec<u8>, OrchardFrontier), String> {
    unshield_amount(seed, &[(*note, path.clone())], note.value().inner(), payout, previous)
}

pub fn unshield_amount(
    seed: &[u8],
    spends: &[(Note, MerklePath)],
    amount: u64,
    payout: [u8; 20],
    previous: &OrchardFrontier,
) -> Result<(Vec<u8>, OrchardFrontier), String> {
    if amount == 0 {
        return Err("数量要大于 0".into());
    }
    if payout == [0u8; 20] {
        return Err("公开地址无效".into());
    }
    let keys = keys_from_seed(seed)?;
    let total = spend_total(&keys, spends)?;
    if total < amount {
        return Err("隐私余额不足".into());
    }
    let change = total - amount;
    let outputs = if change > 0 {
        vec![(&keys.address, change, [0u8; 512])]
    } else {
        Vec::new()
    };
    prove_spend(&keys, spends, &outputs, payout, previous, "不能建立转出交易")
}

pub fn scan(incoming_bytes: &[u8; 64], previous: &OrchardFrontier, calldata: &[u8]) -> Result<Vec<FoundNote>, String> {
    let incoming = IncomingViewingKey::from_bytes(incoming_bytes).into_option().ok_or("查看密钥无效")?;
    let public_data = decode_calldata(calldata)?;
    let bundle = decode_bundle(&public_data.bundle)?;
    let mut frontier = previous.clone();
    let mut pending: Vec<IncrementalWitness<MerkleHashOrchard, DEPTH>> = Vec::new();
    let mut staged: Vec<(Note, String)> = Vec::new();
    for (index, action) in bundle.actions().iter().enumerate() {
        let leaf = MerkleHashOrchard::from_cmx(action.cmx());
        for witness in &mut pending {
            witness.append(leaf).map_err(|_| "承诺树已满")?;
        }
        if !frontier.append(leaf) {
            return Err("承诺树已满".into());
        }
        if let Some((note, _address, memo)) = bundle.decrypt_output_with_key(index, &incoming) {
            let tree = CommitmentTree::from_frontier(&frontier);
            let witness = IncrementalWitness::from_tree(tree).ok_or("不能为这张票据保留证明路径")?;
            pending.push(witness);
            staged.push((note, memo_text(&memo)));
        }
    }
    Ok(staged.into_iter().zip(pending).map(|((note, memo), witness)| FoundNote {
        value: note.value().inner(),
        memo,
        record: encode_note(&note, &witness),
    }).collect())
}

pub fn scan_transactions(
    incoming_bytes: &[u8; 64],
    previous: &OrchardFrontier,
    transactions: &[Vec<u8>],
) -> Result<(Vec<FoundNote>, OrchardFrontier), String> {
    let incoming = IncomingViewingKey::from_bytes(incoming_bytes).into_option().ok_or("查看密钥无效")?;
    let mut frontier = previous.clone();
    let mut tracked: Vec<(Note, String, IncrementalWitness<MerkleHashOrchard, DEPTH>)> = Vec::new();
    for calldata in transactions {
        let public_data = decode_calldata(calldata)?;
        let bundle = decode_bundle(&public_data.bundle)?;
        for (index, action) in bundle.actions().iter().enumerate() {
            let leaf = MerkleHashOrchard::from_cmx(action.cmx());
            for item in &mut tracked {
                item.2.append(leaf).map_err(|_| "承诺树已满")?;
            }
            if !frontier.append(leaf) {
                return Err("承诺树已满".into());
            }
            if let Some((note, _address, memo)) = bundle.decrypt_output_with_key(index, &incoming) {
                let tree = CommitmentTree::from_frontier(&frontier);
                let witness = IncrementalWitness::from_tree(tree).ok_or("不能为这张票据保留证明路径")?;
                tracked.push((note, memo_text(&memo), witness));
            }
        }
    }
    let notes = tracked.into_iter().map(|(note, memo, witness)| FoundNote {
        value: note.value().inner(),
        memo,
        record: encode_note(&note, &witness),
    }).collect();
    Ok((notes, frontier))
}

pub fn check_calldata(payload: &[u8], value_wei: u128) -> Result<(), String> {
    let public_data = decode_calldata(payload)?;
    let bundle = decode_bundle(&public_data.bundle)?;
    let previous = decode_frontier(&public_data.previous_frontier)?;
    if anchor_of(&previous).to_bytes() != public_data.anchor {
        return Err("锚点和当前前沿不一致".into());
    }
    let (computed_root, computed_frontier, nullifiers, balance) = transition(&bundle, &previous)?;
    if computed_root != public_data.new_root || computed_frontier != public_data.new_frontier {
        return Err("新的承诺树根和证明不一致".into());
    }
    if nullifiers != public_data.nullifiers {
        return Err("作废标记和证明不一致".into());
    }
    if balance != public_data.value_balance {
        return Err("公开金额和证明不一致".into());
    }
    let sighash = sighash(&public_data.anchor, balance, &public_data.payout, &nullifiers, &output_commitments(&bundle), &public_data.previous_frontier, &public_data.new_frontier);
    verify_signatures(&bundle, &sighash)?;
    bundle.verify_proof(verifying_key()).map_err(|_| "屏蔽证明无效".to_string())?;
    let expected = match balance.cmp(&0) {
        std::cmp::Ordering::Greater => 0,
        std::cmp::Ordering::Less => (balance.unsigned_abs() as u128).checked_mul(UNIT_WEI).ok_or("金额超出范围")?,
        std::cmp::Ordering::Equal => 0,
    };
    if value_wei != expected {
        return Err("随交易转入的 AEG 和证明不一致".into());
    }
    Ok(())
}

fn finish(proven: Bundle<orchard::builder::InProgress<Proof, orchard::builder::Unauthorized>, i64>, previous: &OrchardFrontier, payout: [u8; 20], signing_keys: &[SpendAuthorizingKey]) -> Result<(OrchardFrontier, Vec<u8>), String> {
    let balance = *proven.value_balance();
    let previous_bytes = encode_frontier(previous);
    let (next, new_root, nullifiers) = transition_from_unproven(&proven, previous)?;
    let sighash = sighash(&anchor_of(previous).to_bytes(), balance, &payout, &nullifiers, &commitments_of_unproven(&proven), &previous_bytes, &encode_frontier(&next));
    let authorized = proven.apply_signatures(rand::rng(), sighash, signing_keys).map_err(|error| format!("不能为屏蔽交易签名: {error:?}"))?;
    authorized.verify_proof(verifying_key()).map_err(|_| "刚生成的证明没有通过验证".to_string())?;
    let bundle = encode_bundle(&authorized)?;
    let calldata = encode_calldata(&Calldata {
        bundle,
        anchor: anchor_of(previous).to_bytes(),
        previous_frontier: previous_bytes,
        new_root,
        new_frontier: encode_frontier(&next),
        nullifiers,
        value_balance: balance,
        payout,
    });
    Ok((next, calldata))
}

fn transition_from_unproven(bundle: &Bundle<orchard::builder::InProgress<Proof, orchard::builder::Unauthorized>, i64>, previous: &OrchardFrontier) -> Result<(OrchardFrontier, [u8; 32], Vec<[u8; 32]>), String> {
    let mut next = previous.clone();
    let mut nullifiers = Vec::new();
    for action in bundle.actions().iter() {
        if !next.append(MerkleHashOrchard::from_cmx(action.cmx())) {
            return Err("承诺树已满".into());
        }
        nullifiers.push((*action.nullifier()).to_bytes());
    }
    let root = anchor_of(&next).to_bytes();
    Ok((next, root, nullifiers))
}

fn commitments_of_unproven(bundle: &Bundle<orchard::builder::InProgress<Proof, orchard::builder::Unauthorized>, i64>) -> Vec<[u8; 32]> {
    bundle.actions().iter().map(|action| (*action.cmx()).to_bytes()).collect()
}

fn transition(bundle: &Bundle<Authorized, i64>, previous: &OrchardFrontier) -> Result<([u8; 32], Vec<u8>, Vec<[u8; 32]>, i64), String> {
    let mut next = previous.clone();
    let mut nullifiers = Vec::new();
    for action in bundle.actions().iter() {
        if !next.append(MerkleHashOrchard::from_cmx(action.cmx())) {
            return Err("承诺树已满".into());
        }
        nullifiers.push((*action.nullifier()).to_bytes());
    }
    Ok((anchor_of(&next).to_bytes(), encode_frontier(&next), nullifiers, *bundle.value_balance()))
}

fn output_commitments(bundle: &Bundle<Authorized, i64>) -> Vec<[u8; 32]> {
    bundle.actions().iter().map(|action| (*action.cmx()).to_bytes()).collect()
}

fn verify_signatures(bundle: &Bundle<Authorized, i64>, sighash: &[u8; 32]) -> Result<(), String> {
    bundle.binding_validating_key().verify(sighash, bundle.authorization().binding_signature()).map_err(|_| "金额绑定签名无效".to_string())?;
    for action in bundle.actions().iter() {
        action.rk().verify(sighash, action.authorization()).map_err(|_| "花费签名无效".to_string())?;
    }
    Ok(())
}

fn sighash(anchor: &[u8; 32], balance: i64, payout: &[u8; 20], nullifiers: &[[u8; 32]], commitments: &[[u8; 32]], previous: &[u8], next: &[u8]) -> [u8; 32] {
    let mut state = Params::new().hash_length(32).personal(b"aegis-shield-v1!").to_state();
    state.update(anchor);
    state.update(&balance.to_le_bytes());
    state.update(payout);
    for item in nullifiers {
        state.update(item);
    }
    for item in commitments {
        state.update(item);
    }
    state.update(previous);
    state.update(next);
    let mut out = [0u8; 32];
    out.copy_from_slice(state.finalize().as_bytes());
    out
}

struct Calldata {
    bundle: Vec<u8>,
    anchor: [u8; 32],
    previous_frontier: Vec<u8>,
    new_root: [u8; 32],
    new_frontier: Vec<u8>,
    nullifiers: Vec<[u8; 32]>,
    value_balance: i64,
    payout: [u8; 20],
}

fn encode_calldata(data: &Calldata) -> Vec<u8> {
    let head = 8 * 32;
    let bundle_offset = head;
    let previous_offset = bundle_offset + padded(data.bundle.len());
    let next_offset = previous_offset + padded(data.previous_frontier.len());
    let nullifier_offset = next_offset + padded(data.new_frontier.len());
    let mut out = Vec::new();
    out.extend_from_slice(&SELECTOR);
    push_word(&mut out, bundle_offset as u128);
    out.extend_from_slice(&data.anchor);
    push_word(&mut out, previous_offset as u128);
    out.extend_from_slice(&data.new_root);
    push_word(&mut out, next_offset as u128);
    push_word(&mut out, nullifier_offset as u128);
    push_signed(&mut out, data.value_balance);
    out.extend_from_slice(&[0u8; 12]);
    out.extend_from_slice(&data.payout);
    push_bytes(&mut out, &data.bundle);
    push_bytes(&mut out, &data.previous_frontier);
    push_bytes(&mut out, &data.new_frontier);
    push_word(&mut out, data.nullifiers.len() as u128);
    for nullifier in &data.nullifiers {
        out.extend_from_slice(nullifier);
    }
    out
}

fn decode_calldata(payload: &[u8]) -> Result<Calldata, String> {
    if payload.len() < 4 + 8 * 32 || payload[..4] != SELECTOR {
        return Err("不是屏蔽交易".into());
    }
    let args = &payload[4..];
    let bundle_offset = word_usize(args, 0)?;
    let anchor = bytes32(args, 1)?;
    let previous_offset = word_usize(args, 2)?;
    let new_root = bytes32(args, 3)?;
    let next_offset = word_usize(args, 4)?;
    let nullifier_offset = word_usize(args, 5)?;
    let value_balance = signed_word(args, 6)?;
    let mut payout = [0u8; 20];
    payout.copy_from_slice(&args[7 * 32 + 12..8 * 32]);
    Ok(Calldata {
        bundle: read_bytes(args, bundle_offset)?,
        anchor,
        previous_frontier: read_bytes(args, previous_offset)?,
        new_root,
        new_frontier: read_bytes(args, next_offset)?,
        nullifiers: read_words(args, nullifier_offset)?,
        value_balance,
        payout,
    })
}

fn encode_bundle(bundle: &Bundle<Authorized, i64>) -> Result<Vec<u8>, String> {
    let version = BundleVersion::orchard_v2();
    let mut out = b"AEG1".to_vec();
    out.push(bundle.flags().to_byte(version).ok_or("标志无法编码")?);
    out.extend_from_slice(&bundle.anchor().to_bytes());
    out.extend_from_slice(&bundle.value_balance().to_le_bytes());
    let proof = bundle.authorization().proof().as_ref();
    out.extend_from_slice(&(proof.len() as u32).to_le_bytes());
    out.extend_from_slice(proof);
    let binding: [u8; 64] = bundle.authorization().binding_signature().into();
    out.extend_from_slice(&binding);
    out.extend_from_slice(&(bundle.actions().len() as u32).to_le_bytes());
    for action in bundle.actions().iter() {
        out.extend_from_slice(&action.nullifier().to_bytes());
        let rk: [u8; 32] = action.rk().into();
        out.extend_from_slice(&rk);
        out.extend_from_slice(&action.cmx().to_bytes());
        out.extend_from_slice(&action.cv_net().to_bytes());
        let encrypted = action.encrypted_note();
        out.extend_from_slice(&encrypted.epk_bytes);
        out.extend_from_slice(&encrypted.enc_ciphertext.0);
        out.extend_from_slice(&encrypted.out_ciphertext);
        let signature: [u8; 64] = action.authorization().into();
        out.extend_from_slice(&signature);
    }
    Ok(out)
}

fn decode_bundle(bytes: &[u8]) -> Result<Bundle<Authorized, i64>, String> {
    if bytes.len() < 4 + 1 + 32 + 8 + 4 + 64 + 4 || &bytes[..4] != b"AEG1" {
        return Err("屏蔽数据包无效".into());
    }
    let version = BundleVersion::orchard_v2();
    let flags = orchard::bundle::Flags::from_byte(bytes[4], version).ok_or("标志无效")?;
    let anchor = Anchor::from_bytes(bytes[5..37].try_into().unwrap()).into_option().ok_or("锚点无效")?;
    let balance = i64::from_le_bytes(bytes[37..45].try_into().unwrap());
    let proof_len = u32::from_le_bytes(bytes[45..49].try_into().unwrap()) as usize;
    let mut cursor = 49;
    let proof = Proof::new(read_exact(bytes, &mut cursor, proof_len)?.to_vec());
    let binding = redpallas::Signature::<Binding>::from(read_array(bytes, &mut cursor)?);
    let count = u32::from_le_bytes(read_array::<4>(bytes, &mut cursor)?) as usize;
    let mut actions = Vec::with_capacity(count);
    for _ in 0..count {
        let nullifier = Nullifier::from_bytes(&read_array(bytes, &mut cursor)?).into_option().ok_or("作废标记无效")?;
        let rk = redpallas::VerificationKey::<SpendAuth>::try_from(read_array::<32>(bytes, &mut cursor)?).map_err(|_| "花费公钥无效")?;
        let cmx = ExtractedNoteCommitment::from_bytes(&read_array(bytes, &mut cursor)?).into_option().ok_or("承诺无效")?;
        let cv = ValueCommitment::from_bytes(&read_array(bytes, &mut cursor)?).into_option().ok_or("金额承诺无效")?;
        let epk_bytes = read_array(bytes, &mut cursor)?;
        let enc = read_array::<ENC_CIPHERTEXT_SIZE>(bytes, &mut cursor)?;
        let out_ciphertext = read_array(bytes, &mut cursor)?;
        let signature = redpallas::Signature::<SpendAuth>::from(read_array::<64>(bytes, &mut cursor)?);
        let encrypted = orchard::note::TransmittedNoteCiphertext { epk_bytes, enc_ciphertext: orchard::note_encryption::NoteBytesData(enc), out_ciphertext };
        let action = Action::from_parts(nullifier, rk, cmx, encrypted, cv, signature).map_err(|_| "屏蔽动作无效")?;
        actions.push(action);
    }
    if cursor != bytes.len() {
        return Err("屏蔽数据包有多余字节".into());
    }
    let actions = nonempty::NonEmpty::from_vec(actions).ok_or("没有屏蔽动作")?;
    Bundle::try_from_parts(actions, flags, balance, anchor, Authorized::from_parts(proof, binding), version).map_err(|error| format!("不能还原屏蔽交易: {error:?}"))
}

fn encode_note(note: &Note, witness: &IncrementalWitness<MerkleHashOrchard, DEPTH>) -> String {
    let path = witness.path().expect("票据在树里");
    let mut out = Vec::new();
    out.push(match note.version() { NoteVersion::V2 => 2, NoteVersion::V3 => 3 });
    out.extend_from_slice(&note.recipient().to_raw_address_bytes());
    out.extend_from_slice(&note.value().inner().to_le_bytes());
    out.extend_from_slice(&note.rho().to_bytes());
    out.extend_from_slice(note.rseed().as_bytes());
    out.extend_from_slice(&u64::from(path.position()).to_le_bytes());
    for element in path.path_elems() {
        out.extend_from_slice(&element.to_bytes());
    }
    hex::encode(out)
}

pub fn decode_note_record(text: &str) -> Result<(Note, MerklePath), String> {
    let bytes = hex::decode(text.trim()).map_err(|_| "票据记录不是十六进制")?;
    if bytes.len() != 1 + 43 + 8 + 32 + 32 + 8 + NOTE_COMMITMENT_TREE_DEPTH * 32 {
        return Err("票据记录长度无效".into());
    }
    let version = match bytes[0] { 2 => NoteVersion::V2, 3 => NoteVersion::V3, _ => return Err("票据版本无效".into()) };
    let mut address_bytes = [0u8; 43];
    address_bytes.copy_from_slice(&bytes[1..44]);
    let recipient = Address::from_raw_address_bytes(&address_bytes).into_option().ok_or("票据地址无效")?;
    let value = NoteValue::from_raw(u64::from_le_bytes(bytes[44..52].try_into().unwrap()));
    let rho = Rho::from_bytes(&bytes[52..84].try_into().unwrap()).into_option().ok_or("票据随机数无效")?;
    let rseed = RandomSeed::from_bytes(bytes[84..116].try_into().unwrap(), &rho).into_option().ok_or("票据种子无效")?;
    let note = Note::from_parts(recipient, value, rho, rseed, version).into_option().ok_or("票据无法还原")?;
    let position = u32::try_from(u64::from_le_bytes(bytes[116..124].try_into().unwrap())).map_err(|_| "票据位置无效")?;
    let mut auth = [MerkleHashOrchard::empty_leaf(); NOTE_COMMITMENT_TREE_DEPTH];
    for (index, chunk) in bytes[124..].chunks(32).enumerate() {
        auth[index] = hash_from(chunk)?;
    }
    Ok((note, MerklePath::from_parts(position, auth)))
}

fn proving_key() -> &'static ProvingKey {
    static KEY: OnceLock<ProvingKey> = OnceLock::new();
    KEY.get_or_init(|| ProvingKey::build(BundleVersion::orchard_v2().circuit_version()))
}

fn verifying_key() -> &'static VerifyingKey {
    static KEY: OnceLock<VerifyingKey> = OnceLock::new();
    KEY.get_or_init(|| VerifyingKey::build(BundleVersion::orchard_v2().circuit_version()))
}

fn hash_from(bytes: &[u8]) -> Result<MerkleHashOrchard, String> {
    let array: [u8; 32] = bytes.try_into().map_err(|_| "哈希长度无效")?;
    MerkleHashOrchard::from_bytes(&array).into_option().ok_or("承诺树节点无效".into())
}

fn memo_text(memo: &[u8; 512]) -> String {
    let end = memo.iter().position(|byte| *byte == 0).unwrap_or(memo.len());
    String::from_utf8_lossy(&memo[..end]).into_owned()
}

fn padded(len: usize) -> usize {
    32 + ((len + 31) / 32) * 32
}

fn push_word(out: &mut Vec<u8>, value: u128) {
    let mut word = [0u8; 32];
    word[16..].copy_from_slice(&value.to_be_bytes());
    out.extend_from_slice(&word);
}

fn push_signed(out: &mut Vec<u8>, value: i64) {
    let mut word = [0u8; 32];
    if value < 0 {
        word.fill(0xff);
    }
    word[24..].copy_from_slice(&value.to_be_bytes());
    out.extend_from_slice(&word);
}

fn push_bytes(out: &mut Vec<u8>, bytes: &[u8]) {
    push_word(out, bytes.len() as u128);
    out.extend_from_slice(bytes);
    let pad = (32 - (bytes.len() % 32)) % 32;
    out.extend(std::iter::repeat(0u8).take(pad));
}

fn word_usize(args: &[u8], index: usize) -> Result<usize, String> {
    let word = &args[index * 32..(index + 1) * 32];
    if word[..16].iter().any(|byte| *byte != 0) {
        return Err("偏移量过大".into());
    }
    let value = u128::from_be_bytes(word[16..].try_into().unwrap());
    usize::try_from(value).map_err(|_| "偏移量无效".into())
}

fn bytes32(args: &[u8], index: usize) -> Result<[u8; 32], String> {
    args[index * 32..(index + 1) * 32].try_into().map_err(|_| "字段长度无效".into())
}

fn signed_word(args: &[u8], index: usize) -> Result<i64, String> {
    let word = &args[index * 32..(index + 1) * 32];
    let fill = if word[24] & 0x80 == 0 { 0 } else { 0xff };
    if word[..24].iter().any(|byte| *byte != fill) {
        return Err("金额超出范围".into());
    }
    Ok(i64::from_be_bytes(word[24..].try_into().unwrap()))
}

fn read_bytes(args: &[u8], offset: usize) -> Result<Vec<u8>, String> {
    if offset + 32 > args.len() {
        return Err("动态字段超出交易".into());
    }
    let len = word_usize(&args[offset..], 0)?;
    let start = offset + 32;
    let end = start + len;
    if end > args.len() {
        return Err("动态字段超出交易".into());
    }
    Ok(args[start..end].to_vec())
}

fn read_words(args: &[u8], offset: usize) -> Result<Vec<[u8; 32]>, String> {
    if offset + 32 > args.len() {
        return Err("作废标记超出交易".into());
    }
    let count = word_usize(&args[offset..], 0)?;
    let start = offset + 32;
    let end = start + count * 32;
    if end > args.len() {
        return Err("作废标记超出交易".into());
    }
    Ok(args[start..end].chunks(32).map(|chunk| chunk.try_into().unwrap()).collect())
}

fn read_exact<'a>(bytes: &'a [u8], cursor: &mut usize, len: usize) -> Result<&'a [u8], String> {
    let end = cursor.checked_add(len).ok_or("数据包越界")?;
    if end > bytes.len() {
        return Err("数据包越界".into());
    }
    let slice = &bytes[*cursor..end];
    *cursor = end;
    Ok(slice)
}

fn read_array<const N: usize>(bytes: &[u8], cursor: &mut usize) -> Result<[u8; N], String> {
    read_exact(bytes, cursor, N)?.try_into().map_err(|_| "字段长度无效".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_anchor_roundtrips() {
        let frontier = empty_frontier();
        let encoded = encode_frontier(&frontier);
        let decoded = decode_frontier(&encoded).unwrap();
        assert_eq!(anchor_of(&frontier).to_bytes(), anchor_of(&decoded).to_bytes());
    }

    #[test]
    fn viewing_key_has_no_spend_authority_bytes() {
        let keys = keys_from_seed(&[7u8; 32]).unwrap();
        assert_eq!(keys.full_viewing.to_bytes().len(), 96);
        assert_eq!(keys.incoming.to_bytes().len(), 64);
        assert_ne!(keys.address.to_raw_address_bytes(), [0u8; 43]);
    }

    #[test]
    fn calldata_offsets_roundtrip() {
        let data = Calldata {
            bundle: vec![1, 2, 3],
            anchor: [4u8; 32],
            previous_frontier: vec![0],
            new_root: [5u8; 32],
            new_frontier: vec![1, 9, 9, 9, 9, 9, 9, 9, 9],
            nullifiers: vec![[6u8; 32], [7u8; 32]],
            value_balance: -5,
            payout: [8u8; 20],
        };
        let decoded = decode_calldata(&encode_calldata(&data)).unwrap();
        assert_eq!(decoded.bundle, data.bundle);
        assert_eq!(decoded.anchor, data.anchor);
        assert_eq!(decoded.previous_frontier, data.previous_frontier);
        assert_eq!(decoded.new_root, data.new_root);
        assert_eq!(decoded.new_frontier, data.new_frontier);
        assert_eq!(decoded.nullifiers, data.nullifiers);
        assert_eq!(decoded.value_balance, -5);
        assert_eq!(decoded.payout, [8u8; 20]);
    }

    #[test]
    fn shield_then_scan_recovers_the_note() {
        let seed = [9u8; 32];
        let keys = keys_from_seed(&seed).unwrap();
        let previous = empty_frontier();
        let (calldata, next) = shield(&seed, &keys.address, 5, "hello", &previous).unwrap();
        check_calldata(&calldata, 5 * UNIT_WEI).unwrap();
        let found = scan(&keys.incoming.to_bytes(), &previous, &calldata).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].value, 5);
        assert_eq!(found[0].memo, "hello");
        let (note, path) = decode_note_record(&found[0].record).unwrap();
        let cmx = ExtractedNoteCommitment::from(note.commitment());
        assert_eq!(path.root(cmx).to_bytes(), anchor_of(&next).to_bytes());
    }

    #[test]
    fn transfer_and_unshield_roundtrip() {
        let seed = [9u8; 32];
        let keys = keys_from_seed(&seed).unwrap();
        let empty = empty_frontier();
        let (shielded, after_shield) = shield(&seed, &keys.address, 5, "hello", &empty).unwrap();
        let found = scan(&keys.incoming.to_bytes(), &empty, &shielded).unwrap();
        let (note, path) = decode_note_record(&found[0].record).unwrap();
        let (moved, after_transfer) = transfer(&seed, &note, &path, &keys.address, &after_shield).unwrap();
        check_calldata(&moved, 0).unwrap();
        let found = scan(&keys.incoming.to_bytes(), &after_shield, &moved).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].value, 5);
        let (note, path) = decode_note_record(&found[0].record).unwrap();
        let (out, _) = unshield(&seed, &note, &path, [1u8; 20], &after_transfer).unwrap();
        check_calldata(&out, 0).unwrap();
    }

    #[test]
    fn later_commitments_refresh_the_note_path() {
        let seed = [9u8; 32];
        let keys = keys_from_seed(&seed).unwrap();
        let empty = empty_frontier();
        let (first, after_first) = shield(&seed, &keys.address, 5, "first", &empty).unwrap();
        let stale = scan(&keys.incoming.to_bytes(), &empty, &first).unwrap();
        let (second, after_second) = shield(&seed, &keys.address, 3, "second", &after_first).unwrap();
        let (note, stale_path) = decode_note_record(&stale[0].record).unwrap();
        let cmx = ExtractedNoteCommitment::from(note.commitment());
        assert_ne!(stale_path.root(cmx).to_bytes(), anchor_of(&after_second).to_bytes());
        let (fresh, frontier) = scan_transactions(&keys.incoming.to_bytes(), &empty, &[first, second]).unwrap();
        assert_eq!(encode_frontier(&frontier), encode_frontier(&after_second));
        assert_eq!(fresh.len(), 2);
        let (note, path) = decode_note_record(&fresh[0].record).unwrap();
        let cmx = ExtractedNoteCommitment::from(note.commitment());
        assert_eq!(path.root(cmx).to_bytes(), anchor_of(&after_second).to_bytes());
    }

    #[test]
    fn partial_transfer_returns_change_and_partial_unshield_pays_the_amount() {
        let seed = [9u8; 32];
        let keys = keys_from_seed(&seed).unwrap();
        let empty = empty_frontier();
        let (shielded, after_shield) = shield(&seed, &keys.address, 10, "", &empty).unwrap();
        let (found, _) = scan_transactions(&keys.incoming.to_bytes(), &empty, &[shielded]).unwrap();
        let (note, path) = decode_note_record(&found[0].record).unwrap();
        let (moved, after_transfer) = transfer_amount(&seed, &[(note, path)], &keys.address, 4, "pay", &after_shield).unwrap();
        check_calldata(&moved, 0).unwrap();
        let (received, _) = scan_transactions(&keys.incoming.to_bytes(), &after_shield, &[moved]).unwrap();
        let mut values: Vec<u64> = received.iter().map(|note| note.value).collect();
        values.sort_unstable();
        assert_eq!(values, vec![4, 6]);
        let spends: Vec<(Note, MerklePath)> = received.iter().map(|note| decode_note_record(&note.record).unwrap()).collect();
        let (out, _) = unshield_amount(&seed, &spends, 7, [1u8; 20], &after_transfer).unwrap();
        check_calldata(&out, 0).unwrap();
        let public_data = decode_calldata(&out).unwrap();
        assert_eq!(public_data.value_balance, 7);
        assert_eq!(public_data.payout, [1u8; 20]);
    }
}
