const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("TokenFarm", function () {
  let dapp, lp, farm;
  let owner, alice, bob;

  beforeEach(async function () {
    [owner, alice, bob] = await ethers.getSigners();

    // Deploy DAppToken y transferimos ownership al farm en su constructor
    const DAppToken = await ethers.getContractFactory("DAppToken");
    dapp = await DAppToken.deploy(owner.address);
    await dapp.waitForDeployment();

    // Deploy LPToken
    const LPToken = await ethers.getContractFactory("LPToken");
    lp = await LPToken.deploy(owner.address);
    await lp.waitForDeployment();

    // Deploy TokenFarm (en su constructor transferOwnership de DAppToken)
    const TokenFarm = await ethers.getContractFactory("TokenFarm");
    farm = await TokenFarm.deploy(
      await dapp.getAddress(),
      await lp.getAddress()
    );
    await farm.waitForDeployment();

    // Mint de LP a Alice y Bob
    await lp.connect(owner).mint(await alice.getAddress(), ethers.parseEther("1000"));
    await lp.connect(owner).mint(await bob.getAddress(),   ethers.parseEther("1000"));
  });

  it("Alice deposita y actualiza balances", async function () {
    await lp.connect(alice)
      .approve(await farm.getAddress(), ethers.parseEther("100"));
    await farm.connect(alice).deposit(ethers.parseEther("100"));

    const stake = await farm.stakingBalance(await alice.getAddress());
    const total = await farm.totalStakingBalance();
    expect(stake).to.equal(ethers.parseEther("100"));
    expect(total).to.equal(ethers.parseEther("100"));
  });

  it("Distribuye recompensas proporcionalmente (ratio Bob/Alice = 3)", async function () {
    // Depositos
    await lp.connect(alice)
      .approve(await farm.getAddress(), ethers.parseEther("100"));
    await farm.connect(alice).deposit(ethers.parseEther("100"));

    await lp.connect(bob)
      .approve(await farm.getAddress(), ethers.parseEther("300"));
    await farm.connect(bob).deposit(ethers.parseEther("300"));

    // Avanzar 10 bloques
    for (let i = 0; i < 10; i++) {
      await ethers.provider.send("evm_mine");
    }

    // Sólo owner puede distribuir
    await farm.connect(owner).distributeRewardsAll();

    const aliceReward = await farm.pendingRewards(await alice.getAddress());
    const bobReward   = await farm.pendingRewards(await bob.getAddress());

    // Verificamos que Bob reciba 3× lo que reciba Alice
    expect(aliceReward).to.be.gt(0n);
    expect(bobReward).to.equal(aliceReward * 3n);
  });

  it("Alice reclama recompensas correctamente", async function () {
    // deposit + avance + distribución
    await lp.connect(alice)
      .approve(await farm.getAddress(), ethers.parseEther("100"));
    await farm.connect(alice).deposit(ethers.parseEther("100"));
    for (let i = 0; i < 5; i++) await ethers.provider.send("evm_mine");
    await farm.connect(owner).distributeRewardsAll();

    const pending = await farm.pendingRewards(await alice.getAddress());
    expect(pending).to.be.gt(0n);

    // claimRewards() debe funcionar ahora que el farm es owner de DAppToken
    await farm.connect(alice).claimRewards();
    const dappBal = await dapp.balanceOf(await alice.getAddress());
    expect(dappBal).to.equal(pending);

    // pendingRewards vuelve a cero
    const after = await farm.pendingRewards(await alice.getAddress());
    expect(after).to.equal(0n);
  });

  it("Alice retira stake pero puede reclamar luego", async function () {
    await lp.connect(alice)
      .approve(await farm.getAddress(), ethers.parseEther("50"));
    await farm.connect(alice).deposit(ethers.parseEther("50"));

    for (let i = 0; i < 8; i++) await ethers.provider.send("evm_mine");
    await farm.connect(owner).distributeRewardsAll();

    const beforeLp = await lp.balanceOf(await alice.getAddress());
    await farm.connect(alice).withdraw();
    const afterLp  = await lp.balanceOf(await alice.getAddress());

    // En Ethers v6 balanceOf devuelve BigInt, restamos con “-”
    expect(afterLp - beforeLp).to.equal(ethers.parseEther("50"));

    // Y aún puede reclamar lo pendiente
    const owed = await farm.pendingRewards(await alice.getAddress());
    await farm.connect(alice).claimRewards();
    const dappBal2 = await dapp.balanceOf(await alice.getAddress());
    expect(dappBal2).to.equal(owed);
  });

  it("Solo el owner distribuye recompensas all", async function () {
    await expect(
      farm.connect(alice).distributeRewardsAll()
    ).to.be.revertedWith("Not owner");
  });
});
