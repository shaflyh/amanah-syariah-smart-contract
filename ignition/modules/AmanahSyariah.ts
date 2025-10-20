import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

const AmanahSyariahModule = buildModule("AmanahSyariahModule", (m) => {
  // Deploy CollateralNFT first
  const collateralNFT = m.contract("CollateralNFT");

  // Deploy LendingPlatform with CollateralNFT address
  const lendingPlatform = m.contract("LendingPlatform", [collateralNFT]);

  // Set LendingPlatform address in CollateralNFT
  m.call(collateralNFT, "setLendingPlatform", [lendingPlatform]);

  return { collateralNFT, lendingPlatform };
});

export default AmanahSyariahModule;
