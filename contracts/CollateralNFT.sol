// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title CollateralNFT
 * @dev ERC-721 NFT representing physical collateral with lock mechanism
 */
contract CollateralNFT is ERC721, Ownable, ReentrancyGuard {
    // Collateral types
    enum CollateralType {
        LAND,
        HOUSE,
        VEHICLE
    }

    // Collateral data structure
    struct Collateral {
        CollateralType collateralType;
        uint256 estimatedValue; // In Wei
        string ipfsHash;
        bool locked;
        uint256 loanId;
        uint256 mintedAt;
    }

    // State variables
    uint256 private _nextTokenId;
    address public lendingPlatform;

    // Mappings
    mapping(uint256 => Collateral) public collaterals;

    // Events
    event CollateralMinted(
        uint256 indexed tokenId,
        address indexed owner,
        CollateralType collateralType,
        uint256 estimatedValue
    );
    event CollateralLocked(uint256 indexed tokenId, uint256 indexed loanId);
    event CollateralUnlocked(uint256 indexed tokenId);
    event LendingPlatformUpdated(address indexed newPlatform);

    // Modifiers
    modifier onlyLendingPlatform() {
        require(
            msg.sender == lendingPlatform,
            "Only lending platform can call"
        );
        _;
    }

    constructor() ERC721("Amanah Collateral", "ACOL") Ownable(msg.sender) {
        _nextTokenId = 1; // Start from token ID 1
    }

    /**
     * @dev Set lending platform address (only owner)
     */
    function setLendingPlatform(address _lendingPlatform) external onlyOwner {
        require(_lendingPlatform != address(0), "Invalid address");
        lendingPlatform = _lendingPlatform;
        emit LendingPlatformUpdated(_lendingPlatform);
    }

    /**
     * @dev Mint new collateral NFT (only admin/owner)
     */
    function mintCollateral(
        address to,
        CollateralType collateralType,
        uint256 estimatedValue,
        string memory ipfsHash
    ) external onlyOwner nonReentrant returns (uint256) {
        require(to != address(0), "Invalid recipient");
        require(estimatedValue > 0, "Value must be positive");
        require(bytes(ipfsHash).length > 0, "IPFS hash required");

        uint256 tokenId = _nextTokenId++;

        _safeMint(to, tokenId);

        collaterals[tokenId] = Collateral({
            collateralType: collateralType,
            estimatedValue: estimatedValue,
            ipfsHash: ipfsHash,
            locked: false,
            loanId: 0,
            mintedAt: block.timestamp
        });

        emit CollateralMinted(tokenId, to, collateralType, estimatedValue);

        return tokenId;
    }

    /**
     * @dev Lock collateral for a loan (only lending platform)
     */
    function lockCollateral(
        uint256 tokenId,
        uint256 loanId
    ) external onlyLendingPlatform nonReentrant {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        require(!collaterals[tokenId].locked, "Already locked");

        collaterals[tokenId].locked = true;
        collaterals[tokenId].loanId = loanId;

        emit CollateralLocked(tokenId, loanId);
    }

    /**
     * @dev Unlock collateral after loan completion (only lending platform)
     */
    function unlockCollateral(
        uint256 tokenId
    ) external onlyLendingPlatform nonReentrant {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        require(collaterals[tokenId].locked, "Not locked");

        collaterals[tokenId].locked = false;
        collaterals[tokenId].loanId = 0;

        emit CollateralUnlocked(tokenId);
    }

    /**
     * @dev Check if collateral is locked
     */
    function isLocked(uint256 tokenId) external view returns (bool) {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        return collaterals[tokenId].locked;
    }

    /**
     * @dev Get collateral details
     */
    function getCollateral(
        uint256 tokenId
    ) external view returns (Collateral memory) {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        return collaterals[tokenId];
    }

    /**
     * @dev Override transfer to prevent transfer of locked collateral
     */
    function _update(
        address to,
        uint256 tokenId,
        address auth
    ) internal override returns (address) {
        require(
            !collaterals[tokenId].locked,
            "Cannot transfer locked collateral"
        );
        return super._update(to, tokenId, auth);
    }

    /**
     * @dev Get total number of minted collaterals
     */
    function totalSupply() external view returns (uint256) {
        return _nextTokenId - 1;
    }
}
