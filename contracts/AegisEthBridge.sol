// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract WrappedAsset {
    string public name;
    string public symbol;
    uint8 public immutable decimals;
    address public owner;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(string memory tokenName, string memory tokenSymbol, uint8 tokenDecimals, address owner_) {
        name = tokenName;
        symbol = tokenSymbol;
        decimals = tokenDecimals;
        owner = owner_;
    }

    function setOwner(address nextOwner) external {
        require(msg.sender == owner, "owner");
        require(nextOwner != address(0), "zero");
        owner = nextOwner;
    }

    function mint(address to, uint256 amount) external {
        require(msg.sender == owner, "owner");
        require(to != address(0) && amount > 0, "mint");
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function burnFromBridge(address from, uint256 amount) external {
        require(msg.sender == owner, "owner");
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        totalSupply -= amount;
        emit Transfer(from, address(0), amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount);
        return true;
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "allowance");
        if (allowed != type(uint256).max) {
            allowance[from][msg.sender] = allowed - amount;
        }
        _transfer(from, to, amount);
        return true;
    }

    function _transfer(address from, address to, uint256 amount) internal {
        require(to != address(0), "zero");
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}

contract BridgeGateway {
    uint256 public immutable localChainId;
    uint256 public immutable remoteChainId;
    uint256 public immutable feeBps;
    address public owner;
    address public relayer;
    uint256 public nextNonce = 1;
    bool public paused;
    address public remoteNativeWrapped;

    mapping(address => bool) public isWrapped;
    mapping(address => address) public remoteAssetOf;
    mapping(address => bool) public isLockedToken;
    mapping(address => address) public remoteWrappedOf;
    mapping(bytes32 => bool) public processed;

    event Locked(uint256 indexed nonce, address indexed token, address indexed from, address to, uint256 amount);
    event Burned(uint256 indexed nonce, address indexed token, address indexed from, address to, uint256 amount);
    event Minted(bytes32 indexed id, address indexed token, address indexed to, uint256 amount, uint256 nonce);
    event Unlocked(bytes32 indexed id, address indexed to, uint256 amount, uint256 nonce);
    event RelayerChanged(address indexed relayer);
    event RouteConfigured(address indexed localToken, address remoteAsset, bool wrapped);

    constructor(uint256 localChainId_, uint256 remoteChainId_, address relayer_, uint256 feeBps_) {
        require(localChainId_ != 0 && remoteChainId_ != 0 && localChainId_ != remoteChainId_, "chain");
        require(relayer_ != address(0), "relayer");
        require(feeBps_ < 10_000, "fee");
        localChainId = localChainId_;
        remoteChainId = remoteChainId_;
        relayer = relayer_;
        feeBps = feeBps_;
        owner = msg.sender;
    }

    function setRelayer(address nextRelayer) external {
        require(msg.sender == owner, "owner");
        require(nextRelayer != address(0), "relayer");
        relayer = nextRelayer;
        emit RelayerChanged(nextRelayer);
    }

    function setPaused(bool nextPaused) external {
        require(msg.sender == owner, "owner");
        paused = nextPaused;
    }

    function configureWrapped(address localToken, address remoteAsset) external {
        require(msg.sender == owner, "owner");
        require(localToken != address(0), "token");
        isWrapped[localToken] = true;
        remoteAssetOf[localToken] = remoteAsset;
        emit RouteConfigured(localToken, remoteAsset, true);
    }

    function configureNativeReturn(address remoteWrapped) external {
        require(msg.sender == owner, "owner");
        require(remoteWrapped != address(0), "token");
        remoteNativeWrapped = remoteWrapped;
        emit RouteConfigured(address(0), remoteWrapped, false);
    }

    function configureLockedToken(address localToken, address remoteWrapped) external {
        require(msg.sender == owner, "owner");
        require(localToken != address(0) && remoteWrapped != address(0), "token");
        isLockedToken[localToken] = true;
        remoteWrappedOf[localToken] = remoteWrapped;
        emit RouteConfigured(localToken, remoteWrapped, false);
    }

    function lockNative(address to) external payable returns (uint256 nonce) {
        require(!paused, "paused");
        require(to != address(0) && msg.value > 0, "lock");
        uint256 sendAmount = msg.value * (10_000 - feeBps) / 10_000;
        require(sendAmount > 0, "fee");
        nonce = nextNonce++;
        emit Locked(nonce, address(0), msg.sender, to, sendAmount);
    }

    function lockToken(address token, uint256 amount, address to) external returns (uint256 nonce) {
        require(!paused, "paused");
        require(isLockedToken[token] && to != address(0) && amount > 0, "lock");
        uint256 received = _pull(token, msg.sender, amount);
        uint256 sendAmount = received * (10_000 - feeBps) / 10_000;
        require(sendAmount > 0, "fee");
        nonce = nextNonce++;
        emit Locked(nonce, token, msg.sender, to, sendAmount);
    }

    function burnWrapped(address token, uint256 amount, address to) external returns (uint256 nonce) {
        require(!paused, "paused");
        require(isWrapped[token] && to != address(0) && amount > 0, "burn");
        uint256 sendAmount = amount * (10_000 - feeBps) / 10_000;
        require(sendAmount > 0, "fee");
        WrappedAsset(token).burnFromBridge(msg.sender, amount);
        nonce = nextNonce++;
        emit Burned(nonce, token, msg.sender, to, sendAmount);
    }

    function mintWrapped(
        address srcToken,
        address localToken,
        address to,
        uint256 amount,
        uint256 nonce
    ) external {
        require(msg.sender == relayer, "relayer");
        require(isWrapped[localToken] && remoteAssetOf[localToken] == srcToken, "route");
        require(to != address(0) && amount > 0, "mint");
        bytes32 id = _id(srcToken, localToken, to, amount, nonce);
        require(!processed[id], "replay");
        processed[id] = true;
        WrappedAsset(localToken).mint(to, amount);
        emit Minted(id, localToken, to, amount, nonce);
    }

    function unlockNative(address srcToken, address to, uint256 amount, uint256 nonce) external {
        require(msg.sender == relayer, "relayer");
        require(srcToken != address(0) && srcToken == remoteNativeWrapped, "route");
        require(to != address(0) && amount > 0, "unlock");
        bytes32 id = _id(srcToken, address(0), to, amount, nonce);
        require(!processed[id], "replay");
        processed[id] = true;
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "send");
        emit Unlocked(id, to, amount, nonce);
    }

    function unlockToken(
        address srcToken,
        address localToken,
        address to,
        uint256 amount,
        uint256 nonce
    ) external {
        require(msg.sender == relayer, "relayer");
        require(isLockedToken[localToken] && remoteWrappedOf[localToken] == srcToken, "route");
        require(to != address(0) && amount > 0, "unlock");
        bytes32 id = _id(srcToken, localToken, to, amount, nonce);
        require(!processed[id], "replay");
        processed[id] = true;
        _push(localToken, to, amount);
        emit Unlocked(id, to, amount, nonce);
    }

    function _pull(address token, address from, uint256 amount) internal returns (uint256 received) {
        uint256 before = _balance(token, address(this));
        _callToken(token, abi.encodeWithSelector(0x23b872dd, from, address(this), amount));
        received = _balance(token, address(this)) - before;
        require(received > 0, "pull");
    }

    function _push(address token, address to, uint256 amount) internal {
        uint256 before = _balance(token, to);
        _callToken(token, abi.encodeWithSelector(0xa9059cbb, to, amount));
        require(_balance(token, to) - before == amount, "push");
    }

    function _balance(address token, address account) internal view returns (uint256 value) {
        (bool ok, bytes memory data) = token.staticcall(abi.encodeWithSelector(0x70a08231, account));
        require(ok && data.length >= 32, "balance");
        value = abi.decode(data, (uint256));
    }

    function _callToken(address token, bytes memory payload) internal {
        (bool ok, bytes memory data) = token.call(payload);
        require(ok && (data.length == 0 || abi.decode(data, (bool))), "token");
    }

    function _id(
        address srcToken,
        address localToken,
        address to,
        uint256 amount,
        uint256 nonce
    ) internal view returns (bytes32) {
        return keccak256(abi.encode(remoteChainId, srcToken, localToken, to, amount, nonce));
    }
}
