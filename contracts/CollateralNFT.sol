// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title CollateralNFT
 * @dev ERC-721 NFT representing physical collateral (land, house, vehicle) with lock mechanism
 *
 * Key Features:
 * - Admin mints NFT after verifying physical collateral
 * - NFT can be locked when used as loan collateral
 * - Locked NFTs cannot be transferred
 * - Metadata stored off-chain (IPFS) for gas efficiency
 * - Only LendingPlatform contract can lock/unlock NFTs
 */
contract CollateralNFT is ERC721, Ownable, ReentrancyGuard {
    /**
     * @dev Collateral data structure
     * @param metadataURI IPFS URI containing full collateral details (type, value, documents, photos)
     * @param locked Whether NFT is currently locked (used as loan collateral)
     * @param loanId ID of the loan using this collateral (0 if not locked)
     */
    struct Collateral {
        string metadataURI;
        bool locked;
        uint256 loanId;
    }

    // Token ID counter (starts from 1)
    uint256 private _nextTokenId;

    // Address of LendingPlatform contract (only this address can lock/unlock)
    address public lendingPlatform;

    // Mapping from token ID to collateral data
    mapping(uint256 => Collateral) public collaterals;

    // Events
    event CollateralMinted(
        uint256 indexed tokenId,
        address indexed owner,
        string metadataURI
    );
    event CollateralLocked(uint256 indexed tokenId, uint256 indexed loanId);
    event CollateralUnlocked(uint256 indexed tokenId);
    event LendingPlatformUpdated(address indexed newPlatform);

    // Modifier to restrict functions to LendingPlatform only
    modifier onlyLendingPlatform() {
        require(msg.sender == lendingPlatform, "Only lending platform");
        _;
    }

    /**
     * @dev Constructor sets token name and symbol
     */
    constructor() ERC721("Amanah Collateral", "AMAN") Ownable(msg.sender) {
        _nextTokenId = 1; // Start token IDs from 1
    }

    /**
     * @dev Set the LendingPlatform contract address (admin only)
     * @param _lendingPlatform Address of the LendingPlatform contract
     *
     * This must be called after deploying LendingPlatform to allow it to lock/unlock NFTs
     */
    function setLendingPlatform(address _lendingPlatform) external onlyOwner {
        require(_lendingPlatform != address(0), "Invalid address");
        lendingPlatform = _lendingPlatform;
        emit LendingPlatformUpdated(_lendingPlatform);
    }

    /**
     * @dev Mint new collateral NFT (admin only)
     * @param to Address to receive the NFT (borrower's wallet)
     * @param metadataURI IPFS URI containing collateral metadata JSON
     * @return tokenId The ID of the newly minted NFT
     *
     * Flow:
     * 1. Borrower submits collateral documents
     * 2. Admin verifies documents (check with BPN, notaris, etc)
     * 3. Admin uploads metadata to IPFS
     * 4. Admin calls this function to mint NFT
     * 5. NFT sent to borrower's wallet
     */
    function mintCollateral(
        address to,
        string memory metadataURI
    ) external onlyOwner nonReentrant returns (uint256) {
        require(to != address(0), "Invalid recipient");
        require(bytes(metadataURI).length > 0, "Metadata URI required");

        uint256 tokenId = _nextTokenId++;

        _safeMint(to, tokenId);

        collaterals[tokenId] = Collateral({
            metadataURI: metadataURI,
            locked: false,
            loanId: 0
        });

        emit CollateralMinted(tokenId, to, metadataURI);

        return tokenId;
    }

    /**
     * @dev Lock collateral for a loan (LendingPlatform only)
     * @param tokenId ID of the NFT to lock
     * @param loanId ID of the loan using this collateral
     *
     * Called automatically by LendingPlatform when borrower creates loan request
     * Locked NFTs cannot be transferred until unlocked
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
     * @dev Unlock collateral after loan completion (LendingPlatform only)
     * @param tokenId ID of the NFT to unlock
     *
     * Called automatically by LendingPlatform when:
     * - Loan is fully repaid (COMPLETED status)
     * - NFT becomes transferable again
     * - Can be reused for future loans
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
     * @param tokenId ID of the NFT
     * @return bool True if locked, false otherwise
     */
    function isLocked(uint256 tokenId) external view returns (bool) {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        return collaterals[tokenId].locked;
    }

    /**
     * @dev Get collateral details
     * @param tokenId ID of the NFT
     * @return Collateral struct containing metadata URI, lock status, and loan ID
     */
    function getCollateral(
        uint256 tokenId
    ) external view returns (Collateral memory) {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        return collaterals[tokenId];
    }

    /**
     * @dev Get metadata URI for NFT (ERC-721 standard)
     * @param tokenId ID of the NFT
     * @return string IPFS URI containing metadata JSON
     *
     * This allows NFT viewers and marketplaces to display the NFT
     */
    function tokenURI(
        uint256 tokenId
    ) public view override returns (string memory) {
        require(_ownerOf(tokenId) != address(0), "Token does not exist");
        return collaterals[tokenId].metadataURI;
    }

    /**
     * @dev Override transfer to prevent transfer of locked collateral
     * @param to Recipient address
     * @param tokenId ID of the NFT
     * @param auth Authorized address
     * @return address Previous owner
     *
     * This ensures NFT cannot be moved while being used as loan collateral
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
     * @return uint256 Total supply of NFTs
     */
    function totalSupply() external view returns (uint256) {
        return _nextTokenId - 1;
    }
}
