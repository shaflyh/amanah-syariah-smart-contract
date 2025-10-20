# AMANAH SYARIAH - Smart Contracts

Platform P2P Lending Syariah berbasis Blockchain pertama di Indonesia.

## 🚀 Deployed Contracts (Sepolia Testnet)

### **CollateralNFT**
- **Address:** `0x3Dd356D0ea9420FA7643ab057db3F4A132d68397`
- **Etherscan:** https://sepolia.etherscan.io/address/0x3Dd356D0ea9420FA7643ab057db3F4A132d68397#code

### **LendingPlatform**
- **Address:** `0x8BEfed2B1657e08e9Db59967B4db3B135aF651d7`
- **Etherscan:** https://sepolia.etherscan.io/address/0x8BEfed2B1657e08e9Db59967B4db3B135aF651d7#code

---

## 📁 Project Structure
```
├── contracts/
│   ├── CollateralNFT.sol          # ERC-721 NFT for collateral
│   └── LendingPlatform.sol        # Core P2P lending logic
├── ignition/
│   └── modules/
│       └── AmanahSyariah.ts       # Deployment module
├── test/
│   └── AmanahSyariah.test.ts      # Contract tests
├── hardhat.config.ts              # Hardhat configuration
├── .env                           # Environment variables
└── README.md
```

---

## 🛠️ Tech Stack

- **Blockchain:** Ethereum (Sepolia Testnet)
- **Smart Contract Language:** Solidity 0.8.28
- **Framework:** Hardhat 2
- **Testing:** Mocha + Chai + Ethers.js
- **Deployment:** Hardhat Ignition
- **Libraries:** OpenZeppelin Contracts

---

## ⚙️ Setup & Installation

### 1. Install Dependencies
```bash
npm install
```

### 2. Setup Environment Variables

Copy env.example to a `.env` file:
```env
SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/YOUR_INFURA_API_KEY
PRIVATE_KEY=your_metamask_private_key
ETHERSCAN_API_KEY=your_etherscan_api_key
```

---

## 📦 Commands

### Compile Contracts
```bash
npx hardhat compile
```

### Run Tests
```bash
# Run all tests
npx hardhat test

# Run with gas report
REPORT_GAS=true npx hardhat test
```

### Clean Build Artifacts
```bash
npx hardhat clean
```

### Deploy to Sepolia
```bash
# Deploy only
npx hardhat ignition deploy ignition/modules/AmanahSyariah.ts --network sepolia --deployment-id sepolia-deployment

# Deploy + Verify
npx hardhat ignition deploy ignition/modules/AmanahSyariah.ts --network sepolia --deployment-id sepolia-deployment --verify
```

### Verify Contracts
```bash
# Verify deployed contracts
npx hardhat ignition verify sepolia-deployment
```

---

## 📜 Smart Contract Overview

### **CollateralNFT.sol**

ERC-721 NFT representing physical collateral (land, house, vehicle) with lock mechanism.

**Key Features:**
- Admin-only minting after verification
- Lock/unlock mechanism controlled by LendingPlatform
- Transfer blocked when locked
- Metadata stored on-chain + IPFS

**Main Functions:**
- `mintCollateral()` - Mint new collateral NFT
- `lockCollateral()` - Lock NFT for active loan
- `unlockCollateral()` - Unlock NFT after loan completion
- `getCollateral()` - Get collateral details

---

### **LendingPlatform.sol**

Core P2P lending platform with Murabahah (Islamic finance) compliance.

**Key Features:**
- Multiple lenders per loan
- Fixed margin calculation (Murabahah)
- Automatic payment distribution
- Auto-unlock collateral when completed
- LTV enforcement (max 80%)

**Main Functions:**
- `createLoanRequest()` - Borrower creates loan with collateral
- `fundLoan()` - Lender funds loan (partial/full)
- `makePayment()` - Borrower makes monthly payment
- `markAsDefault()` - Admin marks defaulted loan

**Murabahah Calculation:**
```
margin = (principal × marginRate × duration) / (12 × 10000)
totalRepayment = principal + margin
monthlyPayment = totalRepayment / duration
```

---

## 🔐 Security Features

- ✅ OpenZeppelin audited libraries
- ✅ ReentrancyGuard protection
- ✅ Access control (Ownable)
- ✅ Input validation on all functions
- ✅ No external dependencies
- ✅ Compiler optimization with viaIR

---

## 🌐 Network Configuration

### Sepolia Testnet
- **Chain ID:** 11155111
- **RPC URL:** https://rpc.sepolia.org
- **Block Explorer:** https://sepolia.etherscan.io

### Get Sepolia ETH (Faucet)
- https://www.alchemy.com/faucets/ethereum-sepolia
- https://sepolia-faucet.pk910.de/
- https://faucets.chain.link/sepolia

---

## 🎯 For Hackathon Judges

This is an MVP/prototype demonstrating:
- ✅ Novel approach: Blockchain + Syariah Finance + P2P Lending
- ✅ Working smart contracts deployed on Sepolia
- ✅ Verified source code on Etherscan
- ✅ Comprehensive test coverage
- ✅ Professional code quality

**Current Limitations:**
- Testnet only (not production)
- Manual admin processes
- Simplified default handling
- No fiat gateway (pure crypto for MVP)

---

## 📄 License

MIT License

---

## 👥 Team

**Amanah Syariah**  
Infinity Hackathon OJK - Ekraf 2025

---

## 🔗 Links

- **Smart Contracts:** https://github.com/YOUR_GITHUB_USERNAME/amanah-syariah
- **Pitch Deck:** [Link to pitch deck]
- **Demo Video:** [Link to demo video]

---

## 📞 Contact

- **Email:** your.email@example.com
- **LinkedIn:** [Your LinkedIn]
- **GitHub:** [Your GitHub]

---

**Built with ❤️ for Indonesian Islamic Finance Ecosystem**