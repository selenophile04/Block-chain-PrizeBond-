const { ethers } = require("hardhat");

function formatEth(wei) {
  return Number(ethers.utils.formatEther(wei)).toFixed(12);
}

function formatBdt(weiCost, bdtRateScaled) {
  const ethCost = Number(ethers.utils.formatEther(weiCost));
  const bdtPerEth = Number(bdtRateScaled.toString()) / 100;
  return (ethCost * bdtPerEth).toFixed(6);
}

function pad(value, length) {
  return String(value).padEnd(length, " ");
}

function identityHash(value) {
  return ethers.utils.sha256(ethers.utils.toUtf8Bytes(value));
}

describe("Gas Fee Cost Report", function () {
  it("prints gas used, ETH cost, and BDT cost for core operations", async function () {
    const [deployer, customer1, customer2] = await ethers.getSigners();
    const rows = [];

    const UserRegistration = await ethers.getContractFactory("UserRegistration");
    const userContract = await UserRegistration.deploy();
    await userContract.deployed();

    const BondManagement = await ethers.getContractFactory("BondManagement");
    const bondContract = await BondManagement.deploy();
    await bondContract.deployed();

    const Notification = await ethers.getContractFactory("Notification");
    const notificationContract = await Notification.deploy();
    await notificationContract.deployed();

    const Lottery = await ethers.getContractFactory("Lottery");
    const lotteryContract = await Lottery.deploy(bondContract.address, notificationContract.address);
    await lotteryContract.deployed();

    const bdtRateScaled = await bondContract.bdtToEthRate();

    async function record(operation, txPromise) {
      const tx = await txPromise;
      const receipt = await tx.wait();
      const gasPrice = receipt.effectiveGasPrice || tx.gasPrice;
      const ethCostWei = receipt.gasUsed.mul(gasPrice);

      rows.push({
        operation,
        gasUsed: receipt.gasUsed.toString(),
        gasPriceGwei: ethers.utils.formatUnits(gasPrice, "gwei"),
        ethCost: formatEth(ethCostWei),
        bdtCost: formatBdt(ethCostWei, bdtRateScaled),
      });
    }

    await record(
      "Customer registration",
      userContract.connect(customer1).registerCustomer("John Doe", identityHash("1234567890"))
    );

    await record(
      "Create 12 prize bond series",
      bondContract.createPrizeBondsBatch(5, 0, 12)
    );

    await record(
      "Create remaining 72 series",
      bondContract.createPrizeBondsBatch(5, 12, 72)
    );

    await record(
      "Update bond price",
      bondContract.setBondPriceInBdt(200)
    );

    const series1 = await bondContract.bondSeries(1);
    const series2 = await bondContract.bondSeries(2);

    await record(
      "Buy 1 bond",
      bondContract.connect(customer1).buyBond(1, 1, { value: series1.price })
    );

    await record(
      "Buy 3 bonds",
      bondContract.connect(customer1).buyBond(1, 3, { value: series1.price.mul(3) })
    );

    await record(
      "Buy bond for resale",
      bondContract.connect(customer2).buyBond(2, 1, { value: series2.price })
    );

    await record(
      "Sell 1 bond",
      bondContract.connect(customer2).sellBond(1000, 2)
    );

    await record(
      "Fund bond contract",
      bondContract.fundContract({ value: ethers.utils.parseEther("0.01") })
    );

    await record(
      "Trigger lottery",
      lotteryContract.triggerLottery([ethers.utils.parseEther("0.000001")], [1])
    );

    const winners = await lotteryContract.getCategoryWinners(1, 0);
    await record(
      "Claim prize",
      bondContract.connect(customer1).claimPrize(winners[0], 1)
    );

    await record(
      "Send lottery announcement",
      notificationContract.sendLotteryAnnouncement([customer1.address, customer2.address], 1)
    );

    await record(
      "Mark notification as read",
      notificationContract.connect(customer1).markAsRead(1)
    );

    console.log("\nGas Fee Cost Report");
    console.log(`BDT conversion rate: 1 ETH = ${Number(bdtRateScaled.toString()) / 100} BDT`);
    console.log(
      `${pad("Operation", 31)} ${pad("Gas Used", 12)} ${pad("Gas Price", 15)} ${pad("ETH Cost", 18)} BDT Cost`
    );
    console.log("-".repeat(96));

    for (const row of rows) {
      console.log(
        `${pad(row.operation, 31)} ${pad(row.gasUsed, 12)} ${pad(`${row.gasPriceGwei} gwei`, 15)} ${pad(row.ethCost, 18)} ${row.bdtCost}`
      );
    }
  });
});
