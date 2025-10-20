// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./CollateralNFT.sol";

/**
 * @title LendingPlatform
 * @dev P2P Lending platform with Murabahah compliance
 */
contract LendingPlatform is Ownable, ReentrancyGuard {
    // Loan status
    enum LoanStatus {
        PENDING,
        ACTIVE,
        COMPLETED,
        DEFAULTED
    }

    // Loan structure
    struct Loan {
        uint256 loanId;
        address borrower;
        uint256 collateralTokenId;
        uint256 principal; // Amount borrowed (Wei)
        uint256 margin; // Murabahah margin (Wei)
        uint256 totalRepayment; // principal + margin (Wei)
        uint256 monthlyPayment; // Fixed monthly payment (Wei)
        uint256 duration; // Duration in months
        LoanStatus status;
        uint256 totalFunded; // Total amount funded by lenders
        uint256 totalRepaid; // Total amount repaid by borrower
        uint256 paymentsRemaining; // Number of payments remaining
        uint256 createdAt;
        uint256 fundedAt;
        uint256 dueDate; // Next payment due date
    }

    // Investment structure
    struct Investment {
        address lender;
        uint256 amount;
        uint256 sharePercentage; // In basis points (10000 = 100%)
    }

    // State variables
    CollateralNFT public collateralNFT;
    uint256 private _nextLoanId;
    uint256 public platformFeeRate = 200; // 2% in basis points (200/10000)

    // Mappings
    mapping(uint256 => Loan) public loans;
    mapping(uint256 => Investment[]) public loanInvestments;
    mapping(uint256 => mapping(uint256 => bool)) public paymentsMade; // loanId => paymentNumber => paid

    // Events
    event LoanCreated(
        uint256 indexed loanId,
        address indexed borrower,
        uint256 collateralTokenId,
        uint256 principal,
        uint256 totalRepayment
    );
    event LoanFunded(
        uint256 indexed loanId,
        address indexed lender,
        uint256 amount
    );
    event LoanFullyFunded(uint256 indexed loanId);
    event PaymentMade(
        uint256 indexed loanId,
        uint256 paymentNumber,
        uint256 amount
    );
    event LoanCompleted(uint256 indexed loanId);
    event LoanDefaulted(uint256 indexed loanId);
    event PlatformFeeUpdated(uint256 newFeeRate);

    constructor(address _collateralNFT) Ownable(msg.sender) {
        require(_collateralNFT != address(0), "Invalid collateral NFT address");
        collateralNFT = CollateralNFT(_collateralNFT);
        _nextLoanId = 1;
    }

    /**
     * @dev Update platform fee rate (only owner)
     */
    function setPlatformFeeRate(uint256 newFeeRate) external onlyOwner {
        require(newFeeRate <= 1000, "Fee too high"); // Max 10%
        platformFeeRate = newFeeRate;
        emit PlatformFeeUpdated(newFeeRate);
    }

    /**
     * @dev Create loan request (borrower)
     */
    function createLoanRequest(
        uint256 collateralTokenId,
        uint256 principal,
        uint256 marginRate, // Annual rate in basis points (1500 = 15%)
        uint256 duration // Duration in months
    ) external nonReentrant returns (uint256) {
        // Validations
        require(principal > 0, "Principal must be positive");
        require(duration > 0 && duration <= 60, "Duration must be 1-60 months");
        require(
            marginRate > 0 && marginRate <= 3000,
            "Margin rate must be 0-30%"
        );

        // Check collateral ownership and lock status
        require(
            collateralNFT.ownerOf(collateralTokenId) == msg.sender,
            "You don't own this collateral"
        );
        require(
            !collateralNFT.isLocked(collateralTokenId),
            "Collateral already locked"
        );

        // Calculate Murabahah terms
        uint256 margin = (principal * marginRate * duration) / (12 * 10000);
        uint256 totalRepayment = principal + margin;
        uint256 monthlyPayment = totalRepayment / duration;

        // Create loan
        uint256 loanId = _nextLoanId++;

        loans[loanId] = Loan({
            loanId: loanId,
            borrower: msg.sender,
            collateralTokenId: collateralTokenId,
            principal: principal,
            margin: margin,
            totalRepayment: totalRepayment,
            monthlyPayment: monthlyPayment,
            duration: duration,
            status: LoanStatus.PENDING,
            totalFunded: 0,
            totalRepaid: 0,
            paymentsRemaining: duration,
            createdAt: block.timestamp,
            fundedAt: 0,
            dueDate: 0
        });

        // Lock collateral
        collateralNFT.lockCollateral(collateralTokenId, loanId);

        emit LoanCreated(
            loanId,
            msg.sender,
            collateralTokenId,
            principal,
            totalRepayment
        );

        return loanId;
    }

    /**
     * @dev Fund a loan (lender)
     */
    function fundLoan(uint256 loanId) external payable nonReentrant {
        Loan storage loan = loans[loanId];

        // Validations
        require(loan.loanId != 0, "Loan does not exist");
        require(
            loan.status == LoanStatus.PENDING,
            "Loan not available for funding"
        );
        require(msg.value > 0, "Must send ETH");
        require(
            loan.totalFunded + msg.value <= loan.principal,
            "Exceeds funding goal"
        );

        // Record investment
        uint256 sharePercentage = (msg.value * 10000) / loan.principal;
        loanInvestments[loanId].push(
            Investment({
                lender: msg.sender,
                amount: msg.value,
                sharePercentage: sharePercentage
            })
        );

        loan.totalFunded += msg.value;

        emit LoanFunded(loanId, msg.sender, msg.value);

        // Check if fully funded
        if (loan.totalFunded == loan.principal) {
            loan.status = LoanStatus.ACTIVE;
            loan.fundedAt = block.timestamp;
            loan.dueDate = block.timestamp + 30 days; // First payment due in 30 days

            // Transfer funds to borrower (minus platform fee)
            uint256 platformFee = (loan.principal * platformFeeRate) / 10000;
            uint256 amountToBorrower = loan.principal - platformFee;

            payable(loan.borrower).transfer(amountToBorrower);

            emit LoanFullyFunded(loanId);
        }
    }

    /**
     * @dev Make monthly payment (borrower)
     */
    function makePayment(
        uint256 loanId,
        uint256 paymentNumber
    ) external payable nonReentrant {
        Loan storage loan = loans[loanId];

        // Validations
        require(loan.loanId != 0, "Loan does not exist");
        require(loan.status == LoanStatus.ACTIVE, "Loan not active");
        require(msg.sender == loan.borrower, "Only borrower can pay");
        require(
            paymentNumber > 0 && paymentNumber <= loan.duration,
            "Invalid payment number"
        );
        require(!paymentsMade[loanId][paymentNumber], "Payment already made");
        require(
            msg.value == loan.monthlyPayment,
            "Must pay exact monthly amount"
        );

        // Mark payment as made
        paymentsMade[loanId][paymentNumber] = true;
        loan.totalRepaid += msg.value;
        loan.paymentsRemaining--;

        // Distribute payment to lenders proportionally
        Investment[] memory investments = loanInvestments[loanId];
        for (uint256 i = 0; i < investments.length; i++) {
            uint256 lenderShare = (msg.value * investments[i].sharePercentage) /
                10000;
            payable(investments[i].lender).transfer(lenderShare);
        }

        // Update due date for next payment
        if (loan.paymentsRemaining > 0) {
            loan.dueDate = block.timestamp + 30 days;
        }

        emit PaymentMade(loanId, paymentNumber, msg.value);

        // Check if loan completed
        if (loan.paymentsRemaining == 0) {
            loan.status = LoanStatus.COMPLETED;
            collateralNFT.unlockCollateral(loan.collateralTokenId);
            emit LoanCompleted(loanId);
        }
    }

    /**
     * @dev Mark loan as defaulted (only owner/admin)
     */
    function markAsDefault(uint256 loanId) external onlyOwner {
        Loan storage loan = loans[loanId];

        require(loan.loanId != 0, "Loan does not exist");
        require(loan.status == LoanStatus.ACTIVE, "Loan not active");

        loan.status = LoanStatus.DEFAULTED;

        emit LoanDefaulted(loanId);
    }

    /**
     * @dev Get loan details
     */
    function getLoan(uint256 loanId) external view returns (Loan memory) {
        require(loans[loanId].loanId != 0, "Loan does not exist");
        return loans[loanId];
    }

    /**
     * @dev Get loan investments
     */
    function getLoanInvestments(
        uint256 loanId
    ) external view returns (Investment[] memory) {
        return loanInvestments[loanId];
    }

    /**
     * @dev Check if specific payment is made
     */
    function isPaymentMade(
        uint256 loanId,
        uint256 paymentNumber
    ) external view returns (bool) {
        return paymentsMade[loanId][paymentNumber];
    }

    /**
     * @dev Get total number of loans
     */
    function totalLoans() external view returns (uint256) {
        return _nextLoanId - 1;
    }

    /**
     * @dev Withdraw platform fees (only owner)
     */
    function withdrawFees() external onlyOwner {
        uint256 balance = address(this).balance;
        require(balance > 0, "No fees to withdraw");
        payable(owner()).transfer(balance);
    }
}
