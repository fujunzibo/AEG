// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract AegisToken {
    string public name;
    string public symbol;
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    address public owner;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(string memory tokenName, string memory tokenSymbol, uint256 supply, address mintTo) {
        require(!_sameLabel(tokenName, tokenSymbol), "same");
        name = tokenName;
        symbol = tokenSymbol;
        owner = msg.sender;
        if (supply > 0) {
            totalSupply = supply;
            balanceOf[mintTo] = supply;
            emit Transfer(address(0), mintTo, supply);
        }
    }

    function setOwner(address nextOwner) external {
        require(msg.sender == owner, "owner");
        require(nextOwner != address(0), "zero");
        owner = nextOwner;
    }

    function mint(address to, uint256 amount) external {
        require(msg.sender == owner, "owner");
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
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

    function _sameLabel(string memory left, string memory right) internal pure returns (bool) {
        bytes memory a = _trim(bytes(left));
        bytes memory b = _trim(bytes(right));
        if (a.length != b.length) return false;
        for (uint256 i = 0; i < a.length; i++) {
            if (_lower(a[i]) != _lower(b[i])) return false;
        }
        return true;
    }

    function _trim(bytes memory src) internal pure returns (bytes memory) {
        uint256 start = 0;
        uint256 end = src.length;
        while (start < end && src[start] == 0x20) start++;
        while (end > start && src[end - 1] == 0x20) end--;
        bytes memory out = new bytes(end - start);
        for (uint256 i = 0; i < out.length; i++) out[i] = src[start + i];
        return out;
    }

    function _lower(bytes1 char) internal pure returns (bytes1) {
        if (char >= 0x41 && char <= 0x5A) return bytes1(uint8(char) + 32);
        return char;
    }

    function _transfer(address from, address to, uint256 amount) internal {
        require(to != address(0), "zero");
        require(balanceOf[from] >= amount, "balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
    }
}

contract AegisPool {
    uint256 public immutable feeBps;
    struct Pair {
        address token0;
        address token1;
        uint256 reserve0;
        uint256 reserve1;
    }
    mapping(bytes32 => Pair) public pairs;
    mapping(bytes32 => uint256) public totalLiquidity;
    mapping(bytes32 => mapping(address => uint256)) public liquidityOf;

    event PairCreated(bytes32 indexed id, address token0, address token1);
    event LiquidityAdded(bytes32 indexed id, address indexed provider, uint256 amount0, uint256 amount1, uint256 liquidity);
    event LiquidityRemoved(bytes32 indexed id, address indexed provider, uint256 amount0, uint256 amount1, uint256 liquidity);
    event Swapped(bytes32 indexed id, address indexed sender, uint256 amountIn, uint256 amountOut);

    constructor(uint256 feeBps_) {
        require(feeBps_ < 10_000, "fee");
        feeBps = feeBps_;
    }

    function pairId(address a, address b) public pure returns (bytes32) {
        (address token0, address token1) = a < b ? (a, b) : (b, a);
        return keccak256(abi.encodePacked(token0, token1));
    }

    function createPair(address a, address b) external returns (bytes32 id) {
        require(a != b && a != address(0) && b != address(0), "pair");
        id = pairId(a, b);
        require(pairs[id].token0 == address(0), "exists");
        (address token0, address token1) = a < b ? (a, b) : (b, a);
        pairs[id].token0 = token0;
        pairs[id].token1 = token1;
        emit PairCreated(id, token0, token1);
    }

    function addLiquidity(
        address a,
        address b,
        uint256 amtA,
        uint256 amtB,
        uint256 minMinted
    ) external returns (uint256 minted, uint256 usedA, uint256 usedB) {
        bytes32 id = pairId(a, b);
        Pair storage pair = pairs[id];
        require(pair.token0 != address(0), "no pair");
        require(amtA > 0 && amtB > 0, "amount");
        (uint256 in0, uint256 in1) = a == pair.token0 ? (amtA, amtB) : (amtB, amtA);
        uint256 use0;
        uint256 use1;
        if (totalLiquidity[id] == 0) {
            use0 = in0;
            use1 = in1;
            minted = _sqrt(use0 * use1);
        } else {
            require(pair.reserve0 > 0 && pair.reserve1 > 0, "empty");
            uint256 optimal1 = in0 * pair.reserve1 / pair.reserve0;
            if (optimal1 <= in1) {
                use0 = in0;
                use1 = optimal1;
            } else {
                use0 = in1 * pair.reserve0 / pair.reserve1;
                use1 = in1;
            }
            require(use0 > 0 && use1 > 0 && use0 <= in0 && use1 <= in1, "ratio");
            uint256 from0 = use0 * totalLiquidity[id] / pair.reserve0;
            uint256 from1 = use1 * totalLiquidity[id] / pair.reserve1;
            minted = from0 < from1 ? from0 : from1;
        }
        require(minted > 0 && minted >= minMinted, "liquidity");
        (usedA, usedB) = a == pair.token0 ? (use0, use1) : (use1, use0);
        AegisToken(a).transferFrom(msg.sender, address(this), usedA);
        AegisToken(b).transferFrom(msg.sender, address(this), usedB);
        pair.reserve0 += use0;
        pair.reserve1 += use1;
        totalLiquidity[id] += minted;
        liquidityOf[id][msg.sender] += minted;
        emit LiquidityAdded(id, msg.sender, use0, use1, minted);
    }

    function removeLiquidity(
        address a,
        address b,
        uint256 liquidity,
        uint256 minA,
        uint256 minB
    ) external returns (uint256 amtA, uint256 amtB) {
        bytes32 id = pairId(a, b);
        Pair storage pair = pairs[id];
        require(pair.token0 != address(0), "no pair");
        require(liquidity > 0 && liquidityOf[id][msg.sender] >= liquidity, "liquidity");
        uint256 supply = totalLiquidity[id];
        uint256 amt0 = liquidity * pair.reserve0 / supply;
        uint256 amt1 = liquidity * pair.reserve1 / supply;
        require(amt0 > 0 && amt1 > 0, "liquidity");
        liquidityOf[id][msg.sender] -= liquidity;
        totalLiquidity[id] = supply - liquidity;
        pair.reserve0 -= amt0;
        pair.reserve1 -= amt1;
        (amtA, amtB) = a == pair.token0 ? (amt0, amt1) : (amt1, amt0);
        require(amtA >= minA && amtB >= minB, "output");
        AegisToken(a).transfer(msg.sender, amtA);
        AegisToken(b).transfer(msg.sender, amtB);
        emit LiquidityRemoved(id, msg.sender, amt0, amt1, liquidity);
    }

    function quote(address tokenIn, address tokenOut, uint256 amountIn) public view returns (uint256) {
        Pair storage pair = pairs[pairId(tokenIn, tokenOut)];
        require(pair.token0 != address(0), "no pair");
        (uint256 reserveIn, uint256 reserveOut) = tokenIn == pair.token0
            ? (pair.reserve0, pair.reserve1)
            : (pair.reserve1, pair.reserve0);
        if (reserveIn == 0 || reserveOut == 0 || amountIn == 0) return 0;
        uint256 amountInAfterFee = amountIn * (10_000 - feeBps) / 10_000;
        return reserveOut * amountInAfterFee / (reserveIn + amountInAfterFee);
    }

    function swap(address tokenIn, address tokenOut, uint256 amountIn, uint256 minOut) external returns (uint256 amountOut) {
        amountOut = quote(tokenIn, tokenOut, amountIn);
        require(amountOut >= minOut && amountOut > 0, "output");
        bytes32 id = pairId(tokenIn, tokenOut);
        Pair storage pair = pairs[id];
        AegisToken(tokenIn).transferFrom(msg.sender, address(this), amountIn);
        AegisToken(tokenOut).transfer(msg.sender, amountOut);
        if (tokenIn == pair.token0) {
            pair.reserve0 += amountIn;
            pair.reserve1 -= amountOut;
        } else {
            pair.reserve1 += amountIn;
            pair.reserve0 -= amountOut;
        }
        emit Swapped(id, msg.sender, amountIn, amountOut);
    }

    function _sqrt(uint256 y) internal pure returns (uint256 z) {
        if (y == 0) return 0;
        z = y;
        uint256 x = (y + 1) / 2;
        while (x < z) {
            z = x;
            x = (y / x + x) / 2;
        }
    }
}

contract AegisBook {
    uint256 public immutable feeBps;
    struct Order {
        address maker;
        address payToken;
        address buyToken;
        uint256 payLeft;
        uint256 buyLeft;
        bool open;
    }
    uint256 public nextId = 1;
    mapping(uint256 => Order) public orders;

    event OrderPlaced(uint256 indexed id, address indexed maker, address payToken, address buyToken, uint256 payAmount, uint256 buyAmount);
    event OrderFilled(uint256 indexed id, address indexed taker, uint256 paid, uint256 received);

    constructor(uint256 feeBps_) {
        require(feeBps_ < 10_000, "fee");
        feeBps = feeBps_;
    }

    function place(address payToken, address buyToken, uint256 payAmount, uint256 buyAmount) external returns (uint256 id) {
        require(payToken != buyToken && payAmount > 0 && buyAmount > 0, "order");
        AegisToken(payToken).transferFrom(msg.sender, address(this), payAmount);
        id = nextId++;
        orders[id] = Order(msg.sender, payToken, buyToken, payAmount, buyAmount, true);
        emit OrderPlaced(id, msg.sender, payToken, buyToken, payAmount, buyAmount);
    }

    function fill(uint256 id, uint256 payAmount) external returns (uint256 received) {
        Order storage order = orders[id];
        require(order.open, "closed");
        require(payAmount > 0 && payAmount <= order.buyLeft, "pay");
        uint256 gross = payAmount * order.payLeft / order.buyLeft;
        require(gross > 0 && gross <= order.payLeft, "fill");
        uint256 fee = gross * feeBps / 10_000;
        received = gross - fee;
        AegisToken(order.buyToken).transferFrom(msg.sender, order.maker, payAmount);
        AegisToken(order.payToken).transfer(msg.sender, received);
        order.payLeft -= gross;
        order.buyLeft -= payAmount;
        if (order.payLeft == 0 || order.buyLeft == 0) order.open = false;
        emit OrderFilled(id, msg.sender, payAmount, received);
    }

    function cancel(uint256 id) external {
        Order storage order = orders[id];
        require(order.open && order.maker == msg.sender, "maker");
        order.open = false;
        uint256 left = order.payLeft;
        order.payLeft = 0;
        AegisToken(order.payToken).transfer(msg.sender, left);
    }
}

contract AegisBridge {
    uint256 public immutable feeBps;
    address public relayer;
    uint256 public nextNonce = 1;
    mapping(bytes32 => bool) public done;

    event Locked(uint256 indexed dstChainId, address indexed token, address indexed to, uint256 amount, uint256 nonce);
    event Released(uint256 indexed srcChainId, address indexed localToken, address indexed to, uint256 amount, uint256 nonce);

    constructor(address relayer_, uint256 feeBps_) {
        require(relayer_ != address(0), "relayer");
        require(feeBps_ < 10_000, "fee");
        relayer = relayer_;
        feeBps = feeBps_;
    }

    function lock(address token, uint256 amount, uint256 dstChainId, address to) external returns (uint256 nonce) {
        require(amount > 0 && to != address(0), "lock");
        uint256 sendAmount = amount * (10_000 - feeBps) / 10_000;
        require(sendAmount > 0, "fee");
        AegisToken(token).transferFrom(msg.sender, address(this), amount);
        nonce = nextNonce++;
        emit Locked(dstChainId, token, to, sendAmount, nonce);
    }

    function release(
        uint256 srcChainId,
        address srcToken,
        address localToken,
        address to,
        uint256 amount,
        uint256 nonce
    ) external {
        require(msg.sender == relayer, "relayer");
        bytes32 id = keccak256(abi.encode(srcChainId, srcToken, localToken, to, amount, nonce));
        require(!done[id], "replay");
        done[id] = true;
        AegisToken(localToken).mint(to, amount);
        emit Released(srcChainId, localToken, to, amount, nonce);
    }
}

contract WrappedAEG {
    string public constant name = "Wrapped AEG";
    string public constant symbol = "WAEG";
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Deposit(address indexed dst, uint256 amount);
    event Withdrawal(address indexed src, uint256 amount);
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    receive() external payable {
        deposit();
    }

    function deposit() public payable {
        balanceOf[msg.sender] += msg.value;
        totalSupply += msg.value;
        emit Deposit(msg.sender, msg.value);
        emit Transfer(address(0), msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external {
        require(balanceOf[msg.sender] >= amount, "balance");
        balanceOf[msg.sender] -= amount;
        totalSupply -= amount;
        emit Withdrawal(msg.sender, amount);
        emit Transfer(msg.sender, address(0), amount);
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "send");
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

contract AegisRouter {
    WrappedAEG public immutable waeg;
    AegisPool public immutable pool;

    constructor(address waeg_, address pool_) {
        require(waeg_ != address(0) && pool_ != address(0), "router");
        waeg = WrappedAEG(payable(waeg_));
        pool = AegisPool(pool_);
    }

    receive() external payable {}

    function quoteAegToToken(address tokenOut, uint256 amountIn) external view returns (uint256) {
        return pool.quote(address(waeg), tokenOut, amountIn);
    }

    function quoteTokenToAeg(address tokenIn, uint256 amountIn) external view returns (uint256) {
        return pool.quote(tokenIn, address(waeg), amountIn);
    }

    function swapAegForToken(address tokenOut, uint256 minOut) external payable returns (uint256 amountOut) {
        require(msg.value > 0 && tokenOut != address(0) && tokenOut != address(waeg), "swap");
        waeg.deposit{value: msg.value}();
        waeg.approve(address(pool), msg.value);
        amountOut = pool.swap(address(waeg), tokenOut, msg.value, minOut);
        AegisToken(tokenOut).transfer(msg.sender, amountOut);
    }

    function swapTokenForAeg(address tokenIn, uint256 amountIn, uint256 minAeg) external returns (uint256 amountOut) {
        require(amountIn > 0 && tokenIn != address(0) && tokenIn != address(waeg), "swap");
        AegisToken(tokenIn).transferFrom(msg.sender, address(this), amountIn);
        AegisToken(tokenIn).approve(address(pool), amountIn);
        amountOut = pool.swap(tokenIn, address(waeg), amountIn, minAeg);
        waeg.withdraw(amountOut);
        (bool ok, ) = msg.sender.call{value: amountOut}("");
        require(ok, "send");
    }
}
