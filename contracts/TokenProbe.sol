// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract TokenProbe {
    uint256 private constant SCAN = 16;

    function predict(address deployer, uint256 nonce) external pure returns (address) {
        return _addressFrom(deployer, nonce);
    }

    function probe(address target, bytes calldata data, uint256 value, uint256 nonce)
        external
        returns (string[] memory names, string[] memory symbols)
    {
        string[] memory foundNames = new string[](SCAN);
        string[] memory foundSymbols = new string[](SCAN);
        uint256 count;
        if (target == address(0)) {
            address created = _create(data, value);
            count = _add(created, foundNames, foundSymbols, 0);
            count = _scan(created, 1, foundNames, foundSymbols, count);
        } else {
            (bool ok,) = target.call{value: value}(data);
            if (ok) count = _scan(target, nonce, foundNames, foundSymbols, 0);
        }
        return (_trim(foundNames, count), _trim(foundSymbols, count));
    }

    function _scan(address deployer, uint256 nonce, string[] memory names, string[] memory symbols, uint256 count)
        internal
        returns (uint256)
    {
        if (deployer == address(0)) return count;
        for (uint256 i = 0; i < SCAN && count < SCAN; i++) {
            count = _add(_addressFrom(deployer, nonce + i), names, symbols, count);
        }
        return count;
    }

    function _add(address account, string[] memory names, string[] memory symbols, uint256 count)
        internal
        returns (uint256)
    {
        if (count >= SCAN) return count;
        (bool ok, string memory tokenName, string memory tokenSymbol) = _read(account);
        if (!ok) return count;
        names[count] = tokenName;
        symbols[count] = tokenSymbol;
        return count + 1;
    }

    function _create(bytes calldata initCode, uint256 value) internal returns (address created) {
        assembly {
            let length := initCode.length
            let ptr := mload(0x40)
            calldatacopy(ptr, initCode.offset, length)
            created := create(value, ptr, length)
        }
    }

    function _read(address account) internal view returns (bool, string memory, string memory) {
        if (account == address(0) || account.code.length == 0) return (false, "", "");
        (bool okSymbol, bytes memory symbolData) = account.staticcall{gas: 100000}(abi.encodeWithSelector(bytes4(0x95d89b41)));
        (bool okName, bytes memory nameData) = account.staticcall{gas: 100000}(abi.encodeWithSelector(bytes4(0x06fdde03)));
        (bool okDecimals, bytes memory decimalsData) = account.staticcall{gas: 100000}(abi.encodeWithSelector(bytes4(0x313ce567)));
        if (!okSymbol || !okName || !okDecimals || decimalsData.length < 32) return (false, "", "");
        uint256 decimals = abi.decode(decimalsData, (uint256));
        if (decimals > 255) return (false, "", "");
        string memory tokenSymbol = _text(symbolData);
        if (bytes(tokenSymbol).length == 0) return (false, "", "");
        return (true, _text(nameData), tokenSymbol);
    }

    function _text(bytes memory data) internal pure returns (string memory) {
        if (data.length == 32) {
            bytes32 word;
            assembly {
                word := mload(add(data, 32))
            }
            uint256 length = 32;
            while (length > 0 && word[length - 1] == 0) length--;
            bytes memory text = new bytes(length);
            for (uint256 i = 0; i < length; i++) text[i] = word[i];
            return string(text);
        }
        if (data.length < 64) return "";
        uint256 offset;
        assembly {
            offset := mload(add(data, 32))
        }
        if (offset != 32 || data.length < 64) return "";
        uint256 length;
        assembly {
            length := mload(add(data, 64))
        }
        if (length > 256 || data.length < 64 + length) return "";
        bytes memory text = new bytes(length);
        for (uint256 i = 0; i < length; i++) {
            text[i] = data[64 + i];
        }
        return string(text);
    }

    function _trim(string[] memory values, uint256 count) internal pure returns (string[] memory) {
        string[] memory out = new string[](count);
        for (uint256 i = 0; i < count; i++) out[i] = values[i];
        return out;
    }

    function _addressFrom(address deployer, uint256 nonce) internal pure returns (address) {
        bytes memory data;
        if (nonce == 0) {
            data = abi.encodePacked(bytes1(0xd6), bytes1(0x94), deployer, bytes1(0x80));
        } else if (nonce <= 0x7f) {
            data = abi.encodePacked(bytes1(0xd6), bytes1(0x94), deployer, bytes1(uint8(nonce)));
        } else if (nonce <= 0xff) {
            data = abi.encodePacked(bytes1(0xd7), bytes1(0x94), deployer, bytes1(0x81), uint8(nonce));
        } else if (nonce <= 0xffff) {
            data = abi.encodePacked(bytes1(0xd8), bytes1(0x94), deployer, bytes1(0x82), uint16(nonce));
        } else if (nonce <= 0xffffff) {
            data = abi.encodePacked(bytes1(0xd9), bytes1(0x94), deployer, bytes1(0x83), bytes3(uint24(nonce)));
        } else {
            data = abi.encodePacked(bytes1(0xda), bytes1(0x94), deployer, bytes1(0x84), uint32(nonce));
        }
        return address(uint160(uint256(keccak256(data))));
    }
}
