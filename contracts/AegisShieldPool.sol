// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Shielded pool for AEG.
/// The node plugin verifies the Orchard proof, signatures, and Merkle update.
/// This contract accepts only a direct call, so that plugin check cannot be skipped
/// by calling the pool from another contract. It checks that the update starts from
/// the current anchor and frontier, records nullifiers, writes the new tree, and
/// only then moves the public AEG that the proof's value balance names.
contract AegisShieldPool {
    uint256 public constant UNIT = 1_000_000_000;

    bytes32 public root;
    bytes public frontier;
    mapping(bytes32 => bool) public nullifierUsed;

    uint256 private locked = 1;

    event Transact(bytes32 indexed anchor, bytes32 indexed newRoot, int256 valueBalance, bytes bundle);

    constructor(bytes32 emptyRoot, bytes memory emptyFrontier) {
        require(emptyRoot != bytes32(0), "root");
        require(emptyFrontier.length > 0, "frontier");
        root = emptyRoot;
        frontier = emptyFrontier;
    }

    function transact(
        bytes calldata bundle,
        bytes32 anchor,
        bytes calldata previousFrontier,
        bytes32 newRoot,
        bytes calldata newFrontier,
        bytes32[] calldata nullifiers,
        int256 valueBalance,
        address payable payout
    ) external payable {
        require(locked == 1, "reentrant");
        locked = 2;
        require(msg.sender == tx.origin, "direct");
        require(valueBalance >= type(int64).min && valueBalance <= type(int64).max, "balance");
        require(anchor == root, "anchor");
        require(keccak256(previousFrontier) == keccak256(frontier), "frontier");
        require(newRoot != bytes32(0), "newRoot");
        require(newFrontier.length > 0, "newFrontier");
        for (uint256 i = 0; i < nullifiers.length; i++) {
            bytes32 nullifier = nullifiers[i];
            require(nullifier != bytes32(0), "nullifier");
            require(!nullifierUsed[nullifier], "spent");
            nullifierUsed[nullifier] = true;
        }

        if (valueBalance > 0) {
            require(msg.value == 0, "value");
        } else if (valueBalance < 0) {
            require(payout == address(0), "payout");
            require(msg.value == uint256(-valueBalance) * UNIT, "value");
        } else {
            require(msg.value == 0, "value");
        }

        root = newRoot;
        frontier = newFrontier;
        emit Transact(anchor, newRoot, valueBalance, bundle);

        if (valueBalance > 0) {
            _pay(payout, uint256(valueBalance) * UNIT);
        }
        locked = 1;
    }

    function _pay(address payable payout, uint256 amount) private {
        (bool ok, ) = payout.call{value: amount}("");
        require(ok, "pay");
    }
}
