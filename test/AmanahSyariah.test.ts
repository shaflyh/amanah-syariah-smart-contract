import { expect } from "chai";
import hre from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

describe("Amanah Syariah Platform", function () {
  // Fixture untuk deploy contracts
  async function deployContractsFixture() {
    const [owner, borrower, lender1, lender2] = await hre.ethers.getSigners();

    // Deploy CollateralNFT
    const CollateralNFT = await hre.ethers.getContractFactory("CollateralNFT");
    const collateralNFT = await CollateralNFT.deploy();

    // Deploy LendingPlatform
    const LendingPlatform = await hre.ethers.getContractFactory(
      "LendingPlatform"
    );
    const lendingPlatform = await LendingPlatform.deploy(
      await collateralNFT.getAddress()
    );

    // Set lending platform address in CollateralNFT
    await collateralNFT.setLendingPlatform(await lendingPlatform.getAddress());

    return {
      collateralNFT,
      lendingPlatform,
      owner,
      borrower,
      lender1,
      lender2,
    };
  }

  describe("CollateralNFT", function () {
    it("Should mint collateral NFT by admin", async function () {
      const { collateralNFT, owner, borrower } = await loadFixture(
        deployContractsFixture
      );

      const estimatedValue = hre.ethers.parseEther("62.5"); // 62.5 ETH collateral value
      const ipfsHash = "QmTest123";

      await expect(
        collateralNFT.mintCollateral(
          borrower.address,
          0, // LAND
          estimatedValue,
          ipfsHash
        )
      ).to.emit(collateralNFT, "CollateralMinted");

      // Check NFT is minted
      expect(await collateralNFT.ownerOf(1)).to.equal(borrower.address);

      // Check collateral data
      const collateral = await collateralNFT.getCollateral(1);
      expect(collateral.estimatedValue).to.equal(estimatedValue);
      expect(collateral.locked).to.equal(false);
    });

    it("Should prevent transfer of locked collateral", async function () {
      const { collateralNFT, lendingPlatform, owner, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      // Mint collateral
      const estimatedValue = hre.ethers.parseEther("62.5");
      await collateralNFT.mintCollateral(
        borrower.address,
        0,
        estimatedValue,
        "QmTest123"
      );

      // Create loan (this will lock the collateral via LendingPlatform)
      const principal = hre.ethers.parseEther("50");
      await lendingPlatform.connect(borrower).createLoanRequest(
        1, // collateral token ID
        principal,
        1500, // 15%
        12 // 12 months
      );

      // Check collateral is locked
      const collateral = await collateralNFT.getCollateral(1);
      expect(collateral.locked).to.equal(true);

      // Try to transfer (should fail)
      await expect(
        collateralNFT
          .connect(borrower)
          .transferFrom(borrower.address, lender1.address, 1)
      ).to.be.revertedWith("Cannot transfer locked collateral");
    });
  });

  describe("LendingPlatform - Full Loan Cycle", function () {
    it("Should create loan, fund, pay, and complete successfully", async function () {
      const {
        collateralNFT,
        lendingPlatform,
        owner,
        borrower,
        lender1,
        lender2,
      } = await loadFixture(deployContractsFixture);

      // Step 1: Mint collateral
      const collateralValue = hre.ethers.parseEther("62.5");
      await collateralNFT.mintCollateral(
        borrower.address,
        0,
        collateralValue,
        "QmTest123"
      );

      // Step 2: Create loan request
      const principal = hre.ethers.parseEther("50"); // 50 ETH
      const marginRate = 1500; // 15%
      const duration = 12; // 12 months

      await expect(
        lendingPlatform.connect(borrower).createLoanRequest(
          1, // collateral token ID
          principal,
          marginRate,
          duration
        )
      ).to.emit(lendingPlatform, "LoanCreated");

      // Check loan is created and collateral is locked
      const loan = await lendingPlatform.getLoan(1);
      expect(loan.borrower).to.equal(borrower.address);
      expect(loan.principal).to.equal(principal);
      expect(loan.status).to.equal(0); // PENDING

      const collateral = await collateralNFT.getCollateral(1);
      expect(collateral.locked).to.equal(true);

      // Step 3: Fund loan (50% from lender1, 50% from lender2)
      const fundAmount1 = hre.ethers.parseEther("25");
      const fundAmount2 = hre.ethers.parseEther("25");

      await lendingPlatform
        .connect(lender1)
        .fundLoan(1, { value: fundAmount1 });

      await expect(
        lendingPlatform.connect(lender2).fundLoan(1, { value: fundAmount2 })
      ).to.emit(lendingPlatform, "LoanFullyFunded");

      // Check loan is now ACTIVE
      const activeLoan = await lendingPlatform.getLoan(1);
      expect(activeLoan.status).to.equal(1); // ACTIVE
      expect(activeLoan.totalFunded).to.equal(principal);

      // Step 4: Make first payment
      const monthlyPayment = activeLoan.monthlyPayment;

      await expect(
        lendingPlatform
          .connect(borrower)
          .makePayment(1, 1, { value: monthlyPayment })
      ).to.emit(lendingPlatform, "PaymentMade");

      // Check payment is recorded
      expect(await lendingPlatform.isPaymentMade(1, 1)).to.equal(true);

      // Step 5: Make all remaining payments
      for (let i = 2; i <= duration; i++) {
        await lendingPlatform
          .connect(borrower)
          .makePayment(1, i, { value: monthlyPayment });
      }

      // Step 6: Check loan is COMPLETED and collateral is unlocked
      const completedLoan = await lendingPlatform.getLoan(1);
      expect(completedLoan.status).to.equal(2); // COMPLETED
      expect(completedLoan.paymentsRemaining).to.equal(0);

      const unlockedCollateral = await collateralNFT.getCollateral(1);
      expect(unlockedCollateral.locked).to.equal(false);
    });

    it("Should reject loan funding if exceeds principal", async function () {
      const { collateralNFT, lendingPlatform, owner, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      // Mint collateral and create loan
      await collateralNFT.mintCollateral(
        borrower.address,
        0,
        hre.ethers.parseEther("62.5"),
        "QmTest123"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);

      // Try to fund more than principal
      const excessAmount = hre.ethers.parseEther("51");

      await expect(
        lendingPlatform.connect(lender1).fundLoan(1, { value: excessAmount })
      ).to.be.revertedWith("Exceeds funding goal");
    });

    it("Should reject payment with incorrect amount", async function () {
      const { collateralNFT, lendingPlatform, owner, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      // Setup: mint, create loan, fund it
      await collateralNFT.mintCollateral(
        borrower.address,
        0,
        hre.ethers.parseEther("62.5"),
        "QmTest123"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);
      await lendingPlatform.connect(lender1).fundLoan(1, { value: principal });

      const loan = await lendingPlatform.getLoan(1);
      const wrongAmount = loan.monthlyPayment + hre.ethers.parseEther("0.1"); // Wrong amount

      await expect(
        lendingPlatform
          .connect(borrower)
          .makePayment(1, 1, { value: wrongAmount })
      ).to.be.revertedWith("Must pay exact monthly amount");
    });
  });

  describe("Admin Functions", function () {
    it("Should allow admin to mark loan as defaulted", async function () {
      const { collateralNFT, lendingPlatform, owner, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      // Setup: create and fund loan
      await collateralNFT.mintCollateral(
        borrower.address,
        0,
        hre.ethers.parseEther("62.5"),
        "QmTest123"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);
      await lendingPlatform.connect(lender1).fundLoan(1, { value: principal });

      // Admin marks as default
      await expect(lendingPlatform.connect(owner).markAsDefault(1)).to.emit(
        lendingPlatform,
        "LoanDefaulted"
      );

      const loan = await lendingPlatform.getLoan(1);
      expect(loan.status).to.equal(3); // DEFAULTED
    });

    it("Should prevent non-admin from minting collateral", async function () {
      const { collateralNFT, borrower } = await loadFixture(
        deployContractsFixture
      );

      await expect(
        collateralNFT
          .connect(borrower)
          .mintCollateral(
            borrower.address,
            0,
            hre.ethers.parseEther("62.5"),
            "QmTest123"
          )
      ).to.be.revertedWithCustomError(
        collateralNFT,
        "OwnableUnauthorizedAccount"
      );
    });
  });
});
