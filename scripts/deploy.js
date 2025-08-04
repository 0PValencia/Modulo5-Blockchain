async function main() {
  const [deployer] = await ethers.getSigners();

  const DAppToken  = await ethers.getContractFactory("DAppToken");
  const LPToken    = await ethers.getContractFactory("LPToken");
  const TokenFarm  = await ethers.getContractFactory("TokenFarm");

  // Despliegue y espera
  const dapp = await DAppToken.deploy(deployer.address);
  await dapp.waitForDeployment();
  const dappAddr = await dapp.getAddress();

  const lp   = await LPToken.deploy(deployer.address);
  await lp.waitForDeployment();
  const lpAddr = await lp.getAddress();

  const farm = await TokenFarm.deploy(dappAddr, lpAddr);
  await farm.waitForDeployment();
  const farmAddr = await farm.getAddress();

  console.log("DAppToken:", dappAddr);
  console.log("LPToken:  ", lpAddr);
  console.log("TokenFarm:", farmAddr);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
