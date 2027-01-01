// SPDX-License-Identifier: MIT
pragma solidity >=0.8.20;

interface IERC721Receiver {
    function onERC721Received(address operator, address from, uint256 tokenId, bytes calldata data) external returns (bytes4);
}

contract AegisSimpleNft {
    string public name;
    string public symbol;
    uint256 public nextId = 1;

    mapping(uint256 => address) private _owners;
    mapping(address => uint256) private _balances;
    mapping(uint256 => address) private _tokenApprovals;
    mapping(address => mapping(address => bool)) private _operatorApprovals;
    mapping(uint256 => string) private _tokenURIs;

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Approval(address indexed owner, address indexed approved, uint256 indexed tokenId);
    event ApprovalForAll(address indexed owner, address indexed operator, bool approved);

    constructor(string memory name_, string memory symbol_) {
        name = name_;
        symbol = symbol_;
    }

    function mint(address to) external returns (uint256 tokenId) {
        return _mint(to);
    }

    function safeMint(address to) external returns (uint256 tokenId) {
        tokenId = _mint(to);
        _checkReceiver(address(0), to, tokenId);
    }

    function balanceOf(address owner) external view returns (uint256) {
        require(owner != address(0), "owner");
        return _balances[owner];
    }

    function ownerOf(uint256 tokenId) public view returns (address) {
        address owner = _owners[tokenId];
        require(owner != address(0), "missing");
        return owner;
    }

    function tokenURI(uint256 tokenId) external view returns (string memory) {
        require(_owners[tokenId] != address(0), "missing");
        string memory stored = _tokenURIs[tokenId];
        if (bytes(stored).length > 0) return stored;
        return string.concat(
            "data:application/json;utf8,{\"name\":\"",
            name,
            " #",
            _toString(tokenId),
            "\",\"description\":\"Minted on Aegis\",\"image\":\"",
            "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512' fill='none'><rect width='512' height='512' rx='48' fill='%230f172a'/><rect x='28' y='28' width='456' height='456' rx='36' fill='%23111827' stroke='%23334155' stroke-width='4'/><circle cx='256' cy='214' r='92' fill='%231e293b'/><g transform='translate(160 118) scale(3)' stroke-linecap='round' stroke-linejoin='round'><circle cx='20.4' cy='32' r='15.2' stroke='%23d946ef' stroke-width='6.8'/><path d='M35.6 16.8 V47.2' stroke='%23d946ef' stroke-width='6.8'/><path d='M58.8 19.8 A15.2 15.2 0 1 0 58.8 44.2' stroke='%2322d3ee' stroke-width='6.8'/><path d='M35.6 32 H61.4' stroke='%2322d3ee' stroke-width='6.8'/></g><text x='256' y='372' text-anchor='middle' fill='%23e2e8f0' font-family='Segoe UI, Arial, sans-serif' font-size='36' font-weight='700'>Aegis NFT</text></svg>",
            "\"}"
        );
    }

    function setTokenURI(uint256 tokenId, string calldata uri) external {
        require(ownerOf(tokenId) == msg.sender, "owner");
        _tokenURIs[tokenId] = uri;
    }

    function approve(address to, uint256 tokenId) external {
        address owner = ownerOf(tokenId);
        require(msg.sender == owner || _operatorApprovals[owner][msg.sender], "auth");
        _tokenApprovals[tokenId] = to;
        emit Approval(owner, to, tokenId);
    }

    function getApproved(uint256 tokenId) public view returns (address) {
        require(_owners[tokenId] != address(0), "missing");
        return _tokenApprovals[tokenId];
    }

    function setApprovalForAll(address operator, bool approved) external {
        require(operator != msg.sender, "self");
        _operatorApprovals[msg.sender][operator] = approved;
        emit ApprovalForAll(msg.sender, operator, approved);
    }

    function isApprovedForAll(address owner, address operator) public view returns (bool) {
        return _operatorApprovals[owner][operator];
    }

    function transferFrom(address from, address to, uint256 tokenId) public {
        _transfer(from, to, tokenId);
    }

    function safeTransferFrom(address from, address to, uint256 tokenId) external {
        safeTransferFrom(from, to, tokenId, "");
    }

    function safeTransferFrom(address from, address to, uint256 tokenId, bytes memory data) public {
        _transfer(from, to, tokenId);
        _checkReceiver(from, to, tokenId, data);
    }

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return interfaceId == 0x01ffc9a7 || interfaceId == 0x80ac58cd || interfaceId == 0x5b5e139f;
    }

    function _mint(address to) private returns (uint256 tokenId) {
        require(to != address(0), "to");
        tokenId = nextId++;
        _owners[tokenId] = to;
        _balances[to] += 1;
        emit Transfer(address(0), to, tokenId);
    }

    function _transfer(address from, address to, uint256 tokenId) private {
        require(to != address(0), "to");
        address owner = ownerOf(tokenId);
        require(owner == from, "from");
        require(
            msg.sender == owner || getApproved(tokenId) == msg.sender || isApprovedForAll(owner, msg.sender),
            "auth"
        );
        delete _tokenApprovals[tokenId];
        _balances[from] -= 1;
        _balances[to] += 1;
        _owners[tokenId] = to;
        emit Transfer(from, to, tokenId);
    }

    function _checkReceiver(address from, address to, uint256 tokenId) private {
        _checkReceiver(from, to, tokenId, "");
    }

    function _checkReceiver(address from, address to, uint256 tokenId, bytes memory data) private {
        if (to.code.length == 0) return;
        bytes4 value = IERC721Receiver(to).onERC721Received(msg.sender, from, tokenId, data);
        require(value == IERC721Receiver.onERC721Received.selector, "receiver");
    }

    function _toString(uint256 value) private pure returns (string memory) {
        if (value == 0) return "0";
        uint256 temp = value;
        uint256 digits;
        while (temp != 0) {
            digits++;
            temp /= 10;
        }
        bytes memory buffer = new bytes(digits);
        while (value != 0) {
            digits -= 1;
            buffer[digits] = bytes1(uint8(48 + uint256(value % 10)));
            value /= 10;
        }
        return string(buffer);
    }
}
