import { expect } from "chai";
import hre from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

describe("Amanah Syariah Platform", function () {
  // Fixture untuk deploy contracts
  async function deployContractsFixture() {
    const [owner, borrower, lender1, lender2, lender3] =
      await hre.ethers.getSigners();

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
      lender3,
    };
  }

  describe("CollateralNFT", function () {
    it("Should mint collateral NFT by admin", async function () {
      const { collateralNFT, owner, borrower } = await loadFixture(
        deployContractsFixture
      );

      const metadataURI = "ipfs://QmTest123/metadata.json";

      await expect(collateralNFT.mintCollateral(borrower.address, metadataURI))
        .to.emit(collateralNFT, "CollateralMinted")
        .withArgs(1, borrower.address, metadataURI);

      expect(await collateralNFT.ownerOf(1)).to.equal(borrower.address);

      const collateral = await collateralNFT.getCollateral(1);
      expect(collateral.metadataURI).to.equal(metadataURI);
      expect(collateral.locked).to.equal(false);
      expect(collateral.loanId).to.equal(0);
    });

    it("Should return correct tokenURI", async function () {
      const { collateralNFT, borrower } = await loadFixture(
        deployContractsFixture
      );

      const metadataURI = "ipfs://QmTest123/metadata.json";
      await collateralNFT.mintCollateral(borrower.address, metadataURI);

      expect(await collateralNFT.tokenURI(1)).to.equal(metadataURI);
    });

    it("Should prevent minting with empty metadata URI", async function () {
      const { collateralNFT, borrower } = await loadFixture(
        deployContractsFixture
      );

      await expect(
        collateralNFT.mintCollateral(borrower.address, "")
      ).to.be.revertedWith("Metadata URI required");
    });

    it("Should prevent transfer of locked collateral", async function () {
      const { collateralNFT, lendingPlatform, owner, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      const metadataURI = "ipfs://QmTest123/metadata.json";
      await collateralNFT.mintCollateral(borrower.address, metadataURI);

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);

      const collateral = await collateralNFT.getCollateral(1);
      expect(collateral.locked).to.equal(true);

      await expect(
        collateralNFT
          .connect(borrower)
          .transferFrom(borrower.address, lender1.address, 1)
      ).to.be.revertedWith("Cannot transfer locked collateral");
    });

    it("Should allow transfer of unlocked collateral", async function () {
      const { collateralNFT, borrower, lender1 } = await loadFixture(
        deployContractsFixture
      );

      const metadataURI = "ipfs://QmTest123/metadata.json";
      await collateralNFT.mintCollateral(borrower.address, metadataURI);

      await collateralNFT
        .connect(borrower)
        .transferFrom(borrower.address, lender1.address, 1);

      expect(await collateralNFT.ownerOf(1)).to.equal(lender1.address);
    });

    it("Should track total supply correctly", async function () {
      const { collateralNFT, borrower } = await loadFixture(
        deployContractsFixture
      );

      expect(await collateralNFT.totalSupply()).to.equal(0);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest1/metadata.json"
      );
      expect(await collateralNFT.totalSupply()).to.equal(1);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest2/metadata.json"
      );
      expect(await collateralNFT.totalSupply()).to.equal(2);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest3/metadata.json"
      );
      expect(await collateralNFT.totalSupply()).to.equal(3);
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

      const metadataURI = "ipfs://QmTanah123/metadata.json";
      await collateralNFT.mintCollateral(borrower.address, metadataURI);

      const principal = hre.ethers.parseEther("50");
      const marginRate = 1500;
      const duration = 12;

      await expect(
        lendingPlatform
          .connect(borrower)
          .createLoanRequest(1, principal, marginRate, duration)
      ).to.emit(lendingPlatform, "LoanCreated");

      const loan = await lendingPlatform.getLoan(1);
      expect(loan.borrower).to.equal(borrower.address);
      expect(loan.principal).to.equal(principal);
      expect(loan.status).to.equal(0); // PENDING

      const collateral = await collateralNFT.getCollateral(1);
      expect(collateral.locked).to.equal(true);
      expect(collateral.loanId).to.equal(1);

      const fundAmount1 = hre.ethers.parseEther("25");
      const fundAmount2 = hre.ethers.parseEther("25");

      await lendingPlatform
        .connect(lender1)
        .fundLoan(1, { value: fundAmount1 });

      await expect(
        lendingPlatform.connect(lender2).fundLoan(1, { value: fundAmount2 })
      ).to.emit(lendingPlatform, "LoanFullyFunded");

      const activeLoan = await lendingPlatform.getLoan(1);
      expect(activeLoan.status).to.equal(1); // ACTIVE
      expect(activeLoan.totalFunded).to.equal(principal);

      const monthlyPayment = activeLoan.monthlyPayment;

      await expect(
        lendingPlatform
          .connect(borrower)
          .makePayment(1, 1, { value: monthlyPayment })
      ).to.emit(lendingPlatform, "PaymentMade");

      expect(await lendingPlatform.isPaymentMade(1, 1)).to.equal(true);

      for (let i = 2; i <= duration; i++) {
        await lendingPlatform
          .connect(borrower)
          .makePayment(1, i, { value: monthlyPayment });
      }

      const completedLoan = await lendingPlatform.getLoan(1);
      expect(completedLoan.status).to.equal(2); // COMPLETED
      expect(completedLoan.paymentsRemaining).to.equal(0);

      const unlockedCollateral = await collateralNFT.getCollateral(1);
      expect(unlockedCollateral.locked).to.equal(false);
      expect(unlockedCollateral.loanId).to.equal(0);
    });

    it("Should reject loan creation if borrower doesn't own collateral", async function () {
      const { collateralNFT, lendingPlatform, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");

      await expect(
        lendingPlatform
          .connect(lender1)
          .createLoanRequest(1, principal, 1500, 12)
      ).to.be.revertedWith("You don't own this collateral");
    });

    it("Should reject loan creation if collateral is already locked", async function () {
      const { collateralNFT, lendingPlatform, borrower } = await loadFixture(
        deployContractsFixture
      );

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");

      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);

      await expect(
        lendingPlatform
          .connect(borrower)
          .createLoanRequest(1, principal, 1500, 12)
      ).to.be.revertedWith("Collateral already locked");
    });

    it("Should reject loan funding if exceeds principal", async function () {
      const { collateralNFT, lendingPlatform, owner, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);

      const excessAmount = hre.ethers.parseEther("51");

      await expect(
        lendingPlatform.connect(lender1).fundLoan(1, { value: excessAmount })
      ).to.be.revertedWith("Exceeds funding goal");
    });

    it("Should reject payment with incorrect amount", async function () {
      const { collateralNFT, lendingPlatform, owner, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);
      await lendingPlatform.connect(lender1).fundLoan(1, { value: principal });

      const loan = await lendingPlatform.getLoan(1);
      const wrongAmount = loan.monthlyPayment + hre.ethers.parseEther("0.1");

      await expect(
        lendingPlatform
          .connect(borrower)
          .makePayment(1, 1, { value: wrongAmount })
      ).to.be.revertedWith("Must pay exact monthly amount");
    });

    it("Should allow reusing collateral after loan completion", async function () {
      const { collateralNFT, lendingPlatform, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");

      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);
      await lendingPlatform.connect(lender1).fundLoan(1, { value: principal });

      const loan1 = await lendingPlatform.getLoan(1);
      for (let i = 1; i <= 12; i++) {
        await lendingPlatform
          .connect(borrower)
          .makePayment(1, i, { value: loan1.monthlyPayment });
      }

      const collateral = await collateralNFT.getCollateral(1);
      expect(collateral.locked).to.equal(false);

      await expect(
        lendingPlatform
          .connect(borrower)
          .createLoanRequest(1, principal, 1500, 6)
      ).to.emit(lendingPlatform, "LoanCreated");

      const loan2 = await lendingPlatform.getLoan(2);
      expect(loan2.collateralTokenId).to.equal(1);
    });
  });

  describe("Partial Funding & Cancellation", function () {
    it("Should allow admin to accept partial funding", async function () {
      const {
        collateralNFT,
        lendingPlatform,
        owner,
        borrower,
        lender1,
        lender2,
      } = await loadFixture(deployContractsFixture);

      // Create loan requesting 50 ETH
      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);

      // Only fund 30 ETH (60% of target)
      const fundAmount1 = hre.ethers.parseEther("20");
      const fundAmount2 = hre.ethers.parseEther("10");

      await lendingPlatform
        .connect(lender1)
        .fundLoan(1, { value: fundAmount1 });
      await lendingPlatform
        .connect(lender2)
        .fundLoan(1, { value: fundAmount2 });

      // Check loan is still PENDING (not fully funded)
      let loan = await lendingPlatform.getLoan(1);
      expect(loan.status).to.equal(0); // PENDING
      expect(loan.totalFunded).to.equal(hre.ethers.parseEther("30"));

      // Get borrower balance before
      const borrowerBalanceBefore = await hre.ethers.provider.getBalance(
        borrower.address
      );

      // Admin accepts partial funding
      await expect(
        lendingPlatform.connect(owner).acceptPartialFunding(1)
      ).to.emit(lendingPlatform, "PartialFundingAccepted");

      // Check loan is now ACTIVE with updated principal
      loan = await lendingPlatform.getLoan(1);
      expect(loan.status).to.equal(1); // ACTIVE
      expect(loan.principal).to.equal(hre.ethers.parseEther("30")); // Updated to actual funded

      // Margin should be proportionally reduced
      // Original: 50 ETH * 15% = 7.5 ETH
      // New: 30 ETH * 15% = 4.5 ETH
      const expectedMargin = hre.ethers.parseEther("4.5");
      expect(loan.margin).to.equal(expectedMargin);

      // Total repayment should be 30 + 4.5 = 34.5 ETH
      const expectedTotal = hre.ethers.parseEther("34.5");
      expect(loan.totalRepayment).to.equal(expectedTotal);

      // Monthly payment: 34.5 / 12 = 2.875 ETH
      const expectedMonthly = expectedTotal / BigInt(12);
      expect(loan.monthlyPayment).to.equal(expectedMonthly);

      // Borrower should receive 30 ETH minus 2% fee = 29.4 ETH
      const borrowerBalanceAfter = await hre.ethers.provider.getBalance(
        borrower.address
      );
      const expectedReceived = hre.ethers.parseEther("29.4");
      expect(borrowerBalanceAfter - borrowerBalanceBefore).to.be.closeTo(
        expectedReceived,
        hre.ethers.parseEther("0.01") // Allow small variance for gas
      );
    });

    it("Should allow admin to cancel loan and lenders to claim refund", async function () {
      const {
        collateralNFT,
        lendingPlatform,
        owner,
        borrower,
        lender1,
        lender2,
      } = await loadFixture(deployContractsFixture);

      // Create loan
      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);

      // Fund partially
      const fundAmount1 = hre.ethers.parseEther("20");
      const fundAmount2 = hre.ethers.parseEther("15");

      await lendingPlatform
        .connect(lender1)
        .fundLoan(1, { value: fundAmount1 });
      await lendingPlatform
        .connect(lender2)
        .fundLoan(1, { value: fundAmount2 });

      // Get lender balances before refund
      const lender1BalanceBefore = await hre.ethers.provider.getBalance(
        lender1.address
      );
      const lender2BalanceBefore = await hre.ethers.provider.getBalance(
        lender2.address
      );

      // Admin cancels loan
      await expect(lendingPlatform.connect(owner).cancelLoan(1)).to.emit(
        lendingPlatform,
        "LoanCancelled"
      );

      // Check loan is CANCELLED
      let loan = await lendingPlatform.getLoan(1);
      expect(loan.status).to.equal(4); // CANCELLED

      // Check collateral is unlocked
      const collateral = await collateralNFT.getCollateral(1);
      expect(collateral.locked).to.equal(false);

      // Lender 1 claims refund
      await expect(lendingPlatform.connect(lender1).claimRefund(1))
        .to.emit(lendingPlatform, "RefundClaimed")
        .withArgs(1, lender1.address, fundAmount1);

      // Lender 2 claims refund
      await expect(lendingPlatform.connect(lender2).claimRefund(1))
        .to.emit(lendingPlatform, "RefundClaimed")
        .withArgs(1, lender2.address, fundAmount2);

      // Check lenders received their refunds
      const lender1BalanceAfter = await hre.ethers.provider.getBalance(
        lender1.address
      );
      const lender2BalanceAfter = await hre.ethers.provider.getBalance(
        lender2.address
      );

      // Account for gas costs (allow 0.01 ETH variance)
      expect(lender1BalanceAfter - lender1BalanceBefore).to.be.closeTo(
        fundAmount1,
        hre.ethers.parseEther("0.01")
      );
      expect(lender2BalanceAfter - lender2BalanceBefore).to.be.closeTo(
        fundAmount2,
        hre.ethers.parseEther("0.01")
      );

      // Try to claim again (should fail)
      await expect(
        lendingPlatform.connect(lender1).claimRefund(1)
      ).to.be.revertedWith("Already refunded");
    });

    it("Should reject partial funding acceptance if loan is fully funded", async function () {
      const { collateralNFT, lendingPlatform, owner, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);

      // Fund fully
      await lendingPlatform.connect(lender1).fundLoan(1, { value: principal });

      // Try to accept partial funding (should fail)
      await expect(
        lendingPlatform.connect(owner).acceptPartialFunding(1)
      ).to.be.revertedWith("Loan not pending");
    });

    it("Should reject refund claim if loan is not cancelled", async function () {
      const { collateralNFT, lendingPlatform, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);

      await lendingPlatform
        .connect(lender1)
        .fundLoan(1, { value: hre.ethers.parseEther("20") });

      // Try to claim refund without cancellation (should fail)
      await expect(
        lendingPlatform.connect(lender1).claimRefund(1)
      ).to.be.revertedWith("Loan not cancelled");
    });

    it("Should reject refund claim if lender has no investment", async function () {
      const {
        collateralNFT,
        lendingPlatform,
        owner,
        borrower,
        lender1,
        lender2,
      } = await loadFixture(deployContractsFixture);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);

      // Only lender1 funds
      await lendingPlatform
        .connect(lender1)
        .fundLoan(1, { value: hre.ethers.parseEther("20") });

      // Cancel loan
      await lendingPlatform.connect(owner).cancelLoan(1);

      // Lender2 tries to claim (should fail - no investment)
      await expect(
        lendingPlatform.connect(lender2).claimRefund(1)
      ).to.be.revertedWith("No investment found");
    });
  });

  describe("Admin Functions", function () {
    it("Should allow admin to mark loan as defaulted", async function () {
      const { collateralNFT, lendingPlatform, owner, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);
      await lendingPlatform.connect(lender1).fundLoan(1, { value: principal });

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
          .mintCollateral(borrower.address, "ipfs://QmTest/metadata.json")
      ).to.be.revertedWithCustomError(
        collateralNFT,
        "OwnableUnauthorizedAccount"
      );
    });

    it("Should prevent non-admin from accepting partial funding", async function () {
      const { collateralNFT, lendingPlatform, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);
      await lendingPlatform
        .connect(lender1)
        .fundLoan(1, { value: hre.ethers.parseEther("20") });

      await expect(
        lendingPlatform.connect(borrower).acceptPartialFunding(1)
      ).to.be.revertedWithCustomError(
        lendingPlatform,
        "OwnableUnauthorizedAccount"
      );
    });

    it("Should prevent non-admin from cancelling loan", async function () {
      const { collateralNFT, lendingPlatform, borrower, lender1 } =
        await loadFixture(deployContractsFixture);

      await collateralNFT.mintCollateral(
        borrower.address,
        "ipfs://QmTest/metadata.json"
      );

      const principal = hre.ethers.parseEther("50");
      await lendingPlatform
        .connect(borrower)
        .createLoanRequest(1, principal, 1500, 12);

      await expect(
        lendingPlatform.connect(borrower).cancelLoan(1)
      ).to.be.revertedWithCustomError(
        lendingPlatform,
        "OwnableUnauthorizedAccount"
      );
    });

    it("Should allow admin to update lending platform address", async function () {
      const { collateralNFT, owner, lender1 } = await loadFixture(
        deployContractsFixture
      );

      await expect(
        collateralNFT.connect(owner).setLendingPlatform(lender1.address)
      )
        .to.emit(collateralNFT, "LendingPlatformUpdated")
        .withArgs(lender1.address);

      expect(await collateralNFT.lendingPlatform()).to.equal(lender1.address);
    });
  });
});
