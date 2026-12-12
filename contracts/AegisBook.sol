// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// Precompile 0x0000000000000000000000000000000000000100.
/// A block allows 4 reads. The next read waits until the following block.
/// Place, cancel, and amend do not use this quota.
interface AegisBook {
    function bestBid() external view returns (int256);
    function bestAsk() external view returns (int256);
    function levelQty(uint256 side, uint256 tick) external view returns (uint256);
}
